/**
 * 가입 이메일 인증(인증번호 6자리)
 *  - 메일이 켜져 있으면 이메일 가입에 인증이 필수다. 테스트 환경은 메일을 보내지 않고 mail.outbox 에 쌓으므로 본문에서 번호를 읽는다
 *  - 만료·발송 간격은 시계를 돌리지 않고 DB 행의 시각을 앞당겨 확인한다
 *  - 메일이 꺼져 있으면 지금처럼 인증 없이 가입된다
 * 기본은 인메모리 SQLite(libSQL), TEST_D1=1 이면 진짜 D1(Miniflare)로 돈다.
 */
import { createHash } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations, type Db } from '../src/db/local.js';
import { emailVerifications, users } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { emailKey, sixDigitCode } from '../src/modules/auth/emailVerification.js';

const BASE_ENV = { __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '', SIGNUP_BONUS_CREDITS: '0' };
const MAIL_ENV = { RESEND_API_KEY: 're_test_key', MAIL_FROM: '달달사주 <no-reply@daldalsaju.test>' };

async function makeApp(overrides: Record<string, string>) {
  const config = loadConfig({ ...BASE_ENV, ...overrides });
  const { db, close } = createDb(':memory:');
  await runMigrations(db);
  await seedProducts(db);
  return { app: buildApp({ config, db }), db, close };
}

const call = (app: App) => async (method: 'GET' | 'POST', url: string, opts: { token?: string; body?: unknown } = {}) => {
  const res = await app.inject({ method, url: `/api/v1${url}`, headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {}, ...(opts.body !== undefined ? { payload: opts.body as object } : {}) });
  return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
};

let app: App;
let db: Db;
let close: () => Promise<void>;
let api: ReturnType<typeof call>;
const outbox = () => app.ctx.services.mail.outbox;
/** 메일 본문의 인증번호(한 줄에 숫자 6자리) */
const codeIn = (text: string) => /^(\d{6})$/m.exec(text)?.[1];
const lastCode = () => codeIn(outbox().at(-1)!.text)!;
/** 다른 번호 — 틀린 번호를 넣어 보는 데 쓴다 */
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');
/** 이 이메일의 인증 행 시각을 ms 만큼 앞당긴다(시간이 흐른 것처럼) */
const age = (email: string, ms: number) =>
  db
    .update(emailVerifications)
    .set({
      sentAt: sql`${emailVerifications.sentAt} - ${ms}`,
      expiresAt: sql`${emailVerifications.expiresAt} - ${ms}`,
      tokenExpiresAt: sql`${emailVerifications.tokenExpiresAt} - ${ms}`,
    })
    .where(eq(emailVerifications.emailHash, emailKey(email)));
const send = (email: string) => api('POST', '/auth/email/send-code', { body: { email } });
const verify = (email: string, code: string) => api('POST', '/auth/email/verify-code', { body: { email, code } });
/** 인증번호를 받아 확인하고 가입용 토큰을 돌려준다 */
async function tokenFor(email: string): Promise<string> {
  expect((await send(email)).status).toBe(200);
  const r = await verify(email, lastCode());
  expect(r.status).toBe(200);
  return r.body.emailVerificationToken as string;
}

beforeAll(async () => {
  ({ app, db, close } = await makeApp(MAIL_ENV));
  api = call(app);
});
afterAll(async () => {
  await app.close();
  await close();
});

describe('공개 설정', () => {
  it('메일이 켜져 있으면 이메일 가입에 인증이 필요하다고 알려 준다', async () => {
    const r = await api('GET', '/config');
    expect(r.body.auth).toEqual({ emailVerification: true });
  });
});

describe('인증번호 보내기', () => {
  it('6자리 번호를 메일로 보내고, DB 에는 이메일·번호 원문을 남기지 않는다', async () => {
    const email = 'Send-Me@Example.com';
    const r = await send(email);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, expiresInSec: 600, resendAfterSec: 60 });
    const mail = outbox().at(-1)!;
    expect(mail.to).toBe(email);
    expect(mail.subject).toBe('[달달사주] 가입 인증번호');
    expect(mail.text).toContain('10분 안에 입력해 주세요');
    expect(mail.text).toContain('본인이 요청하지 않았다면');
    const code = codeIn(mail.text)!;
    expect(code).toMatch(/^\d{6}$/);
    expect(mail.html).toContain(code);

    const rows = await db.select().from(emailVerifications).where(eq(emailVerifications.emailHash, emailKey('send-me@example.com')));
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row.emailHash).toBe(createHash('sha256').update('send-me@example.com').digest('hex'));
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.codeHash).not.toBe(createHash('sha256').update(code).digest('hex'));
    expect(JSON.stringify(row)).not.toContain(code);
    expect(JSON.stringify(row).toLowerCase()).not.toContain('send-me');
    expect(row.expiresAt - row.sentAt).toBe(10 * 60_000);
    expect(row.attempts).toBe(0);
  });

  it('6자리 번호는 000000~999999 이고 앞자리 0 도 나온다', () => {
    const codes = Array.from({ length: 3000 }, sixDigitCode);
    expect(codes.every((c) => /^\d{6}$/.test(c))).toBe(true);
    expect(codes.some((c) => c.startsWith('0'))).toBe(true);
  });

  it('같은 이메일은 60초 안에 다시 받을 수 없고(429), 60초가 지나면 새 번호가 가며 이전 번호는 쓸 수 없다', async () => {
    const email = 'resend@example.com';
    expect((await send(email)).status).toBe(200);
    const first = lastCode();
    const again = await send(email);
    expect(again.status).toBe(429);
    expect(again.body.error.code).toBe('RATE_LIMITED');
    expect(again.body.error.message).toMatch(/^인증번호는 1분에 한 번 받을 수 있어요\. \d+초 뒤에 다시 받아 주세요\.$/);
    expect(again.body.error.details.retryAfterSec).toBeGreaterThan(0);

    await age(email, 61_000);
    expect((await send(email)).status).toBe(200);
    let second = lastCode();
    // 우연히 같은 번호가 나오면 한 번 더 받는다
    if (second === first) {
      await age(email, 61_000);
      expect((await send(email)).status).toBe(200);
      second = lastCode();
    }
    const stale = await verify(email, first);
    expect(stale.status).toBe(400);
    expect(stale.body.error.message).toMatch(/^인증번호가 맞지 않아요/);
    expect((await verify(email, second)).status).toBe(200);
  });

  it('같은 이메일은 1시간에 5번까지 받을 수 있다', async () => {
    const email = 'hourly@example.com';
    for (let i = 0; i < 5; i++) {
      expect((await send(email)).status).toBe(200);
      await age(email, 61_000);
    }
    const sixth = await send(email);
    expect(sixth.status).toBe(429);
    expect(sixth.body.error.message).toMatch(/^인증번호는 1시간에 5번까지 받을 수 있어요\. \d+분 뒤에 다시 받아 주세요\.$/);
    // 한 시간이 지나면 다시 받을 수 있다
    await age(email, 60 * 60_000);
    expect((await send(email)).status).toBe(200);
  });

  it('같은 이메일로 동시에 요청해도 한 번만 보낸다', async () => {
    const email = 'race-send@example.com';
    const before = outbox().length;
    const results = await Promise.all(Array.from({ length: 5 }, () => send(email)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 429, 429, 429, 429]);
    expect(outbox().length - before).toBe(1);
    expect(await db.select().from(emailVerifications).where(eq(emailVerifications.emailHash, emailKey(email)))).toHaveLength(1);
  });

  it('이미 가입된 이메일은 409 이고 메일을 보내지 않는다', async () => {
    const email = 'taken@example.com';
    expect((await api('POST', '/auth/signup', { body: { email, password: 'password123', emailVerificationToken: await tokenFor(email) } })).status).toBe(201);
    const before = outbox().length;
    const r = await send(email.toUpperCase());
    expect(r.status).toBe(409);
    expect(r.body.error.message).toBe('이미 가입된 이메일이에요.');
    expect(outbox()).toHaveLength(before);
  });

  it('이메일 형식이 틀리면 400', async () => {
    const r = await send('not-an-email');
    expect(r.status).toBe(400);
    expect(r.body.error.message).toBe('올바른 이메일 주소를 입력해 주세요.');
  });

  it('메일 발송이 실패하면 502 이고, 그 번호는 지워져 바로 다시 받을 수 있다. 로그에 이메일을 남기지 않는다', async () => {
    const email = 'mail-down@example.com';
    const mail = app.ctx.services.mail;
    const sendSpy = vi.spyOn(mail, 'send').mockRejectedValueOnce(new Error(`메일 발송 실패 (HTTP 500 server_error ${email})`));
    const logSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const r = await send(email);
      expect(r.status).toBe(502);
      expect(r.body.error.message).toBe('인증 메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.');
      expect(await db.select().from(emailVerifications).where(eq(emailVerifications.emailHash, emailKey(email)))).toHaveLength(0);
      const logged = logSpy.mock.calls.flat().map(String).join('\n');
      expect(logged).toContain('가입 인증 메일 발송 실패');
      expect(logged).not.toContain(email);
    } finally {
      sendSpy.mockRestore();
      logSpy.mockRestore();
    }
    expect((await send(email)).status).toBe(200);
  });
});

describe('인증번호 확인', () => {
  it('받은 적이 없으면 400', async () => {
    const r = await verify('never-sent@example.com', '123456');
    expect(r.status).toBe(400);
    expect(r.body.error.message).toBe('인증번호를 먼저 받아 주세요.');
  });

  it('6자리 숫자가 아니면 400', async () => {
    for (const code of ['12345', '1234567', 'abcdef']) {
      const r = await verify('format@example.com', code);
      expect(r.status).toBe(400);
      expect(r.body.error.message).toBe('인증번호 6자리 숫자를 입력해 주세요.');
    }
  });

  it('10분이 지나면 만료 안내', async () => {
    const email = 'expired@example.com';
    expect((await send(email)).status).toBe(200);
    const code = lastCode();
    await age(email, 10 * 60_000 + 1);
    const r = await verify(email, code);
    expect(r.status).toBe(400);
    expect(r.body.error.message).toBe('인증번호가 만료됐어요. 인증번호를 다시 받아 주세요.');
  });

  it('틀릴 때마다 남은 횟수를 알리고, 5번 틀리면 맞는 번호도 받지 않는다(새로 받으면 다시 된다)', async () => {
    const email = 'five-fails@example.com';
    expect((await send(email)).status).toBe(200);
    const code = lastCode();
    for (let left = 4; left >= 1; left--) {
      const r = await verify(email, wrong(code));
      expect(r.status).toBe(400);
      expect(r.body.error.message).toBe(`인증번호가 맞지 않아요. ${left}번 더 입력할 수 있어요.`);
      expect(r.body.error.details.remainingAttempts).toBe(left);
    }
    const fifth = await verify(email, wrong(code));
    expect(fifth.status).toBe(400);
    expect(fifth.body.error.message).toBe('인증번호를 5번 틀려 이 번호는 더 쓸 수 없어요. 인증번호를 다시 받아 주세요.');
    const right = await verify(email, code);
    expect(right.status).toBe(400);
    expect(right.body.error.message).toBe('인증번호를 5번 틀려 이 번호는 더 쓸 수 없어요. 인증번호를 다시 받아 주세요.');

    await age(email, 61_000);
    expect((await send(email)).status).toBe(200);
    expect((await verify(email, lastCode())).status).toBe(200);
  });

  it('동시에 여러 번 넣어도 한 번호로는 5번까지만 비교한다', async () => {
    const email = 'race-guess@example.com';
    expect((await send(email)).status).toBe(200);
    const code = lastCode();
    const guesses = Array.from({ length: 12 }, (_, i) => String((Number(code) + 1 + i) % 1_000_000).padStart(6, '0'));
    const results = await Promise.all(guesses.map((g) => verify(email, g)));
    expect(results.every((r) => r.status === 400)).toBe(true);
    const [row] = await db.select().from(emailVerifications).where(eq(emailVerifications.emailHash, emailKey(email)));
    expect(row!.attempts).toBe(5);
    expect((await verify(email, code)).status).toBe(400);
  });

  it('맞으면 가입용 토큰을 주고, DB 에는 토큰의 해시만 둔다', async () => {
    const email = 'right@example.com';
    expect((await send(email)).status).toBe(200);
    const r = await verify(email, ` ${lastCode()} `);
    expect(r.status).toBe(200);
    expect(r.body.expiresInSec).toBe(1800);
    const token = r.body.emailVerificationToken as string;
    expect(token.length).toBeGreaterThanOrEqual(40);
    const [row] = await db.select().from(emailVerifications).where(eq(emailVerifications.emailHash, emailKey(email)));
    expect(row!.verifiedAt).toBeTypeOf('number');
    expect(row!.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(row!.tokenExpiresAt! - row!.verifiedAt!).toBe(30 * 60_000);
  });
});

describe('인증 토큰으로 가입', () => {
  it('토큰 없이 가입하면 400 이고 가입되지 않는다', async () => {
    const email = 'no-token@example.com';
    const r = await api('POST', '/auth/signup', { body: { email, password: 'password123' } });
    expect(r.status).toBe(400);
    expect(r.body.error.message).toBe('이메일 인증을 먼저 마쳐 주세요.');
    expect(r.body.error.details.emailVerification).toBe('required');
    expect(await db.select().from(users).where(eq(users.email, email))).toHaveLength(0);
  });

  it('토큰으로 가입하면 email_verified_at 이 기록되고, 같은 토큰은 다시 쓸 수 없다', async () => {
    const email = 'verified-signup@example.com';
    const token = await tokenFor(email);
    const r = await api('POST', '/auth/signup', { body: { email, password: 'password123', nickname: '인증회원', emailVerificationToken: token } });
    expect(r.status).toBe(201);
    expect(r.body.user.email).toBe(email);
    const [u] = await db.select().from(users).where(eq(users.email, email));
    expect(u!.emailVerifiedAt).toBeTypeOf('number');
    expect(u!.provider).toBe('email');
    const [row] = await db.select().from(emailVerifications).where(eq(emailVerifications.emailHash, emailKey(email)));
    expect(row!.usedAt).toBeTypeOf('number');

    const reuse = await api('POST', '/auth/signup', { body: { email, password: 'password123', emailVerificationToken: token } });
    expect(reuse.status).toBe(400);
    expect(reuse.body.error.message).toBe('이메일 인증이 만료됐거나 이미 사용됐어요. 인증번호를 다시 받아 주세요.');
    expect(reuse.body.error.details.emailVerification).toBe('invalid');
    // 다른 이메일로도 쓸 수 없다
    expect((await api('POST', '/auth/signup', { body: { email: 'other-reuse@example.com', password: 'password123', emailVerificationToken: token } })).status).toBe(400);
  });

  it('다른 이메일로 받은 토큰은 400', async () => {
    const token = await tokenFor('owner@example.com');
    const r = await api('POST', '/auth/signup', { body: { email: 'thief@example.com', password: 'password123', emailVerificationToken: token } });
    expect(r.status).toBe(400);
    expect(r.body.error.message).toBe('이메일 인증이 만료됐거나 이미 사용됐어요. 인증번호를 다시 받아 주세요.');
    expect(await db.select().from(users).where(eq(users.email, 'thief@example.com'))).toHaveLength(0);
    // 원래 이메일로는 그대로 쓸 수 있다(대소문자는 따지지 않는다)
    expect((await api('POST', '/auth/signup', { body: { email: 'Owner@Example.com', password: 'password123', emailVerificationToken: token } })).status).toBe(201);
  });

  it('30분이 지난 토큰은 400', async () => {
    const email = 'late@example.com';
    const token = await tokenFor(email);
    await age(email, 30 * 60_000 + 1);
    const r = await api('POST', '/auth/signup', { body: { email, password: 'password123', emailVerificationToken: token } });
    expect(r.status).toBe(400);
    expect(r.body.error.details.emailVerification).toBe('invalid');
  });

  it('게스트 토큰을 붙여 가입하면 그 게스트를 회원으로 바꾼다', async () => {
    const guest = await api('POST', '/auth/guest', { body: { deviceId: 'verify-guest-0001' } });
    const email = 'guest-convert@example.com';
    const token = await tokenFor(email);
    const r = await api('POST', '/auth/signup', { token: guest.body.accessToken, body: { email, password: 'password123', emailVerificationToken: token } });
    expect(r.status).toBe(201);
    expect(r.body.user.id).toBe(guest.body.user.id);
    expect(r.body.user.provider).toBe('email');
    const [u] = await db.select().from(users).where(eq(users.id, guest.body.user.id));
    expect(u!.emailVerifiedAt).toBeTypeOf('number');
    expect(u!.registeredAt).toBeTypeOf('number');
  });

  it('같은 토큰으로 동시에 가입해도 한 번만 성공한다', async () => {
    const email = 'race-signup@example.com';
    const token = await tokenFor(email);
    const results = await Promise.all(Array.from({ length: 6 }, () => api('POST', '/auth/signup', { body: { email, password: 'password123', emailVerificationToken: token } })));
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s !== 201).every((s) => s === 400 || s === 409)).toBe(true);
    expect(await db.select().from(users).where(eq(users.email, email))).toHaveLength(1);
  });

  it('같은 게스트·같은 토큰으로 동시에 가입해도 전환은 한 번이다', async () => {
    const guest = await api('POST', '/auth/guest', { body: { deviceId: 'verify-guest-race-1' } });
    const email = 'race-guest@example.com';
    const token = await tokenFor(email);
    const results = await Promise.all(
      Array.from({ length: 4 }, () => api('POST', '/auth/signup', { token: guest.body.accessToken, body: { email, password: 'password123', emailVerificationToken: token } })),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    const rows = await db.select().from(users).where(eq(users.email, email));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toBe(guest.body.user.id);
  });

  it('같은 이메일을 두 번 인증해 다른 토큰으로 동시에 가입해도 계정은 하나다', async () => {
    const email = 'two-tokens@example.com';
    const t1 = await tokenFor(email);
    await age(email, 61_000);
    const t2 = await tokenFor(email);
    const results = await Promise.all([t1, t2].map((t) => api('POST', '/auth/signup', { body: { email, password: 'password123', emailVerificationToken: t } })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await db.select().from(users).where(eq(users.email, email))).toHaveLength(1);
  });
});

describe('오래된 인증 기록 정리', () => {
  it('인증번호와 토큰이 모두 만료되고 하루 지난 행만 지운다', async () => {
    const oldEmail = 'cleanup-old@example.com';
    const freshEmail = 'cleanup-fresh@example.com';
    await tokenFor(oldEmail);
    expect((await send(freshEmail)).status).toBe(200);
    await age(oldEmail, 2 * 86_400_000);
    await app.ctx.services.ops.cleanup();
    expect(await db.select().from(emailVerifications).where(eq(emailVerifications.emailHash, emailKey(oldEmail)))).toHaveLength(0);
    expect(await db.select().from(emailVerifications).where(eq(emailVerifications.emailHash, emailKey(freshEmail)))).toHaveLength(1);
  });
});

describe('메일이 꺼져 있으면', () => {
  let bare: Awaited<ReturnType<typeof makeApp>>;
  let c: ReturnType<typeof call>;
  beforeAll(async () => {
    bare = await makeApp({ RESEND_API_KEY: '', MAIL_FROM: '' });
    c = call(bare.app);
  });
  afterAll(async () => {
    await bare.app.close();
    await bare.close();
  });

  it('공개 설정이 인증을 요구하지 않는다', async () => {
    expect((await c('GET', '/config')).body.auth).toEqual({ emailVerification: false });
  });

  it('인증번호 보내기·확인은 501 NOT_CONFIGURED', async () => {
    for (const [url, body] of [
      ['/auth/email/send-code', { email: 'off@example.com' }],
      ['/auth/email/verify-code', { email: 'off@example.com', code: '123456' }],
    ] as const) {
      const r = await c('POST', url, { body });
      expect(r.status).toBe(501);
      expect(r.body.error.code).toBe('NOT_CONFIGURED');
      expect(r.body.error.details.envKeys).toEqual(['MAIL_FROM', 'EMAIL', 'RESEND_API_KEY']);
    }
  });

  it('인증 없이 지금처럼 가입되고 email_verified_at 은 비어 있다', async () => {
    const r = await c('POST', '/auth/signup', { body: { email: 'no-mail-signup@example.com', password: 'password123' } });
    expect(r.status).toBe(201);
    const [u] = await bare.db.select().from(users).where(eq(users.email, 'no-mail-signup@example.com'));
    expect(u!.emailVerifiedAt).toBeNull();
    // 토큰을 넣어 보내도 무시한다
    expect((await c('POST', '/auth/signup', { body: { email: 'no-mail-2@example.com', password: 'password123', emailVerificationToken: 'x'.repeat(43) } })).status).toBe(201);
    // 이미 있는 이메일은 그대로 409
    expect((await c('POST', '/auth/signup', { body: { email: 'no-mail-signup@example.com', password: 'password123' } })).status).toBe(409);
  });
});
