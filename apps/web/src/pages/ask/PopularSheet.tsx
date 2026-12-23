import { BottomSheet } from '@/components/BottomSheet';
import { t } from '@/lib/copy';
import { POPULAR, POPULAR_GROUPS } from './suggestions';

/** '추천 질문' 시트 — 분야별 추천 질문. 누른 질문을 onPick 으로 넘긴다 */
export function PopularSheet({ open, onClose, disabled, onPick }: { open: boolean; onClose: () => void; disabled: boolean; onPick: (question: string) => void }) {
  return (
    <BottomSheet open={open} onClose={onClose} title={t('ask.popularTitle')}>
      <div className="space-y-5">
        {POPULAR_GROUPS.map((g) => (
          <section key={g} aria-label={t(`ask.popularGroup.${g}`)}>
            <h3 className="text-sm font-semibold text-ink-3">{t(`ask.popularGroup.${g}`)}</h3>
            <ul className="mt-1 divide-y divide-line">
              {POPULAR[g].map((q) => (
                <li key={q}>
                  <button
                    type="button"
                    disabled={disabled}
                    className="w-full py-3 text-left text-[15px] disabled:opacity-40"
                    onClick={() => onPick(q)}
                  >
                    {q}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </BottomSheet>
  );
}
