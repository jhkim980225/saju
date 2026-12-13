/**
 * AI 꿈풀이 — 꿈 이야기에서 사전 상징을 찾아(규칙 기반 근거) AI 가 맞춤 풀이를 쓴다.
 *
 * - 질문권: AI 상담과 같은 장치·같은 단가(AI_CHAT_CREDIT_COST). AI 호출 전에 먼저 차감하고, 서비스 쪽 장애(unavailable)나
 *   문체 검사 탈락(filtered)으로 쓰지 못하면 차감한 몫 그대로 돌려준다(하루 상한 안에서). 거절(refused)은 차감한 채 규칙 기반 풀이를 준다.
 * - AI 미설정(ANTHROPIC_API_KEY 없음): 사전 해석을 규칙으로 엮은 기본 풀이를 주고, 질문권은 차감하지 않는다.
 * - 사주: 프로필이 있으면(또는 지정하면) 사주 요약을 AI 에 함께 준다. 규칙 기반 풀이에는 쓰지 않는다.
 * - 꿈 이야기는 저장하지 않는다(민감할 수 있는 내용 — 응답으로만 돌려준다). requestId 선점 기록(webhook_events)에도
 *   풀이 문단·상징·프로필 이름을 남기지 않고 생성 방식과 차감 수만 적는다. 그래서 응답을 잃고 같은 요청 ID 로 다시 보내면
 *   다시 차감하지 않고, 사전 해석으로 엮은 기본 풀이를 돌려준다(AI 를 다시 부르지 않는다).
 * - 질문권 원장에는 ref_type='dream' 으로 남겨 상담(chat)과 구분한다.
 */
import type { SajuChart } from '@saju/core';
import { CRISIS_LINE } from '@saju/shared';
import {
  DREAM_CRISIS_PATTERN,
  DREAM_DISCLAIMER,
  extractDreamSymbols,
  toDreamSymbolDto,
  type DreamInterpretDto,
  type DreamInterpretationDto,
  type DreamMatch,
  type DreamTone,
} from '@saju/shared/dream';
import type { AppConfig } from '../../config/env.js';
import { badRequest, conflict } from '../../lib/errors.js';
import type { RequestClaims } from '../../lib/requestClaim.js';
import { newId } from '../../lib/ids.js';
import { isAiFailure, isRefundableAiFailure, type AiService } from '../ai/service.js';
import { chartSummary } from '../chat/service.js';
import type { CommerceService } from '../commerce/service.js';
import type { ProfileService } from '../profiles/service.js';

export const DREAM_NOTICE = {
  ai: 'AI가 꿈 이야기와 사전의 전통 해석을 바탕으로 쓴 풀이예요. 같은 꿈이라도 표현은 조금씩 달라질 수 있어요.',
  rule: '사전에 정리한 전통 해석을 정해진 규칙으로 엮은 기본 풀이예요.',
} as const;

/** 상징들의 결 — 길몽이 많으면 good, 흉몽이 많으면 bad, 아니면 neutral */
function overallTone(matches: DreamMatch[]): DreamTone {
  const tones = matches.map((m) => m.variation?.tone ?? m.entry.tone);
  const good = tones.filter((t) => t === 'good').length;
  const bad = tones.filter((t) => t === 'bad').length;
  if (good > bad) return 'good';
  if (bad > good) return 'bad';
  return 'neutral';
}

/** 머리말 — 상징이 하나뿐이면 '많은·여러' 같은 말을 쓰지 않는다 */
const HEADLINE: Record<DreamTone, [one: string, many: string]> = {
  good: ['예부터 길몽으로 풀이해 온 꿈이에요', '예부터 길몽으로 풀이해 온 상징이 많은 꿈이에요'],
  bad: ['주의를 당부하는 뜻으로 풀이해 온 꿈이에요', '주의를 당부하는 뜻으로 풀이해 온 상징이 있는 꿈이에요'],
  neutral: ['지금의 마음 상태를 보여 주는 꿈이에요', '여러 상징이 섞여 지금의 마음 상태를 보여 주는 꿈이에요'],
};

const CLOSING: Record<DreamTone, string> = {
  good: '길몽이라도 결과를 정해 주지는 않아요. 기분 좋은 꿈을 꾼 오늘, 미뤄 둔 일 하나를 시작하는 계기로 삼아 보세요.',
  bad: '흉몽으로 풀이하는 꿈도 실제로 나쁜 일이 생긴다는 뜻은 아니에요. 피로나 걱정이 쌓였다는 신호로 읽는 경우가 많으니, 오늘은 일정을 하나 줄이고 충분히 쉬어 보세요.',
  neutral: '꿈에서 깨어났을 때 가장 크게 남은 느낌을 한 줄로 적어 보세요. 지금 마음이 어디에 쏠려 있는지 파악하는 데 도움이 돼요.',
};

/** 0~9 를 읽을 때 받침이 있는가 — 영·일·이·삼·사·오·육·칠·팔·구 */
const DIGIT_BATCHIM = [true, true, false, true, false, false, true, true, true, false];
/** 이/가 — 마지막 글자가 숫자여도 읽는 소리로 고른다 */
function subjectJosa(word: string): string {
  const last = word.at(-1) ?? '';
  const batchim = /\d/.test(last) ? DIGIT_BATCHIM[Number(last)]! : /[가-힣]/.test(last) && (last.charCodeAt(0) - 0xac00) % 28 !== 0;
  return word + (batchim ? '이' : '가');
}

/** 규칙 기반 풀이 — 사전 문장만 엮는다(새 해석을 만들지 않음). 사전 항목처럼 'A — B'로 붙이지 않고 말하듯 잇는다 */
export function composeRuleBased(matches: DreamMatch[], crisis: boolean): { headline: string; paragraphs: string[] } {
  const lead = crisis ? [CRISIS_LINE] : [];
  if (matches.length === 0) {
    return {
      headline: '꿈해몽 사전에서 일치하는 상징을 찾지 못했어요',
      paragraphs: [
        ...lead,
        '꿈에 나온 사람·동물·물건·장소를 한두 낱말로 더 적어 주시면, 사전에 정리한 풀이를 이어서 보여 드릴게요.',
        '꿈에는 하루 동안 쌓인 생각과 감정이 뒤섞여 나타나기도 해요. 깨어났을 때 남은 느낌이 편안했는지, 불안했는지 떠올려 보면 지금의 마음을 살피는 데 도움이 돼요.',
      ],
    };
  }
  const tone = overallTone(matches);
  const top = matches.slice(0, 3);
  return {
    headline: HEADLINE[tone][matches.length > 1 ? 1 : 0],
    paragraphs: [
      ...lead,
      `꿈 내용에서 ${subjectJosa(matches.map((m) => m.entry.keyword).join(', '))} 주요 상징으로 보여요. 예부터 전해 오는 해몽을 바탕으로 하나씩 풀이할게요.`,
      // 상황이 맞는 항목은 '…꿈이라면, …', 아니면 사전 본문(주어가 이미 상징 이름으로 시작한다)
      ...top.map((m) => (m.variation ? `${m.variation.title}이라면, ${m.variation.text}` : m.entry.meaning)),
      CLOSING[tone],
    ],
  };
}

/** requestId 선점 기록에 남기는 값 — 꿈 내용·풀이·이름은 넣지 않는다 */
type DreamClaim = { generator: DreamInterpretationDto['generator']; creditsCharged: number };

/** 사전 해석만으로 엮은 풀이(차감 정보 제외) — AI 미설정·실패, 같은 요청 ID 재전송 때 */
function ruleBasedResult(text: string): Omit<DreamInterpretationDto, 'creditsCharged' | 'creditsLeft'> {
  const matches = extractDreamSymbols(text, 6);
  const out = composeRuleBased(matches, DREAM_CRISIS_PATTERN.test(text));
  return {
    symbols: matches.map(toDreamSymbolDto),
    headline: out.headline,
    paragraphs: out.paragraphs,
    generator: 'rule',
    profileName: null,
    crisis: DREAM_CRISIS_PATTERN.test(text),
    notice: DREAM_NOTICE.rule,
    disclaimer: DREAM_DISCLAIMER,
  };
}

export function createDreamService(config: AppConfig, profiles: ProfileService, commerce: CommerceService, ai: AiService, claims?: RequestClaims) {
  /** 사주를 함께 볼 원국 — 지정 프로필(없으면 대표 프로필). 사주 없이 보기를 고르면 null */
  const chartFor = async (userId: string, dto: DreamInterpretDto): Promise<{ chart: SajuChart; name: string } | null> => {
    if (dto.withoutSaju) return null;
    if (dto.profileId) {
      try {
        const p = await profiles.getOwned(userId, dto.profileId);
        return { chart: profiles.chartOf(p), name: p.name };
      } catch {
        throw badRequest('사주를 함께 볼 프로필을 다시 선택해 주세요.');
      }
    }
    const p = await profiles.primary(userId);
    return p ? { chart: profiles.chartOf(p), name: p.name } : null;
  };

  return {
    /**
     * 꿈풀이. requestId 가 있으면 같은 요청이 두 번 와도(응답 유실 뒤 재시도·두 번 누름) 한 번만 차감하고,
     * 두 번째 요청에는 같은 꿈 이야기로 엮은 기본 풀이를 돌려준다(처음 풀이는 저장하지 않는다, 처리 중이면 409)
     */
    async interpret(userId: string, dto: DreamInterpretDto): Promise<DreamInterpretationDto> {
      if (!dto.requestId || !claims) return this.compose(userId, dto);
      const claim = await claims.claim<DreamClaim>('dream', userId, dto.requestId);
      if (!claim.claimed) {
        if (!claim.result) throw conflict('같은 꿈풀이를 처리하고 있어요. 잠시 후 다시 확인해 주세요.', { reason: 'REQUEST_IN_PROGRESS' });
        // 처음 풀이는 저장하지 않았다 — 같은 꿈 이야기로 기본 풀이를 다시 엮고, 차감 수는 처음 요청 것을 알린다
        return { ...ruleBasedResult(dto.text.trim()), creditsCharged: claim.result.creditsCharged ?? 0, creditsLeft: (await commerce.wallet(userId)).credits };
      }
      try {
        const out = await this.compose(userId, dto);
        await claims.complete(claim.key, { generator: out.generator, creditsCharged: out.creditsCharged } satisfies DreamClaim);
        return out;
      } catch (e) {
        await claims.release(claim.key).catch(() => undefined);
        throw e;
      }
    },

    /** 차감 → 풀이 생성 (interpret 의 본체) */
    async compose(userId: string, dto: DreamInterpretDto): Promise<DreamInterpretationDto> {
      const text = dto.text.trim();
      const matches = extractDreamSymbols(text, 6);
      const crisis = DREAM_CRISIS_PATTERN.test(text);
      const owner = await chartFor(userId, dto);
      const cost = config.AI_CHAT_CREDIT_COST;
      // AI 호출 전에 질문권을 먼저 차감(동시 요청으로 AI 비용을 부풀리는 것 방지) — 서비스 쪽 장애로 실패하면 무상으로 돌려준다
      const charged = ai.enabled && cost > 0 && !(await commerce.isAdmin(userId)); // 관리자는 차감하지 않는다
      const refId = newId();
      if (charged) await commerce.consumeCredits(userId, cost, 'AI 꿈풀이', refId, 'dream');
      const result = ai.enabled
        ? await ai.dreamInterpret({
            dream: text,
            symbols: matches.map((m) => ({
              keyword: m.entry.keyword,
              category: m.entry.category,
              tone: m.variation?.tone ?? m.entry.tone,
              meaning: m.entry.meaning,
              situation: m.variation ? { title: m.variation.title, text: m.variation.text } : null,
            })),
            saju: owner ? { profileName: owner.name, summary: chartSummary(owner.chart) } : null,
          })
        : null;
      const aiOut = result && !isAiFailure(result) ? result : null;
      const refunded = charged && isRefundableAiFailure(result) && (await commerce.refundAiFailure(userId, cost, 'AI 꿈풀이 실패 환급', refId));
      const out = aiOut ?? composeRuleBased(matches, crisis);
      return {
        symbols: matches.map(toDreamSymbolDto),
        headline: out.headline,
        paragraphs: out.paragraphs,
        generator: aiOut ? 'ai' : 'rule',
        creditsCharged: charged && !refunded ? cost : 0,
        creditsLeft: (await commerce.wallet(userId)).credits,
        profileName: aiOut && owner ? owner.name : null,
        crisis,
        notice: aiOut ? DREAM_NOTICE.ai : DREAM_NOTICE.rule,
        disclaimer: DREAM_DISCLAIMER,
      };
    },
  };
}

export type DreamService = ReturnType<typeof createDreamService>;
