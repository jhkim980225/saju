import { ScoreBar } from '@/components/ui';

const CAT_LABEL = { personality: '성격', romance: '끌림·애정', stability: '안정·생활', complement: '상호 보완' } as const;
type CompatCategory = keyof typeof CAT_LABEL;
const CATEGORIES = Object.keys(CAT_LABEL) as CompatCategory[];

/** 궁합 항목별 점수 막대 — 궁합 화면과 초대로 본 궁합 화면이 함께 쓴다 */
export function CategoryScores({ categories }: { categories: Record<CompatCategory, number> }) {
  return (
    <ul className="mt-3 space-y-3 text-left lg:mt-4 lg:space-y-4">
      {CATEGORIES.map((k) => (
        <li key={k}>
          <p className="mb-1 text-sm font-semibold">{CAT_LABEL[k]}</p>
          <ScoreBar score={categories[k]} label={CAT_LABEL[k]} />
        </li>
      ))}
    </ul>
  );
}
