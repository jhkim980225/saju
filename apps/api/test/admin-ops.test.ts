/**
 * 관리자 운영 상태(GET /admin/ops)와 대시보드 '확인할 일'(GET /admin/todo) — docs/features/ops.md 「운영 상태」.
 *  - 관리자만 본다(403)
 *  - 예약 작업은 실행마다 cron_runs 에 한 줄 남고, 작업·기록이 실패해도 예외를 던지지 않는다. 오류 글에는 SQL 값이 남지 않는다
 *  - 예상 주기보다 오래 실행되지 않은 작업은 '지연', 설정이 꺼진 작업은 '꺼짐'
 *  - 90일 지난 실행 기록은 ops.cleanup 이 지운다
 *  - 결제 웹훅 목록에는 시각·종류·상품·금액·처리 결과만 있고 결제자 정보는 없다. 같은 이벤트를 다시 받으면 '중복'(개인정보 없는 표시 행, 30일 보관),
 *    사주 저장 전에 결제한 주문('pending:' 권한)은 '대상 미정', 지급하지 않은 결제(DUPLICATE_PAYMENT)는 '환불 필요'
 *  - 확인할 일의 마감은 콘텐츠 점검의 마감 목록과 같고, 가장 가까운 일과 30일 이내·기한 지난 일만 띄운다
 */
import { readFileSync } from 'node:fs';
import { CRON_JOB_NAMES } from '@saju/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import type { Db } from '../src/db/client.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { cronRuns, entitlements, inquiries, loginFailures, orders, webhookEvents } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { newId } from '../src/lib/ids.js';
import { CRON_JOBS, createAdminOpsService } from '../src/modules/adminOps/service.js';
import { DUPLICATE_EVENT_MAX } from '../src/modules/commerce/service.js';

const ADMIN = { 'x-admin-token': 'admin-secret-for-ops-page' };
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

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
  return { status: res.statusCode, headers: res.headers, body: res.body ? (JSON.parse(res.body) as any) : null };
};

const addRun = (name: string, startedAt: number, ok = 1, error: string | null = null) =>
  db.insert(cronRuns).values({ id: newId(), name, startedAt, finishedAt: startedAt + 1200, ok, error });

describe('관리자 운영 상태 — 권한', () => {
  it('관리자가 아니면 볼 수 없다', async () => {
    for (const url of ['/admin/ops', '/admin/todo']) {
      expect((await api('GET', url)).status).toBe(403);
      expect((await api('GET', url, { headers: { 'x-admin-token': 'wrong' } })).status).toBe(403);
    }
    const m = await api('POST', '/auth/signup', { body: { email: 'ops-plain@example.com', password: 'password123' } });
    expect((await api('GET', '/admin/ops', { token: m.body.accessToken })).status).toBe(403);
    expect((await api('GET', '/admin/todo', { token: m.body.accessToken })).status).toBe(403);
  });

  it('관리자는 기간별 운영 상태를 받고, 기간은 7·14·30일만 된다', async () => {
    const res = await api('GET', '/admin/ops?days=14', { headers: ADMIN });
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.days).toBe(14);
    expect(res.body.daily).toHaveLength(14);
    expect(res.body.cronJobs.map((j: { name: string }) => j.name)).toEqual([...CRON_JOB_NAMES]);
    expect((await api('GET', '/admin/ops?days=5', { headers: ADMIN })).status).toBe(400);
  });
});

describe('예약 실행 기록', () => {
  beforeEach(async () => {
    await db.delete(cronRuns);
  });

  it('작업마다 한 줄을 남기고, 실패해도 예외 없이 짧은 오류 이름만 남긴다', async () => {
    const { adminOps } = app.ctx.services;
    let ran = false;
    await adminOps.track('결제 확인 지연', async () => {
      ran = true;
    });
    // DB 오류 글(drizzle)에는 쿼리 값이 들어 있다 — 기록에는 남지 않아야 한다
    const leak = Object.assign(new Error(`Failed query: select * from users where email = ?\nparams: secret@example.com,1990-01-01${'x'.repeat(400)}`), { name: 'DrizzleQueryError' });
    await expect(adminOps.track('묶음 알림 정리', () => Promise.reject(leak))).resolves.toBeUndefined();

    expect(ran).toBe(true);
    const rows = await db.select().from(cronRuns);
    expect(rows).toHaveLength(2);
    const ok = rows.find((r) => r.name === '결제 확인 지연')!;
    expect(ok).toMatchObject({ ok: 1, error: null });
    expect(ok.finishedAt).toBeGreaterThanOrEqual(ok.startedAt);
    const failed = rows.find((r) => r.name === '묶음 알림 정리')!;
    expect(failed.ok).toBe(0);
    expect(failed.error).toMatch(/^DrizzleQueryError/);
    expect(failed.error!.length).toBeLessThanOrEqual(200);
    expect(failed.error).not.toContain('secret@example.com');
    expect(failed.error).not.toContain('1990-01-01');
  });

  it('기록이 실패해도(DB 장애) 예약 작업은 실행되고 예외를 던지지 않는다', async () => {
    const broken = new Proxy({} as Db, {
      get: () => () => {
        throw new Error('D1 장애');
      },
    });
    const svc = createAdminOpsService(broken, { push: () => false, toss: () => false });
    let ran = false;
    await expect(
      svc.track('운영 하루 요약', async () => {
        ran = true;
      }),
    ).resolves.toBeUndefined();
    expect(ran).toBe(true);
  });

  it('예상 주기보다 오래 실행되지 않은 작업은 지연, 꺼진 작업은 꺼짐으로 판정한다', async () => {
    const T = Date.now();
    const svc = createAdminOpsService(db, { push: () => false, toss: () => true }, () => T);
    await addRun('결제 확인 지연', T - 40 * MIN); // 10분 작업이 40분째 없음 → 지연
    await addRun('운영 하루 요약', T - 2 * 60 * MIN); // 하루 작업 2시간 전 → 정상
    await addRun('운영 집계 정리', T - 3 * 60 * MIN, 0, 'Error: 실패'); // 마지막 실행 실패
    await addRun('운영 집계 정리', T - 26 * 60 * MIN); // 기간 안 실행 수에만 들어간다

    const o = await svc.overview(7);
    const job = (name: string) => o.cronJobs.find((j) => j.name === name)!;
    expect(job('결제 확인 지연')).toMatchObject({ status: 'delayed', delayed: true, lastOk: true, lastDurationMs: 1200 });
    expect(job('운영 하루 요약')).toMatchObject({ status: 'ok', delayed: false });
    expect(job('운영 집계 정리')).toMatchObject({ status: 'failed', delayed: false, lastError: 'Error: 실패', runs: 2, failures: 1 });
    // 기록을 시작한 지 26시간 — 기록이 한 번도 없는 10분 작업·하루 작업은 지연이다
    expect(job('묶음 알림 정리')).toMatchObject({ status: 'delayed', lastStartedAt: null });
    expect(job('매일 저녁 질문권')).toMatchObject({ status: 'delayed' });
    // 푸시가 꺼져 있으면 기록이 없어도 지연이 아니다
    expect(job('오늘의 운세 푸시')).toMatchObject({ status: 'off', enabled: false, delayed: false });
    expect(job('토스 환불 확인')).toMatchObject({ status: 'delayed', enabled: true });

    const todo = await svc.todo();
    expect(todo.delayedCronJobs).toBe(4);
    expect(todo.failedCronJobs).toBe(1);
  });

  it('기록을 시작한 지 한 주기가 안 됐으면 기록 없는 작업은 지연이 아니다(배포 직후)', async () => {
    const T = Date.now();
    const svc = createAdminOpsService(db, { push: () => true, toss: () => false }, () => T);
    await addRun('결제 확인 지연', T - 5 * MIN);
    const o = await svc.overview(7);
    expect(o.cronJobs.find((j) => j.name === '매일 저녁 질문권')).toMatchObject({ status: 'never', delayed: false });
    expect(o.cronJobs.find((j) => j.name === '오늘의 운세 푸시')).toMatchObject({ status: 'never', enabled: true });
    expect(o.cronJobs.filter((j) => j.delayed)).toHaveLength(0);
  });

  it('90일 지난 실행 기록은 정리 작업이 지운다', async () => {
    await addRun('운영 하루 요약', Date.now() - 91 * DAY);
    await addRun('운영 하루 요약', Date.now() - 89 * DAY);
    await app.ctx.services.ops.cleanup();
    const left = await db.select().from(cronRuns);
    expect(left).toHaveLength(1);
    expect(left[0]!.startedAt).toBeGreaterThan(Date.now() - 90 * DAY);
  });

  it('기록하는 작업 이름·크론 글이 공유 계약·worker.ts·wrangler.jsonc 와 같다', () => {
    expect(CRON_JOBS.map((j) => j.name)).toEqual([...CRON_JOB_NAMES]);
    const worker = readFileSync('src/worker.ts', 'utf8');
    const wrangler = readFileSync('wrangler.jsonc', 'utf8');
    for (const job of CRON_JOBS) {
      expect(worker).toContain(`run(services, '${job.name}'`);
      expect(wrangler).toContain(`"${job.cron}"`);
    }
  });
});

describe('결제 웹훅·대기 결제·로그인 잠금·확인할 일', () => {
  it('웹훅 목록은 주문의 상품·금액만 붙이고 결제자 정보와 내부 기록은 뺀다', async () => {
    const r = await api('POST', '/auth/signup', { body: { email: 'ops-buyer@example.com', password: 'password123' } });
    const o = await api('POST', '/orders', { token: r.body.accessToken, body: { productId: 'chat_pack_10' } });
    const orderId = o.body.order.id as string;
    await db.update(orders).set({ provider: 'groble', providerPaymentKey: 'groble-m-1' }).where(eq(orders.id, orderId));
    const t = Date.now();
    await db.insert(webhookEvents).values([
      {
        id: 'groble:evt-1',
        provider: 'groble',
        eventType: 'payment.completed',
        payload: { id: 'evt-1', data: { object: { merchantUid: 'groble-m-1', pricing: { finalAmount: 3900 }, buyer: { type: 'member', email: 'payer@example.com', name: '홍길동' } } } },
        processedAt: t,
        createdAt: t,
      },
      { id: 'groble:evt-2', provider: 'groble', eventType: 'payment.refunded', payload: { data: { object: { merchantUid: 'unknown', refund: { amount: 1000 } } } }, processedAt: null, createdAt: t + 1 },
      { id: 'groble:duplicate:x', provider: 'groble', eventType: 'DUPLICATE_PAYMENT', payload: { orderId }, processedAt: t, createdAt: t + 2 },
      { id: 'chat:u:req-1', provider: 'app', eventType: 'chat_request', payload: {}, processedAt: t, createdAt: t + 3 },
    ]);

    const res = await api('GET', '/admin/ops', { headers: ADMIN });
    expect(res.status).toBe(200);
    // 요청 ID 선점(app)은 빠지고, 지급하지 않은 결제 표시(DUPLICATE_PAYMENT)는 '환불 필요'로 들어간다
    expect(res.body.webhooks.map((w: { type: string }) => w.type)).toEqual(['DUPLICATE_PAYMENT', 'payment.refunded', 'payment.completed']);
    expect(res.body.webhooks[0]).toMatchObject({ result: 'refund_needed', orderId, productName: o.body.order.orderName });
    expect(res.body.webhooks[2]).toEqual({
      receivedAt: t,
      provider: 'groble',
      providerLabel: '웹(그로블)',
      type: 'payment.completed',
      productName: o.body.order.orderName,
      amount: 3900,
      orderId,
      result: 'processed',
    });
    expect(res.body.webhooks[1]).toMatchObject({ productName: null, amount: 1000, orderId: null, result: 'unprocessed' });
    expect(JSON.stringify(res.body)).not.toContain('payer@example.com');
    expect(JSON.stringify(res.body)).not.toContain('홍길동');
    expect(JSON.stringify(res.body)).not.toContain('ops-buyer@example.com');
  });

  it('확인 대기 결제와 로그인 잠금 수를 센다', async () => {
    const before = (await api('GET', '/admin/ops', { headers: ADMIN })).body;
    const r = await api('POST', '/auth/signup', { body: { email: 'ops-wait@example.com', password: 'password123' } });
    const o = await api('POST', '/orders', { token: r.body.accessToken, body: { productId: 'chat_pack_10' } });
    await db
      .update(orders)
      .set({ metadata: { awaitingAt: Date.now() - 40 * MIN } })
      .where(eq(orders.id, o.body.order.id));
    await db.insert(loginFailures).values([
      { emailHash: 'locked-hash', count: 10, windowStart: Date.now() - MIN },
      { emailHash: 'old-hash', count: 10, windowStart: Date.now() - 60 * MIN },
      { emailHash: 'few-hash', count: 3, windowStart: Date.now() - MIN },
    ]);
    const after = (await api('GET', '/admin/ops', { headers: ADMIN })).body;
    expect(after.pendingPayments - before.pendingPayments).toBe(1);
    expect(after.delayedPayments - before.delayedPayments).toBe(1);
    expect(after.lockedLogins - before.lockedLogins).toBe(1);
  });

  it('같은 웹훅을 다시 받으면 한 번만 처리하고 중복으로 남긴다(개인정보 없이, 이벤트마다 정해진 줄까지)', async () => {
    const r = await api('POST', '/auth/signup', { body: { email: 'ops-dup@example.com', password: 'password123' } });
    const o = await api('POST', '/orders', { token: r.body.accessToken, body: { productId: 'chat_pack_10' } });
    const orderId = o.body.order.id as string;
    const hook = { id: `dup-${orderId}`, orderId, status: 'DONE', amount: o.body.order.amount };
    const send = () => app.inject({ method: 'POST', url: '/api/v1/payments/webhooks/mock', headers: { 'content-type': 'application/json' }, payload: hook });
    expect((await send()).statusCode).toBe(200);
    const wallet = async () => (await api('GET', '/wallet', { token: r.body.accessToken })).body.credits as number;
    const credited = await wallet();
    for (let i = 0; i < DUPLICATE_EVENT_MAX + 2; i++) expect((await send()).statusCode).toBe(200);
    // 다시 처리하지 않았다
    expect(await wallet()).toBe(credited);

    const marks = await db.select().from(webhookEvents).where(eq(webhookEvents.eventType, 'DUPLICATE_EVENT'));
    const mine = marks.filter((m) => m.id.startsWith(`mock:${hook.id}#dup:`));
    expect(mine).toHaveLength(DUPLICATE_EVENT_MAX);
    for (const m of mine) expect(m.payload).toEqual({ of: `mock:${hook.id}`, type: 'MOCK' });

    const res = (await api('GET', '/admin/ops', { headers: ADMIN })).body;
    const rows = res.webhooks.filter((w: { orderId: string | null }) => w.orderId === orderId);
    expect(rows.filter((w: { result: string }) => w.result === 'duplicate')).toHaveLength(DUPLICATE_EVENT_MAX);
    expect(rows.filter((w: { result: string }) => w.result === 'processed')).toHaveLength(1);
    // 중복 줄도 처음 이벤트의 종류·상품·금액을 보인다
    expect(rows.find((w: { result: string }) => w.result === 'duplicate')).toMatchObject({ type: 'MOCK', productName: o.body.order.orderName, amount: o.body.order.amount });
    expect(JSON.stringify(res)).not.toContain('ops-dup@example.com');
  });

  it('중복 수신 표시는 30일이 지나면 정리 작업이 지운다(처음 이벤트 기록은 180일 보관)', async () => {
    const t = Date.now();
    await db.insert(webhookEvents).values([
      { id: 'groble:old-evt', provider: 'groble', eventType: 'payment.completed', payload: {}, processedAt: t - 31 * DAY, createdAt: t - 31 * DAY },
      { id: 'groble:old-evt#dup:1', provider: 'groble', eventType: 'DUPLICATE_EVENT', payload: { of: 'groble:old-evt', type: 'payment.completed' }, processedAt: t - 31 * DAY, createdAt: t - 31 * DAY },
      { id: 'groble:old-evt#dup:2', provider: 'groble', eventType: 'DUPLICATE_EVENT', payload: { of: 'groble:old-evt', type: 'payment.completed' }, processedAt: t - 29 * DAY, createdAt: t - 29 * DAY },
    ]);
    await app.ctx.services.ops.cleanup();
    const left = (await db.select({ id: webhookEvents.id }).from(webhookEvents)).map((r) => r.id);
    expect(left).toContain('groble:old-evt');
    expect(left).not.toContain('groble:old-evt#dup:1');
    expect(left).toContain('groble:old-evt#dup:2');
  });

  it('사주를 저장하기 전에 결제한 주문은 대상 미정으로 보이고, 사주를 정하면 처리함으로 바뀐다', async () => {
    const r = await api('POST', '/auth/signup', { body: { email: 'ops-pending@example.com', password: 'password123' } });
    const userId = r.body.user.id as string;
    const o = await api('POST', '/orders', { token: r.body.accessToken, body: { productId: 'chat_pack_10' } });
    const orderId = o.body.order.id as string;
    const t = Date.now() + 10_000;
    await db.update(orders).set({ status: 'paid', paidAt: t }).where(eq(orders.id, orderId));
    await db.insert(webhookEvents).values({ id: `mock:pending-${orderId}`, provider: 'mock', eventType: 'MOCK', payload: { orderId, amount: 3900 }, processedAt: t, createdAt: t });
    const key = `pending:report:yearly:2027:${orderId}`;
    await db.insert(entitlements).values({ id: newId(), userId, key, orderId });
    const row = async () => (await api('GET', '/admin/ops', { headers: ADMIN })).body.webhooks.find((w: { orderId: string | null }) => w.orderId === orderId);
    expect(await row()).toMatchObject({ result: 'pending_target', amount: 3900 });
    await db.update(entitlements).set({ key: `report:yearly:p1:2027` }).where(eq(entitlements.key, key));
    expect(await row()).toMatchObject({ result: 'processed' });
  });

  it('확인할 일 — 답변 대기 문의, 환불 요청, 마감(콘텐츠 점검과 같은 목록)', async () => {
    const before = (await api('GET', '/admin/todo', { headers: ADMIN })).body;
    const r = await api('POST', '/auth/signup', { body: { email: 'ops-todo@example.com', password: 'password123' } });
    const userId = r.body.user.id as string;
    await db.insert(inquiries).values([
      { id: newId(), userId, type: 'error', body: '열리지 않아요', status: 'open' },
      { id: newId(), userId, type: 'feedback', body: '좋아요', status: 'answered' },
    ]);
    const o = await api('POST', '/orders', { token: r.body.accessToken, body: { productId: 'chat_pack_10' } });
    await db
      .update(orders)
      .set({ status: 'paid', paidAt: Date.now(), metadata: { refundRequestedAt: Date.now() } })
      .where(eq(orders.id, o.body.order.id));

    const after = (await api('GET', '/admin/todo', { headers: ADMIN })).body;
    expect(after.openInquiries - before.openInquiries).toBe(1);
    expect(after.refundRequests - before.refundRequests).toBe(1);

    // 마감은 KST 날짜로 센다. 날짜 없는 일(출시 전)은 띄우지 않는다
    const at = async (iso: string) => (await createAdminOpsService(db, { push: () => false, toss: () => false }, () => Date.parse(iso)).todo()).deadlines;
    const ids = (list: { id: string }[]) => list.map((d) => d.id);
    // 2027-07-01: 가장 가까운 2028 신년운세(91일)만 — 30일 밖이라 '예정'
    const july = await at('2027-07-01T12:00:00+09:00');
    expect(ids(july)).toEqual(['newyear_2028']);
    expect(july[0]).toMatchObject({ dueDate: '2027-09-30', daysLeft: 91, status: 'upcoming' });
    expect((await at('2027-09-30T00:00:00+09:00'))[0]).toMatchObject({ id: 'newyear_2028', daysLeft: 0, status: 'soon' });
    expect((await at('2027-09-29T23:59:00+09:00'))[0]).toMatchObject({ daysLeft: 1, status: 'soon' });
    // 기한이 지난 2028 신년운세와 가장 가까운 통신판매업 판단(90일 남음, 예정)
    const october = await at('2027-10-02T09:00:00+09:00');
    expect(ids(october)).toEqual(['newyear_2028', 'mail_order_report']);
    expect(october[0]).toMatchObject({ daysLeft: -2, status: 'overdue' });
    expect(october[1]).toMatchObject({ status: 'upcoming' });
    // 12월: 기한 지난 일과 30일 이내 일을 모두
    const december = await at('2027-12-10T09:00:00+09:00');
    expect(december.map((d) => [d.id, d.status])).toEqual([
      ['newyear_2028', 'overdue'],
      ['mail_order_report', 'soon'],
    ]);
    expect(december.some((d) => d.id === 'ai_notice_legal')).toBe(false);
  });
});
