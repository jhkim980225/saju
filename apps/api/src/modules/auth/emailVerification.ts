/**
 * 가입 이메일 인증 — 이메일로 가입할 때 메일로 보낸 6자리 인증번호를 확인한 뒤에만 가입하게 한다.
 *  1) send-code: 인증번호를 만들어 메일로 보낸다(같은 이메일은 60초 간격, 1시간에 5번까지). 새로 보내면 이전 번호는 쓸 수 없다
 *  2) verify-code: 가장 최근 번호와 비교한다(5번 틀리면 그 번호는 끝). 맞으면 가입용 일회 토큰(30분)을 준다
 *  3) signup: 토큰을 확인하고, 토큰 소비와 사용자 생성을 한 묶음(db/atomic.ts)으로 해서 동시 요청에도 한 번만 가입된다
 *
 * 메일(Resend)이 꺼져 있으면 인증을 요구하지 않는다 — 키가 없는 운영에서 아무도 가입하지 못하는 일을 막는다(/config 의 auth.emailVerification).
 * 이메일 원문·인증번호 원문은 저장하지 않고 로그에도 남기지 않는다: 이메일은 SHA-256, 인증번호는 서버 비밀(JWT_ACCESS_SECRET)로 만든 HMAC, 토큰은 SHA-256.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { ERROR_CODES, type SendEmailCodeResultDto, type VerifyEmailCodeResultDto } from '@saju/shared';
import type { AppConfig } from '../../config/env.js';
import { atomic, type Unit } from '../../db/atomic.js';
import type { Db } from '../../db/client.js';
import { emailVerifications as ev } from '../../db/schema.js';
import { AppError, badRequest, conflict, notConfigured } from '../../lib/errors.js';
import { newId, randomToken } from '../../lib/ids.js';
import { safeErrorText } from '../../lib/log.js';
import { hashToken } from '../../lib/tokens.js';
import { MAIL_ENV_KEYS, type MailService } from '../mail/service.js';
import type { UserService } from '../users/service.js';

/** 인증번호 유효 시간 */
export const EMAIL_CODE_TTL_MS = 10 * 60_000;
/** 같은 이메일로 다시 받을 수 있는 간격 */
export const EMAIL_CODE_RESEND_MS = 60_000;
/** 같은 이메일로 EMAIL_CODE_WINDOW_MS 안에 받을 수 있는 횟수 */
export const EMAIL_CODE_MAX_SENDS = 5;
export const EMAIL_CODE_WINDOW_MS = 60 * 60_000;
/** 한 인증번호로 확인할 수 있는 횟수 — 넘으면 새로 받아야 한다 */
export const EMAIL_CODE_MAX_ATTEMPTS = 5;
/** 인증을 마친 뒤 가입까지 쓸 수 있는 시간 */
export const EMAIL_VERIFICATION_TOKEN_TTL_MS = 30 * 60_000;

export const EMAIL_VERIFICATION_REQUIRED = '이메일 인증을 먼저 마쳐 주세요.';
export const EMAIL_VERIFICATION_INVALID = '이메일 인증이 만료됐거나 이미 사용됐어요. 인증번호를 다시 받아 주세요.';
const NO_CODE = '인증번호를 먼저 받아 주세요.';
const CODE_EXPIRED = '인증번호가 만료됐어요. 인증번호를 다시 받아 주세요.';
const CODE_REPLACED = '새 인증번호를 보냈어요. 가장 최근에 받은 인증번호를 입력해 주세요.';
const CODE_LOCKED = `인증번호를 ${EMAIL_CODE_MAX_ATTEMPTS}번 틀려 이 번호는 더 쓸 수 없어요. 인증번호를 다시 받아 주세요.`;

/** 정규화한 이메일의 SHA-256 — 원문은 저장하지 않는다 */
export const emailKey = (email: string) => createHash('sha256').update(email.trim().toLowerCase()).digest('hex');

/** 000000~999999 를 고르게 — 2^32 를 넘지 않는 가장 큰 1,000,000 의 배수 아래에서만 뽑는다 */
export function sixDigitCode(): string {
  const LIMIT = 4_294_000_000;
  for (;;) {
    const n = randomBytes(4).readUInt32BE(0);
    if (n < LIMIT) return String(n % 1_000_000).padStart(6, '0');
  }
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 가입 인증번호 메일 — 해요체 안내. 텍스트와 HTML 을 같은 내용으로 */
export function buildEmailCodeMail(code: string, appName: string): { subject: string; text: string; html: string } {
  const minutes = EMAIL_CODE_TTL_MS / 60_000;
  const lines = [
    `안녕하세요. ${appName} 가입 인증번호를 알려 드려요.`,
    '',
    '가입 화면의 인증번호 칸에 아래 6자리 숫자를 입력해 주세요.',
    '',
    code,
    '',
    `${minutes}분 안에 입력해 주세요. ${minutes}분이 지나면 가입 화면에서 인증번호를 다시 받아 주세요.`,
    '',
    '본인이 요청하지 않았다면 이 메일은 무시해도 돼요. 인증번호를 입력하지 않으면 가입되지 않아요.',
  ];
  const p = (s: string) => `<p style="margin:0 0 16px;line-height:1.7">${escapeHtml(s)}</p>`;
  const html = [
    '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Apple SD Gothic Neo\',\'Malgun Gothic\',sans-serif;font-size:15px;color:#1f1d1a;max-width:560px;margin:0 auto;padding:24px 16px">',
    p(lines[0]!),
    p(lines[2]!),
    `<p style="margin:0 0 24px;font-size:32px;font-weight:700;letter-spacing:8px;font-family:ui-monospace,Menlo,Consolas,monospace">${escapeHtml(code)}</p>`,
    p(lines[6]!),
    p(lines[8]!),
    '</div>',
  ].join('');
  return { subject: `[${appName}] 가입 인증번호`, text: lines.join('\n'), html };
}

const tooMany = (message: string, retryAfterSec: number) => new AppError(429, ERROR_CODES.RATE_LIMITED, message, { retryAfterSec });
/** 로그에 남길 오류 글 — 메일 주소처럼 보이는 글은 지운다 */
const scrubEmail = (s: string) => s.replace(/[^\s<>"'`()]+@[^\s<>"'`()]+/g, '[이메일]');

export function createEmailVerificationService(config: AppConfig, db: Db, users: Pick<UserService, 'findByEmail'>, mail: MailService, now: () => number = () => Date.now()) {
  /** 인증번호 HMAC — 행 ID 를 섞어 같은 번호라도 행마다 다르게 저장한다 */
  const codeHash = (rowId: string, code: string) => createHmac('sha256', config.JWT_ACCESS_SECRET).update(`email-code:${rowId}:${code}`).digest('hex');
  const assertEnabled = () => {
    if (!mail.enabled) throw notConfigured('가입 이메일 인증 메일(Resend)', MAIL_ENV_KEYS);
  };
  /** 이 이메일의 가장 최근 인증번호 행 */
  const latest = async (key: string) => (await db.select().from(ev).where(eq(ev.emailHash, key)).orderBy(desc(ev.id)).limit(1))[0];

  return {
    /** 이메일 가입에 인증이 필요한가 — 메일이 켜져 있을 때만 */
    required: () => mail.enabled,

    /** 인증번호를 만들어 메일로 보낸다. 이미 가입된 이메일은 409, 너무 자주 받으면 429 */
    async sendCode(email: string): Promise<SendEmailCodeResultDto> {
      assertEnabled();
      if (await users.findByEmail(email)) throw conflict('이미 가입된 이메일이에요.');
      const key = emailKey(email);
      const id = newId();
      const code = sixDigitCode();
      // 발송 간격·횟수 확인과 저장을 한 묶음으로 — 같은 이메일로 동시에 요청해도 한도를 넘지 않는다
      await atomic(db, async (u) => {
        const t = now();
        const recent = await db
          .select({ sentAt: ev.sentAt })
          .from(ev)
          .where(and(eq(ev.emailHash, key), gt(ev.sentAt, t - EMAIL_CODE_WINDOW_MS)))
          .orderBy(desc(ev.sentAt));
        const last = recent[0];
        if (last && t - last.sentAt < EMAIL_CODE_RESEND_MS) {
          const sec = Math.max(1, Math.ceil((last.sentAt + EMAIL_CODE_RESEND_MS - t) / 1000));
          throw tooMany(`인증번호는 1분에 한 번 받을 수 있어요. ${sec}초 뒤에 다시 받아 주세요.`, sec);
        }
        if (recent.length >= EMAIL_CODE_MAX_SENDS) {
          const oldest = recent[recent.length - 1]!;
          const sec = Math.max(1, Math.ceil((oldest.sentAt + EMAIL_CODE_WINDOW_MS - t) / 1000));
          throw tooMany(`인증번호는 1시간에 ${EMAIL_CODE_MAX_SENDS}번까지 받을 수 있어요. ${Math.ceil(sec / 60)}분 뒤에 다시 받아 주세요.`, sec);
        }
        u.expect(sql`not exists (select 1 from ${ev} where ${ev.emailHash} = ${key} and ${ev.sentAt} > ${t - EMAIL_CODE_RESEND_MS})`);
        u.expect(sql`(select count(*) from ${ev} where ${ev.emailHash} = ${key} and ${ev.sentAt} > ${t - EMAIL_CODE_WINDOW_MS}) < ${EMAIL_CODE_MAX_SENDS}`);
        u.write(db.insert(ev).values({ id, emailHash: key, codeHash: codeHash(id, code), expiresAt: t + EMAIL_CODE_TTL_MS, sentAt: t }));
      });
      try {
        await mail.send({ to: email.trim(), ...buildEmailCodeMail(code, config.APP_NAME) });
      } catch (error) {
        // 보내지 못한 번호는 지운다 — 발송 횟수에 세지 않고 바로 다시 받을 수 있게
        await db.delete(ev).where(eq(ev.id, id));
        console.error('[auth] 가입 인증 메일 발송 실패', scrubEmail(safeErrorText(error)));
        throw new AppError(502, ERROR_CODES.INTERNAL, '인증 메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.');
      }
      return { ok: true, expiresInSec: EMAIL_CODE_TTL_MS / 1000, resendAfterSec: EMAIL_CODE_RESEND_MS / 1000 };
    },

    /** 받은 인증번호 확인 — 맞으면 가입용 일회 토큰을 준다 */
    async verifyCode(email: string, code: string): Promise<VerifyEmailCodeResultDto> {
      assertEnabled();
      const key = emailKey(email);
      const row = await latest(key);
      const t = now();
      if (!row) throw badRequest(NO_CODE);
      if (row.usedAt) throw badRequest(EMAIL_VERIFICATION_INVALID);
      if (row.expiresAt <= t) throw badRequest(CODE_EXPIRED);
      if (row.attempts >= EMAIL_CODE_MAX_ATTEMPTS) throw badRequest(CODE_LOCKED, { remainingAttempts: 0 });
      // 비교하기 전에 시도 1회를 먼저 센다 — 동시에 여러 번 보내도 한 번호로 5번까지만 맞혀 볼 수 있다.
      // 그사이 새 번호를 보냈으면(더 최근 행이 있으면) 세지 않고 안내한다
      const [counted] = await db
        .update(ev)
        .set({ attempts: sql`${ev.attempts} + 1` })
        .where(
          and(
            eq(ev.id, row.id),
            lt(ev.attempts, EMAIL_CODE_MAX_ATTEMPTS),
            gt(ev.expiresAt, t),
            isNull(ev.usedAt),
            sql`not exists (select 1 from ${ev} as newer where newer.email_hash = ${key} and newer.id > ${row.id})`,
          ),
        )
        .returning({ attempts: ev.attempts });
      if (!counted) {
        const now2 = await latest(key);
        if (now2 && now2.id !== row.id) throw badRequest(CODE_REPLACED);
        if (now2?.usedAt) throw badRequest(EMAIL_VERIFICATION_INVALID);
        if (now2 && now2.expiresAt <= now()) throw badRequest(CODE_EXPIRED);
        throw badRequest(CODE_LOCKED, { remainingAttempts: 0 });
      }
      const expected = Buffer.from(row.codeHash, 'hex');
      const given = Buffer.from(codeHash(row.id, code), 'hex');
      if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
        const left = EMAIL_CODE_MAX_ATTEMPTS - counted.attempts;
        if (left <= 0) throw badRequest(CODE_LOCKED, { remainingAttempts: 0 });
        throw badRequest(`인증번호가 맞지 않아요. ${left}번 더 입력할 수 있어요.`, { remainingAttempts: left });
      }
      // 맞았다 — 가입용 토큰을 새로 만든다(같은 번호로 다시 확인하면 이전 토큰은 쓸 수 없게 바뀐다)
      const token = randomToken(32);
      const done = await db
        .update(ev)
        .set({ verifiedAt: sql`coalesce(${ev.verifiedAt}, ${t})`, tokenHash: hashToken(token), tokenExpiresAt: t + EMAIL_VERIFICATION_TOKEN_TTL_MS })
        .where(and(eq(ev.id, row.id), isNull(ev.usedAt)))
        .returning({ id: ev.id });
      if (done.length !== 1) throw badRequest(EMAIL_VERIFICATION_INVALID);
      return { emailVerificationToken: token, expiresInSec: EMAIL_VERIFICATION_TOKEN_TTL_MS / 1000 };
    },

    /**
     * 가입 요청의 토큰 확인 — 같은 이메일로 인증했고, 만료 전이고, 아직 쓰지 않았어야 한다. 인증 행 ID 를 돌려준다.
     * 실제 소비는 사용자 생성과 같은 묶음에서 한다(claim)
     */
    async checkToken(email: string, token: string | undefined): Promise<string> {
      if (!token) throw badRequest(EMAIL_VERIFICATION_REQUIRED, { emailVerification: 'required' });
      const [row] = await db.select().from(ev).where(eq(ev.tokenHash, hashToken(token)));
      if (!row || row.emailHash !== emailKey(email) || row.usedAt || !row.tokenExpiresAt || row.tokenExpiresAt <= now()) {
        throw badRequest(EMAIL_VERIFICATION_INVALID, { emailVerification: 'invalid' });
      }
      return row.id;
    },

    /**
     * 토큰 소비를 원자적 쓰기 묶음에 넣는다 — 묶음 실행 시점에도 "아직 안 씀·만료 전"이어야 한다.
     * 다른 요청이 먼저 썼으면 묶음이 취소되고, 다시 실행할 때 여기서 400 으로 끝난다
     */
    async claim(u: Unit, verificationId: string): Promise<void> {
      const t = now();
      const [cur] = await db.select({ usedAt: ev.usedAt, tokenExpiresAt: ev.tokenExpiresAt }).from(ev).where(eq(ev.id, verificationId));
      if (!cur || cur.usedAt || !cur.tokenExpiresAt || cur.tokenExpiresAt <= t) throw badRequest(EMAIL_VERIFICATION_INVALID, { emailVerification: 'invalid' });
      u.expect(sql`exists (select 1 from ${ev} where ${ev.id} = ${verificationId} and ${ev.usedAt} is null and ${ev.tokenExpiresAt} > ${t})`);
      u.write(db.update(ev).set({ usedAt: t }).where(eq(ev.id, verificationId)));
    },
  };
}

export type EmailVerificationService = ReturnType<typeof createEmailVerificationService>;
