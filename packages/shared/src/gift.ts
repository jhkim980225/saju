/**
 * 신년운세 선물하기 — 산 사람이 웹(그로블)에서 결제하면 선물 링크가 생기고, 링크를 받은 사람이 자기 사주로 받는다.
 * 요청 스키마와 응답 DTO. 문서: docs/features/gift.md
 */
import { z } from 'zod';

/** 받는 사람 호칭·보내는 사람 이름 최대 길이 */
export const GIFT_LABEL_MAX = 20;
/** 선물 메시지 최대 길이 */
export const GIFT_MESSAGE_MAX = 100;
/** 선물 링크로 받을 수 있는 기간(결제 확정부터) */
export const GIFT_TTL_DAYS = 90;

/** 줄바꿈·제어 문자를 빈칸으로 바꾸고 앞뒤 빈칸을 지운다 — 한 줄 문구로만 보여 준다 */
const oneLine = (max: number) =>
  z
    .string()
    .max(max * 2)
    .transform((s) => s.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s{2,}/g, ' ').trim())
    .refine((s) => [...s].length <= max, { message: `${max}자 이내로 입력해 주세요.` })
    .optional();

/** 주문 생성(POST /orders)의 선물 옵션 — 있으면 산 사람에게 지급하지 않고 결제 확정 때 선물을 만든다 */
export const giftOptionSchema = z.object({
  /** 받는 사람 호칭(예: 엄마) */
  recipientLabel: oneLine(GIFT_LABEL_MAX),
  /** 짧은 메시지 */
  message: oneLine(GIFT_MESSAGE_MAX),
  /** 받는 사람 화면에 보일 보내는 사람 이름 — 없으면 닉네임(이메일 앞부분과 같으면 보이지 않음) */
  senderLabel: oneLine(GIFT_LABEL_MAX),
});
export type GiftOptionDto = z.input<typeof giftOptionSchema>;

/** 선물 링크 토큰 — 32바이트 난수의 base64url(43자) */
export const giftTokenSchema = z.string().min(32).max(100).regex(/^[A-Za-z0-9_-]+$/, '선물 링크가 올바르지 않아요.');

export const giftLookupSchema = z.object({ token: giftTokenSchema });
export const giftRedeemSchema = z.object({ token: giftTokenSchema, profileId: z.string().min(1).max(64) });
export type GiftRedeemDto = z.input<typeof giftRedeemSchema>;

/** pending 대기 · redeemed 받음 · refunded 환불(무효) · expired 기간 지남(대기 중이던 선물) */
export type GiftStatus = 'pending' | 'redeemed' | 'refunded' | 'expired';

/** 선물 링크로 보는 공개 정보(POST /gifts/lookup) — 보낸 사람의 이메일·계정 정보는 넣지 않는다 */
export interface GiftPublicDto {
  productId: string;
  productName: string;
  /** 신년운세 연도 */
  year: number | null;
  senderLabel: string | null;
  recipientLabel: string | null;
  /** 받기 전이거나 받은 본인이 볼 때만 */
  message: string | null;
  status: GiftStatus;
  expiresAt: string;
  /** 지금 보는 사람이 이 선물을 받은 사람이면 받은 사주 ID(신년운세 화면으로 이어 가기) */
  redeemedProfileId: string | null;
  /** 지금 보는 사람이 산 사람인가 */
  mine: boolean;
}

/** 산 사람이 보는 선물(GET /gifts) */
export interface GiftDto {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  year: number | null;
  senderLabel: string | null;
  recipientLabel: string | null;
  message: string | null;
  status: GiftStatus;
  expiresAt: string;
  createdAt: string;
  redeemedAt: string | null;
  /** 링크를 한 번이라도 만들었는가 — 다시 만들면 전에 만든 링크는 열리지 않는다 */
  linkIssued: boolean;
}

/** 선물 링크 만들기(POST /gifts/:id/link) — 토큰 원문은 이 응답에만 있다(서버에는 해시만 남는다) */
export interface GiftLinkDto {
  giftId: string;
  token: string;
  /** 웹 주소(PUBLIC_WEB_URL + /gift/<토큰>) */
  url: string;
}

/** 선물 받기(POST /gifts/redeem) 결과 */
export interface GiftRedeemResultDto {
  giftId: string;
  profileId: string;
  year: number | null;
  /** 받은 권한 키(report:yearly:<프로필>:<연도>) */
  entitlements: string[];
}
