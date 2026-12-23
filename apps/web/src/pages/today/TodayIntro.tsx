/**
 * PC 오늘 화면 — 사주 입력 전. 남색 배너 안에서 바로 입력(BirthForm banner: 저장 후 이 화면으로 돌아온다)하고,
 * 옆에 오늘의 일진, 아래에 띠별 오늘의 운세 12개와 타로·신년운세·꿈해몽 입구를 둔다.
 * 일진은 만세력(GET /saju/manse), 띠별 운세는 GET /zodiac, 가격은 상품 목록에서 온다.
 */
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { ToneBadge } from '@/components/FreeFortune';
import { MoonEmblem } from '@/components/Seal';
import { Spinner, cx } from '@/components/ui';
import { useProducts } from '@/hooks/queries';
import { api } from '@/lib/api';
import { t } from '@/lib/copy';
import { targetFortuneYear, todayKst, won } from '@/lib/format';
import { zodiacPath } from '@/lib/freeFortune';
import { ganzhiKo } from '@/lib/ganzhi';
import { IS_TOSS } from '@/lib/platform';
import { BirthForm } from '../BirthFormPage';

/** 다음 절기 시각(KST) — '12월 7일 11:52' */
function termAt(at: string): string {
  const k = new Date(Date.parse(at) + 9 * 3_600_000);
  return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 ${String(k.getUTCHours()).padStart(2, '0')}:${String(k.getUTCMinutes()).padStart(2, '0')}`;
}

/** 꿈해몽 사전의 많이 찾는 꿈 — 사전 데이터는 꿈해몽 화면에서만 불러오므로 낱말(주소)만 둔다 */
const DREAM_PICKS = ['뱀', '돼지', '이빨', '물', '돈', '아기', '호랑이', '불'];

export function TodayIntro({ onDetail }: { onDetail: () => void }) {
  const today = todayKst();
  const manse = useQuery({ queryKey: ['manse', today.iso], queryFn: () => api.manse(today.iso), staleTime: 60 * 60_000 });
  const zodiac = useQuery({ queryKey: ['zodiac', 'overview', 'today', today.iso], queryFn: () => api.zodiacOverview('today', today.iso), staleTime: 10 * 60_000 });
  const { data: products } = useProducts();
  const year = targetFortuneYear();
  const yearly = products?.find((p) => p.id === `report_newyear_${year}`);
  const m = manse.data;
  const nextTerm = m?.solarTerms.find((s) => Date.parse(s.at) > Date.now());
  const cardCls = 'rounded-[1.75rem] border border-line bg-surface p-7';

  return (
    <div className="animate-fade pb-4">
      <header className="flex flex-wrap items-end justify-between gap-4 pt-10">
        <div>
          <p className="text-[15px] text-ink-3">
            {today.year}년 {today.month}월 {today.day}일 {today.weekday}
          </p>
          <h1 className="mt-1.5 font-serif text-[34px] font-bold tracking-tight">{t('today.pc.introTitle')}</h1>
        </div>
        {m && (
          <p className="inline-flex items-center gap-2.5 rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink-2">
            <strong className="font-serif text-base text-ink">{m.dayPillar}</strong>
            {t('today.dayPillar', { ganji: ganzhiKo(m.dayPillar) })}
            {nextTerm && (
              <>
                <span className="text-line-strong" aria-hidden>
                  |
                </span>
                {t('today.pc.nextTerm')} {nextTerm.name} · {termAt(nextTerm.at).split(' ').slice(0, 2).join(' ')}
              </>
            )}
          </p>
        )}
      </header>

      <section className="mt-8 grid grid-cols-12 gap-6">
        {/* 늘 남색 배너 — data-theme="dark" 로 안쪽 토큰(입력칸·버튼·글자색)을 밤하늘 값으로 쓴다 */}
        <div data-theme="dark" className="night-sky relative col-span-12 flex min-h-[340px] flex-col gap-6 overflow-hidden rounded-[1.75rem] px-11 py-10 xl:col-span-8">
          <MoonEmblem className="pointer-events-none absolute -right-10 -top-8 w-[320px] opacity-90" />
          <div className="relative max-w-[460px]">
            <p className="text-sm font-semibold text-gold">{t('today.noProfileTitle')}</p>
            <h2 className="mt-2.5 font-serif text-[32px] font-bold leading-[1.35] text-ink">
              {t('today.pc.bannerTitle')
                .split('\n')
                .map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))}
            </h2>
            <p className="mt-2.5 text-base leading-relaxed text-ink-2">{t('today.noProfileBody')}</p>
          </div>
          <div className="relative">
            <BirthForm variant="banner" mode="create" next="/today" initialRelation="self" />
          </div>
          <p className="relative -mt-2 text-sm text-ink-2">
            {t('today.pc.bannerDetail')}{' '}
            <button type="button" onClick={onDetail} className="inline-flex items-center font-semibold text-ink underline-offset-4 hover:underline">
              {t('today.noProfileCta')}
              <ChevronRight className="size-4 text-gold" aria-hidden />
            </button>
          </p>
        </div>

        <div className={cx(cardCls, 'col-span-12 flex flex-col gap-4 lg:p-8 xl:col-span-4')}>
          <p className="text-sm font-semibold text-gold">{t('today.pc.iljinLabel')}</p>
          {m ? (
            <>
              <p className="flex items-baseline gap-3">
                <span className="font-serif text-[56px] font-bold leading-none">{m.dayPillar}</span>
                <span className="text-lg font-semibold">{t('today.dayPillar', { ganji: ganzhiKo(m.dayPillar) })}</span>
              </p>
              <p className="text-[15px] leading-relaxed text-ink-2">{t('today.pc.iljinBody')}</p>
              <dl className="mt-auto grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 border-t border-line pt-4 text-sm">
                <dt className="text-ink-3">{t('today.pc.yearPillar')}</dt>
                <dd className="font-semibold">
                  {m.yearPillar} {ganzhiKo(m.yearPillar)}년
                </dd>
                <dt className="text-ink-3">{t('today.pc.monthPillar')}</dt>
                <dd className="font-semibold">
                  {m.monthPillar} {ganzhiKo(m.monthPillar)}월
                </dd>
                {nextTerm && (
                  <>
                    <dt className="text-ink-3">{t('today.pc.nextTerm')}</dt>
                    <dd className="font-semibold">
                      {nextTerm.name} · {termAt(nextTerm.at)}
                    </dd>
                  </>
                )}
              </dl>
              <p className="text-xs leading-relaxed text-ink-3">{t('today.pc.pillarNote')}</p>
            </>
          ) : manse.isError ? (
            <Link to="/manse" className="text-[15px] font-semibold underline-offset-4 hover:underline">
              만세력
            </Link>
          ) : (
            <Spinner />
          )}
        </div>
      </section>

      <section className="mt-10" aria-labelledby="today-zodiac">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="today-zodiac" className="text-[22px] font-bold">
            {t('today.pc.zodiacTitle')}
          </h2>
          <Link to="/zodiac" className="inline-flex items-center text-sm font-semibold text-ink-2 hover:text-ink">
            {t('today.pc.zodiacAll')}
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>
        {zodiac.isLoading && <Spinner />}
        {zodiac.data && (
          <ul className="mt-4 grid grid-cols-4 gap-3 xl:grid-cols-6">
            {zodiac.data.items.map((it) => (
              <li key={it.animal.slug}>
                <Link to={zodiacPath(it.animal.slug)} className="flex h-full min-h-[150px] flex-col gap-2.5 rounded-[1.25rem] border border-line bg-surface p-[18px] transition-colors hover:border-line-strong">
                  <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                    <span className="flex items-baseline gap-1.5">
                      <span className="font-serif text-2xl font-bold" aria-hidden>
                        {it.animal.hanja}
                      </span>
                      <span className="text-sm font-semibold">{it.animal.name}띠</span>
                    </span>
                    <ToneBadge tone={it.tone} label={it.toneLabel} />
                  </span>
                  <span className="text-sm leading-relaxed text-ink-2">{it.headline}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {zodiac.isError && (
          <Link to="/zodiac" className="mt-4 block rounded-[1.25rem] border border-line bg-surface p-5 font-semibold">
            {t('today.pc.zodiacAll')}
          </Link>
        )}
      </section>

      <section className={cx('mt-10 grid gap-6', IS_TOSS ? 'grid-cols-2' : 'grid-cols-3')}>
        {!IS_TOSS && (
          <div className={cx(cardCls, 'flex items-center gap-5')}>
            <img src="/tarot/back.webp" alt="" width={96} height={160} className="h-40 w-24 shrink-0 rounded-[10px] object-cover shadow-lg" />
            <div className="flex min-w-0 flex-col gap-2.5">
              <h3 className="text-[19px] font-bold">{t('today.pc.tarotTitle')}</h3>
              <p className="text-sm leading-relaxed text-ink-2">{t('today.pc.tarotBody')}</p>
              <Link to="/tarot/daily" className="inline-flex h-11 items-center self-start rounded-full bg-action px-[18px] text-sm font-semibold text-on-action">
                {t('today.pc.tarotCta')}
              </Link>
            </div>
          </div>
        )}
        <div className={cx(cardCls, 'flex flex-col gap-2.5')}>
          <p className="text-[13px] font-semibold text-gold">{t('today.pc.yearlyLabel')}</p>
          <h3 className="text-[19px] font-bold">
            {year} {t('today.pc.yearlyLabel')}
          </h3>
          <p className="text-sm leading-relaxed text-ink-2">{t('today.pc.yearlyBody', { year })}</p>
          <div className="mt-auto flex items-center justify-between gap-3 pt-2">
            {yearly ? <strong className="tabular text-lg">{won(yearly.price)}</strong> : <span />}
            <Link to="/yearly" className="inline-flex items-center text-sm font-semibold text-gold">
              {t('today.pc.yearlyCta')}
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          </div>
        </div>
        <div className={cx(cardCls, 'flex flex-col gap-3')}>
          <p className="text-[13px] font-semibold text-gold">{t('today.pc.dreamLabel')}</p>
          <h3 className="text-[19px] font-bold">{t('today.pc.dreamTitle')}</h3>
          <ul className="flex flex-wrap gap-2">
            {DREAM_PICKS.map((w) => (
              <li key={w}>
                <Link to={`/dream/${w}`} className="inline-flex h-9 items-center rounded-full bg-subtle px-3.5 text-sm hover:text-gold">
                  {w}
                </Link>
              </li>
            ))}
          </ul>
          <Link to="/dream" className="mt-auto inline-flex items-center pt-1 text-sm font-semibold text-ink-2 hover:text-ink">
            {t('today.pc.dreamAll')}
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>
      </section>

      <footer className="mt-10 border-t border-line pt-6 text-[13px] leading-relaxed text-ink-3">
        <p>{t('disclaimer.standard')}</p>
      </footer>
    </div>
  );
}
