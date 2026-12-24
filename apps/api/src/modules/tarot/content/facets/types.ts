/**
 * 자리 맞춤 풀이에 쓰는 카드별 조각의 타입 계약.
 * 조각 파일(major.ts · wands.ts · cups.ts · swords.ts · pentacles.ts)은 TarotFacetTable 을 만족해야 한다.
 * 기존 카드 문안(content/*.ts 의 general·advice 등)과 예·아니오 기울기 표는 그대로 두고, 자리의 뜻에 맞춰 끼워 읽는 짧은 조각만 여기에 둔다.
 * 문체: docs/PLAIN_KOREAN.md — 차분한 설명체 존댓말, 단정 대신 경향, 비유·한자·'당신' 금지.
 */

/** 자리 맞춤 풀이에 쓰는 카드별 짧은 조각. 카드 id 가 키이고 정방향·역방향을 따로 쓴다 */
export interface TarotFacet {
  /** 이 카드가 가리키는 것. 명사구 12~26자, 문장 부호와 따옴표 없이 명사로 끝난다 */
  core: string;
  /** 걸림돌 자리에서 읽을 때. 한 문장 40~85자 */
  block: string;
  /** 지나온 일로 읽을 때. 과거형 한 문장 35~80자 */
  past: string;
  /** 바라는 것으로 읽을 때. 한 문장 35~80자 */
  wish: string;
  /** 관계 안에서 내가 먼저 해 볼 행동. 한 문장 40~85자 */
  bond: string;
}

/** 카드 id → 정방향·역방향 조각 */
export type TarotFacetTable = Record<string, { upright: TarotFacet; reversed: TarotFacet }>;
