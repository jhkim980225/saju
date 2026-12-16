/**
 * DB 스키마 (Drizzle ORM / Cloudflare D1 — SQLite).
 * 금액은 원(KRW) 정수, 시각은 epoch ms 정수로 저장한다. JSON 은 text(json 모드).
 */
import type { BirthInput } from '@saju/core';
import { sql } from 'drizzle-orm';
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** 타로 리딩에 저장하는 사주 — 본인과 (궁합 타로의) 상대 */
export interface TarotSajuSnapshot {
  owner: { id: string; name: string; birth: BirthInput } | null;
  partner: { id: string; name: string; birth: BirthInput } | null;
}

const timestamps = {
  createdAt: integer('created_at').notNull().default(sql`(unixepoch() * 1000)`),
  updatedAt: integer('updated_at').notNull().default(sql`(unixepoch() * 1000)`),
};

export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: text('email'),
    passwordHash: text('password_hash'),
    nickname: text('nickname').notNull(),
    /** guest | email | kakao | naver | google | apple */
    provider: text('provider').notNull(),
    providerUserId: text('provider_user_id'),
    /** Apple refresh_token (탈퇴 시 철회용) */
    providerRefreshToken: text('provider_refresh_token'),
    deviceId: text('device_id'),
    role: text('role').notNull().default('user'),
    /** 보유 질문권 합계 (= 유상 + 무상) */
    credits: integer('credits').notNull().default(0),
    /** 보유 질문권 중 유상(환불 대상) 수량 */
    paidCredits: integer('paid_credits').notNull().default(0),
    premiumUntil: integer('premium_until'),
    marketingConsent: integer('marketing_consent', { mode: 'boolean' }).notNull().default(false),
    pushEnabled: integer('push_enabled', { mode: 'boolean' }).notNull().default(true),
    deletedAt: integer('deleted_at'),
    /** 회원이 된 시각(epoch ms) — 바로 가입은 생성 시각, 게스트에서 전환하면 전환 시각. 게스트는 null (운영 요약의 가입 수) */
    registeredAt: integer('registered_at'),
    /** 가입 때 이메일 인증번호 확인을 거친 시각(epoch ms) — 메일이 꺼져 있을 때의 가입·소셜·게스트는 null */
    emailVerifiedAt: integer('email_verified_at'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('users_email_uq').on(t.email),
    uniqueIndex('users_provider_uq').on(t.provider, t.providerUserId),
    // 기기 하나에 살아 있는 게스트는 하나 — 같은 기기의 첫 요청이 동시에 와도 하나만 만든다(users.createGuest)
    uniqueIndex('users_guest_device_uq').on(t.deviceId).where(sql`provider = 'guest' AND deleted_at IS NULL`),
  ],
);

/**
 * 나중에 연결한 소셜 로그인(계정 연결) — 처음 가입한 방법은 users.provider·providerUserId 에 있다.
 * 소셜 로그인은 두 곳을 모두 보고 계정을 찾는다(users.findSocial). 한 회원은 제공자마다 하나만 연결한다.
 * 탈퇴하면 지운다(users.deleteAccount). 회원 행은 지우지 않고 남기므로 cascade 에 기대지 않는다
 */
export const userIdentities = sqliteTable(
  'user_identities',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** kakao | naver | google | apple */
    provider: text('provider').notNull(),
    providerUserId: text('provider_user_id').notNull(),
    /** Apple refresh_token (탈퇴 시 철회용) */
    providerRefreshToken: text('provider_refresh_token'),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [uniqueIndex('user_identities_provider_uq').on(t.provider, t.providerUserId), uniqueIndex('user_identities_user_provider_uq').on(t.userId, t.provider)],
);
export type UserIdentity = typeof userIdentities.$inferSelect;

export const refreshTokens = sqliteTable(
  'refresh_tokens',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: integer('expires_at').notNull(),
    revokedAt: integer('revoked_at'),
    /** 회전(refresh)으로 폐기됐을 때 이어 받은 토큰 행 ID — 동시 갱신·응답 유실을 탈취와 구분하는 데 쓴다 */
    replacedBy: text('replaced_by'),
    userAgent: text('user_agent'),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [uniqueIndex('refresh_tokens_hash_uq').on(t.tokenHash), index('refresh_tokens_user_idx').on(t.userId)],
);

/** 비밀번호 재설정 링크 토큰 — 원문은 메일로만 보내고 DB 에는 sha256 해시만 둔다. 30분 만료, 1회 사용 */
export const passwordResets = sqliteTable(
  'password_resets',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: integer('expires_at').notNull(),
    usedAt: integer('used_at'),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [uniqueIndex('password_resets_hash_uq').on(t.tokenHash), index('password_resets_user_idx').on(t.userId)],
);

export const profiles = sqliteTable(
  'profiles',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    relation: text('relation').notNull().default('self'),
    /** 관계를 '직접 입력'(other)으로 골랐을 때 적은 이름 */
    relationLabel: text('relation_label'),
    gender: text('gender').notNull(),
    calendar: text('calendar').notNull(),
    birthYear: integer('birth_year').notNull(),
    birthMonth: integer('birth_month').notNull(),
    birthDay: integer('birth_day').notNull(),
    isLeapMonth: integer('is_leap_month', { mode: 'boolean' }).notNull().default(false),
    birthHour: integer('birth_hour'),
    birthMinute: integer('birth_minute'),
    timeZone: text('time_zone').notNull().default('Asia/Seoul'),
    longitude: real('longitude').notNull().default(126.978),
    cityName: text('city_name'),
    timeCorrection: text('time_correction').notNull().default('lmt'),
    ziHourRule: text('zi_hour_rule').notNull().default('nextDay'),
    isPrimary: integer('is_primary', { mode: 'boolean' }).notNull().default(false),
    ...timestamps,
  },
  (t) => [index('profiles_user_idx').on(t.userId)],
);

export const products = sqliteTable('products', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  /** one_time | credit_pack | subscription */
  type: text('type').notNull(),
  price: integer('price').notNull(),
  listPrice: integer('list_price'),
  /** 지급 질문권 수 */
  credits: integer('credits').notNull().default(0),
  /** 지급 권한 템플릿 목록. 예: ["report:lifetime", "report:yearly:2027", "ticket:compatibility"] */
  grants: text('grants', { mode: 'json' }).$type<string[]>().notNull().default(sql`'[]'`),
  /** 구독 주기(일) */
  periodDays: integer('period_days'),
  /** 계정당 구매 가능 횟수 (null = 무제한) */
  perUserLimit: integer('per_user_limit'),
  /** 할인 종료 시각(epoch ms) — 지나면 listPrice 로 판매 */
  saleEndsAt: integer('sale_ends_at'),
  /** 2차 출시 예정 상품 */
  comingSoon: integer('coming_soon', { mode: 'boolean' }).notNull().default(false),
  badge: text('badge'),
  iosProductId: text('ios_product_id'),
  androidProductId: text('android_product_id'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  ...timestamps,
});

export const orders = sqliteTable(
  'orders',
  {
    /** 결제사에 전달하는 orderId (영숫자·-_ 6~64자) */
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id),
    productId: text('product_id').notNull().references(() => products.id),
    orderName: text('order_name').notNull(),
    amount: integer('amount').notNull(),
    /** pending | paid | failed | canceled | refunded */
    status: text('status').notNull().default('pending'),
    provider: text('provider').notNull(),
    /** 토스 paymentKey / 포트원 paymentId / IAP transactionId */
    providerPaymentKey: text('provider_payment_key'),
    method: text('method'),
    /** JSON: { profileId, partnerProfileId, year, couponCode } */
    metadata: text('metadata', { mode: 'json' }).$type<Record<string, unknown>>(),
    failureReason: text('failure_reason'),
    paidAt: integer('paid_at'),
    canceledAt: integer('canceled_at'),
    ...timestamps,
  },
  (t) => [index('orders_user_idx').on(t.userId), uniqueIndex('orders_payment_key_uq').on(t.provider, t.providerPaymentKey)],
);

export const creditLedger = sqliteTable(
  'credit_ledger',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    delta: integer('delta').notNull(),
    /** purchase | consume | refund | bonus | admin */
    reason: text('reason').notNull(),
    /** paid(유상) | free(무상) */
    source: text('source').notNull().default('free'),
    /** 결제 채널: web | ios | android | system */
    channel: text('channel').notNull().default('system'),
    memo: text('memo'),
    refType: text('ref_type'),
    refId: text('ref_id'),
    balanceAfter: integer('balance_after').notNull(),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [index('credit_ledger_user_idx').on(t.userId)],
);

export const entitlements = sqliteTable(
  'entitlements',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** 예: report:lifetime:<profileId>, report:yearly:<profileId>:2027, report:compatibility:<a>:<b> */
    key: text('key').notNull(),
    orderId: text('order_id'),
    expiresAt: integer('expires_at'),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [uniqueIndex('entitlements_user_key_uq').on(t.userId, t.key)],
);

/**
 * 궁합 초대 링크(docs/features/compatibility.md 「궁합 초대 링크」) — 초대한 사람의 사주와 받은 사람의 사주를 잇는다.
 * 두 사주는 각자의 계정에 있고(남의 프로필을 복사하지 않는다), 결과는 볼 때마다 서버가 양쪽 사주로 계산한다.
 * 프로필 ID 에는 외래 키를 걸지 않는다 — 사주를 지우면 profiles.remove 가 이 행을 지우거나(초대한 쪽) 연결을 끊는다(받은 쪽).
 */
export const compatInvites = sqliteTable(
  'compat_invites',
  {
    id: text('id').primaryKey(),
    /** 링크 토큰(32바이트 난수)의 SHA-256 — 원문은 저장하지 않는다. 링크를 다시 만들면 바뀐다 */
    tokenHash: text('token_hash').notNull(),
    inviterUserId: text('inviter_user_id')
      .notNull()
      .references(() => users.id),
    inviterProfileId: text('inviter_profile_id').notNull(),
    /** 받은 사람 화면에 보일 초대한 사람 이름(선택, 20자) */
    inviterLabel: text('inviter_label'),
    /** pending(대기) | connected(연결) | revoked(받은 사람이 공유를 그만둠). 기간이 지난 대기 초대는 화면에서 expired 로 보인다 */
    status: text('status').notNull().default('pending'),
    /** 연결할 수 있는 마지막 시각(만든 때 + COMPAT_INVITE_TTL_DAYS) */
    expiresAt: integer('expires_at').notNull(),
    inviteeUserId: text('invitee_user_id'),
    inviteeProfileId: text('invitee_profile_id'),
    /** 초대한 사람 화면에 보일 받은 사람 이름(선택, 20자) */
    inviteeLabel: text('invitee_label'),
    /** 받은 사람이 결과 공유에 동의한 시각 */
    consentedAt: integer('consented_at'),
    connectedAt: integer('connected_at'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('compat_invites_token_uq').on(t.tokenHash),
    index('compat_invites_inviter_idx').on(t.inviterUserId, t.createdAt),
    index('compat_invites_invitee_idx').on(t.inviteeUserId),
  ],
);

/**
 * 출석 체크(docs/features/attendance.md) — 사용자가 KST 하루에 처음 오늘의 운세를 열 때 한 행. (사용자, 날짜) 유니크라 같은 날 여러 번 불러도 한 행이다.
 * streak 은 그날까지의 연속 출석 일수(어제 행이 있으면 어제 streak + 1, 없으면 1)라서 다음 출석은 어제 행 하나만 읽으면 된다.
 * 7일째(streak 이 7의 배수)에 무상 질문권을 주면 그 수를 reward_credits 에 남긴다(지급 원장은 credit_ledger 의 memo='출석 보상').
 * 연속 판단에는 어제 행만 쓰므로 오래된 행은 정리 작업(ops.cleanup)이 지운다
 */
export const attendance = sqliteTable(
  'attendance',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** KST 날짜 'YYYY-MM-DD' */
    date: text('date').notNull(),
    /** 그날까지의 연속 출석 일수(1부터) */
    streak: integer('streak').notNull(),
    /** 이날 출석 보상으로 준 질문권 수(대부분 0) */
    rewardCredits: integer('reward_credits').notNull().default(0),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [uniqueIndex('attendance_user_date_uq').on(t.userId, t.date), index('attendance_date_idx').on(t.date)],
);

/**
 * 쓰지 않는 표 — 예전의 '오늘의 무료 질문'(회원이 KST 하루에 1번 질문권 없이 AI 상담을 쓴 기록, 쓴 질문마다 한 행).
 * 2026-12-15 에 이 기능을 없애고 매일 20:00 KST 무상 질문권 지급(modules/dailyTicket/service.ts)으로 바꾸면서 새 행을 쓰지 않는다.
 * 표와 이 정의는 남겨 둔다: 표를 지우는 마이그레이션을 배포와 따로 맞춰 적용해야 하는 일을 만들지 않고, 운영에 남아 있는 행을
 * 정리 작업(ops.cleanup, 7일 지난 행)과 탈퇴 처리(users.deleteAccount)가 계속 지우게 하려는 것이다(docs/decisions/2026-12-daily-evening-ticket.md).
 * 질문 내용은 담지 않는다(ref_id 는 질문 ID)
 */
export const dailyFreeChats = sqliteTable(
  'daily_free_chats',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** KST 날짜 'YYYY-MM-DD' */
    date: text('date').notNull(),
    /** 무료로 물은 질문(chat_messages) ID */
    refId: text('ref_id').notNull(),
    /** 무료를 되돌린 시각(AI 장애·문체 검사 탈락) */
    refundedAt: integer('refunded_at'),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [index('daily_free_chats_user_date_idx').on(t.userId, t.date), uniqueIndex('daily_free_chats_ref_uq').on(t.refId), index('daily_free_chats_date_idx').on(t.date)],
);

/**
 * 문의(docs/features/support.md) — 사용자가 /support 에서 남기고 관리자가 /admin/inquiries 에서 답한다. 게스트도 남길 수 있다.
 * 본문·연락받을 이메일은 개인정보가 섞일 수 있어 로그·운영 알림에 넣지 않는다.
 * 게스트가 로그인하면 회원 계정으로 옮기고(users.mergeGuestInto), 탈퇴하면 바로 지운다(users.deleteAccount).
 * 처리를 마친(답변 완료·처리 완료) 문의는 마지막으로 바뀐 때부터 3년이 지나면 정리 작업(ops.cleanup)이 지운다
 */
export const inquiries = sqliteTable(
  'inquiries',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** error | feedback | refund */
    type: text('type').notNull(),
    /** 문의 본문(최대 2,000자) */
    body: text('body').notNull(),
    /** 답변 알림을 받을 이메일(선택) */
    contactEmail: text('contact_email'),
    /** 관련 주문(선택, 그 사용자의 주문만) */
    orderId: text('order_id'),
    /** open(답변 대기) | answered(답변 완료) | closed(처리 완료) */
    status: text('status').notNull().default('open'),
    answer: text('answer'),
    answeredAt: integer('answered_at'),
    ...timestamps,
  },
  (t) => [index('inquiries_user_idx').on(t.userId, t.createdAt), index('inquiries_status_idx').on(t.status, t.createdAt)],
);

export const reports = sqliteTable(
  'reports',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    profileId: text('profile_id').notNull(),
    partnerProfileId: text('partner_profile_id'),
    type: text('type').notNull(),
    year: integer('year'),
    title: text('title').notNull(),
    /** ReadingSection[] JSON */
    content: text('content', { mode: 'json' }).$type<unknown>().notNull(),
    /** 'rule' | 'ai' | 'polishing'(규칙 기반 본문을 저장해 두고 AI 가 다듬는 중 — 끝나면 'ai' 또는 'rule') */
    generator: text('generator').notNull(),
    model: text('model'),
    /**
     * AI 다듬기 진행 — 끝낸 덩어리 / 전체. 요청마다 다른 인스턴스가 받으므로 메모리가 아니라 DB 에 둔다.
     * 택일(type='taekil')은 덩어리로 나누지 않으므로 polishDone 을 AI 다듬기 시도 횟수로 쓴다(modules/taekil/service.ts)
     */
    polishDone: integer('polish_done').notNull().default(0),
    polishTotal: integer('polish_total').notNull().default(0),
    /**
     * 다듬기 담당 기한(epoch ms) — 이 시각까지 진행 소식이 없으면 끊긴 것으로 보고 다시 맡는다.
     * 택일은 AI 다듬기를 다시 시도할 수 있는 시각으로 쓴다(맡을 때 미뤄 두고, 실패하면 재시도 간격이 된다)
     */
    polishLeaseUntil: integer('polish_lease_until'),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [
    index('reports_user_idx').on(t.userId),
    // 같은 대상(사람·종류·연도·상대)의 리포트는 하나만 — 결제 직후 미리 만들기와 첫 열람이 겹쳐도 두 번 만들지 않는다.
    // 택일 결과는 같은 사람으로 여러 번 볼 수 있어 제외
    uniqueIndex('reports_target_uq')
      .on(t.userId, t.profileId, t.type, sql`coalesce("year", 0)`, sql`coalesce("partner_profile_id", '')`)
      .where(sql`"type" <> 'taekil'`),
    // 택일 — 하루 생성 수 세기·목록(사용자·종류·시각)과, 같은 입력 판정(content.key)을 행 전체를 읽지 않고 찾는다.
    // 같은 입력 판정은 유니크로 두지 않는다 — 이미 쌓인 중복 행(결제된 것일 수 있음)을 지우지 않고 마이그레이션하려고
    index('reports_user_type_created_idx').on(t.userId, t.type, t.createdAt),
    index('reports_taekil_key_idx').on(t.userId, sql`json_extract("content", '$.key')`),
  ],
);

export const chatMessages = sqliteTable(
  'chat_messages',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    profileId: text('profile_id').notNull(),
    /** 대화방의 상담사(packages/shared/src/counselors.ts) — 상담사마다 방이 따로다. 2026-12-16 전의 대화는 모두 진(jin)의 방 */
    counselor: text('counselor').notNull().default('jin'),
    role: text('role').notNull(),
    content: text('content').notNull(),
    /**
     * 사용자 질문 줄에만 — 대화방에 들어온 경로(CHAT_SOURCES: list·today·draw). 화면이 모르면 null(마이그레이션 0018 전 기록도 null).
     * 관리자 상담 화면(/admin/counseling)이 개수만 센다
     */
    source: text('source'),
    /**
     * 상담사 답 줄에만 — 답의 종류(CHAT_REPLY_KINDS: ai·rule·filtered·crisis). 0018 전의 답은 null('기록 전'으로 센다)
     */
    replyKind: text('reply_kind'),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch() * 1000)`),
  },
  // created_at 은 관리자 상담 집계가 기간으로 읽는다
  (t) => [index('chat_messages_room_idx').on(t.userId, t.profileId, t.counselor), index('chat_messages_created_idx').on(t.createdAt)],
);

export const tarotReadings = sqliteTable(
  'tarot_readings',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** 사주 결합 해석에 쓴 프로필 (삭제돼도 리딩은 남는다) */
    profileId: text('profile_id'),
    /** daily | three | feelings5 | reunion5 | yesno | choice | compat | celtic */
    spread: text('spread').notNull(),
    topic: text('topic'),
    question: text('question'),
    /** 같은 날 같은 질문 다시 뽑기 방지 키: spread|topic|정규화한 질문 */
    questionKey: text('question_key').notNull(),
    /** KST 날짜 YYYY-MM-DD */
    dateKey: text('date_key').notNull(),
    /** [{ index, orientation }] — 펼침 순서 */
    cards: text('cards', { mode: 'json' }).$type<{ index: number; orientation: 'upright' | 'reversed' }[]>().notNull(),
    /** 덱 토큰 지문 — 같은 토큰으로 두 번 뽑지 못하게 (오늘의 카드는 null) */
    deckFingerprint: text('deck_fingerprint'),
    /** AI 종합 문단(유료 열람 시 1회 생성 후 저장) */
    aiParagraphs: text('ai_paragraphs', { mode: 'json' }).$type<string[]>(),
    model: text('model'),
    /** AI 종합 문단 시도 횟수 — 실패가 이어져도 정해진 횟수까지만 부른다(modules/tarot/service.ts) */
    aiAttempts: integer('ai_attempts').notNull().default(0),
    /** AI 종합 문단을 다시 시도할 수 있는 시각(epoch ms) — 맡을 때 미뤄 두어 다른 요청이 겹쳐 부르지 않고, 실패하면 재시도 간격이 된다 */
    aiRetryAt: integer('ai_retry_at'),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch() * 1000)`),
    /** 궁합 타로 — 함께 본 상대 프로필 (삭제돼도 리딩은 남는다) */
    partnerProfileId: text('partner_profile_id'),
    /** 양자택일 선택지 { a, b } */
    options: text('options', { mode: 'json' }).$type<{ a: string; b: string }>(),
    /**
     * 뽑을 때의 사주(이름·출생 정보) — 나중에 프로필을 고쳐도 산 리딩의 사주 섹션이 바뀌지 않게 이것으로 계산한다.
     * 프로필을 지우면 비운다(지운 사람의 출생 정보를 남기지 않는다). 없으면(이전 리딩) 지금 프로필로 계산한다
     */
    sajuSnapshot: text('saju_snapshot', { mode: 'json' }).$type<TarotSajuSnapshot>(),
  },
  (t) => [
    index('tarot_readings_user_idx').on(t.userId, t.createdAt),
    uniqueIndex('tarot_readings_question_uq').on(t.userId, t.dateKey, t.questionKey),
    uniqueIndex('tarot_readings_deck_uq').on(t.deckFingerprint),
  ],
);

export const pushTokens = sqliteTable(
  'push_tokens',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    token: text('token').notNull(),
    platform: text('platform').notNull(),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch() * 1000)`),
  },
  (t) => [uniqueIndex('push_tokens_token_uq').on(t.token)],
);

export const webhookEvents = sqliteTable('webhook_events', {
  id: text('id').primaryKey(),
  provider: text('provider').notNull(),
  eventType: text('event_type').notNull(),
  payload: text('payload', { mode: 'json' }).$type<unknown>().notNull(),
  processedAt: integer('processed_at'),
  createdAt: integer('created_at').notNull().default(sql`(unixepoch() * 1000)`),
});

/** 서버가 관리하는 작은 값들 — 예: 상품 카탈로그 지문(catalog_hash, 바뀌었을 때만 다시 넣는다) */
export const appMeta = sqliteTable('app_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

/**
 * 이메일 로그인 실패 횟수(계정 단위 무차별 대입 방지, modules/auth/loginThrottle.ts).
 * IP 기준 요청 제한(Cloudflare Rate Limiting)은 느슨하고 IP 를 바꾸면 피할 수 있어서 따로 센다.
 * 이메일 원문 대신 SHA-256 해시를 키로 쓰고, 로그인에 성공하면 지운다.
 */
export const loginFailures = sqliteTable('login_failures', {
  emailHash: text('email_hash').primaryKey(),
  count: integer('count').notNull(),
  /** 이번 집계 창이 시작된 시각(epoch ms) */
  windowStart: integer('window_start').notNull(),
});

/**
 * 가입 이메일 인증번호(modules/auth/emailVerification.ts) — 인증번호를 보낼 때마다 한 행.
 * 이메일 원문 대신 정규화한 이메일의 SHA-256, 인증번호는 서버 비밀로 만든 HMAC, 가입용 일회 토큰은 SHA-256 만 둔다.
 * 같은 이메일의 가장 최근 행만 확인에 쓰고, 지난 행은 발송 횟수 제한(1시간 5번)을 세는 데만 쓴다. 매일 정리 작업이 만료 하루 지난 행을 지운다
 */
export const emailVerifications = sqliteTable(
  'email_verifications',
  {
    id: text('id').primaryKey(),
    emailHash: text('email_hash').notNull(),
    codeHash: text('code_hash').notNull(),
    /** 확인 시도 횟수 — 확인할 때마다 비교 전에 먼저 센다(동시 요청으로 한도를 넘겨 맞혀 보지 못하게) */
    attempts: integer('attempts').notNull().default(0),
    /** 인증번호 만료 시각(발송 + 10분) */
    expiresAt: integer('expires_at').notNull(),
    sentAt: integer('sent_at').notNull(),
    verifiedAt: integer('verified_at'),
    /** 가입용 일회 토큰의 SHA-256 — 인증번호가 맞으면 만든다 */
    tokenHash: text('token_hash'),
    /** 가입용 토큰 만료 시각(확인 + 30분) */
    tokenExpiresAt: integer('token_expires_at'),
    /** 가입에 쓴 시각 — 한 번 쓰면 다시 쓸 수 없다 */
    usedAt: integer('used_at'),
  },
  (t) => [index('email_verifications_email_idx').on(t.emailHash, t.sentAt), uniqueIndex('email_verifications_token_uq').on(t.tokenHash)],
);

/**
 * 운영 집계(modules/ops/service.ts) — 하루 단위 횟수(d:<KST 날짜>:<이름>)와 알림 묶음 창(b:<종류>:<창 번호>).
 * 하루 요약이 읽고, 오래된 행은 매일 지운다. 개인정보는 넣지 않는다.
 */
export const opsCounters = sqliteTable('ops_counters', {
  key: text('key').primaryKey(),
  value: integer('value').notNull().default(0),
  /** 묶음 창의 알림 문구(창이 끝난 뒤 '같은 알림 N건 더'를 보낼 때 쓴다) */
  note: text('note'),
  updatedAt: integer('updated_at').notNull(),
});

/**
 * 예약 실행 기록(worker.ts 의 run, modules/adminOps) — 예약 작업 하나가 실행될 때마다 한 행.
 * 관리자 운영 상태 화면(/admin/ops)이 일마다 마지막 실행·실패 수·지연을 본다.
 * error 에는 오류 이름과 짧은 메시지만(200자) 넣고 개인정보·질문 내용은 넣지 않는다. 90일 지난 행은 ops.cleanup 이 지운다
 */
export const cronRuns = sqliteTable(
  'cron_runs',
  {
    id: text('id').primaryKey(),
    /** 작업 이름(예: '매일 저녁 질문권') — modules/adminOps/service.ts CRON_JOBS */
    name: text('name').notNull(),
    startedAt: integer('started_at').notNull(),
    finishedAt: integer('finished_at').notNull(),
    /** 1 성공, 0 실패 */
    ok: integer('ok').notNull(),
    error: text('error'),
    /**
     * 실행 결과 수치(JSON, 개인정보 없이 숫자·날짜만) — 결과를 돌려주는 작업만 남긴다.
     * 매일 저녁 질문권: { date, members(대상 회원), granted(지급), skipped(무상 잔액 상한이라 건너뜀), already(그날 이미 받음), failedChunks }
     * 마이그레이션 0019 전의 기록은 null 이다
     */
    result: text('result', { mode: 'json' }).$type<Record<string, number | string | null>>(),
  },
  (t) => [index('cron_runs_name_idx').on(t.name, t.startedAt), index('cron_runs_started_idx').on(t.startedAt)],
);

/**
 * 상담사별 설정(modules/adminPersonas) — 관리자가 /admin/personas 에서 바꾼다. 행이 없는 상담사는 기본값(목록에 보임)이다.
 * 진(기본 상담사)은 끌 수 없다
 */
export const counselorSettings = sqliteTable('counselor_settings', {
  /** 상담사 키(CHAT_COUNSELORS) */
  counselor: text('counselor').primaryKey(),
  /** 1 목록에 보임, 0 숨김(숨긴 상담사에게는 새 질문을 받지 않고 지난 대화는 볼 수 있다) */
  visible: integer('visible', { mode: 'boolean' }).notNull().default(true),
  updatedAt: integer('updated_at').notNull(),
  /** 바꾼 관리자 사용자 ID — 관리자 토큰(x-admin-token)으로 바꿨으면 null */
  updatedBy: text('updated_by'),
});

/**
 * 상담사 말투 점검 기록(modules/adminPersonas) — 관리자가 /admin/personas 에서 '말투 점검 실행'을 누를 때마다 한 행.
 * 고정된 예시 질문 다섯 개와 예시 사주(실제 사용자 정보 아님)로 받은 답과 자동 판정만 담는다.
 * status='running' 행은 같은 상담사의 점검을 동시에 두 번 돌리지 못하게 막는 잠금이기도 하다(PERSONA_EVAL_LOCK_MS 가 지나면 끝난 것으로 본다)
 */
export const personaEvals = sqliteTable(
  'persona_evals',
  {
    id: text('id').primaryKey(),
    counselor: text('counselor').notNull(),
    model: text('model').notNull(),
    /** running | done | failed */
    status: text('status').notNull(),
    ranAt: integer('ran_at').notNull(),
    finishedAt: integer('finished_at'),
    /** 실행한 관리자 사용자 ID — 관리자 토큰으로 실행했으면 null */
    adminId: text('admin_id'),
    /** 판정 요약(PersonaEvalSummary) — 끝난 뒤에 적는다 */
    summary: text('summary', { mode: 'json' }).$type<unknown>(),
    /** 질문과 답 전문·답마다의 판정(AdminPersonaEvalAnswerDto[]) */
    answers: text('answers', { mode: 'json' }).$type<unknown>(),
  },
  (t) => [index('persona_evals_counselor_idx').on(t.counselor, t.ranAt), index('persona_evals_ran_idx').on(t.ranAt)],
);

/**
 * 원자적 쓰기 묶음의 전제 확인용(db/atomic.ts) — 행은 쌓이지 않는다.
 * 전제가 깨졌으면 NULL 을 넣으려다 NOT NULL 위반으로 묶음 전체가 취소된다.
 */
export const atomicGuards = sqliteTable('atomic_guards', {
  guardFailed: integer('guard_failed').notNull(),
});

export type User = typeof users.$inferSelect;
export type Profile = typeof profiles.$inferSelect;
export type Product = typeof products.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type CompatInvite = typeof compatInvites.$inferSelect;
export type Attendance = typeof attendance.$inferSelect;
export type Inquiry = typeof inquiries.$inferSelect;
export type Report = typeof reports.$inferSelect;
export type TarotReading = typeof tarotReadings.$inferSelect;
