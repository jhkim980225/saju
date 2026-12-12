/**
 * 메일 발송 — Cloudflare Email Service 바인딩(EMAIL) 길
 *  - 바인딩 + MAIL_FROM 이면 Resend 키가 없어도 메일이 켜지고, 가입 인증번호·비밀번호 재설정 메일이 바인딩으로 나간다(가짜 send 함수 주입)
 *  - MAIL_FROM 을 Cloudflare 형식({ email, name })으로 바꾸고, 발송 오류에는 code 만 남긴다(받는 사람 주소는 로그·오류에 넣지 않는다)
 *  - 바인딩만 있고 MAIL_FROM 이 없으면 꺼진다 — 발신 도메인 등록 전 운영 상태
 * 기본은 인메모리 SQLite(libSQL), TEST_D1=1 이면 진짜 D1(Miniflare)로 돈다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig, withBindings } from '../src/config/env.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { seedProducts } from '../src/db/seed.js';
import { cloudflareErrorCode, createMailService, toCloudflareFrom, type CloudflareMailMessage, type SendEmail } from '../src/modules/mail/service.js';

const BASE_ENV = { __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '', SIGNUP_BONUS_CREDITS: '0', PUBLIC_WEB_URL: 'https://daldalsaju.test/' };
/** Resend 키 없이 발신자만 — 바인딩이 있어야 켜진다 */
const BINDING_ENV = { RESEND_API_KEY: '', MAIL_FROM: '달달사주 <no-reply@daldalsaju.test>' };

/** Cloudflare send_email 바인딩 흉내 — 보낸 메시지를 모으고, failWith 를 주면 그 code 로 실패한다 */
function fakeBinding() {
  const sent: CloudflareMailMessage[] = [];
  let failWith: string | undefined;
  const send: SendEmail = async (msg) => {
    if (failWith) {
      // 실제 바인딩처럼 code 가 붙은 Error — 메시지에는 받는 사람 주소가 들어 있을 수 있다
      throw Object.assign(new Error(`cannot send to ${String(msg.to)}`), { code: failWith });
    }
    sent.push(msg);
    return { messageId: `msg-${sent.length}` };
  };
  return {
    send,
    sent,
    fail(code: string | undefined) {
      failWith = code;
    },
  };
}

async function makeApp(overrides: Record<string, string>, sendEmail?: SendEmail) {
  const config = loadConfig({ ...BASE_ENV, ...overrides });
  const { db, close } = createDb(':memory:');
  await runMigrations(db);
  await seedProducts(db);
  return { app: buildApp({ config, db, deps: sendEmail ? { sendEmail } : {} }), close };
}

const call = (app: App) => async (method: 'GET' | 'POST', url: string, opts: { token?: string; body?: unknown } = {}) => {
  const res = await app.inject({ method, url: `/api/v1${url}`, headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {}, ...(opts.body !== undefined ? { payload: opts.body as object } : {}) });
  return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
};

const codeIn = (text: string | undefined) => /^(\d{6})$/m.exec(text ?? '')?.[1];
const tokenIn = (text: string | undefined) => /password\/reset\?token=([A-Za-z0-9_-]+)/.exec(text ?? '')?.[1];

describe('MAIL_FROM → Cloudflare 발신자 형식', () => {
  it('이름 <주소> 는 { email, name } 으로 바꾼다', () => {
    expect(toCloudflareFrom('달달사주 <no-reply@daldalsaju.com>')).toEqual({ email: 'no-reply@daldalsaju.com', name: '달달사주' });
    expect(toCloudflareFrom('  "달달 사주"   < no-reply@daldalsaju.com >  ')).toEqual({ email: 'no-reply@daldalsaju.com', name: '달달 사주' });
  });
  it('주소만 있으면 문자열 그대로', () => {
    expect(toCloudflareFrom('no-reply@daldalsaju.com')).toBe('no-reply@daldalsaju.com');
    expect(toCloudflareFrom('<no-reply@daldalsaju.com>')).toBe('no-reply@daldalsaju.com');
    expect(toCloudflareFrom('"" <no-reply@daldalsaju.com>')).toBe('no-reply@daldalsaju.com');
  });
});

describe('Cloudflare 발송 오류 code', () => {
  it('code 속성만 읽고, 형식이 이상하면 UNKNOWN', () => {
    expect(cloudflareErrorCode(Object.assign(new Error('x'), { code: 'E_SENDER_NOT_VERIFIED' }))).toBe('E_SENDER_NOT_VERIFIED');
    expect(cloudflareErrorCode(new Error('to someone@example.com'))).toBe('UNKNOWN');
    expect(cloudflareErrorCode({ code: 'someone@example.com' })).toBe('UNKNOWN');
    expect(cloudflareErrorCode('E_DAILY_LIMIT_EXCEEDED')).toBe('UNKNOWN');
    expect(cloudflareErrorCode(null)).toBe('UNKNOWN');
  });
});

describe('켜짐 판정(withBindings)', () => {
  const cfg = (o: Record<string, string>) => loadConfig({ ...BASE_ENV, ...o });
  it('바인딩 + MAIL_FROM 이면 켜진다', () => {
    expect(cfg(BINDING_ENV).features.mail).toBe(false);
    expect(withBindings(cfg(BINDING_ENV), { mail: true }).features.mail).toBe(true);
  });
  it('바인딩만 있고 MAIL_FROM 이 없으면 꺼진 채로 둔다(같은 객체)', () => {
    const c = cfg({ RESEND_API_KEY: '', MAIL_FROM: '' });
    expect(withBindings(c, { mail: true })).toBe(c);
    expect(c.features.mail).toBe(false);
  });
  it('Resend 키 + MAIL_FROM 은 바인딩 없이도 켜진다', () => {
    expect(withBindings(cfg({ RESEND_API_KEY: 're_x', MAIL_FROM: 'a@daldalsaju.test' }), {}).features.mail).toBe(true);
  });
});

describe('보내는 길 고르기(createMailService)', () => {
  // 테스트 환경(isTest)은 Resend 를 실제로 부르지 않으므로 개발 환경 설정으로 길만 확인한다
  const devConfig = (o: Record<string, string>, binding: boolean) => withBindings(loadConfig({ ...BASE_ENV, NODE_ENV: 'development', ...o }), { mail: binding });
  const msg = { to: 'someone@example.com', subject: '제목', text: '본문', html: '<p>본문</p>' };

  it('바인딩과 Resend 키가 모두 있으면 바인딩으로 보내고 Resend 는 부르지 않는다', async () => {
    const b = fakeBinding();
    const fetchSpy = vi.fn<typeof fetch>();
    const mail = createMailService(devConfig({ RESEND_API_KEY: 're_x', MAIL_FROM: '달달사주 <no-reply@daldalsaju.test>' }, true), { sendEmail: b.send, fetch: fetchSpy });
    expect(mail.transport).toBe('cloudflare');
    await mail.send(msg);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(b.sent).toEqual([{ to: 'someone@example.com', from: { email: 'no-reply@daldalsaju.test', name: '달달사주' }, subject: '제목', text: '본문', html: '<p>본문</p>' }]);
    // 테스트 환경이 아니면 outbox 에 쌓지 않는다
    expect(mail.outbox).toHaveLength(0);
  });

  it('바인딩이 없으면 Resend 로 보낸다', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () => new Response('{}', { status: 200 }));
    const mail = createMailService(devConfig({ RESEND_API_KEY: 're_x', MAIL_FROM: '달달사주 <no-reply@daldalsaju.test>' }, false), { fetch: fetchSpy });
    expect(mail.transport).toBe('resend');
    await mail.send(msg);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]![0]).toBe('https://api.resend.com/emails');
  });

  it('바인딩 오류는 code 만 남기고 받는 사람 주소를 넣지 않는다', async () => {
    const b = fakeBinding();
    const mail = createMailService(devConfig(BINDING_ENV, true), { sendEmail: b.send });
    for (const code of ['E_SENDER_NOT_VERIFIED', 'E_RECIPIENT_PLAN_RESTRICTED', 'E_DAILY_LIMIT_EXCEEDED', 'E_EMAIL_SENDING_NOT_READY']) {
      b.fail(code);
      const error = await mail.send(msg).then(
        () => undefined,
        (e: unknown) => e as Error,
      );
      expect(error?.message).toBe(`메일 발송 실패 (Cloudflare ${code})`);
      expect(error?.message).not.toContain('someone@example.com');
    }
  });

  it('바인딩만 있고 MAIL_FROM 이 없으면 꺼져 있고 보내면 501', async () => {
    const b = fakeBinding();
    const mail = createMailService(devConfig({ RESEND_API_KEY: '', MAIL_FROM: '' }, true), { sendEmail: b.send });
    expect(mail.enabled).toBe(false);
    expect(mail.transport).toBeNull();
    await expect(mail.send(msg)).rejects.toMatchObject({ statusCode: 501, code: 'NOT_CONFIGURED' });
    expect(b.sent).toHaveLength(0);
  });
});

describe('바인딩으로 가입 인증번호·비밀번호 재설정 메일 보내기', () => {
  let app: App;
  let close: () => Promise<void>;
  let api: ReturnType<typeof call>;
  const binding = fakeBinding();
  const email = 'binding-user@example.com';
  const lastSent = () => binding.sent.at(-1)!;

  beforeAll(async () => {
    ({ app, close } = await makeApp(BINDING_ENV, binding.send));
    api = call(app);
  });
  afterAll(async () => {
    await app.close();
    await close();
  });
  afterEach(() => {
    binding.fail(undefined);
    vi.restoreAllMocks();
  });

  it('Resend 키 없이도 공개 설정의 메일·가입 인증이 켜진다', async () => {
    const r = await api('GET', '/config');
    expect(r.body.features.mail).toBe(true);
    expect(r.body.auth).toEqual({ emailVerification: true });
    expect(app.ctx.services.mail.transport).toBe('cloudflare');
  });

  it('가입 인증번호 메일이 바인딩으로 나가고, 그 번호로 가입된다', async () => {
    expect((await api('POST', '/auth/email/send-code', { body: { email } })).status).toBe(200);
    const sent = lastSent();
    expect(sent.to).toBe(email);
    expect(sent.from).toEqual({ email: 'no-reply@daldalsaju.test', name: '달달사주' });
    expect(sent.subject).toBe('[달달사주] 가입 인증번호');
    const code = codeIn(sent.text)!;
    expect(code).toMatch(/^\d{6}$/);
    expect(sent.html).toContain(code);
    // 테스트 환경 outbox 에도 같은 메일이 남는다
    expect(app.ctx.services.mail.outbox.at(-1)!.text).toBe(sent.text);

    const verified = await api('POST', '/auth/email/verify-code', { body: { email, code } });
    expect(verified.status).toBe(200);
    const signup = await api('POST', '/auth/signup', { body: { email, password: 'binding-pass-1', emailVerificationToken: verified.body.emailVerificationToken } });
    expect(signup.status).toBe(201);
  });

  it('비밀번호 재설정 메일이 바인딩으로 나가고, 링크의 토큰으로 바꿀 수 있다', async () => {
    const before = binding.sent.length;
    expect((await api('POST', '/auth/password/forgot', { body: { email } })).status).toBe(200);
    expect(binding.sent).toHaveLength(before + 1);
    const sent = lastSent();
    expect(sent.to).toBe(email);
    expect(sent.subject).toBe('달달사주 비밀번호 재설정');
    const token = tokenIn(sent.text)!;
    expect(sent.text).toContain('https://daldalsaju.test/password/reset?token=');
    expect((await api('POST', '/auth/password/reset', { body: { token, password: 'binding-pass-2' } })).status).toBe(200);
    expect((await api('POST', '/auth/login', { body: { email, password: 'binding-pass-2' } })).status).toBe(200);
  });

  it('바인딩이 실패하면 인증번호 요청은 502 이고, 로그에는 code 만 남는다(주소 없음)', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    binding.fail('E_RECIPIENT_PLAN_RESTRICTED');
    const target = 'blocked-recipient@example.com';
    const r = await api('POST', '/auth/email/send-code', { body: { email: target } });
    expect(r.status).toBe(502);
    expect(r.body.error.message).toBe('인증 메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.');
    const logged = errors.mock.calls.map((c) => c.map(String).join(' ')).join('\n');
    expect(logged).toContain('E_RECIPIENT_PLAN_RESTRICTED');
    expect(logged).not.toContain(target);
    // 보내지 못한 번호는 지워져서 바로 다시 받을 수 있다
    binding.fail(undefined);
    expect((await api('POST', '/auth/email/send-code', { body: { email: target } })).status).toBe(200);
  });
});

describe('바인딩만 있고 MAIL_FROM 이 없으면(발신 도메인 등록 전)', () => {
  let app: App;
  let close: () => Promise<void>;
  const binding = fakeBinding();
  beforeAll(async () => {
    ({ app, close } = await makeApp({ RESEND_API_KEY: '', MAIL_FROM: '' }, binding.send));
  });
  afterAll(async () => {
    await app.close();
    await close();
  });

  it('메일이 꺼져 있고 재설정·인증번호 요청은 501 NOT_CONFIGURED', async () => {
    const api = call(app);
    expect((await api('GET', '/config')).body.features.mail).toBe(false);
    for (const [url, body] of [
      ['/auth/password/forgot', { email: 'anyone@example.com' }],
      ['/auth/email/send-code', { email: 'anyone@example.com' }],
    ] as const) {
      const r = await api('POST', url, { body });
      expect(r.status).toBe(501);
      expect(r.body.error.code).toBe('NOT_CONFIGURED');
      expect(r.body.error.details.envKeys).toEqual(['MAIL_FROM', 'EMAIL', 'RESEND_API_KEY']);
    }
    expect(binding.sent).toHaveLength(0);
  });
});
