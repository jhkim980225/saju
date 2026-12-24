/** 운세 — 오늘의 운세, 이달의 흐름, 신년운세 */
import { z } from 'zod';
import type { FortuneEvaluation, FortuneScores } from '@saju/core';
import { birthInputSchema } from './birth.js';
import { idString } from './common.js';
import type { ReadingSection } from './saju.js';

export interface DailyFortuneDto {
  date: string;
  profileId: string | null;
  dayPillar: { hanja: string; hangul: string };
  evaluation: FortuneEvaluation;
  gradeLabel: string;
  headline: string;
  message: string;
  categories: { key: keyof FortuneScores; label: string; score: number; message: string }[];
  advice: string;
  lucky: { color: string; number: number; direction: string; item: string; time: string };
  /** 오늘의 한마디(공유 카드용) */
  shareText: string;
  /** 맨 위 '한눈에 보는 오늘' — 잘 풀리는 일·조심할 일·해 볼 일 */
  keyPoints?: { label: string; text: string }[];
  /** '오늘이 이런 이유' — 쉬운 말 문단 */
  why?: string[];
  /** 사주 근거(용어 포함) — '사주로 보면'으로 접어 둔다 */
  basis?: string;
  /** 오늘 들어오는 기운 — 원국 글자의 오행 수(base)에 오늘 일진 두 글자(today)를 더해 십성 다섯 묶음으로 보여 준다 */
  energy?: DailyEnergyDto;
  /** 오늘의 실천 — '1분 실천'·'오늘의 마음가짐' 같은 짧은 항목 */
  tips?: { label: string; text: string }[];
  /** 오늘 뭐 먹지 — 오늘의 행운 오행에 맞춘 점심·저녁(전통 오행 배속을 쓴 달달사주 기준) */
  meals?: { label: string; menu: string; reason: string }[];
  /** 오늘 가 보면 좋은 곳 */
  spot?: { place: string; reason: string };
  /** 오늘 도움이 되는 사람 */
  helper?: { who: string; reason: string };
  /** 마지막 한마디 — 하루를 정리하는 문단 */
  closing?: string;
}

export type TenGodGroupKey = '비겁' | '식상' | '재성' | '관성' | '인성';
export interface DailyEnergyDto {
  /** 예: '오늘은 재물 기운이 가장 크게 들어와요' */
  headline: string;
  /** 다섯 묶음(비겁·식상·재성·관성·인성 순서) */
  groups: {
    key: TenGodGroupKey;
    /** 쉬운 이름(예: '재물', '나의 힘', '표현과 활동', '일과 책임', '배움과 도움') */
    label: string;
    element: 'wood' | 'fire' | 'earth' | 'metal' | 'water';
    /** 원국에 있는 이 오행 글자 수 */
    base: number;
    /** 오늘 일진에서 더해지는 글자 수(0~2) */
    today: number;
  }[];
}

/** 이달의 흐름 — 볼 수 있는 달은 이번 달(KST) 앞뒤로 이만큼(지난달~다음 달) */
export const FORTUNE_MONTH_SPAN = 1;

/** 이달의 흐름(POST /fortune/month) — 저장한 사주(profileId, 로그인 필요) 또는 비회원 생년월일(birth) */
export const fortuneMonthRequestSchema = z
  .object({
    profileId: idString.optional(),
    birth: birthInputSchema.optional(),
    year: z.number().int().min(1900).max(2100),
    month: z.number().int().min(1).max(12),
  })
  .refine((v) => Boolean(v.profileId || v.birth), { message: '사주 정보가 필요해요.' });
export type FortuneMonthRequestDto = z.input<typeof fortuneMonthRequestSchema>;

/** 이달의 흐름 하루 칸 — 같은 날의 GET·POST /fortune/daily 와 같은 값 */
export interface FortuneMonthDayDto {
  date: string;
  score: number;
  grade: FortuneEvaluation['grade'];
  gradeLabel: string;
  headline: string;
}

export interface FortuneMonthDto {
  year: number;
  month: number;
  profileId: string | null;
  days: FortuneMonthDayDto[];
}

export const yearlyRequestSchema = z.object({
  profileId: idString,
  year: z.number().int().min(1900).max(2100),
});

export interface YearlyFortuneDto {
  year: number;
  yearPillar: { hanja: string; hangul: string };
  evaluation: FortuneEvaluation;
  headline: string;
  sections: ReadingSection[];
  months: { order: number; label: string; ganzhi: string; score: number; summary: string; locked: boolean }[];
  locked: boolean;
  /** '붉은 양의 해' 처럼 그해를 부르는 쉬운 이름 */
  yearName?: string;
  /** '좋은 해' 같은 쉬운 등급 */
  gradeLabel?: string;
  /** 맨 위 '한눈에 보는 ○○년' */
  keyPoints?: { label: string; text: string }[];
  /** 이 프로필의 평생 사주분석서 권한을 가지고 있는가. 결제 전 겹침 안내에 쓴다 */
  ownsLifetime?: boolean;
}
