/**
 * 관리자 질문권 집계(GET /admin/credits) — 웹 /admin/credits 화면이 쓴다(docs/features/payments.md 「관리자 API」).
 *  - 관리자(role admin 또는 x-admin-token)만 볼 수 있고, 기간은 7·14·30일만 받는다
 *  - 원장 줄을 reason·ref_type·memo 로 출처별로 나누고, 어디에도 맞지 않는 줄은 기타로 센다
 *  - 저녁 질문권 지급 기록은 날짜(KST)별 건수이고, 빠진 날은 0건·'none', 처음 지급한 날 앞은 'before_start'
 *  - 예약 실행 기록(cron_runs.result)이 있는 날은 그 시각·대상 회원·지급·건너뜀을 쓰고(recorded), 실패·일부 실패·대상 모두 상한을 가른다.
 *    기록을 시작한 뒤 실행 기록이 없는 날은 '실행 빠짐'
 *  - 잔액 분포는 회원(가입, 탈퇴 제외)만, 잔액 합은 탈퇴 제외 전체 계정
 *  - 이메일·이름은 응답에 넣지 않는다
 */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AdminCreditsDto } from '@saju/shared';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import type { Db } from '../src/db/client.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { creditLedger, cronRuns, users } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { flushBackground } from '../src/lib/alert.js';
import { newId } from '../src/lib/ids.js';

const ADMIN = { 'x-admin-token': 'admin-secret-for-credits' };
const DAY = 86_400_000;
const kst = (t: number) => new Date(t + 9 * 3_600_000).toISOString().slice(0, 10);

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
const credits = async (days = 7) => {
  const res = await api('GET', `/admin/credits?days=${days}`, { headers: ADMIN });
  expect(res.status).toBe(200);
  return res.body as AdminCreditsDto;
};
const catOf = (d: AdminCreditsDto, c: string) => d.categories.find((x) => x.category === c)!;

/** 원장 줄을 바로 넣는다(잔액은 바꾸지 않는다 — 집계는 원장 줄만 본다) */
const ledger = (userId: string, v: { delta: number; reason: string; source?: string; memo?: string | null; refType?: string | null; refId?: string | null; createdAt?: number }) =>
  db.insert(creditLedger).values({
    id: newId(),
    userId,
    delta: v.delta,
    reason: v.reason,
    source: v.source ?? 'free',
    channel: 'system',
    memo: v.memo ?? null,
    refType: v.refType ?? null,
    refId: v.refId ?? null,
    balanceAfter: 0,
    createdAt: v.createdAt ?? Date.now(),
  });
const addUser = async (v: { provider?: string; registered?: boolean; credits?: number; paidCredits?: number; deleted?: boolean }) => {
  const id = newId();
  const t = Date.now();
  await db.insert(users).values({
    id,
    nickname: '집계용',
    provider: v.provider ?? 'email',
    credits: v.credits ?? 0,
    paidCredits: v.paidCredits ?? 0,
    registeredAt: v.registered === false ? null : t,
    deletedAt: v.deleted ? t : null,
  });
  return id;
};

describe('관리자 질문권 집계', () => {
  it('관리자가 아니면 볼 수 없고, 기간은 7·14·30일만 받는다', async () => {
    expect((await api('GET', '/admin/credits')).status).toBe(403);
    const m = await api('POST', '/auth/signup', { body: { email: 'credits-plain@example.com', password: 'password123' } });
    expect((await api('GET', '/admin/credits', { token: m.body.accessToken })).status).toBe(403);
    expect((await api('GET', '/admin/credits', { headers: { 'x-admin-token': 'wrong' } })).status).toBe(403);
    expect((await api('GET', '/admin/credits?days=9', { headers: ADMIN })).status).toBe(400);

    // role 이 admin 인 회원은 로그인 토큰으로 본다
    const r = await api('POST', '/auth/signup', { body: { email: 'credits-boss@example.com', password: 'password123' } });
    await db.update(users).set({ role: 'admin' }).where(eq(users.id, r.body.user.id));
    const token = (await api('POST', '/auth/login', { body: { email: 'credits-boss@example.com', password: 'password123' } })).body.accessToken as string;
    const ok = await api('GET', '/admin/credits?days=30', { token });
    expect(ok.status).toBe(200);
    expect(ok.headers['cache-control']).toBe('no-store');
    expect(ok.body.days).toBe(30);
    expect(ok.body.dailyTicket.days).toHaveLength(30);
    expect(ok.body.to).toBe(kst(Date.now()));
    expect((await api('GET', '/admin/credits', { headers: ADMIN })).body.days).toBe(7);
  });

  it('원장 줄을 출처별로 나누고 지급·사용·환급·회수 합계를 낸다', async () => {
    const before = await credits();
    // 실제 흐름: 질문권 팩 결제(유상 10)와 관리자 지급(무상 2)
    const r = await api('POST', '/auth/signup', { body: { email: 'credits-buyer@example.com', password: 'password123', nickname: '집계회원' } });
    const id = r.body.user.id as string;
    const token = r.body.accessToken as string;
    const o = await api('POST', '/orders', { token, body: { productId: 'chat_pack_10' } });
    expect((await api('POST', '/payments/confirm', { token, body: { provider: 'mock', orderId: o.body.order.id, amount: o.body.order.amount } })).status).toBe(200);
    expect((await api('POST', `/admin/users/${id}/credits`, { headers: ADMIN, body: { amount: 2, memo: '문의 보상' } })).status).toBe(200);
    await flushBackground();

    // 나머지 출처는 원장 줄을 바로 넣는다
    const today = kst(Date.now());
    await ledger(id, { delta: 1, reason: 'bonus', memo: '매일 저녁 질문권', refType: 'daily_ticket', refId: today });
    await ledger(id, { delta: 1, reason: 'bonus', memo: '출석 보상', refType: 'attendance', refId: today });
    await ledger(id, { delta: 1, reason: 'bonus', memo: '광고 보상' });
    await ledger(id, { delta: 1, reason: 'bonus', memo: '광고 보상' });
    await ledger(id, { delta: 3, reason: 'bonus', memo: '가입 축하 크레딧' });
    // 상담 한 번을 무상 1·유상 1로 나눠 차감 — 한 건
    await ledger(id, { delta: -1, reason: 'consume', source: 'free', memo: 'AI 사주 상담', refType: 'chat', refId: 'req-1' });
    await ledger(id, { delta: -1, reason: 'consume', source: 'paid', memo: 'AI 사주 상담', refType: 'chat', refId: 'req-1' });
    await ledger(id, { delta: -1, reason: 'consume', source: 'free', memo: 'AI 꿈풀이', refType: 'dream', refId: 'req-2' });
    await ledger(id, { delta: 1, reason: 'bonus', source: 'paid', memo: 'AI 상담 실패 환급', refType: 'ai_refund', refId: 'req-1' });
    await ledger(id, { delta: -4, reason: 'refund', source: 'paid', memo: '질문권 10회 환불', refType: 'order', refId: 'order-x' });
    await ledger(id, { delta: -2, reason: 'admin', memo: '로그인한 회원 계정으로 이동' });
    await ledger(id, { delta: 2, reason: 'admin', memo: '게스트로 받은 질문권 이동' });
    await ledger(id, { delta: 5, reason: 'admin', memo: '알 수 없는 줄' });
    // 기간 밖(8일 전) 줄은 7일 집계에 들지 않는다
    await ledger(id, { delta: 9, reason: 'bonus', memo: '광고 보상', createdAt: Date.now() - 8 * DAY });

    const d = await credits();
    expect(d.categories.map((c) => c.category)).toEqual([
      'purchase',
      'daily_ticket',
      'attendance',
      'rewarded_ad',
      'admin_grant',
      'signup_bonus',
      'consume_chat',
      'consume_dream',
      'ai_refund',
      'order_refund',
      'guest_merge',
      'other',
    ]);
    const diff = (c: string) => {
      const a = catOf(d, c);
      const b = catOf(before, c);
      return { count: a.count - b.count, delta: a.delta - b.delta, paidDelta: a.paidDelta - b.paidDelta };
    };
    expect(diff('purchase')).toEqual({ count: 1, delta: 10, paidDelta: 10 });
    expect(diff('daily_ticket')).toEqual({ count: 1, delta: 1, paidDelta: 0 });
    expect(diff('attendance')).toEqual({ count: 1, delta: 1, paidDelta: 0 });
    expect(diff('rewarded_ad')).toEqual({ count: 2, delta: 2, paidDelta: 0 });
    expect(diff('admin_grant')).toEqual({ count: 1, delta: 2, paidDelta: 0 });
    expect(diff('signup_bonus')).toEqual({ count: 1, delta: 3, paidDelta: 0 });
    expect(diff('consume_chat')).toEqual({ count: 1, delta: -2, paidDelta: -1 });
    expect(diff('consume_dream')).toEqual({ count: 1, delta: -1, paidDelta: 0 });
    expect(diff('ai_refund')).toEqual({ count: 1, delta: 1, paidDelta: 1 });
    expect(diff('order_refund')).toEqual({ count: 1, delta: -4, paidDelta: -4 });
    expect(diff('guest_merge')).toEqual({ count: 2, delta: 0, paidDelta: 0 });
    expect(diff('other')).toEqual({ count: 1, delta: 5, paidDelta: 0 });

    const s = d.summary;
    const b = before.summary;
    // 지급: 유상 10(결제), 무상 1+1+2+2+3 = 9
    expect(s.granted.paid - b.granted.paid).toBe(10);
    expect(s.granted.free - b.granted.free).toBe(9);
    expect(s.used.paid - b.used.paid).toBe(1);
    expect(s.used.free - b.used.free).toBe(2);
    expect(s.aiRefunded.paid - b.aiRefunded.paid).toBe(1);
    expect(s.aiRefunded.free - b.aiRefunded.free).toBe(0);
    expect(s.revoked - b.revoked).toBe(4);

    expect(JSON.stringify(d)).not.toContain('credits-buyer@example.com');
    expect(JSON.stringify(d)).not.toContain('집계회원');
    expect(JSON.stringify(d)).not.toContain(id);
  });

  it('저녁 질문권 지급 기록은 날짜별 건수이고, 빠진 날은 0건, 처음 지급한 날 앞은 제도 시작 전이다', async () => {
    const now = Date.now();
    const a = await addUser({});
    const b = await addUser({});
    const day = (n: number) => kst(now - n * DAY);
    // 3일 전(처음 지급, 두 명), 1일 전(한 명). 2일 전은 빠짐
    await ledger(a, { delta: 1, reason: 'bonus', memo: '매일 저녁 질문권', refType: 'daily_ticket', refId: day(3), createdAt: now - 3 * DAY });
    await ledger(b, { delta: 1, reason: 'bonus', memo: '매일 저녁 질문권', refType: 'daily_ticket', refId: day(3), createdAt: now - 3 * DAY + 1000 });
    await ledger(a, { delta: 1, reason: 'bonus', memo: '매일 저녁 질문권', refType: 'daily_ticket', refId: day(1), createdAt: now - DAY });

    const d = await credits();
    expect(d.dailyTicket.firstDate).toBe(day(3));
    const rows = d.dailyTicket.days;
    expect(rows).toHaveLength(7);
    expect(rows[0]!.date).toBe(day(0)); // 최근 날부터
    const at = (n: number) => rows.find((r) => r.date === day(n))!;
    expect(at(3)).toMatchObject({ granted: 2, status: 'ok', ranAt: now - 3 * DAY });
    expect(at(2)).toMatchObject({ granted: 0, status: 'none', ranAt: null });
    expect(at(1)).toMatchObject({ granted: 1, status: 'ok' });
    for (const n of [4, 5, 6]) expect(at(n)).toMatchObject({ granted: 0, status: 'before_start' });
    // 오늘은 앞 시험에서 넣은 줄이 있어 지급됨
    expect(at(0)).toMatchObject({ granted: 1, status: 'ok' });
  });

  it('잔액 분포는 회원(탈퇴 제외)만 세고, 잔액 합은 탈퇴 제외 전체 계정, 상한 이상 회원은 저녁 질문권 건너뜀으로 센다', async () => {
    const before = await credits();
    await addUser({ credits: 0 });
    await addUser({ credits: 1, paidCredits: 1 });
    await addUser({ credits: 2 });
    await addUser({ credits: 3, paidCredits: 2 }); // 무상 1 — 상한 미만
    await addUser({ credits: 10 }); // 무상 10 — 상한 이상
    await addUser({ credits: 11, paidCredits: 11 }); // 무상 0
    await addUser({ provider: 'guest', registered: false, credits: 4 }); // 게스트: 분포·대상에는 없고 잔액 합에는 든다
    await addUser({ credits: 50, paidCredits: 50, deleted: true }); // 탈퇴: 어디에도 없다

    const d = await credits();
    const bucket = (k: string, x: AdminCreditsDto) => x.balances.buckets.find((v) => v.bucket === k)!;
    expect(d.balances.buckets.map((v) => v.bucket)).toEqual(['0', '1', '2', '3-10', '11+']);
    const diff = (k: string) => ({ members: bucket(k, d).members - bucket(k, before).members, withPaid: bucket(k, d).withPaid - bucket(k, before).withPaid });
    expect(diff('0')).toEqual({ members: 1, withPaid: 0 });
    expect(diff('1')).toEqual({ members: 1, withPaid: 1 });
    expect(diff('2')).toEqual({ members: 1, withPaid: 0 });
    expect(diff('3-10')).toEqual({ members: 2, withPaid: 1 });
    expect(diff('11+')).toEqual({ members: 1, withPaid: 1 });
    expect(d.balances.members - before.balances.members).toBe(6);
    expect(d.balances.members).toBe(d.balances.buckets.reduce((s, v) => s + v.members, 0));

    expect(d.summary.balance.paid - before.summary.balance.paid).toBe(1 + 2 + 11);
    expect(d.summary.balance.free - before.summary.balance.free).toBe(0 + 2 + 1 + 10 + 4);
    // 상한(무상 2) 이상: credits 2(무상 2)와 credits 10 — 두 명
    expect(d.summary.dailyTicketCappedNow - before.summary.dailyTicketCappedNow).toBe(2);
    expect(d.summary.dailyTicketMembersNow - before.summary.dailyTicketMembersNow).toBe(6);
  });

  it('예약 실행 기록이 있는 날은 실행 시각·대상 회원·지급·건너뜀을 그대로 쓰고, 실행이 빠진 날을 가린다', async () => {
    const now = Date.now();
    const day = (n: number) => kst(now - n * DAY);
    const at8 = (n: number) => Date.parse(`${day(n)}T20:00:04+09:00`);
    const run = (n: number, ok: number, result: Record<string, number | string | null> | null) =>
      db.insert(cronRuns).values({ id: newId(), name: '매일 저녁 질문권', startedAt: at8(n), finishedAt: at8(n) + 900, ok, error: ok ? null : 'Error: 실패', result });
    // 13일 전부터 기록을 남겼다(결과 수치 없는 옛 기록)
    await run(13, 1, null);
    await run(12, 1, { date: day(12), members: 10, granted: 3, skipped: 7, already: 0, failedChunks: 0 });
    // 같은 날 다시 실행: 지급은 합, 대상·건너뜀은 첫 실행 값
    await run(12, 1, { date: day(12), members: 10, granted: 0, skipped: 7, already: 3, failedChunks: 0 });
    await run(11, 1, { date: day(11), members: 5, granted: 0, skipped: 5, already: 0, failedChunks: 0 });
    await run(10, 1, { date: day(10), members: 8, granted: 2, skipped: 1, already: 0, failedChunks: 1 });
    await run(9, 0, null);
    // 8일 전은 실행 기록이 없다

    const d = await credits(14);
    const row = (n: number) => d.dailyTicket.days.find((r) => r.date === day(n))!;
    expect(row(12)).toEqual({ date: day(12), ranAt: at8(12), members: 10, granted: 3, skipped: 7, recorded: true, status: 'ok' });
    expect(row(11)).toMatchObject({ members: 5, granted: 0, skipped: 5, recorded: true, status: 'all_capped' });
    expect(row(10)).toMatchObject({ granted: 2, recorded: true, status: 'partial' });
    expect(row(9)).toMatchObject({ ranAt: at8(9), members: null, skipped: null, recorded: false, status: 'failed' });
    expect(row(8)).toMatchObject({ ranAt: null, granted: 0, recorded: false, status: 'missed' });
    // 결과 수치가 없는 옛 기록은 실행 시각만 쓰고 원장으로 추정한다
    expect(row(13)).toMatchObject({ ranAt: at8(13), members: null, recorded: false });
    // 앞 시험에서 원장 줄을 넣은 3일 전은 실행 기록이 없지만 지급이 있어 정상(기록 전 추정)
    expect(row(3)).toMatchObject({ granted: 2, recorded: false, status: 'ok' });
  });
});
