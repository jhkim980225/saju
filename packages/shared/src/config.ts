/** 공개 설정(서버 주도 UI) / 광고 / 푸시 */
import { z } from 'zod';
import type { SocialProvider } from './auth.js';
import type { PaymentProvider } from './commerce.js';

export interface PublicConfigDto {
  appName: string;
  paymentProvider: PaymentProvider;
  tossClientKey: string | null;
  portone: { storeId: string | null; channelKey: string | null };
  socialLogin: Record<SocialProvider, boolean>;
  /** emailVerification: 이메일 가입 때 인증번호 확인이 필요한가(서버에 메일이 켜져 있을 때만 true) */
  auth: { emailVerification: boolean };
  /** creditCost: AI 상담·꿈풀이 한 번에 쓰는 질문권 수(AI_CHAT_CREDIT_COST) — 잔액이 이보다 적으면 보상형 광고 카드를 보여 준다 */
  ai: { enabled: boolean; creditCost: number };
  /** 가입 즉시 주는 무상 질문권 수. 0 이거나 없으면 안내하지 않는다 */
  signupBonusCredits?: number;
  ads: { enabled: boolean; provider: 'adsense' | 'adfit' | 'admob' | 'none' };
  features: Record<string, boolean>;
  /** 고객 문의 주소 — 비밀번호 재설정 메일이 꺼져 있을 때 안내. 설정이 없으면 null */
  supportEmail: string | null;
  notices: { id: string; title: string; body: string }[];
}

export const pushRegisterSchema = z.object({
  token: z.string().min(10).max(4096),
  platform: z.enum(['web', 'ios', 'android']),
});
