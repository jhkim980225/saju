/**
 * 계정 연결 — 한 사람이 카카오·네이버·구글로 따로 로그인해 계정이 갈라지지 않게 한다(docs/features/auth.md 「계정 연결」).
 *  - 같은 이메일로 가입한 회원이 있으면 새 소셜 계정을 만들지 않고 그 방법으로 로그인하게 안내한다(409 EMAIL_REGISTERED)
 *  - 로그인한 회원은 소셜 로그인을 더 연결할 수 있고, 연결한 소셜 로그인으로 들어오면 같은 계정이 열린다
 *  - 다른 회원이 쓰는 소셜 계정은 연결하지 않는다(409 IDENTITY_IN_USE), 처음 가입한 방법은 해제할 수 없다
 *  - 탈퇴하면 연결도 지워져 그 소셜 계정으로 새로 가입할 수 있다
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { seedProducts } from '../src/db/seed.js';

const ENV = {
  __SKIP_ENV_FILE: '1',
  NODE_ENV: 'test',
  PAYMENT_PROVIDER: 'mock',
  ANTHROPIC_API_KEY: '',
  KAKAO_REST_API_KEY: 'kakao-key',
  NAVER_CLIENT_ID: 'naver-id',
  NAVER_CLIENT_SECRET: 'naver-secret',
};

/** code 하나가 소셜 계정 하나 — `카카오 사용자 ID[:이메일]` 꼴로 쓴다 */
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const fakeFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  const form = new URLSearchParams(String(init?.body ?? ''));
  if (url.startsWith('https://kauth.kakao.com/oauth/token')) return json({ access_token: `kakao:${form.get('code')}` });
  if (url.startsWith('https://nid.naver.com/oauth2.0/token')) return json({ access_token: `naver:${form.get('code') ?? new URL(url).searchParams.get('code')}` });
  const auth = new Headers(init?.headers).get('authorization') ?? '';
  const [, code = ''] = auth.replace('Bearer ', '').split(/:(.*)/);
  const [id, email] = code.split(':');
  if (url.startsWith('https://kapi.kakao.com/v2/user/me')) return json({ id: Number(id), kakao_account: { profile: { nickname: '카카오' } } });
  if (url.startsWith('https://openapi.naver.com/v1/nid/me')) return json({ resultcode: '00', response: { id: `n${id}`, email: email ?? null, nickname: '네이버' } });
  return new Response('not found', { status: 404 });
};

const makeApi =
  (app: App) =>
  async (method: 'GET' | 'POST' | 'DELETE', url: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await app.inject({ method, url: `/api/v1${url}`, headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {}, ...(opts.body !== undefined ? { payload: opts.body as object } : {}) });
    return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
  };

describe('계정 연결', () => {
  const { db } = createDb(':memory:');
  let api: ReturnType<typeof makeApi>;
  const login = (provider: 'kakao' | 'naver', code: string) => api('POST', `/auth/oauth/${provider}/callback`, { body: { code, state: 'state-12345678', redirectUri: `https://saju.example.com/auth/callback/${provider}` } });
  const link = (token: string, provider: 'kakao' | 'naver', code: string) => api('POST', `/auth/oauth/${provider}/link`, { token, body: { code, state: 'state-12345678', redirectUri: `https://saju.example.com/auth/callback/${provider}` } });

  beforeAll(async () => {
    await runMigrations(db);
    await seedProducts(db);
    api = makeApi(buildApp({ config: loadConfig(ENV), db, deps: { oauthFetch: fakeFetch } }));
  });

  it('이메일로 가입한 회원과 같은 이메일의 네이버 계정은 새로 만들지 않고 이메일 로그인으로 안내한다', async () => {
    const s = await api('POST', '/auth/signup', { body: { email: 'same@example.com', password: 'password123' } });
    expect(s.status).toBe(201);
    const r = await login('naver', '1:same@example.com');
    expect(r.status).toBe(409);
    expect(r.body.error.details).toEqual({ reason: 'EMAIL_REGISTERED', provider: 'email' });
    expect(r.body.error.message).toContain('이메일로 로그인한 뒤 마이 > 설정 > 로그인 방법에서 네이버 연결');
  });

  it('로그인한 회원이 네이버를 연결하면, 그다음 네이버 로그인으로 같은 계정이 열린다', async () => {
    const s = await api('POST', '/auth/login', { body: { email: 'same@example.com', password: 'password123' } });
    const token = s.body.accessToken as string;
    const l = await link(token, 'naver', '1:same@example.com');
    expect(l.status).toBe(200);
    expect(l.body.methods.map((m: any) => [m.provider, m.primary])).toEqual([
      ['email', true],
      ['naver', false],
    ]);
    const again = await login('naver', '1:same@example.com');
    expect(again.status).toBe(200);
    expect(again.body.user.id).toBe(s.body.user.id);
    expect(again.body.isNewUser).toBe(false);
    // 같은 연결을 다시 해도 그대로다
    expect((await link(token, 'naver', '1:same@example.com')).status).toBe(200);
  });

  it('다른 회원이 쓰는 소셜 계정은 연결하지 않고, 같은 제공자의 두 번째 계정도 연결하지 않는다', async () => {
    const other = await login('kakao', '77');
    expect(other.status).toBe(200);
    const me = await api('POST', '/auth/login', { body: { email: 'same@example.com', password: 'password123' } });
    const r = await link(me.body.accessToken, 'kakao', '77');
    expect(r.status).toBe(409);
    expect(r.body.error.details).toEqual({ reason: 'IDENTITY_IN_USE', provider: 'kakao' });
    const second = await link(me.body.accessToken, 'naver', '2');
    expect(second.status).toBe(409);
    expect(second.body.error.message).toContain('이미 다른 네이버 계정을 연결했어요');
  });

  it('카카오로 가입한 회원은 카카오를 해제할 수 없고, 연결한 네이버는 해제할 수 있다', async () => {
    const k = await login('kakao', '88');
    const token = k.body.accessToken as string;
    expect((await link(token, 'naver', '3')).status).toBe(200);
    const primary = await api('DELETE', '/auth/identities/kakao', { token });
    expect(primary.status).toBe(400);
    const off = await api('DELETE', '/auth/identities/naver', { token });
    expect(off.status).toBe(200);
    expect(off.body.methods).toEqual([{ provider: 'kakao', primary: true, linkedAt: null }]);
    // 해제한 네이버로 들어오면 새 계정이다
    const n = await login('naver', '3');
    expect(n.status).toBe(200);
    expect(n.body.user.id).not.toBe(k.body.user.id);
  });

  it('탈퇴하면 연결도 지워져 그 소셜 계정으로 새로 가입할 수 있다', async () => {
    const k = await login('kakao', '99');
    const token = k.body.accessToken as string;
    expect((await link(token, 'naver', '4')).status).toBe(200);
    expect((await api('DELETE', '/auth/me', { token })).status).toBe(204);
    const n = await login('naver', '4');
    expect(n.status).toBe(200);
    expect(n.body.isNewUser).toBe(true);
  });

  it('게스트는 연결할 수 없다', async () => {
    const g = await api('POST', '/auth/guest', { body: { deviceId: 'device-link-test-0001' } });
    const r = await link(g.body.accessToken, 'naver', '5');
    expect(r.status).toBe(400);
  });
});
