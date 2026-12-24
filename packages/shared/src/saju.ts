/** 사주 — 원국 요청, 풀이 섹션 공통 포맷, 풀이 결과, 만세력 */
import { z } from 'zod';
import type { SajuChart } from '@saju/core';
import { birthInputSchema } from './birth.js';
import { idString } from './common.js';

export const chartRequestSchema = z.object({
  birth: birthInputSchema.optional(),
  profileId: idString.optional(),
  /** 풀이에서 부를 이름(비회원 입력용). profileId 로 볼 때는 프로필 이름을 쓴다 */
  name: z.string().max(20).optional(),
}).refine((v) => v.birth || v.profileId, { message: 'birth 또는 profileId 가 필요합니다.' });
export type ChartRequestDto = z.input<typeof chartRequestSchema>;

/** 해석 섹션 — 무료/유료 공통 포맷 */
export interface ReadingSection {
  key: string;
  title: string;
  /** 한 줄 요약 */
  summary: string;
  /** 본문 문단 */
  paragraphs: string[];
  /** 키워드 칩 */
  keywords?: string[];
  /** 0~100 점수(있으면 게이지 표시) */
  score?: number;
  /** 유료 잠금 여부. true 이면 paragraphs 는 lockFact 와 같은 문장 하나이거나 빈 배열이다 */
  locked?: boolean;
  /** 잠긴 섹션에서만: 이 사주(리딩)에서 계산한 사실 한 줄. 무료 원국이나 무료 화면에서 다시 셀 수 있는 값만 담는다 */
  lockFact?: string;
  /** 잠금 해제에 필요한 상품 */
  unlockProductId?: string;
  /** 바로 해 볼 수 있는 일 — 본문 뒤 목록으로 보여 준다 */
  tips?: string[];
  /** 사주 근거 한 줄(용어 포함) — 화면에서는 '사주로 보면'으로 접어 둔다 */
  basis?: string;
  /** 잠금 카드에 보여 줄 '이어서 읽을 수 있는 내용' — 없으면 화면 기본 목차 */
  toc?: string[];
  /** 리포트 맨 앞 '한눈에 보기' — 사주를 몰라도 10초 안에 알 수 있게 한 줄씩(라벨 + 내용) */
  points?: { label: string; text: string }[];
}

/**
 * 십성을 처음 보는 사람용 짧은 말 — 대운 타임라인 칸, 리포트 제목 등에 용어 대신 쓴다.
 * 키는 엔진의 십성 이름(비견~정인)이다.
 */
export const TEN_GOD_PLAIN_LABEL: Record<string, string> = {
  비견: '자립·독립',
  겁재: '경쟁·도전',
  식신: '재능·여유',
  상관: '표현·변화',
  편재: '사업·재물',
  정재: '성실·저축',
  편관: '시험·단련',
  정관: '인정·책임',
  편인: '탐구·직관',
  정인: '배움·도움',
};

/** 운의 등급을 생활어로 — 엔진 등급(great~bad) 기준 */
export const GRADE_PLAIN_LABEL: Record<'great' | 'good' | 'normal' | 'caution' | 'bad', string> = {
  great: '아주 좋음',
  good: '좋음',
  normal: '보통',
  caution: '조심',
  bad: '쉬어 갈 때',
};

export interface ReadingDto {
  chart: SajuChart;
  headline: string;
  /** 일주 별칭(예: '바위 위의 소나무') */
  dayPillarTitle: string;
  /**
   * 결과 맨 위 '한눈에 보는 나' — 사주를 몰라도 10초 안에 알 수 있게 한 줄씩.
   * basis 는 이 줄이 나온 사주 사실이고, 화면에 작은 글씨로 보여 준다.
   */
  keyPoints?: { label: string; text: string; basis?: string }[];
  /**
   * 일간과 천간합(甲己·乙庚·丙辛·丁壬·戊癸)을 이루는 천간 — 결과 화면 '서로 끌리는 상대' 그림 카드용.
   * gender 는 그림 속 인물의 성별(사용자와 반대)이다. 달달사주 자체 표현이며 배우자성 판단과는 다르다.
   */
  idealMatch?: { stemIndex: number; name: string; title: string; summary: string; gender: 'male' | 'female' };
  sections: ReadingSection[];
  generator: 'rule' | 'ai';
  disclaimer: string;
}

export interface ManseDto {
  date: string;
  lunar: { year: number; month: number; day: number; isLeapMonth: boolean } | null;
  yearPillar: string;
  monthPillar: string;
  dayPillar: string;
  solarTerms: { name: string; at: string }[];
}
