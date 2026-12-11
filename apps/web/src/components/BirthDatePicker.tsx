/**
 * 생년월일 달력 — 사주 입력 폼의 생년월일 칸 옆 달력 버튼으로 연다.
 * 태어난 해는 수십 년 전이라 월 단위로 넘기는 달력은 쓰기 어렵다. 그래서 연도·월은 목록에서 고르고 날짜만 달력에서 누른다.
 * 양력은 요일에 맞춘 달력, 음력은 요일이 맞지 않으므로 1~30일만 보여 준다(달마다 29·30일 여부는 입력 검증과 같이 서버가 확인한다).
 * 숫자 8자리를 직접 입력하는 방법은 그대로 둔다
 */
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BottomSheet } from '@/components/BottomSheet';
import { cx } from '@/components/ui';

const FIRST_YEAR = 1920;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
/** 값이 없을 때 처음 보여 줄 연·월 */
const DEFAULT_YEAR = 1995;

const thisYear = () => new Date(Date.now() + 9 * 3_600_000).getUTCFullYear();
const pad = (n: number, len = 2) => String(n).padStart(len, '0');

/** 'YYYYMMDD'(앞부분만 있어도 됨)에서 연·월을 읽는다. 범위를 벗어나면 기본값 */
function readYearMonth(digits: string): { year: number; month: number; day: number | null } {
  const year = Number(digits.slice(0, 4));
  const month = Number(digits.slice(4, 6));
  const day = Number(digits.slice(6, 8));
  return {
    year: digits.length >= 4 && year >= FIRST_YEAR && year <= thisYear() ? year : DEFAULT_YEAR,
    month: digits.length >= 6 && month >= 1 && month <= 12 ? month : 1,
    day: digits.length === 8 && day >= 1 && day <= 31 ? day : null,
  };
}

export function BirthDateButton({ value, calendar, onPick, className, tone = 'default' }: { value: string; calendar: 'solar' | 'lunar'; onPick: (digits: string) => void; className?: string; tone?: 'default' | 'onDark' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label="달력에서 생년월일 고르기"
        onClick={() => setOpen(true)}
        className={cx('grid size-11 place-items-center rounded-lg', tone === 'onDark' ? 'text-white/70 hover:bg-white/10' : 'text-ink-3 hover:bg-subtle', className)}
      >
        <CalendarDays className="size-5" aria-hidden />
      </button>
      <BirthDatePicker open={open} onClose={() => setOpen(false)} value={value} calendar={calendar} onPick={(d) => (onPick(d), setOpen(false))} />
    </>
  );
}

export function BirthDatePicker({ open, onClose, value, calendar, onPick }: { open: boolean; onClose: () => void; value: string; calendar: 'solar' | 'lunar'; onPick: (digits: string) => void }) {
  const initial = readYearMonth(value);
  const [year, setYear] = useState(initial.year);
  const [month, setMonth] = useState(initial.month);
  // 열 때마다 지금 입력된 값의 연·월로 맞춘다
  useEffect(() => {
    if (!open) return;
    const v = readYearMonth(value);
    setYear(v.year);
    setMonth(v.month);
  }, [open, value]);

  const selected = readYearMonth(value);
  const isSelected = (d: number) => selected.day === d && selected.year === year && selected.month === month && value.length === 8;
  const years = Array.from({ length: thisYear() - FIRST_YEAR + 1 }, (_, i) => thisYear() - i);
  const lunar = calendar === 'lunar';
  const days = lunar ? 30 : new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lead = lunar ? 0 : new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const today = new Date(Date.now() + 9 * 3_600_000);
  const isFuture = (d: number) => !lunar && Date.UTC(year, month - 1, d) > Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const step = (delta: number) => {
    const m = month + delta;
    const y = year + Math.floor((m - 1) / 12);
    if (y < FIRST_YEAR || y > thisYear()) return;
    setYear(y);
    setMonth(((m - 1 + 120) % 12) + 1);
  };
  const select = 'h-11 rounded-xl border border-line-strong bg-surface px-3 text-base text-ink outline-none focus:border-focus';

  return (
    <BottomSheet open={open} onClose={onClose} title={lunar ? '생년월일 고르기 (음력)' : '생년월일 고르기 (양력)'}>
      <div className="flex items-center gap-2">
        <button type="button" aria-label="이전 달" onClick={() => step(-1)} className="grid size-11 place-items-center rounded-lg text-ink-2 hover:bg-subtle">
          <ChevronLeft className="size-5" aria-hidden />
        </button>
        <label className="sr-only" htmlFor="birth-picker-year">
          태어난 해
        </label>
        <select id="birth-picker-year" className={cx(select, 'flex-1')} value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}년
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="birth-picker-month">
          태어난 달
        </label>
        <select id="birth-picker-month" className={cx(select, 'w-24')} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
            <option key={m} value={m}>
              {m}월
            </option>
          ))}
        </select>
        <button type="button" aria-label="다음 달" onClick={() => step(1)} className="grid size-11 place-items-center rounded-lg text-ink-2 hover:bg-subtle">
          <ChevronRight className="size-5" aria-hidden />
        </button>
      </div>

      {!lunar && (
        <div className="mt-4 grid grid-cols-7 text-center text-xs text-ink-3" aria-hidden>
          {WEEKDAYS.map((w) => (
            <span key={w} className="py-1">
              {w}
            </span>
          ))}
        </div>
      )}
      <div role="group" aria-label={`${year}년 ${month}월`} className={cx('grid grid-cols-7 gap-1', lunar ? 'mt-4' : 'mt-1')}>
        {Array.from({ length: lead }, (_, i) => (
          <span key={`lead-${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => i + 1).map((d) => (
          <button
            key={d}
            type="button"
            disabled={isFuture(d)}
            aria-pressed={isSelected(d)}
            aria-label={`${year}년 ${month}월 ${d}일`}
            onClick={() => onPick(`${year}${pad(month)}${pad(d)}`)}
            className={cx('tabular h-11 rounded-xl text-[15px] disabled:opacity-30', isSelected(d) ? 'bg-action font-semibold text-on-action' : 'hover:bg-subtle')}
          >
            {d}
          </button>
        ))}
      </div>
      {lunar && <p className="mt-3 text-xs leading-relaxed text-ink-3">음력은 요일 없이 날짜만 보여 줘요. 윤달이면 달력을 닫은 뒤 '윤달' 칸을 체크해 주세요.</p>}
    </BottomSheet>
  );
}
