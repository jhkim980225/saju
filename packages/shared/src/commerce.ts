/** 커머스 — 상품, 주문, 결제, 인앱결제, 환불 요청, 질문권 지갑 */
import { z } from 'zod';
import { idString } from './common.js';

export const PRODUCT_TYPES = ['one_time', 'credit_pack', 'subscription'] as const;
export type ProductType = (typeof PRODUCT_TYPES)[number];

export interface ProductDto {
  id: string;
  name: string;
  description: string;
  type: ProductType;
  /** 판매가(원). 가격은 고정이다 */
  price: number;
  /** 지급 질문권(AI 상담) 수 */
  credits: number;
  /** 지급 권한 템플릿 (report:lifetime, report:yearly:2027, ticket:compatibility …) */
  grants: string[];
  /** 대상 프로필이 필요한 상품인가 (리포트류) */
  requiresProfile: boolean;
  /** 궁합처럼 상대 프로필이 필요한가 */
  requiresPartner: boolean;
  /** 타로 상세 리딩처럼 특정 리딩에 적용되는가 */
  requiresReading: boolean;
  periodDays: number | null;
  perUserLimit: number | null;
  /** 이 사용자가 더 구매할 수 있는가 */
  purchasable: boolean;
  /** 웹 결제창으로 살 수 있는가. 링크형 결제사(그로블)가 설정돼 있는데 이 상품의 결제창만 연결되지 않았으면 false. 없으면 살 수 있는 것으로 본다 */
  webCheckout?: boolean;
  badge: string | null;
  comingSoon: boolean;
  iosProductId: string | null;
  androidProductId: string | null;
}

export const PAYMENT_PROVIDERS = ['mock', 'toss', 'portone', 'groble', 'iap_apple', 'iap_google', 'iap_toss'] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

/**
 * 환불 요청 사유 — 결제 내역의 '환불 요청'으로 받는 경우는 두 가지뿐이다(이용약관 제5조 ①·③).
 * 열어 본 콘텐츠·쓴 질문권은 요청할 수 없고, 콘텐츠 오류·표시와 다른 내용(제5조 ④)은 고객센터 이메일로 받는다.
 * 자유 글은 받지 않는다(운영 알림에 개인정보가 섞이지 않게)
 */
export const REFUND_REASONS = ['not_opened', 'duplicate'] as const;
export type RefundReason = (typeof REFUND_REASONS)[number];
export const REFUND_REASON_LABEL: Record<RefundReason, string> = {
  not_opened: '아직 열어 보지 않았어요',
  duplicate: '실수로 두 번 결제했어요',
};
/** 열어 보지 않은 콘텐츠를 환불 요청할 수 있는 기간(구매한 날부터, 이용약관 제5조 ①) */
export const REFUND_UNOPENED_DAYS = 7;
export const refundRequestSchema = z.object({ reason: z.enum(REFUND_REASONS) });

/** 사주 없이 먼저 결제한 주문에 사주를 정한다 */
export const pendingTargetAssignSchema = z.object({ profileId: idString });

export const orderCreateSchema = z.object({
  productId: idString,
  /** 단건 상품이 적용될 프로필(리포트 대상) */
  profileId: idString.optional(),
  partnerProfileId: idString.optional(),
  /** 타로 상세 리딩 대상 리딩 ID */
  readingId: idString.optional(),
  /**
   * 진행 중인 결제를 이어서 할 때 그 주문 ID — 서버가 같은 상품의 결제가 진행 중이라고 알려 주면(409 PAYMENT_IN_PROGRESS)
   * 사용자가 "결제하지 않았다"고 확인한 뒤 같은 주문으로 결제창을 다시 연다(새 주문을 만들지 않는다)
   */
  resumeOrderId: z.string().max(64).optional(),
});
export type OrderCreateDto = z.input<typeof orderCreateSchema>;

export type OrderStatus = 'pending' | 'paid' | 'failed' | 'canceled' | 'refunded';

export interface OrderDto {
  id: string;
  productId: string;
  orderName: string;
  amount: number;
  status: OrderStatus;
  provider: PaymentProvider;
  createdAt: string;
  paidAt: string | null;
  /** 고객이 결제 내역에서 환불을 요청한 시각(없으면 null). 환불이 끝나면 status 가 refunded 가 된다 */
  refundRequestedAt: string | null;
  /** 지금 이 주문으로 요청할 수 있는 환불 사유(없으면 빈 배열 — 버튼을 숨긴다). 목록(GET /orders)에서만 채우고 단건 조회는 빈 배열이다 */
  refundReasons: RefundReason[];
  /** 사주 없이 먼저 결제해 리포트 대상이 아직 정해지지 않은 주문 — 사주를 저장하거나 골라야 리포트가 열린다(POST /orders/pending-targets/assign) */
  needsProfile?: boolean;
}

/** 주문 생성 결과 — 클라이언트는 provider 에 맞는 결제창을 띄운다 */
export interface CheckoutDto {
  order: OrderDto;
  provider: PaymentProvider;
  /** 결제창 호출 파라미터 (provider 별) */
  checkout: {
    clientKey?: string;
    customerKey: string;
    orderId: string;
    orderName: string;
    amount: number;
    successUrl: string;
    failUrl: string;
    customerEmail?: string;
    customerName?: string;
    /** PortOne */
    storeId?: string;
    channelKey?: string;
    /** 그로블 — 이 주문의 결제 링크(?ref=주문 ID). 이동하면 결제는 웹훅으로 확정된다 */
    redirectUrl?: string;
  };
}

export const paymentConfirmSchema = z.object({
  provider: z.enum(PAYMENT_PROVIDERS),
  orderId: idString,
  amount: z.number().int().nonnegative(),
  /** 토스: paymentKey / 포트원: paymentId */
  paymentKey: z.string().max(200).optional(),
});
export type PaymentConfirmDto = z.input<typeof paymentConfirmSchema>;

export const iapVerifySchema = z.object({
  platform: z.enum(['ios', 'android']),
  productId: idString,
  /** iOS: transactionId / signedTransaction, Android: purchaseToken */
  receipt: z.string().min(1).max(32768),
  profileId: idString.optional(),
  readingId: idString.optional(),
});

/**
 * 앱 인앱결제 — 스토어 결제창을 띄우기 전 확인. 스토어는 결제 뒤에야 서버가 검증하므로,
 * 판매 중지·한도 초과·이미 가진 콘텐츠처럼 지급할 수 없는 구매는 결제 전에 여기서 막는다
 */
export const iapCheckSchema = iapVerifySchema.omit({ receipt: true });

/**
 * 인앱결제 검증 거절 응답(details) — 앱이 스토어 거래를 어떻게 마무리할지 알려 준다.
 * finish=true 면 지급하지 않은 채 거래를 끝낸다(다시 검증해도 같은 결과라 계속 재시도하지 않게).
 * finish=false 면 거래를 그대로 둔다(Google 은 3일 안에 확인하지 않은 구매를 자동 환불한다)
 */
export interface IapRejectDetails {
  reason: 'PER_USER_LIMIT' | 'ALREADY_OWNED' | 'NOT_FOR_SALE' | 'REVOKED';
  finish: boolean;
}

export interface PaymentResultDto {
  order: OrderDto;
  /** 결제 후 지급된 것 */
  granted: { credits: number; entitlements: string[]; premiumUntil: string | null };
  creditsBalance: number;
}

export interface WalletDto {
  credits: number;
  paidCredits: number;
  freeCredits: number;
  ledger: { id: string; delta: number; reason: string; source: 'paid' | 'free'; memo: string | null; balanceAfter: number; createdAt: string }[];
  entitlements: { key: string; expiresAt: string | null; createdAt: string }[];
}
