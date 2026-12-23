/**
 * 기록 보관 기간과 오래된 기록 지우기(매일 08:00 KST 예약 실행 '운영 집계 정리').
 * 개인정보가 담길 수 있는 기록이 끝없이 쌓이지 않게 한다.
 */
import { and, eq, inArray, lt, sql } from 'drizzle-orm';
import { INQUIRY_RETENTION_YEARS } from '@saju/shared';
import type { Db } from '../../db/client.js';
import { attendance, cronRuns, dailyFreeChats, emailVerifications, inquiries, loginFailures, opsCounters, webhookEvents } from '../../db/schema.js';
import { DAY_MS as DAY, kstDate } from '../../lib/kst.js';
import { REQUEST_CLAIM_PROVIDER } from '../../lib/requestClaim.js';
import { DUPLICATE_EVENT_TYPE } from '../commerce/service.js';

/** 하루 집계 행 보관 기간 */
const COUNTER_RETENTION_MS = 40 * DAY;

/**
 * webhook_events 보관 기간(정리 작업 cleanup 이 지운다)
 *  - 요청 ID 선점(provider app): 같은 요청의 재전송은 몇 초~몇 분 안에 온다. 꿈풀이 결과 전체·프로필 이름이 담기므로 짧게 둔다
 *  - 광고 보상(admob, toss_ad): 거래 ID 중복 차단용. AdMob 재전송과 토스 날짜 열기(당일만 읽음)에 30일이면 충분하다
 *  - 결제 웹훅·스토어 알림·환불 표시: 재전송·늦은 환불(카드 이의 제기 등)을 막아야 하므로 180일
 *  - 중복 수신 표시(event_type DUPLICATE_EVENT, commerce): 관리자 운영 상태에서 최근 수신을 보는 데만 쓰므로 30일
 */
export const EVENT_RETENTION_MS = { request: 2 * DAY, reward: 30 * DAY, payment: 180 * DAY, duplicate: 30 * DAY } as const;
const REWARD_PROVIDERS = ['admob', 'toss_ad'];
/** 로그인 실패 집계 보관 기간 — 집계 창(15분)이 지난 행은 없는 것과 같다 */
const LOGIN_FAILURE_RETENTION_MS = DAY;
/** 출석 기록 보관 기간 — 연속 출석 판단에는 어제 행만 쓴다(modules/attendance) */
export const ATTENDANCE_RETENTION_MS = 40 * DAY;
/** 예전 '오늘의 무료 질문' 기록 보관 기간 — 2026-12-15 부터 새 행을 쓰지 않는다. 운영에 남은 행을 지우려고 정리는 그대로 둔다(db/schema.ts dailyFreeChats) */
export const DAILY_FREE_CHAT_RETENTION_MS = 7 * DAY;
/** 처리를 마친 문의 보관 기간 — 마지막으로 바뀐 때부터 3년(전자상거래법의 소비자 불만·분쟁 처리 기록). 답변 대기 문의는 지우지 않는다 */
export const INQUIRY_RETENTION_MS = INQUIRY_RETENTION_YEARS * 365 * DAY;
/** 예약 실행 기록(cron_runs) 보관 기간 — 운영 상태 화면은 30일까지만 본다 */
export const CRON_RUN_RETENTION_MS = 90 * DAY;

/**
 * 오래된 기록 지우기(매일 08:00 KST) — 하루 집계 40일, 요청 ID 선점 2일, 광고 보상 기록 30일, 결제 웹훅·스토어 알림 기록 180일,
 * 지난 로그인 실패 집계(1일), 가입 이메일 인증(인증번호·가입용 토큰이 모두 만료되고 하루 지난 행), 출석 기록 40일(연속 판단에는 어제 행만 쓴다),
 * 예전 '오늘의 무료 질문' 기록 7일(2026-12-15 부터 새로 쌓이지 않는다), 처리를 마친 문의 3년(마지막으로 바뀐 때부터), 예약 실행 기록 90일.
 * 개인정보가 담길 수 있는 기록이 끝없이 쌓이지 않게 한다
 */
export async function cleanupOldRecords(db: Db, t: number) {
  const old = (ms: number) => lt(webhookEvents.createdAt, t - ms);
  await db.batch([
    db.delete(opsCounters).where(and(sql`${opsCounters.key} like 'd:%'`, lt(opsCounters.updatedAt, t - COUNTER_RETENTION_MS))),
    db.delete(webhookEvents).where(and(eq(webhookEvents.provider, REQUEST_CLAIM_PROVIDER), old(EVENT_RETENTION_MS.request))),
    db.delete(webhookEvents).where(and(inArray(webhookEvents.provider, REWARD_PROVIDERS), old(EVENT_RETENTION_MS.reward))),
    db.delete(webhookEvents).where(and(eq(webhookEvents.eventType, DUPLICATE_EVENT_TYPE), old(EVENT_RETENTION_MS.duplicate))),
    db.delete(webhookEvents).where(
      and(sql`${webhookEvents.provider} not in (${sql.join([REQUEST_CLAIM_PROVIDER, ...REWARD_PROVIDERS].map((p) => sql`${p}`), sql`, `)})`, old(EVENT_RETENTION_MS.payment)),
    ),
    db.delete(loginFailures).where(lt(loginFailures.windowStart, t - LOGIN_FAILURE_RETENTION_MS)),
    db.delete(emailVerifications).where(sql`max(${emailVerifications.expiresAt}, coalesce(${emailVerifications.tokenExpiresAt}, 0)) < ${t - DAY}`),
    db.delete(attendance).where(lt(attendance.date, kstDate(t - ATTENDANCE_RETENTION_MS))),
    db.delete(dailyFreeChats).where(lt(dailyFreeChats.date, kstDate(t - DAILY_FREE_CHAT_RETENTION_MS))),
    db.delete(inquiries).where(and(inArray(inquiries.status, ['answered', 'closed']), lt(inquiries.updatedAt, t - INQUIRY_RETENTION_MS))),
    db.delete(cronRuns).where(lt(cronRuns.startedAt, t - CRON_RUN_RETENTION_MS)),
  ]);
}
