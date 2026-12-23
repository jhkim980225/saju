/**
 * 결제사 웹훅 처리 — 가상계좌 입금·결제 완료(그로블의 유일한 확정 경로)·취소·환불 알림을 주문에 반영한다.
 * 지급·회수는 core.ts 의 settle / revokeAndNotify 를 쓰고, 이벤트 ID 로 멱등 처리한다(webhookEvents.ts).
 */
import { and, eq, inArray } from 'drizzle-orm';
import type { AppConfig } from '../../config/env.js';
import { isUniqueViolation } from '../../db/client.js';
import { orders, products, webhookEvents, type Order } from '../../db/schema.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { newOrderId } from '../../lib/ids.js';
import type { OpsService } from '../ops/service.js';
import type { CommerceCore } from './core.js';
import type { Gateways } from './providers/index.js';
import { DUPLICATE_PAYMENT_TYPE, isRepeatable } from './rules.js';
import { voidedKey } from './webhookEvents.js';

export function createWebhookHandlers(core: CommerceCore, config: AppConfig, gateways: Gateways, ops?: OpsService) {
  const { db, alert, settle, revokeAndNotify } = core;
  const { ownsAllGrants } = core.entitlements;
  const { alreadyProcessed, markProcessed, isVoided } = core.events;

  /**
   * 지급하지 않은 결제(중복 결제·이미 가진 콘텐츠) 기록 + 운영 알림 — 그로블은 환불 API 가 없어 운영자가 판매자 화면에서 환불한다.
   * 결제 키마다 한 번만 기록·알림한다
   */
  const recordUnfulfilled = async (providerId: string, order: Order, event: { id: string; paymentKey?: string | null; amount?: number | null }, reason: 'DUPLICATE_PAYMENT' | 'ALREADY_OWNED') => {
    if (!event.paymentKey) return;
    const inserted = await db
      .insert(webhookEvents)
      .values({ id: `${providerId}:duplicate:${event.paymentKey}`, provider: providerId, eventType: DUPLICATE_PAYMENT_TYPE, payload: { event: event.id, orderId: order.id, amount: event.amount ?? null, reason }, processedAt: Date.now() })
      .onConflictDoNothing()
      .returning({ id: webhookEvents.id });
    if (inserted.length === 0) return;
    const why = reason === 'ALREADY_OWNED' ? '이미 가진 콘텐츠를 다시 결제' : '이미 처리된 주문에 결제가 한 번 더 들어옴';
    await alert(`⚠️ 환불 필요 — ${why}. 지급하지 않았어요. 결제사 ${providerId}, 주문 ${order.id}, 결제 ${event.paymentKey}, ${event.amount ?? '?'}원`);
  };
  /**
   * 질문권 팩을 같은 결제창 링크(같은 ref)로 한 번 더 결제한 경우 — 환불 대신 그 결제를 새 주문으로 지급한다.
   * 새 주문에 결제 키를 먼저 붙여 두므로(유니크) 같은 결제의 알림이 여러 번 와도 지급은 한 번이다
   */
  const settleRepeat = async (providerId: string, original: Order, event: { paymentKey: string; amount: number }) => {
    const id = newOrderId();
    try {
      await db.insert(orders).values({
        id,
        userId: original.userId,
        productId: original.productId,
        orderName: original.orderName,
        amount: event.amount,
        status: 'pending',
        provider: providerId,
        providerPaymentKey: event.paymentKey,
        metadata: { ...((original.metadata ?? {}) as object), repeatOf: original.id },
      });
    } catch (e) {
      if (isUniqueViolation(e)) return; // 이 결제는 이미 새 주문으로 처리했다
      throw e;
    }
    const [repeat] = await db.select().from(orders).where(eq(orders.id, id));
    const settled = await settle(repeat!, { paymentKey: event.paymentKey, method: null, paidAt: Date.now() }, 'web');
    if (!settled.ok && settled.reason === 'VOIDED') {
      await db.update(orders).set({ status: 'refunded', canceledAt: Date.now(), failureReason: 'REFUNDED_BEFORE_PAID', updatedAt: Date.now() }).where(and(eq(orders.id, id), eq(orders.status, 'pending')));
    }
    console.warn(`[commerce] 같은 결제창으로 한 번 더 결제한 질문권 팩 — 새 주문으로 지급 (${providerId} 원주문=${original.id} 새 주문=${id} key=${event.paymentKey})`);
  };

  return {
    /** 결제사 웹훅 처리 (가상계좌 입금, 결제 취소 등 비동기 상태 변경) */
    async handleWebhook(providerId: string, headers: Record<string, string | string[] | undefined>, rawBody: string) {
      const gateway = gateways.byId[providerId as keyof Gateways['byId']];
      // 설정하지 않은 결제사 경로는 검증·집계 전에 막는다 — 가짜 요청이 D1 쓰기와 운영 알림을 만들지 않게
      if (!gateway || (providerId === 'mock' && config.isProd) || !gateway.isConfigured()) throw notFound('알 수 없는 결제사예요.');
      const event = await gateway.parseWebhook({ headers, rawBody });
      if (!event) {
        await ops?.webhookRejected(providerId);
        throw badRequest('웹훅 검증에 실패했어요.');
      }
      const eventKey = `${providerId}:${event.id}`;
      if (await alreadyProcessed(eventKey, providerId, event.type, event.raw)) return { duplicate: true };
      const found = event.orderId
        ? (await db.select().from(orders).where(eq(orders.id, event.orderId)))[0]
        : event.paymentKey
          ? // 우리 주문 ID 없이 결제사 결제 키만 오는 알림(그로블 payment.refunded) — 완료 때 저장한 키로 찾는다
            (await db.select().from(orders).where(and(eq(orders.provider, providerId), eq(orders.providerPaymentKey, event.paymentKey))))[0]
          : undefined;
      // 다른 결제사로 생성된 주문은 이 웹훅으로 상태를 바꿀 수 없다(목업·타 PG 웹훅 위조 방지)
      const order = found && found.provider === providerId ? found : undefined;
      if (!order && event.status === 'paid') {
        // ref 없이 결제 링크로 바로 산 경우 등 — 운영자가 결제사 화면에서 확인해 처리한다.
        // (우리 주문이 없는 환불 알림은 같은 계정을 쓰는 다른 서비스의 것일 수 있어 경고하지 않는다)
        console.warn(`[commerce] 주문을 찾지 못한 결제 웹훅 (${providerId} ${event.type} order=${event.orderId ?? '-'} key=${event.paymentKey ?? '-'})`);
      }
      const voids = event.status === 'canceled' || event.status === 'refunded';
      if (voids && !event.partial && event.paymentKey && order?.status !== 'paid') {
        // 결제 완료 알림보다 먼저 온 전액 환불·취소 — 주문을 찾지 못했거나 아직 지급 전이다.
        // 나중에 같은 결제(결제 키)의 완료 알림이 와도 지급하지 않도록 표시해 둔다(인앱결제 voidedKey 와 같은 장치)
        await db
          .insert(webhookEvents)
          .values({ id: voidedKey(providerId, event.paymentKey), provider: providerId, eventType: 'VOIDED', payload: { event: event.id, type: event.type }, processedAt: Date.now() })
          .onConflictDoNothing();
        // 완료 알림이 동시에 처리돼 표시 직전에 지급까지 끝났을 수 있다 — 그러면 지금 회수한다(지급 쪽은 표시를 보면 지급하지 않는다)
        const [settledMeanwhile] = await db.select().from(orders).where(and(eq(orders.provider, providerId), eq(orders.providerPaymentKey, event.paymentKey)));
        if (settledMeanwhile?.status === 'paid') {
          await revokeAndNotify(settledMeanwhile, event.status === 'refunded' ? 'refunded' : 'canceled', `웹훅(${event.type})`);
        }
      }
      if (order && voids && order.status === 'paid') {
        if (event.partial) {
          // 부분 환불(질문권 팩 미사용분 등) — 얼마나 회수할지는 운영자가 정한다. 기록만 남긴다
          console.warn(`[commerce] 부분 환불 웹훅 — 자동 회수하지 않음 (${providerId} order=${order.id} amount=${event.amount ?? '-'})`);
          // 운영 알림 + 하루 요약의 부분 환불 건수·금액(ops.partialRefund)
          if (ops) await ops.partialRefund({ productName: order.orderName, amount: event.amount ?? null, provider: providerId, orderId: order.id });
          else await alert(`↩️ 부분 환불 · ${order.orderName} 중 ${event.amount ?? '?'}원 · ${providerId} · 자동으로 회수하지 않았어요. 회수할 질문권을 확인해 주세요 · 주문 ${order.id}`);
        } else {
          // 결제사 관리자 화면 등에서 취소·환불된 경우에도 지급분을 회수한다
          await revokeAndNotify(order, event.status === 'refunded' ? 'refunded' : 'canceled', `웹훅(${event.type})`);
        }
      } else if (order && event.status === 'paid' && order.status !== 'pending' && order.status !== 'failed') {
        // 이미 지급(또는 환불)된 주문에 결제 완료 알림 — 같은 결제의 재전송이면 할 일이 없다.
        // 결제 키가 다르면 같은 결제창 링크(같은 ref)로 한 번 더 결제한 것이다 — 두 번 지급하지 않고, 운영자가 그 결제를 환불하도록 남긴다
        if (event.paymentKey && event.paymentKey !== order.providerPaymentKey) {
          const [product] = await db.select().from(products).where(eq(products.id, order.productId));
          const expectedRef = gateway.productRef?.(order.productId);
          const sameCheckout = event.amount === order.amount && (expectedRef === undefined || event.productRef === expectedRef);
          if (product && isRepeatable(product) && sameCheckout && event.amount !== null && event.amount !== undefined) {
            await settleRepeat(providerId, order, { paymentKey: event.paymentKey, amount: event.amount });
          } else {
            await recordUnfulfilled(providerId, order, event, 'DUPLICATE_PAYMENT');
          }
        }
      } else if (order && event.status === 'paid' && (order.status === 'pending' || order.status === 'failed')) {
        // 승인 응답 유실 등으로 지급되지 않은 결제를 복구(그로블은 이것이 유일한 확정 경로)
        // — 결제사가 확인한 금액과 상품(결제창)이 주문과 같고, 이 결제의 환불·취소 알림이 먼저 오지 않았을 때만
        if (event.paymentKey && (await isVoided(providerId, event.paymentKey))) {
          // 알림 순서가 뒤바뀐 경우(그로블은 순서를 보장하지 않는다) — 이미 환불된 결제라 지급하지 않고 환불로 닫는다
          await db
            .update(orders)
            .set({ status: 'refunded', canceledAt: Date.now(), failureReason: 'REFUNDED_BEFORE_PAID', providerPaymentKey: event.paymentKey, updatedAt: Date.now() })
            .where(and(eq(orders.id, order.id), inArray(orders.status, ['pending', 'failed'])));
          console.warn(`[commerce] 환불·취소 알림이 먼저 온 결제라 지급하지 않음 (${providerId} order=${order.id} key=${event.paymentKey})`);
          await markProcessed(eventKey);
          return { duplicate: false };
        }
        const expectedRef = gateway.productRef?.(order.productId);
        const mismatch =
          event.amount !== order.amount
            ? `WEBHOOK_AMOUNT_MISMATCH: ${event.amount ?? 'unknown'} != ${order.amount}`
            : expectedRef !== undefined && event.productRef !== expectedRef
              ? `WEBHOOK_PRODUCT_MISMATCH: ${event.productRef ?? 'unknown'} != ${expectedRef ?? 'unlinked'}`
              : null;
        if (mismatch) {
          if (event.paymentKey) await gateway.cancel({ paymentKey: event.paymentKey, reason: '결제 금액·상품 불일치' }).catch(() => undefined);
          // 결제사 결제 키를 남겨 둔다 — 자동 취소가 안 되는 결제사(그로블)는 운영자가 이 키로 찾아 환불한다
          await db
            .update(orders)
            .set({ status: 'failed', failureReason: mismatch, providerPaymentKey: event.paymentKey ?? order.providerPaymentKey, updatedAt: Date.now() })
            .where(and(eq(orders.id, order.id), inArray(orders.status, ['pending', 'failed'])));
          await alert(`⚠️ 환불 필요 — 결제 금액·상품이 주문과 달라 지급하지 않았어요. 결제사 ${providerId}, 주문 ${order.id}, 결제 ${event.paymentKey ?? '-'}, ${mismatch}`);
          await markProcessed(eventKey);
          return { duplicate: false };
        }
        const [orderProduct] = await db.select().from(products).where(eq(products.id, order.productId));
        if (orderProduct && (await ownsAllGrants(order.userId, orderProduct, order.metadata))) {
          // 다른 주문으로 이미 받은 콘텐츠다(두 주문을 각각 결제) — 지급할 것이 없으니 실패로 닫고 환불 대상으로 남긴다
          await db
            .update(orders)
            .set({ status: 'failed', failureReason: 'ALREADY_OWNED', providerPaymentKey: event.paymentKey ?? order.providerPaymentKey, updatedAt: Date.now() })
            .where(and(eq(orders.id, order.id), inArray(orders.status, ['pending', 'failed'])));
          await recordUnfulfilled(providerId, order, event, 'ALREADY_OWNED');
          await markProcessed(eventKey);
          return { duplicate: false };
        }
        const settled = await settle(order, { paymentKey: event.paymentKey, method: null, paidAt: Date.now() }, 'web');
        if (!settled.ok && settled.reason === 'VOIDED') {
          await db
            .update(orders)
            .set({ status: 'refunded', canceledAt: Date.now(), failureReason: 'REFUNDED_BEFORE_PAID', providerPaymentKey: event.paymentKey, updatedAt: Date.now() })
            .where(and(eq(orders.id, order.id), inArray(orders.status, ['pending', 'failed'])));
          console.warn(`[commerce] 환불·취소 알림이 먼저 처리된 결제라 지급하지 않음 (${providerId} order=${order.id} key=${event.paymentKey})`);
        }
        if (!settled.ok && settled.reason === 'PER_USER_LIMIT') {
          // 상태 규칙은 웹 승인과 같다: 결제사에서 취소했으면 canceled, 취소하지 못했으면(그로블은 취소 API 가 없다) failed.
          // 결제 키와 사유를 남겨 운영자가 환불할 수 있게 한다
          const canceled = event.paymentKey
            ? await gateway
                .cancel({ paymentKey: event.paymentKey, reason: '계정당 구매 한도 초과' })
                .then(() => true)
                .catch(() => false)
            : false;
          await db
            .update(orders)
            .set({ status: canceled ? 'canceled' : 'failed', canceledAt: canceled ? Date.now() : null, failureReason: 'PER_USER_LIMIT', providerPaymentKey: event.paymentKey ?? order.providerPaymentKey, updatedAt: Date.now() })
            .where(and(eq(orders.id, order.id), inArray(orders.status, ['pending', 'failed'])));
          if (!canceled) await alert(`⚠️ 환불 필요 — 계정당 구매 한도를 넘은 결제라 지급하지 않았어요. 결제사 ${providerId}, 주문 ${order.id}, 결제 ${event.paymentKey ?? '-'}`);
        }
      }
      await markProcessed(eventKey);
      return { duplicate: false };
    },
  };
}
