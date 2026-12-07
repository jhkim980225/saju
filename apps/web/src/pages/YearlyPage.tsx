import { useQuery } from '@tanstack/react-query';
import type { ProductDto } from '@saju/shared';
import { ArrowLeft, Gift, Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { Page } from '@/components/AppShell';
import { KeyPointsCard } from '@/components/KeyPointsCard';
import { OpenReportCard } from '@/components/OpenReportCard';
import { GiftSheet } from '@/components/GiftSheet';
import { PaywallSheet } from '@/components/PaywallSheet';
import { ReadingSectionCard } from '@/components/ReadingSection';
import { toast } from '@/components/Toast';
import { Badge, Button, Card, ErrorState, IconButton, PageHeader, Spinner, cx } from '@/components/ui';
import { useConfig, useProducts, useProfiles } from '@/hooks/queries';
import { usePurchase } from '@/hooks/usePurchase';
import { api } from '@/lib/api';
import { honorOf, t } from '@/lib/copy';
import { targetFortuneYear, won } from '@/lib/format';
import { giftEntryAvailable } from '@/lib/gift';
import { useSession } from '@/lib/session';
import { STORAGE_KEYS, storage } from '@/lib/storage';

/** /yearly — 메뉴의 신년운세 버튼. 저장한 사주가 있으면 그 사주로, 없으면 사주부터 저장하고 돌아온다 */
export function YearlyEntryPage() {
  const token = useSession((s) => s.accessToken);
  const profiles = useProfiles();
  if (token && (profiles.isLoading || profiles.isFetching)) return <Spinner />;
  const list = profiles.data ?? [];
  const activeId = storage.get(STORAGE_KEYS.activeProfile);
  const profile = list.find((p) => p.id === activeId) ?? list.find((p) => p.isPrimary) ?? list[0];
  if (profile) return <Navigate to={`/yearly/${profile.id}`} replace />;
  return <Navigate to="/profiles/new?save=1&relation=self&next=/yearly" replace />;
}

/** 신년운세 — 미구매 시 총운·첫 두 달 공개 */
export function YearlyPage() {
  const navigate = useNavigate();
  const { profileId } = useParams();
  const [params, setParams] = useSearchParams();
  const year = Number(params.get('year')) || targetFortuneYear();
  const profiles = useProfiles();
  const profile = profiles.data?.find((p) => p.id === profileId);
  const q = useQuery({ queryKey: ['yearly', profileId, year], queryFn: () => api.yearly(profileId!, year), enabled: Boolean(profileId) });
  const [paywall, setPaywall] = useState(false);
  const purchase = usePurchase();
  const { data: products } = useProducts();
  const productId = `report_newyear_${year}`;
  const bundleId = `bundle_newyear_${year}`;
  const product = products?.find((p) => p.id === productId);
  // ?year= 로 상품이 없는 해(지난해·먼 미래)를 열었다 — 무료 미리보기만 보여 주고 결제 시트 대신 판매 중인 해로 안내한다
  const currentYear = targetFortuneYear();
  const notForSale = Boolean(products) && !product && !products!.some((p) => p.id === bundleId);
  const notForSaleText = year === currentYear ? `${year}년 신년운세는 아직 판매를 시작하지 않았어요.` : `${year}년 신년운세는 판매하지 않아요. 지금은 ${currentYear}년 신년운세를 볼 수 있어요.`;
  const openPaywall = () => (notForSale ? toast(notForSaleText) : setPaywall(true));
  const d = q.data;
  // '나'·'본인' 같은 이름은 부르지 않는다(서버 displayName 과 같은 기준)
  const callName = profile && !['나', '본인', ''].includes(profile.name.trim()) ? profile.name.trim() : null;
  const firstLocked = d?.months.find((m) => m.locked);
  const onPurchase = async (p: ProductDto) => {
    await purchase({ product: p, profileId, returnTo: `/yearly/${profileId}?year=${year}`, profileName: profile?.name });
  };
  // 선물하기 — 웹 결제만(앱·토스 빌드는 숨김). 로그인하고 돌아오면(?gift=1) 시트를 다시 연다
  const config = useConfig();
  const canGift = giftEntryAvailable(config.data) && Boolean(product?.giftable && product.purchasable);
  const [giftOpen, setGiftOpen] = useState(false);
  useEffect(() => {
    if (canGift && params.get('gift') === '1') {
      setGiftOpen(true);
      const next = new URLSearchParams(params);
      next.delete('gift');
      setParams(next, { replace: true });
    }
  }, [canGift, params, setParams]);

  return (
    <div className="min-h-page">
      <PageHeader
        left={
          <IconButton label={t('common.back')} onClick={() => navigate(-1)}>
            <ArrowLeft className="size-6" />
          </IconButton>
        }
        title={`${year} 신년운세`}
        width="wide"
      />
      <Page width="wide" className="pb-12">
        {q.isLoading && <Spinner />}
        {q.error && <ErrorState title={t('error.server.title')} onRetry={() => q.refetch()} />}
        {d && (
          // PC(lg↑): 머리글은 12칸 전체, 아래는 본문 8칸(요약·섹션 카드) + 오른쪽 4칸(열두 달 흐름·구매·리포트). 모바일은 위에서 아래로 같은 순서
          <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-x-6 lg:pt-2">
            <section className="pt-4 lg:col-span-12 lg:pt-0">
              <p className="text-sm text-ink-3 lg:text-[15px]">
                {callName ? `${honorOf(callName)} ` : ''}
                {year}년 · {d.yearName ? `${d.yearName}(${d.yearPillar.hangul}년)` : `${d.yearPillar.hangul}년`}
              </p>
              <h1 className="mt-2 font-serif text-[26px] font-semibold leading-snug lg:text-[36px] lg:font-bold lg:tracking-tight">{d.headline}</h1>
              <div className="mt-3 flex gap-2">
                <Badge tone="gold">총운 {d.evaluation.scores.total}점</Badge>
                {d.gradeLabel && <Badge>{d.gradeLabel}</Badge>}
              </div>
              <p className="mt-2 text-xs text-ink-3">점수와 등급은 그해의 세운(그해의 간지)과 내 사주의 관계를 달달사주 기준으로 환산한 서비스 자체 지표예요.</p>
            </section>
            <div className="lg:col-span-8">
              {d.keyPoints && <KeyPointsCard title={`한눈에 보는 ${year}년`} items={d.keyPoints} className="lg:mt-6 lg:p-8 lg:[&_dl]:mt-5 lg:[&_dl]:text-[17px] lg:[&>h2]:text-[22px] lg:[&>h2]:font-bold" />}
              {d.sections.map((s, i) => (
                <ReadingSectionCard
                  key={s.key}
                  section={s}
                  onUnlock={openPaywall}
                  price={product?.purchasable ? won(product.price) : undefined}
                  compactLock={d.sections.findIndex((x) => x.locked) < i}
                  card
                />
              ))}
            </div>
            <aside className="lg:col-span-4 lg:mt-6" aria-label={`${year}년 흐름 요약`}>
              <Card className="mt-2 lg:mt-0 lg:p-6">
                <h2 className="font-semibold lg:text-[17px] lg:font-bold">열두 달의 흐름</h2>
                <p className="mt-1 text-sm text-ink-3">막대가 길수록 점수가 높은 달이에요. 사주에서 한 달은 입춘·경칩 같은 절기를 기준으로 나누므로 매달 4~8일 무렵에 시작해요.</p>
                <ol className="mt-4 space-y-3">
                  {d.months.map((m, i) => (
                    <li key={m.order} className="grid grid-cols-[4.5rem_1fr] items-start gap-3">
                      <div>
                        <p className="text-sm font-semibold">{m.label.split(' ')[0]}</p>
                        {i === d.months.length - 1 && <p className="text-xs text-ink-3">다음 해</p>}
                      </div>
                      {m.locked ? (
                        // 잠긴 달은 자물쇠만 — 같은 안내문을 열 번 늘어놓지 않고 목록 아래 한 줄로
                        <p className="flex items-center gap-2 pt-0.5 text-sm text-ink-3">
                          <Lock className="size-3.5 shrink-0" aria-label="잠김" />
                          <span className="h-1.5 flex-1 rounded-full bg-subtle" aria-hidden />
                          {m.summary && <span>{m.summary}</span>}
                        </p>
                      ) : (
                        <div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-subtle">
                            <div className={cx('h-full rounded-full bg-action')} style={{ width: `${m.score}%` }} />
                          </div>
                          <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{m.summary}</p>
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
                {firstLocked && <p className="mt-4 text-sm text-ink-3">{firstLocked.label.split(' ')[0]}부터는 전체 보기에서 볼 수 있어요.</p>}
              </Card>
              {d.locked && notForSale && (
                <p className="mt-6 rounded-xl bg-subtle p-3 text-sm text-ink-2 lg:mt-5 lg:rounded-2xl lg:border lg:border-line lg:bg-surface lg:p-4">
                  {notForSaleText}{' '}
                  {year !== currentYear && (
                    <Link to={`/yearly/${profileId}`} className="font-semibold underline">
                      {currentYear} 신년운세 보기
                    </Link>
                  )}
                </p>
              )}
              {d.locked && !notForSale && (
                <Button block size="lg" className="mt-6 lg:mt-5 lg:h-15" onClick={() => setPaywall(true)}>
                  {product ? `${year} 신년운세 전체 보기 · ${won(product.price)}` : '전체 보기'}
                </Button>
              )}
              {!d.locked && profileId && (
                <OpenReportCard
                  dto={{ type: 'yearly', profileId, year }}
                  title={`${year} 신년운세 리포트`}
                  body="총운과 재물·애정·직장·건강, 열두 달의 영역별 흐름과 달마다 실천할 한 가지를 담은 A4 10쪽 분량의 리포트예요."
                  className="mt-6 lg:mt-5"
                />
              )}
              {canGift && (
                <Card className="mt-6 lg:mt-5 lg:p-6">
                  <h2 className="flex items-center gap-2 font-semibold lg:text-[17px] lg:font-bold">
                    <Gift className="size-5 text-gold" aria-hidden />
                    {t('gift.entryTitle')}
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-ink-2">{t('gift.entryBody', { year })}</p>
                  <Button block variant="gold" className="mt-4" onClick={() => setGiftOpen(true)}>
                    {t('gift.entry')} · {won(product!.price)}
                  </Button>
                </Card>
              )}
              <p className="mt-6 text-xs text-ink-3">{t('disclaimer.standard')}</p>
            </aside>
          </div>
        )}
      </Page>
      {canGift && <GiftSheet open={giftOpen} onClose={() => setGiftOpen(false)} product={product} year={year} returnTo={`/yearly/${profileId}?year=${year}&gift=1`} />}
      <PaywallSheet open={paywall} onClose={() => setPaywall(false)} productIds={[productId, bundleId]} name={profile?.name} subtitle="총운 · 재물 · 애정 · 직장 · 건강 · 열두 달 흐름" onPurchase={onPurchase} />
    </div>
  );
}
