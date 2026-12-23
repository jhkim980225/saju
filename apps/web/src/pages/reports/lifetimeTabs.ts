import type { ReportDto } from '@saju/shared';

/**
 * 사주분석서는 섹션이 40개 가까이 되어 한 줄로 읽기에는 너무 길다. 주제별 탭으로 나눠 한 번에 한 묶음만 보여 준다.
 * 섹션 key 로 탭을 고르고, 규칙에 없는 섹션은 바로 앞 섹션의 탭을 따른다. 인쇄(PDF)할 때는 모든 탭을 순서대로 찍는다.
 */
const LIFETIME_TABS: { id: string; label: string; match: (key: string) => boolean }[] = [
  { id: 'nature', label: '타고난 사주', match: (k) => ['personality', 'chart', 'elements', 'strength', 'yongsin', 'tenGods', 'shinsal', 'relations', 'stages'].includes(k) },
  { id: 'areas', label: '분야별 운', match: (k) => ['wealth', 'love', 'career', 'health', 'closing'].includes(k) },
  { id: 'daeun', label: '대운', match: (k) => k === 'daeun' || k.startsWith('daeun-') },
  { id: 'years', label: '연도별 운세', match: (k) => /^year\d{4}$/.test(k) || k === 'months' || k.startsWith('month-') },
];

export function groupByTab(sections: ReportDto['sections']) {
  const groups = new Map(LIFETIME_TABS.map((tab) => [tab.id, [] as ReportDto['sections']]));
  let current = LIFETIME_TABS[0]!.id;
  for (const s of sections) {
    current = LIFETIME_TABS.find((tab) => tab.match(s.key))?.id ?? current;
    groups.get(current)!.push(s);
  }
  return LIFETIME_TABS.map((tab) => ({ ...tab, sections: groups.get(tab.id)! })).filter((tab) => tab.sections.length > 0);
}

export type LifetimeTab = ReturnType<typeof groupByTab>[number];
