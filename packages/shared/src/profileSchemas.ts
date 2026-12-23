/**
 * 저장한 사주(프로필) — 생성·수정 요청과 응답.
 * 관계 상수는 zod 없이 쓰도록 profile.ts 에 따로 둔다
 */
import { z } from 'zod';
import { birthInputSchema, type BirthInputDto } from './birth.js';
import { PROFILE_RELATIONS, RELATION_LABEL_MAX, type ProfileRelation } from './profile.js';

const profileFields = {
  name: z.string().trim().min(1, '이름을 입력해 주세요.').max(20, '이름은 20자 이내로 입력해 주세요.'),
  relation: z.enum(PROFILE_RELATIONS),
  /** 관계를 '직접 입력'(other)으로 골랐을 때 적은 이름. 다른 관계면 서버가 비운다 */
  relationLabel: z.string().trim().max(RELATION_LABEL_MAX, `관계는 ${RELATION_LABEL_MAX}자 이내로 입력해 주세요.`).nullable().optional(),
  birth: birthInputSchema,
  cityName: z.string().max(40).optional(),
  isPrimary: z.boolean().optional(),
};
export const profileCreateSchema = z.object({ ...profileFields, relation: profileFields.relation.default('self') });
export type ProfileCreateDto = z.input<typeof profileCreateSchema>;
/** 수정은 보낸 필드만 바꾼다 — 기본값이 있는 생성 스키마를 partial() 하면 zod 4 는 빠진 관계에도 'self' 를 넣는다 */
export const profileUpdateSchema = z.object(profileFields).partial();
export type ProfileUpdateDto = z.input<typeof profileUpdateSchema>;

export interface ProfileDto {
  id: string;
  name: string;
  relation: ProfileRelation;
  /** 직접 입력한 관계 이름(relation 이 other 일 때만) */
  relationLabel: string | null;
  birth: Required<Pick<BirthInputDto, 'calendar' | 'year' | 'month' | 'day' | 'gender'>> & {
    isLeapMonth: boolean;
    hour: number | null;
    minute: number | null;
    timeZone: string;
    longitude: number;
    timeCorrection: 'lmt' | 'trueSolar' | 'clock';
    ziHourRule: 'nextDay' | 'midnight';
  };
  cityName: string | null;
  isPrimary: boolean;
  /** 일주 한자 (목록 표시용) */
  dayPillar: string;
  zodiac: string;
  createdAt: string;
}
