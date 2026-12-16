/**
 * 상담사 넷(진·재·몽·도, 2026-12-16 운영자 결정 '우선 남성만')의 페르소나와 상담사별 대화방 — docs/decisions/2026-12-persona-counselors.md, docs/features/ask.md.
 * - 페르소나 정의(packages/shared/src/counselors.ts): 필수 항목, 꾸민 설정(경력·나이·자격·출신·후기) 없음, 말투 예시가 높임 단계와 맞음
 * - 지시문: 상담사마다 공통 안전 규칙과 자기 이름이 들어가고, 공통 블록은 모두 같다(캐시 공유), system 블록을 나눠 보낸다
 * - 문체 검사: 상담사 말투(반말·감탄·말줄임표)는 통과하고, 한자·'당신'·'너'는 막는다
 * - 방 분리: 다른 상담사의 대화가 조회·AI 맥락에 섞이지 않고, 지우기는 그 방만, 상담사 없는 옛 요청은 진의 방
 * - 규칙 기반 답의 첫 문장·끝 문장이 상담사 말투로 나온다
 * AI 응답은 가짜로 대체한다(실제 Anthropic 호출 없음).
 */
import Anthropic from '@anthropic-ai/sdk';
import { calculateSaju } from '@saju/core';
import { CHAT_COUNSELORS, COUNSELOR_PERSONAS, DEFAULT_CHAT_COUNSELOR, chatSendSchema, counselorForField, type ChatCounselor } from '@saju/shared';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { chatMessages } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { chatAllowance, cleanAiText } from '../src/modules/ai/plainOutput.js';
import { CHAT_COMMON, chatPersonaText, chatSystemBlocks, chatSystemFor, createAiService, type AiFailure, type AiService } from '../src/modules/ai/service.js';
import { ruleBasedAnswer } from '../src/modules/chat/service.js';
import { toneProblems } from '../src/modules/interpretation/plainGuard.js';
import { newId } from '../src/lib/ids.js';

const BIRTH = { calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'male' } as const;

/** 실제 사람처럼 꾸미는 설정 — 페르소나의 자기소개 칸(이름 뜻·분야·소개·성격)에 들어가면 안 된다 */
const FICTION_WORDS = /경력|년차|연차|자격증|자격|나이|살이|세의|출신|후기|베테랑|석사|박사|졸업|수상|\d+\s?(년|살|세)|전직|고향|명리학자|역술인|선생님/;
/** 말투 칸(규칙·말버릇·예시·하지 않는 것)에서의 경력 주장 — '제가 오래 봐 온', '상담해 온' 같은 1인칭 경험 */
const EXPERIENCE_CLAIM = /(저는|제가|내가|나는)[^.]{0,20}(경력|년차|자격|상담해 ?(온|왔)|봐 ?(온|왔)|만나 ?(온|왔))/;

describe('페르소나 정의(counselors.ts)', () => {
  it('네 상담사(모두 남성)가 정해진 순서로 있고, 기본 상담사는 진이다', () => {
    expect([...CHAT_COUNSELORS]).toEqual(['jin', 'jae', 'mong', 'do']);
    expect(CHAT_COUNSELORS.every((k) => COUNSELOR_PERSONAS[k].gender === 'male')).toBe(true);
    expect(DEFAULT_CHAT_COUNSELOR).toBe('jin');
    expect(Object.keys(COUNSELOR_PERSONAS).sort()).toEqual([...CHAT_COUNSELORS].sort());
  });

  for (const key of CHAT_COUNSELORS) {
    const p = COUNSELOR_PERSONAS[key];
    it(`${key}(${p.name}) — 필수 항목이 비어 있지 않다`, () => {
      expect(p.key).toBe(key);
      expect(p.name).toMatch(/^[가-힣]$/);
      for (const v of [p.nameMeaning, p.specialty, p.tagline]) expect(v.trim().length).toBeGreaterThan(0);
      expect(p.personality.length).toBeGreaterThanOrEqual(1);
      expect(p.approach.length).toBeGreaterThanOrEqual(2);
      expect(p.speech.rules.length).toBeGreaterThanOrEqual(1);
      expect(p.speech.habits.length).toBeGreaterThanOrEqual(1);
      expect(p.speech.samples.length).toBeGreaterThanOrEqual(1);
      expect(p.avoid.length).toBeGreaterThanOrEqual(1);
      for (const s of [...p.personality, ...p.approach, ...p.speech.rules, ...p.speech.habits, ...p.speech.samples, ...p.avoid]) expect(s.trim().length).toBeGreaterThan(0);
    });

    it(`${key}(${p.name}) — 나이·경력·자격·출신·후기 같은 꾸민 설정이 없다`, () => {
      for (const s of [p.nameMeaning, p.specialty, p.tagline, ...p.personality]) expect(s, s).not.toMatch(FICTION_WORDS);
      for (const s of [p.tagline, ...p.personality, ...p.approach, ...p.speech.rules, ...p.speech.habits, ...p.speech.samples, ...p.avoid]) expect(s, s).not.toMatch(EXPERIENCE_CLAIM);
    });

    it(`${key}(${p.name}) — 말투 예시·말버릇에 한자·'당신'·비유가 없고, 높임 단계와 맞다`, () => {
      for (const s of [...p.speech.samples, ...p.speech.habits]) {
        expect(s, s).not.toMatch(/[一-鿿]|당신|그대/);
        expect(toneProblems(s), s).toEqual([]);
      }
      const endings = p.speech.samples.flatMap((s) => s.split(/(?<=[.!?…])\s+/)).map((x) => x.replace(/["'”’]/g, '').trim());
      for (const e of endings) {
        if (p.speech.register === 'banmal') expect(e, e).not.toMatch(/(요|니다)[.!?…]?$/);
        if (p.speech.register === 'haeyo') expect(e, e).toMatch(/(요|죠)[.!?…]?$/);
        if (p.speech.register === 'hasipsio') expect(e, e).toMatch(/니다[.!?…]?$/);
      }
    });
  }

  it('반말은 재만 쓴다', () => {
    expect(CHAT_COUNSELORS.filter((k) => COUNSELOR_PERSONAS[k].speech.register === 'banmal')).toEqual(['jae']);
  });

  it('오늘의 운세 분야 → 상담사 추천(연애·관계는 진, 맞는 상담사가 없으면 진)', () => {
    expect(counselorForField('love')).toBe('jin');
    expect(counselorForField('wealth')).toBe('jae');
    expect(counselorForField('career')).toBe('jae');
    expect(counselorForField('health')).toBe('mong');
    expect(counselorForField('study')).toBe('do');
    expect(counselorForField(null)).toBe('jin');
  });

  it('요청 스키마 — counselor 는 선택이고, 모르는 값은 거부한다', () => {
    const base = { profileId: 'p1', message: '안녕하세요' };
    expect(chatSendSchema.safeParse(base).success).toBe(true);
    expect(chatSendSchema.safeParse({ ...base, counselor: 'jae' }).success).toBe(true);
    expect(chatSendSchema.safeParse({ ...base, counselor: 'seo' }).success).toBe(false);
    // 연은 궁합 화면의 얼굴로만 남고 물어보기 상담사가 아니다
    expect(chatSendSchema.safeParse({ ...base, counselor: 'yeon' }).success).toBe(false);
  });
});

describe('상담 지시문 하네스(공통 규칙 + 상담사 문단)', () => {
  for (const key of CHAT_COUNSELORS) {
    const p = COUNSELOR_PERSONAS[key];
    it(`${key}(${p.name}) — 공통 안전 규칙과 자기 이름, 자기 페르소나만 담는다`, () => {
      const prompt = chatSystemFor(key);
      // 공통 규칙: 근거·위기 안내·의료/법률/투자·공포 조장 금지·AI 정체성
      for (const rule of ['사주 요약에 근거해서만', '109(24시간)', '1577-0199', '전문가 상담을 권합니다', '공포 조장', '사람인 척하지 않습니다', '나이·경력·자격·출신·후기']) {
        expect(prompt, rule).toContain(rule);
      }
      expect(prompt).toContain(`달달사주의 AI 상담사 ${p.name}`);
      expect(prompt).toContain(`[상담사: ${p.name}]`);
      for (const s of [...p.personality, ...p.approach, ...p.speech.rules, ...p.speech.samples, ...p.avoid]) expect(prompt).toContain(s);
      // 다른 상담사의 문단은 들어가지 않는다
      for (const other of CHAT_COUNSELORS.filter((k) => k !== key)) expect(prompt).not.toContain(`[상담사: ${COUNSELOR_PERSONAS[other].name}]`);
      // 높임 단계 표시 — 반말은 재의 문단에만
      if (p.speech.register === 'banmal') expect(chatPersonaText(key)).toContain('높임 단계: 반말');
      else expect(chatPersonaText(key)).not.toContain('반말');
    });
  }

  it('공통 블록은 상담사와 상관없이 같고(캐시 공유), 상담사 이름이 들어가지 않는다', () => {
    const commons = CHAT_COUNSELORS.map((k) => chatSystemBlocks(k)[0]);
    expect(new Set(commons).size).toBe(1);
    expect(commons[0]).toBe(CHAT_COMMON);
    for (const k of CHAT_COUNSELORS) expect(CHAT_COMMON).not.toContain(`AI 상담사 ${COUNSELOR_PERSONAS[k].name}`);
    expect(new Set(CHAT_COUNSELORS.map((k) => chatSystemBlocks(k)[1])).size).toBe(CHAT_COUNSELORS.length);
  });

  it('이름 조사를 맞춘다(진으로서·재로서, 진이라고·재라고)', () => {
    expect(chatPersonaText('jin')).toContain('"진"으로서');
    expect(chatPersonaText('jae')).toContain('"재"로서');
    expect(chatPersonaText('jin')).toContain('AI 상담사 진"이라고');
    expect(chatPersonaText('do')).toContain('AI 상담사 도"라고');
  });

  describe('API 호출 — system 블록을 공통·상담사·사주 요약으로 나눠 캐시한다', () => {
    afterEach(() => vi.restoreAllMocks());

    const fakeResponse = (text: string) =>
      ({ id: 'msg_test', model: 'claude-haiku-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text }], usage: { input_tokens: 1, output_tokens: 1 } }) as unknown;

    it('상담사 문단이 두 번째 블록이고 세 블록 모두 캐시 표시가 있다. 재의 반말 답은 문체 검사를 통과한다', async () => {
      const banmal = '자, 정리해 보자. 서윤님은 지금 새 일보다 지출 정리가 먼저야. 현실적으로 보면 이번 달은 나가는 돈을 줄이는 게 맞아. 오늘은 카드 명세서를 한 번 훑어봐.';
      const create = vi.spyOn(Anthropic.Beta.Messages.prototype, 'create').mockResolvedValue(fakeResponse(banmal) as never);
      const ai = createAiService(loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', ANTHROPIC_API_KEY: 'sk-ant-test-not-real' }));
      const chart = calculateSaju(BIRTH);
      const out = await ai.chat({ chart, profileName: '서윤', chartSummary: '사주 요약', counselor: 'jae', history: [], message: '돈 관리 어떻게 해?' });
      expect(out).toEqual({ text: banmal, generator: 'ai' });
      const body = create.mock.calls[0]![0] as { system: { text: string; cache_control?: unknown }[] };
      expect(body.system).toHaveLength(3);
      expect(body.system[0]!.text).toBe(CHAT_COMMON);
      expect(body.system[1]!.text).toBe(chatPersonaText('jae'));
      expect(body.system[2]!.text).toContain('[상담 대상: 서윤]');
      for (const b of body.system) expect(b.cache_control).toEqual({ type: 'ephemeral' });
    });
  });
});

describe('상담 답 문체 검사 — 상담사별 허용 범위', () => {
  it('반말·감탄·말줄임표·말버릇은 통과한다', () => {
    const cases: [ChatCounselor, string][] = [
      ['jae', '자, 정리해 보자. 지금 필요한 건 새 일이 아니라 지출 정리야. 오늘은 고정 지출 목록부터 적어 봐.'],
      ['mong', '음, 요즘 마음이 조금 바빴던 것 같아요. 오늘은 결정을 미뤄도 괜찮아요… 잠을 먼저 챙기세요.'],
      ['do', '선택지는 두 가지죠. 첫째는 지금 회사에서 버티기, 둘째는 옮기기예요. 그렇다면 기준을 하나 세워 볼게요.'],
      ['jin', '결론부터 말씀드리겠습니다. 지금은 준비하는 시기입니다. 계획을 그대로 두시는 편이 낫습니다.'],
    ];
    for (const [k, text] of cases) expect(cleanAiText(text, chatAllowance(k, '')), k).toBe(text);
  });

  it("상담사별 허용 낱말 — 재의 '콕'은 재에게만 허용하고, '두근'은 어느 상담사에게도 허용하지 않는다", () => {
    const heart = '설레고 두근거리는 마음이 드는 시기예요. 상대에게 마음을 전하기 좋은 때예요. 오늘은 짧은 안부를 보내 보세요.';
    for (const k of CHAT_COUNSELORS) expect(cleanAiText(heart, chatAllowance(k, '')), k).toBe('상대에게 마음을 전하기 좋은 때예요. 오늘은 짧은 안부를 보내 보세요.');
    const jae = '콕 집어 말하면 지금은 지출 정리가 먼저야. 수입은 그다음이야. 오늘은 명세서를 봐.';
    expect(cleanAiText(jae, chatAllowance('jae', ''))).toBe(jae);
    expect(cleanAiText(jae, chatAllowance('do', ''))).toBe('수입은 그다음이야. 오늘은 명세서를 봐.');
  });

  it("한자·'당신'·'그대'·반말 호칭 '너'는 모든 상담사에게 막는다(질문에 쓴 말은 허용)", () => {
    for (const k of CHAT_COUNSELORS) {
      const allow = chatAllowance(k, '');
      expect(cleanAiText('당신은 꼼꼼해요. 일정이 순조로운 날이에요. 연락은 오후에 하세요.', allow), k).toBe('일정이 순조로운 날이에요. 연락은 오후에 하세요.');
      expect(cleanAiText('그대는 꼼꼼해요. 일정이 순조로운 날이에요. 연락은 오후에 하세요.', allow), k).toBe('일정이 순조로운 날이에요. 연락은 오후에 하세요.');
      expect(cleanAiText('너는 꼼꼼해. 일정이 순조로운 날이야. 연락은 오후에 해.', allow), k).toBe('일정이 순조로운 날이야. 연락은 오후에 해.');
      expect(cleanAiText('庚金 일간이에요. 꼼꼼한 편이에요. 결정을 미루지 않아요. 계획을 세워 두세요.', allow), k).toBe('꼼꼼한 편이에요. 결정을 미루지 않아요. 계획을 세워 두세요.');
      // 비유는 상담사와 상관없이 막는다
      expect(cleanAiText('순풍에 돛 단 듯한 날이에요. 술술 풀려요. 연락은 오후에 하세요.', allow), k).toBeNull();
    }
    // '너무'·'그대로'·'귀하게'는 호칭이 아니다
    const plain = '너무 서두르지 마. 계획은 그대로 둬. 시간을 귀하게 써.';
    expect(cleanAiText(plain, chatAllowance('jae', ''))).toBe(plain);
    // 사용자가 '너'라고 쓴 대화에서는 막지 않는다
    expect(cleanAiText('너는 꼼꼼해. 일정이 순조로운 날이야. 연락은 오후에 해.', chatAllowance('jae', '너는 누구야?'))).toBe('너는 꼼꼼해. 일정이 순조로운 날이야. 연락은 오후에 해.');
  });
});

describe('규칙 기반 답 — 첫 문장·끝 문장이 상담사 말투', () => {
  const chart = calculateSaju(BIRTH);
  const answers = Object.fromEntries(CHAT_COUNSELORS.map((k) => [k, ruleBasedAnswer(chart, '요즘 어떻게 지내면 좋을까요?', 'full', '서윤', undefined, k)])) as Record<ChatCounselor, string>;
  const first = (t: string) => t.split('\n\n')[0]!;
  const last = (t: string) => t.split('\n\n').at(-1)!;

  it('상담사를 넘기지 않으면 진의 답과 같다', () => {
    expect(ruleBasedAnswer(chart, '요즘 어떻게 지내면 좋을까요?', 'full', '서윤')).toBe(answers.jin);
  });

  it('상담사마다 첫 문장과 끝 문장이 다르고, 본문(풀이 섹션)은 같다', () => {
    expect(new Set(CHAT_COUNSELORS.map((k) => first(answers[k]))).size).toBe(CHAT_COUNSELORS.length);
    expect(new Set(CHAT_COUNSELORS.map((k) => last(answers[k]))).size).toBe(CHAT_COUNSELORS.length);
    const body = (t: string) => t.split('\n\n').slice(1, -1).join('\n\n');
    expect(new Set(CHAT_COUNSELORS.map((k) => body(answers[k]))).size).toBe(1);
  });

  it('높임 단계 — 진은 합쇼체, 재는 반말, 나머지는 해요체로 시작하고 끝난다', () => {
    expect(first(answers.jin)).toMatch(/니다\.$/);
    expect(last(answers.jin)).toMatch(/니다\.$/);
    for (const t of [first(answers.jae), last(answers.jae)]) expect(t).not.toMatch(/(요|니다)\.$/);
    for (const k of ['mong', 'do'] as const) {
      expect(first(answers[k])).toMatch(/요\.$/);
      expect(last(answers[k])).toMatch(/요\.$/);
    }
    expect(first(answers.jae)).toContain('자, 정리해 보자.');
    expect(first(answers.mong)).toMatch(/^음,/);
  });

  it('앞뒤 문장에 비유·유아적인 표현·한자·당신이 없다', () => {
    for (const k of CHAT_COUNSELORS) for (const t of [first(answers[k]), last(answers[k])]) {
      expect(toneProblems(t), t).toEqual([]);
      expect(t).not.toMatch(/[一-鿿]|당신|그대/);
    }
  });

  it('잠긴 분야를 물으면 잠금 안내도 그 상담사 말투로 쓴다', () => {
    const jae = ruleBasedAnswer(chart, '돈 관리는 어떻게 할까요?', 'none', '서윤', undefined, 'jae');
    const jin = ruleBasedAnswer(chart, '돈 관리는 어떻게 할까요?', 'none', '서윤', undefined, 'jin');
    expect(jae).toContain('전체 풀이를 열어야 볼 수 있어.');
    expect(jin).toContain('전체 풀이를 열면 볼 수 있습니다.');
  });

  it('위기 표현이 있으면 말버릇으로 시작하지 않고 반말 상담사도 해요체로 끝낸다', () => {
    const t = ruleBasedAnswer(chart, '요즘 죽고 싶어', 'full', '서윤', undefined, 'jae');
    expect(first(t)).not.toContain('자, 정리해 보자.');
    expect(last(t)).toMatch(/요\.$/);
  });
});

describe('상담사별 대화방', () => {
  let db: ReturnType<typeof createDb>['db'];
  let app: App;
  let chatReply: { text: string; generator: 'ai' } | AiFailure = { text: '답입니다.', generator: 'ai' };
  const chatInputs: Parameters<AiService['chat']>[0][] = [];

  beforeAll(async () => {
    const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: 'sk-ant-test-not-real', SIGNUP_BONUS_CREDITS: '0' });
    ({ db } = createDb(':memory:'));
    await runMigrations(db);
    await seedProducts(db);
    app = await buildApp({ config, db });
    app.ctx.services.ai.chat = async (input) => {
      chatInputs.push(input);
      return chatReply;
    };
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => {
    chatReply = { text: '답입니다.', generator: 'ai' };
    chatInputs.length = 0;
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
  async function member(credits = 10) {
    const r = await api('POST', '/auth/signup', { body: { email: `counselor-${++seq}@example.com`, password: 'password1234', nickname: '서윤' } });
    const userId = r.body.user.id as string;
    const token = r.body.accessToken as string;
    if (credits) await app.ctx.services.commerce.grantFreeCredits(userId, credits, '테스트 지급');
    const profileId = (await api('POST', '/profiles', { token, body: { name: '서윤', relation: 'self', birth: BIRTH } })).body.id as string;
    return { token, userId, profileId };
  }
  const ask = (m: { token: string; profileId: string }, message: string, counselor?: ChatCounselor, extra: Record<string, unknown> = {}) =>
    api('POST', '/chat', { token: m.token, body: { profileId: m.profileId, message, ...(counselor ? { counselor } : {}), ...extra } });
  const room = (m: { token: string; profileId: string }, counselor?: ChatCounselor) => api('GET', `/chat?profileId=${m.profileId}${counselor ? `&counselor=${counselor}` : ''}`, { token: m.token });

  it('진의 방 대화가 재의 방 조회와 AI 맥락에 섞이지 않는다', async () => {
    const m = await member();
    chatReply = { text: '진의 답입니다.', generator: 'ai' };
    expect((await ask(m, '진에게 묻는 이직 질문', 'jin')).status).toBe(200);
    chatReply = { text: '재의 답이야.', generator: 'ai' };
    const r = await ask(m, '재에게 묻는 돈 질문', 'jae');
    expect(r.status).toBe(200);
    expect(r.body.reply).toMatchObject({ role: 'assistant', counselor: 'jae', content: '재의 답이야.' });
    // AI 에는 그 방의 이전 대화만 — 재의 첫 질문이라 비어 있다
    expect(chatInputs[1]).toMatchObject({ counselor: 'jae', history: [] });
    expect(chatInputs[0]).toMatchObject({ counselor: 'jin', history: [] });

    chatReply = { text: '진의 두 번째 답입니다.', generator: 'ai' };
    await ask(m, '진에게 다시', 'jin');
    expect(chatInputs[2]!.history).toEqual([
      { role: 'user', content: '진에게 묻는 이직 질문' },
      { role: 'assistant', content: '진의 답입니다.' },
    ]);

    const jae = (await room(m, 'jae')).body as { counselor: string; content: string }[];
    expect(jae.map((x) => x.content)).toEqual(['재에게 묻는 돈 질문', '재의 답이야.']);
    expect(jae.every((x) => x.counselor === 'jae')).toBe(true);
    const jin = (await room(m, 'jin')).body as { counselor: string; content: string }[];
    expect(jin.map((x) => x.content)).toEqual(['진에게 묻는 이직 질문', '진의 답입니다.', '진에게 다시', '진의 두 번째 답입니다.']);
    expect((await room(m, 'mong')).body).toEqual([]);
  });

  it('상담사 없는 옛 요청은 진의 방으로 가고, 상담사 없는 조회는 진의 방을 돌려준다', async () => {
    const m = await member();
    const r = await ask(m, '옛 화면에서 보낸 질문');
    expect(r.status).toBe(200);
    expect(r.body.reply.counselor).toBe('jin');
    expect(chatInputs[0]!.counselor).toBe('jin');
    const rows = await db.select().from(chatMessages).where(and(eq(chatMessages.userId, m.userId), eq(chatMessages.profileId, m.profileId)));
    expect(rows.map((x) => x.counselor)).toEqual(['jin', 'jin']);
    expect((await room(m)).body).toEqual((await room(m, 'jin')).body);
    expect((await room(m)).body).toHaveLength(2);
  });

  it('상담사 열이 없던 시절의 대화(열 기본값)는 진의 방이다', async () => {
    const m = await member(0);
    // counselor 를 넣지 않고 저장 — 마이그레이션 0016 의 기본값 'jin' 이 들어간다
    await db.insert(chatMessages).values({ id: newId(), userId: m.userId, profileId: m.profileId, role: 'user', content: '옛 질문', createdAt: Date.now() });
    const jin = (await room(m, 'jin')).body;
    expect(jin).toHaveLength(1);
    expect(jin[0]).toMatchObject({ counselor: 'jin', content: '옛 질문' });
  });

  it('대화 지우기는 그 상담사의 방만 지운다(상담사가 없으면 진의 방)', async () => {
    const m = await member();
    await ask(m, '진 질문', 'jin');
    await ask(m, '재 질문', 'jae');
    await ask(m, '몽 질문', 'mong');
    expect((await api('DELETE', `/chat?profileId=${m.profileId}&counselor=jae`, { token: m.token })).status).toBe(204);
    expect((await room(m, 'jae')).body).toEqual([]);
    expect((await room(m, 'jin')).body).toHaveLength(2);
    expect((await room(m, 'mong')).body).toHaveLength(2);
    expect((await api('DELETE', `/chat?profileId=${m.profileId}`, { token: m.token })).status).toBe(204);
    expect((await room(m, 'jin')).body).toEqual([]);
    expect((await room(m, 'mong')).body).toHaveLength(2);
  });

  it('GET /chat/rooms — 네 상담사 순서대로 마지막 메시지 앞 80자와 시각, 대화가 없으면 null', async () => {
    const m = await member();
    const long = '가'.repeat(30) + ' 나'.repeat(40);
    chatReply = { text: long, generator: 'ai' };
    await ask(m, '몽에게 묻는 잠 질문', 'mong');
    chatReply = { text: '도의 답이에요.', generator: 'ai' };
    await ask(m, '도에게 묻는 진로 질문', 'do');
    const r = await api('GET', `/chat/rooms?profileId=${m.profileId}`, { token: m.token });
    expect(r.status).toBe(200);
    expect(r.body.map((x: { counselor: string }) => x.counselor)).toEqual([...CHAT_COUNSELORS]);
    const byKey = Object.fromEntries(r.body.map((x: { counselor: string }) => [x.counselor, x]));
    expect(byKey.mong.lastMessage).toBe([...long].slice(0, 80).join(''));
    expect([...byKey.mong.lastMessage].length).toBe(80);
    expect(byKey.do.lastMessage).toBe('도의 답이에요.');
    expect(Date.parse(byKey.do.lastAt)).not.toBeNaN();
    expect(byKey.yeon).toBeUndefined();
    for (const k of ['jin', 'jae']) expect(byKey[k]).toEqual({ counselor: k, lastMessage: null, lastAt: null });
  });

  it('남의 프로필 방 목록·대화는 볼 수 없고, 모르는 상담사는 400', async () => {
    const a = await member(1);
    const b = await member(0);
    expect((await api('GET', `/chat/rooms?profileId=${a.profileId}`, { token: b.token })).status).toBe(404);
    expect((await api('GET', `/chat?profileId=${a.profileId}&counselor=jae`, { token: b.token })).status).toBe(404);
    expect((await api('GET', `/chat?profileId=${a.profileId}&counselor=seo`, { token: a.token })).status).toBe(400);
    expect((await ask(a, '질문', 'seo' as ChatCounselor)).status).toBe(400);
    // 연은 2026-12-16 부터 물어보기 상담사가 아니다
    expect((await api('GET', `/chat?profileId=${a.profileId}&counselor=yeon`, { token: a.token })).status).toBe(400);
    expect((await ask(a, '질문', 'yeon' as ChatCounselor)).status).toBe(400);
    expect((await api('DELETE', `/chat?profileId=${a.profileId}&counselor=seo`, { token: a.token })).status).toBe(400);
  });

  it('같은 요청 ID 로 다시 보내면 처음 답(그 상담사 방)을 그대로 돌려주고 한 번만 차감한다', async () => {
    const m = await member(2);
    const body = { requestId: `req-counselor-${seq}-0001` };
    const r1 = await ask(m, '재에게 한 번만', 'jae', body);
    const r2 = await ask(m, '재에게 한 번만', 'jae', body);
    expect(r2.body.reply).toEqual(r1.body.reply);
    expect(r2.body.reply.counselor).toBe('jae');
    expect(r1.body.creditsLeft).toBe(1);
    expect(r2.body.creditsLeft).toBe(1);
    expect(chatInputs).toHaveLength(1);
  });

  it('AI 가 실패하면 그 상담사 말투의 규칙 기반 답을 그 방에 저장한다', async () => {
    const m = await member(1);
    chatReply = { failed: 'unavailable' };
    const r = await ask(m, '요즘 어떻게 지내면 좋을까요?', 'jae');
    expect(r.body).toMatchObject({ generator: 'rule', creditsLeft: 1 });
    expect(r.body.reply.counselor).toBe('jae');
    expect(r.body.reply.content.split('\n\n')[0]).toContain('자, 정리해 보자.');
  });
});
