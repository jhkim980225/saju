import type { ReportDto } from '@saju/shared';
import { cx } from '@/components/ui';
import type { LifetimeTab } from './lifetimeTabs';

/**
 * PC 전용 오른쪽 목차. 탭이 없는 리포트는 섹션 목록(목차), 사주분석서는 주제(탭) 목록과 지금 주제의 섹션 목록이다.
 * 인쇄(PDF)에는 본문 안의 목차가 나오므로 여기서는 숨긴다.
 */
export function ReportAsideNav({ sections, lead, tabs, activeTab, onSelectTab }: { sections: ReportDto['sections']; lead: ReportDto['sections'][number] | null; tabs: LifetimeTab[] | null; activeTab?: string; onSelectTab: (id: string) => void }) {
  const link = (s: ReportDto['sections'][number]) => (
    <a href={`#sec-${s.key}`} className="block rounded-lg px-3 py-1.5 text-[15px] leading-snug text-ink-2 hover:bg-subtle hover:text-ink">
      {s.title}
    </a>
  );
  const box = 'rounded-3xl border border-line bg-surface p-5';
  return (
    <aside className="hidden lg:sticky lg:top-6 lg:block lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto print:hidden">
      {tabs ? (
        // 사주분석서: 탭 막대(사주분석서 주제)와 같은 일을 한다 — 눌러 주제를 바꾸고, 지금 주제의 섹션으로 건너뛴다
        <div className={box}>
          <h2 className="px-3 text-[17px] font-bold">목차</h2>
          <ol className="mt-3 space-y-1">
            {lead && <li>{link(lead)}</li>}
            {tabs.map((tab) => (
              <li key={tab.id}>
                <button
                  type="button"
                  aria-current={tab.id === activeTab ? 'true' : undefined}
                  onClick={() => onSelectTab(tab.id)}
                  className={cx('flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[15px] font-semibold', tab.id === activeTab ? 'bg-subtle text-ink' : 'text-ink-2 hover:bg-subtle hover:text-ink')}
                >
                  {tab.label}
                  <span className="tabular text-xs font-normal text-ink-3">{tab.sections.length}</span>
                </button>
                {tab.id === activeTab && (
                  <ol className="mb-2 ml-3 mt-1 border-l border-line pl-1">
                    {tab.sections.map((s) => (
                      <li key={s.key}>{link(s)}</li>
                    ))}
                  </ol>
                )}
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <nav aria-label="목차" className={box}>
          <h2 className="px-3 text-[17px] font-bold">목차</h2>
          <ol className="mt-3 space-y-0.5">
            {sections.map((s) => (
              <li key={s.key}>{link(s)}</li>
            ))}
          </ol>
        </nav>
      )}
    </aside>
  );
}
