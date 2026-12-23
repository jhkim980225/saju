/**
 * KST(한국 표준시) 날짜 계산 — 운영 집계·관리자 화면이 같은 기준으로 날짜를 자르게 한곳에 둔다.
 * 시각은 epoch ms, 날짜는 'YYYY-MM-DD' 글이다.
 */
import { sql, type SQL } from 'drizzle-orm';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;
export const KST_OFFSET_MS = 9 * HOUR_MS;

/** 시각 → KST 날짜(YYYY-MM-DD) */
export const kstDate = (t: number) => new Date(t + KST_OFFSET_MS).toISOString().slice(0, 10);
/** KST 날짜(YYYY-MM-DD) 하루의 시작 시각(epoch ms) */
export const kstDayStart = (date: string) => Date.parse(`${date}T00:00:00Z`) - KST_OFFSET_MS;
/** 시각 → KST 시:분(HH:MM) */
export const kstClock = (t: number) => new Date(t + KST_OFFSET_MS).toISOString().slice(11, 16);

/**
 * 오늘(KST)을 포함한 최근 days 일 — 시작 시각(start, 포함)·끝 시각(end, 오늘이 끝나는 때, 제외)과 날짜 목록(오래된 날부터).
 * 관리자 통계·운영 상태·질문권·상담 화면이 같은 기간을 쓴다
 */
export function kstRecentDays(t: number, days: number) {
  const today = kstDate(t);
  const end = kstDayStart(today) + DAY_MS;
  const start = end - days * DAY_MS;
  const dates = Array.from({ length: days }, (_, i) => kstDate(start + i * DAY_MS));
  return { today, start, end, dates };
}

/** epoch ms 열의 KST 날짜(YYYY-MM-DD)를 내는 SQL 식 — 날짜별로 묶을 때 쓴다 */
export const kstDaySql = (col: AnySQLiteColumn | SQL.Aliased<number | null>) => sql<string>`strftime('%Y-%m-%d', (${col} + ${sql.raw(String(KST_OFFSET_MS))}) / 1000, 'unixepoch')`;
