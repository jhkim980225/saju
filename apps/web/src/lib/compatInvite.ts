/**
 * 궁합 초대 링크(docs/features/compatibility.md 「궁합 초대 링크」) — 웹 도우미.
 *
 * 링크 토큰 다루기:
 *  - 받은 사람이 /invite/<토큰> 을 열면 토큰을 이 기기 저장소(yd.inviteToken)로 옮기고 주소를 /invite 로 바꾼다.
 *    사주 입력·로그인 화면을 다녀와도 이어서 받을 수 있고, 주소의 토큰이 화면 기록·분석 도구에 남지 않는다. 받으면 지운다.
 *  - 초대한 사람 쪽에서는 서버에 토큰 원문이 남지 않는다(해시만). 방금 만든 링크는 이 탭(sessionStorage)에만 기억한다.
 */
import { COMPAT_INVITE_LABEL_MAX, type CompatInviteDto, type ProfileDto } from '@saju/shared';
import { IS_TOSS } from './platform';
import { storage } from './storage';

export const INVITE_TOKEN_KEY = 'yd.inviteToken';
const LINK_CACHE_KEY = 'yd.inviteLinks';
export const COMPAT_INVITES_QUERY_KEY = ['compatInvites'] as const;

/** 초대 진입점을 보여도 되나 — 토스 미니앱(보류)에서는 숨긴다(링크가 웹 주소로 열린다) */
export const inviteEntryAvailable = () => !IS_TOSS;

/** 초대 만들기 시트의 '내 이름' 기본값 — 닉네임. 이메일 가입의 기본 닉네임(이메일 앞부분)은 받는 사람에게 이메일 일부가 보이지 않게 미리 넣지 않는다 */
export function defaultInviterLabel(user: { nickname: string; email: string | null; provider: string } | null): string {
  if (!user || user.provider === 'guest') return '';
  const local = user.email?.split('@')[0]?.slice(0, COMPAT_INVITE_LABEL_MAX).toLowerCase();
  const nick = user.nickname.trim();
  return local && nick.toLowerCase() === local ? '' : nick.slice(0, COMPAT_INVITE_LABEL_MAX);
}

/** 링크 토큰 모양(32바이트 base64url) — 잘린 링크를 서버에 묻기 전에 걸러 낸다 */
export const isInviteToken = (s: string | null | undefined): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{32,100}$/.test(s);

export function rememberInviteToken(token: string) {
  storage.set(INVITE_TOKEN_KEY, token);
}
export function currentInviteToken(): string | null {
  const v = storage.get(INVITE_TOKEN_KEY);
  return isInviteToken(v) ? v : null;
}
export function forgetInviteToken() {
  storage.remove(INVITE_TOKEN_KEY);
}

function session(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}
/** 이 탭에서 방금 만든 초대 링크(초대 ID → 주소) */
export function cachedInviteLink(inviteId: string): string | null {
  try {
    const map = JSON.parse(session()?.getItem(LINK_CACHE_KEY) ?? '{}') as Record<string, string>;
    return map[inviteId] ?? null;
  } catch {
    return null;
  }
}
export function cacheInviteLink(inviteId: string, url: string) {
  try {
    const s = session();
    if (!s) return;
    const map = JSON.parse(s.getItem(LINK_CACHE_KEY) ?? '{}') as Record<string, string>;
    map[inviteId] = url;
    s.setItem(LINK_CACHE_KEY, JSON.stringify(map));
  } catch {
    /* 저장소를 쓸 수 없으면 기억하지 않는다 */
  }
}

/** 받을 사주의 기본값 — 방금 사주를 입력하고 돌아왔으면(?picked=new) 가장 최근에 만든 사주, 사주가 하나뿐이면 그 사주 */
export function pickInviteProfile(list: ProfileDto[], pickedNew: boolean): string | null {
  if (list.length === 0) return null;
  if (pickedNew) return [...list].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0]!.id;
  return list.length === 1 ? list[0]!.id : null;
}

/** 목록에서 상대를 부르는 말 — 상대가 적은 이름, 없으면 '상대' */
export const invitePartnerName = (i: Pick<CompatInviteDto, 'partnerLabel'>) => i.partnerLabel || '상대';

/** 초대 결과 화면 주소 */
export const inviteResultPath = (id: string) => `/compatibility/invites/${encodeURIComponent(id)}`;

/** 2026-12-03 → 2026년 12월 3일 (기한 표시, 한국 날짜) */
export function inviteDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const kst = new Date(d.getTime() + 9 * 3_600_000);
  return `${kst.getUTCFullYear()}년 ${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일`;
}
