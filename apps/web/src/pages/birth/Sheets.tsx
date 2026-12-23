import type { ReactNode } from 'react';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/ui';
import { HOUR_RANGES } from '@/lib/birth';
import { t } from '@/lib/copy';

/** 저장 전 확인 창 — rows 가 있으면 열린다. children 자리에는 만세력 미리보기를 넣는다 */
export function ConfirmSheet({ rows, busy, onClose, onConfirm, children }: { rows: [string, string][] | null; busy: boolean; onClose: () => void; onConfirm: () => void; children?: ReactNode }) {
  return (
    <BottomSheet
      open={rows !== null}
      onClose={onClose}
      title="입력하신 내용이 맞나요?"
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" block onClick={onClose}>
            수정하기
          </Button>
          <Button block loading={busy} onClick={onConfirm}>
            맞아요
          </Button>
        </div>
      }
    >
      {rows && (
        <div className="space-y-5">
          <dl className="space-y-2.5 text-[15px]">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-ink-3">{k}</dt>
                <dd className="text-right font-semibold text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          {children}
          <p className="text-sm leading-relaxed text-ink-2">풀이와 운세가 모두 이 정보로 계산돼요. 생년월일과 태어난 시간을 한 번 더 확인해 주세요. 저장한 뒤에도 마이의 저장한 사주에서 고칠 수 있어요.</p>
        </div>
      )}
    </BottomSheet>
  );
}

/** 태어난 시간대(자시~해시) 고르기 창 — 고르면 그 시간대의 가운데 시각을 넘긴다 */
export function HourRangeSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (time: string) => void }) {
  return (
    <BottomSheet open={open} onClose={onClose} title={t('form.birthTime.rangeSheetTitle')}>
      <p className="text-sm text-ink-2">{t('form.birthTime.rangeSheetHelper')}</p>
      <ul className="mt-3 divide-y divide-line">
        {HOUR_RANGES.map((h) => (
          <li key={h.key}>
            <button type="button" className="w-full py-3.5 text-left text-[15px]" onClick={() => onPick(h.time)}>
              {t(`form.birthTime.branches.${h.key}`)}
            </button>
          </li>
        ))}
      </ul>
    </BottomSheet>
  );
}
