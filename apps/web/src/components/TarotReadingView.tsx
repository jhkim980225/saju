import { TAROT_FOCUS_KEYS, TAROT_LINK_PAIRS, type ReadingSection, type TarotAiStoryState, type TarotPlacedCardDto, type TarotReadingDto } from '@saju/shared';
import { Check, ChevronRight, Lock } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useDesktop } from '@/lib/useDesktop';
import { useConfig, useProducts } from '@/hooks/queries';
import { t } from '@/lib/copy';
import { retryTimeLabel } from '@/lib/tarot';
import { won } from '@/lib/format';
import { AdSlot } from './AdSlot';
import { CounselorAvatar } from './Counselor';
import { TarotCardFace, orientationLabel } from './TarotCard';
import { TarotChoiceCompare, TarotSpreadSlots, TarotYesNoScale } from './TarotSpread';
import { BasisNote, Badge, Button, Card, cx } from './ui';

/** 무거운 카드 — 블록 위에 안내 상자 (공포 조장 금지의 화면 버전) */
const HEAVY: Record<string, string> = { 'major-13': 'death', 'major-15': 'devil', 'major-16': 'tower', 'swords-10': 'tenOfSwords' };

const dateLabel = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${m}월 ${d}일`;
};

/** 풀이 문단 묶음 — 문단마다 <p> 하나 */
function Prose({ paragraphs, className }: { paragraphs: string[]; className?: string }) {
  return (
    <div className={cx('prose-reading', className)}>
      {paragraphs.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </div>
  );
}

/** 잠긴 섹션의 사실 한 줄 — 서버가 무료로 보이는 값(자리, 카드, 방향)으로 만들어 내려 준 문장. 없으면(옛 응답) undefined */
const lockFactOf = (section: ReadingSection | undefined) => (section?.locked ? section.lockFact?.trim() || undefined : undefined);

function Paragraphs({ section, onUnlock }: { section: ReadingSection; onUnlock?: () => void }) {
  const fact = lockFactOf(section);
  const factId = useId();
  return (
    <>
      {fact ? (
        // 사주 결과 화면의 잠금 카드(ReadingSectionCard)와 같은 모양의 사실 상자. paragraphs 에도 같은 문장이 오므로 한 번만 그린다
        <div role="group" aria-labelledby={factId} className="mb-3 min-w-0 rounded-2xl border border-line bg-surface px-4 py-3.5">
          <p id={factId} className="text-xs font-semibold text-ink-3">
            {t('tarot.paywall.factLabel')}
          </p>
          <p className="mt-1.5 break-words text-[17px] leading-[1.7] text-ink">{fact}</p>
        </div>
      ) : (
        <Prose paragraphs={section.paragraphs} className={section.locked ? 'fade-out-bottom max-h-32 overflow-hidden' : undefined} />
      )}
      {section.locked &&
        // 자리마다 붙는 표시라 짧고 차분하게 (큰 안내는 위쪽 결제 카드 한 번). 결제할 수 있는 화면이면 눌러서 결제 창을 연다
        (onUnlock ? (
          <button type="button" className="group flex items-center gap-1.5 text-sm font-semibold text-gold" onClick={onUnlock}>
            <Lock className="size-3.5" aria-hidden />
            <span className="underline underline-offset-4 group-hover:no-underline">{t('tarot.paywall.lockInline')}</span>
            <ChevronRight className="size-4" aria-hidden />
          </button>
        ) : (
          <p className="flex items-center gap-1.5 text-sm text-ink-3">
            <Lock className="size-3.5 text-gold" aria-hidden />
            {t('tarot.paywall.lockInline')}
          </p>
        ))}
    </>
  );
}

function CardBlock({ card, section, id, onUnlock }: { card: TarotPlacedCardDto; section: ReadingSection | undefined; id: string; onUnlock?: () => void }) {
  const heavy = HEAVY[card.id];
  return (
    <section id={id} className="scroll-mt-28 border-t border-line py-8">
      <div className="flex gap-4">
        <TarotCardFace card={card} className="w-20 shrink-0 lg:w-24" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink-3">{t('tarot.result.positionLabel', { position: card.position.label })}</p>
          <h3 className="mt-1 font-serif text-[22px] font-semibold leading-snug">
            {card.nameKo} <span className="text-base font-normal text-ink-3">· {orientationLabel(card.orientation)}</span>
          </h3>
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={t('tarot.result.keywordsLabel')}>
            {card.keywords.slice(0, 3).map((k) => (
              <li key={k} className="rounded-full bg-subtle px-2.5 py-0.5 text-sm text-ink-2">
                {k}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {heavy && <p className="mt-4 rounded-xl bg-subtle p-3 text-sm leading-relaxed text-ink-2">{t(`tarot.result.heavyCards.${heavy}`)}</p>}
      <h4 className="mt-5 text-sm font-semibold text-ink-3">{t('tarot.result.meaningTitle')}</h4>
      <p className="mt-1 text-[17px] font-medium leading-relaxed">{card.meaning}</p>
      <details className="group mt-2 text-sm text-ink-3">
        <summary className="cursor-pointer list-none underline underline-offset-4">{t('tarot.result.imageryLabel')}</summary>
        <p className="mt-2 leading-relaxed">{card.imagery}</p>
        <p className="mt-1 text-xs">{t('tarot.result.imageryNote')}</p>
      </details>
      {section && (
        <div className="mt-5">
          {/* 잠긴 자리의 사실 상자에는 라벨이 따로 있으므로 '이 자리에서 읽으면' 머리말을 겹쳐 두지 않는다 */}
          {!lockFactOf(section) && <h4 className="mb-2 text-sm font-semibold text-ink-3">{t('tarot.result.inPositionTitle')}</h4>}
          <Paragraphs section={section} onUnlock={onUnlock} />
        </div>
      )}
    </section>
  );
}

/** 다시 만들기를 누른 뒤 서버가 준 시각과 상관없이 버튼을 막아 두는 시간 — 요청을 연달아 보내지 않게 한다 */
const RETRY_COOLDOWN = 30_000;

/**
 * AI 이야기를 아직 만들지 못했을 때의 안내 — 이야기 섹션 제목 아래에 그린다.
 * 다시 만들기는 새 API 없이 리딩을 다시 불러오는 것이고(서버가 열람 때 횟수·간격 안에서 다시 시도), 서버가 준 retryAt 이 지나야 누를 수 있다.
 */
function AiStoryNotice({ state, onRetry, retrying }: { state: TarotAiStoryState; onRetry?: () => void; retrying?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const parsed = state.retryAt ? Date.parse(state.retryAt) : NaN;
  const retryAt = Number.isFinite(parsed) ? parsed : now;
  const openAt = Math.max(retryAt, cooldownUntil);
  const waiting = state.status === 'retry' && openAt > now;
  // 누를 수 있는 시각이 될 때까지 길어도 1분마다 다시 확인한다
  useEffect(() => {
    if (!waiting) return;
    const id = window.setTimeout(() => setNow(Date.now()), Math.min(openAt - now, 60_000) + 50);
    return () => window.clearTimeout(id);
  }, [waiting, openAt, now]);

  if (state.status === 'failed') {
    return (
      <div role="note" className="mt-3 rounded-2xl bg-subtle p-4">
        <p className="font-semibold">{t('tarot.result.aiStory.failed.title')}</p>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">{t('tarot.result.aiStory.failed.body')}</p>
        <Link to="/support/write" className="mt-3 inline-flex h-10 items-center rounded-full bg-action-2 px-4 text-sm font-semibold">
          {t('tarot.result.aiStory.failed.cta')}
        </Link>
      </div>
    );
  }
  if (state.status !== 'retry') return null;
  return (
    <div role="note" className="mt-3 rounded-2xl bg-subtle p-4">
      <p className="font-semibold">{t('tarot.result.aiStory.retry.title')}</p>
      <p className="mt-1 text-sm leading-relaxed text-ink-2">{t('tarot.result.aiStory.retry.body', { time: retryTimeLabel(retryAt, now) })}</p>
      {onRetry && (
        <Button
          variant="secondary"
          size="sm"
          className="mt-3"
          disabled={waiting || retrying}
          onClick={() => {
            const at = Date.now();
            setNow(at);
            setCooldownUntil(at + RETRY_COOLDOWN);
            onRetry();
          }}
        >
          {retrying ? t('tarot.result.aiStory.retry.loading') : t('tarot.result.aiStory.retry.cta')}
        </Button>
      )}
    </div>
  );
}

/** 타로 결과 본문 — 결과 화면·오늘의 카드 공용 */
export function TarotReadingView({
  reading,
  onUnlock,
  side,
  onRetryStory,
  retryingStory,
}: {
  reading: TarotReadingDto;
  onUnlock?: () => void;
  side?: ReactNode;
  /** AI 이야기 '다시 만들기' — 리딩을 다시 불러온다 */
  onRetryStory?: () => void;
  retryingStory?: boolean;
}) {
  const desktop = useDesktop();
  const { data: products } = useProducts();
  const { data: config } = useConfig();
  const product = products?.find((p) => p.id === reading.productId);
  const price = product?.purchasable ? won(product.price) : undefined;
  const sec = (key: string) => reading.sections.find((s) => s.key === key);
  const daily = reading.spread === 'daily';
  const yesno = reading.spread === 'yesno';
  const single = reading.cards.length === 1;
  const lean = reading.lean ?? reading.cards[0]?.yesNo ?? 'maybe';
  const leanSection = sec('lean');
  const today = sec('today');
  const overview = sec('overview');
  const links = sec('links');
  const story = sec('story');
  const actions = sec('actions');
  const saju = sec('saju');
  const hasReversed = reading.cards.some((c) => c.orientation === 'reversed');
  const topic = reading.topic;
  const choice = reading.spread === 'choice';
  // 켈틱 크로스의 고민 분야 — 값이 없거나(옛 응답) 목록에 없으면 그리지 않는다
  const focus = reading.spread === 'celtic' ? TAROT_FOCUS_KEYS.find((k) => k === reading.focus) : undefined;
  // 잠금 카드의 목차 — 실제 응답의 섹션 수로 만든다(자리 풀이는 잠긴 자리 수, 견주기는 펼침별 쌍의 수)
  const lockedPositions = reading.sections.filter((s) => s.key.startsWith('pos-') && s.locked).length;
  const linkPairs = links ? TAROT_LINK_PAIRS[reading.spread] ?? 0 : 0;
  const toc = [
    ...(lockedPositions > 0 ? [t('tarot.paywall.toc.position', { count: lockedPositions })] : []),
    ...(linkPairs > 0 ? [t('tarot.paywall.toc.links', { count: linkPairs })] : []),
    t('tarot.paywall.toc.flow'),
    t(choice ? 'tarot.paywall.toc.adviceChoice' : 'tarot.paywall.toc.advice'),
    ...(saju ? [t('tarot.paywall.toc.saju')] : []),
  ];

  // 깊은 풀이 안내 — 모바일은 총평 아래, 데스크톱은 오른쪽 열에 한 번만 그린다
  const lockCard = (
    <Card className="mt-4 border-gold/40 lg:mt-0 lg:p-6">
      <p className="flex items-center gap-2 font-semibold text-gold">
        <Lock className="size-4" aria-hidden />
        {t('tarot.paywall.lockTitle')}
      </p>
      <p className="mt-2 text-sm text-ink-2">{t(choice ? 'tarot.paywall.lockBodyChoice' : 'tarot.paywall.lockBody', { count: reading.cards.length })}</p>
      <p className="mt-4 text-xs font-semibold text-ink-3">{t('tarot.paywall.tocTitle')}</p>
      <ul className="mt-2 space-y-1.5 text-[15px]">
        {toc.map((x) => (
          <li key={x} className="flex items-start gap-2">
            <Check className="mt-1 size-4 shrink-0 text-ink-3" aria-hidden />
            {x}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-ink-3">{t('tarot.paywall.sameCards')}</p>
      {config?.ai.enabled && <p className="mt-1 text-xs text-ink-3">{t('tarot.paywall.aiNotice')}</p>}
      {onUnlock && (
        <Button block className="mt-4 lg:h-14" onClick={onUnlock}>
          {price ? t('tarot.paywall.cta', { price }) : t('tarot.paywall.ctaNoPrice')}
        </Button>
      )}
      <p className="mt-2 text-center text-xs text-ink-3">{t('tarot.paywall.previewKept')}</p>
    </Card>
  );

  return (
    <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 lg:pt-4">
      <div className="lg:col-span-8">
        {/* 질문 + 펼친 카드 (데스크톱: 본문 위 카드) */}
        <section className="lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-8">
          {!daily && (
            <div className="pt-4 lg:pt-0">
              <p className="text-sm font-semibold text-ink-3">{t('tarot.result.questionLabel')}</p>
              <p className="mt-1 font-serif text-lg leading-snug">{reading.question ? `“${reading.question}”` : t('tarot.result.noQuestion')}</p>
              {focus && <p className="mt-1 text-sm text-ink-3">{t('tarot.result.focusLabel', { label: t(`tarot.topics.${focus}.label`) })}</p>}
            </div>
          )}
          {reading.options && (
            <ul className="mt-3 space-y-1 text-[15px]" aria-label={t('tarot.spreads.choice.optionsTitle')}>
              <li>
                <span className="mr-2 font-semibold text-ink-3">A</span>
                {reading.options.a}
              </li>
              <li>
                <span className="mr-2 font-semibold text-ink-3">B</span>
                {reading.options.b}
              </li>
            </ul>
          )}
          {reading.spread === 'compat' && reading.profileName && reading.partnerName && (
            <p className="mt-3 font-serif text-lg">
              {reading.profileName} <span className="text-ink-3">×</span> {reading.partnerName}
            </p>
          )}
          <p className="mt-2 text-sm text-ink-3">
            {reading.spreadName} · {dateLabel(reading.date)}
          </p>
          {single ? (
            <ol className="mx-auto mt-4 grid max-w-[220px] grid-cols-1 gap-2" aria-label={t('tarot.result.cardsTitle')}>
              {reading.cards.map((c) => (
                <li key={c.id}>
                  <TarotCardFace card={c} eager />
                  <p className="mt-1.5 text-center text-xs leading-tight text-ink-2">{c.position.label}</p>
                  <p className="mt-1 text-center font-serif text-lg">
                    {c.nameKo} <span className="text-sm text-ink-3">· {orientationLabel(c.orientation)}</span>
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <TarotSpreadSlots
              className={cx('mt-4', reading.spread !== 'celtic' && 'lg:mt-6 lg:max-w-xl')}
              spread={reading.spread}
              label={t('tarot.result.cardsTitle')}
              renderCard={(i) => (
                <a href={`#card-${i}`} className="block">
                  <TarotCardFace card={reading.cards[i]!} eager />
                </a>
              )}
              caption={reading.spread === 'celtic' ? (i) => <span className="text-ink-3"> · {reading.cards[i]!.nameKo}</span> : undefined}
            />
          )}
        </section>

        <div className="lg:mt-6 lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-8">
          <section className="pt-8 lg:pt-0">
            <p className="text-sm font-semibold text-ink-3">{t('tarot.result.headlineLabel')}</p>
            <h1 className="mt-2 font-serif text-[24px] font-semibold leading-snug lg:text-[30px]">{reading.headline}</h1>
            {hasReversed && <p className="mt-4 text-sm leading-relaxed text-ink-3">{t('tarot.result.reversedNote')}</p>}
          </section>

          {yesno ? (
            <>
              {/* 예·아니오 — 기울기 막대 + 경향 문장 (전부 무료) */}
              <section className="mt-6 border-t border-line pt-1">
                <TarotYesNoScale lean={lean} />
                {leanSection && <Prose paragraphs={leanSection.paragraphs} className="mt-3" />}
                <p className="mt-3 text-sm leading-relaxed text-ink-3">
                  {reading.profileName ? t('tarot.result.yesno.note', { name: reading.profileName }) : t('tarot.result.yesno.noteNoName')}
                </p>
              </section>
              <CardBlock id="card-0" card={reading.cards[0]!} section={sec('card')} onUnlock={onUnlock} />
            </>
          ) : daily ? (
            today && (
              <section className="mt-6 border-t border-line pt-6">
                <h2 className="text-sm font-semibold text-ink-3">{t('tarot.result.synthesisTitleOne')}</h2>
                <Prose paragraphs={today.paragraphs} className="mt-2" />
              </section>
            )
          ) : (
            <>
              {overview && (
                <section className="mt-6 border-t border-line pt-6">
                  <p className="text-sm font-semibold text-ink-3">{t('tarot.result.synthesisLabel')}</p>
                  <h2 className="mt-1 font-serif text-[22px] font-semibold">{t('tarot.result.synthesisTitle')}</h2>
                  <Prose paragraphs={overview.paragraphs} className="mt-3" />
                </section>
              )}

              {reading.options && <TarotChoiceCompare cards={reading.cards} options={reading.options} />}

              {reading.locked && !desktop && lockCard}

              {reading.cards.map((c, i) => (
                <CardBlock key={c.id} id={`card-${i}`} card={c} section={sec(`pos-${c.position.key}`)} onUnlock={onUnlock} />
              ))}

              {/* 자리끼리 견주어 읽기 — 섹션이 없는 펼침(양자택일)과 옛 응답에서는 그리지 않는다 */}
              {links && (
                <section id="sec-links" className="scroll-mt-28 border-t border-line py-8">
                  <h2 className="font-serif text-[22px] font-semibold">{links.title}</h2>
                  <div className="mt-3">
                    <Paragraphs section={links} onUnlock={onUnlock} />
                  </div>
                </section>
              )}

              {story && (
                <section className="border-t border-line py-8">
                  <h2 className="font-serif text-[22px] font-semibold">{story.title}</h2>
                  {/* AI 이야기를 아직 만들지 못했거나 더 만들지 않는 경우의 안내. 준비됨·꺼짐·해당 없음·옛 응답에서는 아무것도 그리지 않는다 */}
                  {!reading.locked && !story.locked && reading.generator !== 'ai' && reading.aiStory && <AiStoryNotice state={reading.aiStory} onRetry={onRetryStory} retrying={retryingStory} />}
                  {/* AI 가 쓴 이야기는 타로 상담사 서의 말로 보여 준다 */}
                  {reading.generator === 'ai' && !story.locked && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <CounselorAvatar counselor="seo" />
                      <span className="text-sm font-medium text-ink-2">{t('tarot.result.storyBy')}</span>
                      <Badge tone="gold">{t('tarot.result.aiBadge')}</Badge>
                    </div>
                  )}
                  <div className="mt-3">
                    <Paragraphs section={story} onUnlock={onUnlock} />
                  </div>
                </section>
              )}
              {actions && (
                <section className="border-t border-line py-8">
                  <h2 className="font-serif text-[22px] font-semibold">{t('tarot.result.adviceTitle')}</h2>
                  {actions.locked ? (
                    <div className="mt-3">
                      <Paragraphs section={actions} onUnlock={onUnlock} />
                    </div>
                  ) : (
                    <ol className="mt-3 space-y-3">
                      {actions.paragraphs.map((p, i) => (
                        <li key={i} className="flex gap-3 text-[17px] leading-relaxed">
                          <span className="tabular font-serif text-ink-3">{i + 1}</span>
                          {p}
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              )}
            </>
          )}

          {saju && (
            <section className="border-t border-line py-8">
              <h2 className="font-serif text-[22px] font-semibold">{saju.title}</h2>
              {saju.summary && <p className="mt-2 text-[17px] font-medium leading-relaxed text-ink-2">{saju.summary}</p>}
              <div className="mt-3">
                <Paragraphs section={saju} />
              </div>
              {/* 일간·용신·원소 같은 용어로 본 근거는 본문 바로 아래 상자에 늘 보여 준다 */}
              {!saju.locked && saju.basis && <BasisNote label={t('tarot.result.sajuBasisLabel')}>{saju.basis}</BasisNote>}
            </section>
          )}

          {(reading.locked || !reading.productId) && (
            <div className="mt-6">
              <AdSlot placement="result_bottom" />
            </div>
          )}

          <div className="mt-8 space-y-1.5 border-t border-line pt-4 text-xs leading-relaxed text-ink-3">
            <p>{t('tarot.result.basisNote')}</p>
            {topic === 'money' && <p>{t('tarot.disclaimer.expert')}</p>}
            {(topic === 'feelings' || topic === 'reunion' || topic === 'compat') && <p>{t('tarot.disclaimer.thirdParty')}</p>}
            <p>{reading.disclaimer}</p>
            {reading.generator === 'ai' && <p>{t('tarot.disclaimer.ai')}</p>}
          </div>
        </div>
      </div>

      {/* 오른쪽 4칸(데스크톱) — 카드 목록 요약 · 깊은 풀이 안내 · 다음 행동. 모바일은 본문 아래로 이어진다 */}
      <aside className="lg:col-span-4 lg:space-y-4">
        {!single && (
          <nav aria-label={t('tarot.result.cardsTitle')} className="hidden lg:block lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-6">
            <p className="text-sm font-semibold text-ink-3">{t('tarot.result.cardsTitle')}</p>
            <ol className="mt-3 space-y-1">
              {reading.cards.map((c, i) => (
                <li key={c.id}>
                  <a href={`#card-${i}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-subtle">
                    <span className="tabular w-4 shrink-0 text-right text-xs font-semibold text-ink-3">{i + 1}</span>
                    <TarotCardFace card={c} className="w-8 shrink-0 rounded-md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs text-ink-3">{c.position.label}</span>
                      <span className="block truncate text-[15px] font-medium">
                        {c.nameKo} <span className="text-sm font-normal text-ink-3">· {orientationLabel(c.orientation)}</span>
                      </span>
                    </span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        )}
        {reading.locked && desktop && lockCard}
        {side}
      </aside>
    </div>
  );
}
