/**
 * 보안 점검(2026-11-30) 조치 회귀 테스트 — 저장 공간 고갈(긴 입력·주문·푸시 토큰), 재설정 메일 폭탄, 설정하지 않은 결제사 웹훅.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations, type Db } from '../src/db/local.js';
import { orders, pushTokens } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { createResetMailThrottle, RESET_MAIL_MAX, RESET_MAIL_WINDOW_MS } from '../src/modules/auth/loginThrottle.js';
import { MAX_UNPAID_ORDERS_PER_DAY } from '../src/modules/commerce/service.js';
import { MAX_TOKENS_PER_USER } from '../src/modules/push/service.js';

let app: App;
let db: Db;

beforeAll(async () => {
  const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '', SIGNUP_BONUS_CREDITS: '0' });
  db = createDb(':memory:').db;
  await runMigrations(db);
  await seedProducts(db);
  app = await buildApp({ config, db });
});
afterAll(() => app.close());

const api = async (method: 'GET' | 'POST' | 'DELETE', url: string, opts: { token?: string; body?: unknown } = {}) => {
  const res = await app.inject({ method, url: `/api/v1${url}`, headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {}, ...(opts.body !== undefined ? { payload: opts.body as object } : {}) });
  return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
};
let seq = 0;
async function member() {
  const r = await api('POST', '/auth/signup', { body: { email: `harden${++seq}@example.com`, password: 'password123', nickname: '테스트' } });
  return { token: r.body.accessToken as string, userId: r.body.user.id as string };
}

describe('저장 공간 고갈 방지', () => {
  it('ID 칸에 아주 긴 값을 넣으면 저장하지 않고 400 으로 거절한다', async () => {
    const { token } = await member();
    const big = 'A'.repeat(100_000);
    expect((await api('POST', '/orders', { token, body: { productId: 'chat_pack_10', readingId: big } })).status).toBe(400);
    expect((await api('POST', '/orders', { token, body: { productId: 'chat_pack_10', profileId: big } })).status).toBe(400);
    expect((await api('POST', '/push/tokens', { token, body: { token: big, platform: 'android' } })).status).toBe(400);
  });

  it('주문에는 상품에 필요한 대상만 저장한다(질문권 팩에 넣은 readingId·profileId 는 버린다)', async () => {
    const { token } = await member();
    const r = await api('POST', '/orders', { token, body: { productId: 'chat_pack_10', readingId: 'x'.repeat(64), profileId: 'y'.repeat(64) } });
    expect(r.status).toBe(201);
    const [row] = await db.select().from(orders).where(eq(orders.id, r.body.order.id));
    expect(JSON.stringify(row!.metadata ?? {})).not.toMatch(/x{64}|y{64}/);
  });

  it(`결제하지 않은 주문은 24시간에 ${MAX_UNPAID_ORDERS_PER_DAY}건까지만 만들 수 있다(실패 처리해도 센다)`, async () => {
    const { token } = await member();
    for (let i = 0; i < MAX_UNPAID_ORDERS_PER_DAY; i++) {
      const o = await api('POST', '/orders', { token, body: { productId: 'chat_pack_10' } });
      expect(o.status).toBe(201);
      if (i % 2 === 0) await api('POST', '/payments/fail', { token, body: { orderId: o.body.order.id, code: 'USER_CANCEL' } });
    }
    const over = await api('POST', '/orders', { token, body: { productId: 'chat_pack_10' } });
    expect(over.status).toBe(429);
    expect(over.body.error.message).toMatch(/[가-힣]/);
  });

  it(`푸시 토큰은 사용자당 최근 ${MAX_TOKENS_PER_USER}개만 남긴다`, async () => {
    const { token, userId } = await member();
    for (let i = 0; i < MAX_TOKENS_PER_USER + 5; i++) expect((await api('POST', '/push/tokens', { token, body: { token: `device-token-${userId}-${i}`, platform: 'android' } })).status).toBe(204);
    const rows = await db.select().from(pushTokens).where(eq(pushTokens.userId, userId));
    expect(rows).toHaveLength(MAX_TOKENS_PER_USER);
    expect(rows.map((r) => r.token)).toContain(`device-token-${userId}-${MAX_TOKENS_PER_USER + 4}`);
  });

  it('결제 실패 사유 문구는 길이를 제한한다', async () => {
    const { token } = await member();
    const o = await api('POST', '/orders', { token, body: { productId: 'chat_pack_10' } });
    expect((await api('POST', '/payments/fail', { token, body: { orderId: o.body.order.id, message: '가'.repeat(5000) } })).status).toBe(400);
  });
});

describe('비밀번호 재설정 메일 폭탄 방지', () => {
  it(`같은 이메일은 시간 창 안에서 ${RESET_MAIL_MAX}통까지만, 창이 지나면 다시 보낼 수 있다(대소문자·공백은 같은 주소로 센다)`, async () => {
    let now = 1_000_000;
    const throttle = createResetMailThrottle(db, () => now);
    const results: boolean[] = [];
    for (let i = 0; i < RESET_MAIL_MAX + 2; i++) results.push(await throttle.take(i % 2 ? ' Victim@Example.com ' : 'victim@example.com'));
    expect(results).toEqual([...Array(RESET_MAIL_MAX).fill(true), false, false]);
    expect(await throttle.take('other@example.com')).toBe(true);
    now += RESET_MAIL_WINDOW_MS + 1;
    expect(await throttle.take('victim@example.com')).toBe(true);
  });
});

describe('결제사 웹훅', () => {
  it('설정하지 않은 결제사 경로는 404 이고, 알 수 없는 경로 이름도 내부 목록을 드러내지 않는다', async () => {
    for (const p of ['toss', 'portone', 'groble']) {
      const r = await app.inject({ method: 'POST', url: `/api/v1/payments/webhooks/${p}`, headers: { 'content-type': 'application/json' }, payload: '{}' });
      expect(r.statusCode).toBe(404);
    }
    const evil = await app.inject({ method: 'POST', url: '/api/v1/payments/webhooks/evil', headers: { 'content-type': 'application/json' }, payload: '{}' });
    expect(evil.body).not.toMatch(/toss|portone|groble|mock|Invalid/);
  });
});
