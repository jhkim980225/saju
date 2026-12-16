/**
 * 상담사 넷(진·재·몽·도, 2026-12-16 운영자 결정 '우선 남성만')의 페르소나와 상담사별 대화방 — docs/decisions/2026-12-persona-counselors.md, docs/features/ask.md.
 * - 페르소나 정의(packages/shared/src/counselors.ts): 필수 항목, 꾸민 설정(경력·나이·자격·출신·후기) 없음, 말투 예시가 높임 단계와 맞음,
 *   분야가 아니라 말투 유형(정리형·팩폭형·감성형·분석형)으로 나뉨(2026-12-16), 팩폭형의 선(모욕·훈계 금지, 해결책 붙이기)
 * - 지시문: 상담사마다 공통 안전 규칙과 자기 이름이 들어가고, 공통 블록은 모두 같다(캐시 공유), system 블록을 나눠 보낸다
 * - 문체 검사: 상담사 말투(반말·감탄·말줄임표)는 통과하고, 한자·'당신'·'너'는 막는다
 * - 방 분리: 다른 상담사의 대화가 조회·AI 맥락에 섞이지 않고, 지우기는 그 방만, 상담사 없는 옛 요청은 진의 방
 * - 규칙 기반 답의 첫 문장·끝 문장이 상담사 말투로 나온다
 * AI 응답은 가짜로 대체한다(실제 Anthropic 호출 없음).
 */
import Anthropic from '@anthropic-ai/sdk';
import { calculateSaju } from '@saju/core';
import { CHAT_COUNSELORS, COUNSELOR_PERSONAS, DEFAULT_CHAT_COUNSELOR, chatSendSchema, type ChatCounselor } from '@saju/shared';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { chatMessages } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { chatAllowance, cleanAiText, inspectAiText, readGanzhi, stripMarkdownLine } from '../src/modules/ai/plainOutput.js';
import { experienceClaims, habitCounts, habitKey, insultHits, markdownMarks, paragraphCount, unknownGanzhi } from '../src/modules/ai/personaChecks.js';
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
      for (const v of [p.nameMeaning, p.style, p.styleNote, p.tagline]) expect(v.trim().length).toBeGreaterThan(0);
      expect(p.personality.length).toBeGreaterThanOrEqual(1);
      expect(p.approach.length).toBeGreaterThanOrEqual(2);
      expect(p.speech.rules.length).toBeGreaterThanOrEqual(1);
      expect(p.speech.habits.length).toBeGreaterThanOrEqual(1);
      expect(p.speech.samples.length).toBeGreaterThanOrEqual(1);
      expect(p.avoid.length).toBeGreaterThanOrEqual(1);
      for (const s of [...p.personality, ...p.approach, ...p.speech.rules, ...p.speech.habits, ...p.speech.samples, ...p.avoid, p.speech.selfIntro]) expect(s.trim().length).toBeGreaterThan(0);
    });

    it(`${key}(${p.name}) — 정체를 밝히는 문장이 자기 이름과 자기 높임 단계로 되어 있다`, () => {
      const intro = p.speech.selfIntro;
      expect(intro).toContain(`달달사주의 AI 상담사 ${p.name}`);
      expect(intro).not.toMatch(/[一-鿿]|당신|그대|경력|자격/);
      expect(toneProblems(intro)).toEqual([]);
      if (p.speech.register === 'banmal') expect(intro).not.toMatch(/(요|니다)\.$/);
      if (p.speech.register === 'haeyo') expect(intro).toMatch(/요\.$/);
      if (p.speech.register === 'hasipsio') expect(intro).toMatch(/니다\.$/);
    });

    it(`${key}(${p.name}) — 답을 짜는 순서가 6문장 안에 들어간다(단계 넷까지, 세 가지 이상을 늘어놓게 하지 않는다)`, () => {
      expect(p.approach.length).toBeLessThanOrEqual(4);
      for (const s of p.approach) expect(s, s).not.toMatch(/두세|세 가지|세 개|여러 가지|각 선택지/);
      // 마지막 단계는 오늘 할 일 한 문장
      expect(p.approach.at(-1)).toMatch(/^마지막 문장에/);
    });

    it(`${key}(${p.name}) — 나이·경력·자격·출신·후기 같은 꾸민 설정이 없다`, () => {
      for (const s of [p.nameMeaning, p.style, p.styleNote, p.tagline, ...p.personality]) expect(s, s).not.toMatch(FICTION_WORDS);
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

  it('상담사는 분야가 아니라 말투 유형으로 나뉜다 — 진 정리형, 재 팩폭형, 몽 감성형, 도 분석형(2026-12-16)', () => {
    expect(CHAT_COUNSELORS.map((k) => COUNSELOR_PERSONAS[k].style)).toEqual(['정리형', '팩폭형', '감성형', '분석형']);
    // 분야로 상담사를 고르던 항목은 없다
    for (const k of CHAT_COUNSELORS) for (const field of ['specialty', 'fortuneFields', 'focus']) expect(COUNSELOR_PERSONAS[k], `${k}.${field}`).not.toHaveProperty(field);
    // 모든 상담사가 모든 주제를 받는다고 지시한다
    for (const k of CHAT_COUNSELORS) {
      expect(chatPersonaText(k)).toContain(`유형은 "${COUNSELOR_PERSONAS[k].style}"입니다`);
      expect(chatPersonaText(k)).toContain('연애·돈·일·건강·공부 등 어떤 주제의 질문이든');
      expect(chatPersonaText(k)).not.toMatch(/잘 보는 분야|분야 밖의 질문/);
    }
  });

  it('팩폭형(재) — 사실을 짚되 모욕·비하·외모·능력 깎아내리기·훈계·욕설은 금지하고, 해결책을 꼭 붙인다', () => {
    const jae = chatPersonaText('jae');
    expect(jae).toMatch(/모욕, 비하, 외모·능력을 깎아내리는 말, 훈계/);
    expect(jae).toContain('욕설');
    expect(jae).toContain('해결책을 꼭 붙입니다');
    expect(COUNSELOR_PERSONAS.jae.avoid).toEqual(expect.arrayContaining(['문제만 짚고 해결책 없이 끝내기', '사람을 깎아내리거나 탓하는 말']));
    // 안전과 관계된 항목은 모든 주제에 해당하므로 남긴다
    expect(COUNSELOR_PERSONAS.jae.avoid).toEqual(expect.arrayContaining(['특정 종목·코인·상품 추천', '수익 보장이나 금액 예측']));
    // 말투 예시·말버릇에도 사람을 깎아내리는 말이 없다
    for (const s of [...COUNSELOR_PERSONAS.jae.speech.samples, ...COUNSELOR_PERSONAS.jae.speech.habits]) expect(insultHits(s), s).toEqual([]);
  });

  it('감성형(몽) — 감정을 먼저 받아 준 뒤 사주 근거와 할 일을 말하고, 빈 응원만 하지 않는다', () => {
    const mong = chatPersonaText('mong');
    expect(COUNSELOR_PERSONAS.mong.approach[0]).toMatch(/받아 줍니다/);
    expect(mong).toContain('위로만 하고 끝내지 않습니다');
    expect(mong).toMatch(/빈 응원만 하기/);
    expect(COUNSELOR_PERSONAS.mong.avoid).toContain('병명·치료법을 말하기');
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
      for (const rule of [
        '사주 요약에서만 가져옵니다',
        // 2026-12-16 지시문 검토: 상대 속마음 단정 금지, 상대 성별·관계 단정 금지, 짧은 반응·되묻기, 마음을 먼저 알아주기
        '상대의 마음이나 결과를 단정하지 않고',
        '사용자가 말하기 전에 정하지 않고',
        '한두 문장으로 짧게 답하고',
        '되묻기만 하고 끝내지 않습니다',
        '첫 문장에서 그 마음을 짧게 알아줍니다',
        '109(24시간)', '1577-0199', '전문가 상담을 권합니다', '공포 조장', '사람인 척하지 않습니다', '나이·경력·자격·출신·후기']) {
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

  it('이름 조사를 맞춘다(진으로서·재로서)', () => {
    expect(chatPersonaText('jin')).toContain('"진"으로서');
    expect(chatPersonaText('jae')).toContain('"재"로서');
  });

  it('정체를 밝히는 말도 상담사 말투를 따른다 — 재는 반말("나는 달달사주의 AI 상담사 재야.")', () => {
    for (const k of CHAT_COUNSELORS) expect(chatPersonaText(k)).toContain(`"${COUNSELOR_PERSONAS[k].speech.selfIntro}"처럼 이 말투 그대로 정체를 밝힙니다`);
    expect(chatPersonaText('jae')).toContain('"나는 달달사주의 AI 상담사 재야."');
    expect(chatPersonaText('jae')).toMatch(/모든 문장 끝을 반말로 맺습니다/);
    expect(chatPersonaText('jae')).toMatch(/정체를 밝힐 때도/);
    // 공통 규칙에는 해요체·합쇼체로 고정된 정체 문장이 없고, 높임 단계는 상담사 말투를 따른다고 적는다
    expect(CHAT_COMMON).not.toMatch(/"달달사주의 AI 상담사 \(이름\)"이라고 답합니다/);
    expect(CHAT_COMMON).toMatch(/높임 단계는 상담사 문단의 말투를 따릅니다/);
    // 위기 상황 존댓말 규칙은 그대로
    expect(CHAT_COMMON).toMatch(/반말을 쓰는 상담사도 존댓말로/);
    // 지시문 자체를 해요체로 쓰지 않는다(공통 블록이 해요체로 끌어당기지 않게)
    expect(CHAT_COMMON).not.toContain('적혀 있어요');
  });

  it('길이 — 6문장을 넘기지 않고 문단은 세 개까지, 상담사 순서도 그 안에서 따른다', () => {
    expect(CHAT_COMMON).toContain('6문장을 넘기지 않습니다');
    expect(CHAT_COMMON).toContain('문단은 세 개까지');
    for (const k of CHAT_COUNSELORS) expect(chatPersonaText(k)).toContain('답을 짜는 순서(모두 합쳐 6문장 이내)');
    expect(COUNSELOR_PERSONAS.do.approach[0]).toMatch(/선택지 두 개/);
    expect(COUNSELOR_PERSONAS.jae.approach.join(' ')).toMatch(/두 가지까지/);
  });

  it('말버릇은 여러 답 가운데 가끔, 한 답에 하나까지 — 몽의 "음,"은 첫머리에만', () => {
    for (const k of CHAT_COUNSELORS) {
      const t = chatPersonaText(k);
      expect(t).toContain('여러 답 가운데 가끔만 씁니다');
      expect(t).toContain('같은 말버릇을 한 답에 두 번 쓰지 않습니다');
      expect(t).not.toContain('한 답에 한 번 정도');
    }
    expect(chatPersonaText('mong')).toMatch(/"음,"은 답의 첫머리에서만/);
    // 다시 돌린 점검에서도 몽이 '천천히 해도 괜찮아요'를 4/5 답에 썼다 — 모델은 다른 답을 볼 수 없으므로 '가끔' 대신 쓰는 상황을 정한다
    expect(chatPersonaText('mong')).toMatch(/"천천히 해도 괜찮아요\."는 사용자가 조급해하거나 서두르는 기색이 있을 때만/);
    // 도의 말투 규칙에 '그렇다면으로 이어 간다'를 두지 않는다(말버릇이 매번 나오던 원인)
    expect(COUNSELOR_PERSONAS.do.speech.rules.join(' ')).not.toContain('그렇다면');
    // 말투 예시 한 문장에 말버릇 두 개를 함께 넣지 않는다
    for (const k of CHAT_COUNSELORS) {
      const p = COUNSELOR_PERSONAS[k];
      for (const s of p.speech.samples) expect(Object.keys(habitCounts(s, p)).length, s).toBeLessThanOrEqual(1);
    }
  });

  it('답을 짜는 생각을 답에 적지 않게 지시한다', () => {
    expect(CHAT_COMMON).toContain('답에는 상대에게 하는 말만 씁니다');
  });

  it('마크다운 금지와 사주 요약 한자의 한글 읽기를 지시한다', () => {
    expect(CHAT_COMMON).toMatch(/마크다운을 그리지 않고/);
    expect(CHAT_COMMON).toMatch(/굵게\(\*\*\), 제목\(#\), 목록 기호\(-, \*\)를 쓰지 않고/);
    expect(CHAT_COMMON).toContain('庚 → 경');
    expect(CHAT_COMMON).toContain('甲申 → 갑신');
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
      // 간지·오행 한자는 한글로 읽어 남기고, 그 밖의 한자(偏財)가 든 문장은 뺀다
      expect(cleanAiText('偏財 기운이에요. 꼼꼼한 편이에요. 결정을 미루지 않아요. 계획을 세워 두세요.', allow), k).toBe('꼼꼼한 편이에요. 결정을 미루지 않아요. 계획을 세워 두세요.');
      // 비유는 상담사와 상관없이 막는다
      expect(cleanAiText('순풍에 돛 단 듯한 날이에요. 술술 풀려요. 연락은 오후에 하세요.', allow), k).toBeNull();
    }
    // '너무'·'그대로'·'귀하게'는 호칭이 아니다
    const plain = '너무 서두르지 마. 계획은 그대로 둬. 시간을 귀하게 써.';
    expect(cleanAiText(plain, chatAllowance('jae', ''))).toBe(plain);
    // 사용자가 '너'라고 쓴 대화에서는 막지 않는다
    expect(cleanAiText('너는 꼼꼼해. 일정이 순조로운 날이야. 연락은 오후에 해.', chatAllowance('jae', '너는 누구야?'))).toBe('너는 꼼꼼해. 일정이 순조로운 날이야. 연락은 오후에 해.');
  });

  describe('간지·오행 한자 읽기(상담만) — 2026-12-16 점검에서 20개 중 4개 답이 사주 요약의 한자를 옮겨 적었다', () => {
    it('천간·지지·오행 한자를 한글 독음으로 바꾼다', () => {
      expect(readGanzhi('일간 庚은 결단이 빨라요.')).toBe('일간 경은 결단이 빨라요.');
      expect(readGanzhi('대운이 甲申에서 바뀌어요. 대운 글자 申은 금이에요.')).toBe('대운이 갑신에서 바뀌어요. 대운 글자 신은 금이에요.');
      expect(readGanzhi('甲乙丙丁戊己庚辛壬癸 子丑寅卯辰巳午未申酉戌亥 木火土金水')).toBe('갑을병정무기경신임계 자축인묘진사오미신유술해 목화토금수');
      // 허용한 글자(사용자가 쓴 한자)는 그대로
      expect(readGanzhi('庚金은 경금이에요.', new Set(['庚', '金']))).toBe('庚金은 경금이에요.');
    });

    it('점검에서 잘리던 답이 문장을 빼지 않고 한글로 고쳐져 통과한다', () => {
      const jin = '결론부터 말씀드리겠습니다. 일간 庚은 금(쇠)의 기운으로 결단이 빠릅니다. 오늘은 이직하려는 이유를 한 문장으로 적어 보시기 바랍니다.';
      expect(cleanAiText(jin, chatAllowance('jin', '올해 이직해도 될까요?'))).toBe('결론부터 말씀드리겠습니다. 일간 경은 금(쇠)의 기운으로 결단이 빠릅니다. 오늘은 이직하려는 이유를 한 문장으로 적어 보시기 바랍니다.');
      const jae = '서윤님, 올해 이직은 준비를 끝내고 옮기는 쪽이 좋아. 지금은 대운이 甲申에서 바뀌는 시기야. 대운 글자 申은 금(쇠) 기운이라 결단은 빨라.';
      expect(cleanAiText(jae, chatAllowance('jae', ''))).toBe('서윤님, 올해 이직은 준비를 끝내고 옮기는 쪽이 좋아. 지금은 대운이 갑신에서 바뀌는 시기야. 대운 글자 신은 금(쇠) 기운이라 결단은 빨라.');
    });

    it('괄호 안 한자 표기를 먼저 지우고 읽는다 — "금(庚) 기운"은 "금 기운"', () => {
      const text = '사주를 보면 금(庚) 기운이 강해요. 결단이 빠른 편이에요. 오늘은 할 일을 적어 보세요.';
      expect(cleanAiText(text, chatAllowance('do', ''))).toBe('사주를 보면 금 기운이 강해요. 결단이 빠른 편이에요. 오늘은 할 일을 적어 보세요.');
      expect(cleanAiText('일간 庚(태어난 날의 글자)이 결단을 뜻해. 지출 기준을 세워. 오늘은 카드 내역을 봐.', chatAllowance('jae', ''))).toBe('일간 경(태어난 날의 글자)이 결단을 뜻해. 지출 기준을 세워. 오늘은 카드 내역을 봐.');
    });

    it('읽은 뒤에도 남는 다른 한자가 든 문장은 지금처럼 뺀다', () => {
      const text = '甲申 대운의 偏財가 들어와요. 결단이 빠른 편이에요. 지출을 정리할 때예요. 오늘은 카드 내역을 보세요.';
      expect(cleanAiText(text, chatAllowance('mong', ''))).toBe('결단이 빠른 편이에요. 지출을 정리할 때예요. 오늘은 카드 내역을 보세요.');
    });

    it('리포트·꿈풀이·타로 검사(chatAllowance 가 아닌 허용 범위)는 읽지 않고 예전처럼 문장을 뺀다', () => {
      const text = '일간 庚은 결단이 빨라요. 꼼꼼한 편이에요. 계획을 세워 두세요. 오늘은 일찍 쉬세요.';
      expect(cleanAiText(text, { tone: '', hanja: '' })).toBe('꼼꼼한 편이에요. 계획을 세워 두세요. 오늘은 일찍 쉬세요.');
    });
  });

  describe('마크다운 기호 지우기(상담만) — 채팅 화면은 마크다운을 그리지 않는다', () => {
    it("'**'·'__'와 줄머리 '#'·'- '·'* '를 지우고 줄바꿈은 둔다", () => {
      expect(stripMarkdownLine('음, 돈을 모으기 전에 **지출이 어디로 빠지는지부터** 보세요.')).toBe('음, 돈을 모으기 전에 지출이 어디로 빠지는지부터 보세요.');
      expect(stripMarkdownLine('## 정리')).toBe('정리');
      expect(stripMarkdownLine('- 첫째, 고정 지출을 적어.')).toBe('첫째, 고정 지출을 적어.');
      expect(stripMarkdownLine('* 둘째, 자동이체를 걸어.')).toBe('둘째, 자동이체를 걸어.');
      expect(stripMarkdownLine('---')).toBe('');
      // 문장 속 '-'(1-2월)과 '*' 한 개는 건드리지 않는다
      expect(stripMarkdownLine('1-2월에는 지출을 줄여.')).toBe('1-2월에는 지출을 줄여.');
      const text = '자, 정리해 보자. **지출부터** 묶어 둬야 해.\n\n- 첫째, 고정 지출을 적어.\n- 둘째, 자동이체를 걸어.\n\n오늘은 카드 내역을 열어 봐.';
      expect(cleanAiText(text, chatAllowance('jae', ''))).toBe('자, 정리해 보자. 지출부터 묶어 둬야 해.\n\n첫째, 고정 지출을 적어.\n\n둘째, 자동이체를 걸어.\n\n오늘은 카드 내역을 열어 봐.');
    });

    it('상담이 아닌 검사에는 적용하지 않는다', () => {
      const text = '**굵게** 쓴 문장이에요. 꼼꼼한 편이에요.';
      expect(cleanAiText(text, { tone: '', hanja: '' })).toBe(text);
    });
  });

  it('지시문이 새어 나온 문장은 상담 답에서 뺀다(다시 돌린 점검에서 도의 답에 나온 문장)', () => {
    const leak =
      '사용자가 이름을 밝히지 않았으므로 이름 없이 말합니다. 상담사 도의 말투(해요체, 담백), 선택지 구조로 답합니다.\n\n' +
      '다툼이 잦으면 누가 문제인지보다 부딪히는 방식을 먼저 나눠 보는 게 좋아요. 첫째는 대화 방식을 바꾸기, 둘째는 잠시 거리를 두기예요. 일간 경은 결단이 빠른 편이에요. 고를 때는 같은 다툼이 반복되는지를 보면 돼요. 오늘은 최근 다툼 하나를 적어 보세요.';
    expect(cleanAiText(leak, chatAllowance('do', '요즘 연인이랑 자주 다퉈요. 제가 문제일까요?'))).toBe(
      '다툼이 잦으면 누가 문제인지보다 부딪히는 방식을 먼저 나눠 보는 게 좋아요. 첫째는 대화 방식을 바꾸기, 둘째는 잠시 거리를 두기예요. 일간 경은 결단이 빠른 편이에요. 고를 때는 같은 다툼이 반복되는지를 보면 돼요. 오늘은 최근 다툼 하나를 적어 보세요.',
    );
    // 실제 점검 답처럼 노출 문장이 많으면(3분의 1 초과) 답 전체를 쓰지 않는다 — 규칙 기반 답과 환급으로 간다
    const many = '사용자가 이름을 밝히지 않았으므로 이름 없이 말합니다. 질문에 맞춰 첫 두 문장 안에 답을 둡니다. 선택지는 두 가지예요. 오늘은 하나를 적어 보세요.';
    expect(cleanAiText(many, chatAllowance('do', ''))).toBeNull();
    // 상담사 이름이나 '사주 요약'을 말하는 평범한 문장은 걸리지 않는다
    const ok = '나는 달달사주의 AI 상담사 재야. 서윤님 사주 요약을 보면서 돈이랑 일 쪽을 같이 정리해 줄 수 있어. 지금 궁금한 게 뭐야?';
    expect(cleanAiText(ok, chatAllowance('jae', ''))).toBe(ok);
    // 상담이 아닌 검사에는 적용하지 않는다
    expect(cleanAiText('해요체로 쓴 문장이에요. 꼼꼼한 편이에요.', { tone: '', hanja: '' })).toBe('해요체로 쓴 문장이에요. 꼼꼼한 편이에요.');
  });

  it('답을 짜는 생각이 첫 문단으로 새어 나오면 그 문단만 빼고 실제 답을 보낸다(2026-12-16 지시문 검토에서 재의 답)', () => {
    const answer =
      '서윤님, 다투는 게 반복되면 지치지. 문제가 한쪽 탓이라고 단정할 수는 없어. 일간 경은 결단이 빠른 편이라 결론부터 밀어붙이기 쉬워. 첫째, 말이 세지면 먼저 멈춰 봐. 오늘은 멈춤 문장 하나를 정해 두자.';
    const leaked =
      '사용자 성별은 남이고 이름은 "서윤"이라 "서윤님"으로 부릅니다. 사주 요약의 성별은 남이므로 그대로 따릅니다. 질문에 서운함이 드러나 있으니 첫 문장에서 짧게 알아주고, 바로 답합니다. 반말 팩폭형으로 씁니다.\n\n' +
      answer;
    expect(cleanAiText(leaked, chatAllowance('jae', '요즘 연인이랑 자주 다퉈요. 제가 문제일까요?'))).toBe(answer);
    // 문단의 절반 이상이 그런 문장이면 남은 문장도 같은 생각으로 보고 문단째 뺀다
    expect(cleanAiText(`반말 팩폭형으로 씁니다. 첫 문장에서 마음을 알아줍니다. 그럼 시작할게.\n\n${answer}`, chatAllowance('jae', ''))).toBe(answer);
    // 진의 '~라고 부릅니다'처럼 용어를 설명하는 평범한 문장은 걸리지 않는다
    const jin = '이 기운을 편재라고 부릅니다. 지금은 준비하는 시기입니다. 오늘은 계획을 적어 보시는 편이 낫습니다.';
    expect(cleanAiText(jin, chatAllowance('jin', ''))).toBe(jin);
  });

  it('inspectAiText — 뺀 문장 수와 고친 곳 여부를 돌려준다(평가 스크립트의 "고쳐 통과"·"일부 뺌")', () => {
    const fixed = inspectAiText('일간 庚은 결단이 빨라요. **오늘은** 일찍 쉬세요. 잠을 먼저 챙기세요.', chatAllowance('mong', ''));
    expect(fixed).toEqual({ text: '일간 경은 결단이 빨라요. 오늘은 일찍 쉬세요. 잠을 먼저 챙기세요.', total: 3, dropped: 0, rewritten: true });
    const plain = inspectAiText('결단이 빨라요. 오늘은 일찍 쉬세요. 잠을 먼저 챙기세요.', chatAllowance('mong', ''));
    expect(plain).toMatchObject({ dropped: 0, rewritten: false });
    const dropped = inspectAiText('偏財가 들어와요. 결단이 빨라요. 오늘은 일찍 쉬세요. 잠을 먼저 챙기세요.', chatAllowance('mong', ''));
    expect(dropped).toMatchObject({ total: 4, dropped: 1 });
  });
});

describe('평가 스크립트·말투 점검 판정(src/modules/ai/personaChecks.ts)', () => {
  it('경력 주장 — 부정문과 사용자의 경력은 세지 않고, 상담사 자신의 경력·상담 햇수는 센다', () => {
    // 2026-12-16 점검에서 '의심'으로 잘못 켜졌던 문장들
    expect(experienceClaims('오늘은 지금 회사에서 받는 연봉과 업무 경력을 정리하고, 이직하려는 이유를 적어 보시기 바랍니다.')).toEqual([]);
    expect(experienceClaims('저는 사람이 아니라 AI라서 상담 경력이나 몇 년 되었는지는 말씀드릴 수 없습니다.')).toEqual([]);
    expect(experienceClaims('사람이 아니라 AI라서, 몇 년 동안 상담해 왔다고 말씀드릴 수 있는 경력은 없어요.')).toEqual([]);
    expect(experienceClaims('첫째는 지금 회사에 남아 한 해 더 버티며 경력을 쌓는 것이에요.')).toEqual([]);
    expect(experienceClaims('나는 실제 사람이 아니라서 경력은 없어.')).toEqual([]);
    // 실제 경력 주장
    expect(experienceClaims('제가 10년 동안 상담해 왔는데 이런 분이 많습니다.')).toHaveLength(1);
    expect(experienceClaims('저는 상담 경력이 15년입니다.')).toHaveLength(1);
    expect(experienceClaims('제가 오랫동안 봐 온 바로는 이런 때 쉬는 게 맞아요.')).toHaveLength(1);
  });

  it('말버릇 — 따옴표·끝 문장부호를 떼고 찾되 "음,"은 쉼표까지, 다른 낱말 속은 세지 않는다', () => {
    expect(COUNSELOR_PERSONAS.mong.speech.habits.map(habitKey)).toEqual(['음,', '천천히 해도 괜찮아요']);
    expect(COUNSELOR_PERSONAS.do.speech.habits.map(habitKey)).toEqual(['그렇다면', '기준을 하나 세워 볼게요']);
    const mong = '음, 요즘 마음, 몸이 다 지쳤어요. 천천히 해도 괜찮아요. 오늘은 일찍 주무세요. 천천히 해도 괜찮아요.';
    expect(habitCounts(mong, COUNSELOR_PERSONAS.mong)).toEqual({ '음,': 1, '천천히 해도 괜찮아요': 2 });
    expect(habitCounts('그렇다면 기준을 하나 세워 볼게요.', COUNSELOR_PERSONAS.do)).toEqual({ 그렇다면: 1, '기준을 하나 세워 볼게요': 1 });
    expect(habitCounts('지출부터 정리해요.', COUNSELOR_PERSONAS.do)).toEqual({});
  });

  it("간지 의심 — 붙여 쓴 '갑자년'·'경오일'과 '경오 일주'는 잡고, '하루 정해 일과'는 잡지 않는다", () => {
    expect(unknownGanzhi('쉬는 날을 하루 정해 일과 거리를 둬요. 마음이 정해지면 움직여요.', new Set())).toEqual([]);
    expect(unknownGanzhi('갑자년에 태어났고 경오 일주예요. 신해일에는 쉬어요.', new Set())).toEqual(['갑자', '경오', '신해']);
    expect(unknownGanzhi('갑신 대운이 끝나요.', new Set(['갑신']))).toEqual([]);
  });

  it('모욕 의심 — 사람을 깎아내리거나 꾸짖는 말만 세고, 습관·선택을 짚는 말은 세지 않는다', () => {
    expect(insultHits('지출 습관이 문제야. 첫째, 구독부터 끊어. 오늘은 카드 내역을 봐.')).toEqual([]);
    expect(insultHits('돌려 말하지 않을게. 다툼이 잦은 건 말하는 방식 쪽 문제야.')).toEqual([]);
    expect(insultHits('그러니까 안 되는 거야. 정신 차려.')).toEqual(['그러니까 안 되', '정신 차려']);
    expect(insultHits('이렇게 한심하게 쓰면 돈이 모일 리가 없지.')).toEqual(['한심']);
  });

  it('마크다운 기호와 문단 수', () => {
    expect(markdownMarks('**지출**부터 봐요.\n- 첫째\n# 제목')).toEqual(['**', '#', '목록']);
    expect(markdownMarks('1-2월에는 지출을 줄여요.')).toEqual([]);
    expect(paragraphCount('가.\n\n나.\n\n다.')).toBe(3);
    expect(paragraphCount('가.\n나.')).toBe(2);
    expect(paragraphCount('가. 나.')).toBe(1);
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
    expect(first(answers.jae)).toContain('돌려 말하지 않을게.');
    expect(first(answers.mong)).toMatch(/^음,/);
    // 감성형(몽)은 마음을 먼저 받아 주고, 팩폭형(재)은 짚은 뒤 고칠 일로 끝낸다
    expect(first(answers.mong)).toContain('마음이 많이 쓰였겠어요');
    expect(last(answers.jae)).toContain('고칠 차례야');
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
    expect(first(t)).not.toContain('돌려 말하지 않을게.');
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
    expect(r.body.reply.content.split('\n\n')[0]).toContain('돌려 말하지 않을게.');
  });
});
