/**
 * 소셜 로그인 시작·최근 로그인 기억 — 로그인 화면(AuthPages)과 마이의 '로그인 방법' 연결이 같이 쓴다.
 *  - login: 로그인(처음이면 가입). 콜백 화면이 POST /auth/oauth/:provider/callback 을 부른다
 *  - link: 로그인한 회원에게 소셜 로그인을 더 연결한다. 콜백 화면이 POST /auth/oauth/:provider/link 를 부른다
 */
import type { SocialProvider } from '@saju/shared';
import { api } from '@/lib/api';
import { isNativeApp, native } from '@/lib/platform';
import { storage } from '@/lib/storage';
import { uuid } from '@/lib/uuid';
import { appWebOrigin } from '@/native';

/** 소셜 로그인 콜백 주소 — 앱 웹뷰 origin(capacitor://localhost)은 제공자에 등록할 수 없으므로 앱에서는 웹 도메인(딥링크) 사용 */
export const callbackUri = (provider: string) => `${isNativeApp() ? appWebOrigin() : window.location.origin}/auth/callback/${provider}`;
export const OAUTH_KEY = 'yd.oauth';
export type OAuthMode = 'login' | 'link';
export interface SavedOAuth {
  state?: string;
  next?: string;
  provider?: string;
  mode?: OAuthMode;
}

/** 제공자 동의 화면으로 보낸다 — state 를 저장해 두고 콜백에서 같은지 확인한다(로그인 CSRF 방지) */
export async function startSocial(provider: SocialProvider, next: string, mode: OAuthMode = 'login'): Promise<void> {
  const state = uuid();
  storage.setJSON(OAUTH_KEY, { state, next, provider, mode } satisfies SavedOAuth);
  const { url } = await api.oauthUrl(provider, callbackUri(provider), state);
  if (isNativeApp() && native.openExternal) await native.openExternal(url);
  else window.location.assign(url);
}

/** 이 기기에서 마지막으로 로그인한 방법 — 로그인 화면의 '최근 로그인' 표시. 다른 버튼을 눌러 계정이 갈라지는 일을 줄인다 */
const LAST_LOGIN_KEY = 'yd.lastLogin';
export type LoginMethod = SocialProvider | 'email';
export const rememberLogin = (method: LoginMethod) => storage.set(LAST_LOGIN_KEY, method);
export const lastLogin = (): LoginMethod | null => {
  const v = storage.get(LAST_LOGIN_KEY);
  return v === 'email' || v === 'kakao' || v === 'naver' || v === 'google' || v === 'apple' ? v : null;
};
