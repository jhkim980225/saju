/**
 * 자리 맞춤 풀이에 쓰는 카드별 조각 78장 묶음.
 * 조각 파일 다섯 개(메이저, 완드, 컵, 소드, 펜타클)를 카드 id 하나의 표로 합친다.
 */
import { CUPS_FACETS } from './cups.js';
import { MAJOR_FACETS } from './major.js';
import { PENTACLES_FACETS } from './pentacles.js';
import { SWORDS_FACETS } from './swords.js';
import type { TarotFacet, TarotFacetTable } from './types.js';
import { WANDS_FACETS } from './wands.js';

export * from './types.js';

/** 카드 id → 정방향·역방향 조각 (78장) */
export const FACETS: TarotFacetTable = { ...MAJOR_FACETS, ...WANDS_FACETS, ...CUPS_FACETS, ...SWORDS_FACETS, ...PENTACLES_FACETS };

/** 카드 한 장(id·방향)의 조각. 표에 없는 카드는 오류로 알린다(문안이 빠진 채 리딩이 나가지 않게) */
export function facetOf(cardId: string, orientation: 'upright' | 'reversed'): TarotFacet {
  const facet = FACETS[cardId]?.[orientation];
  if (!facet) throw new Error(`카드 조각이 없는 카드: ${cardId} (${orientation})`);
  return facet;
}
