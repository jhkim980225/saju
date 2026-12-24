/**
 * AI 실패 처리 — 비용이 되풀이해 나지 않게.
 * - 타로 이야기·택일 다듬기: 실패해도 결과당 최대 횟수·재시도 간격 안에서만 다시 부르고, 동시 요청(다른 인스턴스 포함)은 한 번만 부른다.
 * - 상담·꿈풀이: 거절(refused)이면 질문권을 차감한 채 규칙 기반 답, 서비스 쪽 장애(unavailable)면 환급 — 환급은 하루 상한까지.
 * AI 응답은 가짜로 대체한다(실제 Anthropic 호출 없음).
 */
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig, type AppConfig } from '../src/config/env.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { creditLedger, reports, tarotReadings, users } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import type { AiFailure, TarotStoryInput } from '../src/modules/ai/service.js';
import { AI_REFUND_DAILY_LIMIT, AI_REFUND_REF } from '../src/modules/commerce/service.js';
import { AI_POLISH_MAX_ATTEMPTS } from '../src/modules/taekil/service.js';
import { AI_STORY_MAX_ATTEMPTS, cleanTarotStory } from '../src/modules/tarot/service.js';

const BIRTH = { calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'male' } as const;
const DAY = 86_400_000;
const kstDay = (n: number) => new Date(Date.now() + 9 * 3_600_000 + n * DAY).toISOString().slice(0, 10);

let config: AppConfig;
let db: ReturnType<typeof createDb>['db'];
let app: App;
/** 같은 DB 를 쓰는 두 번째 인스턴스 — 다른 Worker 인스턴스처럼 메모리(inflight)를 나누지 않는다 */
let other: App;

beforeAll(async () => {
  config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: 'sk-ant-test-not-real', SIGNUP_BONUS_CREDITS: '0' });
  ({ db } = createDb(':memory:'));
  await runMigrations(db);
  await seedProducts(db);
  app = await buildApp({ config, db });
  other = await buildApp({ config, db });
});
afterAll(async () => {
  await app.close();
  await other.close();
});

const call = async (target: App, method: 'GET' | 'POST', url: string, opts: { token?: string; body?: unknown } = {}) => {
  const res = await target.inject({
    method,
    url: `/api/v1${url}`,
    headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {},
    ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
  });
  return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
};
const api = (method: 'GET' | 'POST', url: string, opts: { token?: string; body?: unknown } = {}) => call(app, method, url, opts);

let seq = 0;
/** 회원 + 프로필 (+ 질문권, 플러스 구독으로 유료 결과를 모두 연다) */
async function member(opts: { credits?: number; premium?: boolean } = {}) {
  const r = await api('POST', '/auth/signup', { body: { email: `ai-fail-${++seq}@example.com`, password: 'password1234', nickname: '서윤' } });
  expect(r.status).toBe(201);
  const userId = r.body.user.id as string;
  const token = r.body.accessToken as string;
  if (opts.credits) await app.ctx.services.commerce.grantFreeCredits(userId, opts.credits, '테스트 지급');
  if (opts.premium) await db.update(users).set({ premiumUntil: Date.now() + 30 * DAY }).where(eq(users.id, userId));
  const profileId = (await api('POST', '/profiles', { token, body: { name: '서윤', relation: 'self', birth: BIRTH } })).body.id as string;
  return { token, userId, profileId };
}
const credits = async (token: string) => (await api('GET', '/wallet', { token })).body.credits as number;

describe('타로 이야기 — 실패해도 재시도 횟수·간격 제한', () => {
  let calls = 0;
  let delay = 0;
  let reply: string[] | null = null;
  /** 마지막으로 AI 에 넘긴 입력 */
  let lastInput: TarotStoryInput | null = null;
  beforeAll(() => {
    const stub = async (input: TarotStoryInput) => {
      calls++;
      lastInput = input;
      if (delay) await new Promise((r) => setTimeout(r, delay));
      return reply;
    };
    app.ctx.services.ai.tarotStory = stub;
    other.ctx.services.ai.tarotStory = stub;
  });

  const draw = async (token: string, question: string) => {
    const s = await api('POST', '/tarot/shuffle', { token, body: { spread: 'three', topic: 'self', question } });
    const r = await api('POST', '/tarot/readings', { token, body: { deckToken: s.body.deckToken, spread: 'three', topic: 'self', question, picks: [0, 1, 2] } });
    expect(r.status).toBe(200);
    return r.body;
  };
  const row = async (id: string) => (await db.select().from(tarotReadings).where(eq(tarotReadings.id, id)))[0]!;
  /** 재시도 간격이 지난 것처럼 */
  const elapse = (id: string) => db.update(tarotReadings).set({ aiRetryAt: Date.now() - 1 }).where(eq(tarotReadings.id, id));

  it('실패한 리딩을 여러 번 열어도 간격 안에서는 다시 부르지 않고, 간격이 지나도 최대 횟수까지만 부른다', async () => {
    const { token } = await member({ premium: true });
    calls = 0;
    reply = null;
    const reading = await draw(token, '요즘 내 흐름');
    expect(reading.locked).toBe(false);
    expect(reading.generator).toBe('rule');
    expect(calls).toBe(1);
    // 실패 직후 — 다시 만들 수 있는 시각을 알려 준다(약 10분 뒤)
    expect(reading.aiStory.status).toBe('retry');
    expect(Date.parse(reading.aiStory.retryAt)).toBeGreaterThan(Date.now() + 9 * 60_000);
    for (let i = 0; i < 5; i++) {
      const again = (await api('GET', `/tarot/readings/${reading.id}`, { token })).body;
      expect(again.generator).toBe('rule');
      expect(again.aiStory).toEqual(reading.aiStory);
    }
    expect(calls).toBe(1);
    expect((await row(reading.id)).aiAttempts).toBe(1);
    expect((await row(reading.id)).aiRetryAt).toBeGreaterThan(Date.now() + 9 * 60_000);

    // 둘째 시도도 실패 — 아직 한 번 남아 retry
    await elapse(reading.id);
    expect((await api('GET', `/tarot/readings/${reading.id}`, { token })).body.aiStory.status).toBe('retry');
    // 마지막 시도가 실패하면 그 응답부터 failed 이고 다시 만들 시각이 없다
    await elapse(reading.id);
    const last = (await api('GET', `/tarot/readings/${reading.id}`, { token })).body;
    expect(calls).toBe(AI_STORY_MAX_ATTEMPTS);
    expect(last.aiStory).toEqual({ status: 'failed', retryAt: null });
    // 규칙 기반 풀이는 그대로 다 들어 있다
    expect(last.generator).toBe('rule');
    expect(last.sections.find((s: any) => s.key === 'story').paragraphs.length).toBeGreaterThan(0);
    expect(last.sections.some((s: any) => s.locked)).toBe(false);

    for (let attempt = 0; attempt < 2; attempt++) {
      await elapse(reading.id);
      expect((await api('GET', `/tarot/readings/${reading.id}`, { token })).body.aiStory).toEqual({ status: 'failed', retryAt: null });
      await api('GET', `/tarot/readings/${reading.id}`, { token });
    }
    expect(calls).toBe(AI_STORY_MAX_ATTEMPTS);
    expect((await row(reading.id)).aiAttempts).toBe(AI_STORY_MAX_ATTEMPTS);
  });

  it('마지막 시도가 다른 요청에서 진행 중이면(횟수는 찼고 맡아 둔 시각이 남음) retry 로 알리고, 그 시각이 지나면 failed', async () => {
    const { token } = await member({ premium: true });
    calls = 0;
    reply = null;
    const reading = await draw(token, '진행 중인 마지막 시도');
    const until = Date.now() + 5 * 60_000;
    await db.update(tarotReadings).set({ aiAttempts: AI_STORY_MAX_ATTEMPTS, aiRetryAt: until }).where(eq(tarotReadings.id, reading.id));
    const during = (await api('GET', `/tarot/readings/${reading.id}`, { token })).body;
    expect(during.aiStory).toEqual({ status: 'retry', retryAt: new Date(until).toISOString() });
    await elapse(reading.id);
    expect((await api('GET', `/tarot/readings/${reading.id}`, { token })).body.aiStory).toEqual({ status: 'failed', retryAt: null });
    expect(calls).toBe(1);
  });

  it('동시에 여러 번 열어도(다른 인스턴스 포함) 한 번만 부른다', async () => {
    const { token } = await member();
    calls = 0;
    reply = null;
    const reading = await draw(token, '동시에 열기'); // 아직 잠김 — AI 를 부르지 않는다
    expect(reading.locked).toBe(true);
    expect(calls).toBe(0);
    // 잠긴 리딩은 AI 이야기 상태를 알리지 않는다
    expect(reading.aiStory).toEqual({ status: 'none', retryAt: null });
    const userId = (await db.select({ userId: tarotReadings.userId }).from(tarotReadings).where(eq(tarotReadings.id, reading.id)))[0]!.userId;
    await db.update(users).set({ premiumUntil: Date.now() + DAY }).where(eq(users.id, userId));
    delay = 30;
    const opened = await Promise.all(Array.from({ length: 6 }, (_, i) => call(i % 2 ? other : app, 'GET', `/tarot/readings/${reading.id}`, { token })));
    delay = 0;
    expect(opened.every((r) => r.status === 200)).toBe(true);
    expect(calls).toBe(1);
  });

  it('재시도가 성공하면 저장하고, 그 뒤로는 부르지 않는다', async () => {
    const { token } = await member({ premium: true });
    calls = 0;
    reply = null;
    const reading = await draw(token, '성공할 때까지');
    await elapse(reading.id);
    reply = ['카드끼리 이어지는 이야기 첫 문단', '둘째 문단'];
    const ok = await api('GET', `/tarot/readings/${reading.id}`, { token });
    expect(ok.body.generator).toBe('ai');
    expect(ok.body.aiStory).toEqual({ status: 'ready', retryAt: null });
    expect(calls).toBe(2);
    expect((await row(reading.id)).aiParagraphs).toEqual(reply);
    await elapse(reading.id);
    expect((await api('GET', `/tarot/readings/${reading.id}`, { token })).body.aiStory.status).toBe('ready');
    expect(calls).toBe(2);
  });

  it('AI 입력 — 켈틱 크로스는 고민 분야·자리 성격·핵심 조각·견준 결과를 넘기고, 응답에는 그 자료를 싣지 않는다', async () => {
    const { token } = await member({ premium: true });
    calls = 0;
    reply = null;
    lastInput = null;
    const body = { spread: 'celtic', topic: 'celtic', question: '올해 옮겨도 될까요?', focus: 'career' };
    const s = await api('POST', '/tarot/shuffle', { token, body });
    const r = await api('POST', '/tarot/readings', { token, body: { ...body, deckToken: s.body.deckToken, picks: [0, 7, 14, 21, 28, 35, 42, 49, 56, 63] } });
    expect(r.status).toBe(200);
    expect(calls).toBe(1);
    const input = lastInput!;
    expect(input.focus).toBe('일·진로');
    expect(input.question).toBe('올해 옮겨도 될까요?');
    expect(input.noContactAdvice).toBeUndefined();
    expect(input.cards).toHaveLength(10);
    for (const c of input.cards) {
      expect(c.role, c.position).toMatch(/[가-힣]/);
      expect(c.core!.length, c.position).toBeGreaterThan(3);
    }
    expect(input.cards[1]).toMatchObject({ position: '가로막는 것', role: '넘어야 할 과제' });
    expect(input.links).toHaveLength(5);
    for (const l of input.links!) expect(l.text.length).toBeGreaterThan(10);
    // 응답에는 AI 자료가 없다 — 서버 안에서만 쓴다
    expect(JSON.stringify(r.body)).not.toContain('aiMaterial');
    expect(r.body.focus).toBe('career');
    expect(r.body.aiStory.status).toBe('retry');
  });

  it('재회 5장 — 연락을 권하지 말라는 표시를 넘기고, AI 가 연락을 권한 글은 쓰지 않는다(실패로 세고 규칙 기반 이야기를 보여 준다)', async () => {
    const { token } = await member({ premium: true });
    calls = 0;
    lastInput = null;
    reply = ['멀어진 이유 자리의 카드는 서로 지친 시기를 뜻해요. 지금이 먼저 연락해 보기 좋은 때예요.', '상대도 기다리고 있으니 이번 주 안에 만나자고 제안하세요. 솔직하게 사과하면 다시 이어질 수 있어요.'];
    const body = { spread: 'reunion5', topic: 'reunion', question: '정리하는 게 맞을까요' };
    const s = await api('POST', '/tarot/shuffle', { token, body });
    const r = await api('POST', '/tarot/readings', { token, body: { ...body, deckToken: s.body.deckToken, picks: [3, 9, 20, 31, 44] } });
    expect(r.status).toBe(200);
    expect(calls).toBe(1);
    expect(lastInput!.noContactAdvice).toBe(true);
    expect(lastInput!.focus).toBeNull();
    expect(r.body.generator).toBe('rule');
    expect(r.body.aiStory.status).toBe('retry');
    expect((await row(r.body.id)).aiParagraphs).toBeNull();
    expect(JSON.stringify(r.body.sections)).not.toContain('먼저 연락해 보기');

    // 연락을 권하지 않는 글은 그대로 쓴다
    await elapse(r.body.id);
    reply = ['멀어진 이유 자리의 카드는 서로 지친 시기를 뜻해요. 지금 나의 마음 자리는 아직 정리되지 않은 감정을 보여 줍니다.', '연락을 서두르지 않는 편이 좋아요. 이번 주에는 내 생활의 일정부터 다시 세우세요.'];
    const ok = await api('GET', `/tarot/readings/${r.body.id}`, { token });
    expect(ok.body.generator).toBe('ai');
    expect(ok.body.aiStory.status).toBe('ready');
    expect(ok.body.sections.find((x: any) => x.key === 'story').paragraphs).toEqual(reply);
  });

  it('타로 규칙 검사 — 뽑지 않은 카드, 바뀐 방향, 정해진 결과, 칸 이름이 든 문장을 빼고, 많이 빠지면 쓰지 않는다', () => {
    const drawn = [
      { name: '황제', orientation: 'upright' as const },
      { name: '컵 2', orientation: 'reversed' as const },
      { name: '힘', orientation: 'upright' as const },
    ];
    const keep = (text: string) => cleanTarotStory([`지금 상황 자리의 황제는 정해 둔 순서를 지키려는 마음을 뜻해요. 컵 2(역방향)는 서로 어긋난 기대를 나타냅니다. 힘 카드는 서두르지 않는 태도를 권합니다. ${text}`], 'three', drawn);
    const dropped = (text: string) => !keep(text)!.join(' ').includes(text);
    // 그대로 두는 문장
    for (const fine of ['큰 힘을 들이지 않아도 되는 달이에요.', '컵 카드 2장이 함께 나와 감정이 중심이에요.', '역방향으로 나온 컵 2는 대화가 막힌 상태예요.', '황제(정방향)는 책임을 뜻합니다.']) expect(dropped(fine), fine).toBe(false);
    // 빼는 문장
    for (const bad of [
      '여황제는 넉넉한 마음을 뜻해요.',
      '탑 카드가 변화를 알립니다.',
      '소드 3도 함께 읽어요.',
      '컵의 퀸이 곁에 있어요.',
      '황제(역방향)는 고집을 뜻해요.',
      '정방향의 컵 2는 화해를 뜻해요.',
      '곧 연락이 와요.',
      '그 사람도 아직 좋아하고 있어요.',
      'core 에 적힌 대로 읽으면 됩니다.',
    ])
      expect(dropped(bad), bad).toBe(true);
    // 재회 5장에서만 연락 권유를 뺀다 — 상담전화 안내는 남긴다
    expect(cleanTarotStory(['황제는 책임을 뜻해요. 힘 카드는 기다림을 뜻합니다. 솔직하게 안부를 전하세요.'], 'reunion5', drawn)).toEqual(['황제는 책임을 뜻해요. 힘 카드는 기다림을 뜻합니다.']);
    expect(cleanTarotStory(['황제는 책임을 뜻해요. 힘 카드는 기다림을 뜻합니다. 솔직하게 안부를 전하세요.'], 'feelings5', drawn)![0]).toContain('안부');
    expect(cleanTarotStory(['황제는 책임을 뜻해요. 힘 카드는 기다림을 뜻합니다. 자살예방상담전화 109에 연락해 주세요.'], 'reunion5', drawn)![0]).toContain('109');
    // 3분의 1 넘게 빠지면 전체를 쓰지 않는다
    expect(cleanTarotStory(['여황제는 넉넉한 마음을 뜻해요. 황제는 책임을 뜻해요.'], 'three', drawn)).toBeNull();
    expect(cleanTarotStory([], 'three', drawn)).toBeNull();
  });
});

describe('택일 AI 다듬기 — 실패해도 재시도 횟수·간격 제한', () => {
  let calls = 0;
  let delay = 0;
  let succeed = false;
  beforeAll(() => {
    const stub: App['ctx']['services']['ai']['enhanceSections'] = async ({ draft }) => {
      calls++;
      if (delay) await new Promise((r) => setTimeout(r, delay));
      return succeed ? { sections: draft.map((s) => ({ ...s, summary: `다듬은 ${s.summary}` })), generator: 'ai', model: 'stub' } : { sections: draft, generator: 'rule', model: null };
    };
    app.ctx.services.ai.enhanceSections = stub;
    other.ctx.services.ai.enhanceSections = stub;
  });
  const row = async (id: string) => (await db.select().from(reports).where(eq(reports.id, id)))[0]!;
  const elapse = (id: string) => db.update(reports).set({ polishLeaseUntil: Date.now() - 1 }).where(eq(reports.id, id));

  it('실패한 결과를 여러 번 열어도 간격 안에서는 다시 부르지 않고, 최대 횟수까지만 부른다', async () => {
    const { token, profileId } = await member({ premium: true });
    calls = 0;
    succeed = false;
    const r = await api('POST', '/taekil', { token, body: { profileId, purpose: 'move', from: kstDay(3), to: kstDay(20) } });
    expect(r.status).toBe(201);
    expect(r.body.locked).toBe(false);
    expect(r.body.generator).toBe('rule');
    expect(calls).toBe(1);
    for (let i = 0; i < 5; i++) await api('GET', `/taekil/${r.body.id}`, { token });
    expect(calls).toBe(1);
    for (let i = 0; i < AI_POLISH_MAX_ATTEMPTS + 2; i++) {
      await elapse(r.body.id);
      await api('GET', `/taekil/${r.body.id}`, { token });
    }
    expect(calls).toBe(AI_POLISH_MAX_ATTEMPTS);
    expect((await row(r.body.id)).polishDone).toBe(AI_POLISH_MAX_ATTEMPTS);
  });

  it('동시에 여러 번 열어도(다른 인스턴스 포함) 한 번만 부르고, 성공하면 저장한다', async () => {
    const { token, profileId, userId } = await member();
    calls = 0;
    const r = await api('POST', '/taekil', { token, body: { profileId, purpose: 'move', from: kstDay(5), to: kstDay(25) } });
    expect(r.body.locked).toBe(true);
    expect(calls).toBe(0);
    await db.update(users).set({ premiumUntil: Date.now() + DAY }).where(eq(users.id, userId));
    succeed = true;
    delay = 30;
    const opened = await Promise.all(Array.from({ length: 6 }, (_, i) => call(i % 2 ? other : app, 'GET', `/taekil/${r.body.id}`, { token })));
    delay = 0;
    expect(opened.every((x) => x.status === 200)).toBe(true);
    expect(calls).toBe(1);
    expect((await row(r.body.id)).generator).toBe('ai');
    expect((await api('GET', `/taekil/${r.body.id}`, { token })).body.generator).toBe('ai');
    expect(calls).toBe(1);
  });
});

describe('상담·꿈풀이 — 거절은 차감, 장애는 환급(하루 상한)', () => {
  let chatReply: { text: string; generator: 'ai' } | AiFailure = { failed: 'unavailable' };
  let dreamReply: { headline: string; paragraphs: string[] } | AiFailure = { failed: 'unavailable' };
  let chatCalls = 0;
  beforeAll(() => {
    app.ctx.services.ai.chat = async () => {
      chatCalls++;
      return chatReply;
    };
    app.ctx.services.ai.dreamInterpret = async () => dreamReply;
  });
  const chat = (token: string, profileId: string, message = '올해 이직해도 될까요?') => api('POST', '/chat', { token, body: { profileId, message } });
  const dream = (token: string) => api('POST', '/dream/interpret', { token, body: { text: '큰 뱀이 집 안으로 들어왔어요' } });
  const refundsOf = async (userId: string) => (await db.select().from(creditLedger).where(and(eq(creditLedger.userId, userId), eq(creditLedger.refType, AI_REFUND_REF)))).length;

  it('상담 — 거절이면 질문권을 차감한 채 규칙 기반 답을 준다', async () => {
    const { token, profileId, userId } = await member({ credits: 3 });
    chatReply = { failed: 'refused' };
    const r = await chat(token, profileId);
    expect(r.status).toBe(200);
    expect(r.body.generator).toBe('rule');
    expect(r.body.reply.content.length).toBeGreaterThan(20);
    expect(r.body.creditsLeft).toBe(2);
    expect(await refundsOf(userId)).toBe(0);
  });

  it('상담 — 서비스 쪽 장애면 규칙 기반 답과 함께 질문권을 돌려준다', async () => {
    const { token, profileId, userId } = await member({ credits: 3 });
    chatReply = { failed: 'unavailable' };
    const r = await chat(token, profileId);
    expect(r.body.generator).toBe('rule');
    expect(r.body.creditsLeft).toBe(3);
    const w = (await api('GET', '/wallet', { token })).body;
    expect(w.ledger.some((l: any) => l.memo === 'AI 상담 실패 환급' && l.delta === 1)).toBe(true);
    expect(await refundsOf(userId)).toBe(1);
  });

  it('상담 — 성공하면 차감, 환급 없음', async () => {
    const { token, profileId } = await member({ credits: 2 });
    chatReply = { text: '이직은 하반기가 낫습니다.', generator: 'ai' };
    const r = await chat(token, profileId);
    expect(r.body.generator).toBe('ai');
    expect(r.body.creditsLeft).toBe(1);
  });

  it('꿈풀이 — 거절이면 차감(creditsCharged 1), 장애면 환급(creditsCharged 0)', async () => {
    const { token } = await member({ credits: 3 });
    dreamReply = { failed: 'refused' };
    const refused = await dream(token);
    expect(refused.body).toMatchObject({ generator: 'rule', creditsCharged: 1, creditsLeft: 2 });
    dreamReply = { failed: 'unavailable' };
    const down = await dream(token);
    expect(down.body).toMatchObject({ generator: 'rule', creditsCharged: 0, creditsLeft: 2 });
  });

  it(`장애 환급은 상담·꿈풀이를 합쳐 하루 ${AI_REFUND_DAILY_LIMIT}번까지 — 넘으면 차감한 채로 둔다`, async () => {
    const { token, profileId, userId } = await member({ credits: 20 });
    chatReply = { failed: 'unavailable' };
    dreamReply = { failed: 'unavailable' };
    for (let i = 0; i < AI_REFUND_DAILY_LIMIT - 1; i++) expect((await chat(token, profileId, `질문 ${i}`)).body.creditsLeft).toBe(20);
    expect((await dream(token)).body).toMatchObject({ creditsCharged: 0, creditsLeft: 20 });
    expect(await refundsOf(userId)).toBe(AI_REFUND_DAILY_LIMIT);

    expect((await chat(token, profileId, '한 번 더')).body.creditsLeft).toBe(19);
    expect((await dream(token)).body).toMatchObject({ creditsCharged: 1, creditsLeft: 18 });
    expect(await refundsOf(userId)).toBe(AI_REFUND_DAILY_LIMIT);

    // 어제 받은 환급은 오늘 상한에 세지 않는다
    await db.update(creditLedger).set({ createdAt: Date.now() - 2 * DAY }).where(and(eq(creditLedger.userId, userId), eq(creditLedger.refType, AI_REFUND_REF)));
    expect((await chat(token, profileId, '다음 날')).body.creditsLeft).toBe(18);
  });

  it('동시에 장애가 나도 하루 환급 상한을 넘지 않는다', async () => {
    const { token, profileId, userId } = await member({ credits: 20 });
    chatReply = { failed: 'unavailable' };
    await Promise.all(Array.from({ length: AI_REFUND_DAILY_LIMIT + 3 }, (_, i) => chat(token, profileId, `동시 ${i}`)));
    expect(await refundsOf(userId)).toBe(AI_REFUND_DAILY_LIMIT);
    expect(await credits(token)).toBe(20 - 3);
  });

  it('AI 키가 없으면(규칙 기반 운영) 차감하지 않는다', async () => {
    const plain = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '', SIGNUP_BONUS_CREDITS: '0' });
    const created = createDb(':memory:');
    await runMigrations(created.db);
    await seedProducts(created.db);
    const noKey = await buildApp({ config: plain, db: created.db });
    const signup = await call(noKey, 'POST', '/auth/signup', { body: { email: 'ai-fail-nokey@example.com', password: 'password1234' } });
    await noKey.ctx.services.commerce.grantFreeCredits(signup.body.user.id, 2, '테스트 지급');
    const token = signup.body.accessToken as string;
    const profileId = (await call(noKey, 'POST', '/profiles', { token, body: { name: '서윤', relation: 'self', birth: BIRTH } })).body.id;
    const r = await call(noKey, 'POST', '/chat', { token, body: { profileId, message: '올해 운은 어떤가요?' } });
    expect(r.body).toMatchObject({ generator: 'rule', creditsLeft: 2 });
    const d = await call(noKey, 'POST', '/dream/interpret', { token, body: { text: '큰 뱀이 집 안으로 들어왔어요' } });
    expect(d.body).toMatchObject({ generator: 'rule', creditsCharged: 0, creditsLeft: 2 });
    await noKey.close();
  });
});
