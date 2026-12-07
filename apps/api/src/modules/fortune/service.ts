/**
 * 이달의 흐름 — 한 달 치 오늘의 운세를 한 번에 계산한다.
 * 새 해석 규칙을 두지 않고 날마다 buildDailyFortune(오늘의 운세와 같은 계산)을 불러 점수·등급·한 줄만 남긴다.
 */
import type { SajuChart } from '@saju/core';
import { FORTUNE_MONTH_SPAN, type FortuneMonthDto } from '@saju/shared';
import { badRequest } from '../../lib/errors.js';
import { buildDailyFortune } from '../interpretation/reading.js';

const monthIndex = (year: number, month: number) => year * 12 + (month - 1);

/** 볼 수 있는 달인지 — 오늘(KST)이 속한 달 앞뒤 FORTUNE_MONTH_SPAN 달. 벗어나면 400 */
export function assertMonthInRange(year: number, month: number, today: { year: number; month: number }): void {
  const diff = monthIndex(year, month) - monthIndex(today.year, today.month);
  if (Math.abs(diff) > FORTUNE_MONTH_SPAN) throw badRequest('이달의 흐름은 지난달부터 다음 달까지 볼 수 있어요.');
}

export function buildFortuneMonth(chart: SajuChart, year: number, month: number, profileId: string | null): FortuneMonthDto {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const days = Array.from({ length: last }, (_, i) => {
    const d = buildDailyFortune(chart, { year, month, day: i + 1 }, profileId);
    return { date: d.date, score: d.evaluation.scores.total, grade: d.evaluation.grade, gradeLabel: d.gradeLabel, headline: d.headline };
  });
  return { year, month, profileId, days };
}
