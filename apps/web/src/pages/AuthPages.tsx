import { useQueryClient } from '@tanstack/react-query';
import { SOCIAL_PROVIDER_LABEL, type SocialProvider } from '@saju/shared';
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
import { callbackUri, lastLogin, OAUTH_KEY, rememberLogin, type SavedOAuth } from '@/lib/socialLogin';
import { toast } from '@/components/Toast';
import { useSession } from '@/lib/session';
import { useGoBack } from '@/hooks/useGoBack';
import { EmailVerifyField } from './auth/EmailVerifyField';
import { RecentBadge, SocialButtons, useSocialProviders } from './auth/SocialButtons';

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
