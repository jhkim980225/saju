/**
 * 환경 변수 로딩·검증. 외부 연동 키는 모두 선택값이며, 비어 있으면 해당 기능은
 * "미설정(NOT_CONFIGURED)" 상태로 동작한다(목업/규칙 기반 대체). 키 목록은 docs/ENV_KEYS.md 참고.
 * Worker 는 바인딩(env — wrangler.jsonc vars + 시크릿)을, Node(테스트·스크립트)는 process.env 와 .env 파일을 읽는다.
 */
import { z } from 'zod';

const bool = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1');
const opt = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? v.trim() : undefined));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_NAME: z.string().default('달달사주'),
  /** CORS 허용 오리진(콤마 구분). Capacitor 앱 오리진도 포함 */
  CORS_ORIGINS: z.string().default('http://localhost:5173,capacitor://localhost,http://localhost,https://localhost'),
  /** 결제·소셜로그인 리다이렉트, 비밀번호 재설정 메일 링크의 기준이 되는 웹 주소 */
  PUBLIC_WEB_URL: z.string().default('http://localhost:5173'),
  JWT_ACCESS_SECRET: opt.transform((v) => v ?? 'dev-access-secret-change-me-please-32chars'),
  JWT_REFRESH_SECRET: opt.transform((v) => v ?? 'dev-refresh-secret-change-me-please-32chars'),
  ACCESS_TOKEN_TTL_SEC: z.coerce.number().int().default(60 * 60),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().default(30),
  ADMIN_API_TOKEN: opt,
  /** 신규 가입 보너스 크레딧 */
  SIGNUP_BONUS_CREDITS: z.coerce.number().int().default(0),

  // AI (Anthropic Claude)
  ANTHROPIC_API_KEY: opt,
  /** 상담(채팅)·리포트 다듬기 — 초안을 다듬는 일이라 가장 싼 모델로 충분 */
  ANTHROPIC_MODEL: z.string().default('claude-haiku-5-5'),
  /** 타로 이야기 — 카드끼리 엮어 읽는 품질 차이가 커서 한 단계 위 모델 */
  ANTHROPIC_MODEL_PREMIUM: z.string().default('claude-sonnet-5-5'),
  AI_CHAT_CREDIT_COST: z.coerce.number().int().default(1),

  // 결제
  PAYMENT_PROVIDER: z.enum(['mock', 'toss', 'portone', 'groble']).default('mock'),
  /** 그로블 웹훅 시크릿(내 스토어 → 연동에서 첫 등록 때 한 번만 보여 줌). 재발급 뒤 24시간은 이전 서명 헤더로도 맞춰 본다 */
  GROBLE_WEBHOOK_SECRET: opt,
  /**
   * 우리 상품 ID → 그로블 결제창 링크(또는 결제창 ID). 콤마 구분 `상품ID=링크`.
   * 예: report_saju_lifetime=https://groble.im/payment/abc123,chat_pack_10=def456
   * 그로블은 가격을 결제창마다 정하므로 catalog.ts 의 판매가와 같게 맞춰 둔다(다르면 지급하지 않음).
   */
  GROBLE_PRODUCT_LINKS: opt,
  /**
   * 한 그로블 계정을 여러 서비스가 같이 쓸 때 이 서비스의 ref 접두어(영숫자 1~16자, 예: saju).
   * 주문 링크의 ref 가 `saju-<주문 ID>` 가 되고, 다른 접두어(다른 서비스)의 웹훅은 조용히 건너뛴다. 비우면 접두어 없음
   */
  GROBLE_REF_PREFIX: opt.refine((v) => v === undefined || /^[A-Za-z0-9]{1,16}$/.test(v), '영문·숫자 1~16자로 적어 주세요.'),
  TOSS_CLIENT_KEY: opt,
  TOSS_SECRET_KEY: opt,
  TOSS_WEBHOOK_SECRET: opt,
  PORTONE_STORE_ID: opt,
  PORTONE_CHANNEL_KEY: opt,
  PORTONE_API_SECRET: opt,
  PORTONE_WEBHOOK_SECRET: opt,
  APPLE_IAP_ISSUER_ID: opt,
  APPLE_IAP_KEY_ID: opt,
  APPLE_IAP_PRIVATE_KEY: opt,
  APPLE_BUNDLE_ID: opt,
  /**
   * 받아들일 App Store 거래 환경(콤마 구분). 운영 서버도 App Review 가 샌드박스로 결제하므로 둘 다 두는 것이 기본.
   * 스테이징처럼 운영 거래·알림을 받으면 안 되는 서버는 Sandbox 만.
   */
  APPLE_IAP_ENVIRONMENTS: opt.transform((v, ctx) => {
    const list = [...new Set((v ?? 'Production,Sandbox').split(',').map((s) => s.trim()).filter(Boolean))];
    if (list.length === 0 || list.some((e) => e !== 'Production' && e !== 'Sandbox')) {
      ctx.addIssue({ code: 'custom', message: 'Production, Sandbox 중 하나 이상을 콤마로 구분해 적어 주세요.' });
      return z.NEVER;
    }
    return list as ('Production' | 'Sandbox')[];
  }),
  GOOGLE_PLAY_PACKAGE_NAME: opt,
  GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: opt,
  /** RTDN Pub/Sub 푸시 구독의 OIDC 토큰 audience (구독 설정의 "대상"과 같아야 함) */
  GOOGLE_PLAY_RTDN_AUDIENCE: opt,
  /** RTDN Pub/Sub 푸시 구독에 지정한 서비스 계정 이메일 — 토큰의 email 클레임과 대조 */
  GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT: opt,

  // 소셜 로그인
  KAKAO_REST_API_KEY: opt,
  KAKAO_CLIENT_SECRET: opt,
  /**
   * 카카오 로그인 때 요청할 동의항목 ID(쉼표 또는 공백 구분, 기본 profile_nickname).
   * 콘솔 [동의항목]에 켜지 않은 항목을 넣으면 카카오가 KOE205 로 로그인을 막는다. 비즈 앱 전환 뒤 이메일을 켰으면 `profile_nickname,account_email`
   */
  KAKAO_SCOPES: opt,
  NAVER_CLIENT_ID: opt,
  NAVER_CLIENT_SECRET: opt,
  GOOGLE_CLIENT_ID: opt,
  GOOGLE_CLIENT_SECRET: opt,
  APPLE_CLIENT_ID: opt,
  APPLE_TEAM_ID: opt,
  APPLE_KEY_ID: opt,
  APPLE_PRIVATE_KEY: opt,

  // 푸시 (FCM HTTP v1)
  FCM_PROJECT_ID: opt,
  FCM_CLIENT_EMAIL: opt,
  FCM_PRIVATE_KEY: opt,
  /** 매일 08:00 KST 오늘의 운세 푸시 발송 — Worker 예약 실행(wrangler.jsonc triggers.crons)이 이 값이 true 일 때만 보낸다 */
  DAILY_PUSH_ENABLED: bool,

  // 메일 — 비밀번호 재설정 링크·가입 인증번호 발송. Cloudflare Email Service 바인딩(EMAIL, wrangler.jsonc send_email)이 있으면 그쪽, 없으면 Resend HTTPS API
  RESEND_API_KEY: opt,
  /** 발신자. 예: `달달사주 <no-reply@daldalsaju.com>` (Cloudflare Email Sending 또는 Resend 에 발신 도메인 등록 필요). 없으면 메일이 꺼진다 */
  MAIL_FROM: opt,
  /** 고객 문의 주소 — 결제 내역·비밀번호 찾기 화면과 약관·처리방침 본문의 문의처(사업자 이메일보다 먼저) */
  SUPPORT_EMAIL: opt,
  /**
   * 서비스 공지(약관·처리방침 변경 안내 등) — JSON 배열 `[{"id":"terms-2027-01","title":"…","body":"…"}]`.
   * GET /config 의 notices 로 나가고, 웹·앱이 화면 위쪽에 띄운다(닫으면 그 기기에서 다시 띄우지 않는다). 형식이 틀리면 공지 없이 기동한다
   */
  SERVICE_NOTICES: opt,
  /**
   * 운영 알림 웹훅(Discord 웹훅 주소 등, {"content": "..."} 를 POST) — 중복 결제·금액 불일치처럼 운영자가 환불해야 하는 일이 생기면 바로 알린다.
   * 비어 있으면 로그만 남긴다. https:// 로 시작하지 않는 값은 서버를 멈추지 않고 알림만 끈다(loadConfig)
   */
  OPS_ALERT_WEBHOOK_URL: opt,

  // 광고 (서버 주도 노출 제어)
  ADS_ENABLED: bool,
  ADS_PROVIDER: z.enum(['adsense', 'adfit', 'admob', 'none']).default('none'),
  /** 앱 보상형 광고 1회 시청 시 지급할 무상 질문권 */
  REWARDED_AD_CREDITS: z.coerce.number().int().min(0).default(1),
  /** 하루 보상형 광고 지급 한도 (마케팅 정책: 3회) */
  REWARDED_AD_DAILY_LIMIT: z.coerce.number().int().min(0).default(3),
  /** 우리 앱의 AdMob 보상형 광고 단위 ID 허용 목록(콤마 구분, 숫자 부분). 운영에서 비어 있으면 SSV 지급 거부 */
  ADMOB_REWARDED_AD_UNITS: z.string().default(''),

  // 토스 미니앱(앱인토스) — 서버 간 통신은 mTLS 바인딩(TOSS_MTLS, wrangler.jsonc)으로 한다. 바인딩이 없으면 토스 기능은 꺼진다
  TOSS_API_BASE: z.string().default('https://apps-in-toss-api.toss.im'),
  /** 토스 사용자 식별키(anonKey)를 HMAC 으로 바꿔 저장할 때 쓰는 비밀값(32자 이상 권장). 바꾸면 기존 토스 사용자를 못 알아보니 바꾸지 않는다 */
  TOSS_USER_KEY_SECRET: opt,
  /** 우리 상품 ID → 토스 인앱 상품 SKU. 콤마 구분 `상품ID=SKU`. 연결하지 않은 상품은 토스 상점에서 숨긴다 */
  TOSS_IAP_SKUS: opt,
  /** 개발 전용 — mTLS 없이 토스 서버 응답을 흉내 낸다(운영에서는 무시) */
  TOSS_DEV_MOCK: bool,
});

const noticeSchema = z
  .array(z.object({ id: z.string().trim().min(1).max(64), title: z.string().trim().min(1).max(100), body: z.string().trim().max(1000).default('') }))
  .max(5);
export type ServiceNotice = z.infer<typeof noticeSchema>[number];

/** SERVICE_NOTICES 읽기 — 틀린 값은 공지 없이 넘어간다(설정 오류 하나로 서버를 멈추지 않는다) */
function parseNotices(raw: string | undefined): ServiceNotice[] {
  if (!raw) return [];
  try {
    const parsed = noticeSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch {
    /* 아래에서 알린다 */
  }
  console.error('[config] SERVICE_NOTICES 형식이 틀려 공지를 띄우지 않아요. [{"id","title","body"}] 형식의 JSON 배열(최대 5개)로 적어 주세요.');
  return [];
}

/** 카카오 기본 요청 범위 — 비즈 앱이 아니어도 켤 수 있는 닉네임만 */
export const DEFAULT_KAKAO_SCOPES = ['profile_nickname'] as const;
/** 카카오 동의항목 ID 꼴(영문 소문자·숫자·밑줄) */
const KAKAO_SCOPE_ID = /^[a-z0-9_]+$/;

/**
 * KAKAO_SCOPES 읽기 — 쉼표·공백으로 나누고 겹친 것은 하나로 둔다. 비어 있으면 기본값.
 * 동의항목 ID 꼴이 아닌 값은 빼고 알린다(설정 오류 하나로 서버를 멈추지 않는다). 다 빠지면 기본값
 */
export function parseKakaoScopes(raw: string | undefined): string[] {
  const tokens = [...new Set((raw ?? '').split(/[\s,]+/).map((s) => s.trim()).filter(Boolean))];
  const valid = tokens.filter((t) => KAKAO_SCOPE_ID.test(t));
  if (valid.length < tokens.length) console.error('[config] KAKAO_SCOPES 에 동의항목 ID 가 아닌 값이 있어 뺐어요. 예: profile_nickname,account_email');
  return valid.length ? valid : [...DEFAULT_KAKAO_SCOPES];
}

export type AppConfig = z.infer<typeof schema> & {
  corsOrigins: string[];
  /** 카카오 로그인 요청 범위(KAKAO_SCOPES) */
  kakaoScopes: string[];
  /** 서비스 공지(SERVICE_NOTICES) */
  notices: ServiceNotice[];
  isProd: boolean;
  isTest: boolean;
  features: {
    ai: boolean;
    toss: boolean;
    portone: boolean;
    /** 그로블 — 웹훅 시크릿 + 상품별 결제창 링크 */
    groble: boolean;
    appleIap: boolean;
    googleIap: boolean;
    /** Google Play 실시간 개발자 알림(RTDN) 수신 — googleIap + RTDN 푸시 인증 설정 */
    googleRtdn: boolean;
    kakao: boolean;
    /** 카카오 로그인으로 이메일을 받는다 — kakao + 요청 범위에 account_email(콘솔에서 비즈 앱 전환·이메일 동의항목을 켠 뒤에만 넣는다) */
    kakaoEmail: boolean;
    naver: boolean;
    google: boolean;
    apple: boolean;
    push: boolean;
    /**
     * 메일 — 비밀번호 재설정 링크, 가입 이메일 인증번호(켜져 있으면 이메일 가입에 인증이 필수).
     * MAIL_FROM 과 함께 Resend 키(RESEND_API_KEY) 또는 Cloudflare 메일 바인딩(EMAIL)이 있으면 켜진다. 바인딩 쪽은 withBindings 가 반영한다
     */
    mail: boolean;
  };
};

let envFileLoaded = false;
/** Node 에서만 — 현재 폴더의 .env 를 process.env 로 (없으면 무시) */
function loadEnvFile() {
  if (envFileLoaded) return;
  envFileLoaded = true;
  try {
    process.loadEnvFile('.env');
  } catch {
    /* .env 없음 */
  }
}

export function loadConfig(overrides: Record<string, string | undefined> = {}): AppConfig {
  if (!overrides.__SKIP_ENV_FILE) loadEnvFile();
  const raw = { ...process.env, ...overrides };
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`환경 변수 오류:\n${parsed.error.issues.map((i) => `- ${i.path.join('.')}: ${i.message}`).join('\n')}`);
  }
  const c = parsed.data;
  const isProd = c.NODE_ENV === 'production';
  if (isProd && [c.JWT_ACCESS_SECRET, c.JWT_REFRESH_SECRET].some((s) => s.startsWith('dev-') || s.length < 32)) {
    throw new Error('운영 환경에서는 JWT_ACCESS_SECRET / JWT_REFRESH_SECRET 을 32자 이상 임의 문자열로 설정해야 합니다.');
  }
  if (isProd && c.PAYMENT_PROVIDER === 'mock') {
    throw new Error('운영 환경에서는 PAYMENT_PROVIDER=mock 을 사용할 수 없습니다.');
  }
  // 관리자 토큰이 짧으면(32자 미만) 운영에서는 관리자 API 를 끈다 — 서버 전체를 멈추지 않고 그 경로만 막는다
  if (isProd && c.ADMIN_API_TOKEN && c.ADMIN_API_TOKEN.length < 32) {
    console.error('[config] ADMIN_API_TOKEN 이 32자보다 짧아 관리자 API 를 껐어요. openssl rand -hex 24 로 다시 만들어 주세요.');
    c.ADMIN_API_TOKEN = undefined;
  }
  // 운영 알림 웹훅 주소가 틀리면 알림만 끈다 — 설정 오류 하나로 API·예약 실행 전체를 멈추지 않는다(주소 값은 비밀이라 로그에 적지 않는다)
  if (c.OPS_ALERT_WEBHOOK_URL && !/^https:\/\//.test(c.OPS_ALERT_WEBHOOK_URL)) {
    console.error('[config] OPS_ALERT_WEBHOOK_URL 이 https:// 로 시작하지 않아 운영 알림을 껐어요. 알림은 [ops-alert] 로그로만 남아요. 시크릿 값을 확인해 주세요.');
    c.OPS_ALERT_WEBHOOK_URL = undefined;
  } else if (isProd && !c.OPS_ALERT_WEBHOOK_URL) {
    console.warn('[config] OPS_ALERT_WEBHOOK_URL 이 없어 운영 알림(결제·환불·장애·하루 요약)이 [ops-alert] 로그로만 남아요.');
  }
  const googleIap = Boolean(c.GOOGLE_PLAY_PACKAGE_NAME && c.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON);
  const kakaoScopes = parseKakaoScopes(c.KAKAO_SCOPES);
  return {
    ...c,
    corsOrigins: c.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
    kakaoScopes,
    notices: parseNotices(c.SERVICE_NOTICES),
    isProd,
    isTest: c.NODE_ENV === 'test',
    features: {
      ai: Boolean(c.ANTHROPIC_API_KEY),
      toss: Boolean(c.TOSS_CLIENT_KEY && c.TOSS_SECRET_KEY),
      portone: Boolean(c.PORTONE_STORE_ID && c.PORTONE_CHANNEL_KEY && c.PORTONE_API_SECRET),
      groble: Boolean(c.GROBLE_WEBHOOK_SECRET && c.GROBLE_PRODUCT_LINKS),
      appleIap: Boolean(c.APPLE_IAP_ISSUER_ID && c.APPLE_IAP_KEY_ID && c.APPLE_IAP_PRIVATE_KEY && c.APPLE_BUNDLE_ID),
      googleIap,
      googleRtdn: googleIap && Boolean(c.GOOGLE_PLAY_RTDN_AUDIENCE && c.GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT),
      kakao: Boolean(c.KAKAO_REST_API_KEY),
      kakaoEmail: Boolean(c.KAKAO_REST_API_KEY) && kakaoScopes.includes('account_email'),
      naver: Boolean(c.NAVER_CLIENT_ID && c.NAVER_CLIENT_SECRET),
      google: Boolean(c.GOOGLE_CLIENT_ID && c.GOOGLE_CLIENT_SECRET),
      apple: Boolean(c.APPLE_CLIENT_ID && c.APPLE_TEAM_ID && c.APPLE_KEY_ID && c.APPLE_PRIVATE_KEY),
      push: Boolean(c.FCM_PROJECT_ID && c.FCM_CLIENT_EMAIL && c.FCM_PRIVATE_KEY),
      // 바인딩(Cloudflare 메일)으로 켜지는 경우는 문자열 설정만으로 알 수 없어 buildApp 이 withBindings 로 더한다
      mail: Boolean(c.RESEND_API_KEY && c.MAIL_FROM),
    },
  };
}

/** 문자열이 아닌 Worker 바인딩이 있는지 — buildApp 이 주입된 의존성(ServiceDeps)을 보고 채운다 */
export interface BindingPresence {
  /** Cloudflare Email Service 의 send_email 바인딩(EMAIL) */
  mail?: boolean;
}

/**
 * 바인딩으로 켜지는 기능을 설정에 반영한다. loadConfig 는 문자열(vars·시크릿)만 읽으므로
 * 메일은 Resend 키가 없어도 Cloudflare 메일 바인딩 + MAIL_FROM 이 있으면 켜진다. 바뀌는 것이 없으면 같은 객체를 돌려준다
 */
export function withBindings(config: AppConfig, bindings: BindingPresence): AppConfig {
  const mail = config.features.mail || Boolean(bindings.mail && config.MAIL_FROM);
  if (mail === config.features.mail) return config;
  return { ...config, features: { ...config.features, mail } };
}
