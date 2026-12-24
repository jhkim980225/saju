import type { ProductDto } from '@saju/shared';
import { ArrowLeft, ChevronRight, Loader2, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { toast } from '@/components/Toast';
import { TermsConsent } from '@/components/TermsConsent';
import { CREDITS_ANCHOR } from '@/components/MyDrawer';
import { Page } from '@/components/AppShell';
import { BottomSheet } from '@/components/BottomSheet';
import { useOpenReport } from '@/components/OpenReportCard';
import { ProductPicker, defaultSelection, isSelectable, useEnsureSelection } from '@/components/ProductPicker';
import { PENDING_ADD_PATH, PendingReportNotice } from '@/components/PendingReportNotice';
import { SampleReportLink } from '@/components/SampleReportLink';
import { TOPIC_REPORTS, TOPIC_REPORTS_ANCHOR, isTopicReportProduct, useOwnedTopicReports } from '@/components/TopicReportCards';
import { Button, IconButton, PageHeader, Spinner, cx } from '@/components/ui';
import { useProducts, useProfiles } from '@/hooks/queries';
import { usePurchase } from '@/hooks/usePurchase';
import { t } from '@/lib/copy';
import { isListed } from '@/lib/products';
import { IS_TOSS, nativePlatform } from '@/lib/platform';
import { isMember, useSession } from '@/lib/session';
import { won } from '@/lib/format';
import { friendlyMessage } from '@/lib/api';
import { useGoBack } from '@/hooks/useGoBack';

/**
 * 상품 목록 — 서버 상품 차례(catalog.ts 의 sortOrder) 그대로 한 줄로 진열한다. 2026-12-15 까지는 '사주 리포트·주제별 리포트·AI 상담 질문권'
 * 묶음마다 제목·목록·결제 버튼을 따로 두었는데, 묶음을 없애고 목록 하나와 결제 버튼 하나로 바꿨다(운영자 결정).
 * 라디오 목록에서 하나를 고르면 아래 결제 버튼에 고른 상품 이름이 들어가고, 바로 아래에 결제 전 약관 동의 문구를 둔다.
 * 모바일은 한 줄에 하나, PC 는 세 칸으로 늘어놓는다(목록은 하나라 키보드 차례는 같다).
 */
function StoreList({ items, busy, onBuy, initial }: { items: ProductDto[]; busy: string | null; onBuy: (p: ProductDto) => void; /** 처음 골라 둘 상품 — 주소의 ?product= 또는 #credits 로 온 질문권 */ initial?: string | null }) {
  const [selected, setSelected] = useState<string | null>(() => (items.some((p) => p.id === initial && isSelectable(p)) ? initial! : defaultSelection(items)));
  useEnsureSelection(items, selected, setSelected);
  const product = items.find((p) => p.id === selected && isSelectable(p));
  // 머리말 질문권 알약·마이페이지 패널의 '질문권 사러 가기'(/store#credits)가 첫 질문권 상품으로 온다
  const firstCredit = items.find((p) => p.type === 'credit_pack')?.id;
  return (
    <section aria-label={t('store.listLabel')}>
      <ProductPicker
        products={items}
        value={selected}
        onChange={setSelected}
        label={t('store.pickLabel')}
        itemId={(p) => (p.id === firstCredit ? CREDITS_ANCHOR : undefined)}
        className="lg:grid lg:grid-cols-3 lg:items-start lg:gap-3 lg:space-y-0"
      />
      {/* 목록이 길어 결제 버튼이 화면 아래로 밀리므로 버튼을 하단 탭 막대(높이 약 84px) 바로 위에 붙여 둔다. 탭 막대 둘레로 목록이 비쳐 보이지 않게 탭 막대 자리에는 바탕만 따로 고정해 깐다(반투명이면 지나가는 상품 그림이 얼룩처럼 비쳐서 불투명 바탕을 쓴다) — 버튼 영역의 아래 여백으로 채우면 목록 끝에서 그 여백이 빈칸으로 남는다 */}
      <div aria-hidden className="fixed inset-x-0 bottom-0 z-10 h-[calc(84px+env(safe-area-inset-bottom))] bg-canvas print:hidden" />
      <div className="sticky bottom-[calc(84px+env(safe-area-inset-bottom))] z-10 -mx-5 mt-4 bg-canvas px-5 pb-2 pt-3">
        <Button block size="lg" disabled={!product || busy !== null} loading={product !== undefined && busy === product.id} onClick={() => product && onBuy(product)}>
          {product ? t('store.payButton', { product: product.name }) : t('store.payNone')}
        </Button>
        <TermsConsent className="mt-2 text-center text-xs leading-relaxed text-ink-3" />
      </div>
      {/* 견본 링크는 결제 버튼 아래에 둔다 — 목록에서 Tab 한 번이면 결제 버튼으로 가는 키보드 순서를 지키려고 */}
      {product?.grants.includes('report:lifetime') && <SampleReportLink className="mt-3 lg:mx-auto lg:max-w-md" />}
    </section>
  );
}

export function StorePage() {
  const navigate = useNavigate();
  const goBack = useGoBack('/today');
  const { data, isLoading } = useProducts();
  const profiles = useProfiles();
  const purchase = usePurchase();
  const member = useSession((s) => isMember(s.user));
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
  const [params] = useSearchParams();
  // 진열하는 상품 — 타로 깊은 풀이처럼 결과 하나를 여는 상품(requiresReading)은 그 결과 화면에서만 판다.
  // 웹에서 결제창이 연결되지 않은 상품(서버의 webCheckout 이 false)은 진열하지 않는다 — 골라도 주문이 만들어지지 않는다
  const items = (data ?? []).filter((p) => !p.requiresReading && isListed(p));
  const toCredits = hash === `#${CREDITS_ANCHOR}`;
  const initial = params.get('product') ?? (toCredits ? (items.find((p) => p.type === 'credit_pack' && isSelectable(p))?.id ?? null) : null);
  useEffect(() => {
    if (!data || !toCredits) return;
    document.getElementById(CREDITS_ANCHOR)?.scrollIntoView?.({ block: 'center' });
  }, [data, toCredits]);
  const owned = useOwnedTopicReports();
  const openReport = useOpenReport();
  /** 프로필을 고르는 중인 상품이 주제별 리포트면 — 이미 산 프로필은 다시 사지 않고 바로 연다 */
  const topic = target ? TOPIC_REPORTS.find((r) => r.productId === target.id) : undefined;
  // PC 에서만 보이는 타로·택일 안내 — 이 상품들은 결과 화면에서 결과 하나를 열 때 판다(여기서는 가격만 안내)
  const reading = (data ?? []).filter((p) => p.requiresReading && isListed(p));
  const readingGroups = [
    { to: '/tarot', label: t('tarot.meta.navLabel'), items: reading.filter((p) => p.grants.some((g) => g.startsWith('tarot:'))) },
    { to: '/taekil', label: t('taekil.meta.menuLabel'), items: reading.filter((p) => p.grants.some((g) => g.startsWith('taekil:'))) },
  ].filter((g) => g.items.length > 0);

  // 저장한 사주가 없는 회원은 사주 없이 먼저 결제한다(웹 결제창만) — 결제한 뒤 사주를 저장하면 그 사주로 리포트가 열린다.
  // 앱 인앱결제·토스는 지금처럼 사주를 먼저 저장한다(스토어 결제는 대상을 정한 뒤 검증한다)
  const payFirst = !IS_TOSS && nativePlatform() === 'web' && profiles.data !== undefined && profiles.data.length === 0;

  const buy = async (p: ProductDto, profileId?: string) => {
    setBusy(p.id);
    setPicked(profileId ?? null);
    setError(null);
    try {
      // 주제별 리포트는 결제 뒤 내 사주 화면의 리포트 카드('보고서 열기')로 바로 내려온다
      const noProfile = p.requiresProfile && !profileId;
      // 궁합 리포트는 사주 없이 사면 궁합 1회권으로 받는다 — 두 사람을 넣는 궁합 화면으로 보낸다
      const afterPayFirst = p.requiresPartner ? '/compatibility' : PENDING_ADD_PATH;
      // 로그인하지 않았으면 로그인한 뒤 이 상품을 고른 상점으로 돌아온다(로그인하면 저장한 사주가 생길 수 있어 그때 다시 판단한다)
      const back = profileId ? `/saju/${profileId}${isTopicReportProduct(p) ? `#${TOPIC_REPORTS_ANCHOR}` : ''}` : !noProfile ? '/my/payments' : member ? afterPayFirst : `/store?product=${p.id}`;
      await purchase({ product: p, profileId, returnTo: back, ...(noProfile ? { allowNoProfile: true } : {}) });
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
    // 관계별 미니 궁합은 두 사람을 정해야 살 수 있다 — 두 사람과 관계를 고르는 궁합 화면으로 보낸다
    if (p.grants.includes('report:compat_mini')) {
      toast(t('store.compatMiniGuide'));
      navigate('/compatibility');
      return;
    }
    if (p.requiresProfile && !payFirst) setTarget(p);
    else void buy(p);
  };

  return (
    <div className="min-h-page">
      <PageHeader
        left={
          <IconButton label={t('common.back')} onClick={goBack}>
            <ArrowLeft className="size-6" />
          </IconButton>
        }
        title={IS_TOSS ? '리포트 구매' : '이용권 · 리포트'}
        width="wide"
      />
      <Page width="wide" className="space-y-6 pb-10 lg:space-y-8 lg:pt-4">
        {isLoading && <Spinner />}
        {error && (
          <p ref={errorRef} role="alert" className="scroll-mt-24 rounded-xl bg-subtle p-3 text-sm text-danger">
            {error}
          </p>
        )}
        <PendingReportNotice />
        {items.length > 0 && <StoreList key={initial ?? 'default'} items={items} busy={busy} onBuy={onClick} initial={initial} />}
        {/* PC 에서만: 타로·택일은 결과 화면에서 판다는 안내와 가격 */}
        {!IS_TOSS && readingGroups.length > 0 && (
          <section className="hidden rounded-3xl border border-line bg-surface p-7 lg:block">
            <h2 className="text-[22px] font-bold">{t('store.readingTitle')}</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-2">{t('store.readingNote')}</p>
            <div className="mt-2 grid grid-cols-2 gap-x-10">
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
            </div>
          </section>
        )}
        <p className="text-xs leading-relaxed text-ink-3">
          {t('store.vatNote')}
        </p>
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
          <Link to="/profiles/new?save=1&next=/store" className="mt-4 flex items-center justify-center gap-1 py-2 text-sm font-semibold text-ink-2 hover:text-gold">
            <Plus className="size-4" aria-hidden />
            다른 사람 사주 추가하기
          </Link>
        )}
      </BottomSheet>
    </div>
  );
}
