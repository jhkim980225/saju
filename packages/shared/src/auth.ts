/** 인증 — 가입·로그인·이메일 인증·비밀번호·소셜 로그인·내 정보 */
import { z } from 'zod';

/** 가입·인증·재설정 요청의 이메일 칸(로그인은 예전에 가입한 긴 주소도 받도록 따로 둔다) */
const emailField = z.email('올바른 이메일 주소를 입력해 주세요.').max(120);
/** 새로 정하는 비밀번호 칸 — 가입·재설정·변경이 같은 규칙을 쓴다 */
const newPasswordField = z.string().min(8, '비밀번호는 8자 이상이어야 해요.').max(72);

export const signupSchema = z.object({
  email: emailField,
  password: newPasswordField,
  nickname: z.string().trim().min(1).max(20).optional(),
  marketingConsent: z.boolean().optional(),
  /**
   * 이메일 인증을 마치고 받은 일회용 토큰(POST /auth/email/verify-code). 서버에 메일이 켜져 있으면(/config 의 auth.emailVerification) 필수이고,
   * 꺼져 있으면 보내지 않아도 된다
   */
  emailVerificationToken: z.string().min(16).max(256).optional(),
});
/** 게스트로 쓰던 데이터를 이어받으려면 게스트 토큰을 Authorization 헤더에 붙인 채 가입한다(본문에는 넣지 않는다) */
export type SignupDto = z.input<typeof signupSchema>;

export const loginSchema = z.object({
  email: z.email('올바른 이메일 주소를 입력해 주세요.').max(254),
  password: z.string().min(1, '비밀번호를 입력해 주세요.').max(200),
});
export type LoginDto = z.input<typeof loginSchema>;

export const guestSchema = z.object({ deviceId: z.string().min(8).max(128).optional() });
export const refreshSchema = z.object({ refreshToken: z.string().min(10).max(1024) });

/** 비밀번호 재설정 메일 요청 — 가입 여부와 관계없이 200 */
export const forgotPasswordSchema = z.object({ email: emailField });
export type ForgotPasswordDto = z.input<typeof forgotPasswordSchema>;

/** 가입 이메일 인증 — 인증번호 6자리 메일 받기 */
export const sendEmailCodeSchema = z.object({ email: emailField });
export type SendEmailCodeDto = z.input<typeof sendEmailCodeSchema>;
/** 인증번호를 보냈다 — expiresInSec 안에 입력하고, resendAfterSec 뒤에 다시 받을 수 있다 */
export interface SendEmailCodeResultDto {
  ok: true;
  expiresInSec: number;
  resendAfterSec: number;
}

/** 가입 이메일 인증 — 받은 인증번호 확인 */
export const verifyEmailCodeSchema = z.object({
  email: emailField,
  code: z.string().trim().regex(/^\d{6}$/, '인증번호 6자리 숫자를 입력해 주세요.'),
});
export type VerifyEmailCodeDto = z.input<typeof verifyEmailCodeSchema>;
/** 인증 완료 — 가입 요청(signupSchema.emailVerificationToken)에 넣는 일회용 토큰 */
export interface VerifyEmailCodeResultDto {
  emailVerificationToken: string;
  expiresInSec: number;
}

/** 메일 링크의 토큰으로 새 비밀번호 설정 (규칙은 signupSchema 와 같게 8자 이상) */
export const resetPasswordSchema = z.object({
  token: z.string().min(16).max(256),
  password: newPasswordField,
});
export type ResetPasswordDto = z.input<typeof resetPasswordSchema>;

/** 로그인 상태에서 비밀번호 변경 (이메일 계정만) */
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, '현재 비밀번호를 입력해 주세요.').max(200),
  newPassword: newPasswordField,
});
export type ChangePasswordDto = z.input<typeof changePasswordSchema>;

export const SOCIAL_PROVIDERS = ['kakao', 'naver', 'google', 'apple'] as const;
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];
export const SOCIAL_PROVIDER_LABEL: Record<SocialProvider, string> = { kakao: '카카오', naver: '네이버', google: '구글', apple: 'Apple' };

/**
 * 로그인 방법 하나 — 처음 가입한 방법(primary)과 마이에서 나중에 연결한 소셜 로그인.
 * 연결한 소셜 로그인으로 들어와도 같은 계정이 열린다(docs/features/auth.md 「계정 연결」)
 */
export interface LoginMethodDto {
  provider: 'email' | SocialProvider;
  /** 처음 가입한 방법 — 해제할 수 없다 */
  primary: boolean;
  /** 나중에 연결한 시각(ISO). 가입한 방법은 null */
  linkedAt: string | null;
}
export interface LoginMethodsDto {
  methods: LoginMethodDto[];
}
/** 소셜 로그인 409 의 details.reason — 같은 이메일의 계정이 이미 있음 / 그 소셜 계정을 다른 회원이 쓰고 있음 */
export type SocialConflictReason = 'EMAIL_REGISTERED' | 'IDENTITY_IN_USE';
export const oauthCallbackSchema = z.object({
  code: z.string().min(1).max(4096),
  state: z.string().max(512).optional(),
  redirectUri: z.string().url().max(2048).optional(),
  /** Apple 은 최초 로그인 시에만 이름을 전달 */
  name: z.string().max(100).optional(),
  idToken: z.string().max(8192).optional(),
});

export interface UserDto {
  id: string;
  email: string | null;
  nickname: string;
  provider: 'guest' | 'email' | SocialProvider | 'toss';
  role: 'user' | 'admin';
  credits: number;
  marketingConsent: boolean;
  /** 오늘의 운세 푸시 수신 여부(앱). 예전 서버 응답에는 없을 수 있다 */
  pushEnabled?: boolean;
  isPremium: boolean;
  premiumUntil: string | null;
  createdAt: string;
}

export interface AuthTokensDto {
  accessToken: string;
  refreshToken: string;
  /** access token 만료(초) */
  expiresIn: number;
  user: UserDto;
  /** 소셜 로그인 콜백만 — 이번 로그인으로 처음 가입했는지(게스트 전환 포함). 분석 전환(signup/login) 구분에 쓴다 */
  isNewUser?: boolean;
}

export const updateMeSchema = z.object({
  nickname: z.string().trim().min(1).max(20).optional(),
  marketingConsent: z.boolean().optional(),
  pushEnabled: z.boolean().optional(),
});
