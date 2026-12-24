import type { ProductDto, ReadingDto, ReadingSection } from '@saju/shared';
import { ClipboardList, Lock, Share2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useProducts } from '@/hooks/queries';
import { usePurchase } from '@/hooks/usePurchase';
import { track } from '@/lib/analytics';
import { IS_TOSS } from '@/lib/platform';
import { isBuyable } from '@/lib/products';
import { t } from '@/lib/copy';
import { sajuCardOf } from '@/lib/shareCard';
import { pad2, targetFortuneYear, won } from '@/lib/format';
import { AdSlot } from './AdSlot';
import { DaeunTimeline } from './DaeunTimeline';
import { ELEMENT_COUNT_NOTE, ElementBars } from './ElementBars';
import { IdealMatchCard } from './IdealMatchCard';
import { OpenReportCard, ReportCtaCard } from './OpenReportCard';
import { PaywallSheet } from './PaywallSheet';
import { PillarTable } from './PillarTable';
import { ReadingSectionCard, navLabel } from './ReadingSection';
import { SampleReportLink } from './SampleReportLink';
import { ShareSheet } from './ShareSheet';
import { TopicReportCards } from './TopicReportCards';
import { Badge, Button, Card, cx } from './ui';

/**
 * 결과 화면 본문 (W4) — 비회원 결과/저장된 프로필 결과 공용.
 * ensureProfile: 결제 전에 프로필이 없으면(비회원 결과) 저장해서 ID 를 돌려준다.
 */
export function ReadingView({
  reading,
  name,
  profileId,
  ensureProfile,
  editHref,
  returnTo,
  isPremiumUser,
  summaryHref,
}: {
  reading: ReadingDto;
  name: string;
  profileId?: string;
  ensureProfile?: () => Promise<string>;
  editHref?: string;
  returnTo: string;
  isPremiumUser?: boolean;
  /** '사주 요약' 화면 주소 — 원국·분석·대운·분야별 한 줄 요약을 한 장으로 */
  summaryHref?: string;
}) {
  const chart = reading.chart;
  const [paywall, setPaywall] = useState<{ open: boolean; productIds: string[] }>({ open: false, productIds: [] });
  const purchase = usePurchase();
  const { data: products } = useProducts();
  const productById = useMemo(() => new Map((products ?? []).map((p) => [p.id, p])), [products]);
  const anyLocked = reading.sections.some((s) => s.locked);
  // 맨 위 '한눈에 보는 나' 카드가 총평을 대신한다(같은 말을 두 번 하지 않게)
  const sections = reading.keyPoints?.length ? reading.sections.filter((s) => s.key !== 'overview') : reading.sections;

  useEffect(() => {
    track('reading_viewed', { locked: anyLocked });
  }, [anyLocked]);

  const openPaywall = (s?: ReadingSection) => {
    // 신년 패키지는 대상 연도의 것을 넣는다 — 그해 상품이 없으면 결제 시트가 목록에서 뺀다
    const bundle = `bundle_newyear_${targetFortuneYear()}`;
    // 누른 버튼에 적힌 상품을 맨 앞에 둔다 — 990원 버튼을 눌렀는데 9,900원이 골라져 있으면 모르고 큰 금액을 결제할 수 있다
    const ids = s?.unlockProductId === 'report_saju_mini' ? ['report_saju_mini', 'report_saju_lifetime', bundle] : ['report_saju_lifetime', bundle];
    setPaywall({ open: true, productIds: ids });
  };
  const unlockProductOf = (s: ReadingSection) => {
    const p = productById.get(s.unlockProductId === 'report_saju_mini' ? 'report_saju_mini' : 'report_saju_lifetime');
    // 버튼에 적는 상품과 가격은 결제 시트 후보와 같은 기준(isBuyable)으로 정한다 — 웹 결제창이 연결되지 않은 상품의 가격을 버튼에 적지 않는다
    return p && isBuyable(p) ? p : undefined;
  };

  const onPurchase = async (product: ProductDto) => {
    // 비회원 결과에서 구매하면 먼저 프로필로 저장하고, 결제 후에는 저장된 프로필 화면으로 돌아간다
    const pid = profileId ?? (product.requiresProfile && ensureProfile ? await ensureProfile() : undefined);
    await purchase({ product, profileId: pid, returnTo: pid && !profileId ? `/saju/${pid}` : returnTo, profileName: name });
  };

  const [shareOpen, setShareOpen] = useState(false);
  const sharePayload = {
    title: t('share.kakaoResult.title', { name, ilju: chart.pillars.day.ganzhi.hangul, alias: reading.dayPillarTitle }),
    text: `${reading.headline}. ${t('share.kakaoResult.description')}`,
    // 풀이 결과는 그 사람의 생년월일로만 열리므로, 받은 사람은 자기 사주를 넣는 무료 풀이 화면으로 보낸다
    url: `${window.location.origin}/input`,
    buttons: [{ title: t('share.kakaoResult.buttonPrimary'), url: `${window.location.origin}/input` }],
  };

  const corr = chart.correctionMinutes;
  const timeText = chart.hourKnown ? `${pad2(chart.input.hour!)}:${pad2(chart.input.minute ?? 0)}` : '시간 모름';

  const longHeadline = Array.from(reading.headline ?? '').length >= 25;
  const hasKeyPointBasis = Boolean(reading.keyPoints?.some((k) => k.basis));

  const lifetime = productById.get('report_saju_lifetime');
  // 미니 리포트로 재물·연애·직업을 연 사람 — 나머지(평생 사주분석서)로 넘어가는 안내를 직업 섹션 뒤에 둔다
  const miniOpened = anyLocked && reading.sections.some((s) => s.key === 'career' && !s.locked);
  const reportCard = profileId && !anyLocked ? { dto: { type: 'lifetime' as const, profileId }, title: t('result.lifetimeCardTitle', { name }), body: t(IS_TOSS ? 'result.lifetimeCardBody' : 'result.lifetimeCardBodyPdf') } : null;

  // 데스크톱(lg↑): 12칸 격자 — 맨 위 머리글(12칸), 왼쪽 8칸에 목차 칩·요약·섹션 카드, 오른쪽 4칸에 원국·오행·대운·리포트 안내.
  // 모바일은 DOM 순서 그대로(머리글 → 요약 → 원국 → 오행 → 바로가기 → 섹션) 위에서 아래로 쌓인다. 격자 줄은 row-start 로 정한다.
  return (
    <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-x-6 lg:pt-2">
      <section className="pt-4 lg:col-span-12 lg:row-start-1 lg:pt-0">
        <p className="text-sm text-ink-3 lg:text-[15px]">{t('result.iljuLabel', { ilju: chart.pillars.day.ganzhi.hangul, alias: reading.dayPillarTitle })}</p>
        {/* 머리글은 일주 기준 문장이라 40자까지 온다 — 25자 이상이면 한 단계 작게 써서 모바일에서 세 줄 안에 들어오게 한다 */}
        <h1 className={cx('mt-2 font-serif font-semibold leading-[1.35] lg:font-bold lg:tracking-tight', longHeadline ? 'text-[22px] lg:text-[30px]' : 'text-[26px] lg:text-[36px]')}>{reading.headline}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-3 lg:text-[15px]">
          <span>
            {chart.input.calendar === 'lunar' ? '음력' : '양력'} {chart.input.year}.{chart.input.month}.{chart.input.day} {timeText}
          </span>
          {chart.hourKnown && corr !== 0 && chart.correctedTime && (
            // '보정 -32분' 대신 실제로 계산에 쓴 시각을 보여 준다 — 이유는 title 과 확인 화면에서
            <span title={t('result.correctionBadgeHint', { minutes: corr > 0 ? `+${corr}` : corr })}>
              <Badge>{t('result.correctionBadgePlain', { time: `${pad2(chart.correctedTime.hour)}:${pad2(chart.correctedTime.minute)}` })}</Badge>
            </span>
          )}
          {isPremiumUser && <Badge tone="gold">전체 풀이</Badge>}
          {editHref && (
            // PC 에서는 생년월일 줄 끝에 붙인다(모바일은 아래 줄)
            <Link to={editHref} className="hidden text-gold underline underline-offset-2 lg:ml-1 lg:inline">
              {t('result.editInput')}
            </Link>
          )}
        </div>
        {editHref && (
          <Link to={editHref} className="mt-2 inline-block text-sm text-gold underline underline-offset-2 lg:hidden">
            {t('result.editInput')}
          </Link>
        )}
      </section>

      {(Boolean(reading.keyPoints?.length) || summaryHref) && (
        <div className="lg:col-span-8 lg:col-start-1 lg:row-start-3">
          {reading.keyPoints && reading.keyPoints.length > 0 && (
            // 사주를 몰라도 10초 안에 — 표·용어보다 먼저 결론을 보여 준다
            <Card className="mt-5 lg:p-8">
              <h2 className="font-semibold lg:text-[22px] lg:font-bold">{t('result.sections.overview.title')}</h2>
              <dl className="mt-3 space-y-2.5 lg:mt-5 lg:space-y-3">
                {reading.keyPoints.map((k) => (
                  <div key={k.label} className="grid grid-cols-[5.25rem_1fr] gap-3 text-[15px] leading-relaxed lg:grid-cols-[6.5rem_1fr] lg:text-[17px] lg:leading-[1.7]">
                    <dt className="text-ink-3">{k.label}</dt>
                    <dd className="min-w-0 text-ink">
                      {k.text}
                      {/* 이 줄이 나온 사주의 근거 — 서버가 준 값만 쓴다(옛 응답에는 없다) */}
                      {k.basis && <span className="mt-0.5 block text-xs leading-relaxed text-ink-3 lg:text-[13px]">{k.basis}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
              {hasKeyPointBasis && <p className="mt-3 text-xs leading-relaxed text-ink-3 lg:mt-4 lg:text-[13px]">{t('result.keyPointsBasisNote')}</p>}
            </Card>
          )}
          {summaryHref && (
            <Link to={summaryHref} className="mt-3 flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 hover:bg-subtle lg:mt-5 lg:rounded-3xl lg:px-8 lg:py-5">
              <ClipboardList className="size-5 shrink-0 text-gold" aria-hidden />
              <span className="flex-1">
                <span className="block font-semibold">사주 요약 한 장으로 보기</span>
                <span className="block text-sm text-ink-3">원국·오행·대운과 재물·연애·직업·건강 요약을 모았어요. 텍스트로 복사할 수 있어요.</span>
              </span>
            </Link>
          )}
        </div>
      )}

      {/* 원국·오행은 모바일에서 요약 바로 아래, PC 에서는 오른쪽 4칸 보조 영역. 대운·리포트 안내 카드는 PC 에만 있다 */}
      <aside className="lg:col-span-4 lg:col-start-9 lg:row-span-3 lg:row-start-2 lg:mt-6 lg:flex lg:flex-col lg:gap-5" aria-label="사주 원국 요약">
        <Card className="mt-6 lg:mt-0 lg:p-6">
          <h2 className="mb-4 hidden text-[17px] font-bold lg:block">{t('result.pillarTable.title')}</h2>
          <PillarTable chart={chart} editHref={editHref} />
        </Card>
        <Card className="mt-4 lg:mt-0 lg:p-6">
          <div className="mb-4">
            <h2 className="font-semibold lg:text-[17px] lg:font-bold">{t('result.ohaengChart.title')}</h2>
            <p className="mt-1 text-sm text-ink-3 lg:text-[13px] lg:leading-relaxed">{ELEMENT_COUNT_NOTE}</p>
          </div>
          <ElementBars chart={chart} narrow />
        </Card>
        <Card className="hidden lg:block lg:p-6">
          <h2 className="mb-3 text-[17px] font-bold">{t('result.sections.daeun.label')}</h2>
          <DaeunTimeline chart={chart} grid />
        </Card>
        {/* 리포트 안내 — 누르면 아래 잠금 카드와 같은 결제 시트가 열린다 */}
        {anyLocked && lifetime && <ReportCtaCard product={lifetime} onClick={() => openPaywall()} labelId="reading-report-cta" />}
        {reportCard && (
          <div className="hidden lg:block">
            <OpenReportCard dto={reportCard.dto} title={reportCard.title} body={reportCard.body} className="mt-0" />
          </div>
        )}
      </aside>

      <nav
        className="no-scrollbar sticky top-[calc(56px+env(safe-area-inset-top))] z-20 -mx-5 mt-6 flex gap-2 overflow-x-auto bg-canvas/95 px-5 py-2 backdrop-blur lg:static lg:z-auto lg:col-span-8 lg:col-start-1 lg:row-start-2 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:bg-transparent lg:px-0 lg:py-0 lg:backdrop-blur-none"
        aria-label="섹션 바로가기"
      >
        {sections.map((s) => (
          <a
            key={s.key}
            href={`#sec-${s.key}`}
            className={cx(
              'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm lg:h-9 lg:gap-1.5 lg:border-line lg:bg-surface lg:px-3.5 lg:py-0 lg:hover:bg-subtle',
              s.locked ? 'border-line text-ink-3' : 'border-line-strong text-ink-2',
            )}
          >
            {navLabel(s)}
            {/* 잠긴 섹션은 모바일에서도 자물쇠로 표시한다(칩 줄은 가로로 넘겨 보는 영역이다) */}
            {s.locked && <Lock className="inline size-3.5 shrink-0 text-gold" aria-label={t('a11y.locked')} />}
          </a>
        ))}
      </nav>

      <div className="lg:col-span-8 lg:col-start-1 lg:row-start-4">
        <div className="mt-2 lg:mt-0">
          {sections.map((s) => {
            const unlockProduct = s.locked ? unlockProductOf(s) : undefined;
            return (
                <div key={s.key}>
                  <ReadingSectionCard
                    section={s}
                    onUnlock={openPaywall}
                    price={unlockProduct && won(unlockProduct.price)}
                    productName={unlockProduct?.name}
                    card
                    preview={
                      s.key === 'daeun' ? (
                        // 대운 칸(시작 나이·글자·시기의 성격)은 원국에서 바로 나오는 무료 정보다 — PC 는 오른쪽 보조 영역에 늘 있다
                        <div className="mt-5 lg:hidden">
                          <DaeunTimeline chart={chart} />
                          <p className="mt-3 text-sm text-ink-3">{t('paywall.daeunPreview')}</p>
                        </div>
                      ) : undefined
                    }
                  />
                  {s.key === 'career' && miniOpened && lifetime && (
                    <Card className="mb-6 border-gold/40 lg:mb-0 lg:mt-5 lg:p-8">
                      <h2 className="font-serif text-lg font-semibold lg:text-[22px]">{t('paywall.lifetimeNextTitle')}</h2>
                      <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{t('paywall.lifetimeNextBody')}</p>
                      <SampleReportLink className="mt-4" />
                      {isBuyable(lifetime) && (
                        <Button block className="mt-3 lg:h-14 lg:text-[17px]" onClick={() => openPaywall()}>
                          {t('paywall.ctaProduct', { product: lifetime.name, price: won(lifetime.price) })}
                        </Button>
                      )}
                    </Card>
                  )}
                  {s.key === 'love' && reading.idealMatch && <IdealMatchCard match={reading.idealMatch} />}
                  {s.key === 'daeun' && !s.locked && (
                    // PC 에서는 오른쪽 보조 영역의 대운 카드가 대신한다
                    <div className="-mt-2 mb-6 lg:hidden">
                      <DaeunTimeline chart={chart} />
                    </div>
                  )}
                </div>
            );
          })}
        </div>

        {reportCard && (
          // PC 에서는 오른쪽 보조 영역에 같은 카드가 있다
          <div className="lg:hidden">
            <OpenReportCard dto={reportCard.dto} title={reportCard.title} body={reportCard.body} />
          </div>
        )}

        <TopicReportCards profileId={profileId} ensureProfile={ensureProfile} name={name} returnTo={returnTo} className="lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-8" />

        <div className="mt-4 grid grid-cols-2 gap-2 lg:mt-5 lg:gap-3">
          <Button variant="secondary" className="lg:h-14 lg:border lg:border-line lg:bg-surface" onClick={() => setShareOpen(true)}>
            <Share2 className="size-4" aria-hidden />
            {t('result.actions.share')}
          </Button>
          <Link to="/compatibility" className="inline-flex h-12 items-center justify-center rounded-full bg-action-2 font-semibold lg:h-14 lg:border lg:border-line lg:bg-surface lg:hover:bg-subtle">
            {t('result.actions.seeCompatibility')}
          </Link>
        </div>
        {anyLocked && (
          <>
            <Button block size="lg" className="mt-3 lg:h-15" onClick={() => openPaywall()}>
              {t('paywall.ctaNoPrice')}
            </Button>
            <SampleReportLink className="mt-3" />
          </>
        )}

        {anyLocked && !isPremiumUser && (
          <div className="mt-8">
            <AdSlot placement="result_bottom" />
          </div>
        )}

        <p className="mt-8 border-t border-line pt-4 text-xs leading-relaxed text-ink-3">{reading.disclaimer}</p>
      </div>

      <ShareSheet open={shareOpen} onClose={() => setShareOpen(false)} payload={sharePayload} card={shareOpen ? sajuCardOf(reading, window.location.origin) : undefined} />
      <PaywallSheet open={paywall.open} onClose={() => setPaywall((p) => ({ ...p, open: false }))} productIds={paywall.productIds} name={name} onPurchase={onPurchase} />
    </div>
  );
}
