/**
 * 설정(/my/settings) — 화면 테마·글자 크기·알림, 계정(로그인 방법·비밀번호), 고객센터(문의하기 /support·이메일), 약관·정책, 로그아웃·탈퇴.
 * 마이(/my)에는 계정 요약·저장한 사주·내 활동만 두고, 자주 바꾸지 않는 항목은 이 화면으로 모은다.
 * 토스 미니앱: 알림·화면 테마·로그아웃·로그인 방법이 없다(토스 계정으로 자동 로그인, 밝은 화면 고정)
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { SOCIAL_PROVIDER_LABEL, SOCIAL_PROVIDERS, type AuthTokensDto, type SocialProvider } from '@saju/shared';
import { Page } from '@/components/AppShell';
import { BottomSheet } from '@/components/BottomSheet';
import { toast } from '@/components/Toast';
import { Button, Card, Field, IconButton, PageHeader, Segmented, TextInput, Toggle } from '@/components/ui';
import { qk, useConfig } from '@/hooks/queries';
import { useLogout } from '@/hooks/useLogout';
import { ApiError, api, friendlyMessage } from '@/lib/api';
import { t } from '@/lib/copy';
import { BUSINESS } from '@/lib/legal';
import { IS_TOSS, native, nativePlatform } from '@/lib/platform';
import { isMember, useSession } from '@/lib/session';
import { startSocial } from '@/lib/socialLogin';
import { useTheme, type ThemeMode } from '@/lib/theme';
import { useGoBack } from '@/hooks/useGoBack';
import { clearDeviceSaju } from '@/lib/deviceDraft';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="mb-2 px-1 text-sm font-semibold text-ink-3">{title}</h2>
      {children}
    </section>
  );
}

export function SettingsPage() {
  const navigate = useNavigate();
  const goBack = useGoBack('/my');
  const qc = useQueryClient();
  const user = useSession((s) => s.user);
  const clear = useSession((s) => s.clear);
  const setUser = useSession((s) => s.setUser);
  const theme = useTheme();
  const config = useConfig();
  const member = isMember(user);
  const supportEmail = config.data?.supportEmail || BUSINESS.EMAIL || null;
  // 마이페이지 패널의 '회원탈퇴'는 이 화면으로 오면서 탈퇴 확인 창을 바로 연다(state.confirmDelete)
  const location = useLocation();
  const [confirmDelete, setConfirmDelete] = useState(() => member && Boolean((location.state as { confirmDelete?: boolean } | null)?.confirmDelete));
  useEffect(() => {
    // 새로고침·뒤로가기로 다시 들어왔을 때 확인 창이 또 열리지 않게 기록의 state 를 비운다
    if ((location.state as { confirmDelete?: boolean } | null)?.confirmDelete) navigate('.', { replace: true, state: null });
  }, [location.state, navigate]);
  const [changePassword, setChangePassword] = useState(false);
  const closeChangePassword = useCallback(() => setChangePassword(false), []);
  // 서버에 저장된 값(게스트 포함, 값이 없는 예전 응답은 켜짐)으로 시작하고, 이 기기에서 끈 적이 있으면 꺼짐이다
  const [pushOn, setPushOn] = useState(() => (user?.pushEnabled ?? true) && !native.pushOptedOut?.());
  // 푸시는 앱에서만 받는다 — 웹에는 푸시 토큰을 등록하는 경로가 없어서 토글을 보이지 않는다
  const canPush = !IS_TOSS && nativePlatform() !== 'web';

  const logout = useLogout();
  const deleteAccount = useMutation({
    mutationFn: () => api.deleteMe(),
    onSuccess: () => {
      clear();
      clearDeviceSaju();
      qc.clear();
      toast('탈퇴했어요. 그동안 이용해 주셔서 고마워요.');
      navigate('/', { replace: true });
    },
    onError: (e) => toast(friendlyMessage(e, '탈퇴하지 못했어요. 잠시 뒤 다시 시도해 주세요.')),
  });
  /**
   * 알림 토글 — 앱 계층(native/push.ts)이 켜면 권한을 받아 토큰을 등록하고(로그아웃 때 해제할 수 있게 등록 표시를 남긴다),
   * 끄면 이 기기 토큰을 해제한다. 수신 동의는 게스트도 서버에 저장한다(PATCH /auth/me 는 게스트 토큰도 받는다)
   */
  const togglePush = async (on: boolean) => {
    setPushOn(on);
    if (native.setPush && !(await native.setPush(on))) {
      setPushOn(false);
      toast('알림 권한이 꺼져 있어요. 기기 설정에서 달달사주 알림을 허용해 주세요.');
      return;
    }
    if (user) {
      const updated = await api.updateMe({ pushEnabled: on }).catch(() => null);
      if (updated) setUser(updated);
    }
  };

  const linkRow = 'flex items-center justify-between px-5 py-4 text-[15px] hover:bg-subtle lg:px-6';

  return (
    <div className="min-h-page">
      <PageHeader
        left={
          <IconButton label={t('common.back')} onClick={goBack}>
            <ArrowLeft className="size-6" />
          </IconButton>
        }
        title="설정"
      />
      <Page className="space-y-6 pb-10">
        <Section title="화면">
          <Card className="space-y-5">
            {!IS_TOSS && (
              <div className="space-y-2">
                <p className="font-medium">{t('my.theme.label')}</p>
                <Segmented<ThemeMode>
                  name={t('my.theme.label')}
                  value={theme.mode}
                  onChange={theme.setMode}
                  options={[
                    { value: 'light', label: t('my.theme.light') },
                    { value: 'dark', label: t('my.theme.dark') },
                    { value: 'system', label: t('my.theme.system') },
                  ]}
                />
              </div>
            )}
            <div className="space-y-2">
              <p className="font-medium">{t('my.fontSize')}</p>
              <Segmented
                name={t('my.fontSize')}
                value={String(theme.fontScale)}
                onChange={(v) => theme.setFontScale(Number(v))}
                options={[
                  { value: '0.9375', label: '작게' },
                  { value: '1', label: '보통' },
                  { value: '1.125', label: '크게' },
                  { value: '1.25', label: '아주 크게' },
                ]}
              />
            </div>
          </Card>
        </Section>

        {canPush && (
          <Section title="알림">
            <Card>
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium">{t('my.notifications')}</p>
                  <p className="text-sm text-ink-3">{t('my.dailyPushTime')} 08:00</p>
                </div>
                <Toggle checked={pushOn} onChange={togglePush} label={t('my.notifications')} />
              </div>
            </Card>
          </Section>
        )}

        {member && (user?.provider === 'email' || !IS_TOSS) && (
          <Section title="계정">
            <div className="space-y-3">
              {!IS_TOSS && <LoginMethodsCard />}
              {user?.provider === 'email' && (
                <Card>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-medium">비밀번호</p>
                      <p className="text-sm text-ink-3">이메일 계정의 비밀번호를 바꿔요</p>
                    </div>
                    <Button variant="secondary" size="sm" className="shrink-0" onClick={() => setChangePassword(true)}>
                      비밀번호 변경
                    </Button>
                  </div>
                </Card>
              )}
            </div>
          </Section>
        )}

        {!IS_TOSS && (
          <Section title="고객센터">
            <Card className="divide-y divide-line p-0">
              <Link to="/support" className={linkRow}>
                <span>
                  <span className="block">{t('support.title')}</span>
                  <span className="block text-sm text-ink-3">오류 문의·의견 보내기·환불 요청</span>
                </span>
                <ChevronRight className="size-5 text-ink-3" aria-hidden />
              </Link>
              {supportEmail && (
                <a href={`mailto:${supportEmail}`} className={linkRow}>
                  <span>
                    <span className="block">이메일로 문의하기</span>
                    <span className="block text-sm text-ink-3">{supportEmail}</span>
                  </span>
                  <ChevronRight className="size-5 text-ink-3" aria-hidden />
                </a>
              )}
            </Card>
          </Section>
        )}

        <Section title="약관·정책">
          <Card className="divide-y divide-line p-0">
            {[
              ['/legal/terms', t('my.terms')],
              ['/legal/privacy', t('my.privacy')],
              ['/legal/refund', t('my.refund')],
              ['/legal/disclaimer', t('my.disclaimer')],
            ].map(([to, label]) => (
              <Link key={to} to={to!} className={linkRow}>
                {label}
                <ChevronRight className="size-5 text-ink-3" aria-hidden />
              </Link>
            ))}
          </Card>
        </Section>

        {member && (
          <div className="flex justify-between px-1 text-sm text-ink-3">
            {IS_TOSS ? (
              <span />
            ) : (
              <button type="button" onClick={logout} className="underline">
                {t('my.logout')}
              </button>
            )}
            <button type="button" onClick={() => setConfirmDelete(true)} className="underline">
              {t('my.deleteAccount')}
            </button>
          </div>
        )}
        <p className="px-1 text-xs text-ink-3">{t('disclaimer.footer')}</p>
      </Page>

      <BottomSheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t('my.deleteConfirmTitle')}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
              {t('common.cancel')}
            </Button>
            <Button loading={deleteAccount.isPending} onClick={() => deleteAccount.mutate()}>
              {t('my.deleteAccount')}
            </Button>
          </div>
        }
      >
        <p className="text-[15px] leading-relaxed text-ink-2">{t('my.deleteConfirmBody')}</p>
        <p className="mt-2 text-sm text-ink-3">결제 기록은 전자상거래법에 따라 5년간 익명으로 보관돼요.</p>
      </BottomSheet>
      <PasswordChangeSheet open={changePassword} onClose={closeChangePassword} />
    </div>
  );
}

/**
 * 로그인 방법 — 처음 가입한 방법과 연결한 소셜 로그인. 연결해 두면 어느 버튼으로 들어와도 같은 계정이 열린다(docs/features/auth.md 「계정 연결」).
 * 연결하기는 그 소셜 동의 화면을 거쳐 콜백(/auth/callback/:provider, mode=link)에서 붙인다. 처음 가입한 방법은 해제할 수 없다
 */
function LoginMethodsCard() {
  const qc = useQueryClient();
  const config = useConfig();
  const methods = useQuery({ queryKey: qk.loginMethods, queryFn: api.loginMethods });
  const [busy, setBusy] = useState<string | null>(null);
  const list = methods.data?.methods ?? [];
  const byProvider = new Map(list.map((m) => [m.provider, m]));
  // 가입한 방법 → 켜진 소셜 로그인 순서. 운영에서 꺼졌어도 이미 연결한 것은 보여 준다(해제할 수 있게)
  const rows: ('email' | SocialProvider)[] = [
    ...list.filter((m) => m.primary).map((m) => m.provider),
    ...SOCIAL_PROVIDERS.filter((p) => !byProvider.get(p)?.primary && (config.data?.socialLogin[p] || byProvider.has(p))),
  ];
  const label = (p: 'email' | SocialProvider) => (p === 'email' ? '이메일' : SOCIAL_PROVIDER_LABEL[p]);
  const link = async (p: SocialProvider) => {
    setBusy(p);
    try {
      await startSocial(p, '/my/settings', 'link');
    } catch (e) {
      toast(friendlyMessage(e, '연결을 시작하지 못했어요'));
      setBusy(null);
    }
  };
  const unlink = async (p: SocialProvider) => {
    setBusy(p);
    try {
      qc.setQueryData(qk.loginMethods, await api.unlinkIdentity(p));
      toast(`${label(p)} 연결을 해제했어요`);
    } catch (e) {
      toast(friendlyMessage(e, '해제하지 못했어요'));
    } finally {
      setBusy(null);
    }
  };
  if (methods.isError) return null;
  return (
    <Card className="space-y-4 lg:p-7">
      <div>
        <p className="font-medium">로그인 방법</p>
        <p className="mt-1 text-sm leading-relaxed text-ink-3">연결해 두면 어느 방법으로 로그인해도 같은 계정이 열려요. 산 리포트와 저장한 사주도 그대로 보여요.</p>
      </div>
      <ul className="divide-y divide-line">
        {rows.map((p) => {
          const m = byProvider.get(p);
          return (
            <li key={p} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div>
                <p className="text-[15px]">{label(p)}</p>
                {m && <p className="text-xs text-ink-3">{m.primary ? '가입한 방법' : '연결됨'}</p>}
              </div>
              {m?.primary ? null : m ? (
                <button type="button" disabled={busy !== null} onClick={() => void unlink(p as SocialProvider)} className="text-sm text-ink-3 underline underline-offset-4 disabled:opacity-40">
                  해제
                </button>
              ) : (
                <Button variant="secondary" size="sm" loading={busy === p} disabled={busy !== null && busy !== p} onClick={() => void link(p as SocialProvider)}>
                  연결하기
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** 이메일 계정의 비밀번호 변경 — 현재 비밀번호를 확인하고 바꾼다. 현재 기기의 로그인은 유지된다 */
function PasswordChangeSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // BottomSheet 가 onClose 가 바뀔 때마다 포커스를 옮기므로 입력 중 재생성되지 않게 고정
  const close = useCallback(() => {
    setCurrent('');
    setNext('');
    setConfirm('');
    setError(null);
    onClose();
  }, [onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (next !== confirm) return setError('새 비밀번호가 서로 달라요. 같은 비밀번호를 입력해 주세요.');
    if (next === current) return setError('현재 비밀번호와 다른 비밀번호를 입력해 주세요.');
    setBusy(true);
    try {
      const res = await api.changePassword({ currentPassword: current, newPassword: next });
      // 다른 기기의 로그인은 끊겼다 — 이 기기는 새로 받은 토큰으로 이어 간다
      if (res.accessToken && res.refreshToken && res.user) useSession.getState().setTokens(res as AuthTokensDto);
      toast('비밀번호를 바꿨어요. 다른 기기에서는 다시 로그인해야 해요.');
      close();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('error.server.title'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={close}
      title="비밀번호 변경"
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="password-change-form" loading={busy} disabled={!current || next.length < 8 || confirm.length < 8}>
            바꾸기
          </Button>
        </div>
      }
    >
      <form id="password-change-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field label="현재 비밀번호" htmlFor="pw-current">
          <TextInput id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
        </Field>
        <Field label="새 비밀번호" htmlFor="pw-next" helper="8자 이상으로 입력해 주세요.">
          <TextInput id="pw-next" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} />
        </Field>
        <Field label="새 비밀번호 확인" htmlFor="pw-confirm">
          <TextInput id="pw-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} />
        </Field>
        {error && (
          <p role="alert" className="rounded-xl bg-subtle p-3 text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </BottomSheet>
  );
}
