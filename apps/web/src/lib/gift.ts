/**
 * 선물하기 — 웹(그로블 결제)에서만 연다. 앱(Capacitor)은 인앱결제만 쓰고, 토스 빌드도 토스 인앱결제만 쓰므로 진입점을 숨긴다.
 *
 * 링크 토큰 다루기:
 *  - 받는 사람이 /gift/<토큰> 을 열면 토큰을 이 기기 저장소(yd.giftToken)에 옮겨 두고 주소를 /gift 로 바꾼다.
 *    사주 입력·로그인 화면을 다녀와도 이어서 받을 수 있고, 주소의 토큰이 화면 기록·분석 도구에 남지 않는다. 받으면 지운다.
 *  - 산 사람 쪽에서는 서버에 토큰 원문이 남지 않는다(해시만). 방금 만든 링크는 이 탭(sessionStorage)에만 기억해,
 *    결제 완료 화면을 새로 고쳐도 링크를 다시 만들지(전 링크가 무효가 되지) 않게 한다.
 */
import type { GiftDto, GiftStatus, PublicConfigDto } from '@saju/shared';
import { IS_TOSS, isNativeApp } from './platform';
import { storage } from './storage';

export const GIFT_TOKEN_KEY = 'yd.giftToken';
const LINK_CACHE_KEY = 'yd.giftLinks';
export const GIFT_QUERY_KEY = ['gifts'] as const;

/** 선물하기 진입점을 보여도 되나 — 웹 빌드이고 서버 결제가 설정돼 있을 때만 */
export function giftEntryAvailable(config: Pick<PublicConfigDto, 'features'> | undefined): boolean {
  if (IS_TOSS || isNativeApp()) return false;
  return Boolean(config?.features?.gift);
}

/** 링크 토큰 모양(32바이트 base64url) — 잘린 링크를 서버에 묻기 전에 걸러 낸다 */
export const isGiftToken = (s: string | null | undefined): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{32,100}$/.test(s);

export function rememberGiftToken(token: string) {
  storage.set(GIFT_TOKEN_KEY, token);
}
export function currentGiftToken(): string | null {
  const v = storage.get(GIFT_TOKEN_KEY);
  return isGiftToken(v) ? v : null;
}
export function forgetGiftToken() {
  storage.remove(GIFT_TOKEN_KEY);
}

function session(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}
/** 이 탭에서 방금 만든 선물 링크(선물 ID → 주소) */
export function cachedGiftLink(giftId: string): string | null {
  try {
    const map = JSON.parse(session()?.getItem(LINK_CACHE_KEY) ?? '{}') as Record<string, string>;
    return map[giftId] ?? null;
  } catch {
    return null;
  }
}
export function cacheGiftLink(giftId: string, url: string) {
  try {
    const s = session();
    if (!s) return;
    const map = JSON.parse(s.getItem(LINK_CACHE_KEY) ?? '{}') as Record<string, string>;
    map[giftId] = url;
    s.setItem(LINK_CACHE_KEY, JSON.stringify(map));
  } catch {
    /* 저장소를 쓸 수 없으면 기억하지 않는다 */
  }
}

/** 상태 표시 문구의 i18n 키 */
export const giftStatusKey = (s: GiftStatus) => `gift.status.${s}`;

/** 링크를 만들거나 나눌 수 있는 선물인가(받기 전·기간 안) */
export const giftShareable = (g: Pick<GiftDto, 'status'>) => g.status === 'pending';

/** 2026-12-03 → 2026년 12월 3일 (기한 표시) */
export function giftDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const kst = new Date(d.getTime() + 9 * 3_600_000);
  return `${kst.getUTCFullYear()}년 ${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일`;
}
