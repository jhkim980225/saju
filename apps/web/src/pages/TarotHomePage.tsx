import { useQuery } from '@tanstack/react-query';
import { TAROT_SPREADS, TAROT_SPREAD_TOPICS, TAROT_TOPIC_KEYS, TAROT_TOPICS, TAROT_YESNO_DAILY_FREE, type TarotTopic } from '@saju/shared';
import { ChevronRight, History } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { AskSegment } from '@/components/AskSegment';
import { Page } from '@/components/AppShell';
import { HeaderActions } from '@/components/HeaderActions';
import { BottomSheet } from '@/components/BottomSheet';
import { CounselorIntro } from '@/components/Counselor';
import { TarotCardBack, TarotCardFace } from '@/components/TarotCard';
import { Button, Card, IconButton, PageHeader } from '@/components/ui';
import { useProducts } from '@/hooks/queries';
import { SessionGateError, useSessionGate } from '@/hooks/useSessionGate';
import { api } from '@/lib/api';
import { t } from '@/lib/copy';
import { todayKst, won } from '@/lib/format';
import { useSession } from '@/lib/session';

export const tarotHistoryKey = (uid?: string | null) => ['tarot', 'history', uid ?? 'anon'] as const;

const isSpreadTopic = (k: TarotTopic) => (TAROT_SPREAD_TOPICS as readonly TarotTopic[]).includes(k);

/** 펼침 방식으로 고르기 — 예·아니오(무료) · 양자택일 · 궁합 타로 · 켈틱 크로스 */
function SpreadList({ yesnoToday }: { yesnoToday?: string }) {
  const { data: products } = useProducts();
  return (
    <section className="mt-10 lg:col-span-8 lg:mt-6">
      <h2 className="text-lg font-semibold lg:text-[22px] lg:font-bold">{t('tarot.home.spreadsTitle')}</h2>
      <p className="mt-1 text-sm text-ink-3">{t('tarot.home.spreadsSubtitle')}</p>
      {/* 데스크톱: 펼침 방식 4가지를 2열 카드로 */}
      <ul className="mt-4 divide-y divide-line rounded-2xl border border-line bg-surface lg:grid lg:grid-cols-2 lg:gap-3 lg:divide-y-0 lg:border-0 lg:bg-transparent">
        {TAROT_SPREAD_TOPICS.map((k) => {
          const spread = TAROT_SPREADS[TAROT_TOPICS[k].spread];
          const product = spread.productId ? products?.find((p) => p.id === spread.productId) : undefined;
          const price = spread.productId ? (product ? t('tarot.home.deepPrice', { price: won(product.price) }) : '') : t('tarot.home.freeDaily');
          const done = k === 'yesno' && yesnoToday;
          return (
            <li key={k} className="lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:transition-colors lg:hover:border-line-strong">
              <Link to={done ? `/tarot/r/${yesnoToday}` : `/tarot/ask?topic=${k}`} className="flex items-center gap-3 px-4 py-4 lg:h-full lg:px-6 lg:py-5">
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="font-semibold lg:text-[17px]">{t(`tarot.spreads.${k}.name`)}</span>
                    <span className="tabular text-xs text-ink-3">{t('tarot.spreads.cardCount', { count: spread.cards })}</span>
                  </span>
                  <span className="mt-0.5 block text-sm leading-snug text-ink-2">{done ? t('tarot.home.yesnoDone') : t(`tarot.topics.${k}.title`)}</span>
                  {price && <span className="mt-1 block text-xs text-ink-3">{price}</span>}
                </span>
                <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** 타로 홈 — 오늘의 카드 · 주제 고르기 · 최근 기록 */
export function TarotHomePage() {
  const navigate = useNavigate();
  const gate = useSessionGate();
  const user = useSession((s) => s.user);
  const token = useSession((s) => s.accessToken);
  const [about, setAbout] = useState(false);
  const history = useQuery({ queryKey: tarotHistoryKey(user?.id), queryFn: api.tarotHistory, enabled: Boolean(token) });
  const today = todayKst().iso;
  const daily = history.data?.find((h) => h.spread === 'daily' && h.date === today);
  // 예·아니오 무료 횟수를 오늘 다 썼으면 새로 묻는 대신 오늘 본 카드로
  const yesnoUsed = (history.data ?? []).filter((h) => h.spread === 'yesno' && h.date === today);
  const yesnoToday = yesnoUsed.length >= TAROT_YESNO_DAILY_FREE ? yesnoUsed[0]!.id : undefined;
  const recent = (history.data ?? []).filter((h) => h.spread !== 'daily').slice(0, 3);

  return (
    <div className="min-h-page">
      <PageHeader
        title={t('tarot.meta.navLabel')}
        width="wide"
        right={
          <IconButton label={t('tarot.history.title')} onClick={() => navigate('/tarot/history')}>
            <History className="size-6" />
          </IconButton>
        }
        actions={<HeaderActions />}
      />
      <Page width="wide" className="pb-12">
        <div className="lg:hidden">
          <AskSegment />
        </div>
        {gate.failed && <SessionGateError onRetry={gate.retry} />}

        {/* 데스크톱 12칸: 소개 8 + 진행 순서 4 / 오늘의 카드 4 + 주제 격자 8 / 펼침 방식 8 + 기록·안내 4 */}
        <div className="lg:grid lg:grid-cols-12 lg:gap-6">
          <section className="pt-6 lg:col-span-8 lg:pt-2">
            <p className="text-sm font-semibold text-ink-3">{t('tarot.home.eyebrow')}</p>
            <h2 className="mt-2 whitespace-pre-line font-serif text-[26px] font-semibold leading-snug lg:text-[34px]">{t('tarot.home.title')}</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-2">{t('tarot.home.subtitle')}</p>
            {/* 타로 상담사 서 — 유료 펼침의 카드 이야기도 서가 들려준다 */}
            <CounselorIntro counselor="seo" className="mt-5" />
          </section>

          {/* 진행 순서 — 데스크톱 전용 */}
          <Card className="hidden lg:col-span-4 lg:block lg:self-end lg:p-6">
            <p className="text-sm font-semibold text-ink-3">{t('tarot.home.howItWorks.title')}</p>
            <ol className="mt-3 grid gap-2.5 text-[15px] text-ink-2">
              {(['step1', 'step2', 'step3'] as const).map((k, i) => (
                <li key={k} className="flex items-center gap-3">
                  <span className="grid size-7 place-items-center rounded-full bg-subtle text-xs font-semibold text-ink">{i + 1}</span>
                  {t(`tarot.home.howItWorks.${k}`)}
                </li>
              ))}
            </ol>
          </Card>

          <Card className="mt-6 lg:col-span-4 lg:mt-0 lg:flex lg:flex-col lg:p-8">
            <p className="text-sm font-semibold text-ink-3">{t('tarot.home.dailyCard.label')}</p>
            <div className="mt-3 flex gap-4 lg:mt-5 lg:flex-1 lg:flex-col lg:gap-5">
              {daily ? <TarotCardFace card={{ ...daily.cards[0]!, imagery: '' }} className="w-24 shrink-0 lg:w-28" /> : <TarotCardBack className="w-24 shrink-0 lg:w-28" />}
              <div className="min-w-0 lg:flex lg:flex-1 lg:flex-col">
                <p className="font-serif text-lg font-semibold lg:text-[22px]">{daily ? daily.cards[0]!.nameKo : t('tarot.home.dailyCard.title')}</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-2 lg:mt-2 lg:text-[15px]">{daily ? t('tarot.home.dailyCard.oncePerDay') : t('tarot.home.dailyCard.desc')}</p>
                <Button size="sm" className="mt-3 lg:mt-auto lg:h-14 lg:w-full lg:text-base" onClick={() => navigate(daily ? '/tarot/daily?open=1' : '/tarot/daily')}>
                  {daily ? t('tarot.home.dailyCard.viewCta') : t('tarot.home.dailyCard.cta')}
                </Button>
              </div>
            </div>
          </Card>

          <section className="mt-10 lg:col-span-8 lg:mt-0">
            <h2 className="text-lg font-semibold lg:text-[22px] lg:font-bold">{t('tarot.home.topicsTitle')}</h2>
            <p className="mt-1 text-sm text-ink-3">{t('tarot.home.topicsSubtitle')}</p>
            <ul className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-3">
              {TAROT_TOPIC_KEYS.filter((k) => !isSpreadTopic(k)).map((k) => {
                const spread = TAROT_SPREADS[TAROT_TOPICS[k].spread];
                return (
                  <li key={k}>
                    <Link to={`/tarot/ask?topic=${k}`} className="flex h-full flex-col rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-line-strong lg:min-h-36 lg:rounded-3xl lg:p-5">
                      <span className="flex items-center justify-between text-xs text-ink-3 lg:text-sm">
                        {t(`tarot.topics.${k}.label`)}
                        <span className="tabular">{t('tarot.spreads.cardCount', { count: spread.cards })}</span>
                      </span>
                      <span className="mt-1.5 font-semibold leading-snug lg:mt-3 lg:text-[17px]">{t(`tarot.topics.${k}.title`)}</span>
                    </Link>
                  </li>
                );
              })}
              {/* 데스크톱: 격자 마지막 칸에 기록 바로가기 (모바일은 머리글 아이콘) */}
              <li className="hidden lg:block">
                <Link to="/tarot/history" className="flex h-full min-h-36 flex-col rounded-3xl border border-dashed border-line-strong p-5 transition-colors hover:border-ink-3">
                  <span className="flex items-center justify-between text-sm text-ink-3">
                    <History className="size-4" aria-hidden />
                    <ChevronRight className="size-4" aria-hidden />
                  </span>
                  <span className="mt-3 text-[17px] font-semibold leading-snug">{t('tarot.history.title')}</span>
                  <span className="mt-1 text-sm leading-snug text-ink-3">{t('tarot.history.subtitle')}</span>
                </Link>
              </li>
            </ul>
            <p className="mt-3 text-xs text-ink-3">{t('tarot.home.freeNote')}</p>
          </section>

          <SpreadList yesnoToday={yesnoToday} />

          <div className="lg:col-span-4 lg:mt-6">
            {recent.length > 0 && (
              <section className="mt-10 lg:mt-0 lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold lg:font-bold">{t('tarot.home.historyLink')}</h2>
                  <Link to="/tarot/history" className="text-sm font-semibold text-gold">
                    {t('tarot.history.title')}
                  </Link>
                </div>
                <ul className="mt-3 divide-y divide-line border-y border-line lg:border-b-0">
                  {recent.map((h) => (
                    <li key={h.id}>
                      <Link to={`/tarot/r/${h.id}`} className="flex items-center gap-3 py-3">
                        <span className="flex shrink-0 -space-x-3">
                          {h.cards.slice(0, 3).map((c) => (
                            <TarotCardFace key={c.id} card={{ ...c, imagery: '' }} className="w-9 rounded-md" />
                          ))}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs text-ink-3">
                            {h.date.slice(5).replace('-', '.')} · {h.topic ? t(`tarot.topics.${h.topic}.label`) : h.spreadName}
                          </span>
                          <span className="block truncate text-[15px]">{h.question ?? t('tarot.history.item.noQuestion')}</span>
                        </span>
                        <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
  
            <button type="button" onClick={() => setAbout(true)} className="mt-8 flex w-full items-center justify-between rounded-2xl bg-subtle px-4 py-3.5 text-left text-[15px] font-medium lg:mt-4 lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:px-6 lg:py-5">
              {t('tarot.home.aboutLink')}
              <ChevronRight className="size-5 text-ink-3" aria-hidden />
            </button>
            <p className="mt-6 text-xs leading-relaxed text-ink-3 lg:mt-4 lg:px-2">{t('tarot.disclaimer.short')}</p>
          </div>
        </div>
      </Page>

      <BottomSheet open={about} onClose={() => setAbout(false)} title={t('tarot.about.title')}>
        <ul className="space-y-3 text-[15px] leading-relaxed text-ink-2">
          {(['deck', 'art', 'random', 'saju', 'review', 'ai', 'notAffiliated', 'purpose'] as const).map((k) => (
            <li key={k}>{t(`tarot.about.${k}`)}</li>
          ))}
        </ul>
      </BottomSheet>
    </div>
  );
}
