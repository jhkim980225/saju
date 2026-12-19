/**
 * 분석/전환 추적 — GA4(gtag.js) · Meta Pixel · Kakao Pixel · Cloudflare Web Analytics.
 *
 * - 키(VITE_GA4_MEASUREMENT_ID / VITE_META_PIXEL_ID / VITE_KAKAO_PIXEL_ID / VITE_CF_BEACON_TOKEN)가 없는 매체는 스크립트를 로드하지 않고 아무 것도 보내지 않는다.
 * - Cloudflare Web Analytics 는 쿠키 없이 방문 페이지·유입 경로만 세는 방문 통계다. 이벤트는 보내지 않고, SPA 화면 이동은 비콘이 스스로 센다(spa:true).
 * - 개발 모드(import.meta.env.DEV)는 디버그 모드: 스크립트를 로드하지 않고 매체별로 "보낼 내용"을 console.debug 로만 출력한다.
 * - SPA 이므로 GA4 자동 page_view 는 끄고(send_page_view:false) 라우트 변경 때 track('page_view') 로 수동 전송한다(App.tsx RootLayout).
 *   Meta Pixel 의 history 자동 PageView 도 끈다(disablePushState) — 중복 집계 방지.
 * - 개인정보(생년월일·이메일·이름·전화번호 등)는 보내지 않는다: sanitize() 가 키 이름/값 형태로 걸러내고,
 *   page_location 은 utm_* 등 캠페인 파라미터와 ref(결과 이미지 카드로 들어온 유입, 예: card_saju)만 남기고 나머지 쿼리(OAuth code, 결제키 등)와 해시를 지운다.
 * - purchase / checkout_started 는 props.price(또는 value, 원 단위)를 value 로, currency 는 항상 'KRW'.
 *   props.orderId 가 있으면 GA4 transaction_id · Meta eventID 로 쓰고, 같은 주문의 purchase 는 이 기기에서 한 번만 보낸다
 *   (결제 확인 화면을 다시 열어도 중복 없음 — 주문 ID 로 거르지 못하는 카카오 픽셀 포함).
 * - 그로블 결제는 결제 확인 화면이 결제 완료를 보기 전에 닫히면 전환이 빠진다. 그래서 다음 시작 때 recoverWebPurchase 가
 *   이 기기에 남은 결제 대기 주문(하루 안)을 주문 목록으로 한 번 확인해, 결제됐으면 그때 purchase 를 보낸다.
 *
 * 이벤트 매핑 표
 * | AnalyticsEvent       | GA4 (gtag)                     | Meta Pixel (fbq)                | Kakao Pixel                   |
 * |----------------------|--------------------------------|---------------------------------|-------------------------------|
 * | page_view            | page_view (수동, page_location) | PageView                        | pageView()                    |
 * | birth_submitted      | birth_submitted                | —                               | —                             |
 * | reading_viewed       | reading_viewed                 | ViewContent {content_name}      | viewContent({id:'reading'})   |
 * | daily_viewed         | daily_viewed                   | ViewContent {content_name}      | viewContent({id:'daily'})     |
 * | compatibility_viewed | compatibility_viewed           | ViewContent {content_name}      | viewContent({id:'compat...'}) |
 * | paywall_viewed       | paywall_viewed                 | —                               | —                             |
 * | checkout_started     | begin_checkout {value, KRW}    | InitiateCheckout {value, KRW}   | —                             |
 * | purchase             | purchase {value, KRW, items}   | Purchase {value, KRW}           | purchase({total_price, KRW})  |
 * | signup               | sign_up {method}               | CompleteRegistration            | signUp()                      |
 * | login                | login {method}                 | —                               | —                             |
 * | share                | share {method}                 | —                               | —                             |
 * | chat_sent            | chat_sent                      | —                               | —                             |
 * | tarot_drawn          | tarot_drawn                    | —                               | —                             |
 * | tarot_daily_drawn    | tarot_daily_drawn              | —                               | —                             |
 * | tarot_result_viewed  | tarot_result_viewed            | —                               | —                             |
 */
export type AnalyticsEvent =
  | 'page_view'
  | 'birth_submitted'
  | 'reading_viewed'
  | 'paywall_viewed'
  | 'checkout_started'
  | 'purchase'
  | 'share'
  | 'signup'
  | 'login'
  | 'daily_viewed'
  | 'compatibility_viewed'
  | 'chat_sent'
  | 'tarot_drawn'
  | 'tarot_daily_drawn'
  | 'tarot_result_viewed';

import { STORAGE_KEYS, storage } from './storage';

type Props = Record<string, string | number | boolean | undefined>;
type Params = Record<string, unknown>;

// ---------------------------------------------------------------------------
// 외부 스크립트 로더 (광고·공유 모듈에서도 사용) — 같은 src 는 한 번만 삽입, 실패하면 거부된 Promise(호출부에서 조용히 무시)
// ---------------------------------------------------------------------------

const scriptCache = new Map<string, Promise<void>>();

/** integrity: 버전이 고정된 외부 스크립트의 해시(SRI) — CDN 의 파일이 바뀌면 브라우저가 실행하지 않는다. 넣으면 crossOrigin 도 anonymous 로 둔다 */
export function loadScript(src: string, attrs: { crossOrigin?: 'anonymous'; integrity?: string } = {}): Promise<void> {
  const cached = scriptCache.get(src);
  if (cached) return cached;
  const p = new Promise<void>((resolve, reject) => {
    if (typeof document === 'undefined') return reject(new Error('no document'));
    if (Array.from(document.getElementsByTagName('script')).some((s) => s.getAttribute('src') === src)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    if (attrs.crossOrigin) s.crossOrigin = attrs.crossOrigin;
    if (attrs.integrity) {
      s.integrity = attrs.integrity;
      s.crossOrigin = 'anonymous';
    }
    s.onload = () => resolve();
    s.onerror = () => {
      s.remove();
      reject(new Error(`script load failed: ${src}`));
    };
    document.head.appendChild(s);
  });
  p.catch(() => {}); // 광고 차단기 등으로 실패해도 unhandled rejection 을 남기지 않는다
  scriptCache.set(src, p);
  return p;
}

// ---------------------------------------------------------------------------
// 전역(gtag / fbq / kakaoPixel) — Window 전역 선언은 다른 모듈과 충돌하지 않도록 로컬 타입으로만 다룬다
// ---------------------------------------------------------------------------

type Gtag = (...args: unknown[]) => void;
type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[];
  push: unknown;
  loaded: boolean;
  version: string;
  disablePushState?: boolean;
};
type KakaoPixel = (id: string) => Record<string, ((arg?: unknown) => void) | undefined>;

interface TrackingGlobals {
  dataLayer?: unknown[];
  gtag?: Gtag;
  fbq?: Fbq;
  _fbq?: Fbq;
  kakaoPixel?: KakaoPixel;
}

const g = () => window as unknown as TrackingGlobals;

const GTAG_SRC = 'https://www.googletagmanager.com/gtag/js';
const META_SRC = 'https://connect.facebook.net/en_US/fbevents.js';
const KAKAO_PIXEL_SRC = 'https://t1.daumcdn.net/kas/static/kp.js';
const CF_BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

function envIds() {
  return {
    ga4: str(import.meta.env.VITE_GA4_MEASUREMENT_ID),
    meta: str(import.meta.env.VITE_META_PIXEL_ID),
    kakao: str(import.meta.env.VITE_KAKAO_PIXEL_ID),
    cf: str(import.meta.env.VITE_CF_BEACON_TOKEN),
  };
}

const state = {
  initialized: false,
  debug: false,
  ids: { ga4: '', meta: '', kakao: '', cf: '' },
  kakaoQueue: [] as KakaoCall[],
  kakaoFailed: false,
};

export function initAnalytics(): void {
  if (state.initialized || typeof window === 'undefined') return;
  const ids = envIds();
  state.initialized = true;
  state.ids = ids;

  if (import.meta.env.DEV) {
    state.debug = true;
    console.debug('[analytics] 디버그 모드 — 스크립트 로드·전송 없이 콘솔로만 출력합니다.', {
      ga4: Boolean(ids.ga4),
      meta: Boolean(ids.meta),
      kakao: Boolean(ids.kakao),
      cf: Boolean(ids.cf),
    });
    return;
  }

  if (ids.cf) initCfBeacon(ids.cf);
  if (ids.ga4) initGa4(ids.ga4);
  if (ids.meta) initMeta(ids.meta);
  if (ids.kakao) initKakao();
  // 지난번에 결제 확인 화면을 닫아 빠진 웹 결제 전환 — 첫 화면을 막지 않게 조금 뒤에 확인한다
  if (ids.ga4 || ids.meta || ids.kakao) setTimeout(() => void recoverWebPurchase(), 3_000);
}

/** 이미 보낸 purchase 의 주문 ID(이 기기, 최근 50개) */
const SENT_PURCHASES_KEY = 'yd.analytics.purchases';
const SENT_PURCHASES_MAX = 50;

const sentPurchases = (): string[] => storage.getJSON<string[]>(SENT_PURCHASES_KEY) ?? [];

/** 이 주문의 purchase 를 처음 보내는 것이면 기록하고 true */
function firstPurchase(orderId: string): boolean {
  const sent = sentPurchases();
  if (sent.includes(orderId)) return false;
  storage.setJSON(SENT_PURCHASES_KEY, [...sent, orderId].slice(-SENT_PURCHASES_MAX));
  return true;
}

/** 결제 대기 주문을 다시 확인하는 기한 — 이보다 오래된 주문은 결제했더라도 확인하지 않는다 */
const RECOVER_WINDOW_MS = 24 * 3_600_000;

/**
 * 빠진 웹 결제 전환 복구 — 결제 확인 화면이 남겨 둔 그로블 결제 대기 주문(STORAGE_KEYS.pendingCheckout)이 있으면
 * 주문 목록(GET /orders)에서 그 주문을 찾아, 결제됐는데 아직 보내지 않았으면 purchase 를 보낸다.
 * 주문 하나 조회(GET /orders/:id)는 서버가 결제를 기다리는 표시로 쓰므로 부르지 않는다. 결제 대기 정보는 지우지 않는다(결제 화면 몫)
 */
export async function recoverWebPurchase(): Promise<boolean> {
  if (!state.initialized) return false;
  const pending = storage.getJSON<{ orderId?: string; provider?: string }>(STORAGE_KEYS.pendingCheckout);
  if (!pending?.orderId || pending.provider !== 'groble' || sentPurchases().includes(pending.orderId)) return false;
  try {
    const [{ api }, { useSession }] = await Promise.all([import('./api'), import('./session')]);
    if (!useSession.getState().accessToken) return false;
    const order = (await api.orders()).find((o) => o.id === pending.orderId);
    if (!order || order.status !== 'paid' || Date.now() - Date.parse(order.createdAt) > RECOVER_WINDOW_MS) return false;
    track('purchase', { product: order.productId, price: order.amount, orderId: order.id, channel: 'web' });
    return true;
  } catch {
    return false;
  }
}

/** Cloudflare Web Analytics 비콘 — 공식 스니펫처럼 data-cf-beacon 에 토큰을 담아 한 번만 넣는다 */
function initCfBeacon(token: string) {
  if (document.querySelector(`script[src="${CF_BEACON_SRC}"]`)) return;
  const s = document.createElement('script');
  s.defer = true;
  s.src = CF_BEACON_SRC;
  s.setAttribute('data-cf-beacon', JSON.stringify({ token, spa: true }));
  document.head.appendChild(s);
}

function initGa4(id: string) {
  const w = g();
  w.dataLayer = w.dataLayer || [];
  if (!w.gtag) {
    // gtag.js 는 배열이 아닌 arguments 객체를 dataLayer 에 넣어야 인식한다(공식 스니펫과 동일)
    w.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      w.dataLayer!.push(arguments);
    };
  }
  w.gtag('js', new Date());
  w.gtag('config', id, { send_page_view: false, page_location: safeLocation() });
  loadScript(`${GTAG_SRC}?id=${encodeURIComponent(id)}`).catch(() => {});
}

function initMeta(id: string) {
  const w = g();
  if (!w.fbq) {
    // 공식 Meta Pixel 스니펫의 큐 스텁 — fbevents.js 가 로드되면 queue 를 처리한다
    const n = function () {
      // eslint-disable-next-line prefer-rest-params
      const args = arguments as unknown as unknown[];
      if (n.callMethod) n.callMethod.apply(n, args);
      else n.queue.push(args);
    } as unknown as Fbq;
    n.push = n;
    n.loaded = true;
    n.version = '2.0';
    n.queue = [];
    n.disablePushState = true; // SPA: history 변경 자동 PageView 끔(수동 PageView 와 중복 방지)
    w.fbq = n;
    if (!w._fbq) w._fbq = n;
  }
  w.fbq('set', 'autoConfig', false, id); // 버튼 텍스트·페이지 메타데이터 자동 수집 끔(개인정보 보호)
  w.fbq('init', id);
  loadScript(META_SRC).catch(() => {});
}

function initKakao() {
  loadScript(KAKAO_PIXEL_SRC).then(
    () => flushKakao(),
    () => {
      state.kakaoFailed = true;
      state.kakaoQueue = [];
    },
  );
}

// ---------------------------------------------------------------------------
// 개인정보 필터
// ---------------------------------------------------------------------------

const PII_KEY = /^(e-?mail|email_?address|birth\w*|dob|phone\w*|tel|mobile|name|full_?name|user_?name|nickname|address|gender|sex|year|month|day|hour|minute|password|token)$/i;
const EMAIL_VALUE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const DATE_VALUE = /^(\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{8})$/;

function sanitize(props: Props): Params {
  const out: Params = {};
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || PII_KEY.test(k)) continue;
    if (typeof v === 'string') {
      if (EMAIL_VALUE.test(v) || DATE_VALUE.test(v.trim())) continue;
      out[k] = v.slice(0, 100);
    } else if (typeof v === 'number') {
      if (Number.isFinite(v)) out[k] = v;
    } else out[k] = v;
  }
  return out;
}

function omit(p: Params, keys: string[]): Params {
  return Object.fromEntries(Object.entries(p).filter(([k]) => !keys.includes(k)));
}

const CAMPAIGN_PARAMS = /^(utm_[a-z]+|gclid|gbraid|wbraid|fbclid|ref)$/i;

/**
 * 주소에 일회용 비밀 값이 들어가는 화면 — 비밀번호 재설정(token), 소셜 로그인 콜백(code·state), 결제 결과(paymentKey 등).
 * Meta·카카오 픽셀은 PageView 를 보낼 때 SDK 가 document.location.href 를 통째로 보내므로 이 화면에서는 PageView 를 보내지 않는다(보안 점검 2026-11-30)
 */
const SECRET_URL_PATHS = /^\/(password\/reset|auth\/callback|payments|invite)(\/|$)/;
/** 경로 자체에 일회용 비밀 값이 있는 화면 — 궁합 초대 링크(/invite/<토큰>). page_location 에는 토큰 대신 자리 표시를 넣는다 */
const SECRET_PATH_SEGMENT = /^(\/invite\/)[^/?#]+/;

/** 현재 URL(또는 path)에서 캠페인 파라미터만 남긴 page_location */
function safeLocation(path?: string): string {
  const loc = window.location;
  const url = new URL((path && path.startsWith('/') ? path : loc.pathname).replace(SECRET_PATH_SEGMENT, '$1_'), loc.origin);
  const src = new URLSearchParams(loc.search);
  for (const [k, v] of src) if (CAMPAIGN_PARAMS.test(k)) url.searchParams.append(k, v);
  return url.href;
}

// ---------------------------------------------------------------------------
// 이벤트 매핑
// ---------------------------------------------------------------------------

type GaCall = { name: string; params: Params };
type MetaCall = { method: 'track' | 'trackCustom'; name: string; params: Params; eventID?: string };
type KakaoCall = { method: 'pageView' | 'viewContent' | 'purchase' | 'signUp'; arg?: unknown };
interface Dispatch {
  ga4?: GaCall;
  meta?: MetaCall;
  kakao?: KakaoCall;
}

const CONTENT_OF: Partial<Record<AnalyticsEvent, string>> = {
  reading_viewed: 'reading',
  daily_viewed: 'daily',
  compatibility_viewed: 'compatibility',
};

function toDispatch(event: AnalyticsEvent, raw: Props): Dispatch {
  const props = sanitize(raw);
  const value = typeof props.value === 'number' ? props.value : typeof props.price === 'number' ? props.price : undefined;
  const product = typeof props.product === 'string' ? props.product : undefined;
  const orderId = typeof props.orderId === 'string' ? props.orderId : undefined;
  const rest = omit(props, ['value', 'price', 'product', 'orderId']);
  const money = value !== undefined ? { value, currency: 'KRW' } : { currency: 'KRW' };
  const items = product ? [{ item_id: product, item_name: product, price: value, quantity: 1 }] : undefined;

  switch (event) {
    case 'page_view': {
      const page_location = safeLocation(typeof props.path === 'string' ? props.path : undefined);
      // GA 는 쿼리를 지운 주소(page_location)를 보내지만, 픽셀은 현재 주소 전체를 보낸다
      if (SECRET_URL_PATHS.test(window.location.pathname)) return { ga4: { name: 'page_view', params: { page_location } } };
      return {
        ga4: { name: 'page_view', params: { page_location } },
        meta: { method: 'track', name: 'PageView', params: {} },
        kakao: { method: 'pageView' },
      };
    }
    case 'reading_viewed':
    case 'daily_viewed':
    case 'compatibility_viewed': {
      const kind = CONTENT_OF[event]!;
      return {
        ga4: { name: event, params: props },
        meta: { method: 'track', name: 'ViewContent', params: { content_name: kind, content_category: 'saju' } },
        kakao: { method: 'viewContent', arg: { id: kind } },
      };
    }
    case 'checkout_started':
      return {
        ga4: { name: 'begin_checkout', params: { ...rest, ...money, ...(items && { items }) } },
        meta: { method: 'track', name: 'InitiateCheckout', params: { ...money, ...(product && { content_ids: [product], content_type: 'product', num_items: 1 }) } },
      };
    case 'purchase':
      return {
        ga4: { name: 'purchase', params: { ...rest, ...money, ...(orderId && { transaction_id: orderId }), ...(items && { items }) } },
        meta: { method: 'track', name: 'Purchase', params: { ...money, ...(product && { content_ids: [product], content_type: 'product', num_items: 1 }) }, eventID: orderId },
        kakao: {
          method: 'purchase',
          arg: {
            total_quantity: '1',
            total_price: String(value ?? 0),
            currency: 'KRW',
            ...(product && { products: [{ id: product, name: product, quantity: '1', price: String(value ?? 0) }] }),
          },
        },
      };
    case 'signup':
      return {
        ga4: { name: 'sign_up', params: props },
        meta: { method: 'track', name: 'CompleteRegistration', params: {} },
        kakao: { method: 'signUp' },
      };
    case 'login':
      return { ga4: { name: 'login', params: props } };
    case 'share':
      return { ga4: { name: 'share', params: { ...omit(props, ['channel']), ...(props.channel !== undefined && { method: props.channel }) } } };
    default:
      return { ga4: { name: event, params: props } };
  }
}

// ---------------------------------------------------------------------------
// 전송
// ---------------------------------------------------------------------------

export function track(event: AnalyticsEvent, props: Props = {}): void {
  if (!state.initialized) return;
  // 같은 주문의 결제 전환은 한 번만(결제 확인 화면을 다시 열거나 복구 확인과 겹쳐도)
  if (event === 'purchase' && typeof props.orderId === 'string' && !firstPurchase(props.orderId)) return;
  const d = toDispatch(event, props);

  if (state.debug) {
    console.debug(`[analytics] ${event}`, props, d);
    return;
  }

  const { ids } = state;
  const w = g();
  try {
    if (ids.ga4 && d.ga4 && w.gtag) {
      if (d.ga4.name === 'page_view') w.gtag('set', { page_location: d.ga4.params.page_location });
      w.gtag('event', d.ga4.name, d.ga4.params);
    }
  } catch {
    /* 분석 실패는 서비스에 영향을 주지 않는다 */
  }
  try {
    if (ids.meta && d.meta && w.fbq) {
      if (d.meta.eventID) w.fbq(d.meta.method, d.meta.name, d.meta.params, { eventID: d.meta.eventID });
      else w.fbq(d.meta.method, d.meta.name, d.meta.params);
    }
  } catch {
    /* noop */
  }
  if (ids.kakao && d.kakao && !state.kakaoFailed) {
    if (w.kakaoPixel) sendKakao(d.kakao);
    else if (state.kakaoQueue.length < 50) state.kakaoQueue.push(d.kakao); // kp.js 로드 전에는 큐에 보관
  }
}

function sendKakao(call: KakaoCall) {
  try {
    const px = g().kakaoPixel?.(state.ids.kakao);
    const fn = px?.[call.method];
    if (typeof fn === 'function') {
      if (call.arg === undefined) fn.call(px);
      else fn.call(px, call.arg);
    }
  } catch {
    /* noop */
  }
}

function flushKakao() {
  if (!g().kakaoPixel) return;
  const q = state.kakaoQueue;
  state.kakaoQueue = [];
  q.forEach(sendKakao);
}
