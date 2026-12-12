/**
 * 문의하기(/support/inquiries, 관리자 /admin/inquiries) — docs/features/support.md
 * - 게스트도 남길 수 있고, 남의 문의는 404. 본문 5~2,000자, 유형 3가지, 연락받을 이메일(선택) 형식 확인
 * - 관련 주문은 내 주문만. 계정당 1시간 5건(동시에 보내도 넘지 않음)
 * - 운영 알림은 '새 문의 1건 · 유형'뿐이고 본문·이메일이 없다
 * - 관리자: 관리자만, 유형·상태 필터, 답변을 쓰면 답변 완료, 답변 없이 답변 완료는 400, 답변이 달리면 안내 메일(답변 내용 없음)
 * - 게스트로 남긴 문의는 로그인하면 회원 계정으로 옮겨지고, 탈퇴하면 지워지고, 처리를 마친 문의는 3년 뒤 정리된다
 *   TEST_D1=1 npx vitest run test/support.test.ts
 */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations, type Db } from '../src/db/local.js';
import { inquiries } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { flushBackground } from '../src/lib/alert.js';
import { newId } from '../src/lib/ids.js';
import { INQUIRY_RETENTION_MS } from '../src/modules/ops/service.js';

const ALERT_URL = 'https://alerts.example.com/support';
const ADMIN = { 'x-admin-token': 'admin-secret-for-support-test-0123456789' };
const SECRET_BODY = '결제한 리포트가 열리지 않아요. 제 이름은 홍길동이고 연락처는 010-0000-0000 이에요.';

let app: App;
let db: Db;
let close: () => Promise<void>;
const alerts: string[] = [];
const realFetch = globalThis.fetch;

const baseEnv = { __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '', SIGNUP_BONUS_CREDITS: '0', ADMIN_API_TOKEN: ADMIN['x-admin-token'], OPS_ALERT_WEBHOOK_URL: ALERT_URL };

beforeAll(async () => {
  ({ db, close } = createDb(':memory:'));
  await runMigrations(db);
  await seedProducts(db);
  app = buildApp({ config: loadConfig({ ...baseEnv, RESEND_API_KEY: '', MAIL_FROM: '' }), db });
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

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
const call = async (target: App, method: Method, url: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
  const res = await target.inject({
    method,
    url: `/api/v1${url}`,
    headers: { ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...(opts.headers ?? {}) },
    ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
  });
  return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
};
const api = (method: Method, url: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) => call(app, method, url, opts);

let seq = 0;
const guest = async (target: App = app) => {
  const r = await call(target, 'POST', '/auth/guest', { body: { deviceId: `support-device-${++seq}-${Date.now()}` } });
  return { token: r.body.accessToken as string, userId: r.body.user.id as string };
};
const member = async () => {
  const email = `support${++seq}@example.com`;
  const r = await api('POST', '/auth/signup', { body: { email, password: 'password123' } });
  return { email, token: r.body.accessToken as string, userId: r.body.user.id as string };
};
const ask = (token: string, body: Record<string, unknown>) => api('POST', '/support/inquiries', { token, body });

describe('문의 남기기·내 문의 내역', () => {
  it('게스트도 남기고, 목록·상세에서 보며, 남의 문의는 404 다', async () => {
    const g = await guest();
    const r = await ask(g.token, { type: 'error', body: `  ${SECRET_BODY}\n두 번째 줄  `, contactEmail: 'me@example.com' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ type: 'error', status: 'open', answer: null, answeredAt: null, contactEmail: 'me@example.com', order: null });
    expect(r.body.body).toBe(`${SECRET_BODY}\n두 번째 줄`);
    expect(r.body.preview.length).toBeLessThanOrEqual(61);

    const list = await api('GET', '/support/inquiries', { token: g.token });
    expect(list.status).toBe(200);
    expect(list.body.map((i: { id: string }) => i.id)).toEqual([r.body.id]);
    expect(list.body[0]).not.toHaveProperty('body');

    const detail = await api('GET', `/support/inquiries/${r.body.id}`, { token: g.token });
    expect(detail.body.body).toBe(r.body.body);

    const other = await guest();
    expect((await api('GET', `/support/inquiries/${r.body.id}`, { token: other.token })).status).toBe(404);
    expect((await api('GET', '/support/inquiries', { token: other.token })).body).toEqual([]);
  });

  it('세션 없이는 401 이다', async () => {
    expect((await api('POST', '/support/inquiries', { body: { type: 'error', body: SECRET_BODY } })).status).toBe(401);
    expect((await api('GET', '/support/inquiries')).status).toBe(401);
  });

  it('입력을 확인한다 — 유형, 본문 5~2,000자, 이메일 형식, 빈 이메일은 없는 것으로', async () => {
    const g = await guest();
    const bad = async (body: Record<string, unknown>) => {
      const r = await ask(g.token, body);
      expect(r.status).toBe(400);
      expect(r.body.error.message).toMatch(/[가-힣]/);
      return r.body.error.message as string;
    };
    expect(await bad({ type: 'review', body: SECRET_BODY })).toBe('문의 유형을 골라 주세요.');
    expect(await bad({ type: 'feedback', body: '  짧아  ' })).toContain('5자 이상');
    expect(await bad({ type: 'feedback', body: '가'.repeat(2001) })).toContain('2,000자');
    expect(await bad({ type: 'feedback', body: SECRET_BODY, contactEmail: 'not-an-email' })).toBe('올바른 이메일 주소를 입력해 주세요.');
    const ok = await ask(g.token, { type: 'feedback', body: '가'.repeat(2000), contactEmail: '' });
    expect(ok.status).toBe(201);
    expect(ok.body.contactEmail).toBeNull();
  });

  it('관련 주문은 내 주문만 고를 수 있다', async () => {
    const m = await member();
    const o = await api('POST', '/orders', { token: m.token, body: { productId: 'chat_pack_10' } });
    expect(o.status).toBe(201);
    const orderId = o.body.order.id as string;
    const mine = await ask(m.token, { type: 'refund', body: '실수로 결제했어요. 환불을 요청해요.', orderId });
    expect(mine.status).toBe(201);
    expect(mine.body.order).toMatchObject({ id: orderId, amount: o.body.order.amount });

    const g = await guest();
    const theirs = await ask(g.token, { type: 'refund', body: '다른 사람 주문으로 문의해 봐요.', orderId });
    expect(theirs.status).toBe(404);
  });

  it('계정당 1시간에 5건까지 — 동시에 보내도 넘지 않는다', async () => {
    const g = await guest();
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => ask(g.token, { type: 'feedback', body: `의견 보내기 ${i}번째 글이에요.` })));
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(5);
    expect(statuses.filter((s) => s !== 201).every((s) => s === 429 || s === 409)).toBe(true);
    const limited = results.find((r) => r.status === 429);
    if (limited) expect(limited.body.error.message).toContain('1시간에 5건');
    const after = await ask(g.token, { type: 'feedback', body: '한도를 넘긴 뒤의 글이에요.' });
    expect(after.status).toBe(429);
    expect(await db.select().from(inquiries).where(eq(inquiries.userId, g.userId))).toHaveLength(5);
  });

  it('운영 알림은 유형만 — 본문·이메일이 들어가지 않는다', async () => {
    const g = await guest();
    await ask(g.token, { type: 'refund', body: SECRET_BODY, contactEmail: 'secret-person@example.com' });
    await flushBackground();
    const sent = alerts.filter((a) => a.includes('새 문의'));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('새 문의 1건 · 환불 요청');
    expect(sent[0]).not.toContain('홍길동');
    expect(sent[0]).not.toContain('secret-person');
  });
});

describe('관리자 문의 관리', () => {
  it('관리자만 볼 수 있다', async () => {
    const m = await member();
    expect((await api('GET', '/admin/inquiries', { token: m.token })).status).toBe(403);
    expect((await api('GET', '/admin/inquiries')).status).toBe(403);
  });

  it('유형·상태로 거르고, 답변을 쓰면 답변 완료가 되어 사용자 화면에 보인다', async () => {
    const g = await guest();
    const q = await ask(g.token, { type: 'error', body: '오늘의 운세 화면이 열리지 않아요.', contactEmail: 'reply@example.com' });
    const id = q.body.id as string;

    const list = await api('GET', '/admin/inquiries?type=error&status=open', { headers: ADMIN });
    expect(list.status).toBe(200);
    expect(list.body.items.some((i: { id: string }) => i.id === id)).toBe(true);
    expect(list.body.items.every((i: { type: string; status: string }) => i.type === 'error' && i.status === 'open')).toBe(true);
    expect(list.body.openCount).toBeGreaterThanOrEqual(1);
    const row = list.body.items.find((i: { id: string }) => i.id === id);
    expect(row).toMatchObject({ userId: g.userId, userProvider: 'guest', hasOrder: false });
    expect(row).not.toHaveProperty('body');

    const byUser = await api('GET', `/admin/inquiries?q=${g.userId.slice(0, 13)}`, { headers: ADMIN });
    expect(byUser.body.items.map((i: { id: string }) => i.id)).toContain(id);
    expect((await api('GET', '/admin/inquiries?type=refund', { headers: ADMIN })).body.items.some((i: { id: string }) => i.id === id)).toBe(false);

    const detail = await api('GET', `/admin/inquiries/${id}`, { headers: ADMIN });
    expect(detail.body).toMatchObject({ body: '오늘의 운세 화면이 열리지 않아요.', contactEmail: 'reply@example.com', answer: null, order: null });

    // 답변 없이 답변 완료로 바꿀 수 없다, 빈 요청은 400
    expect((await api('PATCH', `/admin/inquiries/${id}`, { headers: ADMIN, body: { status: 'answered' } })).status).toBe(400);
    expect((await api('PATCH', `/admin/inquiries/${id}`, { headers: ADMIN, body: {} })).status).toBe(400);

    const answered = await api('PATCH', `/admin/inquiries/${id}`, { headers: ADMIN, body: { answer: '  확인해 보니 일시적인 오류였어요. 지금은 열려요.  ' } });
    expect(answered.status).toBe(200);
    expect(answered.body).toMatchObject({ status: 'answered', answer: '확인해 보니 일시적인 오류였어요. 지금은 열려요.' });
    expect(answered.body.answeredAt).toEqual(expect.any(Number));

    const seen = await api('GET', `/support/inquiries/${id}`, { token: g.token });
    expect(seen.body).toMatchObject({ status: 'answered', answer: '확인해 보니 일시적인 오류였어요. 지금은 열려요.' });
    expect(seen.body.answeredAt).toEqual(expect.any(String));

    const closed = await api('PATCH', `/admin/inquiries/${id}`, { headers: ADMIN, body: { status: 'closed' } });
    expect(closed.body).toMatchObject({ status: 'closed', answer: '확인해 보니 일시적인 오류였어요. 지금은 열려요.' });
    expect((await api('PATCH', '/admin/inquiries/0190a0a0-0000-7000-8000-000000000000', { headers: ADMIN, body: { status: 'closed' } })).status).toBe(404);
  });

  it('관련 주문은 관리자 상세에 주문 한 줄로 나온다', async () => {
    const m = await member();
    const o = await api('POST', '/orders', { token: m.token, body: { productId: 'chat_pack_10' } });
    const q = await ask(m.token, { type: 'refund', body: '이 결제를 환불하고 싶어요.', orderId: o.body.order.id });
    const detail = await api('GET', `/admin/inquiries/${q.body.id}`, { headers: ADMIN });
    expect(detail.body.hasOrder).toBe(true);
    expect(detail.body.order).toMatchObject({ id: o.body.order.id, userId: m.userId, userEmail: m.email });
  });
});

describe('답변 안내 메일', () => {
  it('메일이 켜져 있고 연락받을 이메일이 있으면 답변이 바뀔 때만 보낸다(답변 내용은 넣지 않는다)', async () => {
    const mailDb = createDb(':memory:');
    await runMigrations(mailDb.db);
    await seedProducts(mailDb.db);
    const mailApp = buildApp({
      config: loadConfig({ ...baseEnv, RESEND_API_KEY: 're_test_key', MAIL_FROM: '달달사주 <no-reply@daldalsaju.test>', PUBLIC_WEB_URL: 'https://daldalsaju.test/' }),
      db: mailDb.db,
    });
    try {
      const outbox = mailApp.ctx.services.mail.outbox;
      const g = await guest(mailApp);
      const withEmail = await call(mailApp, 'POST', '/support/inquiries', { token: g.token, body: { type: 'feedback', body: '이런 기능이 있으면 좋겠어요.', contactEmail: 'notify@example.com' } });
      const withoutEmail = await call(mailApp, 'POST', '/support/inquiries', { token: g.token, body: { type: 'feedback', body: '이메일 없이 남긴 의견이에요.' } });

      await call(mailApp, 'PATCH', `/admin/inquiries/${withEmail.body.id}`, { headers: ADMIN, body: { answer: '비밀 답변 내용이에요.' } });
      await call(mailApp, 'PATCH', `/admin/inquiries/${withEmail.body.id}`, { headers: ADMIN, body: { answer: '비밀 답변 내용이에요.', status: 'closed' } });
      await call(mailApp, 'PATCH', `/admin/inquiries/${withoutEmail.body.id}`, { headers: ADMIN, body: { answer: '답변이에요.' } });
      await flushBackground();

      expect(outbox).toHaveLength(1);
      expect(outbox[0]!.to).toBe('notify@example.com');
      expect(outbox[0]!.text).toContain('https://daldalsaju.test/support');
      expect(outbox[0]!.text).not.toContain('비밀 답변');
    } finally {
      await mailApp.close();
      await mailDb.close();
    }
  });
});

describe('계정 정리', () => {
  it('게스트로 남긴 문의는 로그인하면 회원 계정으로 옮겨진다', async () => {
    const m = await member();
    const g = await guest();
    const q = await ask(g.token, { type: 'feedback', body: '게스트로 남긴 의견이에요.' });
    const login = await api('POST', '/auth/login', { token: g.token, body: { email: m.email, password: 'password123' } });
    expect(login.status).toBe(200);
    const list = await api('GET', '/support/inquiries', { token: login.body.accessToken });
    expect(list.body.map((i: { id: string }) => i.id)).toContain(q.body.id);
  });

  it('탈퇴하면 문의를 지운다', async () => {
    const m = await member();
    await ask(m.token, { type: 'error', body: '탈퇴 전에 남긴 문의예요.' });
    expect(await db.select().from(inquiries).where(eq(inquiries.userId, m.userId))).toHaveLength(1);
    expect((await api('DELETE', '/auth/me', { token: m.token })).status).toBe(204);
    expect(await db.select().from(inquiries).where(eq(inquiries.userId, m.userId))).toHaveLength(0);
  });

  it('처리를 마친 문의는 3년 뒤 정리하고, 답변 대기 문의는 남긴다', async () => {
    const g = await guest();
    const old = Date.now() - INQUIRY_RETENTION_MS - 60_000;
    const done = newId();
    const waiting = newId();
    const recent = newId();
    await db.insert(inquiries).values([
      { id: done, userId: g.userId, type: 'error', body: '오래전에 처리한 문의', status: 'closed', answer: '답변', answeredAt: old, createdAt: old, updatedAt: old },
      { id: waiting, userId: g.userId, type: 'error', body: '오래된 답변 대기 문의', status: 'open', createdAt: old, updatedAt: old },
      { id: recent, userId: g.userId, type: 'error', body: '최근에 처리한 문의', status: 'answered', answer: '답변', answeredAt: Date.now(), createdAt: old, updatedAt: Date.now() },
    ]);
    await app.ctx.services.ops.cleanup();
    const left = (await db.select({ id: inquiries.id }).from(inquiries).where(eq(inquiries.userId, g.userId))).map((r) => r.id).sort();
    expect(left).toEqual([waiting, recent].sort());
  });
});
