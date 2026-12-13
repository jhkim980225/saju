/**
 * 회원 하루 무료 질문(DAILY_FREE_CHAT)과 상담 맞춤 정보(context) — docs/features/ask.md.
 * - 회원은 KST 하루 1번 질문권 없이 묻는다. 무료가 남았으면 질문권보다 먼저 쓰고, 게스트는 무료가 없다.
 * - 동시 요청·같은 요청 ID 재요청에도 무료는 한 번만 쓰인다.
 * - 무료로 물은 질문이 AI 장애로 실패하면 오늘 무료를 되돌린다(질문권을 새로 주지 않는다). 거절은 되돌리지 않는다.
 * - context 는 AI 호출 인자로 넘어가고('private' 은 프롬프트 글에서 빠진다), 규칙 기반 답변은 focus 분야를 먼저 다룬다.
 * AI 응답은 가짜로 대체한다(실제 Anthropic 호출 없음).
 */
import { calculateSaju } from '@saju/core';
import { DAILY_FREE_CHAT } from '@saju/shared';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { creditLedger, dailyFreeChats, users } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { chatContextText, type AiFailure, type AiService } from '../src/modules/ai/service.js';
import { ruleBasedAnswer } from '../src/modules/chat/service.js';
import { AI_REFUND_REF } from '../src/modules/commerce/service.js';

const BIRTH = { calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'male' } as const;

let db: ReturnType<typeof createDb>['db'];
let app: App;
let chatReply: { text: string; generator: 'ai' } | AiFailure = { text: '올해 하반기가 더 낫습니다.', generator: 'ai' };
let chatDelay = 0;
const chatInputs: Parameters<AiService['chat']>[0][] = [];

beforeAll(async () => {
  const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: 'sk-ant-test-not-real', SIGNUP_BONUS_CREDITS: '0' });
  ({ db } = createDb(':memory:'));
  await runMigrations(db);
  await seedProducts(db);
  app = await buildApp({ config, db });
  app.ctx.services.ai.chat = async (input) => {
    chatInputs.push(input);
    if (chatDelay) await new Promise((r) => setTimeout(r, chatDelay));
    return chatReply;
  };
});
afterAll(async () => {
  await app.close();
});
beforeEach(() => {
  chatReply = { text: '올해 하반기가 더 낫습니다.', generator: 'ai' };
  chatDelay = 0;
  chatInputs.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

const api = async (method: 'GET' | 'POST', url: string, opts: { token?: string; body?: unknown } = {}) => {
  const res = await app.inject({
    method,
    url: `/api/v1${url}`,
    headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {},
    ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
  });
  return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
};

let seq = 0;
async function member(credits = 0) {
  const r = await api('POST', '/auth/signup', { body: { email: `free-chat-${++seq}@example.com`, password: 'password1234', nickname: '서윤' } });
  expect(r.status).toBe(201);
  const userId = r.body.user.id as string;
  const token = r.body.accessToken as string;
  if (credits) await app.ctx.services.commerce.grantFreeCredits(userId, credits, '테스트 지급');
  const profileId = (await api('POST', '/profiles', { token, body: { name: '서윤', relation: 'self', birth: BIRTH } })).body.id as string;
  return { token, userId, profileId };
}
async function guest(credits = 0) {
  const g = await api('POST', '/auth/guest', { body: { deviceId: `free-chat-guest-${++seq}-device` } });
  expect(g.status).toBe(200);
  const token = g.body.accessToken as string;
  const userId = g.body.user.id as string;
  if (credits) await app.ctx.services.commerce.grantFreeCredits(userId, credits, '테스트 지급');
  const profileId = (await api('POST', '/profiles', { token, body: { name: '서윤', relation: 'self', birth: BIRTH } })).body.id as string;
  return { token, userId, profileId };
}
const ask = (m: { token: string; profileId: string }, extra: Record<string, unknown> = {}) =>
  api('POST', '/chat', { token: m.token, body: { profileId: m.profileId, message: '올해 이직해도 될까요?', ...extra } });
const wallet = async (token: string) => (await api('GET', '/wallet', { token })).body;
const freeRows = async (userId: string) => db.select().from(dailyFreeChats).where(eq(dailyFreeChats.userId, userId));

describe('회원 하루 무료 질문', () => {
  it('첫 질문은 무료(질문권 그대로), 두 번째는 질문권 차감, 질문권도 없으면 402', async () => {
    const m = await member(1);
    const r1 = await ask(m);
    expect(r1.status).toBe(200);
    expect(r1.body).toMatchObject({ usedFree: true, freeChatLeft: 0, creditsLeft: 1, generator: 'ai' });
    const r2 = await ask(m);
    expect(r2.status).toBe(200);
    expect(r2.body).toMatchObject({ usedFree: false, freeChatLeft: 0, creditsLeft: 0 });
    const r3 = await ask(m);
    expect(r3.status).toBe(402);
    expect(r3.body.error.code).toBe('INSUFFICIENT_CREDITS');
    // 무료 질문은 질문권 원장에 차감 줄을 남기지 않는다
    const consumes = await db.select().from(creditLedger).where(and(eq(creditLedger.userId, m.userId), eq(creditLedger.reason, 'consume')));
    expect(consumes).toHaveLength(1);
  });

  it('질문권이 0이어도 회원은 오늘 첫 질문을 할 수 있다', async () => {
    const m = await member(0);
    const r = await ask(m);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ usedFree: true, freeChatLeft: 0, creditsLeft: 0 });
  });

  it('게스트는 무료가 없다 — 질문권을 차감하고, 없으면 402', async () => {
    const g = await guest(1);
    const r1 = await ask(g);
    expect(r1.status).toBe(200);
    expect(r1.body).toMatchObject({ usedFree: false, freeChatLeft: 0, creditsLeft: 0 });
    expect((await ask(g)).status).toBe(402);
    expect(await freeRows(g.userId)).toHaveLength(0);
  });

  it('다음 날(KST 0시가 지나면) 다시 무료 1회 — 쌓이지 않는다', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T14:50:00Z')); // KST 12-13 23:50
    const m = await member(2);
    expect((await ask(m)).body.usedFree).toBe(true);
    expect((await ask(m)).body.usedFree).toBe(false);
    vi.setSystemTime(new Date('2026-12-13T15:05:00Z')); // KST 12-14 00:05
    const w = await wallet(m.token);
    expect(w.dailyFreeChat).toEqual({ limit: DAILY_FREE_CHAT, remaining: 1, resetsAt: '2026-12-14T15:00:00.000Z' });
    const r = await ask(m);
    expect(r.body).toMatchObject({ usedFree: true, freeChatLeft: 0, creditsLeft: 1 });
    expect((await ask(m)).body).toMatchObject({ usedFree: false, creditsLeft: 0 });
  });

  it('동시에 두 요청이 와도 무료는 한 번만 쓰인다', async () => {
    const m = await member(5);
    chatDelay = 20;
    const rs = await Promise.all([ask(m), ask(m)]);
    expect(rs.map((r) => r.status)).toEqual([200, 200]);
    expect(rs.map((r) => r.body.usedFree).sort()).toEqual([false, true]);
    expect((await wallet(m.token)).credits).toBe(4);
    expect(await freeRows(m.userId)).toHaveLength(1);
  });

  it('동시에 두 요청이 오고 질문권이 없으면 하나는 무료, 하나는 402', async () => {
    const m = await member(0);
    chatDelay = 20;
    const rs = await Promise.all([ask(m), ask(m)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 402]);
  });

  it('같은 요청 ID 로 다시 보내면 무료를 다시 쓰지 않고 처음 답을 돌려준다', async () => {
    const m = await member(2);
    const body = { requestId: `req-free-chat-${seq}-0001` };
    const r1 = await ask(m, body);
    const r2 = await ask(m, body);
    expect(r1.body).toMatchObject({ usedFree: true, freeChatLeft: 0, creditsLeft: 2 });
    expect(r2.status).toBe(200);
    expect(r2.body.reply.id).toBe(r1.body.reply.id);
    expect(r2.body).toMatchObject({ usedFree: true, freeChatLeft: 0, creditsLeft: 2 });
    expect(chatInputs).toHaveLength(1);
    expect(await freeRows(m.userId)).toHaveLength(1);
  });

  it('무료로 물은 질문이 AI 장애로 실패하면 오늘 무료를 되돌린다(질문권은 새로 주지 않는다)', async () => {
    const m = await member(0);
    chatReply = { failed: 'unavailable' };
    const r = await ask(m);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ generator: 'rule', usedFree: true, freeChatLeft: 1, creditsLeft: 0 });
    const refunds = await db.select().from(creditLedger).where(and(eq(creditLedger.userId, m.userId), eq(creditLedger.refType, AI_REFUND_REF)));
    expect(refunds).toHaveLength(0);
    // 되돌린 무료로 다시 물을 수 있다
    chatReply = { text: '올해 하반기가 더 낫습니다.', generator: 'ai' };
    expect((await ask(m)).body).toMatchObject({ generator: 'ai', usedFree: true, freeChatLeft: 0 });
  });

  it('문체 검사 탈락도 무료를 되돌리고, 거절은 되돌리지 않는다', async () => {
    const m = await member(0);
    chatReply = { failed: 'filtered' };
    expect((await ask(m)).body).toMatchObject({ usedFree: true, freeChatLeft: 1 });
    chatReply = { failed: 'refused' };
    expect((await ask(m)).body).toMatchObject({ generator: 'rule', usedFree: true, freeChatLeft: 0 });
  });

  it('무료 되돌리기는 하루 5번까지 — 질문권 환급 상한과 따로 센다', async () => {
    const m = await member(0);
    chatReply = { failed: 'unavailable' };
    for (let i = 0; i < 5; i++) expect((await ask(m)).body.freeChatLeft).toBe(1);
    expect((await ask(m)).body).toMatchObject({ usedFree: true, freeChatLeft: 0 });
    expect((await ask(m)).status).toBe(402);
  });

  it('GET /wallet — 회원은 dailyFreeChat(limit·remaining·다음 KST 0시), 게스트는 null', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T01:00:00Z')); // KST 12-13 10:00
    const m = await member(0);
    expect((await wallet(m.token)).dailyFreeChat).toEqual({ limit: 1, remaining: 1, resetsAt: '2026-12-13T15:00:00.000Z' });
    await ask(m);
    expect((await wallet(m.token)).dailyFreeChat).toEqual({ limit: 1, remaining: 0, resetsAt: '2026-12-13T15:00:00.000Z' });
    const g = await guest();
    expect((await wallet(g.token)).dailyFreeChat).toBeNull();
  });
});

describe('상담 맞춤 정보(context)', () => {
  it('context 를 AI 호출 인자로 넘기고, 프롬프트 글에는 라벨로 들어간다(private 은 빠진다)', async () => {
    const m = await member(0);
    const context = { love: 'dating', work: 'private', focus: 'money' } as const;
    expect((await ask(m, { context })).status).toBe(200);
    expect(chatInputs).toHaveLength(1);
    expect(chatInputs[0]!.context).toEqual(context);
    const text = chatContextText(chatInputs[0]!.context);
    expect(text).toBe('[사용자가 알려 준 상황]\n- 곁에 있는 사람: 만나는 사람이 있어요\n- 가장 궁금한 것: 돈·재물');
    expect(text).not.toContain('말하고 싶지 않아요');
  });

  it('모두 private 이거나 비어 있으면 프롬프트에 넣지 않는다', () => {
    expect(chatContextText(undefined)).toBeNull();
    expect(chatContextText({})).toBeNull();
    expect(chatContextText({ love: 'private', work: 'private', focus: 'private' })).toBeNull();
  });

  it('잘못된 값은 400', async () => {
    const m = await member(0);
    expect((await ask(m, { context: { love: 'unknown' } })).status).toBe(400);
  });

  it('규칙 기반 답변 — 질문에 주제 낱말이 없으면 focus 분야를 먼저 다룬다(질문 낱말이 우선)', () => {
    const chart = calculateSaju(BIRTH);
    const plain = '요즘 어떻게 지내면 좋을까요?';
    expect(ruleBasedAnswer(chart, plain, 'full', '서윤', 'money')).toBe(ruleBasedAnswer(chart, '돈 관리는 어떻게 할까요?', 'full', '서윤'));
    expect(ruleBasedAnswer(chart, plain, 'full', '서윤', 'work')).toBe(ruleBasedAnswer(chart, '이직해도 될까요?', 'full', '서윤'));
    expect(ruleBasedAnswer(chart, plain, 'full', '서윤', 'private')).toBe(ruleBasedAnswer(chart, plain, 'full', '서윤'));
    // 질문에 주제가 있으면 질문을 따른다
    expect(ruleBasedAnswer(chart, '연애운이 궁금해요', 'full', '서윤', 'money')).toBe(ruleBasedAnswer(chart, '연애운이 궁금해요', 'full', '서윤'));
  });
});

describe('관리자는 모든 기능을 연다', () => {
  it('질문권·무료 질문 없이 AI 상담을 계속 쓰고, 유료 콘텐츠가 전체 이용으로 열린다', async () => {
    const m = await member(0);
    await db.update(users).set({ role: 'admin' }).where(eq(users.id, m.userId));
    for (let i = 0; i < 3; i++) {
      const r = await ask(m);
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ usedFree: false, creditsLeft: 0, generator: 'ai' });
    }
    // 무료 질문도 질문권도 쓰지 않는다
    expect(await freeRows(m.userId)).toHaveLength(0);
    expect(await db.select().from(creditLedger).where(eq(creditLedger.userId, m.userId))).toHaveLength(0);
    expect(await app.ctx.services.commerce.isPremium(m.userId)).toBe(true);
    expect(await app.ctx.services.commerce.isAdmin(m.userId)).toBe(true);
  });

  it('일반 회원은 그대로 — 전체 이용이 아니다', async () => {
    const m = await member(0);
    expect(await app.ctx.services.commerce.isPremium(m.userId)).toBe(false);
    expect(await app.ctx.services.commerce.isAdmin(m.userId)).toBe(false);
  });
});
