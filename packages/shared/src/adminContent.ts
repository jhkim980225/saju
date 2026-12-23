/**
 * 관리자 콘텐츠 점검(GET /admin/content, 웹 /admin/content) 응답 DTO.
 * 그림 준비 상태는 웹 번들이 직접 계산하므로 여기에는 상품·결제창 연결과 마감이 있는 일만 있다.
 * 그로블 결제창 링크 주소는 응답에 넣지 않고 연결 여부만 준다. 문서: docs/features/payments.md 「관리자 API」
 */
import type { ProductType } from './commerce.js';

/** 상품 한 줄의 상태 — 정상(결제창 연결됨) / 결제창 없음(주문 때 501) */
export const ADMIN_CONTENT_PRODUCT_STATUSES = ['ok', 'no_checkout'] as const;
export type AdminContentProductStatus = (typeof ADMIN_CONTENT_PRODUCT_STATUSES)[number];

export interface AdminContentProductDto {
  productId: string;
  name: string;
  type: ProductType;
  /** 판매가(원, VAT 포함) — 서버 catalog.ts 값 그대로 */
  price: number;
  /** GROBLE_PRODUCT_LINKS 에 이 상품의 결제창이 있는지(링크 주소는 넣지 않는다) */
  grobleLinked: boolean;
  /** 스토어 상품 ID — 없으면 null */
  iosProductId: string | null;
  androidProductId: string | null;
  status: AdminContentProductStatus;
}

export interface AdminContentPaymentsDto {
  /** 웹 결제에 쓰는 결제사(PAYMENT_PROVIDER) */
  provider: 'mock' | 'toss' | 'portone' | 'groble';
  /** 웹 결제사가 그로블인지 */
  grobleActive: boolean;
  /** 그로블 웹훅 시크릿과 결제창 링크가 모두 들어 있는지(features.groble) */
  grobleConfigured: boolean;
  /** 결제창이 연결된 판매 상품 수 */
  linkedCount: number;
  /** GROBLE_PRODUCT_LINKS 형식이 틀려 읽지 못했는지 */
  linksInvalid: boolean;
}

/**
 * 마감이 있는 일의 상태
 *  - done: 완료(코드로 판정할 수 있는 일만)
 *  - upcoming: 기한이 ADMIN_DEADLINE_SOON_DAYS 일보다 더 남음(예정)
 *  - soon: 기한까지 ADMIN_DEADLINE_SOON_DAYS 일 이내(곧 마감) — 대시보드 '확인할 일'에도 보인다
 *  - overdue: 기한 지남 — 대시보드 '확인할 일'에도 보인다
 *  - open: 날짜가 없는 일(예: '출시 전')이 아직 남음
 */
export const ADMIN_CONTENT_DEADLINE_STATUSES = ['done', 'upcoming', 'soon', 'overdue', 'open'] as const;
export type AdminContentDeadlineStatus = (typeof ADMIN_CONTENT_DEADLINE_STATUSES)[number];

/** 기한이 이 날수 안으로 들어오면 '곧 마감'이고 대시보드 '확인할 일'에 띄운다 */
export const ADMIN_DEADLINE_SOON_DAYS = 30;

export interface AdminContentDeadlineDto {
  id: string;
  title: string;
  /** 기한(KST 날짜, YYYY-MM-DD). 날짜가 없는 일이면 null */
  dueDate: string | null;
  /** 화면에 보일 기한 — 날짜가 있으면 그 날짜, 없으면 '출시 전' 같은 글 */
  dueLabel: string;
  /** 오늘(KST)부터 기한까지 남은 날 수 — 기한이 지났으면 음수, 날짜가 없으면 null */
  daysLeft: number | null;
  status: AdminContentDeadlineStatus;
  /** 근거 문서 */
  source: string;
  /** 판정 근거나 덧붙일 말 */
  note: string | null;
}

export interface AdminContentDto {
  /** 오늘(KST, YYYY-MM-DD) */
  today: string;
  payments: AdminContentPaymentsDto;
  /** 판매 중인 상품(catalog.ts 차례, 출시 예정 제외) */
  products: AdminContentProductDto[];
  deadlines: AdminContentDeadlineDto[];
}
