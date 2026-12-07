import type { GiftPublicDto, ProfileDto } from '@saju/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Gift } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { Page } from '@/components/AppShell';
import { toast } from '@/components/Toast';
import { Button, Card, ErrorState, PageHeader, Spinner, cx } from '@/components/ui';
import { useConfig, useProfiles } from '@/hooks/queries';
import { ApiError, api, friendlyMessage } from '@/lib/api';
import { t } from '@/lib/copy';
import { currentGiftToken, forgetGiftToken, giftDate, isGiftToken, rememberGiftToken } from '@/lib/gift';
import { BUSINESS } from '@/lib/legal';
import { ensureSession, isMember, useSession } from '@/lib/session';

/**
 * /gift/:token — 받은 링크로 들어온 첫 화면. 토큰을 이 기기 저장소로 옮기고 /gift 로 바꾼다
 * (주소에 토큰이 남지 않게 — 사주 입력·로그인을 다녀와도 이어서 받는다. lib/gift.ts)
 */
export function GiftTokenPage() {
  const { token } = useParams();
  // 잘린 링크면 전에 열어 둔 다른 선물이 보이지 않게 지운다
  if (isGiftToken(token)) rememberGiftToken(token);
  else forgetGiftToken();
  return <Navigate to="/gift" replace />;
}

/** 프로필 목록에서 고를 기본값 — 방금 사주를 입력하고 돌아왔으면(?picked=new) 가장 최근에 만든 사주 */
export function pickDefaultProfile(list: ProfileDto[], pickedNew: boolean): string | null {
  if (list.length === 0) return null;
  if (pickedNew) return [...list].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0]!.id;
  return list.length === 1 ? list[0]!.id : null;
}

/**
 * /gift — 받는 사람 화면(하단 탭 없이 한 가지 일에 집중). 선물 내용 → 받을 사주 고르기(없으면 생년월일 입력) → 선물 받기 → 신년운세.
 * 게스트도 받을 수 있다(세션이 없으면 받을 때 게스트 계정을 만든다). 게스트로 받았으면 가입하면 이어진다고 안내한다
 */
export function GiftPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [search] = useSearchParams();
  const [token] = useState(currentGiftToken);
  const userId = useSession((s) => s.user?.id ?? null);
  const member = useSession((s) => isMember(s.user));
  const config = useConfig();
  const q = useQuery({
    queryKey: ['gift', 'lookup', token, userId],
    queryFn: () => api.giftLookup(token!),
    enabled: Boolean(token),
    staleTime: Infinity,
    retry: false,
  });
  const profiles = useProfiles(Boolean(token));
  const list = useMemo(() => profiles.data ?? [], [profiles.data]);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    if (picked && list.some((p) => p.id === picked)) return;
    setPicked(pickDefaultProfile(list, search.get('picked') === 'new'));
  }, [list, picked, search]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [received, setReceived] = useState<{ profileId: string; year: number | null } | null>(null);

  const gift = q.data;
  const year = gift?.year ?? '';
  const notFound = !token || (q.error instanceof ApiError && (q.error.status === 404 || q.error.status === 400));
  const contactEmail = config.data?.supportEmail || BUSINESS.EMAIL;

  const redeem = async () => {
    if (!token || !picked) return;
    setBusy(true);
    setError(null);
    try {
      await ensureSession();
      const r = await api.giftRedeem({ token, profileId: picked });
      forgetGiftToken();
      await qc.invalidateQueries();
      // 회원은 바로 신년운세로, 게스트는 가입하면 이어진다는 안내를 먼저 보인다
      if (member) {
        toast(t('gift.redeemedTitle'));
        navigate(`/yearly/${r.profileId}${r.year ? `?year=${r.year}` : ''}`, { replace: true });
      } else setReceived({ profileId: r.profileId, year: r.year });
    } catch (e) {
      setError(friendlyMessage(e));
      if (e instanceof ApiError && e.status === 409) void q.refetch();
    } finally {
      setBusy(false);
    }
  };
  const newProfile = () => navigate(`/profiles/new?save=1&relation=self&next=${encodeURIComponent('/gift?picked=new')}`);
  const yearlyPath = (pid: string, y: number | null) => `/yearly/${pid}${y ? `?year=${y}` : ''}`;

  return (
    <div className="min-h-page">
      <PageHeader title={t('gift.pageTitle')} width="wide" />
      <Page width="wide" className="pb-12">
        {token && q.isLoading && <Spinner />}
        {notFound && (
          <Card className="mx-auto mt-4 max-w-xl text-center lg:p-10">
            <ErrorState title={t('gift.notFound')} body={t('gift.notFoundBody')} />
            <Button variant="secondary" onClick={() => navigate('/', { replace: true })}>
              {t('gift.goHome')}
            </Button>
          </Card>
        )}
        {!notFound && q.isError && <ErrorState title={t('error.server.title')} onRetry={() => q.refetch()} />}
        {gift && (
          <div className="space-y-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 lg:space-y-0 lg:pt-2">
            <GiftCard gift={gift} className="lg:col-span-8" />
            <Card as="section" className="lg:col-span-4 lg:p-7">
              {received ? (
                <div className="space-y-4">
                  <h2 className="font-serif text-xl font-semibold">{t('gift.redeemedTitle')}</h2>
                  <Button block size="lg" onClick={() => navigate(yearlyPath(received.profileId, received.year), { replace: true })}>
                    {t('gift.openYearly', { year: received.year ?? year })}
                  </Button>
                  <p className="text-sm leading-relaxed text-ink-2">{t('gift.guestNote')}</p>
                  <Button block variant="secondary" onClick={() => navigate(`/signup?next=${encodeURIComponent(yearlyPath(received.profileId, received.year))}`)}>
                    {t('gift.signup')}
                  </Button>
                </div>
              ) : gift.status === 'pending' ? (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg font-semibold">{t('gift.pickTitle')}</h2>
                    <p className="mt-1 text-sm leading-relaxed text-ink-2">{t('gift.pickBody')}</p>
                  </div>
                  {gift.mine && <p className="rounded-xl bg-subtle p-3 text-sm text-ink-2">{t('gift.mine')}</p>}
                  {list.length > 0 && (
                    <div className="space-y-2" role="radiogroup" aria-label={t('gift.pickTitle')}>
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
                    {t('gift.newProfile')}
                  </Button>
                  {list.length === 0 && <p className="text-xs text-ink-3">{t('gift.newProfileBody')}</p>}
                  {list.length > 0 && (
                    <Button block size="lg" loading={busy} disabled={!picked} onClick={() => void redeem()}>
                      {t('gift.redeem')}
                    </Button>
                  )}
                  {error && (
                    <p role="alert" className="rounded-xl bg-subtle p-3 text-sm text-danger">
                      {error}
                    </p>
                  )}
                  <p className="text-xs text-ink-3">{t('gift.expires', { date: giftDate(gift.expiresAt) })}</p>
                </div>
              ) : gift.status === 'redeemed' && gift.redeemedProfileId ? (
                <div className="space-y-4">
                  <h2 className="font-serif text-xl font-semibold">{t('gift.redeemedTitle')}</h2>
                  <Button block size="lg" onClick={() => navigate(yearlyPath(gift.redeemedProfileId!, gift.year), { replace: true })}>
                    {t('gift.openYearly', { year })}
                  </Button>
                  {!member && <p className="text-sm leading-relaxed text-ink-2">{t('gift.guestNote')}</p>}
                </div>
              ) : (
                <div role="alert" className="space-y-3">
                  <h2 className="text-lg font-semibold">
                    {gift.status === 'redeemed' ? t('gift.alreadyRedeemed') : gift.status === 'refunded' ? t('gift.refunded') : t('gift.expired')}
                  </h2>
                  <p className="text-sm leading-relaxed text-ink-2">
                    {gift.status === 'redeemed'
                      ? t('gift.alreadyRedeemedBody')
                      : gift.status === 'refunded'
                        ? t('gift.refundedBody')
                        : t('gift.expiredBody', { contact: contactEmail ? `이메일(${contactEmail})` : t('gift.contactFallback') })}
                  </p>
                  <Link to="/" className="inline-block text-sm font-semibold text-gold">
                    {t('gift.goHome')}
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

/** 선물 내용 — 받는 분 호칭·보낸 사람·메시지(사용자가 쓴 글은 React 가 글자 그대로 보여 준다)·상품 설명 */
function GiftCard({ gift, className }: { gift: GiftPublicDto; className?: string }) {
  const year = gift.year ?? '';
  return (
    <Card as="article" className={cx('lg:p-10', className)}>
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-subtle text-gold" aria-hidden>
          <Gift className="size-5" />
        </span>
        <p className="text-sm text-ink-3">{gift.senderLabel ? t('gift.from', { name: gift.senderLabel }) : t('gift.fromUnknown')}</p>
      </div>
      <h1 className="mt-4 font-serif text-[26px] font-semibold leading-snug lg:text-[34px] lg:font-bold">
        {gift.recipientLabel && <span className="block text-lg font-medium text-ink-2 lg:text-xl">{t('gift.to', { name: gift.recipientLabel })}</span>}
        {t('gift.arrived', { year })}
      </h1>
      {gift.message && <p className="mt-5 whitespace-pre-line break-words rounded-2xl bg-subtle p-4 text-[17px] leading-relaxed text-ink lg:p-6 lg:text-lg">{gift.message}</p>}
      <p className="mt-5 text-[15px] leading-relaxed text-ink-2 lg:text-[17px]">{t('gift.what', { year })}</p>
      <p className="mt-2 text-sm text-ink-3">{gift.productName}</p>
    </Card>
  );
}
