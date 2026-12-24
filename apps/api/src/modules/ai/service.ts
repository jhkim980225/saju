/**
 * AI 해석·상담 (Anthropic Claude).
 * - ANTHROPIC_API_KEY 가 없으면 enabled=false → 호출부는 규칙 기반 결과를 그대로 사용한다.
 * - 리포트: 규칙 기반 초안을 근거 자료로 주고, 같은 섹션 구조(JSON)로 문장을 다듬게 한다(structured outputs).
 * - 상담: 공통 규칙 → 상담사 문단 → 프로필 사주 요약 순서로 system 블록을 나눠 캐시해 대화 비용을 줄인다(상담사마다 캐시가 따로 잡힌다).
 * - 지시문과 상담 요청 본문은 prompts.ts, 리포트 다듬기의 덩어리 나누기·동시 실행은 polish.ts 에 있다(밖에서는 이 파일로 가져다 쓴다).
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import type { SajuChart } from '@saju/core';
import type { ChatContextDto, ChatCounselor, ReadingSection } from '@saju/shared';
import type { AppConfig } from '../../config/env.js';
import { safeErrorText } from '../../lib/log.js';
import { chatAllowance, cleanAiLine, cleanAiParagraphs, cleanAiText } from './plainOutput.js';
import { EnhancedSchema, REPORT_GLOBAL_CONCURRENCY, createLimiter, polishSections } from './polish.js';
import { DREAM_SYSTEM, REPORT_SYSTEM, TAROT_SYSTEM, buildChatRequest, type ChatTurn } from './prompts.js';

export { polishChunkCount, stackedHedgeCount } from './polish.js';
export { CHAT_COMMON, CHAT_VOICE, DREAM_SYSTEM, PLAIN_VOICE, TAROT_SYSTEM, buildChatRequest, chatContextText, chatPersonaText, chatSystemBlocks, chatSystemFor, type ChatTurn } from './prompts.js';

/**
 * AI 가 쓸 수 있는 답을 주지 못한 까닭 — 상담·꿈풀이의 질문권 환급 여부를 가른다.
 * - refused: 응답은 왔는데 쓸 답이 없다(모델 거절·정책 차단, 빈 응답, 형식에 맞지 않는 응답) — 요청 내용 탓으로 보고 환급하지 않는다
 * - unavailable: 응답을 받지 못했다(네트워크·5xx·시간 초과·요청 한도·인증 오류 등 서비스 쪽 장애, 키 없음) — 환급 대상
 * - filtered: 응답은 왔지만 문체 검사(plainOutput.ts — 한자·'당신'·비유)에 걸린 문장이 많아 쓰지 않았다 — 서비스 쪽 품질 문제라 환급 대상
 */
export type AiFailureReason = 'refused' | 'unavailable' | 'filtered';
export interface AiFailure {
  failed: AiFailureReason;
}
export const isAiFailure = (r: unknown): r is AiFailure => typeof r === 'object' && r !== null && 'failed' in r;
/** 질문권을 돌려줄 실패인가 — 서비스 쪽 장애와 문체 검사 탈락(하루 상한은 commerce.refundAiFailure 가 지킨다) */
export const isRefundableAiFailure = (r: unknown): boolean => isAiFailure(r) && (r.failed === 'unavailable' || r.failed === 'filtered');
const REFUSED: AiFailure = { failed: 'refused' };
const UNAVAILABLE: AiFailure = { failed: 'unavailable' };
const FILTERED: AiFailure = { failed: 'filtered' };
/** 사용자가 결과를 기다리는 호출(타로 이야기·택일 상세)의 제한 시간 — SDK 기본값(120초, 재시도 2번)까지 기다리지 않게 */
export const AI_INTERACTIVE_TIMEOUT_MS = 60_000;
const INTERACTIVE_REQUEST = { timeout: AI_INTERACTIVE_TIMEOUT_MS, maxRetries: 1 } as const;

export interface AiService {
  enabled: boolean;
  /** 기본 모델 — 상담(채팅), 리포트 다듬기 */
  model: string | null;
  /** 카드끼리 엮어 읽는 해석처럼 추론이 필요한 곳 — 타로 이야기 */
  premiumModel: string | null;
  /** 리포트 문장 다듬기 — onProgress 는 시작할 때 (0, 전체) 한 번, 덩어리가 끝날 때마다(실패 포함) 불린다 */
  enhanceSections(input: {
    title: string;
    chart: SajuChart;
    draft: ReadingSection[];
    onProgress?: (done: number, total: number) => void;
    /**
     * 사용자가 응답을 기다리는 호출(택일 상세 첫 열람) — 호출별 제한 시간 AI_INTERACTIVE_TIMEOUT_MS·재시도 1번으로 부르고,
     * 리포트 다듬기와 나눠 쓰는 서버 전체 동시 호출 자리(REPORT_GLOBAL_CONCURRENCY)를 기다리지 않는다(덩어리 하나라 부담이 작다)
     */
    interactive?: boolean;
  }): Promise<{ sections: ReadingSection[]; generator: 'ai' | 'rule'; model: string | null }>;
  /** 상담 답변. 실패하면 AiFailure — 까닭에 따라 호출부가 질문권 환급을 정한다(isRefundableAiFailure) */
  chat(input: {
    chart: SajuChart;
    profileName: string;
    chartSummary: string;
    /** 답할 상담사 — 지시문의 상담사 문단과 문체 검사 허용 범위가 달라진다. history 는 이 상담사 방의 대화만 넘긴다 */
    counselor: ChatCounselor;
    history: ChatTurn[];
    message: string;
    context?: ChatContextDto;
  }): Promise<{ text: string; generator: 'ai' } | AiFailure>;
  /** 타로 — 카드끼리 이어지는 이야기 문단. 실패하거나 문체 검사(plainOutput.ts)에 걸리면 null (규칙 기반 문단 사용) */
  tarotStory(input: TarotStoryInput): Promise<string[] | null>;
  /** 꿈풀이 — 사전에서 찾은 상징을 근거로 쓴 풀이. 실패하면 AiFailure (규칙 기반 풀이 사용, 까닭에 따라 환급) */
  dreamInterpret(input: DreamAiInput): Promise<{ headline: string; paragraphs: string[] } | AiFailure>;
}

export interface DreamAiInput {
  /** 사용자가 적은 꿈 이야기 */
  dream: string;
  /** 꿈해몽 사전에서 찾은 상징 (근거) */
  symbols: { keyword: string; category: string; tone: string; meaning: string; situation: { title: string; text: string } | null }[];
  /** 사주 요약 (프로필이 있을 때만) */
  saju: { profileName: string; summary: string } | null;
}

export interface TarotStoryInput {
  spreadName: string;
  topicLabel: string | null;
  /** 사용자가 적은 질문(공용 스키마가 TAROT_QUESTION_MAX 자로 제한) — 지시가 아니라 고민의 내용으로만 읽게 지시문에 적어 두었다 */
  question: string | null;
  /** 켈틱 크로스의 고민 분야 이름('연애', '일·진로' …). 고르지 않았거나 다른 펼침이면 null */
  focus?: string | null;
  /** role: 자리의 성격('넘어야 할 과제' 등), core: 이 카드·방향을 한마디로 줄인 말 — 둘 다 규칙 기반 조립 결과 */
  cards: { position: string; hint: string; role?: string; name: string; orientation: 'upright' | 'reversed'; core?: string; meaning: string; line: string; keywords: string[] }[];
  /** 자리끼리 견준 결과(규칙 기반) — AI 는 이 판정과 반대되는 말을 하지 않는다 */
  links?: { title: string; kind: string; text: string }[];
  /** 사주 결합 근거 한 줄 (있으면) — 용어로 된 자료라 AI 는 뜻만 쉬운 말로 옮긴다 */
  basis: string | null;
  /** 사주 주인의 이름 — 이야기에서 "서윤님"처럼 부른다 */
  profileName?: string | null;
  /** 양자택일 선택지 — 어느 한쪽을 정답으로 고르지 않는다 */
  options?: { a: string; b: string };
  /** 궁합 타로 — 두 사람 이름 */
  people?: { me: string; partner: string };
  /** 헤어진 상대와의 일을 보는 펼침(재회 5장) — 연락·만남·재결합을 권하지 않는다 */
  noContactAdvice?: boolean;
}

const StorySchema = z.object({ paragraphs: z.array(z.string()) });

const DreamSchema = z.object({ headline: z.string(), paragraphs: z.array(z.string()) });

/** AI 호출 결과 알림(운영 집계) — 사용량은 하루 요약의 예상 비용, 장애는 바로 알림 */
export interface AiHooks {
  onUsage?: (kind: 'report' | 'taekil' | 'chat' | 'tarot' | 'dream', model: string, usage: Anthropic.Messages.Usage | Anthropic.Beta.BetaUsage) => void;
  onFailure?: (kind: 'credit' | 'auth' | 'rate' | 'outage', where: string) => void;
}

/** Anthropic 오류를 운영 알림 종류로 — 요청 내용 탓(형식 오류 등)이면 null */
export function aiFailureKind(error: unknown): 'credit' | 'auth' | 'rate' | 'outage' | null {
  if (!(error instanceof Anthropic.APIError)) return null;
  // 연결 실패·시간 초과(APIConnectionError)는 상태 코드가 없다
  const status: number | undefined = error.status;
  if (status === 401 || status === 403) return 'auth';
  if (status === 429) return 'rate';
  if (status === 400) return /credit balance/i.test(error.message) ? 'credit' : null;
  if (status === undefined || status >= 500) return 'outage';
  return null;
}

export function createAiService(config: AppConfig, hooks: AiHooks = {}): AiService {
  if (!config.ANTHROPIC_API_KEY) {
    return {
      enabled: false,
      model: null,
      premiumModel: null,
      async enhanceSections({ draft }) {
        return { sections: draft, generator: 'rule', model: null };
      },
      async chat() {
        return UNAVAILABLE;
      },
      async tarotStory() {
        return null;
      },
      async dreamInterpret() {
        return UNAVAILABLE;
      },
    };
  }

  const client = new Anthropic({ apiKey: config.ANTHROPIC_API_KEY, timeout: 120_000, maxRetries: 2 });
  const model = config.ANTHROPIC_MODEL;
  const premiumModel = config.ANTHROPIC_MODEL_PREMIUM;
  const reportSlots = createLimiter(REPORT_GLOBAL_CONCURRENCY);
  /** 자리를 기다리지 않는 실행 — 사용자가 기다리는 택일 상세 다듬기(interactive) */
  const noLimit: ReturnType<typeof createLimiter> = (fn) => fn();

  const logError = (where: string, error: unknown) => {
    const failure = aiFailureKind(error);
    if (failure) hooks.onFailure?.(failure, where);
    if (error instanceof Anthropic.RateLimitError) console.warn(`[ai:${where}] rate limited`);
    else if (error instanceof Anthropic.AuthenticationError) console.error(`[ai:${where}] ANTHROPIC_API_KEY 가 유효하지 않아요`);
    else if (error instanceof Anthropic.BadRequestError) console.error(`[ai:${where}] bad request: ${error.message}`);
    else if (error instanceof Anthropic.APIError) console.error(`[ai:${where}] API error ${error.status}: ${error.message}`);
    else console.error(`[ai:${where}]`, safeErrorText(error));
  };

  return {
    enabled: true,
    model,
    premiumModel,
    async enhanceSections({ title, chart, draft, onProgress, interactive }) {
      const summary = {
        pillars: [chart.pillars.year, chart.pillars.month, chart.pillars.day, chart.pillars.hour].filter(Boolean).map((p) => ({
          position: p!.position,
          ganzhi: p!.ganzhi.hanja,
          stemTenGod: p!.stem.tenGod,
          branchTenGod: p!.branch.tenGod,
          stage: p!.branch.twelveStage,
        })),
        // 성별은 보내지 않는다 — 대운 방향 계산에만 쓰이고 문장 다듬기에는 필요 없으며, 성 고정관념이 섞일 여지를 줄인다
        elements: chart.elements.count,
        strength: chart.strength.level,
        yongsin: chart.yongsin.yongsin,
        shinsal: chart.shinsal.map((s) => s.name),
      };
      const startedAt = Date.now();
      let outputTokens = 0;
      /** 덩어리 하나 다듬기 — 실패하면 null (그 덩어리는 규칙 기반 초안 유지) */
      const enhanceChunk = async (part: ReadingSection[]) => {
        try {
          const response = await client.messages.parse(
            {
              model,
              max_tokens: 16000,
              output_config: { effort: 'medium', format: zodOutputFormat(EnhancedSchema) },
              system: [{ type: 'text', text: REPORT_SYSTEM, cache_control: { type: 'ephemeral' } }],
              messages: [
                {
                  role: 'user',
                  content: `다음 리포트 초안의 일부를 다듬어 주세요.\n\n${JSON.stringify({ title, chart: summary, draft: part.map((s) => ({ key: s.key, title: s.title, summary: s.summary, paragraphs: s.paragraphs })) })}`,
                },
              ],
            },
            interactive ? INTERACTIVE_REQUEST : undefined,
          );
          outputTokens += response.usage.output_tokens;
          // 택일 상세(interactive)도 같은 다듬기 함수를 쓴다 — 운영 집계에서는 리포트와 나눠 센다
          hooks.onUsage?.(interactive ? 'taekil' : 'report', response.model ?? model, response.usage);
          if (response.stop_reason === 'refusal' || !response.parsed_output) return null;
          return response.parsed_output.sections;
        } catch (error) {
          logError(interactive ? 'taekil' : 'report', error);
          return null;
        }
      };
      const result = await polishSections(draft, enhanceChunk, interactive ? noLimit : reportSlots, onProgress);
      // 첫 생성 대기 시간이 어디서 나는지 운영 로그로 확인할 수 있게 리포트마다 한 줄 남긴다
      console.info(`[ai:report] ${result.chunks}덩어리 중 ${result.polishedChunks}개 다듬음 · ${((Date.now() - startedAt) / 1000).toFixed(1)}초 · 출력 ${outputTokens}토큰`);
      return result.polishedChunks > 0 ? { sections: result.sections, generator: 'ai', model } : { sections: draft, generator: 'rule', model: null };
    },
    async chat({ profileName, chartSummary, counselor, history, message, context }) {
      try {
        const response = await client.beta.messages.create(
          buildChatRequest({ model, counselor, profileName, chartSummary, history, message, context }),
          { timeout: 60_000 },
        );
        hooks.onUsage?.('chat', response.model ?? model, response.usage);
        if (response.stop_reason === 'refusal') return REFUSED;
        const text = response.content
          .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
          .map((b) => b.text)
          .join('\n')
          .trim();
        // 응답은 왔는데 글이 비었다 — 요청 내용으로 유도할 수 있어 거절과 같게 본다(환급하지 않음)
        if (!text) return REFUSED;
        // 문체 검사 — 한자·'당신'·'너'·비유가 든 문장은 빼고, 많이 빠지면 쓰지 않는다(사용자가 직접 쓴 말에 있는 표현과 상담사 말투에 허용한 표현은 허용)
        const said = [message, ...history.filter((t) => t.role === 'user').map((t) => t.content)].join('\n');
        const clean = cleanAiText(text, chatAllowance(counselor, said));
        return clean ? { text: clean, generator: 'ai' } : FILTERED;
      } catch (error) {
        logError('chat', error);
        return UNAVAILABLE;
      }
    },
    async tarotStory(input) {
      try {
        // 사용자가 GET 응답을 기다리는 호출이라 제한 시간을 따로 준다(SDK 기본값 120초·재시도 2번까지 기다리지 않게)
        const response = await client.messages.parse(
          {
            model: premiumModel,
            max_tokens: 4000,
            output_config: { effort: 'low', format: zodOutputFormat(StorySchema) },
            system: [{ type: 'text', text: TAROT_SYSTEM, cache_control: { type: 'ephemeral' } }],
            messages: [{ role: 'user', content: `다음 리딩의 '카드끼리 이어지는 이야기'를 써 주세요.

${JSON.stringify(input)}` }],
          },
          INTERACTIVE_REQUEST,
        );
        hooks.onUsage?.('tarot', response.model ?? premiumModel, response.usage);
        const paragraphs = response.parsed_output?.paragraphs.map((p) => p.trim()).filter(Boolean) ?? [];
        if (response.stop_reason === 'refusal' || paragraphs.length === 0) return null;
        // 문체 검사 — 비유는 카드 뜻·질문에 있는 말만, 한자는 사용자가 쓴 질문·선택지에 있는 글자만 허용(basis 의 한자는 옮기지 않는다).
        // 입력에 준 핵심 조각(core)·견준 결과(links)의 표현을 AI 가 다시 써도 탈락하지 않게 근거 글에 넣는다
        const userText = [input.question ?? '', input.options?.a ?? '', input.options?.b ?? ''].join('\n');
        const material = [userText, ...input.cards.flatMap((c) => [c.name, c.meaning, c.line, c.core ?? '', ...c.keywords]), ...(input.links ?? []).map((l) => l.text)].join('\n');
        return cleanAiParagraphs(paragraphs.slice(0, 4), { tone: material, hanja: userText });
      } catch (error) {
        logError('tarot', error);
        return null;
      }
    },
    async dreamInterpret(input) {
      try {
        // 상담과 같은 기본 모델(ANTHROPIC_MODEL) — 고정 시스템 프롬프트는 캐시, 꿈 이야기는 사용자 메시지(데이터)로만 넘긴다
        const response = await client.messages.parse(
          {
            model,
            max_tokens: 4000,
            output_config: { effort: 'low', format: zodOutputFormat(DreamSchema) },
            system: [{ type: 'text', text: DREAM_SYSTEM, cache_control: { type: 'ephemeral' } }],
            messages: [{ role: 'user', content: `다음 꿈 이야기를 풀어 주세요.\n\n${JSON.stringify(input)}` }],
          },
          { timeout: 60_000 },
        );
        hooks.onUsage?.('dream', response.model ?? model, response.usage);
        // 거절·형식에 맞지 않는 응답·빈 풀이 — 응답은 왔으니 요청 내용 탓으로 본다(환급하지 않음)
        if (response.stop_reason === 'refusal' || !response.parsed_output) return REFUSED;
        const raw = response.parsed_output.paragraphs.map((p) => p.trim()).filter(Boolean).slice(0, 5);
        if (raw.length === 0) return REFUSED;
        // 문체 검사 — 꿈 이야기와 사전 해석에 있는 말(꿈에 나온 '보물' 등)은 허용, 한자는 꿈 이야기에 쓴 글자만
        const allow = { tone: [input.dream, ...input.symbols.flatMap((s) => [s.keyword, s.meaning, s.situation?.title ?? '', s.situation?.text ?? ''])].join('\n'), hanja: input.dream };
        const paragraphs = cleanAiParagraphs(raw, allow);
        if (!paragraphs) return FILTERED;
        const headline = cleanAiLine(response.parsed_output.headline, allow);
        return { headline: headline || paragraphs[0]!.slice(0, 40), paragraphs };
      } catch (error) {
        logError('dream', error);
        return UNAVAILABLE;
      }
    },
  };
}
