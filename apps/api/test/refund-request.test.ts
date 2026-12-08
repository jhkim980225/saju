/**
 * 환불 요청(POST /orders/:id/refund-request) — 결제 내역의 '환불 요청' 버튼. 요청할 수 있는 경우는 두 가지다(이용약관 제5조)
 * - not_opened: 구매 7일 안이고 콘텐츠를 열지 않았으며(결과 화면 잠금 섹션·리포트·타로·택일 상세를 받으면 열어 본 것) 함께 받은 유상 질문권도 쓰지 않음.
 *   질문권 팩은 기간 없이 쓰지 않았으면 된다. 결제 직후 미리 만들기는 열람이 아니다
 * - duplicate: 같은 대상으로 같은 상품을 먼저 결제한 주문이 있음(나중 주문만)
 * - 요청하면 주문에 요청 시각이 남고 운영자에게 알림이 한 번 간다(알림에 이메일 없음). 다시 요청해도 알림은 다시 가지 않는다
 * - 남의 주문 404, 결제 전·환불된 주문 409, 인앱결제 400, 목록에 없는 사유 400, 조건에 맞지 않는 사유 409
 *   TEST_D1=1 npx vitest run test/refund-request.test.ts
 */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations, type Db } from '../src/db/local.js';
import { orders, users } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { flushBackground } from '../src/lib/alert.js';

const ALERT_URL = 'https://alerts.example.com/refund';
const ADMIN = { 'x-admin-token': 'admin-secret-for-refund-request' };
const BIRTH = { calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'male' } as const;

let app: App;
let db: Db;
let close: () => Promise<void>;
const alerts: string[] = [];
const realFetch = globalThis.fetch;

beforeAll(async () => {
  const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '', SIGNUP_BONUS_CREDITS: '0', ADMIN_API_TOKEN: ADMIN['x-admin-token'], OPS_ALERT_WEBHOOK_URL: ALERT_URL });
  ({ db, close } = createDb(':memory:'));
  await runMigrations(db);
  await seedProducts(db);
  app = await buildApp({ config, db });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).startsWith(ALERT_URL)) {
        alerts.push((JSON.parse(String(init?.body)) as { content: string }).content);
        return new Response(null, { status: 204 });
      }
      return realFetch(input, init);
    }),
  );
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await app.close();
  await close();
});
beforeEach(async () => {
  await flushBackground();
  alerts.length = 0;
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
const refundAlerts = async () => {
  await flushBackground();
  return alerts.filter((a) => a.includes('환불 요청'));
};

let seq = 0;
async function member() {
  const email = `refund${++seq}@example.com`;
  const r = await api('POST', '/auth/signup', { body: { email, password: 'password123' } });
  const token = r.body.accessToken as string;
  const profileId = (await api('POST', '/profiles', { token, body: { name: '본인', relation: 'self', birth: BIRTH } })).body.id as string;
  return { email, token, userId: r.body.user.id as string, profileId };
}
async function buy(token: string, productId: string, profileId?: string) {
  const o = await api('POST', '/orders', { token, body: { productId, profileId } });
  expect(o.status).toBe(201);
  const r = await api('POST', '/payments/confirm', { token, body: { provider: 'mock', orderId: o.body.order.id, amount: o.body.order.amount } });
  expect(r.status).toBe(200);
  return o.body.order.id as string;
}
const request = (token: string, orderId: string, reason: string = 'not_opened') => api('POST', `/orders/${orderId}/refund-request`, { token, body: { reason } });

const reasonsOf = async (token: string, orderId: string) =>
  ((await api('GET', '/orders', { token })).body as { id: string; refundReasons: string[] }[]).find((o) => o.id === orderId)!.refundReasons;
const openedAt = async (orderId: string) => ((await db.select().from(orders).where(eq(orders.id, orderId)))[0]!.metadata as { openedAt?: number } | null)?.openedAt;
/** Date.now 를 앞으로 옮겨 실행 */
async function later<T>(ms: number, fn: () => Promise<T>): Promise<T> {
  const spy = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + ms);
  try {
    return await fn();
  } finally {
    spy.mockRestore();
  }
}

describe('환불 요청', () => {
  it('열어 보지 않은 주문은 요청할 수 있고, 알림은 한 번만 가며, 운영자가 환불하면 refunded 가 된다', async () => {
    const m = await member();
    const orderId = await buy(m.token, 'report_saju_mini', m.profileId);
    expect(await reasonsOf(m.token, orderId)).toEqual(['not_opened']);

    const r = await request(m.token, orderId);
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('paid');
    expect(r.body.refundRequestedAt).toEqual(expect.any(String));
    const [row] = await db.select().from(orders).where(eq(orders.id, orderId));
    expect(row!.metadata).toMatchObject({ refundReason: 'not_opened' });
    const sent = await refundAlerts();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain(orderId);
    expect(sent[0]).toContain('아직 열어 보지 않았어요');
    expect(sent[0]).not.toContain(m.email);
    // 요청한 뒤에는 목록에서 사유가 사라진다(버튼 숨김)
    expect(await reasonsOf(m.token, orderId)).toEqual([]);

    alerts.length = 0;
    const again = await request(m.token, orderId);
    expect(again.status).toBe(200);
    expect(again.body.refundRequestedAt).toBe(r.body.refundRequestedAt);
    expect(await refundAlerts()).toHaveLength(0);

    expect((await api('POST', `/admin/orders/${orderId}/refund`, { headers: ADMIN, body: { reason: '고객 요청' } })).status).toBe(200);
    expect((await api('GET', `/orders/${orderId}`, { token: m.token })).body.status).toBe('refunded');
    expect((await request(m.token, orderId)).status).toBe(409);
  });

  it('결과 화면에서 잠금 섹션을 받으면 열어 본 것이라 요청할 수 없다', async () => {
    const m = await member();
    const orderId = await buy(m.token, 'report_saju_mini', m.profileId);
    expect(await openedAt(orderId)).toBeUndefined();
    expect((await api('POST', '/saju/reading', { token: m.token, body: { profileId: m.profileId } })).status).toBe(200);
    expect(await openedAt(orderId)).toEqual(expect.any(Number));
    expect(await reasonsOf(m.token, orderId)).toEqual([]);
    const r = await request(m.token, orderId);
    expect(r.status).toBe(409);
    expect(r.body.error.message).toContain('이미 열어 봤거나');
    expect(await refundAlerts()).toHaveLength(0);
  });

  it('리포트는 결제 직후 미리 만들기로는 열람이 아니고, 사용자가 열면 열람이다', async () => {
    const m = await member();
    const orderId = await buy(m.token, 'report_love', m.profileId);
    await flushBackground();
    expect(await openedAt(orderId)).toBeUndefined();
    expect(await reasonsOf(m.token, orderId)).toEqual(['not_opened']);
    expect((await api('POST', '/reports', { token: m.token, body: { type: 'love', profileId: m.profileId } })).status).toBe(201);
    expect(await reasonsOf(m.token, orderId)).toEqual([]);
  });

  it('함께 받은 유상 질문권을 쓰면 요청할 수 없고, 질문권 팩은 기간이 지나도 쓰지 않았으면 요청할 수 있다', async () => {
    const m = await member();
    const lifetime = await buy(m.token, 'report_saju_lifetime', m.profileId);
    expect(await reasonsOf(m.token, lifetime)).toEqual(['not_opened']);
    await db.update(users).set({ paidCredits: 2, credits: 2 }).where(eq(users.id, m.userId));
    expect(await reasonsOf(m.token, lifetime)).toEqual([]);

    const pack = await buy(m.token, 'chat_pack_10');
    // 남은 유상 질문권 12 ≥ 팩 10 — 팩은 쓰지 않은 것으로 본다
    expect(await reasonsOf(m.token, pack)).toEqual(['not_opened']);
    // 8일 뒤 — 콘텐츠(평생)는 기간이 지났고, 질문권 팩은 그대로
    expect(await later(8 * 86_400_000, () => reasonsOf(m.token, pack))).toEqual(['not_opened']);
    await db.update(users).set({ paidCredits: 9, credits: 9 }).where(eq(users.id, m.userId));
    expect(await reasonsOf(m.token, pack)).toEqual([]);
  });

  it('구매한 지 7일이 지난 콘텐츠는 열지 않았어도 요청할 수 없다', async () => {
    const m = await member();
    const orderId = await buy(m.token, 'report_saju_mini', m.profileId);
    expect(await later(8 * 86_400_000, () => reasonsOf(m.token, orderId))).toEqual([]);
    expect((await later(8 * 86_400_000, () => request(m.token, orderId))).status).toBe(409);
  });

  it('같은 상품을 두 번 결제하면 나중 주문에 두 번 결제 사유가 생긴다', async () => {
    const m = await member();
    const first = await buy(m.token, 'chat_pack_10');
    await db.update(users).set({ paidCredits: 0, credits: 0 }).where(eq(users.id, m.userId));
    const second = await later(1000, () => buy(m.token, 'chat_pack_10'));
    // 남은 유상 질문권 10 — 두 팩 모두 쓰지 않은 것으로 보지만, 두 번 결제 사유는 나중 주문에만 있다
    expect(await reasonsOf(m.token, first)).toEqual(['not_opened']);
    expect(await reasonsOf(m.token, second)).toEqual(['not_opened', 'duplicate']);
    expect((await request(m.token, first, 'duplicate')).status).toBe(409);
    expect((await request(m.token, second, 'duplicate')).status).toBe(200);
    expect((await refundAlerts())[0]).toContain('실수로 두 번 결제했어요');
  });

  it('남의 주문·결제 전 주문·인앱결제 주문·목록에 없는 사유는 거절한다', async () => {
    const a = await member();
    const b = await member();
    const orderId = await buy(a.token, 'chat_pack_10');
    expect((await request(b.token, orderId)).status).toBe(404);
    expect((await request(a.token, orderId, 'unsatisfied')).status).toBe(400);

    const pending = await api('POST', '/orders', { token: a.token, body: { productId: 'report_saju_lifetime', profileId: a.profileId } });
    expect((await request(a.token, pending.body.order.id)).status).toBe(409);

    await db.update(orders).set({ provider: 'iap_apple' }).where(eq(orders.id, orderId));
    expect(await reasonsOf(a.token, orderId)).toEqual([]);
    const iap = await request(a.token, orderId);
    expect(iap.status).toBe(400);
    expect(iap.body.error.message).toContain('App Store');
    expect(await refundAlerts()).toHaveLength(0);
  });
});
