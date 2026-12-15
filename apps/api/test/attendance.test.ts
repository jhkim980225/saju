/**
 * 출석 체크(docs/features/attendance.md) — 하루 한 번, 7일 연속에 무상 질문권 1회, 같은 주기·월 상한, 동시 요청, 병합·탈퇴, KST 자정 경계.
 * 기본은 인메모리 SQLite(libSQL), TEST_D1=1 이면 진짜 D1(Miniflare)로 돈다.
 */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations, type Db } from '../src/db/local.js';
import { attendance, creditLedger, users } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { newId } from '../src/lib/ids.js';
import { ATTENDANCE_MEMO, ATTENDANCE_MONTHLY_CAP, ATTENDANCE_REF, createAttendanceService, cycleDayOf, shiftDate } from '../src/modules/attendance/service.js';

let app: App;
let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '', SIGNUP_BONUS_CREDITS: '0' });
  ({ db, close } = createDb(':memory:'));
  await runMigrations(db);
  await seedProducts(db);
  app = await buildApp({ config, db });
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
async function member() {
  const r = await api('POST', '/auth/signup', { body: { email: `attend${++seq}@example.com`, password: 'password123', nickname: '테스트' } });
  expect(r.status).toBe(201);
  return { token: r.body.accessToken as string, userId: r.body.user.id as string };
}
async function guest() {
  const r = await api('POST', '/auth/guest', { body: { deviceId: `attend-device-${++seq}-xyz` } });
  expect(r.status).toBe(200);
  return { token: r.body.accessToken as string, userId: r.body.user.id as string };
}

/** KST 시각 문자열 → epoch ms */
const kst = (s: string) => Date.parse(`${s}+09:00`);
/** 시계를 바꿔 가며 부르는 출석 서비스 */
function clocked(start: string) {
  let t = kst(start);
  const svc = createAttendanceService(db, app.ctx.services.commerce, { now: () => t });
  return {
    svc,
    set: (s: string) => {
      t = kst(s);
    },
    /** n일 뒤 같은 시각으로 */
    days: (n: number) => {
      t += n * 86_400_000;
    },
  };
}
const grantsOf = (userId: string) => db.select().from(creditLedger).where(and(eq(creditLedger.userId, userId), eq(creditLedger.memo, ATTENDANCE_MEMO)));
const creditsOf = async (userId: string) => (await db.select({ c: users.credits }).from(users).where(eq(users.id, userId)))[0]!.c;

describe('출석 체크 — 기본', () => {
  it('로그인 없이 부르면 401', async () => {
    expect((await api('POST', '/attendance/check')).status).toBe(401);
  });

  it('게스트는 출석하지 않는다: 403 이고 출석 행도 지급도 없다', async () => {
    const g = await guest();
    const r = await api('POST', '/attendance/check', { token: g.token });
    expect(r.status).toBe(403);
    expect(r.body.error.message).toBe('출석 체크는 로그인한 뒤에 할 수 있어요.');
    expect(await db.select().from(attendance).where(eq(attendance.userId, g.userId))).toHaveLength(0);
    expect(await grantsOf(g.userId)).toHaveLength(0);
    // 서비스를 바로 불러도 같다(7일을 이어도 쌓이지 않는다)
    const c = clocked('2026-08-01T10:00:00');
    for (let day = 1; day <= 7; day++) {
      await expect(c.svc.check(g.userId)).rejects.toMatchObject({ statusCode: 403 });
      c.days(1);
    }
    expect(await creditsOf(g.userId)).toBe(0);
  });

  it('첫 출석은 1일째, 같은 날 다시 불러도 한 번만 기록한다', async () => {
    const g = await member();
    const first = await api('POST', '/attendance/check', { token: g.token });
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ streak: 1, cycleDay: 1, cycleDays: 7, rewardCredits: 1, rewardedToday: 0, rewardSkipped: null, firstCheckToday: true, credits: 0 });
    expect(first.body.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const again = await api('POST', '/attendance/check', { token: g.token });
    expect(again.body).toMatchObject({ date: first.body.date, streak: 1, firstCheckToday: false });
    expect(await db.select().from(attendance).where(eq(attendance.userId, g.userId))).toHaveLength(1);
  });

  it('어제 출석했으면 이어지고, 하루라도 빠지면 1부터 다시 센다', async () => {
    const { userId } = await member();
    const c = clocked('2026-12-01T10:00:00');
    expect((await c.svc.check(userId)).streak).toBe(1);
    c.days(1);
    expect((await c.svc.check(userId)).streak).toBe(2);
    c.days(1);
    expect((await c.svc.check(userId)).streak).toBe(3);
    c.days(2); // 하루 건너뜀
    const reset = await c.svc.check(userId);
    expect(reset).toMatchObject({ streak: 1, cycleDay: 1, date: '2026-12-05' });
  });

  it('주기 안의 날수 계산', () => {
    expect([1, 6, 7, 8, 14, 15].map(cycleDayOf)).toEqual([1, 6, 7, 1, 7, 1]);
    expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('출석 보상 — 7일 연속에 무상 질문권 1회', () => {
  it('7일째에 1회 지급(원장 bonus·free·출석 보상), 8일째부터 새 주기, 14일째에 다시 지급', async () => {
    const { userId } = await member();
    const c = clocked('2026-12-01T09:00:00');
    for (let day = 1; day <= 6; day++) {
      const r = await c.svc.check(userId);
      expect(r).toMatchObject({ streak: day, cycleDay: day, rewardedToday: 0 });
      c.days(1);
    }
    const seventh = await c.svc.check(userId);
    expect(seventh).toMatchObject({ streak: 7, cycleDay: 7, rewardedToday: 1, rewardSkipped: null, firstCheckToday: true, credits: 1 });
    // 같은 날 다시 불러도 다시 주지 않는다
    expect(await c.svc.check(userId)).toMatchObject({ rewardedToday: 1, firstCheckToday: false, credits: 1 });
    const ledger = await grantsOf(userId);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ delta: 1, reason: 'bonus', source: 'free', channel: 'system', refType: ATTENDANCE_REF, refId: '2026-12-07', balanceAfter: 1 });

    c.days(1);
    expect(await c.svc.check(userId)).toMatchObject({ streak: 8, cycleDay: 1, rewardedToday: 0 });
    for (let day = 9; day <= 13; day++) {
      c.days(1);
      await c.svc.check(userId);
    }
    c.days(1);
    expect(await c.svc.check(userId)).toMatchObject({ streak: 14, cycleDay: 7, rewardedToday: 1, credits: 2 });
    expect(await grantsOf(userId)).toHaveLength(2);
    // 무상 질문권은 유상분이 아니다
    expect((await app.ctx.services.commerce.wallet(userId)).paidCredits).toBe(0);
  });

  it('7일째 출석이 동시에 여러 번 들어와도 출석 1행·지급 1회', async () => {
    const { userId } = await member();
    const c = clocked('2026-11-01T12:00:00');
    for (let day = 1; day <= 6; day++) {
      await c.svc.check(userId);
      c.days(1);
    }
    const results = await Promise.all(Array.from({ length: 8 }, () => c.svc.check(userId)));
    expect(results.filter((r) => r.firstCheckToday)).toHaveLength(1);
    expect(results.every((r) => r.streak === 7 && r.rewardedToday === 1)).toBe(true);
    expect(await grantsOf(userId)).toHaveLength(1);
    expect(await creditsOf(userId)).toBe(1);
    expect(await db.select().from(attendance).where(and(eq(attendance.userId, userId), eq(attendance.date, '2026-11-07')))).toHaveLength(1);
  });

  it('HTTP 로 동시에 불러도 같은 날 출석은 한 번이다', async () => {
    const g = await member();
    const rs = await Promise.all(Array.from({ length: 6 }, () => api('POST', '/attendance/check', { token: g.token })));
    expect(rs.every((r) => r.status === 200)).toBe(true);
    expect(rs.filter((r) => r.body.firstCheckToday)).toHaveLength(1);
    expect(await db.select().from(attendance).where(eq(attendance.userId, g.userId))).toHaveLength(1);
  });

  it('같은 주기(최근 7일)에 이미 출석 보상을 받았으면 다시 주지 않는다', async () => {
    const { userId } = await member();
    // 병합 등으로 연속 일수가 튄 경우 — 사흘 전에 받았고 어제가 6일째
    await db.insert(creditLedger).values({ id: newId(), userId, delta: 1, reason: 'bonus', source: 'free', channel: 'system', memo: ATTENDANCE_MEMO, refType: ATTENDANCE_REF, refId: '2026-10-07', balanceAfter: 1 });
    await db.insert(attendance).values({ id: newId(), userId, date: '2026-10-09', streak: 6 });
    const c = clocked('2026-10-10T08:00:00');
    const r = await c.svc.check(userId);
    expect(r).toMatchObject({ streak: 7, rewardedToday: 0, rewardSkipped: null });
    expect(await grantsOf(userId)).toHaveLength(1);
  });

  it(`한 달(KST)에 ${ATTENDANCE_MONTHLY_CAP}번까지 — 넘으면 MONTHLY_CAP, 다음 달에는 다시 준다`, async () => {
    const { userId } = await member();
    for (let i = 0; i < ATTENDANCE_MONTHLY_CAP; i++) {
      await db.insert(creditLedger).values({ id: newId(), userId, delta: 1, reason: 'bonus', source: 'free', channel: 'system', memo: ATTENDANCE_MEMO, refType: ATTENDANCE_REF, refId: `2027-03-0${i + 1}`, balanceAfter: 0 });
    }
    await db.insert(attendance).values({ id: newId(), userId, date: '2027-03-29', streak: 6 });
    const c = clocked('2027-03-30T21:00:00');
    const capped = await c.svc.check(userId);
    expect(capped).toMatchObject({ streak: 7, rewardedToday: 0, rewardSkipped: 'MONTHLY_CAP', firstCheckToday: true });
    // 같은 날 다시 불러도 같은 안내
    expect(await c.svc.check(userId)).toMatchObject({ rewardSkipped: 'MONTHLY_CAP', firstCheckToday: false });
    // 다음 달 — 4월에 7일째가 되면 다시 받는다
    await db.insert(attendance).values({ id: newId(), userId, date: '2027-04-05', streak: 13 });
    c.set('2027-04-06T07:00:00');
    expect(await c.svc.check(userId)).toMatchObject({ streak: 14, rewardedToday: 1, rewardSkipped: null });
  });

  it('광고 보상 하루 한도와 따로 센다(원장 memo 가 다르다)', async () => {
    const { userId } = await member();
    await db.insert(attendance).values({ id: newId(), userId, date: shiftDate(new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10), -1), streak: 6 });
    const r = await app.ctx.services.attendance.check(userId);
    expect(r.rewardedToday).toBe(1);
    expect(await app.ctx.services.rewards.todayCount(userId)).toBe(0);
  });
});

describe('출석 — KST 자정 경계', () => {
  it('KST 23:59:59 와 다음 날 00:00:00 은 다른 날, UTC 자정은 같은 날', async () => {
    const { userId } = await member();
    const c = clocked('2026-12-10T23:59:59');
    expect(await c.svc.check(userId)).toMatchObject({ date: '2026-12-10', streak: 1 });
    c.set('2026-12-11T00:00:00');
    expect(await c.svc.check(userId)).toMatchObject({ date: '2026-12-11', streak: 2, firstCheckToday: true });
    // UTC 자정(KST 09:00)은 KST 로는 같은 날
    c.set('2026-12-11T09:00:00');
    expect(await c.svc.check(userId)).toMatchObject({ date: '2026-12-11', streak: 2, firstCheckToday: false });
  });
});

describe('출석 — 게스트 병합·탈퇴·정리', () => {
  it('회원 전용으로 바꾸기 전에 게스트로 쌓인 출석과 받은 질문권은 로그인한 회원 계정으로 옮겨진다(같은 날은 회원 것을 남긴다)', async () => {
    const m = await member();
    const g = await guest();
    const c = clocked('2026-09-01T10:00:00');
    // 회원: 9/1 출석(1일째). 게스트: 9/1~9/7 연속(7일째에 질문권 1회) — 게스트는 이제 출석하지 못하므로 예전에 쌓인 행을 직접 넣는다
    await c.svc.check(m.userId);
    for (let day = 1; day <= 7; day++) {
      await db.insert(attendance).values({ id: newId(), userId: g.userId, date: `2026-09-0${day}`, streak: day, rewardCredits: day === 7 ? 1 : 0 });
      if (day < 7) c.days(1);
    }
    await db.update(users).set({ credits: 1 }).where(eq(users.id, g.userId));
    expect(await creditsOf(g.userId)).toBe(1);
    await app.ctx.services.users.mergeGuestInto(g.userId, m.userId);

    const rows = await db.select().from(attendance).where(eq(attendance.userId, m.userId));
    expect(rows.map((r) => r.date).sort()).toEqual(['2026-09-01', '2026-09-02', '2026-09-03', '2026-09-04', '2026-09-05', '2026-09-06', '2026-09-07']);
    // 9/1 은 회원 것(1일째)을 남겼다
    expect(rows.find((r) => r.date === '2026-09-01')!.streak).toBe(1);
    expect(await db.select().from(attendance).where(eq(attendance.userId, g.userId))).toHaveLength(0);
    expect(await creditsOf(m.userId)).toBe(1);
    // 다음 날은 옮겨진 어제 행(7일째)에 이어 8일째
    c.days(1);
    expect(await c.svc.check(m.userId)).toMatchObject({ streak: 8, cycleDay: 1 });
  });

  it('탈퇴하면 출석 기록을 지운다', async () => {
    const m = await member();
    await api('POST', '/attendance/check', { token: m.token });
    expect(await db.select().from(attendance).where(eq(attendance.userId, m.userId))).toHaveLength(1);
    expect((await api('DELETE', '/auth/me', { token: m.token })).status).toBeLessThan(300);
    expect(await db.select().from(attendance).where(eq(attendance.userId, m.userId))).toHaveLength(0);
  });

  it('정리 작업이 40일 넘은 출석 행을 지운다(어제 행은 남는다)', async () => {
    const { userId } = await member();
    const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
    await db.insert(attendance).values([
      { id: newId(), userId, date: shiftDate(today, -60), streak: 1 },
      { id: newId(), userId, date: shiftDate(today, -1), streak: 1 },
    ]);
    await app.ctx.services.ops.cleanup();
    const left = await db.select().from(attendance).where(eq(attendance.userId, userId));
    expect(left.map((r) => r.date)).toEqual([shiftDate(today, -1)]);
  });
});
