import type { ProductDto } from '@saju/shared';
import { ArrowLeft, ChevronRight, Loader2, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { TermsConsent } from '@/components/TermsConsent';
import { CREDITS_ANCHOR } from '@/components/MyDrawer';
import { Page } from '@/components/AppShell';
import { BottomSheet } from '@/components/BottomSheet';
import { useOpenReport } from '@/components/OpenReportCard';
import { TOPIC_REPORTS, TOPIC_REPORTS_ANCHOR, isTopicReportProduct, useOwnedTopicReports } from '@/components/TopicReportCards';
import { Badge, Button, Card, IconButton, PageHeader, Spinner, cx } from '@/components/ui';
import { useProducts, useProfiles } from '@/hooks/queries';
import { usePurchase } from '@/hooks/usePurchase';
import { t } from '@/lib/copy';
import { IS_TOSS } from '@/lib/platform';
import { won } from '@/lib/format';
import { friendlyMessage } from '@/lib/api';

const GROUPS: { title: string; match: (p: ProductDto) => boolean; anchor?: string }[] = [
  { title: '사주 리포트', match: (p) => p.type === 'one_time' && !isTopicReportProduct(p) },
  // 연애·결혼운 · 재물·직업운 — 프로필 하나에 대한 주제별 리포트
  { title: '주제별 리포트', match: isTopicReportProduct },
  // 머리말 질문권 알약·마이페이지 패널의 '질문권 사러 가기'가 /store#credits 로 이 묶음에 바로 온다
  { title: 'AI 상담 질문권', match: (p) => p.type === 'credit_pack', anchor: CREDITS_ANCHOR },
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

/** 가격과 구매 버튼 — 가격은 고정이라 정가 취소선·할인 마감 표시가 없다 */
function ProductBuy({ p, busy, onBuy }: { p: ProductDto; busy: boolean; onBuy: (p: ProductDto) => void }) {
  return (
    <div className="flex items-center justify-between">
      <p className="flex items-baseline gap-2">
        <span className="tabular text-lg font-bold lg:text-xl">{won(p.price)}</span>
        {p.periodDays && <span className="text-sm text-ink-3">/ {p.periodDays === 30 ? '월' : '년'}</span>}
      </p>
      <Button size="sm" className="lg:h-11 lg:px-6 lg:text-[15px]" disabled={!p.purchasable} loading={busy} onClick={() => onBuy(p)}>
        {p.comingSoon ? '준비 중' : !p.purchasable ? '구매 완료' : '구매하기'}
      </Button>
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
  /** 사람 고르기 창에서 누른 프로필 — 로딩 표시는 이 카드에만 보인다 */
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 아래쪽 상품을 사다 실패해도 오류 안내가 보이도록 안내 위치로 화면을 옮긴다
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [error]);
  // /store#credits — 상품 목록을 받은 뒤 질문권 묶음으로 옮긴다
  const { hash } = useLocation();
  useEffect(() => {
    if (!data || hash !== `#${CREDITS_ANCHOR}`) return;
    document.getElementById(CREDITS_ANCHOR)?.scrollIntoView?.({ block: 'start' });
  }, [data, hash]);
  const owned = useOwnedTopicReports();
  const openReport = useOpenReport();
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
    setPicked(profileId ?? null);
    setError(null);
    try {
      // 주제별 리포트는 결제 뒤 내 사주 화면의 리포트 카드('보고서 열기')로 바로 내려온다
      const back = profileId ? `/saju/${profileId}${isTopicReportProduct(p) ? `#${TOPIC_REPORTS_ANCHOR}` : ''}` : '/my/payments';
      await purchase({ product: p, profileId, returnTo: back });
    } catch (e) {
      setError(friendlyMessage(e, t('payment.failBody')));
    } finally {
      setBusy(null);
      setPicked(null);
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
          <p ref={errorRef} role="alert" className="scroll-mt-24 rounded-xl bg-subtle p-3 text-sm text-danger">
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
              <section key={g.title} id={g.anchor} className="scroll-mt-20">
                <h2 className="text-lg font-semibold">{g.title}</h2>
                <ul className="mt-3 space-y-3">
                  {items.map((p) => (
                    <li key={p.id}>
                      <Card className={cx('flex h-full flex-col', p.comingSoon && 'opacity-60')}>
                        <ProductInfo p={p} />
                        <div className="mt-auto flex flex-col pt-4">
                          <ProductBuy p={p} busy={busy === p.id} onBuy={onClick} />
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
                        <ProductBuy p={p} busy={busy === p.id} onBuy={onClick} />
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

      <BottomSheet open={target !== null} onClose={() => setTarget(null)} title="누구의 사주로 볼까요?">
        {target && (
          <div className="rounded-xl bg-subtle px-4 py-3">
            <p className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">{target.name}</span>
              <span className="tabular shrink-0 font-semibold">{won(target.price)}</span>
            </p>
            <p className="mt-1 text-sm text-ink-2">고른 사람의 사주로 리포트를 만들어요. 결제한 뒤에는 사람을 바꿀 수 없어요.</p>
          </div>
        )}
        {profiles.data && profiles.data.length === 0 && (
          <Button block className="mt-4" onClick={() => navigate('/profiles/new?save=1&relation=self&next=/store')}>
            {t('my.addProfile')}
          </Button>
        )}
        <ul className="mt-4 space-y-2">
          {profiles.data?.map((p) => {
            const has = topic !== undefined && owned.owns(topic.type, p.id);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  className={cx(
                    'flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors hover:border-gold hover:bg-subtle',
                    // 누른 카드는 강조해 로딩 표시가 잘 보이게 하고, 나머지 카드만 흐리게 한다
                    picked === p.id ? 'border-gold bg-subtle' : 'border-line disabled:opacity-40',
                  )}
                  disabled={openReport.isPending || busy !== null}
                  onClick={() => (has && topic ? openReport.mutate({ type: topic.type, profileId: p.id }) : target && buy(target, p.id))}
                >
                  <span className="min-w-0">
                    <span className="block font-semibold">
                      {p.name}
                      {p.relation === 'self' && p.name !== t('common.me') && <span className="ml-1.5 text-sm font-normal text-ink-3">(나)</span>}
                    </span>
                    <span className="mt-0.5 block text-sm text-ink-3">
                      {p.birth.year}.{p.birth.month}.{p.birth.day}생 · {p.zodiac}띠
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-gold">
                    {has ? '구매함 · 리포트 열기' : picked === p.id ? <Loader2 className="size-4 animate-spin" aria-label="결제 창을 여는 중이에요" /> : '이 사람으로 결제'}
                    <ChevronRight className="size-4" aria-hidden />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {profiles.data && profiles.data.length > 0 && (
          <Link to="/profiles/new?save=1&relation=family&next=/store" className="mt-4 flex items-center justify-center gap-1 py-2 text-sm font-semibold text-ink-2 hover:text-gold">
            <Plus className="size-4" aria-hidden />
            다른 사람 사주 추가하기
          </Link>
        )}
      </BottomSheet>
    </div>
  );
}
