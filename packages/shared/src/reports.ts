/** 리포트(유료) — 생성 요청, 본문·진행 상황·목록, 견본 */
import { z } from 'zod';
import type { SajuChart } from '@saju/core';
import { idString } from './common.js';
import type { ReadingSection } from './saju.js';

/** love · career_wealth — 프로필 하나에 대한 주제별 리포트(연애·결혼운 · 재물·직업운) */
export const REPORT_TYPES = ['lifetime', 'yearly', 'compatibility', 'love', 'career_wealth'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export const reportCreateSchema = z.object({
  type: z.enum(REPORT_TYPES),
  profileId: idString,
  partnerProfileId: idString.optional(),
  year: z.number().int().min(1900).max(2100).optional(),
});
export type ReportCreateDto = z.input<typeof reportCreateSchema>;

/**
 * 리포트 본문 상태
 * - polishing: 규칙 기반 본문을 먼저 저장해 바로 보여 주고, AI 가 뒤에서 문장을 다듬는 중(끝나면 같은 ID 의 본문이 바뀐다)
 * - ready: 최종본 (AI 로 다듬었거나, AI 를 쓰지 않는/실패한 경우 규칙 기반)
 */
export type ReportStatus = 'polishing' | 'ready';

export interface ReportDto {
  id: string;
  type: ReportType;
  title: string;
  profileId: string;
  partnerProfileId: string | null;
  year: number | null;
  sections: ReadingSection[];
  generator: 'rule' | 'ai';
  status: ReportStatus;
  /** AI 다듬기 진행 — 덩어리(약 3,500자) 단위. 다듬는 중이 아니면 null */
  progress: { done: number; total: number } | null;
  createdAt: string;
}

/**
 * GET /saju/sample-report — 평생 사주분석서 견본. 예시 사주 하나로 만든 규칙 기반 본문 전체(로그인 불필요).
 * 사기 전에 어떤 문서를 받게 되는지 보여 주려는 것이며, 실제 리포트와 같은 함수(buildSajuAnalysis)로 만든다.
 */
export interface SampleReportDto {
  title: string;
  /** 예시 사주 설명 — 어느 날 몇 시에 태어난 사람의 사주인지 */
  subject: string;
  sections: ReadingSection[];
  chart: SajuChart;
}

/** GET /reports/:id/progress — 다듬는 동안 본문 없이 진행 상황만 폴링한다 */
export type ReportProgressDto = Pick<ReportDto, 'status' | 'progress'>;

export interface ReportSummaryDto {
  id: string;
  type: ReportType;
  title: string;
  profileName: string;
  createdAt: string;
}
