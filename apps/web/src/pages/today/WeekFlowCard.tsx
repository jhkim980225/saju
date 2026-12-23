import type { FortuneMonthDto } from '@saju/shared';
import { Card, cx } from '@/components/ui';
import { t } from '@/lib/copy';
import { isoDate } from '@/lib/format';

const WEEK = ['월', '화', '수', '목', '금', '토', '일'];

/** 오늘이 든 주의 월~일 날짜(YYYY-MM-DD) */
export function weekDates(todayIso: string): string[] {
  const [y, m, d] = todayIso.split('-').map(Number) as [number, number, number];
  const base = new Date(y, m - 1, d);
  const dow = (base.getDay() + 6) % 7; // 월=0
  return Array.from({ length: 7 }, (_, i) => isoDate(new Date(y, m - 1, d - dow + i)));
}

/** 이번 주 흐름 — 요일마다 총운 점수를 원 크기로 보여 주고, 누르면 그날의 운세로 바꾼다 */
export function WeekFlowCard({ dates, days, selected, today, onSelect }: { dates: string[]; days: Map<string, FortuneMonthDto['days'][number]>; selected: string; today: string; onSelect: (iso: string) => void }) {
  return (
    <Card className="mt-6 lg:p-8">
      <h3 className="font-semibold lg:text-xl lg:font-bold">{t('today.weekFlowTitle')}</h3>
      <p className="mt-1 text-sm text-ink-3">원이 클수록 총운 점수가 높은 날이에요. 요일을 누르면 그날의 운세를 볼 수 있어요.</p>
      <ol className="mt-4 grid grid-cols-7 gap-1 text-center">
        {dates.map((iso, i) => {
          const w = days.get(iso);
          const score = w?.score ?? 0;
          return (
            <li key={iso}>
              <button type="button" onClick={() => onSelect(iso)} className={cx('flex w-full flex-col items-center gap-1.5 rounded-xl py-2', iso === selected && 'bg-subtle')} aria-label={`${WEEK[i]}요일 ${score}점`}>
                <span className={cx('text-xs', iso === today ? 'font-bold text-ink' : 'text-ink-3')}>{WEEK[i]}</span>
                <span className="relative grid size-7 place-items-center">
                  <span className="absolute inset-0 rounded-full border border-line-strong" />
                  <span className="rounded-full bg-action transition-all" style={{ width: `${Math.max(6, (score / 100) * 28)}px`, height: `${Math.max(6, (score / 100) * 28)}px`, opacity: w ? 1 : 0.15 }} />
                </span>
                <span className="tabular text-[11px] text-ink-3">{w ? score : ''}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
