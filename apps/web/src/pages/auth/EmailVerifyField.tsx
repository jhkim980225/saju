import { Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, Field, TextInput } from '@/components/ui';
import { api, ApiError, friendlyMessage } from '@/lib/api';

/** 남은 시간 m:ss */
const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const looksLikeEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

/**
 * 가입 이메일 인증 — 이메일 칸 + '인증번호 받기' → 메일로 온 6자리 입력·'확인' → 인증됨(이메일 칸 잠금).
 * 서버에 메일이 켜져 있을 때만(/config 의 auth.emailVerification) 그린다. 확인되면 가입 요청에 넣을 토큰을 onVerified 로 넘기고,
 * '이메일 바꾸기'를 누르면 처음부터 다시 한다. 오류는 서버의 안내 문구를 그대로 보여 준다
 */
export function EmailVerifyField({ email, onEmailChange, verified, onVerified }: { email: string; onEmailChange: (v: string) => void; verified: boolean; onVerified: (token: string | null) => void }) {
  const [sent, setSent] = useState<{ email: string; expiresAt: number; resendAt: number } | null>(null);
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const codeRef = useRef<HTMLInputElement>(null);

  // 남은 시간·다시 받기 대기 시간을 1초마다 다시 그린다(인증을 마치면 멈춘다)
  useEffect(() => {
    if (!sent || verified) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [sent, verified]);
  // 번호를 보냈으면 인증번호 칸으로 옮겨 간다
  useEffect(() => {
    if (sent && !verified) codeRef.current?.focus();
  }, [sent, verified]);

  const expired = sent !== null && now >= sent.expiresAt;
  const resendIn = sent ? Math.max(0, Math.ceil((sent.resendAt - now) / 1000)) : 0;

  const send = async () => {
    setEmailError(null);
    setCodeError(null);
    setSending(true);
    try {
      const target = email.trim();
      const r = await api.sendEmailCode(target);
      const t = Date.now();
      setNow(t);
      setSent({ email: target, expiresAt: t + r.expiresInSec * 1000, resendAt: t + r.resendAfterSec * 1000 });
      setCode('');
    } catch (e) {
      const message = friendlyMessage(e);
      if (sent) setCodeError(message);
      else setEmailError(message);
      // 너무 자주 받으면 서버가 기다릴 시간을 알려 준다 — '다시 받기'를 그때까지 막는다
      const wait = e instanceof ApiError && e.status === 429 ? (e.details as { retryAfterSec?: number } | undefined)?.retryAfterSec : undefined;
      if (sent && wait) setSent({ ...sent, resendAt: Date.now() + wait * 1000 });
    } finally {
      setSending(false);
    }
  };

  const check = async () => {
    if (!sent) return;
    setCodeError(null);
    setChecking(true);
    try {
      const r = await api.verifyEmailCode({ email: sent.email, code });
      onVerified(r.emailVerificationToken);
    } catch (e) {
      setCodeError(friendlyMessage(e));
    } finally {
      setChecking(false);
    }
  };

  const restart = () => {
    setSent(null);
    setCode('');
    setEmailError(null);
    setCodeError(null);
    onVerified(null);
  };

  return (
    <div className="space-y-5">
      <Field label="이메일" htmlFor="email" error={emailError ?? undefined}>
        <div className="flex gap-2">
          <TextInput
            id="email"
            type="email"
            autoComplete="email"
            className="min-w-0 flex-1 read-only:bg-subtle read-only:text-ink-2"
            value={email}
            readOnly={verified}
            onChange={(e) => {
              onEmailChange(e.target.value);
              // 번호를 받은 뒤 이메일을 고치면 그 번호는 다른 주소의 것이다 — 처음부터 다시
              if (sent) restart();
            }}
            required
          />
          {verified ? (
            <Button type="button" variant="secondary" className="h-13 shrink-0 px-4" onClick={restart}>
              이메일 바꾸기
            </Button>
          ) : (
            !sent && (
              <Button type="button" variant="secondary" className="h-13 shrink-0 px-4" onClick={send} loading={sending} disabled={!looksLikeEmail(email)}>
                인증번호 받기
              </Button>
            )
          )}
        </div>
        {verified && (
          <p className="flex items-center gap-1.5 text-sm font-semibold text-gold" role="status">
            <Check className="size-4" aria-hidden />
            인증됐어요
          </p>
        )}
      </Field>
      {sent && !verified && (
        <Field label="인증번호" htmlFor="email-code" error={codeError ?? undefined}>
          <div className="flex gap-2">
            <TextInput
              ref={codeRef}
              id="email-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              placeholder="6자리 숫자"
              aria-describedby="email-code-help"
              className="min-w-0 flex-1 tracking-[0.2em]"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={(e) => {
                // 가입 폼이 제출되지 않게 Enter 는 확인으로 쓴다
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (code.length === 6 && !expired && !checking) void check();
                }
              }}
            />
            <Button type="button" variant="secondary" className="h-13 shrink-0 px-5" onClick={check} loading={checking} disabled={code.length !== 6 || expired}>
              확인
            </Button>
          </div>
          <div id="email-code-help" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
            <p className={expired ? 'text-danger' : 'text-ink-3'}>
              {expired ? (
                '인증번호가 만료됐어요. 다시 받아 주세요.'
              ) : (
                <>
                  메일로 받은 6자리 숫자를 입력해 주세요. 남은 시간 <span className="font-semibold tabular-nums text-ink-2">{mmss(sent.expiresAt - now)}</span>
                </>
              )}
            </p>
            <button type="button" className="font-semibold text-ink-2 underline disabled:text-ink-3 disabled:no-underline" onClick={send} disabled={resendIn > 0 || sending}>
              {resendIn > 0 ? `다시 받기 (${resendIn}초)` : '다시 받기'}
            </button>
          </div>
        </Field>
      )}
    </div>
  );
}
