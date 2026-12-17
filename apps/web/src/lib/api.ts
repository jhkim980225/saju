/**
 * API 클라이언트 — Bearer 토큰 자동 첨부, 401 시 refresh 토큰으로 1회 재시도.
 * 웹/앱 공용(쿠키에 의존하지 않음). 기본 주소는 VITE_API_BASE_URL, 없으면 같은 출처의 /api/v1.
 */
import type {
  AdminStatsDays,
  AdminOrderListDto,
  AdminOrderStatusFilter,
  AdminUserDetailDto,
  AdminUserKind,
  AdminUserListDto,
  AdminStatsDto,
  AuthTokensDto,
  LoginMethodsDto,
  ChatCounselor,
  ChatMessageDto,
  ChatContextDto,
  ChatReplyDto,
  ChatRoomDto,
  CheckoutDto,
  CompatibilityDto,
  CompatibilityRequestDto,
  DailyFortuneDto,
  FortuneMonthDto,
  FortuneMonthRequestDto,
  LoginDto,
  ManseDto,
  OrderCreateDto,
  OrderDto,
  RefundReason,
  PaymentConfirmDto,
  PaymentResultDto,
  ProductDto,
  ProfileCreateDto,
  ProfileDto,
  ProfileUpdateDto,
  PublicConfigDto,
  ReadingDto,
  ReportCreateDto,
  ReportDto,
  ReportProgressDto,
  ReportSummaryDto,
  SampleReportDto,
  SajuChart,
  SignupDto,
  SendEmailCodeResultDto,
  VerifyEmailCodeDto,
  VerifyEmailCodeResultDto,
  ResetPasswordDto,
  ChangePasswordDto,
  TarotDrawDto,
  TarotHistoryItemDto,
  TarotReadingDto,
  TarotShuffleDto,
  TarotShuffleResultDto,
  UserDto,
  WalletDto,
  AttendanceDto,
  YearlyFortuneDto,
  CompatInviteAcceptDto,
  CompatInviteAcceptResultDto,
  CompatInviteCreateDto,
  CompatInviteLinkDto,
  CompatInviteListDto,
  CompatInvitePublicDto,
  CompatInviteResultDto,
  BirthInputDto,
  FreeFortunePeriod,
  HoroscopeDto,
  HoroscopeOverviewDto,
  ZodiacFortuneDto,
  ZodiacOverviewDto,
  TaekilCreateDto,
  TaekilResultDto,
  TaekilSummaryDto,
  AdminInquiryDetailDto,
  AdminInquiryListDto,
  AdminInquiryStatusFilter,
  AdminInquiryTypeFilter,
  AdminInquiryUpdateDto,
  InquiryCreateDto,
  InquiryDto,
  InquirySummaryDto,
} from '@saju/shared';
import type { DreamInterpretDto, DreamInterpretationDto } from '@saju/shared/dream';
import type { AdminContentDto } from '@saju/shared';
import type { AdminCounselingDto, AdminPersonaDto, AdminPersonaEvalDetailDto, AdminPersonasDto, ChatCounselorsDto, ChatSource } from '@saju/shared';
import { API_BASE } from './config';
import { t } from './copy';
import { IS_TOSS } from './platform';
import { ensureSession, reloadSessionFromStorage, useSession } from './session';

export { API_BASE };

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

const HANGUL = /[가-힣]/;

/** 응답에 쓸 만한 오류 문구가 없을 때 상태 코드로 고르는 안내 */
function statusMessage(status: number): string {
  if (status === 429) return t('error.tooMany');
  if (status === 408 || status === 504 || status === 524) return t('error.timeout.title');
  return t('error.server.title');
}

/**
 * 화면에 보여 줄 오류 문구 — 서버가 준 한국어 안내(ApiError)와 우리 코드가 일부러 던진 한국어 오류만 그대로 쓰고,
 * 그 밖의 예외(TypeError·SyntaxError·외부 SDK 의 영어 메시지 등)는 기술적인 내용이 보이지 않게 fallback 으로 바꾼다.
 */
export function friendlyMessage(e: unknown, fallback: string = t('error.server.title')): string {
  if (e instanceof Error && e.message && HANGUL.test(e.message)) return e.message;
  return fallback;
}

type Auth = 'none' | 'optional' | 'required';

let refreshing: Promise<boolean> | null = null;

async function refreshTokens(): Promise<boolean> {
  // 다른 탭이 이미 회전한 토큰이 저장소에 있으면 그것을 쓴다
  reloadSessionFromStorage();
  const { refreshToken, setTokens, clear } = useSession.getState();
  if (!refreshToken) return false;
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        clear();
        return false;
      }
      setTokens((await res.json()) as AuthTokensDto);
      return true;
    } catch {
      return false;
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

export async function request<T>(method: string, path: string, opts: { body?: unknown; auth?: Auth; retry?: boolean } = {}): Promise<T> {
  const auth = opts.auth ?? 'optional';
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const token = useSession.getState().accessToken;
  if (auth !== 'none' && token) headers.authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { method, headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  } catch {
    throw new ApiError(0, 'NETWORK', '인터넷 연결이 불안정해요');
  }

  if (res.status === 401 && auth !== 'none' && opts.retry !== false && useSession.getState().refreshToken) {
    if (await refreshTokens()) return request<T>(method, path, { ...opts, retry: false });
    // 토스 미니앱: 로그인 화면이 없으므로 갱신에 실패하면 토스 계정으로 다시 들어와 한 번 더 요청한다
    if (IS_TOSS && !useSession.getState().accessToken) {
      await ensureSession().catch(() => undefined);
      if (useSession.getState().accessToken) return request<T>(method, path, { ...opts, retry: false });
    }
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text().catch(() => '');
  // Cloudflare 오류 페이지(502·503·1101 등)처럼 JSON 이 아닌 응답도 온다 — 파싱 오류 문구가 화면에 보이지 않게 한다
  let data: unknown = null;
  try {
    data = text ? (JSON.parse(text) as unknown) : null;
  } catch {
    if (res.ok) throw new ApiError(res.status, 'BAD_RESPONSE', t('error.server.title'));
  }
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    const message = err?.message && HANGUL.test(err.message) ? err.message : statusMessage(res.status);
    throw new ApiError(res.status, err?.code ?? 'UNKNOWN', message, err?.details);
  }
  return data as T;
}

const get = <T>(path: string, auth?: Auth) => request<T>('GET', path, { auth });
const post = <T>(path: string, body?: unknown, auth?: Auth) => request<T>('POST', path, { body: body ?? {}, auth });

export const api = {
  config: () => get<PublicConfigDto>('/config', 'none'),

  // 인증
  guest: (deviceId: string) => post<AuthTokensDto>('/auth/guest', { deviceId }, 'none'),
  signup: (dto: SignupDto) => post<AuthTokensDto>('/auth/signup', dto),
  /** 가입 이메일 인증 — 서버에 메일이 켜져 있을 때만(/config 의 auth.emailVerification) 쓴다 */
  sendEmailCode: (email: string) => post<SendEmailCodeResultDto>('/auth/email/send-code', { email }, 'none'),
  verifyEmailCode: (dto: VerifyEmailCodeDto) => post<VerifyEmailCodeResultDto>('/auth/email/verify-code', dto, 'none'),
  // 게스트 토큰을 함께 보내면 게스트로 저장한 사주가 로그인 계정으로 옮겨진다
  login: (dto: LoginDto) => post<AuthTokensDto>('/auth/login', dto),
  logout: (refreshToken: string) => post<void>('/auth/logout', { refreshToken }, 'none'),
  oauthUrl: (provider: string, redirectUri: string, state: string) =>
    get<{ url: string }>(`/auth/oauth/${provider}/authorize?redirectUri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}`, 'none'),
  oauthCallback: (provider: string, body: { code: string; state?: string; redirectUri?: string; idToken?: string; name?: string }) =>
    post<AuthTokensDto>(`/auth/oauth/${provider}/callback`, body),
  /** 계정 연결 — 로그인 방법 목록 / 소셜 로그인 연결(동의를 마친 code) / 연결 해제 */
  loginMethods: () => get<LoginMethodsDto>('/auth/identities', 'required'),
  linkOauth: (provider: string, body: { code: string; state?: string; redirectUri?: string; idToken?: string; name?: string }) =>
    post<LoginMethodsDto>(`/auth/oauth/${provider}/link`, body, 'required'),
  unlinkIdentity: (provider: string) => request<LoginMethodsDto>('DELETE', `/auth/identities/${provider}`, { auth: 'required' }),
  me: () => get<UserDto>('/auth/me', 'required'),
  updateMe: (patch: { nickname?: string; marketingConsent?: boolean; pushEnabled?: boolean }) => request<UserDto>('PATCH', '/auth/me', { body: patch, auth: 'required' }),
  deleteMe: () => request<void>('DELETE', '/auth/me', { auth: 'required' }),
  // 비밀번호 — 재설정 메일 요청(가입 여부와 관계없이 200, 메일 미설정이면 501) / 메일 링크 토큰으로 재설정 / 로그인 상태에서 변경
  forgotPassword: (email: string) => post<{ ok: true }>('/auth/password/forgot', { email }, 'none'),
  resetPassword: (dto: ResetPasswordDto) => post<{ ok: true }>('/auth/password/reset', dto, 'none'),
  /** 성공하면 다른 기기 로그인이 끊기고 이 기기용 새 토큰이 온다 */
  changePassword: (dto: ChangePasswordDto) => post<{ ok: true } & Partial<AuthTokensDto>>('/auth/password/change', dto, 'required'),

  // 프로필
  profiles: () => get<ProfileDto[]>('/profiles', 'required'),
  createProfile: (dto: ProfileCreateDto) => post<ProfileDto>('/profiles', dto, 'required'),
  updateProfile: (id: string, dto: ProfileUpdateDto) => request<ProfileDto>('PATCH', `/profiles/${id}`, { body: dto, auth: 'required' }),
  deleteProfile: (id: string) => request<void>('DELETE', `/profiles/${id}`, { auth: 'required' }),

  // 사주
  chart: (body: { birth?: BirthInputDto; profileId?: string }) => post<SajuChart>('/saju/chart', body),
  reading: (body: { birth?: BirthInputDto; profileId?: string; name?: string }) => post<ReadingDto>('/saju/reading', body),
  /** 평생 사주분석서 견본(예시 사주) — 로그인 없이 */
  sampleReport: () => get<SampleReportDto>('/saju/sample-report', 'none'),
  years: (body: { birth?: BirthInputDto; profileId?: string }) =>
    post<{ year: number; ganzhi: string; hangul: string; tenGod: string; score: number; grade: string; gradeLabel: string; yearName: string; theme: string }[]>('/saju/years', body),
  manse: (date?: string) => get<ManseDto>(`/saju/manse${date ? `?date=${date}` : ''}`, 'none'),

  // 운세
  dailyByProfile: (profileId?: string, date?: string) => {
    const q = new URLSearchParams();
    if (profileId) q.set('profileId', profileId);
    if (date) q.set('date', date);
    return get<DailyFortuneDto | { needsProfile: true }>(`/fortune/daily?${q}`, 'required');
  },
  /** name: 풀이에서 부를 이름(비회원 입력) */
  dailyByBirth: (birth: BirthInputDto, date?: string, name?: string) => post<DailyFortuneDto>('/fortune/daily', { birth, date, ...(name ? { name } : {}) }, 'none'),
  /** 이달의 흐름 — 한 달 치 점수·등급·한 줄. 저장한 사주면 로그인 필요, 생년월일이면 로그인 없이 */
  fortuneMonth: (body: FortuneMonthRequestDto) => post<FortuneMonthDto>('/fortune/month', body, body.profileId ? 'required' : 'none'),
  yearly: (profileId: string, year: number) => get<YearlyFortuneDto>(`/fortune/yearly?profileId=${profileId}&year=${year}`, 'required'),
  compatibility: (dto: CompatibilityRequestDto) => post<CompatibilityDto>('/compatibility', dto),

  // 리포트 / 상담
  reports: () => get<ReportSummaryDto[]>('/reports', 'required'),
  report: (id: string) => get<ReportDto>(`/reports/${id}`, 'required'),
  reportProgress: (id: string) => get<ReportProgressDto>(`/reports/${id}/progress`, 'required'),
  createReport: (dto: ReportCreateDto) => post<ReportDto>('/reports', dto, 'required'),
  /** 한 상담사와 나눈 대화(상담사별 대화방) */
  chatHistory: (profileId: string, counselor: ChatCounselor) =>
    get<ChatMessageDto[]>(`/chat?profileId=${encodeURIComponent(profileId)}&counselor=${counselor}`, 'required'),
  /** 상담사 목록의 대화방 요약 — 상담사마다 마지막 메시지(앞 80자)와 시각, 대화가 없으면 null */
  chatRooms: (profileId: string) => get<ChatRoomDto[]>(`/chat/rooms?profileId=${encodeURIComponent(profileId)}`, 'required'),
  /**
   * requestId 는 보낼 때마다 새로 만든다 — 같은 요청이 두 번 도착해도 서버가 질문권을 한 번만 차감한다.
   * counselor: 답할 상담사. context: 대화방에서 받은 맞춤 정보(선택). 답한 칸이 없으면 보내지 않는다.
   * source: 대화방에 들어온 경로(상담사 목록·오늘의 운세·운세 뽑기) — 화면이 알 때만 보낸다(관리자 상담 화면이 센다)
   */
  chatSend: (body: { profileId: string; counselor: ChatCounselor; message: string; requestId: string; context?: ChatContextDto; source?: ChatSource }) => {
    const { context, source, ...rest } = body;
    return post<ChatReplyDto>('/chat', { ...rest, ...(context && Object.keys(context).length > 0 ? { context } : {}), ...(source ? { source } : {}) }, 'required');
  },
  /** 목록에 보이는 상담사(공개) — 관리자가 숨긴 상담사는 빠진다 */
  chatCounselors: () => get<ChatCounselorsDto>('/chat/counselors', 'none'),
  /** 이 프로필로 한 상담사와 나눈 대화만 지운다(다른 상담사의 방은 그대로) */
  chatClear: (profileId: string, counselor: ChatCounselor) =>
    request<void>('DELETE', `/chat?profileId=${encodeURIComponent(profileId)}&counselor=${counselor}`, { auth: 'required' }),

  // 타로
  tarotDaily: (profileId?: string) => get<TarotReadingDto>(`/tarot/daily${profileId ? `?profileId=${profileId}` : ''}`, 'required'),
  tarotShuffle: (dto: TarotShuffleDto) => post<TarotShuffleResultDto>('/tarot/shuffle', dto, 'required'),
  tarotDraw: (dto: TarotDrawDto) => post<TarotReadingDto>('/tarot/readings', dto, 'required'),
  tarotReading: (id: string) => get<TarotReadingDto>(`/tarot/readings/${id}`, 'required'),
  tarotHistory: () => get<TarotHistoryItemDto[]>('/tarot/readings', 'required'),
  tarotDelete: (id: string) => request<void>('DELETE', `/tarot/readings/${id}`, { auth: 'required' }),

  // 꿈해몽 — 사전은 @saju/shared/dream 을 화면에서 직접 쓰고, AI 꿈풀이만 서버에 묻는다
  dreamInterpret: (dto: DreamInterpretDto) => post<DreamInterpretationDto>('/dream/interpret', dto, 'required'),

  // 커머스
  products: () => get<ProductDto[]>('/products'),
  wallet: () => get<WalletDto>('/wallet', 'required'),
  orders: () => get<OrderDto[]>('/orders', 'required'),
  /** 관리자 통계(관리자 계정만) */
  adminStats: (days: AdminStatsDays) => get<AdminStatsDto>(`/admin/stats?days=${days}`, 'required'),
  adminOps: (days: AdminStatsDays) => get<import('@saju/shared').AdminOpsDto>(`/admin/ops?days=${days}`, 'required'),
  adminTodo: () => get<import('@saju/shared').AdminTodoDto>('/admin/todo', 'required'),
  adminCredits: (days: AdminStatsDays) => get<import('@saju/shared').AdminCreditsDto>(`/admin/credits?days=${days}`, 'required'),
  adminMarketing: () => get<import('@saju/shared').AdminMarketingDto>('/admin/marketing', 'required'),
  adminUsers: (q: { q?: string; kind: AdminUserKind; page: number }) => get<AdminUserListDto>(`/admin/users?${new URLSearchParams({ ...(q.q ? { q: q.q } : {}), kind: q.kind, page: String(q.page) })}`, 'required'),
  adminUser: (id: string) => get<AdminUserDetailDto>(`/admin/users/${encodeURIComponent(id)}`, 'required'),
  adminOrders: (q: { q?: string; status: AdminOrderStatusFilter; page: number }) => get<AdminOrderListDto>(`/admin/orders?${new URLSearchParams({ ...(q.q ? { q: q.q } : {}), status: q.status, page: String(q.page) })}`, 'required'),
  adminGrantCredits: (id: string, amount: number, memo: string) => post<{ credits: number }>(`/admin/users/${encodeURIComponent(id)}/credits`, { amount, memo }, 'required'),
  adminRefund: (orderId: string, reason: string) => post<OrderDto>(`/admin/orders/${encodeURIComponent(orderId)}/refund`, { reason }, 'required'),
  order: (id: string) => get<OrderDto>(`/orders/${encodeURIComponent(id)}`, 'required'),
  requestRefund: (id: string, reason: RefundReason) => post<OrderDto>(`/orders/${encodeURIComponent(id)}/refund-request`, { reason }, 'required'),
  createOrder: (dto: OrderCreateDto) => post<CheckoutDto>('/orders', dto, 'required'),
  /** 사주 없이 먼저 결제한 리포트를 이 사주로 연다 */
  assignPendingTargets: (profileId: string) => post<{ assigned: number }>('/orders/pending-targets/assign', { profileId }, 'required'),
  confirmPayment: (dto: PaymentConfirmDto) => post<PaymentResultDto>('/payments/confirm', dto, 'required'),
  failPayment: (orderId: string, code?: string, message?: string) => post<OrderDto>('/payments/fail', { orderId, code, message }, 'required'),
  verifyIap: (body: { platform: 'ios' | 'android'; productId: string; receipt: string; profileId?: string; readingId?: string }) =>
    post<PaymentResultDto>('/payments/iap/verify', body, 'required'),
  /** 스토어 결제창을 띄우기 전 확인 — 판매 중지·한도 초과·이미 가진 콘텐츠면 409 */
  checkIap: (body: { platform: 'ios' | 'android'; productId: string; profileId?: string; readingId?: string }) => post<{ ok: true }>('/payments/iap/check', body, 'required'),

  // 궁합 초대 링크 — 토큰은 주소가 아니라 본문으로 보낸다(요청 로그에 남지 않게)
  compatInvites: () => get<CompatInviteListDto>('/compat-invites', 'required'),
  createCompatInvite: (dto: CompatInviteCreateDto) => post<CompatInviteLinkDto>('/compat-invites', dto, 'required'),
  /** 링크 다시 만들기 — 전 링크는 열리지 않는다 */
  compatInviteLink: (id: string) => post<CompatInviteLinkDto>(`/compat-invites/${encodeURIComponent(id)}/link`, {}, 'required'),
  compatInviteLookup: (token: string) => post<CompatInvitePublicDto>('/compat-invites/lookup', { token }),
  acceptCompatInvite: (dto: CompatInviteAcceptDto) => post<CompatInviteAcceptResultDto>('/compat-invites/accept', dto, 'required'),
  compatInviteResult: (id: string) => get<CompatInviteResultDto>(`/compat-invites/${encodeURIComponent(id)}/result`, 'required'),
  /** 공유 그만두기(받은 사람) */
  revokeCompatInvite: (id: string) => post<void>(`/compat-invites/${encodeURIComponent(id)}/revoke`, {}, 'required'),
  /** 초대 지우기(초대한 사람) */
  deleteCompatInvite: (id: string) => request<void>('DELETE', `/compat-invites/${encodeURIComponent(id)}`, { auth: 'required' }),

  // 푸시
  registerPush: (token: string, platform: 'web' | 'ios' | 'android') => post<void>('/push/tokens', { token, platform }, 'required'),
  unregisterPush: (token: string) => request<void>('DELETE', '/push/tokens', { body: { token }, auth: 'required' }),
  rewardStatus: () => get<{ used: number; limit: number; remaining: number; creditsPerReward: number }>('/rewards/status', 'required'),
  // 문의하기 — 게스트 토큰도 된다(남기기 전에 ensureSession)
  createInquiry: (dto: InquiryCreateDto) => post<InquiryDto>('/support/inquiries', dto, 'required'),
  inquiries: () => get<InquirySummaryDto[]>('/support/inquiries', 'required'),
  inquiry: (id: string) => get<InquiryDto>(`/support/inquiries/${encodeURIComponent(id)}`, 'required'),
  adminInquiries: (q: { q?: string; type: AdminInquiryTypeFilter; status: AdminInquiryStatusFilter; page: number }) =>
    get<AdminInquiryListDto>(`/admin/inquiries?${new URLSearchParams({ ...(q.q ? { q: q.q } : {}), type: q.type, status: q.status, page: String(q.page) })}`, 'required'),
  adminInquiry: (id: string) => get<AdminInquiryDetailDto>(`/admin/inquiries/${encodeURIComponent(id)}`, 'required'),
  adminUpdateInquiry: (id: string, dto: AdminInquiryUpdateDto) => request<AdminInquiryDetailDto>('PATCH', `/admin/inquiries/${encodeURIComponent(id)}`, { body: dto, auth: 'required' }),
  adminContent: () => get<AdminContentDto>('/admin/content', 'required'),
  adminCounseling: (days: AdminStatsDays) => get<AdminCounselingDto>(`/admin/counseling?days=${days}`, 'required'),
  adminPersonas: () => get<AdminPersonasDto>('/admin/personas', 'required'),
  adminSetPersonaVisible: (counselor: ChatCounselor, visible: boolean) => request<AdminPersonaDto>('PATCH', `/admin/personas/${counselor}`, { body: { visible }, auth: 'required' }),
  /** 말투 점검 — 실제 모델을 예시 질문 수만큼 부른다(비용이 든다) */
  adminRunPersonaEval: (counselor: ChatCounselor) => post<AdminPersonaEvalDetailDto>(`/admin/personas/${counselor}/eval`, {}, 'required'),
  adminPersonaEval: (counselor: ChatCounselor, id: string) => get<AdminPersonaEvalDetailDto>(`/admin/personas/${counselor}/evals/${encodeURIComponent(id)}`, 'required'),

  /** 오늘(KST) 출석 — 같은 날 여러 번 불러도 한 번만 기록·지급한다 */
  attendanceCheck: () => post<AttendanceDto>('/attendance/check', {}, 'required'),

  // 띠별·별자리 운세 (공개 콘텐츠, 로그인 불필요)
  zodiacOverview: (period: FreeFortunePeriod, date: string) => get<ZodiacOverviewDto>(`/zodiac?period=${period}&date=${date}`, 'none'),
  zodiac: (slug: string, period: FreeFortunePeriod, date: string) => get<ZodiacFortuneDto>(`/zodiac/${slug}?period=${period}&date=${date}`, 'none'),
  horoscopeOverview: (period: FreeFortunePeriod, date: string) => get<HoroscopeOverviewDto>(`/horoscope?period=${period}&date=${date}`, 'none'),
  horoscope: (slug: string, period: FreeFortunePeriod, date: string) => get<HoroscopeDto>(`/horoscope/${slug}?period=${period}&date=${date}`, 'none'),
  // 택일
  taekilCreate: (dto: TaekilCreateDto) => post<TaekilResultDto>('/taekil', dto, 'required'),
  taekilList: () => get<TaekilSummaryDto[]>('/taekil', 'required'),
  taekilGet: (id: string) => get<TaekilResultDto>(`/taekil/${id}`, 'required'),
};
