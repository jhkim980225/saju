/**
 * 매일 저녁 질문권(docs/features/ask.md 「매일 저녁 질문권」) — 매일 20:00 KST 에 회원에게 무상 질문권 1회.
 * - 무상 잔액이 2회 미만인 회원만 받는다(0·1회는 받고 2회는 받지 않는다). 유상 잔액은 세지 않는다.
 * - 게스트·탈퇴한 회원·로그인으로 합쳐진 게스트는 받지 않는다.
 * - 같은 날 두 번(차례로·동시에) 실행해도 한 사람에게 하루 1회다. 다음 날에는 다시 받는다.
 * - 회원을 묶음으로 나눠 처리해도 모두 한 번씩 받는다.
 * - 받은 질문권은 다른 무상 질문권과 똑같이 상담에서 쓴다.
 * 기본은 인메모리 SQLite(libSQL), TEST_D1=1 이면 진짜 D1(Miniflare)로 돈다.
 */
import { readFileSync } from 'node:fs';
import { utcToZoned } from '@saju/core';
import { DAILY_TICKET_CREDITS, DAILY_TICKET_FREE_CAP } from '@saju/shared';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations, type Db } from '../src/db/local.js';
import { creditLedger, dailyFreeChats, opsCounters, users } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { runDailyTicket } from '../src/jobs/dailyTicket.js';
import { createDailyTicketService, DAILY_TICKET_MEMO, DAILY_TICKET_REF } from '../src/modules/dailyTicket/service.js';
import { createOpsService, kstDate } from '../src/modules/ops/service.js';

const BIRTH = { calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'male' } as const;
const DAY = 86_400_000;

let app: App;
let db: Db;
let close: () => Promise<void>;
let config: ReturnType<typeof loadConfig>;

beforeAll(async () => {
  // AI 를 켠 설정 — 상담이 질문권을 차감한다(실제 Anthropic 호출은 가짜로 바꾼다)
  config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: 'sk-ant-test-not-real', SIGNUP_BONUS_CREDITS: '0' });
  ({ db, close } = createDb(':memory:'));
  await runMigrations(db);
  await seedProducts(db);
  app = await buildApp({ config, db });
  app.ctx.services.ai.chat = async () => ({ text: '올해 하반기가 더 낫습니다.', generator: 'ai' });
});
afterAll(async () => {
  await app.close();
  await close();
});

const api = async (method: 'GET' | 'POST' | 'DELETE', url: string, opts: { token?: string; body?: unknown } = {}) => {
  const res = await app.inject({
    method,
    url: `/api/v1${url}`,
    headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {},
    ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
  });
  return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
};

let seq = 0;
/** 회원 — 무상·유상 잔액을 정해 둔다 */
async function member(opts: { free?: number; paid?: number } = {}) {
  const r = await api('POST', '/auth/signup', { body: { email: `ticket-${++seq}@example.com`, password: 'password1234', nickname: '서윤' } });
  expect(r.status).toBe(201);
  const userId = r.body.user.id as string;
  const free = opts.free ?? 0;
  const paid = opts.paid ?? 0;
  if (free || paid) await db.update(users).set({ credits: free + paid, paidCredits: paid }).where(eq(users.id, userId));
  return { token: r.body.accessToken as string, userId };
}
async function guest(free = 0) {
  const g = await api('POST', '/auth/guest', { body: { deviceId: `ticket-guest-${++seq}-device` } });
  expect(g.status).toBe(200);
  const userId = g.body.user.id as string;
  if (free) await db.update(users).set({ credits: free }).where(eq(users.id, userId));
  return { token: g.body.accessToken as string, userId };
}

/** KST 시각 문자열 → epoch ms */
const kst = (s: string) => Date.parse(`${s}+09:00`);
/** 시계를 바꿔 가며 부르는 지급 서비스 */
function clocked(start: string, chunkSize?: number) {
  let t = kst(start);
  return {
    svc: createDailyTicketService(db, { now: () => t, ...(chunkSize ? { chunkSize } : {}) }),
    set: (s: string) => {
      t = kst(s);
    },
  };
}
const walletOf = async (userId: string) => {
  const [w] = await db.select({ credits: users.credits, paidCredits: users.paidCredits }).from(users).where(eq(users.id, userId));
  return { credits: w!.credits, paid: w!.paidCredits, free: w!.credits - w!.paidCredits };
};
const ticketsOf = (userId: string) => db.select().from(creditLedger).where(and(eq(creditLedger.userId, userId), eq(creditLedger.refType, DAILY_TICKET_REF)));
/** 그날 지급 원장 줄이 두 개 이상인 회원 수 — 늘 0이어야 한다 */
const doubled = async (date: string) =>
  (
    await db
      .select({ userId: creditLedger.userId })
      .from(creditLedger)
      .where(and(eq(creditLedger.refType, DAILY_TICKET_REF), eq(creditLedger.refId, date)))
      .groupBy(creditLedger.userId)
      .having(sql`count(*) > 1`)
  ).length;

describe('매일 저녁 질문권 — 대상과 한도', () => {
  it('무상 잔액 0·1회인 회원은 1회를 받고, 2회인 회원은 받지 않는다', async () => {
    const zero = await member();
    const one = await member({ free: 1 });
    const two = await member({ free: DAILY_TICKET_FREE_CAP });
    const many = await member({ free: 7 });
    const c = clocked('2026-12-15T20:00:00');
    const r = await c.svc.grant();
    expect(r.date).toBe('2026-12-15');
    expect(r.failedChunks).toBe(0);
    expect(r.granted).toBeGreaterThanOrEqual(2);

    expect(await walletOf(zero.userId)).toEqual({ credits: 1, paid: 0, free: 1 });
    expect(await walletOf(one.userId)).toEqual({ credits: 2, paid: 0, free: 2 });
    expect(await walletOf(two.userId)).toEqual({ credits: 2, paid: 0, free: 2 });
    expect(await walletOf(many.userId)).toEqual({ credits: 7, paid: 0, free: 7 });
    expect(await ticketsOf(two.userId)).toHaveLength(0);
    expect(await ticketsOf(many.userId)).toHaveLength(0);

    // 원장 — 다른 무상 지급과 같은 꼴이고, ref 로 지급한 날짜를 남긴다
    const [row] = await ticketsOf(one.userId);
    expect(row).toMatchObject({
      delta: DAILY_TICKET_CREDITS,
      reason: 'bonus',
      source: 'free',
      channel: 'system',
      memo: DAILY_TICKET_MEMO,
      refType: 'daily_ticket',
      refId: '2026-12-15',
      balanceAfter: 2,
      createdAt: kst('2026-12-15T20:00:00'),
    });
    expect(row!.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect((await ticketsOf(zero.userId))[0]).toMatchObject({ balanceAfter: 1 });
  });

  it('유상 잔액은 한도에 넣지 않는다 — 유상이 많아도 무상이 2회 미만이면 받고, 유상분은 그대로다', async () => {
    const paidOnly = await member({ paid: 10 });
    const paidAndOne = await member({ paid: 30, free: 1 });
    const paidAndTwo = await member({ paid: 1, free: 2 });
    await clocked('2026-12-15T20:00:00').svc.grant();
    expect(await walletOf(paidOnly.userId)).toEqual({ credits: 11, paid: 10, free: 1 });
    expect(await walletOf(paidAndOne.userId)).toEqual({ credits: 32, paid: 30, free: 2 });
    expect(await walletOf(paidAndTwo.userId)).toEqual({ credits: 3, paid: 1, free: 2 });
    expect((await ticketsOf(paidOnly.userId))[0]).toMatchObject({ source: 'free', balanceAfter: 11 });
    expect(await ticketsOf(paidAndTwo.userId)).toHaveLength(0);
  });

  it('게스트·탈퇴한 회원·로그인으로 합쳐진 게스트는 받지 않는다', async () => {
    const g = await guest();
    const left = await member();
    expect((await api('DELETE', '/auth/me', { token: left.token })).status).toBe(204);
    const target = await member({ free: 2 });
    const merged = await guest(1);
    await app.ctx.services.users.mergeGuestInto(merged.userId, target.userId);

    await clocked('2026-12-15T20:00:00').svc.grant();
    for (const u of [g, left, merged]) expect(await ticketsOf(u.userId)).toHaveLength(0);
    expect((await walletOf(g.userId)).credits).toBe(0);
    expect((await walletOf(left.userId)).credits).toBe(0);
    // 게스트의 무상 질문권이 넘어와 무상 3회이 된 회원도 받지 않는다
    expect(await walletOf(target.userId)).toEqual({ credits: 3, paid: 0, free: 3 });
    expect(await ticketsOf(target.userId)).toHaveLength(0);
  });

  it('관리자도 회원이라 받는다 — 질문권을 차감하지 않으므로 무상 2회에서 멈춘다', async () => {
    const admin = await member();
    await db.update(users).set({ role: 'admin' }).where(eq(users.id, admin.userId));
    const c = clocked('2026-12-15T20:00:00');
    for (const day of ['15', '16', '17']) {
      c.set(`2026-12-${day}T20:00:00`);
      await c.svc.grant();
    }
    expect((await walletOf(admin.userId)).free).toBe(2);
    expect(await ticketsOf(admin.userId)).toHaveLength(2);
  });
});

describe('매일 저녁 질문권 — 하루 한 번', () => {
  it('같은 날 두 번 실행해도 한 번만 지급하고, 다음 날에는 다시 준다(무상 2회까지)', async () => {
    const m = await member();
    const c = clocked('2026-12-20T20:00:00');
    await c.svc.grant();
    expect((await walletOf(m.userId)).credits).toBe(1);
    // 같은 날 다시(예약 실행 재시도) — 20:10 에도, 자정 직전에도 그대로
    c.set('2026-12-20T20:10:00');
    const again = await c.svc.grant();
    expect(again.granted).toBe(0);
    c.set('2026-12-20T23:59:59');
    await c.svc.grant();
    expect((await walletOf(m.userId)).credits).toBe(1);
    expect(await ticketsOf(m.userId)).toHaveLength(1);

    c.set('2026-12-21T20:00:00');
    await c.svc.grant();
    expect((await walletOf(m.userId)).credits).toBe(2);
    // 무상 2회이 찼으니 셋째 날에는 받지 않는다
    c.set('2026-12-22T20:00:00');
    await c.svc.grant();
    expect((await walletOf(m.userId)).credits).toBe(2);
    expect((await ticketsOf(m.userId)).map((r) => r.refId).sort()).toEqual(['2026-12-20', '2026-12-21']);
  });

  it('지급 날짜는 KST 기준이다 — 20:00 KST(11:00 UTC) 실행은 그날, KST 자정을 넘긴 실행은 다음 날 몫이다', async () => {
    const m = await member();
    let t = Date.UTC(2026, 11, 25, 11, 0); // KST 12-25 20:00
    const svc = createDailyTicketService(db, { now: () => t });
    expect((await svc.grant()).date).toBe('2026-12-25');
    t = Date.UTC(2026, 11, 25, 15, 30); // KST 12-26 00:30
    expect((await svc.grant()).date).toBe('2026-12-26');
    expect((await ticketsOf(m.userId)).map((r) => r.refId).sort()).toEqual(['2026-12-25', '2026-12-26']);
  });

  it('동시에 두 번 실행돼도 한 사람에게 1회다', async () => {
    const ms = await Promise.all(Array.from({ length: 5 }, () => member()));
    const a = clocked('2026-12-27T20:00:00', 2);
    const b = clocked('2026-12-27T20:00:00', 3);
    const [ra, rb] = await Promise.all([a.svc.grant(), b.svc.grant()]);
    expect(ra.failedChunks + rb.failedChunks).toBe(0);
    for (const m of ms) {
      expect((await walletOf(m.userId)).credits).toBe(1);
      expect((await ticketsOf(m.userId)).filter((r) => r.refId === '2026-12-27')).toHaveLength(1);
    }
    expect(await doubled('2026-12-27')).toBe(0);
    // 두 실행이 지급한 수를 더하면 그날 원장 줄 수와 같다(잔액만 오르거나 원장만 남은 사람이 없다)
    const rows = await db.select({ id: creditLedger.id }).from(creditLedger).where(and(eq(creditLedger.refType, DAILY_TICKET_REF), eq(creditLedger.refId, '2026-12-27')));
    expect(ra.granted + rb.granted).toBe(rows.length);
  });
});

describe('매일 저녁 질문권 — 묶음 처리', () => {
  it('회원을 묶음(여기서는 2명씩)으로 나눠도 모두 한 번씩 받고, 잔액과 원장이 맞는다', async () => {
    const ms = await Promise.all(Array.from({ length: 7 }, (_, i) => member({ free: i % 2, paid: i })));
    const skip = await member({ free: 2 });
    const c = clocked('2026-12-28T20:00:00', 2);
    const r = await c.svc.grant();
    expect(r.failedChunks).toBe(0);
    expect(r.granted).toBeGreaterThanOrEqual(ms.length);
    for (const [i, m] of ms.entries()) {
      expect(await walletOf(m.userId)).toEqual({ credits: (i % 2) + i + 1, paid: i, free: (i % 2) + 1 });
      const rows = (await ticketsOf(m.userId)).filter((x) => x.refId === '2026-12-28');
      expect(rows).toHaveLength(1);
      expect(rows[0]!.balanceAfter).toBe((i % 2) + i + 1);
    }
    expect((await ticketsOf(skip.userId)).filter((x) => x.refId === '2026-12-28')).toHaveLength(0);
    expect(await doubled('2026-12-28')).toBe(0);
    const rows = await db.select({ id: creditLedger.id }).from(creditLedger).where(and(eq(creditLedger.refType, DAILY_TICKET_REF), eq(creditLedger.refId, '2026-12-28')));
    expect(rows).toHaveLength(r.granted);
    // 원장 ID 는 서로 다르다
    expect(new Set(rows.map((x) => x.id)).size).toBe(rows.length);
  });
});

describe('매일 저녁 질문권 — 상담에서 쓰기', () => {
  it('질문권이 없는 회원은 402 이고, 저녁에 받은 1회로 한 번 묻는다(무상 차감)', async () => {
    const m = await member();
    const profileId = (await api('POST', '/profiles', { token: m.token, body: { name: '서윤', relation: 'self', birth: BIRTH } })).body.id as string;
    const ask = () => api('POST', '/chat', { token: m.token, body: { profileId, message: '올해 이직해도 될까요?' } });
    const before = await ask();
    expect(before.status).toBe(402);
    expect(before.body.error.code).toBe('INSUFFICIENT_CREDITS');

    await clocked('2026-12-29T20:00:00').svc.grant();
    const w = (await api('GET', '/wallet', { token: m.token })).body;
    expect(w).toMatchObject({ credits: 1, freeCredits: 1, paidCredits: 0 });
    expect(w.ledger[0]).toMatchObject({ delta: 1, reason: 'bonus', source: 'free', memo: DAILY_TICKET_MEMO });

    const r = await ask();
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ creditsLeft: 0, generator: 'ai' });
    const consumes = await db.select().from(creditLedger).where(and(eq(creditLedger.userId, m.userId), eq(creditLedger.reason, 'consume')));
    expect(consumes).toHaveLength(1);
    expect(consumes[0]).toMatchObject({ delta: -1, source: 'free', refType: 'chat' });
    expect((await ask()).status).toBe(402);
    // 예전 '오늘의 무료 질문' 표에는 더 쓰지 않는다
    expect(await db.select().from(dailyFreeChats).where(eq(dailyFreeChats.userId, m.userId))).toHaveLength(0);
  });
});

describe('매일 저녁 질문권 — 예약 실행', () => {
  it('예약 작업은 받은 회원 수만 집계에 남기고, 다음 날 하루 요약에 나온다', async () => {
    const m = await member();
    const result = await runDailyTicket(app.ctx.services);
    expect(result.failedChunks).toBe(0);
    expect(result.granted).toBeGreaterThanOrEqual(1);
    expect((await walletOf(m.userId)).credits).toBe(1);
    const today = kstDate(Date.now());
    const [counter] = await db.select().from(opsCounters).where(eq(opsCounters.key, `d:${today}:ticket.daily`));
    expect(counter?.value).toBe(result.granted);
    // 같은 날 다시 돌면 지급도 집계도 늘지 않는다
    expect((await runDailyTicket(app.ctx.services)).granted).toBe(0);
    expect((await db.select().from(opsCounters).where(eq(opsCounters.key, `d:${today}:ticket.daily`)))[0]?.value).toBe(result.granted);

    const text = await createOpsService(config, db, () => Date.now() + DAY).dailySummaryText();
    expect(text).toContain(`🎟️ 매일 저녁 질문권 · ${result.granted}명에게 1회씩 지급`);
    expect(text).not.toMatch(/@/);
  });

  it('Worker 예약 실행은 매일 20:00 KST(11:00 UTC)이고, 기존 08:00 KST·10분 주기 실행은 그대로다', () => {
    const crons = /"crons":\s*\[([^\]]+)\]/.exec(readFileSync('wrangler.jsonc', 'utf8'))?.[1];
    expect(crons?.split(',').map((s) => s.trim().replace(/"/g, ''))).toEqual(['0 23 * * *', '0 11 * * *', '*/10 * * * *']);
    // worker.ts 가 같은 글로 분기한다
    expect(readFileSync('src/worker.ts', 'utf8')).toContain("const EVENING_TICKET_CRON = '0 11 * * *';");
    const t = utcToZoned(Date.UTC(2026, 11, 15, 11, 0), 'Asia/Seoul');
    expect([t.day, t.hour, t.minute]).toEqual([15, 20, 0]);
  });
});

describe('매일 저녁 질문권 — 실행 결과 수치', () => {
  it('대상 회원·지급·건너뜀·이미 받음을 세고, 같은 날 다시 실행하면 이미 받은 회원으로 센다', async () => {
    await member();
    await member({ free: DAILY_TICKET_FREE_CAP });
    await guest();
    const c = clocked('2026-11-02T20:00:00');
    const first = await c.svc.grant();
    expect(first.members).not.toBeNull();
    // 대상 회원 = 지급 + 상한이라 건너뜀 + 그날 이미 받음(처음 실행이라 0)
    expect(first.already).toBe(0);
    expect(first.granted + first.skipped! + first.already!).toBe(first.members);
    expect(first.skipped).toBeGreaterThanOrEqual(1);
    expect(first.granted).toBeGreaterThanOrEqual(1);

    const again = await c.svc.grant();
    expect(again).toMatchObject({ date: '2026-11-02', granted: 0, members: first.members, already: first.granted, skipped: first.skipped, failedChunks: 0 });
  });
});
