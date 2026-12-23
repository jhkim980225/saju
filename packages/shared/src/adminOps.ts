/**
 * 관리자 운영 상태(GET /admin/ops)와 대시보드 '확인할 일'(GET /admin/todo) — 응답 DTO.
 * 문서: docs/features/ops.md 「운영 상태」
 */
import type { AdminStatsDays } from './admin.js';
import type { AdminContentDeadlineDto } from './adminContent.js';

/**
 * 기록하는 예약 작업 이름 — apps/api/src/worker.ts 의 run(name, …) 과 같은 글이어야 한다.
 * 주기·켜짐 조건은 apps/api/src/modules/adminOps/service.ts 의 CRON_JOBS
 */
export const CRON_JOB_NAMES = ['매일 저녁 질문권', '결제 확인 지연', '묶음 알림 정리', '운영 하루 요약', '운영 집계 정리', '오늘의 운세 푸시', '토스 환불 확인'] as const;
export type CronJobName = (typeof CRON_JOB_NAMES)[number];

/**
 * 예약 작업 상태
 *  - ok: 마지막 실행 성공 / failed: 마지막 실행 실패 / delayed: 예상 주기보다 오래 실행되지 않음
 *  - off: 설정이 꺼져 실행하지 않는 작업 / never: 아직 기록이 없음(기록을 시작한 지 한 주기가 안 됨)
 */
export type CronJobStatus = 'ok' | 'failed' | 'delayed' | 'off' | 'never';

export interface AdminCronJobDto {
  name: CronJobName;
  /** 주기 설명(예: '10분마다', '매일 08:00 KST') */
  schedule: string;
  /** wrangler.jsonc 의 크론 글(UTC) */
  cron: string;
  /** 설정상 실행되는 작업인지(오늘의 운세 푸시·토스 환불 확인은 조건부) */
  enabled: boolean;
  lastStartedAt: number | null;
  /** 마지막 실행에 걸린 시간(ms) */
  lastDurationMs: number | null;
  lastOk: boolean | null;
  /** 마지막 실패의 짧은 오류 이름·메시지(200자까지) */
  lastError: string | null;
  /** 기간 안 실행 수·실패 수 */
  runs: number;
  failures: number;
  delayed: boolean;
  status: CronJobStatus;
}

/**
 * 결제 웹훅 한 줄의 처리 결과
 *  - processed: 처리함
 *  - duplicate: 이미 처리한 이벤트를 다시 받음(중계·결제사 재전송) — 다시 처리하지 않고 받은 시각만 남겼다
 *  - pending_target: 처리했지만 사주를 저장하기 전에 결제한 주문이라 리포트 대상이 아직 정해지지 않음('pending:' 권한)
 *  - refund_needed: 지급하지 않은 결제(같은 주문에 결제가 한 번 더 들어옴·이미 가진 콘텐츠를 다시 결제) — 운영자가 환불해야 한다
 *  - unprocessed: 처리 중 오류로 끝나 재전송을 기다림
 */
export const ADMIN_WEBHOOK_RESULTS = ['processed', 'duplicate', 'pending_target', 'refund_needed', 'unprocessed'] as const;
export type AdminWebhookResult = (typeof ADMIN_WEBHOOK_RESULTS)[number];

/** 결제 웹훅·스토어 알림 한 건 — 결제자 정보는 넣지 않는다 */
export interface AdminWebhookEventDto {
  receivedAt: number;
  provider: string;
  providerLabel: string;
  /** 결제사가 보낸 이벤트 종류(예: payment.completed) */
  type: string;
  /** 이어진 주문의 상품 이름(찾지 못했으면 null) */
  productName: string | null;
  amount: number | null;
  orderId: string | null;
  result: AdminWebhookResult;
}

/** 날짜별 운영 지표(KST) — 하루 집계(ops_counters)에서 읽는다 */
export interface AdminOpsDailyDto {
  date: string;
  serverErrors: number;
  aiCalls: number;
  aiFailures: number;
  /** AI 예상 비용(원, 어림값) */
  aiCostKrw: number;
  /** 종류별 AI 호출 수 — 리포트 다듬기, 택일 상세, AI 상담, 타로 이야기, AI 꿈풀이 */
  aiByKind: { report: number; taekil: number; chat: number; tarot: number; dream: number };
}

export interface AdminOpsDto {
  generatedAt: number;
  days: AdminStatsDays;
  cronJobs: AdminCronJobDto[];
  /** 최근 받은 결제 웹훅·스토어 알림(새것부터 30건) */
  webhooks: AdminWebhookEventDto[];
  /** 결제 확인 화면에서 기다렸는데 아직 결제 알림이 오지 않은 주문(기간 안) */
  pendingPayments: number;
  /** 그중 30분 넘게 기다린 주문(결제 확인 지연 알림 대상) */
  delayedPayments: number;
  /** 지금 로그인이 막혀 있는 이메일 수(15분 안 10번 실패) */
  lockedLogins: number;
  /** 오래된 날부터 */
  daily: AdminOpsDailyDto[];
}

/** 대시보드 맨 위 '확인할 일' 줄 */
export interface AdminTodoDto {
  generatedAt: number;
  /** 답변 대기 문의 */
  openInquiries: number;
  /** 고객이 환불을 요청한 결제 완료 주문 */
  refundRequests: number;
  /** 예상 주기보다 오래 실행되지 않은(지연된) 예약 작업 수 */
  delayedCronJobs: number;
  /** 마지막 실행이 실패한 예약 작업 수(지연된 작업은 빼고) */
  failedCronJobs: number;
  /**
   * 띄울 마감 — 콘텐츠 점검의 '마감이 있는 일'(GET /admin/content deadlines)과 같은 목록에서, 날짜가 있고 끝나지 않은 일 가운데
   * 기한 지난 일, ADMIN_DEADLINE_SOON_DAYS 일 이내 일, 그리고 다음 마감(아직 지나지 않은 가장 가까운 일) 하나. 기한이 이른 것부터
   */
  deadlines: AdminContentDeadlineDto[];
}
