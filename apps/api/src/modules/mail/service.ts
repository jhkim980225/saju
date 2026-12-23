/**
 * 메일 발송 — 비밀번호 재설정 링크와 가입 이메일 인증번호를 보낸다. 보내는 길은 둘이다.
 *  1. Cloudflare Email Service(Email Sending) — Worker 의 send_email 바인딩 `EMAIL`(wrangler.jsonc). 바인딩 + MAIL_FROM 이 있으면 이 길을 쓴다
 *  2. Resend HTTPS API(`POST https://api.resend.com/emails`) — 바인딩이 없고 RESEND_API_KEY + MAIL_FROM 이 있으면 쓴다
 * 둘 다 없으면 501 NOT_CONFIGURED (웹은 문의 안내로 대체, 가입은 인증 없이). 설정 방법은 docs/ENV_KEYS.md 참고.
 *
 * - 켜짐 판정은 config.features.mail 이다. 바인딩은 문자열 설정이 아니라서 buildApp 이 deps.sendEmail 을 보고 반영한다(config/env.ts withBindings)
 * - 새 의존성 없이 바인딩 호출 또는 fetch 로 보낸다(푸시 모듈의 FCM 호출과 같은 방식)
 * - 테스트 환경(config.isTest)에서는 Resend 로 실제로 보내지 않고 메모리 outbox 에 쌓는다 → 테스트가 본문에서 토큰·인증번호를 읽는다.
 *   바인딩 길은 테스트가 주입한 가짜 send 함수를 부른 뒤 outbox 에도 쌓는다
 * - 실패 오류에는 받는 사람 주소를 넣지 않는다(Cloudflare 오류는 code 만 남긴다)
 */
import type { AppConfig } from '../../config/env.js';
import { ERROR_CODES } from '@saju/shared';
import { AppError } from '../../lib/errors.js';

/** 메일 HTML 본문에 넣을 글의 특수 문자 바꾸기 — 메일 본문을 만드는 곳(비밀번호 재설정·가입 인증번호)이 같이 쓴다 */
export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 메일 설정 항목 — EMAIL 은 wrangler.jsonc 의 send_email 바인딩 이름 */
export const MAIL_ENV_KEYS = ['MAIL_FROM', 'EMAIL', 'RESEND_API_KEY'];

/** 메일이 꺼져 있을 때 — 발신자(MAIL_FROM)와 보내는 길 하나(Cloudflare 바인딩 또는 Resend 키)가 모두 있어야 켜진다 */
export const mailNotConfigured = (feature: string) =>
  new AppError(
    501,
    ERROR_CODES.NOT_CONFIGURED,
    `${feature} 연동이 아직 설정되지 않았어요. 서버에 발신자(MAIL_FROM)와 Cloudflare 메일 바인딩(EMAIL) 또는 Resend 키(RESEND_API_KEY)를 설정해 주세요.`,
    { envKeys: MAIL_ENV_KEYS },
  );

export interface MailMessage {
  to: string;
  subject: string;
  /** 본문(텍스트). HTML 을 못 읽는 클라이언트용이자 테스트가 토큰을 읽는 곳 */
  text: string;
  html?: string;
}

/** Cloudflare Email Service 의 발신자 — 문자열 주소 또는 { email, name } */
export type CloudflareMailFrom = string | { email: string; name: string };

/** Cloudflare send_email 바인딩 `env.EMAIL.send()` 에 넘기는 메시지(필요한 만큼만) */
export interface CloudflareMailMessage {
  to: string | string[];
  from: CloudflareMailFrom;
  subject: string;
  text?: string;
  html?: string;
  replyTo?: string;
}

/** 바인딩 발송 함수 — Worker 는 env.EMAIL.send 를 감싸 넘기고(src/worker.ts), 테스트는 가짜를 넣는다 */
export type SendEmail = (msg: CloudflareMailMessage) => Promise<unknown>;

/** 테스트용 의존성 주입 */
export interface MailDeps {
  /** Cloudflare Email 바인딩 발송 함수. 있으면(MAIL_FROM 도 있을 때) Resend 대신 이 길로 보낸다 */
  sendEmail?: SendEmail;
  fetch?: typeof fetch;
}

const RESEND_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 10_000;

/**
 * MAIL_FROM(`달달사주 <no-reply@daldalsaju.com>`, `"달달사주" <…>`, `no-reply@daldalsaju.com`)을 Cloudflare 형식으로 바꾼다.
 * 이름이 있으면 { email, name }, 주소만 있으면 문자열
 */
export function toCloudflareFrom(mailFrom: string): CloudflareMailFrom {
  const raw = mailFrom.trim();
  const m = /^(.*?)\s*<\s*([^<>\s]+@[^<>\s]+)\s*>$/.exec(raw);
  if (!m) return raw;
  const name = m[1]!.trim().replace(/^"(.*)"$/, '$1').trim();
  return name ? { email: m[2]!, name } : m[2]!;
}

/** Cloudflare 발송 오류의 code(E_SENDER_NOT_VERIFIED 등). 메시지에는 받는 사람 주소가 들어갈 수 있어 쓰지 않는다 */
export function cloudflareErrorCode(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? (error as { code: unknown }).code : undefined;
  return typeof code === 'string' && /^[A-Z0-9_]{1,64}$/.test(code) ? code : 'UNKNOWN';
}

export function createMailService(config: AppConfig, deps: MailDeps = {}) {
  const doFetch: typeof fetch = deps.fetch ?? ((input, init) => fetch(input, init));
  /** 바인딩 길 — 바인딩과 발신자가 모두 있을 때만 */
  const viaBinding = deps.sendEmail && config.MAIL_FROM ? deps.sendEmail : undefined;
  /** 테스트 환경에서 "보낸" 메일 (실제 발송 없음) */
  const outbox: MailMessage[] = [];

  async function sendWithBinding(send: SendEmail, msg: MailMessage) {
    try {
      await send({ to: msg.to, from: toCloudflareFrom(config.MAIL_FROM!), subject: msg.subject, text: msg.text, ...(msg.html ? { html: msg.html } : {}) });
    } catch (error) {
      throw new Error(`메일 발송 실패 (Cloudflare ${cloudflareErrorCode(error)})`);
    }
  }

  async function sendWithResend(msg: MailMessage) {
    const res = await doFetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.RESEND_API_KEY!}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: config.MAIL_FROM, to: [msg.to], subject: msg.subject, text: msg.text, ...(msg.html ? { html: msg.html } : {}) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { message?: unknown; name?: unknown };
      throw new Error(`메일 발송 실패 (HTTP ${res.status} ${String(body.name ?? '')} ${String(body.message ?? '')})`.trim());
    }
  }

  /** 실제로 보낼 수 있는지 — Cloudflare 바인딩 + MAIL_FROM, 또는 Resend 키 + MAIL_FROM(config.features.mail 과 같은 판정) */
  const isEnabled = () => config.features.mail && Boolean(viaBinding || config.RESEND_API_KEY);

  return {
    get enabled() {
      return isEnabled();
    },
    /** 보내는 길 — 'cloudflare' | 'resend' | null(꺼짐) */
    get transport(): 'cloudflare' | 'resend' | null {
      if (!isEnabled()) return null;
      return viaBinding ? 'cloudflare' : 'resend';
    },
    outbox,
    async send(msg: MailMessage): Promise<void> {
      if (!isEnabled()) throw mailNotConfigured('메일 발송');
      if (viaBinding) {
        await sendWithBinding(viaBinding, msg);
        if (config.isTest) outbox.push(msg);
        return;
      }
      if (config.isTest) {
        outbox.push(msg);
        return;
      }
      await sendWithResend(msg);
    },
  };
}

export type MailService = ReturnType<typeof createMailService>;
