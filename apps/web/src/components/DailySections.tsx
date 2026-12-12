import type { DailyFortuneDto } from '@saju/shared';
import { useId } from 'react';
import { t } from '@/lib/copy';
import { ELEMENT_META } from '@/lib/format';
import { Card, cx } from './ui';

/*
 * 오늘의 운세(/today)를 길게 읽는 섹션들 — 오늘 들어오는 기운·분야별 운·오늘의 실천·식사·장소·사람·마지막 한마디.
 * 서버가 아직 채우지 않은 선택 칸(energy·tips·meals·spot·helper·closing)은 섹션을 그리지 않는다.
 */

const CHAR_WORD: Record<number, string> = { 6: '여섯', 7: '일곱', 8: '여덟' };

/** 같은 오행 색의 빗금 — 오늘 더해지는 몫을 원국 몫과 색 진하기만이 아니라 무늬로도 구분한다 */
const stripes = (element: string) => ({ backgroundImage: `repeating-linear-gradient(135deg, var(--${element}) 0 3px, transparent 3px 6px)` });

/** 오늘 들어오는 기운 — 십성 다섯 묶음마다 원국 글자 수(진한 막대)와 오늘 일진에서 더해지는 수(빗금 막대) */
export function EnergyCard({ energy, className }: { energy: NonNullable<DailyFortuneDto['energy']>; className?: string }) {
  const titleId = useId();
  const max = Math.max(1, ...energy.groups.map((g) => g.base + g.today));
  const baseTotal = energy.groups.reduce((s, g) => s + g.base, 0);
  return (
    // 테마와 상관없이 밤하늘 남색 카드 — data-theme="dark" 로 안쪽 토큰(글자·오행 색)을 밤하늘 값으로 쓴다
    <section data-theme="dark" aria-labelledby={titleId} className={cx('night-sky rounded-2xl p-5', className)}>
      <p className="text-sm font-semibold text-gold">{t('today.sections.energyLabel')}</p>
      <h3 id={titleId} className="mt-1.5 font-serif text-xl font-semibold leading-snug text-ink">
        {energy.headline}
      </h3>
      <ul className="mt-5 space-y-3.5">
        {energy.groups.map((g) => {
          const m = ELEMENT_META[g.element];
          return (
            <li key={g.key} className="grid grid-cols-[2rem_5.5rem_minmax(0,1fr)_3.25rem] items-center gap-2.5">
              <span aria-hidden className={cx('grid size-8 place-items-center rounded-full font-serif text-[15px] font-bold', m.cls.soft, m.cls.ink)}>
                {m.hanja}
              </span>
              <span className="truncate text-sm font-semibold text-ink">{g.label}</span>
              <span
                role="img"
                aria-label={t('today.sections.energyRow', { label: g.label, element: `${m.name}(${m.hanja})`, base: g.base, today: g.today })}
                className="flex h-3 overflow-hidden rounded-full bg-subtle"
              >
                <span className={cx('h-full', m.cls.bg)} style={{ width: `${(g.base / max) * 100}%` }} />
                {g.today > 0 && <span className="h-full" style={{ width: `${(g.today / max) * 100}%`, ...stripes(g.element) }} />}
              </span>
              <span aria-hidden className="tabular text-right text-sm">
                <b className="font-semibold text-ink">{g.base}</b>
                {g.today > 0 && <span className={cx('ml-1 font-semibold', m.cls.solid)}>+{g.today}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <p aria-hidden className="mt-4 flex items-center gap-4 text-xs text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-sm bg-ink-2" />
          {t('today.sections.energyLegendBase')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-sm" style={{ backgroundImage: 'repeating-linear-gradient(135deg, var(--text-2) 0 3px, transparent 3px 6px)' }} />
          {t('today.sections.energyLegendToday')}
        </span>
      </p>
      <p className="mt-2 text-xs leading-relaxed text-ink-2">{t('today.sections.energyNote', { chars: CHAR_WORD[baseTotal] ?? String(baseTotal) })}</p>
    </section>
  );
}

/** 점수 원 — 가운데 점수와 '/ 100', 둘레는 점수만큼 채운다 */
function ScoreRing({ score, label }: { score: number; label: string }) {
  const r = 26;
  const len = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, score));
  return (
    <span role="img" aria-label={`${label} ${score}점`} className="relative grid size-16 shrink-0 place-items-center">
      <svg viewBox="0 0 64 64" className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="5" className="stroke-line" />
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="5" strokeLinecap="round" className="stroke-gold" strokeDasharray={`${(clamped / 100) * len} ${len}`} />
      </svg>
      <span aria-hidden className="relative flex flex-col items-center leading-none">
        <span className="tabular font-serif text-lg font-bold text-ink">{score}</span>
        <span className="mt-0.5 text-[10px] text-ink-3">{t('today.sections.scoreOutOf')}</span>
      </span>
    </span>
  );
}

/** 분야별 운 — 돈·연애·일·건강·공부마다 점수 원과 문장을 나란히 */
export function CategoryScores({ categories, className }: { categories: DailyFortuneDto['categories']; className?: string }) {
  return (
    <Card as="section" className={className}>
      <h3 className="font-semibold">{t('today.sections.categoriesTitle')}</h3>
      <p className="mt-1 text-sm text-ink-3">{t('today.sections.categoriesBody')}</p>
      <ul className="mt-4 space-y-2.5">
        {categories.map((c) => (
          <li key={c.key} className="flex items-center gap-4 rounded-xl bg-subtle p-3.5">
            <ScoreRing score={c.score} label={c.label} />
            <div className="min-w-0">
              <p className="text-[15px] font-semibold">{c.label}</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-2">{c.message}</p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** 오늘의 실천 — '1분 실천'·'오늘의 마음가짐' 같은 짧은 항목 */
export function TipsCard({ tips, className }: { tips: NonNullable<DailyFortuneDto['tips']>; className?: string }) {
  return (
    <Card as="section" className={className}>
      <h3 className="font-semibold">{t('today.sections.tipsTitle')}</h3>
      <dl className="mt-3 divide-y divide-line">
        {tips.map((tip) => (
          <div key={tip.label} className="py-3 first:pt-0 last:pb-0">
            <dt className="text-xs font-semibold text-gold">{tip.label}</dt>
            <dd className="mt-1 text-[15px] leading-relaxed">{tip.text}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

/** 오늘 뭐 먹지 — 점심·저녁 메뉴와 고른 이유 */
export function MealsCard({ meals, className }: { meals: NonNullable<DailyFortuneDto['meals']>; className?: string }) {
  return (
    <Card as="section" className={className}>
      <h3 className="font-semibold">{t('today.sections.mealsTitle')}</h3>
      <ul className={cx('mt-3 grid gap-2.5', meals.length > 1 && 'grid-cols-2')}>
        {meals.map((m) => (
          <li key={m.label} className="rounded-xl bg-subtle p-3.5">
            <p className="text-xs font-semibold text-ink-3">{m.label}</p>
            <p className="mt-1 font-serif text-[17px] font-semibold leading-snug">{m.menu}</p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">{m.reason}</p>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs leading-relaxed text-ink-3">{t('today.sections.mealsNote')}</p>
    </Card>
  );
}

/** 가 보면 좋은 곳·도움이 되는 사람 — 짧은 카드 두 장(하나만 있으면 한 장을 넓게) */
export function SpotHelperCards({ spot, helper, className }: { spot?: DailyFortuneDto['spot']; helper?: DailyFortuneDto['helper']; className?: string }) {
  const items = [
    spot && { key: 'spot', title: t('today.sections.spotTitle'), main: spot.place, reason: spot.reason },
    helper && { key: 'helper', title: t('today.sections.helperTitle'), main: helper.who, reason: helper.reason },
  ].filter((x): x is { key: string; title: string; main: string; reason: string } => Boolean(x));
  if (items.length === 0) return null;
  return (
    <div className={cx('grid gap-3', items.length === 2 ? 'grid-cols-2' : 'grid-cols-1', className)}>
      {items.map((it) => (
        <Card key={it.key} as="section" className="p-4">
          <h3 className="text-xs font-semibold text-gold">{it.title}</h3>
          <p className="mt-1.5 font-serif text-[17px] font-semibold leading-snug">{it.main}</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">{it.reason}</p>
        </Card>
      ))}
    </div>
  );
}

/** 마지막 한마디 — 한지색 카드 하나로 하루를 정리한다(테마와 상관없이 같은 색) */
export function ClosingCard({ text, className }: { text: string; className?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cx('rounded-2xl bg-[#f6efdf] p-5 text-[#1b1d33]', className)}>
      <h3 id={id} className="text-sm font-semibold text-[#8a6a2f]">
        {t('today.sections.closingTitle')}
      </h3>
      <p className="mt-2 font-serif text-[17px] leading-[1.75]">{text}</p>
    </section>
  );
}
