/**
 * 프로필 관계 상수 — zod 없이 가볍게 둔다.
 * 첫 화면에 들어간 입력 폼이 '@saju/shared/profile' 로 가져가도 스키마 묶음(zod)이 첫 번들에 끌려오지 않게 한다.
 * - partner(연인·배우자), family(가족)는 2026-12-13 전에 저장된 사주의 값이다. 새로 고르는 칩에는 없고, 그 값으로 저장된 사주를 고칠 때만 보인다
 * - other 는 '직접 입력' — 사용자가 적은 관계 이름을 relationLabel 에 둔다(예전 '기타'는 relationLabel 없이 저장됐다)
 */
export const PROFILE_RELATIONS = ['self', 'spouse', 'lover', 'parent', 'child', 'sibling', 'friend', 'colleague', 'other', 'partner', 'family'] as const;
export type ProfileRelation = (typeof PROFILE_RELATIONS)[number];

/** 새 사주를 저장할 때 고를 수 있는 관계(입력 화면의 칩 순서) */
export const SELECTABLE_RELATIONS = ['self', 'spouse', 'lover', 'parent', 'child', 'sibling', 'friend', 'colleague', 'other'] as const satisfies readonly ProfileRelation[];

export const RELATION_LABEL: Record<ProfileRelation, string> = {
  self: '나',
  spouse: '배우자',
  lover: '연인',
  parent: '부모',
  child: '자녀',
  sibling: '형제자매',
  friend: '친구',
  colleague: '동료',
  other: '기타',
  partner: '연인·배우자',
  family: '가족',
};

/** 직접 입력한 관계 이름의 최대 길이 */
export const RELATION_LABEL_MAX = 10;

/** 화면에 보여 줄 관계 이름 — 직접 입력한 이름이 있으면 그것을, 없으면 정해진 이름을 쓴다 */
export function relationText(p: { relation: string; relationLabel?: string | null }): string {
  if (p.relation === 'other' && p.relationLabel) return p.relationLabel;
  return RELATION_LABEL[p.relation as ProfileRelation] ?? p.relation;
}
