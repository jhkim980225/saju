/**
 * 웹훅·스토어 알림 이벤트 기록(webhook_events, 멱등) — 처음 받은 이벤트 기록, 다시 받은 이벤트 표시, 무효화(환불·취소)된 거래 표시 조회.
 */
import { and, count, eq, gte, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { webhookEvents } from '../../db/schema.js';
import { safeErrorText } from '../../lib/log.js';
import { DUPLICATE_EVENT_MAX, DUPLICATE_EVENT_TYPE } from './rules.js';

/**
 * 스토어·결제사가 무효화(환불·취소)한 거래 표시 — 앱이 검증하기 전에(또는 결제 완료 알림보다 먼저) 환불된 구매를 나중에 지급하지 않도록.
 * payload 를 뒤지지 않고 기본 키(provider:voided:거래 키)로 바로 찾는다
 */
export const voidedKey = (provider: string, transactionId: string) => `${provider}:voided:${transactionId}`;

export function createWebhookEventLog(db: Db) {
  const isVoided = async (provider: string, transactionId: string) => (await db.select({ id: webhookEvents.id }).from(webhookEvents).where(eq(webhookEvents.id, voidedKey(provider, transactionId)))).length > 0;

  /**
   * 이미 처리한 이벤트를 다시 받았다는 표시(DUPLICATE_EVENT) — 받은 시각·종류·결제사만 남긴다. 한 이벤트에 DUPLICATE_EVENT_MAX 줄까지.
   * 표시를 남기지 못해도(DB 오류) 웹훅 응답은 그대로 한다
   */
  const recordRedelivery = async (key: string, provider: string, type: string) => {
    try {
      const prefix = `${key}#dup:`;
      // '#dup:' 다음 글자(';')까지의 범위 — 이 이벤트의 중복 표시 행만 센다
      const [row] = await db
        .select({ n: count() })
        .from(webhookEvents)
        .where(and(gte(webhookEvents.id, prefix), sql`${webhookEvents.id} < ${`${key}#dup;`}`));
      const n = row?.n ?? 0;
      if (n >= DUPLICATE_EVENT_MAX) return;
      await db
        .insert(webhookEvents)
        .values({ id: `${prefix}${n + 1}`, provider, eventType: DUPLICATE_EVENT_TYPE, payload: { of: key, type }, processedAt: Date.now() })
        .onConflictDoNothing();
    } catch (e) {
      console.warn('[commerce] 중복 수신 기록 실패', safeErrorText(e).split('\n')[0]);
    }
  };
  /** 처리 완료된 이벤트면 true(다시 받은 것은 중복 수신으로 남긴다). 처음 보는 이벤트는 기록해 둔다 — 처리 중 오류로 끝나면 재전송 때 다시 처리 */
  const alreadyProcessed = async (key: string, provider: string, type: string, payload: unknown): Promise<boolean> => {
    const [seen] = await db.select({ processedAt: webhookEvents.processedAt }).from(webhookEvents).where(eq(webhookEvents.id, key));
    if (seen?.processedAt) {
      await recordRedelivery(key, provider, type);
      return true;
    }
    if (!seen) await db.insert(webhookEvents).values({ id: key, provider, eventType: type, payload: (payload ?? {}) as object }).onConflictDoNothing();
    return false;
  };
  const markProcessed = async (key: string) => {
    await db.update(webhookEvents).set({ processedAt: Date.now() }).where(eq(webhookEvents.id, key));
  };

  return { isVoided, alreadyProcessed, markProcessed };
}
