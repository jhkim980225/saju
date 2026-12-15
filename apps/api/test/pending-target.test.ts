/**
 * 사주 없이 먼저 결제하기(2026-12-15 운영자 결정)
 * - 저장한 사주가 없는 회원은 사주가 필요한 리포트를 대상 없이 결제할 수 있고, 권한은 'pending:…' 으로 맡아 둔다
 * - 사주를 처음 저장하면 그 사주의 실제 권한 키로 바뀌고 주문에 대상이 적힌다(리포트가 열린다)
 * - 사주가 있는 회원은 지금처럼 대상을 골라야 한다(400)
 * - 대상이 정해지지 않은 같은 상품을 다시 사는 것은 막는다(409 PENDING_TARGET)
 * - 사주가 여럿이면 자동으로 정하지 않고 POST /orders/pending-targets/assign 으로 고른다
 * - 대상이 정해지기 전이든 뒤든 환불하면 권한이 남지 않는다
 */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations, type Db } from '../src/db/local.js';
import { entitlements, orders } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';

const BIRTH = { calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'male' } as const;
const OTHER = { calendar: 'solar', year: 1992, month: 8, day: 21, hour: 9, minute: 0, gender: 'female' } as const;
const ADMIN = { 'x-admin-token': 'admin-secret-for-pending-target' };

let app: App;
let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '', SIGNUP_BONUS_CREDITS: '0', ADMIN_API_TOKEN: ADMIN['x-admin-token'] });
  ({ db, close } = createDb(':memory:'));
  await runMigrations(db);
  await seedProducts(db);
  app = buildApp({ config, db });
});
afterAll(async () => {
  await app.close();
  await close();
});

const api = async (method: 'GET' | 'POST', url: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
  const res = await app.inject({
    method,
    url: `/api/v1${url}`,
    headers: { ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...(opts.headers ?? {}) },
    ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
  });
  return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
};

let seq = 0;
/** 저장한 사주가 없는 회원 */
async function memberWithoutSaju() {
  const r = await api('POST', '/auth/signup', { body: { email: `pending${++seq}@example.com`, password: 'password123' } });
  return { token: r.body.accessToken as string, userId: r.body.user.id as string };
}
const addProfile = async (token: string, name = '본인', birth: object = BIRTH, relation = 'self') => (await api('POST', '/profiles', { token, body: { name, relation, birth } })).body.id as string;
/** mock 결제로 주문 생성 → 승인 */
async function buy(token: string, productId: string, profileId?: string) {
  const o = await api('POST', '/orders', { token, body: { productId, profileId } });
  expect(o.status).toBe(201);
  const r = await api('POST', '/payments/confirm', { token, body: { provider: 'mock', orderId: o.body.order.id, amount: o.body.order.amount } });
  expect(r.status).toBe(200);
  return { orderId: o.body.order.id as string, confirm: r.body };
}
const keysOf = async (userId: string) => (await db.select({ key: entitlements.key }).from(entitlements).where(eq(entitlements.userId, userId))).map((r) => r.key).sort();
const orderOf = async (orderId: string) => (await db.select().from(orders).where(eq(orders.id, orderId)))[0]!;

describe('사주 없이 먼저 결제하기', () => {
  it('사주가 없는 회원은 대상 없이 결제하고, 사주를 처음 저장하면 그 사주로 리포트 권한이 열린다', async () => {
    const { token, userId } = await memberWithoutSaju();
    const { orderId, confirm } = await buy(token, 'report_saju_lifetime');
    expect(confirm.order.needsProfile).toBe(true);
    expect(await keysOf(userId)).toEqual([`pending:report:lifetime:${orderId}`]);
    const before = (await api('GET', '/orders', { token })).body;
    expect(before).toEqual([expect.objectContaining({ id: orderId, status: 'paid', needsProfile: true })]);

    const profileId = await addProfile(token);
    expect(await keysOf(userId)).toEqual([`report:lifetime:${profileId}`]);
    const order = await orderOf(orderId);
    expect(order.metadata).toMatchObject({ profileId });
    expect((order.metadata as Record<string, unknown>).pendingTarget).toBeUndefined();
    const after = (await api('GET', '/orders', { token })).body;
    expect(after[0]).toMatchObject({ id: orderId, needsProfile: false });
    // 이제 같은 사주로 같은 리포트를 다시 살 수 없다(이미 가진 콘텐츠)
    const again = await api('POST', '/orders', { token, body: { productId: 'report_saju_lifetime', profileId } });
    expect(again.status).toBe(409);
    expect(again.body.error.details.reason).toBe('ALREADY_OWNED');
  });

  it('신년 패키지: 사주에 묶이는 권한만 맡아 두고 궁합 1회권과 질문권은 바로 준다', async () => {
    const { token, userId } = await memberWithoutSaju();
    const { orderId, confirm } = await buy(token, 'bundle_newyear_2027');
    expect(confirm.granted.credits).toBe(10);
    expect(await keysOf(userId)).toEqual([`pending:report:lifetime:${orderId}`, `pending:report:yearly:2027:${orderId}`, `ticket:compatibility:${orderId}`].sort());
    const profileId = await addProfile(token);
    expect(await keysOf(userId)).toEqual([`report:lifetime:${profileId}`, `report:yearly:${profileId}:2027`, `ticket:compatibility:${orderId}`].sort());
  });

  it('궁합 리포트는 사주 없이 사면 궁합 1회권으로 바로 지급하고 대상 미정으로 표시하지 않는다', async () => {
    const { token, userId } = await memberWithoutSaju();
    const { orderId, confirm } = await buy(token, 'report_compat');
    expect(confirm.order.needsProfile).toBe(false);
    expect(await keysOf(userId)).toEqual([`ticket:compatibility:${orderId}`]);
    await addProfile(token);
    expect(await keysOf(userId)).toEqual([`ticket:compatibility:${orderId}`]);
  });

  it('사주가 있는 회원은 대상을 골라야 한다(400), 대상이 정해지지 않은 같은 상품을 다시 살 수 없다(409)', async () => {
    const withSaju = await memberWithoutSaju();
    await addProfile(withSaju.token);
    const noTarget = await api('POST', '/orders', { token: withSaju.token, body: { productId: 'report_saju_lifetime' } });
    expect(noTarget.status).toBe(400);

    const { token } = await memberWithoutSaju();
    await buy(token, 'report_love');
    const twice = await api('POST', '/orders', { token, body: { productId: 'report_love' } });
    expect(twice.status).toBe(409);
    expect(twice.body.error.details.reason).toBe('PENDING_TARGET');
    // 다른 상품은 살 수 있다
    expect((await api('POST', '/orders', { token, body: { productId: 'report_career_wealth' } })).status).toBe(201);
  });

  it('주문 두 건을 먼저 결제했으면 처음 저장한 사주로 둘 다 열린다', async () => {
    const { token, userId } = await memberWithoutSaju();
    await buy(token, 'report_love');
    await buy(token, 'report_career_wealth');
    const profileId = await addProfile(token);
    expect(await keysOf(userId)).toEqual([`report:career_wealth:${profileId}`, `report:love:${profileId}`]);
  });

  it('사주가 여럿이 된 뒤에는 자동으로 정하지 않고, 고른 사주로 연다 — 남의 사주나 이미 가진 사주는 거절한다', async () => {
    const { token, userId } = await memberWithoutSaju();
    const { orderId } = await buy(token, 'report_love');
    // 대상을 맡아 둔 채 사주 두 개가 직접 들어온 경우(계정 합치기 등)를 흉내 낸다 — 주문을 대상 미정으로 되돌린다
    const first = await addProfile(token);
    const second = await addProfile(token, '친구', OTHER, 'friend');
    await db.update(entitlements).set({ key: `pending:report:love:${orderId}` }).where(eq(entitlements.orderId, orderId));
    await db.update(orders).set({ metadata: { pendingTarget: true } }).where(eq(orders.id, orderId));
    expect((await api('GET', '/orders', { token })).body[0].needsProfile).toBe(true);
    // 사주를 하나 더 저장해도 자동으로 정해지지 않는다
    await addProfile(token, '가족', { ...OTHER, year: 1960 }, 'family');
    expect(await keysOf(userId)).toEqual([`pending:report:love:${orderId}`]);

    const stranger = await memberWithoutSaju();
    const strangerProfile = await addProfile(stranger.token);
    expect((await api('POST', '/orders/pending-targets/assign', { token, body: { profileId: strangerProfile } })).status).toBe(400);

    const ok = await api('POST', '/orders/pending-targets/assign', { token, body: { profileId: second } });
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ assigned: 1 });
    expect(await keysOf(userId)).toEqual([`report:love:${second}`]);
    // 다시 불러도 바뀌지 않는다
    expect((await api('POST', '/orders/pending-targets/assign', { token, body: { profileId: first } })).body).toEqual({ assigned: 0 });
    expect(await keysOf(userId)).toEqual([`report:love:${second}`]);
  });

  it('대상을 정하기 전에 환불하면 맡아 둔 권한이 사라지고, 정한 뒤에 환불해도 권한이 남지 않는다', async () => {
    const a = await memberWithoutSaju();
    const pending = await buy(a.token, 'report_saju_lifetime');
    expect((await api('POST', `/admin/orders/${pending.orderId}/refund`, { headers: ADMIN, body: { reason: '테스트' } })).status).toBe(200);
    expect(await keysOf(a.userId)).toEqual([]);
    // 환불한 주문은 사주를 저장해도 열리지 않는다
    await addProfile(a.token);
    expect(await keysOf(a.userId)).toEqual([]);

    const b = await memberWithoutSaju();
    const later = await buy(b.token, 'report_saju_lifetime');
    const profileId = await addProfile(b.token);
    expect(await keysOf(b.userId)).toEqual([`report:lifetime:${profileId}`]);
    expect((await api('POST', `/admin/orders/${later.orderId}/refund`, { headers: ADMIN, body: { reason: '테스트' } })).status).toBe(200);
    expect(await keysOf(b.userId)).toEqual([]);
  });
});
