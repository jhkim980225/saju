/**
 * 관리자 질문권 집계(GET /admin/credits) 계약 — 웹 /admin/credits 화면이 쓴다.
 * 질문권 원장(credit_ledger)을 출처별로 묶은 집계만 담는다. 회원 이메일·이름·ID 는 넣지 않는다.
 */
import { z } from 'zod';
import { ADMIN_STATS_DAYS, type AdminStatsDays } from './index.js';

/** 쿼리 — 기간은 관리자 통계와 같은 7·14·30일(ADMIN_STATS_DAYS) */
export const adminCreditsQuery = z.object({
  days: z.coerce
    .number()
    .int()
    // index.ts 가 이 파일을 다시 내보내므로(순환 import) ADMIN_STATS_DAYS 는 검사할 때만 읽는다
    .refine((d): d is AdminStatsDays => (ADMIN_STATS_DAYS as readonly number[]).includes(d), '기간은 7·14·30일 중에서 골라 주세요.')
    .default(7),
});
export type AdminCreditsQuery = z.infer<typeof adminCreditsQuery>;

/**
 * 원장 출처 — 서버(modules/adminCredits/service.ts)가 reason·ref_type·memo 로 가른다. 화면 순서도 이 순서다.
 *  - purchase: reason purchase(결제 지급, 스토어 환불 철회로 되돌린 몫 포함)
 *  - daily_ticket: ref_type daily_ticket(매일 저녁 질문권)
 *  - attendance: ref_type attendance(출석 보상)
 *  - rewarded_ad: reason bonus, memo '광고 보상'(앱 보상형 광고·토스 광고)
 *  - admin_grant: reason bonus, ref_type 없음, 위·아래에 해당하지 않는 memo(관리자 지급, 기본 '운영 지급')
 *  - signup_bonus: reason bonus, memo '가입 축하 크레딧'(운영 0)
 *  - consume_chat / consume_dream: reason consume, ref_type chat / dream
 *  - ai_refund: ref_type ai_refund(AI 장애·문체 탈락 환급, 차감한 몫 그대로)
 *  - order_refund: reason refund(결제 환불·결제 취소로 회수한 유상분)
 *  - guest_merge: reason admin, 게스트 병합 이동 memo 두 가지(빠진 몫과 들어간 몫이라 합은 0)
 *  - other: 어디에도 맞지 않는 줄
 */
export const ADMIN_CREDIT_CATEGORIES = [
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
] as const;
export type AdminCreditCategory = (typeof ADMIN_CREDIT_CATEGORIES)[number];

/** 잔액 구간 — 0, 1, 2, 3~10, 11 이상 */
export const ADMIN_CREDIT_BALANCE_BUCKETS = ['0', '1', '2', '3-10', '11+'] as const;
export type AdminCreditBalanceBucket = (typeof ADMIN_CREDIT_BALANCE_BUCKETS)[number];

/** 유상·무상으로 나눈 질문권 수 */
export interface AdminCreditSplitDto {
  paid: number;
  free: number;
}

/**
 * 저녁 질문권 하루 상태
 *  - ok: 지급했다(예약 실행 기록이 있으면 그 결과, 기록 전 날은 원장에 지급 줄이 있음)
 *  - all_capped: 실행은 정상이었고 지급이 0 — 대상 회원이 모두 무상 잔액 상한 이상(또는 그날 이미 받음)이었다
 *  - partial: 실행은 끝났지만 일부 묶음을 지급하지 못했다(같은 날 다시 실행하면 받지 못한 회원만 받는다)
 *  - failed: 예약 실행이 실패로 끝났다
 *  - missed: 예약 실행 기록을 남기기 시작한 뒤인데 그날 실행 기록도 지급도 없다(실행이 빠짐)
 *  - none: 실행 기록을 남기기 전이고 지급도 없다 — 실행이 빠졌는지 대상이 모두 상한이었는지 가릴 수 없다
 *  - waiting: 오늘이고 아직 20:00 KST 실행 전이다
 *  - before_start: 처음 지급한 날보다 앞이다(제도 시작 전)
 */
export type AdminDailyTicketStatus = 'ok' | 'all_capped' | 'partial' | 'failed' | 'missed' | 'none' | 'waiting' | 'before_start';

/** 저녁 8시 지급 기록 하루 */
export interface AdminDailyTicketDayDto {
  /** KST 날짜 */
  date: string;
  /** 실행 시각(epoch ms) — 예약 실행 기록(cron_runs)의 시작 시각. 기록 전 날은 원장의 첫 지급 시각(추정), 없으면 null */
  ranAt: number | null;
  /** 실행 때 대상 회원 수(게스트·탈퇴 제외) — 결과를 기록하기 전 날은 null */
  members: number | null;
  /** 그날 지급한 회원 수 — 실행 결과의 합, 기록 전 날은 원장 줄 수 */
  granted: number;
  /** 무상 잔액이 상한(DAILY_TICKET_FREE_CAP) 이상이라 건너뛴 회원 수 — 결과를 기록하기 전 날은 null */
  skipped: number | null;
  /** 실행 결과 기록(cron_runs.result)에서 읽은 값이면 true, 원장으로 추정한 값이면 false('기록 전') */
  recorded: boolean;
  status: AdminDailyTicketStatus;
}

export interface AdminCreditsDto {
  generatedAt: number;
  days: AdminStatsDays;
  /** 기간 첫날·마지막 날(오늘), KST YYYY-MM-DD */
  from: string;
  to: string;
  summary: {
    /** 기간 안에 지급한 질문권 — 결제·저녁 질문권·출석·광고·관리자 지급·가입 보너스(환급·병합 이동은 빼고) */
    granted: AdminCreditSplitDto;
    /** 기간 안에 상담·꿈풀이에 쓴 질문권(양수) */
    used: AdminCreditSplitDto;
    /** 기간 안에 AI 장애·문체 탈락으로 돌려준 질문권 */
    aiRefunded: AdminCreditSplitDto;
    /** 기간 안에 결제 환불·취소로 회수한 유상 질문권(양수) */
    revoked: number;
    /** 지금 남아 있는 잔액 합 — 탈퇴 제외 전체 계정(게스트 포함) */
    balance: AdminCreditSplitDto;
    /** 지금 무상 잔액이 상한(DAILY_TICKET_FREE_CAP) 이상이라 다음 저녁 질문권을 건너뛸 회원 수. 지난 날의 건너뜀은 저녁 8시 지급 기록(dailyTicket.days)에 있다 */
    dailyTicketCappedNow: number;
    /** 지금 저녁 질문권 대상 회원 수(탈퇴 제외, 게스트 제외) */
    dailyTicketMembersNow: number;
  };
  /** 출처별 원장 — ADMIN_CREDIT_CATEGORIES 순서로 모두 담는다(0건 포함) */
  categories: {
    category: AdminCreditCategory;
    /** 건수 — 같은 회원·같은 대상(주문·요청·날짜)의 줄은 한 건(상담 한 번을 무상·유상 두 줄로 나눠 차감한 경우 등) */
    count: number;
    /** 질문권 증감 합(지급은 +, 사용·회수는 −) */
    delta: number;
    /** 그중 유상분 증감 합 */
    paidDelta: number;
  }[];
  dailyTicket: {
    /** 저녁 질문권을 처음 지급한 날(KST). 기록이 없으면 null */
    firstDate: string | null;
    /** 최근 날부터 */
    days: AdminDailyTicketDayDto[];
  };
  /** 회원(가입, 탈퇴 제외)의 잔액(유상+무상) 분포 */
  balances: {
    members: number;
    buckets: { bucket: AdminCreditBalanceBucket; members: number; /** 그중 유상 잔액이 있는 회원 */ withPaid: number }[];
  };
}
