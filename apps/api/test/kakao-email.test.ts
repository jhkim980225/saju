/**
 * 카카오 로그인 이메일 — 요청 범위(KAKAO_SCOPES)에 account_email 을 넣었을 때만 이메일을 받는다(docs/features/auth.md 「소셜 계정과 이메일」).
 *  - 기본 범위(profile_nickname)는 지금처럼 닉네임만 쓰고 이메일은 저장하지 않는다
 *  - 카카오가 유효·인증됐다고 한 이메일만 계정 이메일로 저장한다
 *  - 기존 카카오 회원의 이메일이 비어 있으면 다시 로그인할 때 채운다. 다른 계정이 쓰는 이메일이면 채우지 않고 로그인만 한다(합치지 않음)
 *  - 처음 보는 카카오 계정의 이메일을 다른 회원이 쓰면 새 계정을 만들지 않고 409 EMAIL_REGISTERED(다른 소셜 로그인과 같은 규칙)
 *  - 관리자 회원 목록·상세에 카카오 회원의 이메일이 보인다
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { seedProducts } from '../src/db/seed.js';

const ADMIN_TOKEN = 'admin-token-for-kakao-email-test-0123456789';
const ENV = {
  __SKIP_ENV_FILE: '1',
  NODE_ENV: 'test',
  PAYMENT_PROVIDER: 'mock',
  ANTHROPIC_API_KEY: '',
  SIGNUP_BONUS_CREDITS: '0',
  ADMIN_API_TOKEN: ADMIN_TOKEN,
  KAKAO_REST_API_KEY: 'kakao-key',
  KAKAO_CLIENT_SECRET: '',
};

/**
 * code 하나가 카카오 계정 하나 — `사용자ID[:이메일[:v]]` 꼴. 끝에 `:v` 가 있으면 유효·인증된 이메일, 없으면 인증되지 않은 이메일로 준다
 */
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const fakeFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  if (url.startsWith('https://kauth.kakao.com/oauth/token')) {
    const form = new URLSearchParams(String(init?.body ?? ''));
    return json({ access_token: `kakao:${form.get('code')}` });
  }
  if (url.startsWith('https://kapi.kakao.com/v2/user/me')) {
    const code = (new Headers(init?.headers).get('authorization') ?? '').replace('Bearer kakao:', '');
    const [id, email, verified] = code.split(':');
    const ok = verified === 'v';
    return json({ id: Number(id), kakao_account: { profile: { nickname: '카카오' }, ...(email ? { email, is_email_valid: ok, is_email_verified: ok } : {}) } });
  }
  return new Response('not found', { status: 404 });
};

const makeApi =
  (app: App) =>
  async (method: 'GET' | 'POST', url: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
    const headers = { ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...opts.headers };
    const res = await app.inject({ method, url: `/api/v1${url}`, headers, ...(opts.body !== undefined ? { payload: opts.body as object } : {}) });
    return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
  };

describe('카카오 로그인 이메일', () => {
  const { db } = createDb(':memory:');
  /** 기본 범위(지금 운영 설정) */
  let plain: ReturnType<typeof makeApi>;
  /** 콘솔에서 이메일 동의항목을 켜고 KAKAO_SCOPES 를 바꾼 뒤 */
  let withEmail: ReturnType<typeof makeApi>;
  const body = (code: string) => ({ body: { code, state: 'state-12345678', redirectUri: 'https://saju.example.com/auth/callback/kakao' } });
  const login = (api: ReturnType<typeof makeApi>, code: string) => api('POST', '/auth/oauth/kakao/callback', body(code));
  const adminDetail = (id: string) => withEmail('GET', `/admin/users/${id}`, { headers: { 'x-admin-token': ADMIN_TOKEN } });

  beforeAll(async () => {
    await runMigrations(db);
    await seedProducts(db);
    plain = makeApi(buildApp({ config: loadConfig({ ...ENV, KAKAO_SCOPES: '' }), db, deps: { oauthFetch: fakeFetch } }));
    withEmail = makeApi(buildApp({ config: loadConfig({ ...ENV, KAKAO_SCOPES: 'profile_nickname,account_email' }), db, deps: { oauthFetch: fakeFetch } }));
  });

  it('기본 범위에서는 인가 요청에 닉네임만 넣고, 카카오가 이메일을 줘도 저장하지 않는다', async () => {
    const url = await plain('GET', '/auth/oauth/kakao/authorize?redirectUri=https%3A%2F%2Fsaju.example.com%2Fauth%2Fcallback%2Fkakao&state=state-12345678');
    expect(new URL(url.body.url).searchParams.get('scope')).toBe('profile_nickname');
    const r = await login(plain, '501:plain@kakao.com:v');
    expect(r.status).toBe(200);
    expect(r.body.isNewUser).toBe(true);
    expect(r.body.user.email).toBeNull();
    expect(r.body.user.nickname).toBe('카카오');
  });

  it('이메일 범위에서는 인가 요청에 account_email 을 넣고, 확인된 이메일을 새 계정에 저장한다', async () => {
    const url = await withEmail('GET', '/auth/oauth/kakao/authorize?redirectUri=https%3A%2F%2Fsaju.example.com%2Fauth%2Fcallback%2Fkakao&state=state-12345678');
    expect(new URL(url.body.url).searchParams.get('scope')).toBe('profile_nickname,account_email');
    const r = await login(withEmail, '502:New.User@Kakao.com:v');
    expect(r.status).toBe(200);
    expect(r.body.user.email).toBe('new.user@kakao.com');
    expect(r.body.user.provider).toBe('kakao');
  });

  it('유효·인증되지 않은 이메일은 저장하지 않는다', async () => {
    const r = await login(withEmail, '503:unverified@kakao.com');
    expect(r.status).toBe(200);
    expect(r.body.isNewUser).toBe(true);
    expect(r.body.user.email).toBeNull();
    // 나중에 인증된 이메일로 다시 들어오면 채운다
    const again = await login(withEmail, '503:unverified@kakao.com:v');
    expect(again.body.user.id).toBe(r.body.user.id);
    expect(again.body.user.email).toBe('unverified@kakao.com');
  });

  it('기존 카카오 회원(이메일 없음)이 이메일 범위로 다시 로그인하면 비어 있던 이메일을 채운다', async () => {
    const first = await login(plain, '504:later@kakao.com:v');
    expect(first.body.user.email).toBeNull();
    const again = await login(withEmail, '504:later@kakao.com:v');
    expect(again.status).toBe(200);
    expect(again.body.isNewUser).toBe(false);
    expect(again.body.user.id).toBe(first.body.user.id);
    expect(again.body.user.email).toBe('later@kakao.com');
    // 이미 이메일이 있으면 카카오 쪽 이메일이 바뀌어도 덮어쓰지 않는다
    const changed = await login(withEmail, '504:changed@kakao.com:v');
    expect(changed.body.user.email).toBe('later@kakao.com');
  });

  it('다른 계정이 쓰는 이메일이면 기존 카카오 회원에게 채우지 않고, 두 계정을 합치지 않는다', async () => {
    const owner = await withEmail('POST', '/auth/signup', { body: { email: 'taken@example.com', password: 'password123' } });
    expect(owner.status).toBe(201);
    const kakao = await login(plain, '505:taken@example.com:v');
    expect(kakao.body.user.email).toBeNull();
    const again = await login(withEmail, '505:taken@example.com:v');
    expect(again.status).toBe(200);
    expect(again.body.user.id).toBe(kakao.body.user.id);
    expect(again.body.user.id).not.toBe(owner.body.user.id);
    expect(again.body.user.email).toBeNull();
    // 이메일 계정은 그대로 이메일로 로그인된다
    const emailLogin = await withEmail('POST', '/auth/login', { body: { email: 'taken@example.com', password: 'password123' } });
    expect(emailLogin.status).toBe(200);
    expect(emailLogin.body.user.id).toBe(owner.body.user.id);
  });

  it('처음 보는 카카오 계정의 이메일을 다른 회원이 쓰면 새 계정을 만들지 않고 기존 방법으로 안내한다', async () => {
    const r = await login(withEmail, '506:taken@example.com:v');
    expect(r.status).toBe(409);
    expect(r.body.error.details).toEqual({ reason: 'EMAIL_REGISTERED', provider: 'email' });
  });

  it('관리자 회원 상세·목록에 카카오 회원의 이메일이 보인다', async () => {
    const r = await login(withEmail, '507:admin.view@kakao.com:v');
    const detail = await adminDetail(r.body.user.id);
    expect(detail.status).toBe(200);
    expect(detail.body.user.email).toBe('admin.view@kakao.com');
    expect(detail.body.user.provider).toBe('kakao');
    const list = await withEmail('GET', '/admin/users?q=admin.view', { headers: { 'x-admin-token': ADMIN_TOKEN } });
    expect(list.status).toBe(200);
    expect(list.body.items.map((u: any) => u.email)).toEqual(['admin.view@kakao.com']);
  });
});
