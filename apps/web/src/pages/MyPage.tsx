import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Pencil, Trash2 } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { RELATION_LABEL, SOCIAL_PROVIDER_LABEL, SOCIAL_PROVIDERS, type AuthTokensDto, type SocialProvider } from '@saju/shared';
import { Page } from '@/components/AppShell';
import { BottomSheet } from '@/components/BottomSheet';
import { toast } from '@/components/Toast';
import { Badge, Button, Card, Field, PageHeader, Segmented, TextInput, Toggle, cx } from '@/components/ui';
import { qk, useConfig, useProfiles, useWallet } from '@/hooks/queries';
import { SessionGateError, useSessionGate } from '@/hooks/useSessionGate';
import { ApiError, api, friendlyMessage } from '@/lib/api';
import { startSocial } from '@/lib/socialLogin';
import { honorOf, t } from '@/lib/copy';
import { IS_TOSS, native, nativePlatform } from '@/lib/platform';
import { storage } from '@/lib/storage';
import { isMember, useSession } from '@/lib/session';
import { useTheme, type ThemeMode } from '@/lib/theme';

const PROVIDER_LABEL: Record<string, string> = { kakao: '카카오', naver: '네이버', google: '구글', apple: '애플', email: '이메일', guest: '게스트', toss: '토스' };

export function MyPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const user = useSession((s) => s.user);
  const refreshToken = useSession((s) => s.refreshToken);
  const clear = useSession((s) => s.clear);
  const theme = useTheme();
  const gate = useSessionGate();
  const profiles = useProfiles();
  const wallet = useWallet();
  const [confirmDelete, setConfirmDelete] = useState(false);
  // 토스 미니앱: 사주 삭제 확인을 시스템 대화상자(취소/확인) 대신 앱 안 시트([닫기]/[삭제하기])로 묻는다
  const [removeTarget, setRemoveTarget] = useState<{ id: string; name: string } | null>(null);
  const [changePassword, setChangePassword] = useState(false);
  const closeChangePassword = useCallback(() => setChangePassword(false), []);
  const setUser = useSession((s) => s.setUser);
  // 서버에 저장된 값(게스트 포함, 값이 없는 예전 응답은 켜짐)으로 시작하고, 이 기기에서 끈 적이 있으면 꺼짐이다
  const [pushOn, setPushOn] = useState(() => (user?.pushEnabled ?? true) && !native.pushOptedOut?.());
  // 푸시는 앱에서만 받는다 — 웹에는 푸시 토큰을 등록하는 경로가 없어서 토글을 보이지 않는다
  const canPush = nativePlatform() !== 'web';

  const removeProfile = useMutation({
    mutationFn: (id: string) => api.deleteProfile(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.profiles }),
  });
  const member = isMember(user);

  const logout = async () => {
    // 이 기기의 푸시 토큰을 계정에서 해제 (앱 계층이 저장한 "userId|platform|token")
    const mark = storage.get('yd.native.pushToken');
    const token = mark?.split('|').slice(2).join('|');
    if (token) {
      await api.unregisterPush(token).catch(() => undefined);
      storage.remove('yd.native.pushToken');
    }
    if (refreshToken) await api.logout(refreshToken).catch(() => undefined);
    clear();
    qc.clear();
    navigate('/', { replace: true });
  };
  const deleteAccount = async () => {
    await api.deleteMe();
    clear();
    qc.clear();
    toast('탈퇴했어요. 그동안 이용해 주셔서 고마워요.');
    navigate('/', { replace: true });
  };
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

  return (
    <div className="min-h-page">
      <PageHeader title={t('tabs.my')} width="wide" />
      {/*
        모바일: 한 줄로 계정 → 저장한 사주 → 메뉴 → 설정 차례.
        PC: 왼쪽 8칸(저장한 사주·보관함·결제 내역 등 바로 가기) + 오른쪽 4칸(계정·질문권 → 설정·약관). 1280px 아래에서는 7:5.
        계정 카드는 오른쪽 첫 줄, 왼쪽 묶음은 두 줄에 걸치고, 오른쪽 나머지는 계정 카드 바로 아래 줄에 놓는다(DOM 순서는 모바일 그대로)
      */}
      <Page width="wide" className={cx('space-y-4 pb-10 lg:grid lg:grid-cols-12 lg:items-start lg:gap-x-6 lg:gap-y-6 lg:space-y-0', gate.failed ? 'lg:grid-rows-[auto_auto_1fr]' : 'lg:grid-rows-[auto_1fr]')}>
        {gate.failed && (
          <div className="lg:col-span-12 lg:row-start-1">
            <SessionGateError onRetry={gate.retry} />
          </div>
        )}
        <Card className={cx('lg:col-span-5 lg:col-start-8 lg:p-7 xl:col-span-4 xl:col-start-9', gate.failed ? 'lg:row-start-2' : 'lg:row-start-1')}>
          {member ? (
            <div className="flex items-center justify-between">
              <div className="lg:min-w-0">
                <p className="text-lg font-semibold lg:text-xl">{t('common.honorific', { name: user!.nickname })}</p>
                <p className="text-sm text-ink-3 lg:break-all">{user!.email ?? `${PROVIDER_LABEL[user!.provider] ?? user!.provider}로 로그인했어요`}</p>
              </div>
              {user!.isPremium && <Badge tone="gold">플러스</Badge>}
            </div>
          ) : IS_TOSS ? (
            // 토스 미니앱에는 로그인 화면이 없다 — 토스 계정으로 자동으로 들어온다
            <p className="text-sm text-ink-2">저장한 사주는 이 기기에 보관돼요. 토스 앱을 최신 버전으로 올리면 기기를 바꿔도 이어서 볼 수 있어요.</p>
          ) : (
            <div className="space-y-3">
              <p className="font-semibold">로그인하면 저장한 사주와 구매 내역을 안전하게 보관해요</p>
              <p className="text-sm text-ink-2">지금까지 저장한 사주 정보는 그대로 유지돼요.</p>
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={() => navigate('/login?next=/my')}>로그인</Button>
                <Button variant="secondary" onClick={() => navigate('/signup?next=/my')}>
                  가입하기
                </Button>
              </div>
            </div>
          )}
          {!IS_TOSS && wallet.data && (
            <Link to="/my/payments" className="mt-4 flex items-center justify-between rounded-xl bg-subtle px-4 py-3 text-sm lg:mt-5 lg:py-4 lg:text-[15px]">
              <span>AI 상담 질문권</span>
              <span className="tabular font-semibold lg:text-lg">{wallet.data.credits}회</span>
            </Link>
          )}
          {/* 출석 보상 안내 — 오늘의 운세를 7일 연속으로 열면 무상 질문권 1회(docs/features/attendance.md) */}
          {!IS_TOSS && wallet.data && (
            <Link to="/today" className="mt-2 block text-xs leading-relaxed text-ink-3 hover:text-ink-2">
              {t('attendance.myHint')}
            </Link>
          )}
        </Card>

        <div className={cx('space-y-4 lg:col-span-7 lg:col-start-1 lg:row-span-2 lg:space-y-6 xl:col-span-8', gate.failed ? 'lg:row-start-2' : 'lg:row-start-1')}>
          <Card className="lg:p-8">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold lg:text-[22px] lg:font-bold">
                {t('my.savedProfiles')} ({profiles.data?.length ?? 0})
              </h2>
              <Link to="/profiles/new?save=1&relation=family&next=/my" className="text-sm font-semibold text-gold lg:text-[15px]">
                + {t('my.addProfile')}
              </Link>
            </div>
            {profiles.data && profiles.data.length === 0 && <p className="mt-3 text-sm text-ink-3">{t('empty.savedProfiles.body')}</p>}
            <ul className="mt-3 divide-y divide-line lg:mt-4 xl:grid xl:grid-cols-2 xl:gap-x-8 xl:divide-y-0">
              {profiles.data?.map((p) => (
                <li key={p.id} className="flex items-center gap-2 py-3 lg:py-4 xl:border-b xl:border-line">
                  <Link to={`/saju/${p.id}`} className="flex-1 lg:min-w-0">
                    <p className="font-medium lg:text-[17px]">
                      {p.name} <span className="text-xs text-ink-3">{RELATION_LABEL[p.relation]}</span>
                    </p>
                    <p className="text-sm text-ink-3">
                      {p.birth.calendar === 'lunar' ? '음력' : '양력'} {p.birth.year}.{p.birth.month}.{p.birth.day} · {p.zodiac}띠
                    </p>
                  </Link>
                  <Link to={`/profiles/${p.id}/edit`} aria-label={`${p.name} 수정`} className="grid size-10 place-items-center rounded-full text-ink-3 hover:bg-subtle">
                    <Pencil className="size-4" />
                  </Link>
                  <button
                    type="button"
                    aria-label={`${p.name} 삭제`}
                    className="grid size-10 place-items-center rounded-full text-ink-3 hover:bg-subtle"
                    onClick={() => {
                      if (IS_TOSS) setRemoveTarget({ id: p.id, name: p.name });
                      else if (window.confirm(`${honorOf(p.name)} 사주를 삭제할까요?`)) removeProfile.mutate(p.id);
                    }}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          </Card>

          {/* PC: 보관함·결제 내역·구매를 앞에 두고 나머지 메뉴와 함께 3열 타일로 */}
          <Card className="divide-y divide-line p-0 lg:grid lg:grid-cols-2 lg:gap-4 lg:divide-y-0 lg:border-0 lg:bg-transparent xl:grid-cols-3">
            {[
              ['/my/reports', '내 리포트 보관함'],
              ['/my/payments', t('my.payments')],
              // 토스 미니앱 첫 버전에는 이용권(질문권)이 없다 — 리포트만 판다
              ['/store', IS_TOSS ? '리포트 구매' : '이용권 · 리포트 구매'],
              ['/basics', '사주 기초'],
              ['/manse', '만세력'],
              ['/dream', '꿈해몽'],
              ['/zodiac', '띠별 운세'],
              ['/horoscope', '별자리 운세'],
              ['/taekil', t('taekil.meta.menuLabel')],
              // 관리자 계정에만 운영 통계(/admin)를 보여 준다
              ...(user?.role === 'admin' ? [['/admin', '운영 통계']] : []),
            ].map(([to, label], i) => (
              <Link
                key={to}
                to={to!}
                className={cx(
                  'flex items-center justify-between px-5 py-4 lg:rounded-2xl lg:border lg:border-line lg:bg-surface lg:px-6 lg:transition-colors lg:hover:border-line-strong',
                  // 앞의 셋(보관함·결제 내역·구매)은 PC 에서 더 크게
                  i < 3 && 'lg:py-7 lg:text-[17px] lg:font-semibold',
                )}
              >
                {label}
                <ChevronRight className="size-5 text-ink-3" aria-hidden />
              </Link>
            ))}
          </Card>
        </div>

        <div className={cx('space-y-4 lg:col-span-5 lg:col-start-8 xl:col-span-4 xl:col-start-9', gate.failed ? 'lg:row-start-3' : 'lg:row-start-2')}>
          <Card className="space-y-5 lg:p-7">
            {/* 토스 미니앱 첫 버전: 알림·화면 테마 선택 없음(밝은 화면 고정) */}
            {!IS_TOSS && canPush && (
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">{t('my.notifications')}</p>
                <p className="text-sm text-ink-3">{t('my.dailyPushTime')} 08:00</p>
              </div>
              <Toggle checked={pushOn} onChange={togglePush} label={t('my.notifications')} />
            </div>
            )}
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
            {user?.provider === 'email' && (
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium">비밀번호</p>
                  <p className="text-sm text-ink-3">이메일 계정의 비밀번호를 바꿔요</p>
                </div>
                <Button variant="secondary" size="sm" className="lg:shrink-0" onClick={() => setChangePassword(true)}>
                  비밀번호 변경
                </Button>
              </div>
            )}
          </Card>

          {member && !IS_TOSS && user?.provider !== 'toss' && <LoginMethodsCard />}

          <Card className="divide-y divide-line p-0 text-[15px]">
            <Link to="/legal/terms" className="block px-5 py-4 lg:px-7">
              {t('my.terms')}
            </Link>
            <Link to="/legal/privacy" className="block px-5 py-4 lg:px-7">
              {t('my.privacy')}
            </Link>
            <Link to="/legal/refund" className="block px-5 py-4 lg:px-7">
              {t('my.refund')}
            </Link>
            <Link to="/legal/disclaimer" className="block px-5 py-4 lg:px-7">
              {t('my.disclaimer')}
            </Link>
          </Card>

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
        </div>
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
            <Button onClick={deleteAccount}>{t('my.deleteAccount')}</Button>
          </div>
        }
      >
        <p className="text-[15px] leading-relaxed text-ink-2">{t('my.deleteConfirmBody')}</p>
        <p className="mt-2 text-sm text-ink-3">결제 기록은 전자상거래법에 따라 5년간 익명으로 보관돼요.</p>
      </BottomSheet>
      <PasswordChangeSheet open={changePassword} onClose={closeChangePassword} />
      {IS_TOSS && (
        <BottomSheet
          open={removeTarget !== null}
          onClose={() => setRemoveTarget(null)}
          title={removeTarget ? `${honorOf(removeTarget.name)} 사주를 삭제할까요?` : ''}
          footer={
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => setRemoveTarget(null)}>
                {t('common.cancel')}
              </Button>
              <Button
                onClick={() => {
                  if (removeTarget) removeProfile.mutate(removeTarget.id);
                  setRemoveTarget(null);
                }}
              >
                삭제하기
              </Button>
            </div>
          }
        >
          <p className="text-[15px] leading-relaxed text-ink-2">저장한 이름과 생년월일 정보를 지워요. 지운 뒤에는 되돌릴 수 없어요.</p>
        </BottomSheet>
      )}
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
      await startSocial(p, '/my', 'link');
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
