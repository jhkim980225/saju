/** 관리자 통계(GET /admin/stats)와 회원·주문(GET /admin/users, /admin/users/:id, /admin/orders) */
import { z } from 'zod';
import type { OrderDto, OrderStatus } from './commerce.js';

// ── 관리자 통계(GET /admin/stats) ─────────────────────────────
/** 관리자 통계에서 고를 수 있는 기간(일). 하루 집계(ops_counters)를 40일 보관하므로 30일까지만 둔다 */
export const ADMIN_STATS_DAYS = [7, 14, 30] as const;
export type AdminStatsDays = (typeof ADMIN_STATS_DAYS)[number];

/** 하루(KST) 지표 */
export interface AdminDailyStatDto {
  /** YYYY-MM-DD (KST) */
  date: string;
  /** 새로 생긴 계정 행(게스트 포함) — 처음 들어온 기기 수에 가깝다 */
  newUsers: number;
  signups: number;
  withdrawals: number;
  paidCount: number;
  revenue: number;
  refundCount: number;
  refundAmount: number;
  tarot: number;
  chatAnswers: number;
  dreams: number;
  reports: number;
  aiCalls: number;
  /** AI 예상 비용(원, 어림값) */
  aiCostKrw: number;
  serverErrors: number;
}

export interface AdminStatsDto {
  generatedAt: number;
  days: AdminStatsDays;
  totals: {
    /** 탈퇴하지 않은 회원 */
    members: number;
    /** 탈퇴하지 않은 게스트 */
    guests: number;
    /** 결제 완료 상태로 남아 있는 주문(누적) */
    paidOrders: number;
    /** 결제 완료 상태로 남아 있는 주문 금액(누적, 환불분 제외) */
    revenue: number;
    /** 환불·취소된 주문(누적) */
    refundedOrders: number;
  };
  /** 오래된 날부터 */
  daily: AdminDailyStatDto[];
  /** 기간 안에 결제된 상품별 건수·금액(많이 팔린 순) */
  products: { productId: string; name: string; count: number; revenue: number }[];
  /** 기간 안의 가입 방식별 수 */
  signupsByProvider: { provider: string; label: string; count: number }[];
  /** 최근 결제 시도 주문 20건 — 회원은 ID 로만 잇는다(회원 화면에서 자세히 본다) */
  recentOrders: { id: string; userId: string; name: string; amount: number; status: OrderDto['status']; provider: string; providerLabel: string; createdAt: number; paidAt: number | null }[];
}

// ── 관리자 회원·주문 (GET /admin/users, /admin/users/:id, /admin/orders) ─────────────
/** 관리자 목록 한 쪽에 보이는 행 수 */
export const ADMIN_PAGE_SIZE = 50;
export const ADMIN_USER_KINDS = ['members', 'guests', 'deleted', 'all'] as const;
export type AdminUserKind = (typeof ADMIN_USER_KINDS)[number];
export const adminUserListQuery = z.object({
  /** 회원 ID(앞부분), 이메일, 닉네임 일부 */
  q: z.string().trim().max(100).optional(),
  kind: z.enum(ADMIN_USER_KINDS).default('members'),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
export type AdminUserListQuery = z.infer<typeof adminUserListQuery>;
export const ADMIN_ORDER_STATUSES = ['all', 'paid', 'pending', 'failed', 'canceled', 'refunded', 'refund_requested'] as const;
export type AdminOrderStatusFilter = (typeof ADMIN_ORDER_STATUSES)[number];
export const adminOrderListQuery = z.object({
  /** 주문 번호, 회원 ID, 회원 이메일 일부 */
  q: z.string().trim().max(100).optional(),
  status: z.enum(ADMIN_ORDER_STATUSES).default('all'),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
export type AdminOrderListQuery = z.infer<typeof adminOrderListQuery>;

/** 관리자 회원 목록 한 줄. 시각은 epoch ms */
export interface AdminUserRowDto {
  id: string;
  email: string | null;
  nickname: string;
  provider: string;
  providerLabel: string;
  role: 'user' | 'admin';
  /** 보유 질문권(유상+무상)과 그중 유상 */
  credits: number;
  paidCredits: number;
  profileCount: number;
  /** 결제 완료 주문 수·금액(환불된 주문 제외) */
  paidOrders: number;
  paidTotal: number;
  createdAt: number;
  registeredAt: number | null;
  deletedAt: number | null;
  /** 마지막으로 정보가 바뀐 시각(로그인·결제·질문권 변동 등) */
  updatedAt: number;
}
export interface AdminUserListDto {
  items: AdminUserRowDto[];
  total: number;
  page: number;
  pageSize: number;
}
export interface AdminOrderRowDto {
  id: string;
  userId: string;
  userEmail: string | null;
  userNickname: string | null;
  productId: string;
  name: string;
  amount: number;
  status: OrderStatus;
  provider: string;
  providerLabel: string;
  method: string | null;
  failureReason: string | null;
  createdAt: number;
  paidAt: number | null;
  canceledAt: number | null;
  /** 고객이 환불을 요청한 시각 */
  refundRequestedAt: number | null;
}
export interface AdminOrderListDto {
  items: AdminOrderRowDto[];
  total: number;
  page: number;
  pageSize: number;
}
export interface AdminUserDetailDto {
  user: AdminUserRowDto & {
    marketingConsent: boolean;
    pushEnabled: boolean;
    emailVerifiedAt: number | null;
    /** 나중에 연결한 소셜 로그인 */
    linkedProviders: { provider: string; label: string; createdAt: number }[];
  };
  /** 저장한 사주 — 생년월일은 넣지 않는다 */
  profiles: { id: string; name: string; relation: string; relationLabel: string | null; isPrimary: boolean; createdAt: number }[];
  orders: AdminOrderRowDto[];
  /** 질문권 원장 최근 100건 */
  ledger: { id: string; delta: number; reason: string; source: string; channel: string; memo: string | null; balanceAfter: number; createdAt: number }[];
  entitlements: { key: string; orderId: string | null; expiresAt: number | null; createdAt: number }[];
  /** 누적 이용량 */
  activity: { tarot: number; chatAnswers: number; reports: number };
}
