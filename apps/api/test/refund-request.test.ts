/**
 * 환불 요청(POST /orders/:id/refund-request) — 결제 내역의 '환불 요청' 버튼
 * - 결제 완료 주문에만 요청할 수 있고, 주문에 요청 시각이 남으며 운영자에게 알림이 한 번 간다(알림에 이메일 없음)
 * - 같은 주문에 다시 요청해도 알림은 다시 가지 않는다
 * - 남의 주문은 404, 결제 전 주문은 409, 인앱결제 주문은 400(스토어에서 환불), 사유가 목록에 없으면 400
 * - 운영자가 환불하면 주문은 refunded 가 된다
 *   TEST_D1=1 npx vitest run test/refund-request.test.ts
 */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations, type Db } from '../src/db/local.js';
import { orders } from '../src/db/schema.js';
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

describe('환불 요청', () => {
  it('결제 완료 주문에 요청하면 요청 시각이 남고 운영 알림이 한 번 간다', async () => {
    const m = await member();
    const orderId = await buy(m.token, 'report_saju_lifetime', m.profileId);
    expect((await api('GET', '/orders', { token: m.token })).body[0].refundRequestedAt).toBeNull();

    const r = await request(m.token, orderId, 'unsatisfied');
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('paid');
    expect(r.body.refundRequestedAt).toEqual(expect.any(String));
    const [row] = await db.select().from(orders).where(eq(orders.id, orderId));
    expect(row!.metadata).toMatchObject({ refundReason: 'unsatisfied' });

    const sent = await refundAlerts();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain(orderId);
    expect(sent[0]).toContain('내용이 기대와 달라요');
    expect(sent[0]).not.toContain(m.email);

    // 다시 요청해도 같은 답이고 알림은 더 가지 않는다
    alerts.length = 0;
    const again = await request(m.token, orderId, 'other');
    expect(again.status).toBe(200);
    expect(again.body.refundRequestedAt).toBe(r.body.refundRequestedAt);
    expect(await refundAlerts()).toHaveLength(0);

    // 목록에도 요청 시각이 보이고, 운영자가 환불하면 refunded 가 된다
    expect((await api('GET', '/orders', { token: m.token })).body.find((o: { id: string }) => o.id === orderId).refundRequestedAt).toBe(r.body.refundRequestedAt);
    expect((await api('POST', `/admin/orders/${orderId}/refund`, { headers: ADMIN, body: { reason: '고객 요청' } })).status).toBe(200);
    expect((await api('GET', `/orders/${orderId}`, { token: m.token })).body.status).toBe('refunded');
    // 환불된 주문에는 다시 요청할 수 없다
    expect((await request(m.token, orderId)).status).toBe(409);
  });

  it('남의 주문·결제 전 주문·인앱결제 주문·목록에 없는 사유는 거절한다', async () => {
    const a = await member();
    const b = await member();
    const orderId = await buy(a.token, 'chat_pack_10');
    expect((await request(b.token, orderId)).status).toBe(404);
    expect((await request(a.token, orderId, '그냥')).status).toBe(400);

    const pending = await api('POST', '/orders', { token: a.token, body: { productId: 'report_saju_lifetime', profileId: a.profileId } });
    expect((await request(a.token, pending.body.order.id)).status).toBe(409);

    await db.update(orders).set({ provider: 'iap_apple' }).where(eq(orders.id, orderId));
    const iap = await request(a.token, orderId);
    expect(iap.status).toBe(400);
    expect(iap.body.error.message).toContain('App Store');
    expect(await refundAlerts()).toHaveLength(0);
  });
});
