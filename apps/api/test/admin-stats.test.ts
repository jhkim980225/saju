/**
 * 관리자 통계(GET /admin/stats) — 웹 /admin 화면이 쓴다(docs/features/ops.md 「관리자 통계」).
 *  - 관리자(role admin 또는 x-admin-token)만 볼 수 있다
 *  - 오늘(KST)을 포함한 최근 7·14·30일의 날짜별 가입·결제·매출과 누적 합계를 돌려준다
 *  - 최근 주문은 회원 ID 로만 잇는다(이메일은 넣지 않는다)
 *  - 회원·주문 목록과 회원 상세(GET /admin/users, /admin/users/:id, /admin/orders)도 관리자만 본다
 */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import type { Db } from '../src/db/client.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { users } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { flushBackground } from '../src/lib/alert.js';

const ADMIN = { 'x-admin-token': 'admin-secret-for-stats' };
const kstToday = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

let app: App;
let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '', SIGNUP_BONUS_CREDITS: '0', ADMIN_API_TOKEN: ADMIN['x-admin-token'] });
  ({ db, close } = createDb(':memory:'));
  await runMigrations(db);
  await seedProducts(db);
  app = await buildApp({ config, db });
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

describe('관리자 통계', () => {
  it('관리자가 아니면 볼 수 없다', async () => {
    expect((await api('GET', '/admin/stats')).status).toBe(403);
    const m = await api('POST', '/auth/signup', { body: { email: 'plain@example.com', password: 'password123' } });
    expect((await api('GET', '/admin/stats', { token: m.body.accessToken })).status).toBe(403);
    expect((await api('GET', '/admin/stats', { headers: { 'x-admin-token': 'wrong' } })).status).toBe(403);
  });

  it('오늘의 가입·결제·매출과 상품별 판매, 누적 합계를 돌려준다', async () => {
    const before = (await api('GET', '/admin/stats', { headers: ADMIN })).body;
    const r = await api('POST', '/auth/signup', { body: { email: 'buyer@example.com', password: 'password123' } });
    const token = r.body.accessToken as string;
    const o = await api('POST', '/orders', { token, body: { productId: 'chat_pack_10' } });
    expect((await api('POST', '/payments/confirm', { token, body: { provider: 'mock', orderId: o.body.order.id, amount: o.body.order.amount } })).status).toBe(200);
    await flushBackground();

    const res = await api('GET', '/admin/stats?days=7', { headers: ADMIN });
    expect(res.status).toBe(200);
    const s = res.body;
    expect(s.days).toBe(7);
    expect(s.daily).toHaveLength(7);
    const today = s.daily.at(-1);
    expect(today.date).toBe(kstToday());
    const prevToday = before.daily.at(-1);
    expect(today.signups - prevToday.signups).toBe(1);
    expect(today.paidCount - prevToday.paidCount).toBe(1);
    expect(today.revenue - prevToday.revenue).toBe(3900);
    expect(s.totals.paidOrders - before.totals.paidOrders).toBe(1);
    expect(s.totals.revenue - before.totals.revenue).toBe(3900);
    expect(s.products.find((p: { productId: string }) => p.productId === 'chat_pack_10')).toMatchObject({ count: 1, revenue: 3900 });
    expect(s.signupsByProvider.find((p: { provider: string }) => p.provider === 'email')).toMatchObject({ label: '이메일' });

    const order = s.recentOrders.find((x: { id: string }) => x.id === o.body.order.id);
    expect(order).toMatchObject({ status: 'paid', amount: 3900, providerLabel: '테스트 결제', userId: r.body.user.id });
    expect(JSON.stringify(s)).not.toContain('buyer@example.com');
  });

  it('role 이 admin 인 회원은 로그인 토큰으로 볼 수 있고, 기간은 7·14·30일만 받는다', async () => {
    const r = await api('POST', '/auth/signup', { body: { email: 'boss@example.com', password: 'password123' } });
    await db.update(users).set({ role: 'admin' }).where(eq(users.id, r.body.user.id));
    const token = (await api('POST', '/auth/login', { body: { email: 'boss@example.com', password: 'password123' } })).body.accessToken as string;
    const ok = await api('GET', '/admin/stats?days=30', { token });
    expect(ok.status).toBe(200);
    expect(ok.body.daily).toHaveLength(30);
    expect((await api('GET', '/admin/stats?days=9', { token })).status).toBe(400);
  });
});

describe('관리자 회원·주문', () => {
  it('관리자가 아니면 회원·주문 목록과 회원 상세를 볼 수 없다', async () => {
    const m = await api('POST', '/auth/signup', { body: { email: 'nosy@example.com', password: 'password123' } });
    for (const url of ['/admin/users', `/admin/users/${m.body.user.id}`, '/admin/orders']) {
      expect((await api('GET', url)).status).toBe(403);
      expect((await api('GET', url, { token: m.body.accessToken })).status).toBe(403);
    }
  });

  it('회원 목록은 ID·이메일·가입 방식·질문권·결제 합계를 보여 주고, ID 앞부분·이메일로 찾는다', async () => {
    const r = await api('POST', '/auth/signup', { body: { email: 'member-list@example.com', password: 'password123', nickname: '찾을회원' } });
    const id = r.body.user.id as string;
    const token = r.body.accessToken as string;
    const o = await api('POST', '/orders', { token, body: { productId: 'chat_pack_10' } });
    await api('POST', '/payments/confirm', { token, body: { provider: 'mock', orderId: o.body.order.id, amount: o.body.order.amount } });
    await flushBackground();

    const byEmail = await api('GET', '/admin/users?q=member-list', { headers: ADMIN });
    expect(byEmail.status).toBe(200);
    expect(byEmail.body.total).toBe(1);
    expect(byEmail.body.items[0]).toMatchObject({ id, email: 'member-list@example.com', nickname: '찾을회원', provider: 'email', providerLabel: '이메일', paidOrders: 1, paidTotal: 3900, role: 'user' });
    expect(byEmail.body.items[0].credits).toBeGreaterThanOrEqual(10);
    expect((await api('GET', `/admin/users?q=${id.slice(0, 13)}`, { headers: ADMIN })).body.items.map((u: { id: string }) => u.id)).toContain(id);
    // 게스트는 회원 목록에 없고 게스트 목록에 있다
    const g = await api('POST', '/auth/guest', { body: { deviceId: 'admin-list-guest-device' } });
    const members = await api('GET', '/admin/users?kind=members', { headers: ADMIN });
    expect(members.body.items.map((u: { id: string }) => u.id)).not.toContain(g.body.user.id);
    expect((await api('GET', '/admin/users?kind=guests', { headers: ADMIN })).body.items.map((u: { id: string }) => u.id)).toContain(g.body.user.id);
    expect((await api('GET', '/admin/users?kind=nope', { headers: ADMIN })).status).toBe(400);
  });

  it('회원 상세는 주문·질문권 원장·권한·이용량을 보여 주고 생년월일은 넣지 않는다', async () => {
    const r = await api('POST', '/auth/signup', { body: { email: 'member-detail@example.com', password: 'password123' } });
    const id = r.body.user.id as string;
    const token = r.body.accessToken as string;
    await api('POST', '/profiles', { token, body: { name: '상세본인', relation: 'self', birth: { calendar: 'solar', year: 1991, month: 7, day: 23, hour: 9, minute: 15, gender: 'female' } } });
    const o = await api('POST', '/orders', { token, body: { productId: 'chat_pack_10' } });
    await api('POST', '/payments/confirm', { token, body: { provider: 'mock', orderId: o.body.order.id, amount: o.body.order.amount } });
    await api('POST', `/admin/users/${id}/credits`, { headers: ADMIN, body: { amount: 2, memo: '문의 보상' } });
    await flushBackground();

    const d = await api('GET', `/admin/users/${id}`, { headers: ADMIN });
    expect(d.status).toBe(200);
    expect(d.body.user).toMatchObject({ id, email: 'member-detail@example.com', paidOrders: 1 });
    expect(d.body.profiles).toEqual([expect.objectContaining({ name: '상세본인', relation: 'self' })]);
    expect(JSON.stringify(d.body.profiles)).not.toContain('1991');
    expect(d.body.orders[0]).toMatchObject({ id: o.body.order.id, status: 'paid', userEmail: 'member-detail@example.com', refundRequestedAt: null });
    expect(d.body.ledger[0]).toMatchObject({ delta: 2, reason: 'bonus', memo: '문의 보상' });
    expect(d.body.activity).toEqual({ tarot: 0, chatAnswers: 0, reports: 0 });
    expect((await api('GET', '/admin/users/no-such-user', { headers: ADMIN })).status).toBe(404);
  });

  it('주문 목록은 상태로 거르고 주문 번호·회원 이메일로 찾는다', async () => {
    const r = await api('POST', '/auth/signup', { body: { email: 'order-list@example.com', password: 'password123' } });
    const token = r.body.accessToken as string;
    const paid = await api('POST', '/orders', { token, body: { productId: 'chat_pack_10' } });
    await api('POST', '/payments/confirm', { token, body: { provider: 'mock', orderId: paid.body.order.id, amount: paid.body.order.amount } });
    const pending = await api('POST', '/orders', { token, body: { productId: 'chat_pack_10' } });
    await flushBackground();

    const mine = await api('GET', '/admin/orders?q=order-list@', { headers: ADMIN });
    expect(mine.body.items.map((x: { id: string }) => x.id).sort()).toEqual([paid.body.order.id, pending.body.order.id].sort());
    const onlyPaid = await api('GET', '/admin/orders?q=order-list@&status=paid', { headers: ADMIN });
    expect(onlyPaid.body).toMatchObject({ total: 1, items: [{ id: paid.body.order.id, userId: r.body.user.id, userEmail: 'order-list@example.com', providerLabel: '테스트 결제' }] });
    expect((await api('GET', `/admin/orders?q=${pending.body.order.id}`, { headers: ADMIN })).body.items[0]).toMatchObject({ status: 'pending' });
  });
});
