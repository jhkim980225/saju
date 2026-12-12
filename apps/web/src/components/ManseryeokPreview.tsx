/**
 * 만세력 미리보기 — 사주 입력 폼에서 생년월일(과 시간)을 넣는 즉시 네 기둥(시주·일주·월주·연주)을 보여 준다.
 * 계산은 서버와 같은 엔진(@saju/core calculateSaju)으로 브라우저에서 한다. 엔진이 커서 이 파일은 필요할 때만 불러온다(lazy).
 * 시간을 모르면(또는 아직 다 입력하지 않았으면) 시주는 '-' 로 둔다.
 */
import { calculateSaju, type BirthInput, type PillarDetail } from '@saju/core';
import { useMemo } from 'react';
import { cx } from '@/components/ui';
import { ELEMENT_META } from '@/lib/format';

const ORDER = [
  ['hour', '시주'],
  ['day', '일주'],
  ['month', '월주'],
  ['year', '연주'],
] as const;

function Cell({ part, position, kind }: { part: PillarDetail['stem'] | PillarDetail['branch'] | null; position: string; kind: '천간' | '지지' }) {
  if (!part)
    return (
      <div className="flex h-16 items-center justify-center bg-subtle text-xl text-ink-3" aria-label={`${position} ${kind} 모름`}>
        -
      </div>
    );
  const m = ELEMENT_META[part.element];
  return (
    <div className={cx('flex h-16 flex-col items-center justify-center', m.cls.soft, m.cls.ink)} aria-label={`${position} ${kind} ${part.hangul}(${part.hanja}), ${m.name}`}>
      <span className="font-serif text-2xl font-semibold leading-none">{part.hanja}</span>
      <span className="mt-1 text-[11px] font-medium">
        {part.hangul} · {m.name}
      </span>
    </div>
  );
}

export function ManseryeokPreview({ input, className }: { input: BirthInput; className?: string }) {
  const chart = useMemo(() => {
    try {
      return calculateSaju(input);
    } catch {
      // 계산할 수 없는 날짜(없는 윤달 등)는 미리보기를 숨기고, 날짜 오류는 저장할 때 서버가 알려 준다
      return null;
    }
  }, [input]);
  if (!chart) return null;
  return (
    <section aria-label="만세력 미리보기" className={className}>
      <p className="mb-2 text-center text-xs font-semibold text-ink-3">만세력 미리보기</p>
      <div className="grid grid-cols-4 gap-px overflow-hidden rounded-xl border border-line bg-line text-center">
        {ORDER.map(([p, label]) => (
          <div key={p} className="bg-subtle py-1.5 text-xs font-semibold text-ink-2">
            {label}
          </div>
        ))}
        {ORDER.map(([p, label]) => (
          <Cell key={p} part={chart.pillars[p]?.stem ?? null} position={label} kind="천간" />
        ))}
        {ORDER.map(([p, label]) => (
          <Cell key={p} part={chart.pillars[p]?.branch ?? null} position={label} kind="지지" />
        ))}
      </div>
    </section>
  );
}
