import { useQueryClient } from '@tanstack/react-query';
import { SOCIAL_PROVIDER_LABEL, SOCIAL_PROVIDERS, type SocialProvider } from '@saju/shared';
import { ArrowLeft, Check, Mail } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Page } from '@/components/AppShell';
import { Wordmark } from '@/components/Seal';
import { Button, Field, IconButton, PageHeader, Spinner, TextInput } from '@/components/ui';
import { qk, useConfig } from '@/hooks/queries';
import { api, ApiError, friendlyMessage } from '@/lib/api';
import { track } from '@/lib/analytics';
import { adoptDeviceDraft } from '@/lib/deviceDraft';
import { t } from '@/lib/copy';
import { isInAppBrowser } from '@/lib/platform';
import { storage } from '@/lib/storage';
import { callbackUri, lastLogin, OAUTH_KEY, rememberLogin, startSocial, type SavedOAuth } from '@/lib/socialLogin';
import { toast } from '@/components/Toast';
import { useSession } from '@/lib/session';
import { useGoBack } from '@/hooks/useGoBack';

const SOCIAL_LABEL: Record<SocialProvider, string> = { kakao: '카카오로 계속하기', naver: '네이버로 계속하기', google: 'Google로 계속하기', apple: 'Apple로 계속하기' };
const SOCIAL_STYLE: Record<SocialProvider, string> = {
  kakao: 'bg-[#FEE500] text-[#191919]',
  naver: 'bg-[#03C75A] text-white',
  google: 'border border-line-strong bg-surface text-ink',
  apple: 'bg-black text-white',
};

/**
 * 제공자 로고 — 각 사의 로그인 버튼 가이드(네이버·카카오 검수, 구글 브랜딩 가이드)는 버튼에 공식 로고를 함께 두도록 한다.
 * Apple 은 로고 없이 문구만 두었다(Apple 로고 가이드에 맞춘 이미지가 필요해 키 발급 때 함께 넣는다).
 */
const SOCIAL_ICON: Partial<Record<SocialProvider, React.ReactNode>> = {
  naver: (
    <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
      <path d="M16.273 12.845 7.376 0H0v24h7.726V11.156L16.624 24H24V0h-7.727v12.845z" />
    </svg>
  ),
  kakao: (
    <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden>
      <path d="M12 3C6.48 3 2 6.58 2 11c0 2.85 1.86 5.35 4.66 6.76-.15.53-.96 3.41-.99 3.63 0 0-.02.17.09.24.11.06.24.01.24.01.32-.04 3.7-2.42 4.28-2.83.56.08 1.13.12 1.72.12 5.52 0 10-3.58 10-8S17.52 3 12 3z" />
    </svg>
  ),
  google: (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.8.14-1.57.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4.01-3.1z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75z" />
    </svg>
  ),
};

/** 이 기기에서 지난번에 쓴 로그인 방법 — 버튼 오른쪽 끝에 붙인다 */
function RecentBadge() {
  return <span className="absolute right-4 rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold text-surface">최근 로그인</span>;
}

/** 운영에 키가 들어간 소셜 로그인만 — 키가 없는 제공자의 버튼은 누르면 실패하므로 그리지 않는다 */
function useSocialProviders(): SocialProvider[] {
  const config = useConfig();
  return SOCIAL_PROVIDERS.filter((p) => config.data?.socialLogin[p]);
}

function SocialButtons({ next }: { next: string }) {
  const [error, setError] = useState<string | null>(null);
  const enabled = useSocialProviders();
  if (enabled.length === 0) return null;
  const last = lastLogin();
  const start = async (p: SocialProvider) => {
    setError(null);
    try {
      await startSocial(p, next);
    } catch (e) {
      setError(friendlyMessage(e, '로그인을 시작하지 못했어요'));
    }
  };
  return (
    <div className="space-y-2">
      {enabled.map((p) => (
        <button key={p} type="button" onClick={() => start(p)} className={`relative flex h-13 w-full items-center justify-center rounded-full text-[15px] font-semibold ${SOCIAL_STYLE[p]}`}>
          {SOCIAL_ICON[p] && <span className="absolute left-6 flex items-center">{SOCIAL_ICON[p]}</span>}
          {SOCIAL_LABEL[p]}
          {last === p && <RecentBadge />}
        </button>
      ))}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}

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
function EmailVerifyField({ email, onEmailChange, verified, onVerified }: { email: string; onEmailChange: (v: string) => void; verified: boolean; onVerified: (token: string | null) => void }) {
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

function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const navigate = useNavigate();
  const goBack = useGoBack('/today');
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const next = params.get('next') || '/today';
  const reason = params.get('reason');
  const setTokens = useSession((s) => s.setTokens);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [nickname, setNickname] = useState('');
  // 가입할 때만: 확인 칸을 채웠는데 다르면 칸 아래에 바로 알린다
  const confirmMismatch = mode === 'signup' && passwordConfirm.length > 0 && passwordConfirm !== password;
  const [agree, setAgree] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 가입 이메일 인증 — 서버에 메일이 켜져 있을 때만 필요하다. 설정을 못 읽었어도 서버가 인증을 요구하면(400 required) 그때 켠다
  const config = useConfig();
  const [forceVerify, setForceVerify] = useState(false);
  const verifyRequired = mode === 'signup' && (config.data?.auth?.emailVerification === true || forceVerify);
  const [verificationToken, setVerificationToken] = useState<string | null>(null);
  /** 인증 칸을 처음 상태로 되돌릴 때 바꾸는 값(다시 그리기) */
  const [verifyRound, setVerifyRound] = useState(0);
  const needsVerification = verifyRequired && !verificationToken;
  // 소셜 로그인이 있으면 이메일 칸은 접어 두고 '이메일로 …' 버튼으로 연다. 소셜 로그인이 하나도 없으면(설정을 못 읽은 경우 포함) 바로 보여 준다
  const socialCount = useSocialProviders().length;
  const [emailOpen, setEmailOpen] = useState(false);
  const showEmailForm = emailOpen || (config.data ? socialCount === 0 : config.isError);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'signup' && needsVerification) return setError('이메일 인증을 먼저 마쳐 주세요.');
    if (mode === 'signup' && password !== passwordConfirm) return setError('두 비밀번호가 서로 달라요. 같은 비밀번호를 입력해 주세요.');
    if (mode === 'signup' && !agree) return setError('이용약관과 개인정보 처리방침에 동의해 주세요.');
    setBusy(true);
    try {
      const tokens =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.signup({ email, password, nickname: nickname || undefined, marketingConsent: marketing, ...(verifyRequired && verificationToken ? { emailVerificationToken: verificationToken } : {}) });
      setTokens(tokens);
      await adoptDeviceDraft();
      rememberLogin('email');
      track(mode === 'login' ? 'login' : 'signup', { method: 'email' });
      await qc.invalidateQueries();
      navigate(next, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('error.server.title'));
      // 인증이 필요하거나(설정을 늦게 읽음) 인증이 만료·사용됐으면 인증 칸을 처음부터 다시 보여 준다
      const reason = err instanceof ApiError ? (err.details as { emailVerification?: string } | undefined)?.emailVerification : undefined;
      if (mode === 'signup' && (reason === 'required' || reason === 'invalid')) {
        setForceVerify(true);
        setVerificationToken(null);
        setVerifyRound((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-page">
      <PageHeader
        left={
          <IconButton label={t('common.back')} onClick={goBack}>
            <ArrowLeft className="size-6" />
          </IconButton>
        }
        title={mode === 'login' ? '로그인' : '가입하기'}
        width="wide"
      />
      {/* PC: 왼쪽 서비스 소개 카드 + 오른쪽 폼 카드(480px) 2단. 모바일은 소개 → 폼 한 줄 */}
      <Page width="wide" className="pb-12 lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start lg:gap-8 lg:pt-2 xl:grid-cols-[minmax(0,1fr)_30rem]">
        <div className="pt-6 lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-10">
          <Wordmark />
          <p className="mt-4 font-serif text-xl leading-snug lg:mt-6 lg:text-[28px] lg:font-semibold">{reason === 'purchase' ? '구매 내역을 안전하게 보관하려면 로그인이 필요해요' : t('brand.slogan')}</p>
          <p className="mt-2 text-sm text-ink-2 lg:mt-3 lg:text-[15px]">게스트로 저장한 사주는 가입 후에도 그대로 이어져요.</p>
          {/* PC 전용 — 첫 화면과 같은 서비스 소개 */}
          <ul className="hidden lg:mt-8 lg:block lg:space-y-6 lg:border-t lg:border-line lg:pt-8">
            {(['transparent', 'readable', 'timeUnknown'] as const).map((k) => (
              <li key={k} className="flex gap-3">
                <Check className="mt-1 size-5 shrink-0 text-gold" aria-hidden />
                <div>
                  <p className="font-semibold">{t(`landing.valueProps.${k}.title`)}</p>
                  <p className="mt-1 text-[15px] leading-relaxed text-ink-2">{t(`landing.valueProps.${k}.body`)}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-8">
          {isInAppBrowser() && (
            <p className="mt-4 rounded-xl bg-subtle p-3 text-sm text-ink-2 lg:mb-6 lg:mt-0">
              <b>{t('error.inAppBrowser.title')}</b> {t('error.inAppBrowser.body')}
            </p>
          )}
          <div className="mt-8 lg:mt-0">
            <SocialButtons next={next} />
          </div>
          {socialCount > 0 && (
            <div className="flex items-center gap-3 py-4 text-xs text-ink-3">
              <span className="h-px flex-1 bg-line" /> 또는 <span className="h-px flex-1 bg-line" />
            </div>
          )}
          {!showEmailForm && config.data && (
            <button type="button" onClick={() => setEmailOpen(true)} className="relative flex h-13 w-full items-center justify-center rounded-full border border-line-strong bg-surface text-[15px] font-semibold text-ink enabled:hover:bg-subtle">
              <Mail className="absolute left-6 size-5" aria-hidden />
              {mode === 'login' ? '이메일로 로그인' : '이메일로 가입하기'}
              {lastLogin() === 'email' && <RecentBadge />}
            </button>
          )}
          {showEmailForm && (
          <form onSubmit={submit} className="space-y-5" noValidate>
            {verifyRequired ? (
              <EmailVerifyField key={verifyRound} email={email} onEmailChange={setEmail} verified={Boolean(verificationToken)} onVerified={setVerificationToken} />
            ) : (
              <Field label="이메일" htmlFor="email">
                <TextInput id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus={emailOpen} />
              </Field>
            )}
            <Field label="비밀번호" htmlFor="password" helper={mode === 'signup' ? '8자 이상으로 입력해 주세요.' : undefined}>
              <TextInput id="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
              {mode === 'login' && (
                <p className="text-right text-sm text-ink-2">
                  <Link to="/password/forgot" className="underline">
                    비밀번호를 잊으셨나요?
                  </Link>
                </p>
              )}
            </Field>
            {mode === 'signup' && (
              <>
                <Field label="비밀번호 확인" htmlFor="password-confirm" error={confirmMismatch ? '비밀번호가 서로 달라요.' : undefined}>
                  <TextInput id="password-confirm" type="password" autoComplete="new-password" value={passwordConfirm} onChange={(e) => setPasswordConfirm(e.target.value)} required minLength={8} aria-invalid={confirmMismatch || undefined} />
                </Field>
                <Field label="닉네임" htmlFor="nickname" helper="선택 항목입니다. 비워 두면 이메일 앞부분을 사용합니다.">
                  <TextInput id="nickname" maxLength={20} value={nickname} onChange={(e) => setNickname(e.target.value)} />
                </Field>
                <div className="space-y-2 text-[15px]">
                  <label className="flex items-start gap-2">
                    <input type="checkbox" className="mt-1 size-5 accent-[var(--action)]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                    <span>
                      (필수){' '}
                      <Link to="/legal/terms" className="underline">
                        이용약관
                      </Link>
                      과{' '}
                      <Link to="/legal/privacy" className="underline">
                        개인정보 처리방침
                      </Link>
                      에 동의합니다
                    </span>
                  </label>
                  <label className="flex items-start gap-2 text-ink-2">
                    <input type="checkbox" className="mt-1 size-5 accent-[var(--action)]" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />
                    (선택) 이벤트·혜택 소식 수신에 동의합니다
                  </label>
                </div>
              </>
            )}
            {error && (
              <p role="alert" className="rounded-xl bg-subtle p-3 text-sm text-danger">
                {error}
              </p>
            )}
            <Button
              type="submit"
              block
              size="lg"
              loading={busy}
              disabled={!email || password.length < (mode === 'signup' ? 8 : 1) || (mode === 'signup' && passwordConfirm.length < 8) || needsVerification}
            >
              {mode === 'login' ? '로그인' : '가입하고 계속하기'}
            </Button>
            {needsVerification && <p className="-mt-2 text-center text-sm text-ink-3">이메일 인증을 마치면 가입할 수 있어요.</p>}
          </form>
          )}
          <p className="mt-6 text-center text-sm text-ink-2">
            {mode === 'login' ? (
              <>
                처음이신가요?{' '}
                <Link to={`/signup?next=${encodeURIComponent(next)}`} className="font-semibold underline">
                  가입하기
                </Link>
              </>
            ) : (
              <>
                이미 계정이 있나요?{' '}
                <Link to={`/login?next=${encodeURIComponent(next)}`} className="font-semibold underline">
                  로그인
                </Link>
              </>
            )}
          </p>
          {socialCount > 0 && (
            // 소셜 로그인은 처음이면 동의 체크 칸 없이 바로 가입된다 — 화면 맨 아래에 작게 알린다
            <p className="mt-6 border-t border-line pt-4 text-center text-xs leading-relaxed text-ink-3">
              소셜 계정으로 처음 계속하면 바로 가입되며,{' '}
              <Link to="/legal/terms" className="underline">
                이용약관
              </Link>
              과{' '}
              <Link to="/legal/privacy" className="underline">
                개인정보 처리방침
              </Link>
              에 동의하는 것으로 봐요.
            </p>
          )}
        </div>
      </Page>
    </div>
  );
}

export const LoginPage = () => <AuthForm mode="login" />;
export const SignupPage = () => <AuthForm mode="signup" />;

/** 소셜 로그인 콜백 — /auth/callback/:provider?code=&state= */
export function OAuthCallbackPage() {
  const { provider } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const setTokens = useSession((s) => s.setTokens);
  const [error, setError] = useState<{ title: string; body?: string; back: string; backLabel: string } | null>(null);
  const [linking, setLinking] = useState(false);
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const saved = storage.getJSON<SavedOAuth>(OAUTH_KEY) ?? {};
    const link = saved.mode === 'link';
    setLinking(link);
    const back = link ? saved.next || '/my/settings' : '/login';
    const backLabel = link ? '설정으로 돌아가기' : '로그인 화면으로';
    const fail = (title: string, body?: string) => setError({ title, body, back, backLabel });
    const code = params.get('code');
    const state = params.get('state') ?? undefined;
    if (params.get('error') || !code) return fail(link ? '연결을 취소했거나 실패했어요.' : '로그인을 취소했거나 실패했어요.');
    // 로그인 CSRF 방지: 이 기기에서 시작한 로그인(state 일치)만 처리
    if (!saved.state || state !== saved.state) return fail('보안 검증에 실패했어요. 다시 시도해 주세요.');
    storage.remove(OAUTH_KEY);
    const body = { code, state, redirectUri: callbackUri(provider!), name: params.get('name') ?? undefined };
    const label = SOCIAL_PROVIDER_LABEL[provider as SocialProvider] ?? provider;
    if (link) {
      // 마이 > 설정 > 로그인 방법에서 시작한 연결 — 새 계정을 만들지 않고 지금 계정에 붙인다
      api
        .linkOauth(provider!, body)
        .then(async () => {
          toast(`${label} 로그인을 연결했어요`);
          await qc.invalidateQueries({ queryKey: qk.loginMethods });
          navigate(saved.next || '/my/settings', { replace: true });
        })
        .catch((e) => fail(friendlyMessage(e, '연결하지 못했어요.')));
      return;
    }
    api
      .oauthCallback(provider!, body)
      .then(async (tokens) => {
        setTokens(tokens);
        await adoptDeviceDraft();
        rememberLogin(provider as SocialProvider);
        // 소셜로 처음 가입했으면 가입 전환(signup)으로 센다(서버가 isNewUser 로 알려 준다)
        track(tokens.isNewUser ? 'signup' : 'login', { method: provider });
        await qc.invalidateQueries();
        navigate(saved.next || '/today', { replace: true });
      })
      .catch((e) => {
        // 같은 이메일로 다른 방법에 가입돼 있으면 새 계정을 만들지 않는다 — 그 방법으로 로그인한 뒤 마이에서 연결하게 안내한다
        const reason = e instanceof ApiError ? (e.details as { reason?: string } | undefined)?.reason : undefined;
        if (reason === 'EMAIL_REGISTERED') return fail('이미 가입한 계정이 있어요', friendlyMessage(e));
        fail(friendlyMessage(e, '로그인에 실패했어요.'));
      });
  }, [navigate, params, provider, qc, setTokens]);
  return (
    <Page className="lg:pt-16">
      {/* PC: 가운데 카드 */}
      <div className="lg:rounded-3xl lg:border lg:border-line lg:bg-surface">
        {error ? (
          <div role="alert" className="flex flex-col items-center gap-3 px-6 py-14 text-center">
            <p className="text-lg font-semibold">{error.title}</p>
            {error.body && <p className="max-w-md text-[15px] leading-relaxed text-ink-2">{error.body}</p>}
            <Button variant="secondary" size="sm" onClick={() => navigate(error.back, { replace: true })}>
              {error.backLabel}
            </Button>
          </div>
        ) : (
          <Spinner label={linking ? '로그인 방법을 연결하고 있어요' : '로그인하고 있어요'} />
        )}
      </div>
    </Page>
  );
}
