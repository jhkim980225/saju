/**
 * 문의하기 — 서비스 안에서 문의를 남기고 답변을 받는다(웹 /support, 관리자 /admin/inquiries).
 * 요청 스키마와 응답 DTO. 문서: docs/features/support.md
 */
import { z } from 'zod';
import type { AdminOrderRowDto } from './admin.js';
import type { OrderStatus } from './commerce.js';

/** 문의 유형 — 오류 문의, 의견 보내기, 환불 요청. 이용 후기는 받지 않는다(후기 정책이 따로 없다) */
export const INQUIRY_TYPES = ['error', 'feedback', 'refund'] as const;
export type InquiryType = (typeof INQUIRY_TYPES)[number];
export const INQUIRY_TYPE_LABEL: Record<InquiryType, string> = {
  error: '오류 문의',
  feedback: '의견 보내기',
  refund: '환불 요청',
};

/** 처리 상태 — 답변 대기(open) → 답변 완료(answered) → 처리 완료(closed). 관리자가 바꾼다 */
export const INQUIRY_STATUSES = ['open', 'answered', 'closed'] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];
export const INQUIRY_STATUS_LABEL: Record<InquiryStatus, string> = {
  open: '답변 대기',
  answered: '답변 완료',
  closed: '처리 완료',
};

/** 문의 본문 글자 수(앞뒤 빈칸을 뺀 뒤) */
export const INQUIRY_BODY_MIN = 5;
export const INQUIRY_BODY_MAX = 2000;
/** 관리자 답변 최대 글자 수 */
export const INQUIRY_ANSWER_MAX = 4000;
/** 한 계정이 남길 수 있는 문의 수 — 1시간에 5건, 24시간에 10건 */
export const INQUIRY_HOURLY_MAX = 5;
export const INQUIRY_DAILY_MAX = 10;
/** 문의 보관 기간 — 마지막으로 처리한 때부터 3년(전자상거래법의 소비자 불만·분쟁 처리 기록 보존 기간). 탈퇴하면 바로 지운다 */
export const INQUIRY_RETENTION_YEARS = 3;
/** 목록에 보이는 본문 앞부분 글자 수 */
export const INQUIRY_PREVIEW_LENGTH = 60;

/** 여러 줄 글 — 줄바꿈·탭은 두고 그 밖의 제어 문자는 지운 뒤 앞뒤 빈칸을 자른다 */
const multiline = (min: number, max: number, label: string) =>
  z
    .string({ message: `${label}을 입력해 주세요.` })
    .max(max * 2, `${label}은 ${max.toLocaleString('ko-KR')}자 이내로 입력해 주세요.`)
    .transform((s) => s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim())
    .refine((s) => [...s].length >= min, { message: `${label}을 ${min}자 이상 입력해 주세요.` })
    .refine((s) => [...s].length <= max, { message: `${label}은 ${max.toLocaleString('ko-KR')}자 이내로 입력해 주세요.` });

/** 문의 남기기(POST /support/inquiries) */
export const inquiryCreateSchema = z.object({
  type: z.enum(INQUIRY_TYPES, { message: '문의 유형을 골라 주세요.' }),
  body: multiline(INQUIRY_BODY_MIN, INQUIRY_BODY_MAX, '문의 내용'),
  /** 답변이 등록되면 알림을 받을 이메일(선택). 빈 문자열은 없는 것으로 본다 */
  contactEmail: z
    .union([z.literal(''), z.email('올바른 이메일 주소를 입력해 주세요.').max(254, '이메일 주소가 너무 길어요.')])
    .optional()
    .transform((v) => (v ? v.trim() : undefined)),
  /** 관련 주문(선택) — 내 주문만 고를 수 있다. 환불 요청에서 결제를 고를 때 쓴다 */
  orderId: z.string().max(64).optional(),
});
export type InquiryCreateDto = z.input<typeof inquiryCreateSchema>;

/** 문의에 이어 붙인 주문 — 내 화면에서 보는 요약 */
export interface InquiryOrderDto {
  id: string;
  orderName: string;
  amount: number;
  status: OrderStatus;
}

/** 내 문의 목록 한 줄(GET /support/inquiries). 시각은 ISO 문자열 */
export interface InquirySummaryDto {
  id: string;
  type: InquiryType;
  status: InquiryStatus;
  /** 본문 앞부분(INQUIRY_PREVIEW_LENGTH 자) */
  preview: string;
  createdAt: string;
  answeredAt: string | null;
}

/** 내 문의 상세(GET /support/inquiries/:id, 작성 응답) */
export interface InquiryDto extends InquirySummaryDto {
  body: string;
  answer: string | null;
  contactEmail: string | null;
  order: InquiryOrderDto | null;
  updatedAt: string;
}

// ── 관리자(GET /admin/inquiries, GET·PATCH /admin/inquiries/:id) ─────────────
export const ADMIN_INQUIRY_TYPE_FILTERS = ['all', ...INQUIRY_TYPES] as const;
export type AdminInquiryTypeFilter = (typeof ADMIN_INQUIRY_TYPE_FILTERS)[number];
export const ADMIN_INQUIRY_STATUS_FILTERS = ['all', ...INQUIRY_STATUSES] as const;
export type AdminInquiryStatusFilter = (typeof ADMIN_INQUIRY_STATUS_FILTERS)[number];
export const adminInquiryListQuery = z.object({
  type: z.enum(ADMIN_INQUIRY_TYPE_FILTERS).default('all'),
  status: z.enum(ADMIN_INQUIRY_STATUS_FILTERS).default('all'),
  /** 회원 ID(앞부분), 회원 이메일·연락받을 이메일 일부 */
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
export type AdminInquiryListQuery = z.infer<typeof adminInquiryListQuery>;

/** 답변 쓰기·상태 바꾸기 — 둘 중 하나는 있어야 한다. 답변만 보내면 상태는 답변 완료가 된다 */
export const adminInquiryUpdateSchema = z
  .object({
    answer: multiline(1, INQUIRY_ANSWER_MAX, '답변').optional(),
    status: z.enum(INQUIRY_STATUSES).optional(),
  })
  .refine((v) => v.answer !== undefined || v.status !== undefined, { message: '답변이나 상태를 입력해 주세요.' });
export type AdminInquiryUpdateDto = z.input<typeof adminInquiryUpdateSchema>;

/** 관리자 문의 목록 한 줄. 시각은 epoch ms */
export interface AdminInquiryRowDto {
  id: string;
  userId: string;
  userEmail: string | null;
  userNickname: string | null;
  /** 가입 방식(guest 면 게스트) */
  userProvider: string | null;
  type: InquiryType;
  status: InquiryStatus;
  preview: string;
  hasOrder: boolean;
  createdAt: number;
  answeredAt: number | null;
  updatedAt: number;
}
export interface AdminInquiryListDto {
  items: AdminInquiryRowDto[];
  total: number;
  page: number;
  pageSize: number;
  /** 필터와 관계없는 답변 대기 문의 수 */
  openCount: number;
}
export interface AdminInquiryDetailDto extends AdminInquiryRowDto {
  body: string;
  answer: string | null;
  contactEmail: string | null;
  order: AdminOrderRowDto | null;
}
