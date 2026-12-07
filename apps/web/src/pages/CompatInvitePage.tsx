import { COMPAT_INVITE_LABEL_MAX, type ReadingSection } from '@saju/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { HeartHandshake } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { Page } from '@/components/AppShell';
import { ReadingSectionCard } from '@/components/ReadingSection';
import { toast } from '@/components/Toast';
import { Button, Card, ErrorState, Field, PageHeader, ScoreBar, Spinner, TextInput, cx } from '@/components/ui';
import { useProfiles } from '@/hooks/queries';
import { ApiError, api, friendlyMessage } from '@/lib/api';
import { COMPAT_INVITES_QUERY_KEY, currentInviteToken, forgetInviteToken, inviteDate, inviteResultPath, isInviteToken, pickInviteProfile, rememberInviteToken } from '@/lib/compatInvite';
import { t } from '@/lib/copy';
import { ensureSession, isMember, useSession } from '@/lib/session';

/**
 * /invite/:token — 받은 초대 링크로 들어온 첫 화면. 토큰을 이 기기 저장소로 옮기고 /invite 로 바꾼다
 * (주소에 토큰이 남지 않게 — 사주 입력·로그인을 다녀와도 이어서 받는다. lib/compatInvite.ts)
 */
export function InviteTokenPage() {
  const { token } = useParams();
  // 잘린 링크면 전에 열어 둔 다른 초대가 보이지 않게 지운다
  if (isInviteToken(token)) rememberInviteToken(token);
  else forgetInviteToken();
  return <Navigate to="/invite" replace />;
}

/**
 * /invite — 받은 사람 화면(하단 탭 없이 한 가지 일에 집중). 초대한 분 → 내 사주 고르기(없으면 생년월일 입력) → 결과 공유 동의 → 궁합 보기.
 * 게스트도 볼 수 있다(세션이 없으면 받을 때 게스트 계정을 만든다). 초대한 분의 생년월일·사주는 보이지 않는다
 */
export function InvitePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [search] = useSearchParams();
  const [token] = useState(currentInviteToken);
  const userId = useSession((s) => s.user?.id ?? null);
  const labelId = useId();
  const consentId = useId();
  const q = useQuery({
    queryKey: ['compatInvite', 'lookup', token, userId],
    queryFn: () => api.compatInviteLookup(token!),
    enabled: Boolean(token),
    staleTime: Infinity,
    retry: false,
  });
  const profiles = useProfiles(Boolean(token));
  const list = useMemo(() => profiles.data ?? [], [profiles.data]);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    if (picked && list.some((p) => p.id === picked)) return;
    setPicked(pickInviteProfile(list, search.get('picked') === 'new'));
  }, [list, picked, search]);
  const [label, setLabel] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const invite = q.data;
  const notFound = !token || (q.error instanceof ApiError && (q.error.status === 404 || q.error.status === 400));

  const accept = async () => {
    if (!token || !picked) return;
    if (!consent) {
      setError(t('compatInvite.consentRequired'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await ensureSession();
      const r = await api.acceptCompatInvite({ token, profileId: picked, inviteeLabel: label.trim() || undefined, consent: true });
      forgetInviteToken();
      await qc.invalidateQueries({ queryKey: COMPAT_INVITES_QUERY_KEY });
      navigate(inviteResultPath(r.inviteId), { replace: true });
    } catch (e) {
      setError(friendlyMessage(e));
      if (e instanceof ApiError && e.status === 409) void q.refetch();
    } finally {
      setBusy(false);
    }
  };
  const newProfile = () => navigate(`/profiles/new?save=1&relation=self&next=${encodeURIComponent('/invite?picked=new')}`);

  return (
    <div className="min-h-page">
      <PageHeader title={t('compatInvite.pageTitle')} width="wide" />
      <Page width="wide" className="pb-12">
        {token && q.isLoading && <Spinner />}
        {notFound && (
          <Card className="mx-auto mt-4 max-w-xl text-center lg:p-10">
            <ErrorState title={t('compatInvite.notFound')} body={t('compatInvite.notFoundBody')} />
            <Button variant="secondary" onClick={() => navigate('/', { replace: true })}>
              {t('compatInvite.goHome')}
            </Button>
          </Card>
        )}
        {!notFound && q.isError && <ErrorState title={t('error.server.title')} onRetry={() => q.refetch()} />}
        {invite && (
          <div className="space-y-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 lg:space-y-0 lg:pt-2">
            <Card as="article" className="lg:col-span-8 lg:p-10">
              <div className="flex items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-subtle text-gold" aria-hidden>
                  <HeartHandshake className="size-5" />
                </span>
                <p className="text-sm text-ink-3">{invite.inviterLabel ? t('compatInvite.from', { name: invite.inviterLabel }) : t('compatInvite.fromUnknown')}</p>
              </div>
              <h1 className="mt-4 font-serif text-[26px] font-semibold leading-snug lg:text-[34px] lg:font-bold">{t('compatInvite.heading')}</h1>
              <p className="mt-5 text-[15px] leading-relaxed text-ink-2 lg:text-[17px]">{t('compatInvite.what')}</p>
              <p className="mt-3 rounded-2xl bg-subtle p-4 text-sm leading-relaxed text-ink-2">{t('compatInvite.privacy')}</p>
            </Card>
            <Card as="section" className="lg:col-span-4 lg:p-7">
              {invite.mine ? (
                <div className="space-y-3">
                  <h2 className="text-lg font-semibold">{t('compatInvite.mine')}</h2>
                  <p className="text-sm leading-relaxed text-ink-2">{t('compatInvite.mineBody')}</p>
                  <Button block variant="secondary" onClick={() => navigate('/compatibility', { replace: true })}>
                    {t('compatInvite.goCompat')}
                  </Button>
                </div>
              ) : invite.acceptedInviteId ? (
                <div className="space-y-4">
                  <h2 className="font-serif text-xl font-semibold">{t('compatInvite.acceptedTitle')}</h2>
                  <Button block size="lg" onClick={() => navigate(inviteResultPath(invite.acceptedInviteId!), { replace: true })}>
                    {t('compatInvite.openResult')}
                  </Button>
                </div>
              ) : invite.status === 'pending' ? (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg font-semibold">{t('compatInvite.pickTitle')}</h2>
                    <p className="mt-1 text-sm leading-relaxed text-ink-2">{t('compatInvite.pickBody')}</p>
                  </div>
                  {list.length > 0 && (
                    <div className="space-y-2" role="radiogroup" aria-label={t('compatInvite.pickTitle')}>
                      {list.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          role="radio"
                          aria-checked={picked === p.id}
                          onClick={() => setPicked(p.id)}
                          className={cx('w-full rounded-2xl border p-4 text-left transition-colors', picked === p.id ? 'border-focus bg-surface' : 'border-line bg-canvas')}
                        >
                          <span className="font-semibold">{p.name}</span>
                          <span className="ml-2 text-sm text-ink-3">
                            {p.birth.calendar === 'lunar' ? '음력' : '양력'} {p.birth.year}.{p.birth.month}.{p.birth.day}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  <Button block variant={list.length > 0 ? 'secondary' : 'primary'} size={list.length > 0 ? 'md' : 'lg'} onClick={newProfile}>
                    {t('compatInvite.newProfile')}
                  </Button>
                  {list.length === 0 && <p className="text-xs text-ink-3">{t('compatInvite.newProfileBody')}</p>}
                  {list.length > 0 && (
                    <>
                      <Field label={t('compatInvite.inviteeLabel')} htmlFor={labelId} helper={t('compatInvite.inviteeLabelHelper')}>
                        <TextInput id={labelId} maxLength={COMPAT_INVITE_LABEL_MAX} value={label} onChange={(e) => setLabel(e.target.value)} />
                      </Field>
                      <div className="rounded-2xl border border-line p-4">
                        <p className="text-sm leading-relaxed text-ink">{t('compatInvite.consent')}</p>
                        <label htmlFor={consentId} className="mt-3 flex items-start gap-2 text-[15px] font-semibold">
                          <input id={consentId} type="checkbox" className="mt-0.5 size-5 accent-[var(--action)]" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                          <span>{t('compatInvite.consentRequired')}</span>
                        </label>
                      </div>
                      <Button block size="lg" loading={busy} disabled={!picked || !consent} onClick={() => void accept()}>
                        {t('compatInvite.accept')}
                      </Button>
                    </>
                  )}
                  {error && (
                    <p role="alert" className="rounded-xl bg-subtle p-3 text-sm text-danger">
                      {error}
                    </p>
                  )}
                  <p className="text-xs text-ink-3">{t('compatInvite.expires', { date: inviteDate(invite.expiresAt) })}</p>
                </div>
              ) : (
                <div role="alert" className="space-y-3">
                  <h2 className="text-lg font-semibold">
                    {invite.status === 'connected' ? t('compatInvite.taken') : invite.status === 'revoked' ? t('compatInvite.revoked') : t('compatInvite.expired')}
                  </h2>
                  <p className="text-sm leading-relaxed text-ink-2">
                    {invite.status === 'connected' ? t('compatInvite.takenBody') : invite.status === 'revoked' ? t('compatInvite.revokedBody') : t('compatInvite.expiredBody')}
                  </p>
                  <Link to="/" className="inline-block text-sm font-semibold text-gold">
                    {t('compatInvite.goHome')}
                  </Link>
                </div>
              )}
            </Card>
          </div>
        )}
        <p className="mt-6 text-xs text-ink-3">{t('disclaimer.standard')}</p>
      </Page>
    </div>
  );
}

const CAT_LABEL = { personality: '성격', romance: '끌림·애정', stability: '안정·생활', complement: '상호 보완' } as const;

/**
 * /compatibility/invites/:id — 초대로 본 궁합(초대한 사람·받은 사람 모두). 점수·등급·한 줄 평·무료 섹션만 있고,
 * 상대의 생년월일·원국은 응답에도 없다. 유료 궁합 리포트는 이 화면에서 열지 않는다(상대의 사주가 내 계정에 없다)
 */
export function CompatInviteResultPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const member = useSession((s) => isMember(s.user));
  const token = useSession((s) => s.accessToken);
  const q = useQuery({ queryKey: ['compatInvite', 'result', id], queryFn: () => api.compatInviteResult(id), enabled: Boolean(id && token), retry: false });
  const [busy, setBusy] = useState(false);
  const r = q.data;
  const gone = !token || (q.error instanceof ApiError && (q.error.status === 404 || q.error.status === 401 || q.error.status === 400));

  const end = async () => {
    if (!r) return;
    const inviter = r.role === 'inviter';
    if (!window.confirm(inviter ? t('compatInvite.removeConfirm') : t('compatInvite.revokeConfirm'))) return;
    setBusy(true);
    try {
      if (inviter) await api.deleteCompatInvite(r.inviteId);
      else await api.revokeCompatInvite(r.inviteId);
      toast(inviter ? t('compatInvite.removed') : t('compatInvite.revokedDone'));
      await qc.invalidateQueries({ queryKey: COMPAT_INVITES_QUERY_KEY });
      qc.removeQueries({ queryKey: ['compatInvite', 'result', id] });
      navigate('/compatibility', { replace: true });
    } catch (e) {
      toast(friendlyMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-page">
      <PageHeader title={t('compatInvite.resultTitle')} width="wide" />
      <Page width="wide" className="pb-10">
        {q.isLoading && <Spinner />}
        {gone && (
          <Card className="mx-auto mt-4 max-w-xl text-center lg:p-10">
            <ErrorState title={t('compatInvite.gone')} body={t('compatInvite.goneBody')} />
            <Button variant="secondary" onClick={() => navigate('/compatibility', { replace: true })}>
              {t('compatInvite.goCompat')}
            </Button>
          </Card>
        )}
        {!gone && q.isError && <ErrorState title={t('error.server.title')} onRetry={() => q.refetch()} />}
        {r && (
          // PC(lg↑): 본문 8칸(점수·풀이) + 오른쪽 4칸(두 사람·안내·공유 그만두기). 모바일은 위에서 아래로
          <div className="animate-fade lg:grid lg:grid-cols-12 lg:items-start lg:gap-x-6 lg:pt-4">
            <div className="lg:col-span-8">
              <Card className="mt-4 text-center lg:mt-0 lg:grid lg:grid-cols-2 lg:items-center lg:gap-10 lg:p-8">
                <div>
                  <p className="text-sm text-ink-3">
                    {r.a.name} × {r.b.name}
                  </p>
                  <p className="tabular mt-3 font-serif text-6xl font-semibold">{r.result.score}</p>
                  <p className="mt-1 text-sm font-semibold text-gold">{r.gradeLabel}</p>
                  <p className="mt-4 font-serif text-lg leading-snug lg:text-xl">{r.headline}</p>
                  <p className="mt-2 text-xs text-ink-3">{t('compatInvite.scoreNote')}</p>
                </div>
                <div className="lg:border-l lg:border-line lg:pl-10">
                  <p className="mt-6 text-left text-sm text-ink-3 lg:mt-0">{t('compatInvite.categoriesNote')}</p>
                  <ul className="mt-3 space-y-3 text-left lg:mt-4 lg:space-y-4">
                    {(Object.keys(CAT_LABEL) as (keyof typeof CAT_LABEL)[]).map((k) => (
                      <li key={k}>
                        <p className="mb-1 text-sm font-semibold">{CAT_LABEL[k]}</p>
                        <ScoreBar score={r.result.categories[k]} label={CAT_LABEL[k]} />
                      </li>
                    ))}
                  </ul>
                </div>
              </Card>
              <div className="mt-2 lg:mt-0">
                {r.sections.map((s: ReadingSection) => (
                  <ReadingSectionCard key={s.key} section={s} card />
                ))}
              </div>
              <p className="mt-6 text-xs text-ink-3">{t('disclaimer.short')}</p>
            </div>
            <aside className="mt-6 space-y-4 lg:col-span-4 lg:mt-0 lg:space-y-5">
              <section className="rounded-2xl border border-line bg-surface p-5 lg:rounded-3xl lg:p-6">
                <h2 className="text-[17px] font-bold">{t('compatInvite.people')}</h2>
                <p className="mt-2 font-semibold">
                  {r.a.name} × {r.b.name}
                </p>
                <p className="mt-3 text-sm leading-relaxed text-ink-2">{t('compatInvite.privacy')}</p>
                <p className="mt-3 text-sm leading-relaxed text-ink-2">{t('compatInvite.reportNote')}</p>
                <Button block variant="secondary" className="mt-4" loading={busy} onClick={() => void end()}>
                  {r.role === 'inviter' ? t('compatInvite.removeInvite') : t('compatInvite.revoke')}
                </Button>
              </section>
              {r.role === 'invitee' && (
                <section className="rounded-2xl border border-line bg-surface p-5 lg:rounded-3xl lg:p-6">
                  <h2 className="text-[17px] font-bold">{t('compatInvite.mySajuTitle')}</h2>
                  <Button block className="mt-4" onClick={() => navigate('/saju')}>
                    {t('compatInvite.mySajuCta')}
                  </Button>
                  {!member && (
                    <>
                      <p className="mt-4 text-sm leading-relaxed text-ink-2">{t('compatInvite.guestNote')}</p>
                      <Button block variant="secondary" className="mt-3" onClick={() => navigate(`/signup?next=${encodeURIComponent(inviteResultPath(r.inviteId))}`)}>
                        {t('compatInvite.signup')}
                      </Button>
                    </>
                  )}
                </section>
              )}
            </aside>
          </div>
        )}
      </Page>
    </div>
  );
}
