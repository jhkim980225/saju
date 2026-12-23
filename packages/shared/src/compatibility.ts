/** 궁합 — 요청과 결과(초대 링크는 compatInvite.ts) */
import { z } from 'zod';
import type { CompatibilityResult, SajuChart } from '@saju/core';
import { birthInputSchema } from './birth.js';
import { idString } from './common.js';
import { COMPAT_LENSES, type CompatLens } from './profile.js';
import type { ReadingSection } from './saju.js';

export const compatibilityRequestSchema = z.object({
  profileIdA: idString.optional(),
  birthA: birthInputSchema.optional(),
  nameA: z.string().max(20).optional(),
  profileIdB: idString.optional(),
  birthB: birthInputSchema.optional(),
  nameB: z.string().max(20).optional(),
  /** 관계 유형 — 없으면 상대 사주의 관계에서 정한다(정할 수 없으면 연인·부부) */
  lens: z.enum(COMPAT_LENSES).optional(),
}).refine((v) => (v.profileIdA || v.birthA) && (v.profileIdB || v.birthB), { message: '두 사람의 정보가 모두 필요합니다.' });
export type CompatibilityRequestDto = z.input<typeof compatibilityRequestSchema>;

export interface CompatibilityDto {
  a: { name: string; dayPillar: string; zodiac: string; chart: SajuChart };
  b: { name: string; dayPillar: string; zodiac: string; chart: SajuChart };
  result: CompatibilityResult;
  gradeLabel: string;
  headline: string;
  sections: ReadingSection[];
  /** 상세 궁합(사주 궁합 리포트) 섹션이 잠겨 있는가 */
  locked: boolean;
  /** 이 풀이에 쓴 관계 유형 */
  lens: CompatLens;
}
