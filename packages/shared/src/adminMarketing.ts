/**
 * 관리자 마케팅 집계(GET /admin/marketing) 계약 — 웹 /admin/marketing 화면이 쓴다.
 * 모두 집계 숫자만 담는다. 회원 이메일·이름·닉네임·생년월일·사용자 ID 는 넣지 않는다.
 * 날짜는 모두 KST 'YYYY-MM-DD'. 계산 방식은 apps/api/src/modules/adminMarketing/service.ts 머리 주석, 문서는 docs/features/ads-analytics.md 「관리자 마케팅 화면」
 */

/** 가입 경로 표에 늘 보이는 회원 방법(users.provider) — 이 순서로 담고, 다른 값이 있으면 뒤에 붙인다 */
export const ADMIN_MARKETING_PROVIDERS = ['email', 'kakao', 'naver', 'google', 'apple'] as const;

/** 일별 추이 표의 날 수(오늘 포함) */
export const ADMIN_MARKETING_DAILY_DAYS = 14;
/** 오늘의 운세 푸시 표의 날 수(오늘 포함) */
export const ADMIN_MARKETING_PUSH_DAYS = 7;

/** 일별 추이 한 줄 */
export interface AdminMarketingDailyDto {
  date: string;
  /** 그날 만들어진 게스트 계정 수 — 지금도 게스트인 계정, 로그인으로 합쳐진 게스트, 나중에 회원으로 바뀐 계정을 함께 센다. 방문 수가 아니다 */
  newGuests: number;
  /** 그날 회원이 된 수(registered_at, 나중에 탈퇴한 회원 포함) */
  signups: number;
  /** 그날 처음 결제를 마친 회원 수(그 회원의 가장 이른 paid_at 이 그날) */
  firstPayers: number;
  /** 그날 만든 궁합 초대 링크 수 */
  invitesCreated: number;
  /** 그날 연결된 궁합 초대 수(connected_at) */
  invitesConnected: number;
}

/** 오늘의 운세 푸시 하루 — 하루 집계(ops_counters)의 push.* 값. 기록이 없는 날은 recorded=false 이고 숫자는 null */
export interface AdminMarketingPushDayDto {
  date: string;
  recorded: boolean;
  /** 메시지를 만든 대상 회원 수(push.users) */
  users: number | null;
  /** 보낸 알림 수(기기 기준, push.sent) */
  sent: number | null;
  /** 보내지 못한 알림 수(push.failed) */
  failed: number | null;
  /** 더 쓸 수 없어 지운 기기 토큰 수(push.removed) */
  removed: number | null;
  /** 메시지를 만들지 못해 건너뛴 사용자 수(대표 사주 없음 등, push.skipped) */
  skipped: number | null;
}

export interface AdminMarketingDto {
  generatedAt: number;
  /** 오늘(KST) */
  today: string;
  members: {
    /** 지금 회원 수(가입, 탈퇴 제외, 게스트 제외) */
    total: number;
    /** 최근 7일(오늘 포함) 회원이 된 수 */
    new7d: number;
    /** 그 앞 7일 회원이 된 수(비교용) */
    prev7d: number;
    /** 최근 30일(오늘 포함) 회원이 된 수 */
    new30d: number;
    /** 마케팅 수신에 동의한 회원 수(탈퇴·게스트 제외) */
    marketingConsent: number;
    /** 푸시를 받는 회원 수 — 푸시 수신을 켜 두었고 기기 토큰이 하나 이상(탈퇴·게스트 제외) */
    pushReceivers: number;
    /** 같은 조건의 게스트 포함 수 — 오늘의 운세 푸시는 게스트에게도 간다 */
    pushReceiversWithGuests: number;
    /** 최근 30일 회원이 된 사람 가운데 결제를 마친 주문이 하나 이상인 회원 수(나중에 환불한 주문 포함) */
    paidOf30d: number;
  };
  /** 최근 30일 회원이 된 수를 회원 방법별로 — ADMIN_MARKETING_PROVIDERS 순서(0명 포함), 그 밖의 값은 뒤에 */
  signupsByProvider: { provider: string; count: number }[];
  /** 최근 ADMIN_MARKETING_DAILY_DAYS 일, 최신이 위 */
  daily: AdminMarketingDailyDto[];
  /** 최근 30일에 만든 궁합 초대 */
  invites: {
    created: number;
    /** 그중 연결된 적이 있는 초대(나중에 받은 사람이 공유를 그만둔 초대 포함) */
    connected: number;
    /** 그중 받은 사람이 공유를 그만둔 초대 */
    revoked: number;
    /** 그중 연결되지 않은 채 기간이 지난 초대 */
    expired: number;
  };
  push: {
    /** 오늘의 운세 푸시 예약 작업이 켜져 있는지(FCM 설정과 DAILY_PUSH_ENABLED) */
    enabled: boolean;
    /** 최근 ADMIN_MARKETING_PUSH_DAYS 일, 최신이 위 */
    days: AdminMarketingPushDayDto[];
  };
  attendance: {
    /** 오늘 출석한 회원 수 */
    today: number;
    /** 최근 7일(오늘 포함) 출석 수 합 — 일평균은 화면에서 7로 나눈다 */
    last7d: number;
    /** 최근 30일 7일 연속 출석 보상을 준 수(reward_credits > 0 인 출석 행) */
    rewards30d: number;
    /** 출석 기록 보관 일수 — 정리 작업이 이보다 오래된 행을 지운다 */
    retentionDays: number;
  };
}
