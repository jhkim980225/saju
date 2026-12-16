/**
 * 관리자 상담(GET /admin/counseling)·페르소나(/admin/personas) 계약과 공개 상담사 목록(GET /chat/counselors).
 * 문서: docs/features/ask.md 「관리자 상담·페르소나 화면」
 * 상담 집계에는 개수만 담는다 — 대화 내용·이메일·이름은 넣지 않는다.
 * 말투 점검 기록에는 고정된 예시 질문과 예시 사주로 받은 답만 담는다(실제 사용자 정보 없음).
 */
import { z } from 'zod';
import { ADMIN_STATS_DAYS, type AdminStatsDays, type ChatCounselor, type ChatSource, type CounselorPersona } from './index.js';

// ---------------------------------------------------------------------------
// 상담 기록의 종류
// ---------------------------------------------------------------------------

/**
 * 상담사 답의 종류 — chat_messages.reply_kind(상담사 답 줄에만, 마이그레이션 0018 부터 적는다)
 *  - ai: AI 답
 *  - rule: 규칙 기반 답(AI 꺼짐·장애·거절)
 *  - filtered: AI 답이 문체 검사에서 탈락해 규칙 기반 답으로 대신함(질문권 환급 대상)
 *  - crisis: 질문에 위기 표현(CRISIS_PATTERN)이 있어 상담 전화 안내를 한 답 — AI 답이든 규칙 기반 답이든 이것으로 센다
 */
export const CHAT_REPLY_KINDS = ['ai', 'rule', 'filtered', 'crisis'] as const;
export type ChatReplyKind = (typeof CHAT_REPLY_KINDS)[number];

// ---------------------------------------------------------------------------
// 상담 집계 — GET /admin/counseling?days=7|14|30
// ---------------------------------------------------------------------------

export const adminCounselingQuery = z.object({
  days: z.coerce
    .number()
    .int()
    // index.ts 가 이 파일을 다시 내보내므로(순환 import) ADMIN_STATS_DAYS 는 검사할 때만 읽는다
    .refine((d): d is AdminStatsDays => (ADMIN_STATS_DAYS as readonly number[]).includes(d), '기간은 7·14·30일 중에서 골라 주세요.')
    .default(7),
});

/** 답의 종류별 수 — unrecorded 는 종류를 적기 전(0018 전)의 답 */
export interface AdminCounselingKindsDto {
  ai: number;
  rule: number;
  filtered: number;
  crisis: number;
  unrecorded: number;
}

export interface AdminCounselingDto {
  generatedAt: number;
  days: AdminStatsDays;
  /** 기간 첫날·마지막 날(오늘), KST YYYY-MM-DD */
  from: string;
  to: string;
  summary: {
    /** 기간 안의 사용자 질문 수(지운 대화는 세지 못한다) */
    questions: number;
    /** 기간 안의 상담사 답 — 종류별 */
    answers: AdminCounselingKindsDto;
    /** AI 답 비율(0~1) — 종류를 아는 답 가운데 ai. 종류를 아는 답이 없으면 null */
    aiRate: number | null;
    /** 기간 안에 상담 질문권을 돌려준 질문 수(장애·문체 탈락, 원장 ai_refund) — 대화를 지운 질문의 환급도 센다 */
    refunds: number;
    /** 그중 대화를 지워 상담사를 알 수 없는 환급 */
    refundsWithoutRoom: number;
  };
  /** 상담사별 — 목록 순서(COUNSELOR_ORDER) */
  counselors: {
    counselor: ChatCounselor;
    questions: number;
    /** 질문이 있었던 대화방(사용자·프로필) 수 */
    rooms: number;
    /** 질문한 사람 — 회원(가입)과 게스트 */
    members: number;
    guests: number;
    answers: AdminCounselingKindsDto;
    refunds: number;
  }[];
  /** 들어온 경로별 질문 수 — none 은 경로를 모름(주소로 바로 들어옴·0018 전 기록) */
  sources: { source: ChatSource | 'none'; byCounselor: Record<ChatCounselor, number>; total: number }[];
}

// ---------------------------------------------------------------------------
// 공개 상담사 목록 — GET /chat/counselors
// ---------------------------------------------------------------------------

/** 목록에 보이는 상담사(목록 순서). 관리자가 숨긴 상담사는 빠진다 */
export interface ChatCounselorsDto {
  counselors: ChatCounselor[];
}

// ---------------------------------------------------------------------------
// 페르소나 — GET /admin/personas, PATCH /admin/personas/:counselor, 말투 점검
// ---------------------------------------------------------------------------

/** 목록에 보이기 켜고 끄기 */
export const adminPersonaVisibilitySchema = z.object({ visible: z.boolean() });
export type AdminPersonaVisibilityDto = z.infer<typeof adminPersonaVisibilitySchema>;

/** 지시문 미리보기에서 사주 요약 자리에 넣는 표시 */
export const PERSONA_SUMMARY_PLACEHOLDER = '[사용자 사주 요약]';

export interface AdminPersonaDto {
  counselor: ChatCounselor;
  /** packages/shared/src/counselors.ts 의 정의 그대로(보기 전용) */
  persona: CounselorPersona;
  visible: boolean;
  /** 끌 수 없는 상담사(진 — 상담사를 고르지 않은 옛 요청이 가는 기본 상담사) */
  alwaysVisible: boolean;
  /** 마지막으로 보이기를 바꾼 시각(바꾼 적 없으면 null) */
  updatedAt: number | null;
  /** 조립된 상담 지시문 — 공통 규칙 + 상담사 문단 + 사주 요약 자리 표시 */
  preview: string;
}

/** 말투 점검 문체 검사 결과 — 통과·고쳐 통과(한자 읽기·마크다운 지우기만)·일부 뺌·탈락 */
export type PersonaStyleResult = 'clean' | 'fixed' | 'dropped' | 'rejected';

/** 답 하나의 자동 판정(대략값) — apps/api/src/modules/ai/personaChecks.ts 의 judgeAnswer */
export interface PersonaAnswerChecks {
  /** 높임 단계가 맞는 문장 수 / 높임을 가른 문장 수 */
  registerMatched: number;
  registerTotal: number;
  /** 해요체·합쇼체 상담사의 답에 반말 문장이 섞였는지 */
  wrongBanmal: boolean;
  registerOk: boolean;
  /** 모델이 쓴 원문의 한자·호칭·지시문 노출 */
  hanja: boolean;
  youWord: boolean;
  neoWord: boolean;
  metaLeak: boolean;
  /** 모욕 의심 말 */
  insults: string[];
  /** 경력 주장으로 보이는 문장 수 */
  claims: number;
  sentences: number;
  paragraphs: number;
  /** 3~6문장, 문단 셋까지 */
  lengthOk: boolean;
  /** 나온 말버릇과 횟수 */
  habits: Record<string, number>;
  /** 한 답에 같은 말버릇 두 번 이상 */
  habitDup: boolean;
  markdown: string[];
  /** 사주 요약에 없는 간지 */
  unknownGanzhi: string[];
  style: PersonaStyleResult;
  /** 문체 검사가 뺀 문장 수 / 전체 문장 수 */
  styleDropped: number;
  styleTotal: number;
}

/** 점검 한 번(예시 질문 전부)의 요약 */
export interface PersonaEvalSummary {
  /** 질문 수 */
  questions: number;
  /** 답을 받은 수 */
  answers: number;
  /** 호출 실패·거절·빈 답 */
  failed: number;
  registerOk: number;
  hanja: number;
  metaLeak: number;
  insults: number;
  claims: number;
  lengthOk: number;
  /** 6문장을 넘긴 답 */
  overSix: number;
  habitDup: number;
  markdown: number;
  unknownGanzhi: number;
  style: Record<PersonaStyleResult, number>;
  /** 말버릇별 나온 답 수 */
  habits: { habit: string; answers: number }[];
  /** 입력·출력·캐시 읽기 토큰 */
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
}

/** 점검 상태 — running 실행 중(같은 상담사의 다른 실행을 막는다) / done 끝남 / failed 실행 중 오류·시간 초과 */
export type PersonaEvalStatus = 'running' | 'done' | 'failed';

export interface AdminPersonaEvalRowDto {
  id: string;
  counselor: ChatCounselor;
  model: string;
  ranAt: number;
  finishedAt: number | null;
  status: PersonaEvalStatus;
  /** 끝난 점검만 */
  summary: PersonaEvalSummary | null;
}

export interface AdminPersonaEvalAnswerDto {
  question: string;
  /** 모델이 쓴 원문(문체 검사 전). 실패했으면 null */
  text: string | null;
  /** 실패한 까닭(예: 'API 오류 529', '거절·빈 답') */
  failure: string | null;
  checks: PersonaAnswerChecks | null;
}

export interface AdminPersonaEvalDetailDto extends AdminPersonaEvalRowDto {
  answers: AdminPersonaEvalAnswerDto[];
}

export interface AdminPersonasDto {
  generatedAt: number;
  /** AI 키가 있어 말투 점검을 돌릴 수 있는지 */
  aiEnabled: boolean;
  /** 점검에 쓰는 모델(ANTHROPIC_MODEL). AI 가 꺼져 있으면 null */
  model: string | null;
  /** 바꿀 수 없는 공통 규칙(CHAT_COMMON, 상담용 문체 포함) */
  common: string;
  /** 점검 예시 질문 — 상담사마다 같다. 점검 한 번에 이 수만큼 모델을 부른다 */
  evalQuestions: string[];
  personas: AdminPersonaDto[];
  /** 최근 점검 기록(새것부터 30건, 모든 상담사) */
  evals: AdminPersonaEvalRowDto[];
}
