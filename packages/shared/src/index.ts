/**
 * @saju/shared — 프론트엔드·백엔드·모바일 앱이 공유하는 API 계약.
 * 요청 바디는 zod 스키마로 정의해 서버 검증과 클라이언트 폼 검증에 함께 사용한다.
 */
import { z } from 'zod';
import { CHAT_COUNSELORS, type ChatCounselor } from './counselors.js';
import { COMPAT_LENSES, type CompatLens, PROFILE_RELATIONS, RELATION_LABEL_MAX, type ProfileRelation } from './profile';
import type {
  CompatibilityResult,
  DaeunInfo,
  FortuneEvaluation,
  FortuneScores,
  MonthLuck,
  SajuChart,
  YearLuck,
} from '@saju/core';

export const API_VERSION = 'v1';

/** 서버가 만든 ID(UUIDv7·상품 ID 등)를 받는 칸 — 길이 제한이 없으면 큰 값이 주문 metadata 등에 그대로 저장돼 저장 공간을 고갈시킬 수 있다(보안 점검 2026-11-30) */
export const idString = z.string().max(64);

// ---------------------------------------------------------------------------
// 공통
// ---------------------------------------------------------------------------

export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export const ERROR_CODES = {
  VALIDATION: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  PAYMENT_REQUIRED: 'PAYMENT_REQUIRED',
  INSUFFICIENT_CREDITS: 'INSUFFICIENT_CREDITS',
  NOT_CONFIGURED: 'NOT_CONFIGURED',
  PAYMENT_FAILED: 'PAYMENT_FAILED',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL: 'INTERNAL_ERROR',
} as const;

// ---------------------------------------------------------------------------
// 출생 정보
// ---------------------------------------------------------------------------

export const birthInputSchema = z.object({
  calendar: z.enum(['solar', 'lunar']),
  year: z.number().int().min(1900).max(2100),
  month: z.number().int().min(1).max(12),
  day: z.number().int().min(1).max(31),
  isLeapMonth: z.boolean().optional().default(false),
  hour: z.number().int().min(0).max(23).nullable().optional(),
  minute: z.number().int().min(0).max(59).nullable().optional(),
  gender: z.enum(['male', 'female']),
  timeZone: z.string().min(1).max(64).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  timeCorrection: z.enum(['lmt', 'trueSolar', 'clock']).optional(),
  ziHourRule: z.enum(['nextDay', 'midnight']).optional(),
});
export type BirthInputDto = z.input<typeof birthInputSchema>;

export { COMPAT_LENSES, COMPAT_LENS_LABEL, compatLensOf, type CompatLens } from './profile';
export { PROFILE_RELATIONS, RELATION_LABEL, RELATION_LABEL_MAX, SELECTABLE_RELATIONS, relationText, type ProfileRelation } from './profile';
export { kstYear, targetFortuneYear } from './fortuneYear';

const profileFields = {
  name: z.string().trim().min(1, '이름을 입력해 주세요.').max(20, '이름은 20자 이내로 입력해 주세요.'),
  relation: z.enum(PROFILE_RELATIONS),
  /** 관계를 '직접 입력'(other)으로 골랐을 때 적은 이름. 다른 관계면 서버가 비운다 */
  relationLabel: z.string().trim().max(RELATION_LABEL_MAX, `관계는 ${RELATION_LABEL_MAX}자 이내로 입력해 주세요.`).nullable().optional(),
  birth: birthInputSchema,
  cityName: z.string().max(40).optional(),
  isPrimary: z.boolean().optional(),
};
export const profileCreateSchema = z.object({ ...profileFields, relation: profileFields.relation.default('self') });
export type ProfileCreateDto = z.input<typeof profileCreateSchema>;
/** 수정은 보낸 필드만 바꾼다 — 기본값이 있는 생성 스키마를 partial() 하면 zod 4 는 빠진 관계에도 'self' 를 넣는다 */
export const profileUpdateSchema = z.object(profileFields).partial();
export type ProfileUpdateDto = z.input<typeof profileUpdateSchema>;

export interface ProfileDto {
  id: string;
  name: string;
  relation: ProfileRelation;
  /** 직접 입력한 관계 이름(relation 이 other 일 때만) */
  relationLabel: string | null;
  birth: Required<Pick<BirthInputDto, 'calendar' | 'year' | 'month' | 'day' | 'gender'>> & {
    isLeapMonth: boolean;
    hour: number | null;
    minute: number | null;
    timeZone: string;
    longitude: number;
    timeCorrection: 'lmt' | 'trueSolar' | 'clock';
    ziHourRule: 'nextDay' | 'midnight';
  };
  cityName: string | null;
  isPrimary: boolean;
  /** 일주 한자 (목록 표시용) */
  dayPillar: string;
  zodiac: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// 인증
// ---------------------------------------------------------------------------

export const signupSchema = z.object({
  email: z.email('올바른 이메일 주소를 입력해 주세요.').max(120),
  password: z.string().min(8, '비밀번호는 8자 이상이어야 해요.').max(72),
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
export const forgotPasswordSchema = z.object({ email: z.email('올바른 이메일 주소를 입력해 주세요.').max(120) });
export type ForgotPasswordDto = z.input<typeof forgotPasswordSchema>;

/** 가입 이메일 인증 — 인증번호 6자리 메일 받기 */
export const sendEmailCodeSchema = z.object({ email: z.email('올바른 이메일 주소를 입력해 주세요.').max(120) });
export type SendEmailCodeDto = z.input<typeof sendEmailCodeSchema>;
/** 인증번호를 보냈다 — expiresInSec 안에 입력하고, resendAfterSec 뒤에 다시 받을 수 있다 */
export interface SendEmailCodeResultDto {
  ok: true;
  expiresInSec: number;
  resendAfterSec: number;
}

/** 가입 이메일 인증 — 받은 인증번호 확인 */
export const verifyEmailCodeSchema = z.object({
  email: z.email('올바른 이메일 주소를 입력해 주세요.').max(120),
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
  password: z.string().min(8, '비밀번호는 8자 이상이어야 해요.').max(72),
});
export type ResetPasswordDto = z.input<typeof resetPasswordSchema>;

/** 로그인 상태에서 비밀번호 변경 (이메일 계정만) */
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, '현재 비밀번호를 입력해 주세요.').max(200),
  newPassword: z.string().min(8, '비밀번호는 8자 이상이어야 해요.').max(72),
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

// ---------------------------------------------------------------------------
// 사주 / 해석
// ---------------------------------------------------------------------------

export type { SajuChart, FortuneEvaluation, FortuneScores, CompatibilityResult, DaeunInfo, YearLuck, MonthLuck };

export const chartRequestSchema = z.object({
  birth: birthInputSchema.optional(),
  profileId: idString.optional(),
  /** 풀이에서 부를 이름(비회원 입력용). profileId 로 볼 때는 프로필 이름을 쓴다 */
  name: z.string().max(20).optional(),
}).refine((v) => v.birth || v.profileId, { message: 'birth 또는 profileId 가 필요합니다.' });
export type ChartRequestDto = z.input<typeof chartRequestSchema>;

/** 해석 섹션 — 무료/유료 공통 포맷 */
export interface ReadingSection {
  key: string;
  title: string;
  /** 한 줄 요약 */
  summary: string;
  /** 본문 문단 */
  paragraphs: string[];
  /** 키워드 칩 */
  keywords?: string[];
  /** 0~100 점수(있으면 게이지 표시) */
  score?: number;
  /** 유료 잠금 여부 — true 면 paragraphs 는 미리보기 1문단만 제공 */
  locked?: boolean;
  /** 잠금 해제에 필요한 상품 */
  unlockProductId?: string;
  /** 바로 해 볼 수 있는 일 — 본문 뒤 목록으로 보여 준다 */
  tips?: string[];
  /** 사주 근거 한 줄(용어 포함) — 화면에서는 '사주로 보면'으로 접어 둔다 */
  basis?: string;
  /** 잠금 카드에 보여 줄 '이어서 읽을 수 있는 내용' — 없으면 화면 기본 목차 */
  toc?: string[];
  /** 리포트 맨 앞 '한눈에 보기' — 사주를 몰라도 10초 안에 알 수 있게 한 줄씩(라벨 + 내용) */
  points?: { label: string; text: string }[];
}

/**
 * 십성을 처음 보는 사람용 짧은 말 — 대운 타임라인 칸, 리포트 제목 등에 용어 대신 쓴다.
 * 키는 엔진의 십성 이름(비견~정인)이다.
 */
export const TEN_GOD_PLAIN_LABEL: Record<string, string> = {
  비견: '자립·독립',
  겁재: '경쟁·도전',
  식신: '재능·여유',
  상관: '표현·변화',
  편재: '사업·재물',
  정재: '성실·저축',
  편관: '시험·단련',
  정관: '인정·책임',
  편인: '탐구·직관',
  정인: '배움·도움',
};

/** 운의 등급을 생활어로 — 엔진 등급(great~bad) 기준 */
export const GRADE_PLAIN_LABEL: Record<'great' | 'good' | 'normal' | 'caution' | 'bad', string> = {
  great: '아주 좋음',
  good: '좋음',
  normal: '보통',
  caution: '조심',
  bad: '쉬어 갈 때',
};

export interface ReadingDto {
  chart: SajuChart;
  headline: string;
  /** 일주 별칭(예: '바위 위의 소나무') */
  dayPillarTitle: string;
  /** 결과 맨 위 '한눈에 보는 나' — 사주를 몰라도 10초 안에 알 수 있게 한 줄씩 */
  keyPoints?: { label: string; text: string }[];
  /**
   * 일간과 천간합(甲己·乙庚·丙辛·丁壬·戊癸)을 이루는 천간 — 결과 화면 '서로 끌리는 상대' 그림 카드용.
   * gender 는 그림 속 인물의 성별(사용자와 반대)이다. 달달사주 자체 표현이며 배우자성 판단과는 다르다.
   */
  idealMatch?: { stemIndex: number; name: string; title: string; summary: string; gender: 'male' | 'female' };
  sections: ReadingSection[];
  generator: 'rule' | 'ai';
  disclaimer: string;
}

export interface DailyFortuneDto {
  date: string;
  profileId: string | null;
  dayPillar: { hanja: string; hangul: string };
  evaluation: FortuneEvaluation;
  gradeLabel: string;
  headline: string;
  message: string;
  categories: { key: keyof FortuneScores; label: string; score: number; message: string }[];
  advice: string;
  lucky: { color: string; number: number; direction: string; item: string; time: string };
  /** 오늘의 한마디(공유 카드용) */
  shareText: string;
  /** 맨 위 '한눈에 보는 오늘' — 잘 풀리는 일·조심할 일·해 볼 일 */
  keyPoints?: { label: string; text: string }[];
  /** '오늘이 이런 이유' — 쉬운 말 문단 */
  why?: string[];
  /** 사주 근거(용어 포함) — '사주로 보면'으로 접어 둔다 */
  basis?: string;
  /** 오늘 들어오는 기운 — 원국 글자의 오행 수(base)에 오늘 일진 두 글자(today)를 더해 십성 다섯 묶음으로 보여 준다 */
  energy?: DailyEnergyDto;
  /** 오늘의 실천 — '1분 실천'·'오늘의 마음가짐' 같은 짧은 항목 */
  tips?: { label: string; text: string }[];
  /** 오늘 뭐 먹지 — 오늘의 행운 오행에 맞춘 점심·저녁(전통 오행 배속을 쓴 달달사주 기준) */
  meals?: { label: string; menu: string; reason: string }[];
  /** 오늘 가 보면 좋은 곳 */
  spot?: { place: string; reason: string };
  /** 오늘 도움이 되는 사람 */
  helper?: { who: string; reason: string };
  /** 마지막 한마디 — 하루를 정리하는 문단 */
  closing?: string;
}

export type TenGodGroupKey = '비겁' | '식상' | '재성' | '관성' | '인성';
export interface DailyEnergyDto {
  /** 예: '오늘은 재물 기운이 가장 크게 들어와요' */
  headline: string;
  /** 다섯 묶음(비겁·식상·재성·관성·인성 순서) */
  groups: {
    key: TenGodGroupKey;
    /** 쉬운 이름(예: '재물', '나의 힘', '표현과 활동', '일과 책임', '배움과 도움') */
    label: string;
    element: 'wood' | 'fire' | 'earth' | 'metal' | 'water';
    /** 원국에 있는 이 오행 글자 수 */
    base: number;
    /** 오늘 일진에서 더해지는 글자 수(0~2) */
    today: number;
  }[];
}

/** 이달의 흐름 — 볼 수 있는 달은 이번 달(KST) 앞뒤로 이만큼(지난달~다음 달) */
export const FORTUNE_MONTH_SPAN = 1;

/** 이달의 흐름(POST /fortune/month) — 저장한 사주(profileId, 로그인 필요) 또는 비회원 생년월일(birth) */
export const fortuneMonthRequestSchema = z
  .object({
    profileId: idString.optional(),
    birth: birthInputSchema.optional(),
    year: z.number().int().min(1900).max(2100),
    month: z.number().int().min(1).max(12),
  })
  .refine((v) => Boolean(v.profileId || v.birth), { message: '사주 정보가 필요해요.' });
export type FortuneMonthRequestDto = z.input<typeof fortuneMonthRequestSchema>;

/** 이달의 흐름 하루 칸 — 같은 날의 GET·POST /fortune/daily 와 같은 값 */
export interface FortuneMonthDayDto {
  date: string;
  score: number;
  grade: FortuneEvaluation['grade'];
  gradeLabel: string;
  headline: string;
}

export interface FortuneMonthDto {
  year: number;
  month: number;
  profileId: string | null;
  days: FortuneMonthDayDto[];
}

export const yearlyRequestSchema = z.object({
  profileId: idString,
  year: z.number().int().min(1900).max(2100),
});

export interface YearlyFortuneDto {
  year: number;
  yearPillar: { hanja: string; hangul: string };
  evaluation: FortuneEvaluation;
  headline: string;
  sections: ReadingSection[];
  months: { order: number; label: string; ganzhi: string; score: number; summary: string; locked: boolean }[];
  locked: boolean;
  /** '붉은 양의 해' 처럼 그해를 부르는 쉬운 이름 */
  yearName?: string;
  /** '좋은 해' 같은 쉬운 등급 */
  gradeLabel?: string;
  /** 맨 위 '한눈에 보는 ○○년' */
  keyPoints?: { label: string; text: string }[];
}

export const compatibilityRequestSchema = z.object({
  profileIdA: idString.optional(),
  birthA: birthInputSchema.optional(),
  nameA: z.string().max(20).optional(),
  profileIdB: idString.optional(),
  birthB: birthInputSchema.optional(),
  nameB: z.string().max(20).optional(),
  /** 관계 유형 — 없으면 상대 사주의 관계에서 정한다(정할 수 없으면 연인·부부) */
  lens: z.enum(COMPAT_LENSES).optional(),
}).refine((v) => (v.profileIdA || v.birthA) && (v.profileIdB || v.birthB), { message: '두 사람의 정보가 모두 필요합니다.' });
export type CompatibilityRequestDto = z.input<typeof compatibilityRequestSchema>;

export interface CompatibilityDto {
  a: { name: string; dayPillar: string; zodiac: string; chart: SajuChart };
  b: { name: string; dayPillar: string; zodiac: string; chart: SajuChart };
  result: CompatibilityResult;
  gradeLabel: string;
  headline: string;
  sections: ReadingSection[];
  /** 상세 궁합(사주 궁합 리포트) 섹션이 잠겨 있는가 */
  locked: boolean;
  /** 이 풀이에 쓴 관계 유형 */
  lens: CompatLens;
}

export interface ManseDto {
  date: string;
  lunar: { year: number; month: number; day: number; isLeapMonth: boolean } | null;
  yearPillar: string;
  monthPillar: string;
  dayPillar: string;
  solarTerms: { name: string; at: string }[];
}

// ---------------------------------------------------------------------------
// 리포트 (유료)
// ---------------------------------------------------------------------------

/** love · career_wealth — 프로필 하나에 대한 주제별 리포트(연애·결혼운 · 재물·직업운) */
export const REPORT_TYPES = ['lifetime', 'yearly', 'compatibility', 'love', 'career_wealth'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export const reportCreateSchema = z.object({
  type: z.enum(REPORT_TYPES),
  profileId: idString,
  partnerProfileId: idString.optional(),
  year: z.number().int().min(1900).max(2100).optional(),
});
export type ReportCreateDto = z.input<typeof reportCreateSchema>;

/**
 * 리포트 본문 상태
 * - polishing: 규칙 기반 본문을 먼저 저장해 바로 보여 주고, AI 가 뒤에서 문장을 다듬는 중(끝나면 같은 ID 의 본문이 바뀐다)
 * - ready: 최종본 (AI 로 다듬었거나, AI 를 쓰지 않는/실패한 경우 규칙 기반)
 */
export type ReportStatus = 'polishing' | 'ready';

export interface ReportDto {
  id: string;
  type: ReportType;
  title: string;
  profileId: string;
  partnerProfileId: string | null;
  year: number | null;
  sections: ReadingSection[];
  generator: 'rule' | 'ai';
  status: ReportStatus;
  /** AI 다듬기 진행 — 덩어리(약 3,500자) 단위. 다듬는 중이 아니면 null */
  progress: { done: number; total: number } | null;
  createdAt: string;
}

/**
 * GET /saju/sample-report — 평생 사주분석서 견본. 예시 사주 하나로 만든 규칙 기반 본문 전체(로그인 불필요).
 * 사기 전에 어떤 문서를 받게 되는지 보여 주려는 것이며, 실제 리포트와 같은 함수(buildSajuAnalysis)로 만든다.
 */
export interface SampleReportDto {
  title: string;
  /** 예시 사주 설명 — 어느 날 몇 시에 태어난 사람의 사주인지 */
  subject: string;
  sections: ReadingSection[];
  chart: SajuChart;
}

/** GET /reports/:id/progress — 다듬는 동안 본문 없이 진행 상황만 폴링한다 */
export type ReportProgressDto = Pick<ReportDto, 'status' | 'progress'>;

export interface ReportSummaryDto {
  id: string;
  type: ReportType;
  title: string;
  profileName: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// AI 상담
// ---------------------------------------------------------------------------

/**
 * 요청 ID — 앱이 보낼 때마다 새로 만든다(crypto.randomUUID). 같은 요청이 두 번 도착해도(응답 유실 뒤 재시도·두 번 누름)
 * 서버가 질문권을 한 번만 차감하도록 알아보는 표시다
 */
export const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
export const requestIdSchema = z.string().regex(REQUEST_ID_PATTERN, '요청 ID 형식이 올바르지 않아요.');

/**
 * 상담 맞춤 정보 — 대화방 안의 짧은 질문(요즘 곁에 있는 사람·하는 일·가장 궁금한 것)으로 받는다.
 * 서버에 따로 저장하지 않고, 화면이 이 기기에 프로필마다 저장해 두었다가 질문할 때 함께 보낸다. 'private' 은 '말하고 싶지 않아요'.
 */
export const CHAT_CONTEXT_OPTIONS = {
  love: ['married', 'dating', 'crush', 'single', 'private'],
  work: ['employee', 'business', 'student', 'jobseeking', 'resting', 'private'],
  focus: ['love', 'work', 'money', 'health', 'relationship', 'private'],
} as const;
export const CHAT_CONTEXT_LABEL = {
  love: { married: '배우자가 있어요', dating: '만나는 사람이 있어요', crush: '마음 가는 사람이 있어요', single: '지금은 혼자예요', private: '말하고 싶지 않아요' },
  work: { employee: '회사에 다녀요', business: '내 일을 하고 있어요', student: '공부하고 있어요', jobseeking: '일을 찾고 있어요', resting: '잠시 쉬고 있어요', private: '말하고 싶지 않아요' },
  focus: { love: '연애·결혼', work: '일·진로', money: '돈·재물', health: '건강·컨디션', relationship: '사람 관계', private: '말하고 싶지 않아요' },
} as const;
export const chatContextSchema = z.object({
  love: z.enum(CHAT_CONTEXT_OPTIONS.love).optional(),
  work: z.enum(CHAT_CONTEXT_OPTIONS.work).optional(),
  focus: z.enum(CHAT_CONTEXT_OPTIONS.focus).optional(),
});
export type ChatContextDto = z.infer<typeof chatContextSchema>;

/**
 * 매일 저녁 질문권(docs/features/ask.md 「매일 저녁 질문권」) — 매일 20:00 KST 에 회원에게 주는 무상 질문권 수.
 * 예전의 '오늘의 무료 질문'(회원이 하루 1번 질문권 없이 묻기)을 2026-12-15 에 이것으로 바꿨다
 */
export const DAILY_TICKET_CREDITS = 1;
/** 매일 저녁 질문권을 받을 수 있는 무상 질문권 잔액 상한 — 무상 잔액이 이 수보다 적은 회원에게만 준다(유상 잔액은 세지 않는다) */
export const DAILY_TICKET_FREE_CAP = 2;

export * from './counselors.js';

/**
 * 대화방에 들어온 경로(관리자 상담 화면이 센다, docs/features/ask.md) — list 상담사 목록, today 오늘의 운세 카드, draw 첫 화면 운세 뽑기 결과.
 * 화면이 알 때만 보내고, 모르면(주소로 바로 들어옴·다른 화면에서 돌아옴) 보내지 않는다
 */
export const CHAT_SOURCES = ['list', 'today', 'draw'] as const;
export type ChatSource = (typeof CHAT_SOURCES)[number];

export const chatSendSchema = z.object({
  profileId: idString,
  /** 답할 상담사(선택, 없으면 진) — packages/shared/src/counselors.ts */
  counselor: z.enum(CHAT_COUNSELORS).optional(),
  message: z.string().trim().min(1).max(500),
  requestId: requestIdSchema.optional(),
  /** 상담 맞춤 정보(선택) — AI 와 규칙 기반 답변이 참고한다 */
  context: chatContextSchema.optional(),
  /** 들어온 경로(선택) — 질문 기록에만 남기고 답에는 쓰지 않는다 */
  source: z.enum(CHAT_SOURCES).optional(),
});
export interface ChatMessageDto {
  id: string;
  role: 'user' | 'assistant';
  /** 이 메시지가 속한 대화방의 상담사 */
  counselor: ChatCounselor;
  content: string;
  createdAt: string;
}
/** 상담사별 대화방 목록 한 줄 — GET /chat/rooms?profileId */
export interface ChatRoomDto {
  counselor: ChatCounselor;
  /** 마지막 메시지(앞 80자), 대화가 없으면 null */
  lastMessage: string | null;
  lastAt: string | null;
}

export interface ChatReplyDto {
  reply: ChatMessageDto;
  creditsLeft: number;
  generator: 'rule' | 'ai';
}

// ---------------------------------------------------------------------------
// 커머스 — 상품 / 주문 / 결제 / 크레딧
// ---------------------------------------------------------------------------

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
export * from './compatInvite.js';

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

// ---------------------------------------------------------------------------
// 출석 체크 (docs/features/attendance.md)
// ---------------------------------------------------------------------------

/** 연속 출석 보상 주기(일) — 이 날수만큼 이어서 출석한 날에 무상 질문권을 준다 */
export const ATTENDANCE_CYCLE_DAYS = 7;
/** 한 주기를 채웠을 때 주는 무상 질문권 수 */
export const ATTENDANCE_REWARD_CREDITS = 1;

/** POST /attendance/check 응답 — 같은 날 다시 불러도 같은 출석을 돌려준다(firstCheckToday 만 false) */
export interface AttendanceDto {
  /** 출석한 KST 날짜 'YYYY-MM-DD' */
  date: string;
  /** 연속 출석 일수(오늘 포함) */
  streak: number;
  /** 이번 주기에서 오늘이 몇째 날인지(1~ATTENDANCE_CYCLE_DAYS) */
  cycleDay: number;
  cycleDays: number;
  /** 주기를 채우면 받는 질문권 수 */
  rewardCredits: number;
  /** 오늘 출석으로 받은 질문권 수(0이면 받지 않음) */
  rewardedToday: number;
  /** 주기를 채웠지만 이번 달 지급 상한에 걸려 주지 않았으면 'MONTHLY_CAP' */
  rewardSkipped: 'MONTHLY_CAP' | null;
  /** 이번 요청이 오늘의 첫 출석인가 — 지급 안내(토스트)는 이때만 띄운다 */
  firstCheckToday: boolean;
  /** 현재 질문권 잔액 */
  credits: number;
}

// ---------------------------------------------------------------------------
// 타로
// ---------------------------------------------------------------------------

/** 주제 — 홈 타일 순서. spread 는 이 주제로 뽑을 때 쓰는 펼침 방식 */
export const TAROT_TOPICS = {
  love: { label: '연애', title: '우리 관계, 지금 어디쯤일까요?', spread: 'three' },
  feelings: { label: '속마음', title: '그 사람은 어떤 마음일까요?', spread: 'feelings5' },
  reunion: { label: '재회', title: '지난 관계, 다시 이어질 수 있을까요?', spread: 'reunion5' },
  career: { label: '일·진로', title: '이 길로 가도 괜찮을까요?', spread: 'three' },
  money: { label: '돈', title: '돈의 흐름, 어떻게 챙길까요?', spread: 'three' },
  relation: { label: '관계', title: '사람 사이, 어떻게 풀어 볼까요?', spread: 'three' },
  self: { label: '나', title: '요즘 내 마음은 어디에 있을까요?', spread: 'three' },
  // ── 2차: 펼침 방식이 곧 주제 (타로 홈의 '펼침 방식으로 고르기') ──
  yesno: { label: '예·아니오', title: '할까, 말까 고민될 때', spread: 'yesno' },
  choice: { label: '양자택일', title: '둘 중 무엇을 고를까요?', spread: 'choice' },
  compat: { label: '궁합', title: '두 사람, 어떻게 어울릴까요?', spread: 'compat' },
  celtic: { label: '켈틱 크로스', title: '한 가지 고민을 깊고 넓게', spread: 'celtic' },
} as const;
export type TarotTopic = keyof typeof TAROT_TOPICS;
export const TAROT_TOPIC_KEYS = Object.keys(TAROT_TOPICS) as TarotTopic[];

export interface TarotPositionDef {
  key: string;
  label: string;
  hint: string;
}

/** 펼침 방식 — freeCards: 무료로 자리별 풀이까지 보여 주는 앞쪽 카드 수 */
export const TAROT_SPREADS = {
  daily: {
    name: '오늘의 카드',
    cards: 1,
    freeCards: 1,
    productId: null,
    positions: [{ key: 'today', label: '오늘의 메시지', hint: '오늘 마음에 두면 좋은 한 가지' }],
  },
  three: {
    name: '질문 리딩 3장',
    cards: 3,
    freeCards: 0,
    productId: 'tarot_question_3',
    positions: [
      { key: 'situation', label: '지금 상황', hint: '지금 가장 크게 작용하는 것' },
      { key: 'flow', label: '흐름', hint: '이대로 갈 때 이어지기 쉬운 방향' },
      { key: 'advice', label: '조언', hint: '지금 해 볼 수 있는 한 가지' },
    ],
  },
  feelings5: {
    name: '연애 속마음 5장',
    cards: 5,
    freeCards: 1,
    productId: 'tarot_love_5',
    positions: [
      { key: 'me', label: '나의 마음', hint: '이 관계에서 내가 느끼는 것' },
      { key: 'outer', label: '겉으로 보이는 마음', hint: '말과 행동으로 드러나는 것' },
      { key: 'inner', label: '안에 있는 마음', hint: '쉽게 드러내지 않는 생각' },
      { key: 'between', label: '둘 사이의 흐름', hint: '두 사람 사이의 분위기' },
      { key: 'help', label: '도움이 되는 것', hint: '관계를 위해 해 볼 수 있는 일' },
    ],
  },
  reunion5: {
    name: '재회 5장',
    cards: 5,
    freeCards: 1,
    productId: 'tarot_love_5',
    positions: [
      { key: 'why', label: '멀어진 이유', hint: '관계가 어긋난 흐름' },
      { key: 'me', label: '지금 나의 마음', hint: '아직 남아 있는 감정' },
      { key: 'them', label: '상대 쪽 흐름', hint: '상대에게서 보이는 신호' },
      { key: 'ahead', label: '앞으로의 흐름', hint: '지금 그대로 갈 때 이어지기 쉬운 방향' },
      { key: 'need', label: '나에게 필요한 것', hint: '다시 다가가든 놓아주든, 먼저 챙길 것' },
    ],
  },
  // ── 2차 펼침 방식 (docs/research/06-tarot-ux-copy.md §8.2·§8.4) ──
  /** 예·아니오 — 무료(하루 TAROT_YESNO_DAILY_FREE 회). 기울기는 카드·방향별 표(content yesNo)로 정한다 */
  yesno: {
    name: '예·아니오 한 장',
    cards: 1,
    freeCards: 1,
    productId: null,
    positions: [{ key: 'lean', label: '기울기', hint: '지금 흐름이 향하는 쪽' }],
  },
  /** 양자택일 — 선택지 A·B 를 나란히 비교한다. 어느 한쪽을 정답으로 표시하지 않는다 */
  choice: {
    name: '양자택일 3장',
    cards: 3,
    freeCards: 1,
    productId: 'tarot_choice_3',
    positions: [
      { key: 'now', label: '지금의 나', hint: '고민하는 나의 상태' },
      { key: 'optionA', label: 'A를 고르면', hint: 'A 쪽의 흐름' },
      { key: 'optionB', label: 'B를 고르면', hint: 'B 쪽의 흐름' },
    ],
  },
  /** 궁합 타로 — 저장된 두 사람의 원국으로 사주 근거를 함께 읽는다 */
  compat: {
    name: '궁합 타로 5장',
    cards: 5,
    freeCards: 1,
    productId: 'tarot_compat_5',
    positions: [
      { key: 'me', label: '나의 마음', hint: '이 관계에서 내가 느끼는 것' },
      { key: 'partner', label: '상대의 마음', hint: '상대가 이 관계에서 느끼는 것' },
      { key: 'bond', label: '서로 끌리는 점', hint: '두 사람을 이어 주는 것' },
      { key: 'friction', label: '조율할 점', hint: '부딪히기 쉬운 지점' },
      { key: 'together', label: '함께 챙길 것', hint: '관계를 위해 둘이 해 볼 수 있는 일' },
    ],
  },
  /** 켈틱 크로스 — 고전 10자리. 2번(가로막는 것)은 1번 위에 90° 돌려 놓는다 */
  celtic: {
    name: '켈틱 크로스 10장',
    cards: 10,
    freeCards: 0,
    productId: 'tarot_celtic_10',
    positions: [
      { key: 'present', label: '지금 상황', hint: '고민의 중심' },
      { key: 'cross', label: '가로막는 것', hint: '중심을 가로지르는 힘' },
      { key: 'root', label: '바탕', hint: '상황의 바탕이 된 일' },
      { key: 'past', label: '지나가는 것', hint: '가까운 과거' },
      { key: 'goal', label: '바라는 것', hint: '의식하고 있는 목표' },
      { key: 'near', label: '다가오는 것', hint: '가까운 앞날의 흐름' },
      { key: 'attitude', label: '나의 태도', hint: '내가 상황을 대하는 방식' },
      { key: 'surroundings', label: '주변', hint: '주변 사람과 환경' },
      { key: 'hopes', label: '바람과 걱정', hint: '마음속 기대와 두려움' },
      { key: 'outcome', label: '흐름의 방향', hint: '이대로 갈 때 이어지기 쉬운 결과' },
    ],
  },
} as const satisfies Record<string, { name: string; cards: number; freeCards: number; productId: string | null; positions: readonly TarotPositionDef[] }>;
export type TarotSpread = keyof typeof TAROT_SPREADS;
/** 사용자가 직접 뽑는 펼침 방식 (오늘의 카드 제외) */
export const TAROT_DRAW_SPREADS = ['three', 'feelings5', 'reunion5', 'yesno', 'choice', 'compat', 'celtic'] as const;
export type TarotDrawSpread = (typeof TAROT_DRAW_SPREADS)[number];
/** 펼침 방식이 곧 주제인 2차 스프레드 — 타로 홈에서 주제 타일과 따로 보여 준다 */
export const TAROT_SPREAD_TOPICS = ['yesno', 'choice', 'compat', 'celtic'] as const satisfies readonly TarotTopic[];
export const TAROT_DECK_SIZE = 78;
export const TAROT_QUESTION_MAX = 80;
/** 양자택일 선택지 글자 수 */
export const TAROT_OPTION_MAX = 20;
/** 예·아니오 무료 횟수 (KST 하루 기준, 같은 질문 다시 열기는 횟수에 넣지 않는다) */
export const TAROT_YESNO_DAILY_FREE = 1;

const tarotQuestion = z.string().trim().max(TAROT_QUESTION_MAX).optional();
const tarotOption = z.string().trim().min(1).max(TAROT_OPTION_MAX).optional();

export const tarotShuffleSchema = z.object({
  spread: z.enum(TAROT_DRAW_SPREADS),
  topic: z.enum(TAROT_TOPIC_KEYS as [TarotTopic, ...TarotTopic[]]),
  question: tarotQuestion,
  /** 양자택일 선택지 A·B (choice 에서 필수) */
  optionA: tarotOption,
  optionB: tarotOption,
  /** 궁합 타로에서 함께 볼 상대 프로필 (compat 에서 필수) */
  partnerProfileId: idString.optional(),
});
export type TarotShuffleDto = z.input<typeof tarotShuffleSchema>;

export const tarotDrawSchema = tarotShuffleSchema.extend({
  deckToken: z.string().min(10).max(200),
  /** 뒤집힌 78장 중 고른 자리(0~77), 펼침 순서대로 */
  picks: z.array(z.number().int().min(0).max(TAROT_DECK_SIZE - 1)).min(1).max(10),
  /** 사주 결합 해석에 쓸 프로필 */
  profileId: idString.optional(),
});
export type TarotDrawDto = z.input<typeof tarotDrawSchema>;

export interface TarotShuffleResultDto {
  deckToken: string;
  deckSize: number;
  expiresAt: string;
  /** 오늘 같은 질문으로 이미 뽑은 리딩 — 있으면 다시 뽑지 않고 그 결과로 안내 */
  existingReadingId: string | null;
}

export interface TarotCardDto {
  id: string;
  /** 덱 인덱스 0~77 */
  index: number;
  nameKo: string;
  nameEn: string;
  arcana: 'major' | 'minor';
  suit: 'wands' | 'cups' | 'swords' | 'pentacles' | null;
  number: number;
  orientation: 'upright' | 'reversed';
  /** 카드 그림 경로 (웹 public 기준) */
  image: string;
  /** 그림 설명 — 대체 텍스트 */
  imagery: string;
  keywords: string[];
  /** 전통적인 카드 뜻 한 줄 */
  meaning: string;
  /** 달달사주 방식의 오행 연결 */
  element: 'wood' | 'fire' | 'earth' | 'metal' | 'water';
  yesNo: 'yes' | 'no' | 'maybe';
}

export interface TarotPlacedCardDto extends TarotCardDto {
  position: TarotPositionDef;
  /** 이 자리·질문에 맞춘 한 줄 */
  line: string;
}

export interface TarotReadingDto {
  id: string;
  spread: TarotSpread;
  spreadName: string;
  topic: TarotTopic | null;
  question: string | null;
  /** 리딩 날짜(KST, YYYY-MM-DD) */
  date: string;
  createdAt: string;
  cards: TarotPlacedCardDto[];
  /** 카드가 건네는 한 줄 */
  headline: string;
  /** 무료·유료 공통 섹션 — 잠긴 섹션은 첫 문단만 */
  sections: ReadingSection[];
  locked: boolean;
  productId: string | null;
  /** 사주 결합에 쓴 프로필 이름 */
  profileName: string | null;
  /** 해석 근거 한 줄 (일간·용신·카드 원소) */
  basis: string | null;
  generator: 'rule' | 'ai';
  disclaimer: string;
  /** 예·아니오 — 카드·방향별 표로 정한 기울기 (다른 펼침 방식은 null) */
  lean?: TarotYesNoLean | null;
  /** 양자택일 선택지 */
  options?: { a: string; b: string } | null;
  /** 궁합 타로 — 함께 본 상대 이름 */
  partnerName?: string | null;
}

/** 예·아니오 기울기 — maybe 는 '조건부(아직 열려 있음)' */
export type TarotYesNoLean = 'yes' | 'no' | 'maybe';

export interface TarotHistoryItemDto {
  id: string;
  spread: TarotSpread;
  spreadName: string;
  topic: TarotTopic | null;
  question: string | null;
  date: string;
  cards: { id: string; nameKo: string; orientation: 'upright' | 'reversed'; image: string }[];
  locked: boolean;
}

// ---------------------------------------------------------------------------
// 공개 설정(서버 주도 UI) / 광고 / 푸시
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// 유틸
// ---------------------------------------------------------------------------

export const ELEMENT_LABEL = { wood: '목', fire: '화', earth: '토', metal: '금', water: '수' } as const;
export const FORTUNE_CATEGORY_LABEL = { total: '총운', wealth: '재물운', love: '애정운', career: '직장·사업운', health: '건강운', study: '학업운' } as const;

// ---------------------------------------------------------------------------
// 토정비결 (무료 · 신년 시즌 콘텐츠)
// ---------------------------------------------------------------------------

export { TOJEONG_YEAR_MAX, TOJEONG_YEAR_MIN, parseTojeongYear, tojeongDefaultYear } from './tojeong.js';
export { CRISIS_LINE, CRISIS_PATTERN } from './crisis.js';

/** 토정비결은 음력 생년월일만 쓴다 — 저장된 출생 정보(BirthInputDto)를 그대로 넣어도 된다(시각·성별은 무시) */
export const tojeongBirthSchema = z.object({
  calendar: z.enum(['solar', 'lunar']),
  year: z.number().int().min(1900).max(2050),
  month: z.number().int().min(1).max(12),
  day: z.number().int().min(1).max(31),
  isLeapMonth: z.boolean().optional().default(false),
});
export type TojeongBirthDto = z.input<typeof tojeongBirthSchema>;

export const tojeongRequestSchema = z
  .object({
    birth: tojeongBirthSchema.optional(),
    profileId: idString.optional(),
    /** 신수를 보는 해 (기본 tojeongDefaultYear(): KST 10월부터 다음 해) */
    year: z.number().int().min(1900).max(2049).optional(),
  })
  .refine((v) => v.birth || v.profileId, { message: 'birth 또는 profileId 가 필요합니다.' });
export type TojeongRequestDto = z.input<typeof tojeongRequestSchema>;

/** 그달의 기운 — rise 좋은 달, even 무난한 달, care 조심할 달 */
export type TojeongMonthFlow = 'rise' | 'even' | 'care';

export interface TojeongDto {
  year: number;
  yearPillar: { hanja: string; hangul: string };
  profileId: string | null;
  gwae: {
    /** 괘 번호 111 ~ 863 */
    code: number;
    upper: number;
    middle: number;
    lower: number;
    /** 괘사 한문 원문 */
    verse: string;
    /** 괘사 한글 독음 */
    reading: string;
    title: string;
    summary: string;
    keywords: string[];
  };
  /** 총평 문단 */
  overview: string[];
  /** 음력 1~12월 */
  months: {
    month: number;
    /** '음력 1월' */
    label: string;
    /** 양력 기간 '2.7 ~ 3.7' (그달 뒤에 윤달이 있으면 윤달 끝까지) */
    period: string;
    flow: TojeongMonthFlow;
    flowLabel: string;
    text: string;
  }[];
  /** 작괘 근거 — 화면의 '괘를 뽑은 방법' */
  basis: {
    lunarBirth: { year: number; month: number; day: number; isLeapMonth: boolean };
    /** 그해 세는나이 */
    age: number;
    /** 상괘: 세는나이 + 태세수 */
    upper: { ganzhi: string; value: number; sum: number };
    /** 중괘: 그해 생월 날수 + 월건수 */
    middle: { ganzhi: string; value: number; monthDays: number; sum: number };
    /** 하괘: 생일수 + 그해 생일 일진수 */
    lower: { ganzhi: string; value: number; birthDay: number; solarDate: string; sum: number };
    notes: string[];
  };
  /** 공유 문구(생년월일 없이) */
  shareText: string;
  disclaimer: string;
}
// 띠별·별자리 운세 (무료 SEO 콘텐츠)
export * from './zodiac.js';
// 택일 (좋은 날 고르기) — 무료 미리보기(등급·Top 3 날짜) / 상세(근거·빠진 이유·조언)는 결제 후
// ---------------------------------------------------------------------------

/** @saju/core 의 TaekilPurpose 와 같은 순서 (런타임 의존을 피하려고 값만 복제) */
export const TAEKIL_PURPOSE_IDS = ['move', 'contract', 'exam', 'wedding', 'opening', 'travel'] as const;
export type TaekilPurposeId = (typeof TAEKIL_PURPOSE_IDS)[number];
export const TAEKIL_PURPOSE_LABEL: Record<TaekilPurposeId, string> = { move: '이사', contract: '계약', exam: '면접·시험', wedding: '결혼', opening: '개업', travel: '여행·출발' };
export const TAEKIL_GRADE_IDS = ['best', 'good', 'normal', 'caution', 'avoid'] as const;
export type TaekilGradeId = (typeof TAEKIL_GRADE_IDS)[number];
/** 등급 이름 — 사주를 모르는 사람도 바로 알게 생활어로(대길·길 대신) */
export const TAEKIL_GRADE_NAME: Record<TaekilGradeId, string> = { best: '아주 좋은 날', good: '좋은 날', normal: '평범한 날', caution: '조심할 날', avoid: '피할 날' };
/** 기간은 최대 92일, 후보 날짜는 2~10개 */
export const TAEKIL_LIMITS = { maxRangeDays: 92, minCandidates: 2, maxCandidates: 10, maxDaysAhead: 730 } as const;
/** 택일 상세를 여는 상품 */
export const TAEKIL_PRODUCT_ID = 'report_taekil';

const ymdString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '날짜는 YYYY-MM-DD 형식이에요.');

export const taekilCreateSchema = z
  .object({
    profileId: idString.min(1),
    /** 결혼 택일에서 함께 볼 상대 프로필(선택) */
    partnerProfileId: idString.min(1).optional(),
    purpose: z.enum(TAEKIL_PURPOSE_IDS),
    /** 기간으로 찾기 */
    from: ymdString.optional(),
    to: ymdString.optional(),
    /** 후보 날짜 비교 */
    dates: z.array(ymdString).min(TAEKIL_LIMITS.minCandidates, `후보 날짜를 ${TAEKIL_LIMITS.minCandidates}개 이상 골라 주세요.`).max(TAEKIL_LIMITS.maxCandidates, `후보 날짜는 ${TAEKIL_LIMITS.maxCandidates}개까지 고를 수 있어요.`).optional(),
  })
  .refine((v) => Boolean(v.dates) !== Boolean(v.from && v.to), { message: '기간(from·to) 또는 후보 날짜(dates) 중 하나를 골라 주세요.' });
export type TaekilCreateDto = z.input<typeof taekilCreateSchema>;

export interface TaekilReasonDto {
  tone: 'good' | 'bad' | 'info';
  /** 짧은 이름 — 예: '성(成)일', '일지 충(沖)' */
  label: string;
  /** 풀어 쓴 한두 문장 */
  text: string;
  /** 옛 달력·사주 용어 — 예: '건제12신 성(成)일 · 이루어지는 날'. 화면에서는 접어 둔다 */
  term?: string;
  /** 점수 가감 */
  weight: number;
  /** 이 날을 후보에서 빼는 사유인가 */
  excludes: boolean;
}

export interface TaekilDayDto {
  date: string;
  /** '월' … '일' */
  weekday: string;
  ganzhi: { hanja: string; hangul: string };
  lunar: { month: number; day: number; isLeapMonth: boolean } | null;
  grade: TaekilGradeId;
  gradeLabel: string;
  /** 추천 순위 1~3 (Top 3 가 아니면 null) */
  rank: number | null;
  // ── 아래는 상세(결제 후)에만 채워진다. 잠겨 있으면 null ──
  score: number | null;
  officer: { name: string; hanja: string } | null;
  tianShen: { name: string; hanja: string; yellow: boolean } | null;
  /** 이 날을 한 줄로 */
  summary: string | null;
  reasons: TaekilReasonDto[] | null;
  /** Top 3 에 들지 못한 까닭 (Top 3 는 null) */
  dropReason: string | null;
  /** 황도시(길한 시간) — Top 3 만. '오전 9~11시' */
  goodHours: string[] | null;
  /** 이날의 옛 달력·사주 용어 한 줄(일진·건제12신·황도·황도시) — 화면에서는 접어 둔다 */
  basis?: string | null;
}

export interface TaekilResultDto {
  id: string;
  title: string;
  purpose: TaekilPurposeId;
  purposeLabel: string;
  profileId: string;
  profileName: string;
  partnerName: string | null;
  mode: 'range' | 'dates';
  from: string;
  to: string;
  createdAt: string;
  /** 무료 한 줄 요약 */
  headline: string;
  /** 계산 기준 — 일주·띠·용신 */
  basis: string;
  counts: Record<TaekilGradeId, number>;
  /** 추천 Top 3 날짜(좋은 날이 없으면 비어 있다) */
  top: string[];
  /** 날짜순 */
  days: TaekilDayDto[];
  /** 종합 분석 · 목적 맞춤 조언 · 위기를 기회로 · 빠진 날짜 — 잠겨 있으면 목차만 */
  sections: ReadingSection[];
  locked: boolean;
  productId: string;
  generator: 'rule' | 'ai';
  disclaimer: string;
}

export interface TaekilSummaryDto {
  id: string;
  title: string;
  purpose: TaekilPurposeId;
  purposeLabel: string;
  profileName: string;
  from: string;
  to: string;
  top: string[];
  locked: boolean;
  createdAt: string;
}

// 토스 미니앱(앱인토스) 전용 계약 — 로그인·인앱 결제·보상형 광고
export * from './toss.js';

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

// 문의하기(POST·GET /support/inquiries, 관리자 /admin/inquiries)
export * from './support.js';
// 관리자 질문권 집계(GET /admin/credits)
export * from './adminCredits.js';
// 관리자 운영 상태(GET /admin/ops)와 대시보드 '확인할 일'(GET /admin/todo)
export * from './adminOps.js';
// 관리자 콘텐츠 점검(GET /admin/content)
export * from './adminContent.js';
// 관리자 마케팅 집계(GET /admin/marketing)
export * from './adminMarketing.js';
// 관리자 상담(GET /admin/counseling)·페르소나(/admin/personas), 공개 상담사 목록(GET /chat/counselors)
export * from './adminCounseling.js';
