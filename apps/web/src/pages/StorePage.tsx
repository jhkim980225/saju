import type { ProductDto } from '@saju/shared';
import { ArrowLeft, ChevronRight, Gift } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { GiftSheet } from '@/components/GiftSheet';
import { TermsConsent } from '@/components/TermsConsent';
import { Page } from '@/components/AppShell';
import { BottomSheet } from '@/components/BottomSheet';
import { useOpenReport } from '@/components/OpenReportCard';
import { TOPIC_REPORTS, TOPIC_REPORTS_ANCHOR, isTopicReportProduct, useOwnedTopicReports } from '@/components/TopicReportCards';
import { Badge, Button, Card, IconButton, PageHeader, Spinner, cx } from '@/components/ui';
import { useConfig, useProducts, useProfiles } from '@/hooks/queries';
import { usePurchase } from '@/hooks/usePurchase';
import { t } from '@/lib/copy';
import { IS_TOSS } from '@/lib/platform';
import { targetFortuneYear, won } from '@/lib/format';
import { giftEntryAvailable } from '@/lib/gift';
import { friendlyMessage } from '@/lib/api';

const GROUPS: { title: string; match: (p: ProductDto) => boolean }[] = [
  { title: '사주 리포트', match: (p) => p.type === 'one_time' && !isTopicReportProduct(p) },
  // 연애·결혼운 · 재물·직업운 — 프로필 하나에 대한 주제별 리포트
  { title: '주제별 리포트', match: isTopicReportProduct },
  { title: 'AI 상담 질문권', match: (p) => p.type === 'credit_pack' },
];

const isYearly = (p: ProductDto) => p.grants.some((g) => g.startsWith('report:yearly'));
const isCompat = (p: ProductDto) => p.grants.includes('report:compatibility');
/** PC 묶음 — 모바일 묶음(GROUPS)을 더 잘게 나눈 것. 사주 리포트·주제별·신년·궁합·AI 상담 차례 */
const PC_GROUPS: { title: string; match: (p: ProductDto) => boolean }[] = [
  { title: '사주 리포트', match: (p) => p.type === 'one_time' && !isTopicReportProduct(p) && !isYearly(p) && !isCompat(p) },
  { title: '주제별 리포트', match: isTopicReportProduct },
  { title: t('store.yearly'), match: (p) => p.type === 'one_time' && isYearly(p) },
  { title: t('store.compatibility'), match: (p) => p.type === 'one_time' && isCompat(p) && !isYearly(p) },
  { title: 'AI 상담 질문권', match: (p) => p.type === 'credit_pack' },
];

/** 상품 이름·배지·설명 */
function ProductInfo({ p }: { p: ProductDto }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="flex flex-wrap items-center gap-2 font-semibold lg:text-[17px]">
          {p.name}
          {p.badge && <Badge tone="gold">{p.badge}</Badge>}
          {p.comingSoon && <Badge>출시 예정</Badge>}
        </p>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">{p.description}</p>
      </div>
    </div>
  );
}

/** 가격과 구매 버튼 — 가격은 고정이라 정가 취소선·할인 마감 표시가 없다. onGift 가 있으면 같은 가격으로 선물하기 버튼을 함께 둔다(웹만) */
function ProductBuy({ p, busy, onBuy, onGift }: { p: ProductDto; busy: boolean; onBuy: (p: ProductDto) => void; onGift?: (p: ProductDto) => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <p className="flex items-baseline gap-2">
        <span className="tabular text-lg font-bold lg:text-xl">{won(p.price)}</span>
        {p.periodDays && <span className="text-sm text-ink-3">/ {p.periodDays === 30 ? '월' : '년'}</span>}
      </p>
      <div className="flex items-center gap-2">
        {onGift && (
          <Button size="sm" variant="gold" className="lg:h-11 lg:px-5 lg:text-[15px]" onClick={() => onGift(p)}>
            <Gift className="size-4" aria-hidden />
            {t('gift.entry')}
          </Button>
        )}
        <Button size="sm" className="lg:h-11 lg:px-6 lg:text-[15px]" disabled={!p.purchasable} loading={busy} onClick={() => onBuy(p)}>
          {p.comingSoon ? '준비 중' : !p.purchasable ? '구매 완료' : '구매하기'}
        </Button>
      </div>
    </div>
  );
}

export function StorePage() {
  const navigate = useNavigate();
  const { data, isLoading } = useProducts();
  const profiles = useProfiles();
  const purchase = usePurchase();
  const [target, setTarget] = useState<ProductDto | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const owned = useOwnedTopicReports();
  const openReport = useOpenReport();
  // 선물하기(신년운세) — 웹 결제만. 앱·토스 빌드는 버튼을 숨긴다. 로그인하고 돌아오면(?gift=<상품>) 시트를 다시 연다
  const config = useConfig();
  const canGift = giftEntryAvailable(config.data);
  const [gift, setGift] = useState<ProductDto | null>(null);
  const [params, setParams] = useSearchParams();
  const giftable = (p: ProductDto) => canGift && Boolean(p.giftable) && p.purchasable && !p.comingSoon;
  const onGift = (p: ProductDto) => setGift(p);
  useEffect(() => {
    const want = params.get('gift');
    const p = want ? data?.find((x) => x.id === want) : undefined;
    if (!want || !data) return;
    if (p && giftable(p)) setGift(p);
    const next = new URLSearchParams(params);
    next.delete('gift');
    setParams(next, { replace: true });
  }, [data, params, canGift]);
  /** 프로필을 고르는 중인 상품이 주제별 리포트면 — 이미 산 프로필은 다시 사지 않고 바로 연다 */
  const topic = target ? TOPIC_REPORTS.find((r) => r.productId === target.id) : undefined;
  // PC 에서만 보이는 타로·택일 안내 — 이 상품들은 결과 화면에서 결과 하나를 열 때 판다(여기서는 가격만 안내)
  const reading = (data ?? []).filter((p) => p.requiresReading);
  const readingGroups = [
    { to: '/tarot', label: t('tarot.meta.navLabel'), items: reading.filter((p) => p.grants.some((g) => g.startsWith('tarot:'))) },
    { to: '/taekil', label: t('taekil.meta.menuLabel'), items: reading.filter((p) => p.grants.some((g) => g.startsWith('taekil:'))) },
  ].filter((g) => g.items.length > 0);

  const buy = async (p: ProductDto, profileId?: string) => {
    setBusy(p.id);
    setError(null);
    try {
      // 주제별 리포트는 결제 뒤 내 사주 화면의 리포트 카드('보고서 열기')로 바로 내려온다
      const back = profileId ? `/saju/${profileId}${isTopicReportProduct(p) ? `#${TOPIC_REPORTS_ANCHOR}` : ''}` : '/my/payments';
      await purchase({ product: p, profileId, returnTo: back });
    } catch (e) {
      setError(friendlyMessage(e, t('payment.failBody')));
    } finally {
      setBusy(null);
      setTarget(null);
    }
  };
  // 타로·택일처럼 결과 하나를 여는 상품(requiresReading)은 아래 목록에서 빼므로 여기에 오지 않는다
  const onClick = (p: ProductDto) => {
    if (p.requiresProfile) setTarget(p);
    else void buy(p);
  };

  return (
    <div className="min-h-page">
      <PageHeader
        left={
          <IconButton label={t('common.back')} onClick={() => navigate(-1)}>
            <ArrowLeft className="size-6" />
          </IconButton>
        }
        title={IS_TOSS ? '리포트 구매' : '이용권 · 리포트'}
        width="wide"
      />
      <Page width="wide" className="space-y-8 pb-10 lg:space-y-12 lg:pt-4">
        {isLoading && <Spinner />}
        {error && (
          <p role="alert" className="rounded-xl bg-subtle p-3 text-sm text-danger">
            {error}
          </p>
        )}
        {/* 모바일: 묶음마다 상품 카드를 한 줄씩 */}
        <div className="space-y-8 lg:hidden">
          {GROUPS.map((g) => {
            // 타로 깊은 풀이처럼 리딩 하나를 여는 상품은 그 결과 화면에서만 판다
            const items = (data ?? []).filter((p) => g.match(p) && !p.requiresReading);
            if (items.length === 0) return null;
            return (
              <section key={g.title}>
                <h2 className="text-lg font-semibold">{g.title}</h2>
                <ul className="mt-3 space-y-3">
                  {items.map((p) => (
                    <li key={p.id}>
                      <Card className={cx('flex h-full flex-col', p.comingSoon && 'opacity-60')}>
                        <ProductInfo p={p} />
                        <div className="mt-auto flex flex-col pt-4">
                          <ProductBuy p={p} busy={busy === p.id} onBuy={onClick} onGift={giftable(p) ? onGift : undefined} />
                        </div>
                      </Card>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        {/* PC: 묶음별 카드 3열 — 묶음 카드 안에 상품을 차례로 놓는다 */}
        <div className="hidden lg:grid lg:grid-cols-3 lg:gap-6">
          {PC_GROUPS.map((g) => {
            const items = (data ?? []).filter((p) => g.match(p) && !p.requiresReading);
            if (items.length === 0) return null;
            return (
              <section key={g.title} className="flex flex-col rounded-3xl border border-line bg-surface p-7">
                <h2 className="text-[22px] font-bold">{g.title}</h2>
                <ul className="mt-1 flex flex-1 flex-col divide-y divide-line">
                  {items.map((p) => (
                    <li key={p.id} className={cx('flex flex-1 flex-col py-5 last:pb-0', p.comingSoon && 'opacity-60')}>
                      <ProductInfo p={p} />
                      <div className="mt-auto pt-4">
                        <ProductBuy p={p} busy={busy === p.id} onBuy={onClick} onGift={giftable(p) ? onGift : undefined} />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {!IS_TOSS && readingGroups.length > 0 && (
            <section className="flex flex-col rounded-3xl border border-line bg-surface p-7">
              <h2 className="text-[22px] font-bold">{t('store.readingTitle')}</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-2">{t('store.readingNote')}</p>
              {readingGroups.map((g) => (
                <div key={g.to} className="mt-5">
                  <Link to={g.to} className="flex items-center justify-between font-semibold hover:text-gold">
                    {g.label}
                    <ChevronRight className="size-5 text-ink-3" aria-hidden />
                  </Link>
                  <ul className="mt-1 divide-y divide-line text-[15px]">
                    {g.items.map((p) => (
                      <li key={p.id} className="flex items-baseline justify-between gap-3 py-2.5">
                        <span className="text-ink-2">{p.name}</span>
                        <span className="tabular shrink-0 font-semibold">{won(p.price)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          )}
        </div>
        <TermsConsent className="text-xs leading-relaxed text-ink-3"> 결제 금액은 부가세 포함이에요.</TermsConsent>
      </Page>

      {gift && <GiftSheet open onClose={() => setGift(null)} product={gift} year={Number(gift.grants.find((g) => g.startsWith('report:yearly:'))?.split(':')[2]) || targetFortuneYear()} returnTo={`/store?gift=${gift.id}`} />}
      <BottomSheet open={target !== null} onClose={() => setTarget(null)} title="누구의 리포트를 볼까요?">
        {profiles.data && profiles.data.length === 0 && (
          <Button block onClick={() => navigate('/profiles/new?save=1&relation=self&next=/store')}>
            {t('my.addProfile')}
          </Button>
        )}
        <ul className="divide-y divide-line">
          {profiles.data?.map((p) => {
            const has = topic !== undefined && owned.owns(topic.type, p.id);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 py-3.5 text-left disabled:opacity-40"
                  disabled={openReport.isPending}
                  onClick={() => (has && topic ? openReport.mutate({ type: topic.type, profileId: p.id }) : target && buy(target, p.id))}
                >
                  <span>
                    {p.name}
                    {has && <span className="ml-2 text-sm text-ink-3">구매함</span>}
                  </span>
                  {has ? <span className="text-sm font-semibold text-gold">리포트 열기</span> : <span className="text-sm text-ink-3">{p.birth.year}.{p.birth.month}.{p.birth.day}생 · {p.zodiac}띠</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </BottomSheet>
    </div>
  );
}
