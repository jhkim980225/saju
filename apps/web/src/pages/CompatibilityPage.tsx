import { Share2 } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { COMPAT_LENSES, COMPAT_LENS_LABEL, type CompatLens, type ProductDto, type ReadingSection } from '@saju/shared';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Page } from '@/components/AppShell';
import { HeaderActions } from '@/components/HeaderActions';
import { BottomSheet } from '@/components/BottomSheet';
import { CounselorIntro } from '@/components/Counselor';
import { PaywallSheet } from '@/components/PaywallSheet';
import { ReadingSectionCard } from '@/components/ReadingSection';
import { ShareSheet } from '@/components/ShareSheet';
import { OpenReportCard, ReportCtaCard } from '@/components/OpenReportCard';
import { CompatInviteEntry, CompatInviteList } from '@/components/CompatInvitePanel';
import { toast } from '@/components/Toast';
import { Button, Card, CountUp, EmptyState, ErrorState, PageHeader, ScoreBar, Spinner, cx } from '@/components/ui';
import { qk, useProducts, useProfiles } from '@/hooks/queries';
import { SessionGateError, useSessionGate } from '@/hooks/useSessionGate';
import { usePurchase } from '@/hooks/usePurchase';
import { api, ApiError, friendlyMessage } from '@/lib/api';
import { track } from '@/lib/analytics';
import { t } from '@/lib/copy';
import { compatCardOf } from '@/lib/shareCard';
import { targetFortuneYear, won } from '@/lib/format';
import { useDesktop } from '@/lib/useDesktop';

const CAT_LABEL = { personality: '성격', romance: '끌림·애정', stability: '안정·생활', complement: '상호 보완' } as const;

export function CompatibilityPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const gate = useSessionGate();
  const profiles = useProfiles();
  const list = profiles.data ?? [];
  const a = params.get('a') ?? list.find((p) => p.isPrimary)?.id ?? list[0]?.id;
  const b = params.get('b') ?? undefined;
  const qc = useQueryClient();
  const [picking, setPicking] = useState<'a' | 'b' | null>(null);
  /** 결제 시트에 올릴 상품 — 누른 잠금 카드의 상품을 맨 앞에 둔다(null 이면 닫힘) */
  const [paywall, setPaywallIds] = useState<string[] | null>(null);
  const bundleId = `bundle_newyear_${targetFortuneYear()}`;
  const FULL_IDS = ['report_compat', bundleId];
  const setPaywall = (open: boolean) => setPaywallIds(open ? FULL_IDS : null);
  // 관계 유형 — 주소에 고른 값이 있으면 그것으로, 없으면 서버가 상대 사주의 관계에서 정한다
  const lensParam = COMPAT_LENSES.find((l) => l === params.get('lens'));
  /** 가진 궁합 1회권 수 — 잠금을 눌렀을 때 1회권이 있으면 바로 쓰지 않고 이 수와 함께 먼저 묻는다 */
  const [ticketAsk, setTicketAsk] = useState<number | null>(null);
  const [checking, setChecking] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const purchase = usePurchase();
  const { data: products } = useProducts();
  const compatProduct = products?.find((p) => p.id === 'report_compat');
  const miniProduct = products?.find((p) => p.id === 'report_compat_mini');
  const desktop = useDesktop();

  const result = useQuery({ queryKey: ['compat', a, b, lensParam ?? null], queryFn: () => api.compatibility({ profileIdA: a, profileIdB: b, ...(lensParam ? { lens: lensParam } : {}) }), placeholderData: (prev) => prev, enabled: Boolean(a && b && a !== b) });
  useEffect(() => {
    if (result.data) track('compatibility_viewed', { score: result.data.result.score });
  }, [result.data]);

  const unlock = useMutation({
    mutationFn: () => api.createReport({ type: 'compatibility', profileId: a!, partnerProfileId: b! }),
    onSuccess: () => {
      setTicketAsk(null);
      toast('궁합 1회권을 사용했어요');
      void qc.invalidateQueries({ queryKey: qk.wallet });
      void result.refetch();
    },
    onError: (e) => {
      setTicketAsk(null);
      if (e instanceof ApiError && (e.status === 402 || e.status === 403)) setPaywall(true);
      else toast(friendlyMessage(e, t('error.server.title')));
    },
  });

  /** 잠금 누름 — 1회권이 있으면 어느 조합에 쓸지 확인을 받고, 없으면 결제 시트를 연다 */
  const onUnlock = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const wallet = await qc.fetchQuery({ queryKey: qk.wallet, queryFn: api.wallet, staleTime: 0 });
      const tickets = wallet.entitlements.filter((e) => e.key.startsWith('ticket:compatibility:')).length;
      if (tickets > 0) setTicketAsk(tickets);
      else setPaywall(true);
    } catch {
      setPaywall(true);
    } finally {
      setChecking(false);
    }
  };

  const setPerson = (slot: 'a' | 'b', id: string) => {
    const next = new URLSearchParams(params);
    if (a && !next.get('a')) next.set('a', a);
    next.set(slot, id);
    setParams(next, { replace: true });
    setPicking(null);
  };
  const setLens = (lens: CompatLens) => {
    const next = new URLSearchParams(params);
    if (a && !next.get('a')) next.set('a', a);
    next.set('lens', lens);
    setParams(next, { replace: true });
  };
  const nameOf = (id?: string) => list.find((p) => p.id === id)?.name;
  const r = result.data;
  // 궁합 초대 링크 — 상대의 생년월일을 몰라도 링크로 함께 본다. PC 는 오른쪽 4칸, 모바일은 결과 아래에 한 번만 그린다
  const invitePanel = list.length > 0 && (
    <div className="space-y-4 lg:space-y-5">
      <CompatInviteEntry profileId={a} profileName={nameOf(a)} />
      <CompatInviteList />
    </div>
  );

  const onPurchase = async (product: ProductDto) => {
    await purchase({ product, profileId: a, partnerProfileId: product.requiresPartner ? b : undefined, returnTo: `/compatibility?a=${a}&b=${b}${lensParam ? `&lens=${lensParam}` : ''}`, profileName: nameOf(a) });
  };

  return (
    <div className="min-h-page">
      <PageHeader title={t('compatibility.title')} width="wide" actions={<HeaderActions />} />
      <Page width="wide" className="pb-10">
        {gate.failed && <SessionGateError onRetry={gate.retry} />}
        {profiles.isLoading && <Spinner />}
        {profiles.isFetched && list.length === 0 && (
          <div className="lg:mx-auto lg:mt-6 lg:max-w-[560px] lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-6">
            <EmptyState
              title={t('empty.compatibility.title')}
              body={t('empty.compatibility.body')}
              action={<Button onClick={() => navigate('/profiles/new?save=1&relation=self&next=/compatibility')}>{t('empty.compatibility.cta')}</Button>}
            />
          </div>
        )}
        {/* PC(lg↑): 본문 8칸(점수·풀이) + 오른쪽 4칸(두 사람 고르기·리포트 안내). 모바일은 고르기 → 결과 순서 그대로 */}
        <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-x-6 lg:pt-4">
          <div className="lg:col-span-4 lg:col-start-9 lg:row-start-1 lg:flex lg:flex-col lg:gap-5">
            {list.length > 0 && (
              <div className="lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-6">
                {/* 궁합 상담사 연 */}
                <CounselorIntro counselor="yeon" className="mt-2 lg:mt-0" />
                <h2 className="mt-5 font-serif text-[22px] font-semibold lg:font-sans lg:text-[17px] lg:font-bold">{t('compatibility.pickTitle')}</h2>
                <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                  <button type="button" onClick={() => setPicking('a')} className="h-14 rounded-2xl border border-line-strong bg-surface px-3 font-semibold">
                    {nameOf(a) ?? t('compatibility.pickPerson')}
                  </button>
                  <span className="font-serif text-xl text-ink-3">×</span>
                  <button type="button" onClick={() => setPicking('b')} className={cx('h-14 rounded-2xl border px-3 font-semibold', b ? 'border-line-strong bg-surface' : 'border-dashed border-line-strong text-ink-3')}>
                    {nameOf(b) ?? `+ ${t('compatibility.pickPerson')}`}
                  </button>
                </div>
                {/* 관계 유형 — 같은 두 사람이라도 관계에 따라 '궁합 핵심' 풀이가 달라진다 */}
                {b && (
                  <div className="mt-5">
                    <p id="compat-lens-label" className="text-sm font-semibold text-ink-2">
                      {t('compatibility.lensTitle')}
                    </p>
                    <div role="radiogroup" aria-labelledby="compat-lens-label" className="mt-2 flex flex-wrap gap-2">
                      {COMPAT_LENSES.map((l) => {
                        const on = (lensParam ?? r?.lens) === l;
                        return (
                          <button
                            key={l}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => setLens(l)}
                            className={cx('h-10 rounded-full border px-4 text-sm font-semibold transition active:scale-95', on ? 'border-ink bg-ink text-surface' : 'border-line-strong bg-surface text-ink-2 hover:border-ink')}
                          >
                            {COMPAT_LENS_LABEL[l]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
            {/* PC 전용 리포트 안내 — 잠금 카드와 같은 흐름(1회권 확인 → 결제 시트) */}
            {r && compatProduct && r.locked && <ReportCtaCard product={compatProduct} onClick={() => void onUnlock()} labelId="compat-report-cta" />}
            {desktop && invitePanel}
          </div>

          <div className="lg:col-span-8 lg:col-start-1 lg:row-start-1">
            {list.length > 0 && !b && (
              <div className="mt-10 rounded-2xl border border-dashed border-line-strong p-6 text-center lg:mt-0 lg:rounded-3xl lg:bg-surface lg:p-12">
                <p className="font-serif text-lg lg:text-[22px] lg:font-semibold">두 사람이 얼마나 잘 맞는지 볼까요?</p>
                <p className="mt-2 text-sm text-ink-2 lg:mx-auto lg:mt-3 lg:max-w-md lg:text-[15px] lg:leading-relaxed">상대를 선택하면 두 사람의 사주를 비교해 궁합 점수와 잘 맞는 점을 보여 드려요. 목록에 없는 상대는 고르는 화면에서 새로 추가할 수 있어요.</p>
                <Button className="mt-4 lg:mt-6 lg:h-14 lg:px-10 lg:text-[17px]" onClick={() => setPicking('b')}>
                  {t('compatibility.pickPerson')}
                </Button>
              </div>
            )}
            {result.isLoading && <Spinner />}
            {result.error && <ErrorState title={t('error.server.title')} onRetry={() => result.refetch()} />}
            {r && (
              <div className="animate-fade mt-8 lg:mt-0">
                {/* PC: 왼쪽에 점수·한 줄 평, 오른쪽에 항목별 점수 */}
                <Card className="text-center lg:grid lg:grid-cols-2 lg:items-center lg:gap-10 lg:p-8">
                  <div>
                    <p className="text-sm text-ink-3">
                      {r.a.name} × {r.b.name}
                    </p>
                    <p className="tabular mt-3 font-serif text-6xl font-semibold"><CountUp value={r.result.score} /></p>
                    <p className="mt-1 text-sm font-semibold text-gold">{r.gradeLabel}</p>
                    <p className="mt-4 font-serif text-lg leading-snug lg:text-xl">{r.headline}</p>
                    <p className="mt-2 text-xs text-ink-3">두 사람의 태어난 날 글자(일간·일지)와 띠의 관계, 오행의 보완 정도를 달달사주 기준으로 환산한 점수예요(100점 만점, 서비스 자체 지표).</p>
                  </div>
                  <div className="lg:border-l lg:border-line lg:pl-10">
                    <p className="mt-6 text-left text-sm text-ink-3 lg:mt-0">항목별 점수예요. 막대가 길수록 잘 맞아요.</p>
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
                  {r.sections.map((s: ReadingSection, i: number) => (
                    <ReadingSectionCard
                      key={s.key}
                      section={s}
                      onUnlock={() => (s.unlockProductId === 'report_compat_mini' ? setPaywallIds(['report_compat_mini', ...FULL_IDS]) : void onUnlock())}
                      price={s.unlockProductId === 'report_compat_mini' ? (miniProduct?.purchasable ? won(miniProduct.price) : undefined) : compatProduct?.purchasable ? won(compatProduct.price) : undefined}
                      productName={s.unlockProductId === 'report_compat_mini' ? miniProduct?.name : undefined}
                      // 상품마다 첫 잠금 카드만 크게 그린다(궁합 핵심 한 장, 상세 궁합 한 장)
                      compactLock={r.sections.findIndex((x: ReadingSection) => x.locked && x.unlockProductId === s.unlockProductId) < i}
                      card
                    />
                  ))}
                </div>
                {a && b && !r.sections.some((s: ReadingSection) => s.locked) && (
                  <OpenReportCard
                    dto={{ type: 'compatibility', profileId: a, partnerProfileId: b }}
                    title="궁합 리포트 전체"
                    body="두 사람의 타고난 성향과 오행의 균형, 끌림과 주의할 점, 대화·갈등 방식, 서로를 대하는 방법, 올해·내년의 흐름까지 담은 리포트예요."
                    className="mt-6 lg:mt-5"
                  />
                )}
                <Button variant="secondary" block className="mt-2 lg:mt-5 lg:h-14 lg:w-auto lg:border lg:border-line lg:bg-surface lg:px-10" onClick={() => setShareOpen(true)}>
                  <Share2 className="size-4" aria-hidden />
                  {t('common.share')}
                </Button>
                <ShareSheet
                  open={shareOpen}
                  onClose={() => setShareOpen(false)}
                  payload={{
                    title: t('share.kakaoCompatibility.title'),
                    text: t('share.kakaoCompatibility.description', { nameA: r.a.name, nameB: r.b.name }),
                    url: `${window.location.origin}/compatibility`,
                    buttons: [{ title: t('share.kakaoCompatibility.buttonPrimary'), url: `${window.location.origin}/compatibility` }],
                  }}
                  card={shareOpen ? compatCardOf(r, window.location.origin) : undefined}
                />
                <p className="mt-6 text-xs text-ink-3">{t('disclaimer.short')}</p>
              </div>
            )}
            {!desktop && invitePanel && <div className="mt-8">{invitePanel}</div>}
          </div>
        </div>
      </Page>

      <BottomSheet open={picking !== null} onClose={() => setPicking(null)} title={t('compatibility.pickPerson')}>
        <ul className="divide-y divide-line">
          {list
            .filter((p) => p.id !== (picking === 'a' ? b : a))
            .map((p) => (
              <li key={p.id}>
                <button type="button" className="flex w-full items-center justify-between py-3.5 text-left" onClick={() => setPerson(picking!, p.id)}>
                  {p.name}
                  <span className="text-sm text-ink-3">
                    {p.zodiac}띠 · {p.birth.year}년생
                  </span>
                </button>
              </li>
            ))}
        </ul>
        <Button variant="secondary" block className="mt-3" onClick={() => navigate(`/profiles/new?save=1&relation=lover&next=${encodeURIComponent('/compatibility')}`)}>
          {t('empty.compatibility.cta')}
        </Button>
      </BottomSheet>
      <BottomSheet
        open={ticketAsk !== null}
        onClose={() => setTicketAsk(null)}
        title="궁합 1회권을 쓸까요?"
        footer={
          <div className="space-y-2">
            <Button block size="lg" loading={unlock.isPending} onClick={() => unlock.mutate()}>
              1회권 1장 쓰기
            </Button>
            <Button block variant="secondary" onClick={() => setTicketAsk(null)}>
              {t('common.cancel')}
            </Button>
          </div>
        }
      >
        <p className="text-[15px] leading-relaxed text-ink-2">
          궁합 1회권 {ticketAsk ?? 0}장을 가지고 있어요. {nameOf(a)} × {nameOf(b)} 궁합에 1장을 쓰면 이 두 사람의 상세 풀이와 궁합 리포트가 열려요. 한 번 쓴 1회권은 다른 두 사람에게 옮길 수 없어요.
        </p>
      </BottomSheet>
      {/* 신년 패키지는 대상 연도의 것을 넣는다 — 그해 상품이 없으면 결제 시트가 목록에서 뺀다 */}
      <PaywallSheet open={paywall !== null} onClose={() => setPaywall(false)} productIds={paywall ?? FULL_IDS} subtitle="잘 맞는 점 · 부딪히는 점 · 함께 지내는 법" onPurchase={onPurchase} />
    </div>
  );
}
