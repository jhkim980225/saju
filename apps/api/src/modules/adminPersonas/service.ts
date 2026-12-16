/**
 * 상담사 설정과 관리자 페르소나 화면(/admin/personas) — docs/features/ask.md 「관리자 상담·페르소나 화면」.
 *
 * - 상담사 설정(createCounselorSettingsService): 목록에 보이기 켜고 끄기. 행이 없는 상담사는 보인다.
 *   진(기본 상담사, DEFAULT_CHAT_COUNSELOR)은 끌 수 없다 — 상담사를 고르지 않은 옛 요청이 진에게 가고, 그래서 넷 모두 꺼지는 일도 없다.
 *   숨긴 상담사는 공개 목록(GET /chat/counselors)에서 빠지고 새 질문을 받지 않는다(chat/service.ts). 지난 대화는 그대로 볼 수 있다.
 * - 페르소나(createAdminPersonasService): 정의(packages/shared/src/counselors.ts)와 조립된 지시문을 보여 준다(보기 전용 —
 *   정의를 고치는 길은 이번에 만들지 않았다, 운영자 결정 2026-12-16).
 * - 말투 점검: 상담사 한 명에게 예시 질문(personaChecks.ts 의 PERSONA_EVAL_QUESTIONS, 질문 수만큼 호출)를 실제 모델(ANTHROPIC_MODEL)로 묻고,
 *   평가 스크립트와 같은 판정(judgeAnswer)으로 기록한다. 예시 사주·예시 이름만 쓰므로 개인정보가 없다.
 *   같은 상담사의 점검이 실행 중이면(status='running' 행, PERSONA_EVAL_LOCK_MS 안) 새 실행을 409 로 막는다 — 행 넣기를 atomic guard 로 지킨다.
 */
import Anthropic from '@anthropic-ai/sdk';
import { calculateSaju } from '@saju/core';
import {
  CHAT_COUNSELORS,
  COUNSELOR_ORDER,
  COUNSELOR_PERSONAS,
  DEFAULT_CHAT_COUNSELOR,
  PERSONA_SUMMARY_PLACEHOLDER,
  type AdminPersonaDto,
  type AdminPersonaEvalAnswerDto,
  type AdminPersonaEvalDetailDto,
  type AdminPersonaEvalRowDto,
  type AdminPersonasDto,
  type ChatCounselor,
  type PersonaEvalStatus,
  type PersonaEvalSummary,
} from '@saju/shared';
import { and, desc, eq, gt, sql } from 'drizzle-orm';
import type { AppConfig } from '../../config/env.js';
import { atomic } from '../../db/atomic.js';
import type { Db } from '../../db/client.js';
import { counselorSettings, personaEvals } from '../../db/schema.js';
import { badRequest, conflict, notConfigured, notFound } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { PERSONA_EVAL_BIRTH, PERSONA_EVAL_NAME, PERSONA_EVAL_QUESTIONS, PERSONA_EVAL_TODAY, ganzhiInSummary, judgeAnswer, summarizeEval } from '../ai/personaChecks.js';
import { CHAT_COMMON, buildChatRequest } from '../ai/service.js';
import { chartSummary } from '../chat/service.js';

/** 끌 수 없는 상담사 — 상담사를 고르지 않은 옛 요청이 가는 기본 상담사 */
export const ALWAYS_VISIBLE_COUNSELOR: ChatCounselor = DEFAULT_CHAT_COUNSELOR;
/**
 * 말투 점검 잠금 시간 — running 행이 이보다 오래되면 끝난 것(실패)으로 본다(Worker 가 중간에 끊긴 경우).
 * 호출 하나가 60초·재시도 1번이고, 첫 호출 뒤 나머지 넷을 함께 부르므로 넉넉히 5분
 */
export const PERSONA_EVAL_LOCK_MS = 5 * 60_000;
/** 화면에 보이는 최근 점검 기록 수 */
const EVAL_LIST_LIMIT = 30;
/** 운영 집계(ops.aiUsage)의 종류 이름 — 하루 요약의 AI 비용에 들어가고, 상담(chat) 호출 수와는 따로 센다 */
export const PERSONA_EVAL_USAGE_KIND = 'persona_eval';

/** 모델 한 번 부르기 — 테스트는 adminPersonas.callModel 을 가짜로 바꾼다 */
export type PersonaEvalCall = (request: Anthropic.Beta.MessageCreateParamsNonStreaming) => Promise<{
  text: string;
  /** 모델이 답을 거절했는지(stop_reason refusal) */
  refused: boolean;
  model: string;
  usage: Anthropic.Beta.BetaUsage | Anthropic.Messages.Usage;
}>;

export function createCounselorSettingsService(db: Db, deps: { now?: () => number } = {}) {
  const now = deps.now ?? Date.now;
  const read = async () => new Map((await db.select().from(counselorSettings)).map((r) => [r.counselor, r]));

  return {
    /** 상담사별 설정(행이 없는 상담사는 빠진다) */
    read,
    /** 목록에 보이는 상담사(목록 순서) */
    async visibleList(): Promise<ChatCounselor[]> {
      const rows = await read();
      return COUNSELOR_ORDER.filter((c) => c === ALWAYS_VISIBLE_COUNSELOR || rows.get(c)?.visible !== false);
    },
    async isVisible(counselor: ChatCounselor): Promise<boolean> {
      if (counselor === ALWAYS_VISIBLE_COUNSELOR) return true;
      const [row] = await db.select({ visible: counselorSettings.visible }).from(counselorSettings).where(eq(counselorSettings.counselor, counselor));
      return row?.visible !== false;
    },
    /** 목록에 보이기 켜고 끄기 — 진은 끌 수 없다(그래서 넷 모두 꺼지지도 않는다) */
    async setVisible(counselor: ChatCounselor, visible: boolean, adminId: string | null) {
      if (!visible && counselor === ALWAYS_VISIBLE_COUNSELOR) {
        throw badRequest(`${COUNSELOR_PERSONAS[counselor].name}은 기본 상담사라 목록에서 숨길 수 없어요. 상담사를 고르지 않은 질문이 ${COUNSELOR_PERSONAS[counselor].name}에게 가요.`);
      }
      const t = now();
      await db
        .insert(counselorSettings)
        .values({ counselor, visible, updatedAt: t, updatedBy: adminId })
        .onConflictDoUpdate({ target: counselorSettings.counselor, set: { visible, updatedAt: t, updatedBy: adminId } });
    },
  };
}

export type CounselorSettingsService = ReturnType<typeof createCounselorSettingsService>;

/** 지시문 미리보기 — 서비스가 보내는 system 블록 그대로, 이름·사주 요약 자리만 표시로 */
export function personaPromptPreview(counselor: ChatCounselor): string {
  const req = buildChatRequest({ model: 'preview', counselor, profileName: '이름', chartSummary: PERSONA_SUMMARY_PLACEHOLDER, history: [], message: '' });
  const blocks = Array.isArray(req.system) ? req.system : [];
  return blocks.map((b) => b.text).join('\n\n');
}

type EvalRow = typeof personaEvals.$inferSelect;

export function createAdminPersonasService(
  config: AppConfig,
  db: Db,
  settings: CounselorSettingsService,
  hooks: { onUsage?: (kind: string, model: string, usage: Anthropic.Beta.BetaUsage | Anthropic.Messages.Usage) => void } = {},
  deps: { now?: () => number } = {},
) {
  const now = deps.now ?? Date.now;
  let client: Anthropic | null = null;
  const defaultCall: PersonaEvalCall = async (request) => {
    client ??= new Anthropic({ apiKey: config.ANTHROPIC_API_KEY, timeout: 60_000, maxRetries: 1 });
    const response = await client.beta.messages.create(request);
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('\n')
      .trim();
    return { text, refused: response.stop_reason === 'refusal', model: response.model ?? request.model, usage: response.usage };
  };

  /** 잠금 시간이 지난 running 행은 실패로 보인다 */
  const statusOf = (r: Pick<EvalRow, 'status' | 'ranAt'>, t: number): PersonaEvalStatus =>
    r.status === 'running' && r.ranAt <= t - PERSONA_EVAL_LOCK_MS ? 'failed' : (r.status as PersonaEvalStatus);
  const rowDto = (r: Omit<EvalRow, 'answers' | 'adminId'>, t: number): AdminPersonaEvalRowDto => ({
    id: r.id,
    counselor: r.counselor as ChatCounselor,
    model: r.model,
    ranAt: r.ranAt,
    finishedAt: r.finishedAt,
    status: statusOf(r, t),
    summary: (r.summary as PersonaEvalSummary | null) ?? null,
  });
  const listColumns = {
    id: personaEvals.id,
    counselor: personaEvals.counselor,
    model: personaEvals.model,
    status: personaEvals.status,
    ranAt: personaEvals.ranAt,
    finishedAt: personaEvals.finishedAt,
    summary: personaEvals.summary,
  };

  /** 질문 하나 — 실패는 던지지 않고 까닭을 적는다 */
  const askOne = async (counselor: ChatCounselor, summary: string, question: string, allowedGanzhi: ReadonlySet<string>) => {
    const request = buildChatRequest({ model: config.ANTHROPIC_MODEL, counselor, profileName: PERSONA_EVAL_NAME, chartSummary: summary, history: [], message: question });
    try {
      const res = await service.callModel(request);
      hooks.onUsage?.(PERSONA_EVAL_USAGE_KIND, res.model, res.usage);
      const usage = { input: res.usage.input_tokens + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0), output: res.usage.output_tokens, cacheRead: res.usage.cache_read_input_tokens ?? 0 };
      if (res.refused || !res.text) return { answer: { question, text: null, failure: '거절·빈 답', checks: null } satisfies AdminPersonaEvalAnswerDto, usage };
      return { answer: { question, text: res.text, failure: null, checks: judgeAnswer(counselor, question, res.text, allowedGanzhi) } satisfies AdminPersonaEvalAnswerDto, usage };
    } catch (error) {
      const failure = error instanceof Anthropic.APIError && error.status ? `API 오류 ${error.status}` : '호출 실패';
      console.warn(`[persona-eval] ${counselor} ${failure}`);
      return { answer: { question, text: null, failure, checks: null } satisfies AdminPersonaEvalAnswerDto, usage: { input: 0, output: 0, cacheRead: 0 } };
    }
  };

  const service = {
    /** 모델 부르기 — 테스트가 가짜로 바꾼다(외부 키 없이) */
    callModel: defaultCall,

    async overview(): Promise<AdminPersonasDto> {
      const t = now();
      const [rows, evals] = await Promise.all([settings.read(), db.select(listColumns).from(personaEvals).orderBy(desc(personaEvals.ranAt)).limit(EVAL_LIST_LIMIT)]);
      const personas: AdminPersonaDto[] = COUNSELOR_ORDER.map((c) => {
        const row = rows.get(c);
        return {
          counselor: c,
          persona: COUNSELOR_PERSONAS[c],
          visible: c === ALWAYS_VISIBLE_COUNSELOR || row?.visible !== false,
          alwaysVisible: c === ALWAYS_VISIBLE_COUNSELOR,
          updatedAt: row?.updatedAt ?? null,
          preview: personaPromptPreview(c),
        };
      });
      return {
        generatedAt: t,
        aiEnabled: config.features.ai,
        model: config.features.ai ? config.ANTHROPIC_MODEL : null,
        common: CHAT_COMMON,
        evalQuestions: [...PERSONA_EVAL_QUESTIONS],
        personas,
        evals: evals.filter((r) => (CHAT_COUNSELORS as readonly string[]).includes(r.counselor)).map((r) => rowDto(r, t)),
      };
    },

    async setVisible(counselor: ChatCounselor, visible: boolean, adminId: string | null): Promise<AdminPersonaDto> {
      await settings.setVisible(counselor, visible, adminId);
      return (await service.overview()).personas.find((p) => p.counselor === counselor)!;
    },

    /** 말투 점검 실행 — 예시 질문을 모두 묻고 판정해 기록한다(질문 수만큼 호출). 첫 호출로 캐시를 만든 뒤 나머지를 함께 부른다 */
    async runEval(counselor: ChatCounselor, adminId: string | null): Promise<AdminPersonaEvalDetailDto> {
      if (!config.features.ai) throw notConfigured('AI 말투 점검', ['ANTHROPIC_API_KEY']);
      const id = newId();
      const ranAt = now();
      const model = config.ANTHROPIC_MODEL;
      const running = sql`exists (select 1 from ${personaEvals} where ${personaEvals.counselor} = ${counselor} and ${personaEvals.status} = 'running' and ${personaEvals.ranAt} > ${ranAt - PERSONA_EVAL_LOCK_MS})`;
      // 같은 상담사의 점검이 실행 중이면 막는다 — 확인과 행 넣기 사이에 다른 요청이 끼어들면 guard 가 묶음을 취소하고 다시 확인한다
      await atomic(db, async (u) => {
        const [busy] = await db
          .select({ id: personaEvals.id })
          .from(personaEvals)
          .where(and(eq(personaEvals.counselor, counselor), eq(personaEvals.status, 'running'), gt(personaEvals.ranAt, ranAt - PERSONA_EVAL_LOCK_MS)))
          .limit(1);
        if (busy) throw conflict(`${COUNSELOR_PERSONAS[counselor].name}의 말투 점검이 이미 실행 중이에요. 끝난 뒤 다시 실행해 주세요.`, { reason: 'EVAL_RUNNING' });
        u.expect(sql`not ${running}`);
        u.write(db.insert(personaEvals).values({ id, counselor, model, status: 'running', ranAt, adminId }));
      });

      try {
        const summaryText = chartSummary(calculateSaju(PERSONA_EVAL_BIRTH), PERSONA_EVAL_TODAY);
        const allowed = ganzhiInSummary(summaryText);
        const [first, ...rest] = PERSONA_EVAL_QUESTIONS;
        const head = await askOne(counselor, summaryText, first, allowed);
        const tail = await Promise.all(rest.map((q) => askOne(counselor, summaryText, q, allowed)));
        const results = [head, ...tail];
        const answers = results.map((r) => r.answer);
        const tokens = results.reduce((s, r) => ({ input: s.input + r.usage.input, output: s.output + r.usage.output, cacheRead: s.cacheRead + r.usage.cacheRead }), { input: 0, output: 0, cacheRead: 0 });
        const summary = summarizeEval(
          counselor,
          answers.map((a) => a.checks),
          tokens,
        );
        const finishedAt = now();
        await db.update(personaEvals).set({ status: 'done', finishedAt, summary, answers }).where(eq(personaEvals.id, id));
        return { id, counselor, model, ranAt, finishedAt, status: 'done', summary, answers };
      } catch (error) {
        await db
          .update(personaEvals)
          .set({ status: 'failed', finishedAt: now() })
          .where(eq(personaEvals.id, id))
          .catch(() => undefined);
        throw error;
      }
    },

    /** 점검 기록 하나의 질문과 답 전문 */
    async evalDetail(counselor: ChatCounselor, id: string): Promise<AdminPersonaEvalDetailDto> {
      const [row] = await db
        .select()
        .from(personaEvals)
        .where(and(eq(personaEvals.id, id), eq(personaEvals.counselor, counselor)));
      if (!row) throw notFound('말투 점검 기록을 찾을 수 없어요.');
      return { ...rowDto(row, now()), answers: (row.answers as AdminPersonaEvalAnswerDto[] | null) ?? [] };
    },
  };
  return service;
}

export type AdminPersonasService = ReturnType<typeof createAdminPersonasService>;
