/**
 * 관리자 통계(GET /admin/stats) — 웹 /admin 화면이 쓴다(docs/features/ops.md 「관리자 통계」).
 *  - 관리자(role admin 또는 x-admin-token)만 볼 수 있다
 *  - 오늘(KST)을 포함한 최근 7·14·30일의 날짜별 가입·결제·매출과 누적 합계를 돌려준다
 *  - 최근 주문 목록에는 회원 이메일을 넣지 않는다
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
    expect(order).toMatchObject({ status: 'paid', amount: 3900, providerLabel: '테스트 결제' });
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
