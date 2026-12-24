import { Share2 } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { COMPAT_LENSES, COMPAT_LENS_LABEL, type CompatLens, type ProductDto, type ReadingSection } from '@saju/shared';
import { useEffect, useMemo, useState } from 'react';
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
import { Button, Card, CountUp, EmptyState, ErrorState, PageHeader, Spinner, cx } from '@/components/ui';
import { qk, useProducts, useProfiles } from '@/hooks/queries';
import { SessionGateError, useSessionGate } from '@/hooks/useSessionGate';
import { usePurchase } from '@/hooks/usePurchase';
import { api, ApiError, friendlyMessage } from '@/lib/api';
import { track } from '@/lib/analytics';
import { t } from '@/lib/copy';
import { isBuyable } from '@/lib/products';
import { compatCardOf } from '@/lib/shareCard';
import { targetFortuneYear, won } from '@/lib/format';
import { useDesktop } from '@/lib/useDesktop';
import { CategoryScores } from './compat/CategoryScores';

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
  const FULL_IDS = useMemo(() => ['report_compat', bundleId], [bundleId]);
  /** 궁합 핵심 잠금 카드가 여는 결제 시트 — 관계별 미니 궁합을 맨 앞에 둔다 */
  const MINI_IDS = useMemo(() => ['report_compat_mini', ...FULL_IDS], [FULL_IDS]);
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
  /** 관계별 미니 궁합을 지금 살 수 있는가 — 웹에서 결제창이 연결되지 않았으면 권하지 않고 사주 궁합 리포트로 안내한다 */
  const miniBuyable = Boolean(miniProduct && isBuyable(miniProduct));
  const desktop = useDesktop();

  const result = useQuery({ queryKey: ['compat', a, b, lensParam ?? null], queryFn: () => api.compatibility({ profileIdA: a, profileIdB: b, ...(lensParam ? { lens: lensParam } : {}) }), placeholderData: (prev) => prev, enabled: Boolean(a && b && a !== b) });
  useEffect(() => {
    if (result.data) track('compatibility_viewed', { score: result.data.result.score });
  }, [result.data]);

  const unlock = useMutation({
    mutationFn: () => api.createReport({ type: 'compatibility', profileId: a!, partnerProfileId: b! }),
    onSuccess: () => {
      setTicketAsk(null);
      toast(t('compatibility.ticket.used'));
      void qc.invalidateQueries({ queryKey: qk.wallet });
      void result.refetch();
    },
    onError: (e) => {
      setTicketAsk(null);
      if (e instanceof ApiError && (e.status === 402 || e.status === 403)) setPaywall(true);
      else toast(friendlyMessage(e, t('error.server.title')));
    },
  });

  /** 잠금 누름 — 1회권이 있으면 어느 조합에 쓸지 확인을 받고, 없으면 결제 시트를 연다(ids: 시트에 올릴 상품, 맨 앞이 기본 선택) */
  const onUnlock = async (ids: string[] = FULL_IDS) => {
    if (checking) return;
    setChecking(true);
    try {
      const wallet = await qc.fetchQuery({ queryKey: qk.wallet, queryFn: api.wallet, staleTime: 0 });
      const tickets = wallet.entitlements.filter((e) => e.key.startsWith('ticket:compatibility:')).length;
      if (tickets > 0) setTicketAsk(tickets);
      else setPaywallIds(ids);
    } catch {
      setPaywallIds(ids);
    } finally {
      setChecking(false);
    }
  };

  /** 주소의 쿼리 값 하나를 바꾼다 — 첫 번째 사람이 주소에 없으면(대표 사주로 정해진 경우) 함께 적는다 */
  const updateParam = (key: 'a' | 'b' | 'lens', value: string) => {
    const next = new URLSearchParams(params);
    if (a && !next.get('a')) next.set('a', a);
    next.set(key, value);
    setParams(next, { replace: true });
  };
  const setPerson = (slot: 'a' | 'b', id: string) => {
    updateParam(slot, id);
    setPicking(null);
  };
  const setLens = (lens: CompatLens) => updateParam('lens', lens);
  /** 잠금 카드가 여는 상품 — '궁합 핵심'은 관계별 미니 궁합, 나머지는 궁합 리포트 */
  const isMiniLock = (s: ReadingSection) => s.unlockProductId === 'report_compat_mini';
  const priceOf = (p?: ProductDto) => (p && isBuyable(p) ? won(p.price) : undefined);
  const nameOf = (id?: string) => list.find((p) => p.id === id)?.name;
  const r = result.data;
  const lens = lensParam ?? r?.lens;
  /**
   * 미니 궁합 시트의 소제목 — 섹션 제목이 관계 유형마다 다르므로 서버가 내려 준 궁합 핵심 섹션의 목차(앞 네 줄이 섹션 제목)를 그대로 쓴다.
   * 목차가 없거나 다섯 줄 미만인 옛 응답, 관계 유형을 막 바꿔 아직 앞 유형의 응답이 보이는 동안에는 고정 문구로 대신한다.
   * 미니 궁합이 시트에 오르는 것은 궁합 핵심이 잠겨 있을 때뿐이라(MINI_IDS) 그때는 늘 잠금 카드의 목차가 있다
   */
  const lensToc = r && r.lens === lens ? r.sections.find((s) => s.key === 'lens')?.toc : undefined;
  const miniSubtitle = lensToc && lensToc.length >= 5 ? lensToc.slice(0, 4).join(' · ') : t(lens === 'fan' ? 'compatibility.mini.sheetSubtitleFan' : 'compatibility.mini.sheetSubtitle');
  /** 잠금 카드가 실제로 권하는 상품 — 미니 궁합을 살 수 없으면 궁합 핵심 카드도 사주 궁합 리포트를 권한다 */
  const offerOf = (s: ReadingSection) => (isMiniLock(s) && miniBuyable ? 'report_compat_mini' : 'report_compat');
  /** 결제 시트의 제목·소제목·혜택 — 고른 상품에 맞춘다 */
  const describePaywall = (p?: ProductDto) =>
    p?.id === 'report_compat_mini'
      ? { title: t('compatibility.mini.sheetTitle'), subtitle: miniSubtitle, benefits: [t('compatibility.mini.benefitHere'), t('compatibility.mini.benefitLens'), t('compatibility.mini.benefitScope')] }
      : { subtitle: t('compatibility.sheetSubtitleFull') };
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
                <p className="font-serif text-lg lg:text-[22px] lg:font-semibold">{t('compatibility.emptyPickTitle')}</p>
                <p className="mt-2 text-sm text-ink-2 lg:mx-auto lg:mt-3 lg:max-w-md lg:text-[15px] lg:leading-relaxed">{t('compatibility.emptyPickBody')}</p>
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
                    <p className="mt-2 text-xs text-ink-3">{t('compatInvite.scoreNote')}</p>
                  </div>
                  <div className="lg:border-l lg:border-line lg:pl-10">
                    <p className="mt-6 text-left text-sm text-ink-3 lg:mt-0">{t('compatInvite.categoriesNote')}</p>
                    <CategoryScores categories={r.result.categories} />
                  </div>
                </Card>
                <div className="mt-2 lg:mt-0">
                  {r.sections.map((s: ReadingSection, i: number) => {
                    // 궁합 핵심 잠금 카드 — 미니 궁합을 살 수 있으면 미니 궁합을, 없으면 궁합 핵심까지 함께 여는 사주 궁합 리포트를 권한다
                    const mini = isMiniLock(s);
                    const sellMini = mini && miniBuyable;
                    return (
                    <ReadingSectionCard
                      key={s.key}
                      section={s}
                      // 1회권 확인은 어느 잠금 카드에서나 먼저 한다(궁합 1회권은 궁합 핵심도 함께 연다)
                      onUnlock={() => void onUnlock(sellMini ? MINI_IDS : FULL_IDS)}
                      price={priceOf(sellMini ? miniProduct : compatProduct)}
                      productName={sellMini ? miniProduct?.name : mini ? compatProduct?.name : undefined}
                      lockBody={mini ? (sellMini ? t('compatibility.mini.lockBody', { lens: COMPAT_LENS_LABEL[lens ?? r.lens] }) : t('compatibility.mini.lockBodyFull')) : undefined}
                      factLabel={t('paywall.factLabelCompat')}
                      // 권하는 상품마다 첫 잠금 카드만 크게 그린다. 미니 궁합을 살 수 있으면 궁합 핵심 한 장과 상세 궁합 한 장이고,
                      // 살 수 없으면 모든 잠금 카드가 사주 궁합 리포트를 권하므로 읽는 순서의 첫 장(궁합 핵심)만 크게 그린다
                      compactLock={r.sections.findIndex((x: ReadingSection) => x.locked && offerOf(x) === offerOf(s)) < i}
                      // 살 수 없는 상태에서 한 줄로 줄어든 카드에도 서버 목차는 이어서 보여 준다(살 수 있는 상태의 화면은 그대로 둔다)
                      compactToc={!miniBuyable}
                      card
                    />
                    );
                  })}
                </div>
                {a && b && !r.sections.some((s: ReadingSection) => s.locked) && (
                  <OpenReportCard
                    dto={{ type: 'compatibility', profileId: a, partnerProfileId: b }}
                    title={t('compatibility.reportTitle')}
                    body={t('compatibility.reportBody')}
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
                    {t('compatibility.personMeta', { zodiac: p.zodiac, year: p.birth.year })}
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
        title={t('compatibility.ticket.title')}
        footer={
          <div className="space-y-2">
            <Button block size="lg" loading={unlock.isPending} onClick={() => unlock.mutate()}>
              {t('compatibility.ticket.use')}
            </Button>
            <Button block variant="secondary" onClick={() => setTicketAsk(null)}>
              {t('common.cancel')}
            </Button>
          </div>
        }
      >
        <p className="text-[15px] leading-relaxed text-ink-2">
          {t('compatibility.ticket.body', { count: ticketAsk ?? 0, a: nameOf(a) ?? '', b: nameOf(b) ?? '' })}
        </p>
      </BottomSheet>
      {/* 신년 패키지는 대상 연도의 것을 넣는다 — 그해 상품이 없으면 결제 시트가 목록에서 뺀다 */}
      <PaywallSheet open={paywall !== null} onClose={() => setPaywall(false)} productIds={paywall ?? FULL_IDS} describe={describePaywall} onPurchase={onPurchase} />
    </div>
  );
}
