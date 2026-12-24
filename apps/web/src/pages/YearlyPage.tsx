import { useQuery } from '@tanstack/react-query';
import type { ProductDto } from '@saju/shared';
import { ArrowLeft, Lock } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import { Page } from '@/components/AppShell';
import { KeyPointsCard } from '@/components/KeyPointsCard';
import { OpenReportCard } from '@/components/OpenReportCard';
import { PaywallSheet } from '@/components/PaywallSheet';
import { ReadingSectionCard } from '@/components/ReadingSection';
import { toast } from '@/components/Toast';
import { Badge, Button, Card, ErrorState, IconButton, PageHeader, Spinner, cx } from '@/components/ui';
import { useProducts, useProfiles } from '@/hooks/queries';
import { usePurchase } from '@/hooks/usePurchase';
import { api } from '@/lib/api';
import { honorOf, t } from '@/lib/copy';
import { targetFortuneYear, won } from '@/lib/format';
import { isBuyable } from '@/lib/products';
import { useSession } from '@/lib/session';
import { STORAGE_KEYS, storage } from '@/lib/storage';
import { useGoBack } from '@/hooks/useGoBack';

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
  const goBack = useGoBack('/today');
  const { profileId } = useParams();
  const [params] = useSearchParams();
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
  const notForSaleText = year === currentYear ? t('yearly.notOnSaleYet', { year }) : t('yearly.notForSale', { year, currentYear });
  const d = q.data;
  // 평생 사주분석서를 가진 프로필이다(서버 판정). 칸이 없는 옛 응답과 false 는 지금까지와 같은 화면이다
  const ownsLifetime = d?.ownsLifetime === true;
  // 결제 시트 후보 — 분석서를 가진 사람에게는 분석서가 든 패키지를 빼고 신년운세만 보여 준다.
  // 시트가 열려 있는 동안 배열이 새로 만들어지지 않게 묶는다(PaywallSheet 가 productIds 로 선택을 맞춘다)
  const sheetIds = useMemo(() => (ownsLifetime ? [productId] : [productId, bundleId]), [ownsLifetime, productId, bundleId]);
  // 후보가 있기는 한데 지금 살 수 있는 것이 하나도 없다(결제창 미연결 등) — 빈 결제 시트를 여는 대신 안내한다. 판정은 결제 시트와 같은 isBuyable 이다
  const noneBuyable = Boolean(products) && !notForSale && !products!.some((p) => sheetIds.includes(p.id) && isBuyable(p));
  const openPaywall = () => (notForSale ? toast(notForSaleText) : noneBuyable ? toast(t('store.payNone')) : setPaywall(true));
  // 버튼에 적는 값은 지금 살 수 있는 신년운세 단품의 서버 가격이다
  const priced = product && isBuyable(product) ? product : undefined;
  const overlapNotice = ownsLifetime ? t('yearly.overlapNotice', { year }) : undefined;
  // '나'·'본인' 같은 이름은 부르지 않는다(서버 displayName 과 같은 기준)
  const callName = profile && !['나', '본인', ''].includes(profile.name.trim()) ? profile.name.trim() : null;
  const firstLocked = d?.months.find((m) => m.locked);
  const onPurchase = async (p: ProductDto) => {
    await purchase({ product: p, profileId, returnTo: `/yearly/${profileId}?year=${year}`, profileName: profile?.name });
  };

  return (
    <div className="min-h-page">
      <PageHeader
        left={
          <IconButton label={t('common.back')} onClick={goBack}>
            <ArrowLeft className="size-6" />
          </IconButton>
        }
        title={t('yearly.title', { year })}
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
                <Badge tone="gold">{t('yearly.totalBadge', { score: d.evaluation.scores.total })}</Badge>
                {d.gradeLabel && <Badge>{d.gradeLabel}</Badge>}
              </div>
              <p className="mt-2 text-xs text-ink-3">{t('yearly.scoreNote')}</p>
            </section>
            <div className="lg:col-span-8">
              {d.keyPoints && <KeyPointsCard title={t('yearly.keyPointsTitle', { year })} items={d.keyPoints} className="lg:mt-6 lg:p-8 lg:[&_dl]:mt-5 lg:[&_dl]:text-[17px] lg:[&>h2]:text-[22px] lg:[&>h2]:font-bold" />}
              {d.sections.map((s, i) => (
                <ReadingSectionCard
                  key={s.key}
                  section={s}
                  onUnlock={openPaywall}
                  price={priced ? won(priced.price) : undefined}
                  compactLock={d.sections.findIndex((x) => x.locked) < i}
                  card
                />
              ))}
            </div>
            <aside className="lg:col-span-4 lg:mt-6" aria-label={t('yearly.asideLabel', { year })}>
              <Card className="mt-2 lg:mt-0 lg:p-6">
                <h2 className="font-semibold lg:text-[17px] lg:font-bold">{t('yearly.monthsTitle')}</h2>
                <p className="mt-1 text-sm text-ink-3">{t('yearly.monthsNote')}</p>
                <ol className="mt-4 space-y-3">
                  {d.months.map((m, i) => (
                    <li key={m.order} className="grid grid-cols-[4.5rem_1fr] items-start gap-3">
                      <div>
                        <p className="text-sm font-semibold">{m.label.split(' ')[0]}</p>
                        {i === d.months.length - 1 && <p className="text-xs text-ink-3">{t('yearly.nextYear')}</p>}
                      </div>
                      {m.locked ? (
                        // 잠긴 달은 자물쇠만 — 같은 안내문을 열 번 늘어놓지 않고 목록 아래 한 줄로
                        <p className="flex items-center gap-2 pt-0.5 text-sm text-ink-3">
                          <Lock className="size-3.5 shrink-0" aria-label={t('a11y.locked')} />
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
                {firstLocked && <p className="mt-4 text-sm text-ink-3">{t('yearly.monthsLockedNote', { month: firstLocked.label.split(' ')[0] ?? '' })}</p>}
              </Card>
              {d.locked && notForSale && (
                <p className="mt-6 rounded-xl bg-subtle p-3 text-sm text-ink-2 lg:mt-5 lg:rounded-2xl lg:border lg:border-line lg:bg-surface lg:p-4">
                  {notForSaleText}{' '}
                  {year !== currentYear && (
                    <Link to={`/yearly/${profileId}`} className="font-semibold underline">
                      {t('yearly.currentYearLink', { year: currentYear })}
                    </Link>
                  )}
                </p>
              )}
              {d.locked && !notForSale && noneBuyable && <p className="mt-6 rounded-xl bg-subtle p-3 text-sm text-ink-2 lg:mt-5 lg:rounded-2xl lg:border lg:border-line lg:bg-surface lg:p-4">{t('store.payNone')}</p>}
              {d.locked && !notForSale && !noneBuyable && (
                <>
                  {/* 분석서를 가진 사람에게 결제 전에 겹치는 범위를 알린다 — 결제 시트에도 같은 안내가 나온다 */}
                  {overlapNotice && (
                    <p role="note" className="mt-6 text-xs leading-relaxed text-ink-3 lg:mt-5">
                      {overlapNotice}
                    </p>
                  )}
                  <Button block size="lg" className={cx(overlapNotice ? 'mt-3' : 'mt-6 lg:mt-5', 'lg:h-15')} onClick={() => setPaywall(true)}>
                    {priced ? t('yearly.cta', { year, price: won(priced.price) }) : t('yearly.ctaNoPrice')}
                  </Button>
                </>
              )}
              {!d.locked && profileId && (
                <OpenReportCard
                  dto={{ type: 'yearly', profileId, year }}
                  title={t('yearly.reportTitle', { year })}
                  body={t('yearly.openReportBody')}
                  className="mt-6 lg:mt-5"
                />
              )}
              <p className="mt-6 text-xs text-ink-3">{t('disclaimer.standard')}</p>
            </aside>
          </div>
        )}
      </Page>
      <PaywallSheet open={paywall} onClose={() => setPaywall(false)} productIds={sheetIds} name={profile?.name} subtitle={t('yearly.paywallSubtitle')} notice={overlapNotice} onPurchase={onPurchase} />
    </div>
  );
}
