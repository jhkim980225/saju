import type { FortuneMonthDayDto, FortuneMonthDto } from '@saju/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { t } from '@/lib/copy';
import { dateA11y, monthGrid, monthKey, shiftMonth, type MonthRef } from '@/lib/taekil';
import { cx } from './ui';

type Grade = FortuneMonthDayDto['grade'];
export const FORTUNE_GRADE_ORDER: Grade[] = ['great', 'good', 'normal', 'caution', 'bad'];

/** 오늘의 운세 등급 표시 — 색만으로 구분하지 않도록 기호를 함께 쓴다(택일 달력과 같은 기호 체계) */
export const FORTUNE_GRADE_STYLE: Record<Grade, { mark: string; cell: string; swatch: string }> = {
  great: { mark: '◎', cell: 'bg-action text-on-action', swatch: 'bg-action text-on-action' },
  good: { mark: '○', cell: 'bg-subtle text-ink ring-1 ring-inset ring-gold/70', swatch: 'bg-subtle text-ink ring-1 ring-inset ring-gold/70' },
  normal: { mark: '·', cell: 'bg-surface text-ink-2 ring-1 ring-inset ring-line', swatch: 'bg-surface text-ink-2 ring-1 ring-inset ring-line' },
  caution: { mark: '△', cell: 'bg-surface text-ink-2 ring-1 ring-inset ring-danger/40', swatch: 'bg-surface text-danger ring-1 ring-inset ring-danger/40' },
  bad: { mark: '▽', cell: 'bg-subtle text-ink-3 ring-1 ring-inset ring-line-strong', swatch: 'bg-subtle text-ink-3 ring-1 ring-inset ring-line-strong' },
};

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];

/**
 * 이달의 흐름 — 한 달 달력에 날마다 등급(기호·색)과 총운 점수를 보여 준다.
 * 칸을 누르면 onSelect(그날 운세로 바꾸기). 이전·다음 달은 min~max 달 안에서만 움직인다.
 */
export function FortuneMonthCalendar({
  month,
  onMonthChange,
  min,
  max,
  data,
  loading,
  error,
  onRetry,
  today,
  selected,
  onSelect,
}: {
  month: MonthRef;
  onMonthChange: (m: MonthRef) => void;
  min: MonthRef;
  max: MonthRef;
  data?: FortuneMonthDto;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  today: string;
  selected: string;
  onSelect: (iso: string) => void;
}) {
  const canPrev = monthKey(month) > monthKey(min);
  const canNext = monthKey(month) < monthKey(max);
  const title = t('today.monthFlow.monthTitle', { year: month.year, month: month.month });
  const byDate = new Map((data && data.year === month.year && data.month === month.month ? data.days : []).map((d) => [d.date, d]));
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label={t('today.monthFlow.prev')} disabled={!canPrev} onClick={() => onMonthChange(shiftMonth(month, -1))} className="grid size-10 place-items-center rounded-full hover:bg-subtle disabled:opacity-30">
          <ChevronLeft className="size-5" aria-hidden />
        </button>
        <p className="font-semibold tabular" aria-live="polite">
          {title}
        </p>
        <button type="button" aria-label={t('today.monthFlow.next')} disabled={!canNext} onClick={() => onMonthChange(shiftMonth(month, 1))} className="grid size-10 place-items-center rounded-full hover:bg-subtle disabled:opacity-30">
          <ChevronRight className="size-5" aria-hidden />
        </button>
      </div>

      <div className="mt-2 grid grid-cols-7 text-center text-xs text-ink-3" aria-hidden>
        {WEEK.map((w, i) => (
          <span key={w} className={cx('py-1.5', i === 0 && 'text-seal/80')}>
            {w}
          </span>
        ))}
      </div>
      <div role="grid" aria-label={title} aria-busy={loading || undefined} className="space-y-1 lg:space-y-1.5">
        {monthGrid(month).map((week, wi) => (
          <div key={wi} role="row" className="grid grid-cols-7 gap-1 lg:gap-1.5">
            {week.map((iso, di) => {
              if (!iso) return <span key={di} role="gridcell" />;
              const d = byDate.get(iso);
              const st = d ? FORTUNE_GRADE_STYLE[d.grade] : undefined;
              const isToday = iso === today;
              const isSelected = iso === selected;
              return (
                <span key={iso} role="gridcell">
                  <button
                    type="button"
                    onClick={() => onSelect(iso)}
                    aria-pressed={isSelected}
                    aria-label={`${dateA11y(iso)}${isToday ? ` ${t('today.monthFlow.today')}` : ''}${d ? `, ${d.gradeLabel} ${d.score}점` : ''}`}
                    title={d?.headline}
                    className={cx(
                      'flex h-[60px] w-full flex-col items-center justify-center gap-0.5 rounded-xl leading-none transition-colors lg:h-[72px]',
                      st ? st.cell : 'bg-surface text-ink-3 ring-1 ring-inset ring-line',
                      isSelected && 'outline-2 outline-offset-1 outline-ink',
                    )}
                  >
                    <span
                      className={cx(
                        'grid size-6 place-items-center rounded-full text-[13px] font-semibold tabular lg:text-sm',
                        isToday && (d?.grade === 'great' ? 'bg-on-action text-action' : 'bg-ink text-surface'),
                      )}
                    >
                      {Number(iso.slice(8, 10))}
                    </span>
                    <span className="flex items-center gap-1 text-xs lg:text-[11px]" aria-hidden>
                      <span>{st?.mark ?? ''}</span>
                      <span className="hidden lg:inline">{d?.gradeLabel ?? ''}</span>
                    </span>
                    <span className="tabular text-[10px] opacity-80 lg:text-[11px]" aria-hidden>
                      {d ? d.score : ''}
                    </span>
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-subtle p-3 text-sm text-ink-2">
          {t('today.monthFlow.error')}
          {onRetry && (
            <button type="button" onClick={onRetry} className="font-semibold underline-offset-4 hover:underline">
              {t('today.monthFlow.retry')}
            </button>
          )}
        </p>
      )}

      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-ink-2" aria-label={t('today.monthFlow.legend')}>
        {FORTUNE_GRADE_ORDER.map((g) => (
          <li key={g} className="flex items-center gap-1.5">
            <span className={cx('grid size-5 place-items-center rounded-md text-[11px]', FORTUNE_GRADE_STYLE[g].swatch)} aria-hidden>
              {FORTUNE_GRADE_STYLE[g].mark}
            </span>
            {t(`today.monthFlow.grades.${g}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}
