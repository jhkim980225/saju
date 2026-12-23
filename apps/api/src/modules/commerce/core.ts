/**
 * 커머스 코어 — 주문·상품 조회, 대상(프로필·리딩) 확인, 결제 확정 + 지급(settle), 지급분 회수(revoke)·환불 철회(restore).
 * 웹 결제(service.ts)·결제사 웹훅(webhooks.ts)·앱 인앱결제(storeIap.ts)·토스 인앱 결제(tossIap.ts)가 모두 여기의 같은 지급·회수 흐름을 쓴다.
 */
import { and, count, eq, inArray, sql } from 'drizzle-orm';
import type { OrderDto, PaymentProvider, RefundReason } from '@saju/shared';
import type { AppConfig } from '../../config/env.js';
import { atomic, type Unit } from '../../db/atomic.js';
import type { Db } from '../../db/client.js';
import { creditLedger, orders, products, profiles, users, webhookEvents, type Order, type Product } from '../../db/schema.js';
import { createOpsAlert } from '../../lib/alert.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { safeErrorText } from '../../lib/log.js';
import type { OpsService } from '../ops/service.js';
import { createCreditLedger } from './credits.js';
import { createEntitlementStore } from './entitlements.js';
import { DAY, creditsFor, entitlementKeys, expectOrderStatus, isPendingTarget, requiresReading, type Channel, type FulfilledEvent, type FulfilledListener, type ReadingCheck } from './rules.js';
import { createWebhookEventLog, voidedKey } from './webhookEvents.js';

/** 지급 결과 — 지급한 질문권 수, 권한 키, 구독 만료 시각 */
export type Granted = { credits: number; entitlements: string[]; premiumUntil: string | null };
export type Payment = { paymentKey: string | null; method: string | null; paidAt: number };
export type Settled = { ok: true; granted: Granted } | { ok: false; reason: 'ALREADY_SETTLED' | 'PER_USER_LIMIT' | 'VOIDED' };

export function createCommerceCore(config: AppConfig, db: Db, ops?: OpsService) {
  const ledger = createCreditLedger(db);
  const ents = createEntitlementStore(db);
  const events = createWebhookEventLog(db);
  const { addCredits } = ledger;
  const { grantEntitlement, releaseEntitlements } = ents;
  const { isVoided } = events;

  /** 운영자가 처리해야 하는 결제(환불 필요) 알림 — 웹훅 처리 안에서 보내고 끝날 때까지 기다린다 */
  const alert = ops?.alert ?? createOpsAlert(config);
  const getProduct = async (id: string): Promise<Product> => {
    const [p] = await db.select().from(products).where(and(eq(products.id, id), eq(products.active, true)));
    if (!p) throw notFound('상품을 찾을 수 없어요.');
    return p;
  };

  const paidCount = async (userId: string, productId: string) =>
    (await db.select({ n: count() }).from(orders).where(and(eq(orders.userId, userId), eq(orders.productId, productId), eq(orders.status, 'paid'))))[0]?.n ?? 0;

  const orderDto = (o: Order, refundReasons: RefundReason[] = []): OrderDto => ({
    id: o.id,
    productId: o.productId,
    orderName: o.orderName,
    amount: o.amount,
    status: o.status as OrderDto['status'],
    provider: o.provider as PaymentProvider,
    createdAt: new Date(o.createdAt).toISOString(),
    paidAt: o.paidAt ? new Date(o.paidAt).toISOString() : null,
    refundRequestedAt: typeof o.metadata?.refundRequestedAt === 'number' ? new Date(o.metadata.refundRequestedAt).toISOString() : null,
    refundReasons,
    needsProfile: isPendingTarget(o),
  });

  const getOwnedOrder = async (userId: string, orderId: string): Promise<Order> => {
    const [o] = await db.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, userId)));
    if (!o) throw notFound('주문을 찾을 수 없어요.');
    return o;
  };

  /** 타로 리딩 소유·상품 일치 확인 — 타로 서비스가 만들어진 뒤 setReadingCheck 로 연결된다 */
  let readingCheck: ReadingCheck | null = null;
  /** 타로 외에 결과 하나를 여는 상품(택일 등)의 확인 함수 — grant 별로 setGrantReadingCheck 로 연결 */
  const grantReadingChecks = new Map<string, ReadingCheck>();
  const assertReading = async (userId: string, product: Product, readingId: string | undefined) => {
    if (!requiresReading(product)) return;
    if (!readingId) throw badRequest('열어 볼 타로 리딩을 다시 선택해 주세요.');
    const byGrant = product.grants.map((g) => grantReadingChecks.get(g)).find(Boolean);
    await (byGrant ?? readingCheck)?.(userId, readingId, product.id);
  };

  const assertOwnedProfile = async (userId: string, profileId: string) => {
    const [p] = await db.select({ id: profiles.id }).from(profiles).where(and(eq(profiles.id, profileId), eq(profiles.userId, userId)));
    if (!p) throw badRequest('리포트를 받을 프로필을 다시 선택해 주세요.');
  };

  const orderStatus = async (orderId: string) => (await db.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId)))[0]?.status;

  /** 상품 지급(묶음에 넣기) — 질문권 / 권한 / 구독 기간 */
  const fulfill = async (u: Unit, order: Order, channel: Channel) => {
    const [product] = await db.select().from(products).where(eq(products.id, order.productId));
    if (!product) throw notFound('상품을 찾을 수 없어요.');
    const granted = entitlementKeys(product, order);
    for (const key of granted) grantEntitlement(u, order.userId, key, order.id);
    let premiumUntil: number | null = null;
    if (product.type === 'subscription' && product.periodDays) {
      const [w] = await db.select({ premiumUntil: users.premiumUntil }).from(users).where(eq(users.id, order.userId));
      premiumUntil = Math.max(Date.now(), w!.premiumUntil ?? 0) + product.periodDays * DAY;
      // 읽은 만료 시각에 기간을 더한다 — 그사이 다른 결제가 기간을 늘렸으면 다시 계산
      u.expect(sql`exists (select 1 from ${users} where ${users.id} = ${order.userId} and coalesce(${users.premiumUntil}, 0) = ${w!.premiumUntil ?? 0})`);
      u.write(db.update(users).set({ premiumUntil }).where(eq(users.id, order.userId)));
    }
    const credits = creditsFor(product, channel === 'toss');
    if (credits > 0) {
      addCredits(u, order.userId, credits, { reason: 'purchase', source: 'paid', channel, memo: product.name, refType: 'order', refId: order.id });
    }
    return { credits, entitlements: granted, premiumUntil: premiumUntil ? new Date(premiumUntil).toISOString() : null };
  };

  /**
   * 지급분 회수 — 권한 삭제(다른 유효 주문이 주는 권한은 그 주문으로 넘김) + 유상 질문권 차감(남은 만큼).
   * paid 주문일 때만 조건부로 바꾼다 → 관리자 환불·결제사 웹훅·스토어 알림이 겹쳐도 회수는 1회. 회수했으면 true
   */
  const revokeOrder = async (u: Unit, order: Order, status: 'refunded' | 'canceled', reason: string): Promise<boolean> => {
    if ((await orderStatus(order.id)) !== 'paid') return false;
    expectOrderStatus(u, order.id, ['paid']);
    u.write(
      db
        .update(orders)
        .set({ status, canceledAt: Date.now(), failureReason: reason, updatedAt: Date.now() })
        .where(and(eq(orders.id, order.id), eq(orders.status, 'paid'))),
    );
    await releaseEntitlements(u, order);
    const [product] = await db.select().from(products).where(eq(products.id, order.productId));
    const credits = product ? creditsFor(product, order.provider === 'iap_toss') : 0;
    if (product && credits > 0) {
      const [w] = await db.select({ paidCredits: users.paidCredits }).from(users).where(eq(users.id, order.userId));
      const revoke = Math.min(credits, w!.paidCredits);
      // 남은 유상 질문권을 기준으로 회수량을 정했다 — 그사이 바뀌었으면 다시 계산
      u.expect(sql`exists (select 1 from ${users} where ${users.id} = ${order.userId} and ${users.paidCredits} = ${w!.paidCredits})`);
      if (revoke > 0) addCredits(u, order.userId, -revoke, { reason: 'refund', source: 'paid', channel: 'system', memo: `${product.name} ${status === 'refunded' ? '환불' : '결제 취소'}`, refType: 'order', refId: order.id });
    }
    return true;
  };

  /**
   * 환불 철회(App Store REFUND_REVERSED) — refunded 주문을 paid 로 되돌리고 권한·질문권을 다시 지급한다.
   * 질문권은 이 주문 원장(refType=order)의 순합계가 상품 질문권 수가 될 만큼만 채운다
   * (환불 때 이미 써 버려 회수하지 못한 몫은 다시 주지 않는다). 복구했으면 true
   */
  const restoreOrder = async (u: Unit, order: Order): Promise<boolean> => {
    if ((await orderStatus(order.id)) !== 'refunded') return false;
    expectOrderStatus(u, order.id, ['refunded']);
    u.write(
      db
        .update(orders)
        .set({ status: 'paid', canceledAt: null, failureReason: null, updatedAt: Date.now() })
        .where(and(eq(orders.id, order.id), eq(orders.status, 'refunded'))),
    );
    const [product] = await db.select().from(products).where(eq(products.id, order.productId));
    if (!product) return true;
    for (const key of entitlementKeys(product, order)) grantEntitlement(u, order.userId, key, order.id);
    if (product.credits > 0) {
      const net =
        (
          await db
            .select({ n: sql<number>`coalesce(sum(${creditLedger.delta}), 0)`.mapWith(Number) })
            .from(creditLedger)
            .where(and(eq(creditLedger.refType, 'order'), eq(creditLedger.refId, order.id)))
        )[0]?.n ?? 0;
      const give = product.credits - net;
      if (give > 0) addCredits(u, order.userId, give, { reason: 'purchase', source: 'paid', channel: 'system', memo: `${product.name} 환불 철회`, refType: 'order', refId: order.id });
    }
    return true;
  };

  /**
   * 지급 직후 알림(산 리포트 미리 만들기) — 리포트 서비스가 만들어진 뒤 setFulfilledListener 로 연결된다.
   * 결제 응답은 규칙 기반 본문 저장까지 기다린다(보관함에 바로 보이게). AI 다듬기는 뒤에서 이어진다
   */
  let fulfilledListener: FulfilledListener | null = null;
  /** 연결된 지급 후처리를 부른다 — 실패해도 예외를 내지 않고 로그만 남긴다(결제·대상 지정은 이미 끝난 뒤다) */
  const runFulfilledListener = async (event: FulfilledEvent, failLabel: string) => {
    if (!fulfilledListener) return;
    try {
      await fulfilledListener(event);
    } catch (e) {
      console.error(failLabel, safeErrorText(e));
    }
  };
  const notifyFulfilled = async (order: Order, granted: Granted) => {
    if (granted.entitlements.length === 0) return;
    const meta = (order.metadata ?? {}) as { profileId?: string; partnerProfileId?: string };
    // 결제·지급은 이미 끝났다 — 후처리 실패가 결제 응답을 깨지 않게 한다
    await runFulfilledListener({ userId: order.userId, entitlements: granted.entitlements, profileId: meta.profileId, partnerProfileId: meta.partnerProfileId }, '[commerce] 지급 후처리 실패');
  };

  /**
   * 결제 확정 + 지급을 한 묶음(atomic)으로 원자적으로 처리한다.
   * - pending/failed 주문만 paid 로 바꾼다(실행 시점 상태 확인) → 동시 승인·웹훅 경쟁에서도 지급은 정확히 1회
   * - 계정당 구매 한도를 묶음 실행 시점에 다시 확인한다(주문 생성 시점 확인만으로는 우회 가능)
   * - 묶음이 실행된 뒤에만 지급 알림을 보낸다(웹 승인·인앱결제·웹훅 모두 여기를 지난다)
   */
  const settle = async (order: Order, pay: Payment, channel: Channel): Promise<Settled> => {
    const result = await settleTx(order, pay, channel);
    if (result.ok) {
      ops?.paid({ productName: order.orderName, amount: order.amount, provider: order.provider, orderId: order.id, repeat: Boolean((order.metadata as { repeatOf?: string } | null)?.repeatOf) });
      await notifyFulfilled(order, result.granted);
    }
    return result;
  };
  /** refundedAmount: 실제로 돌려준 금액이 주문 금액과 다를 때(관리자의 질문권 팩 부분 취소) — 운영 알림·하루 요약의 환불 금액 */
  const notifyRevoked = (order: Order, status: 'refunded' | 'canceled', reason: string, refundedAmount?: number) =>
    ops?.refunded({ productName: order.orderName, amount: order.amount, refundedAmount, provider: order.provider, orderId: order.id, status, reason });
  /** 회수(revokeOrder)를 한 묶음으로 실행하고, 실제로 회수했으면 운영 알림을 보낸다. 회수했으면 true */
  const revokeAndNotify = async (order: Order, status: 'refunded' | 'canceled', reason: string, refundedAmount?: number): Promise<boolean> => {
    const done = await atomic(db, (u) => revokeOrder(u, order, status, reason));
    if (done) notifyRevoked(order, status, reason, refundedAmount);
    return done;
  };
  const settleTx = (order: Order, pay: Payment, channel: Channel): Promise<Settled> =>
    atomic(db, async (u): Promise<Settled> => {
      const [product] = await db.select().from(products).where(eq(products.id, order.productId));
      if (product && product.perUserLimit !== null) {
        const n = await paidCount(order.userId, order.productId);
        if (n >= product.perUserLimit) return { ok: false as const, reason: 'PER_USER_LIMIT' as const };
        // 같은 상품을 다른 주문으로 동시에 확정하는 경우 — 실행 시점에도 한도 안이어야 한다
        u.expect(
          sql`(select count(*) from ${orders} where ${orders.userId} = ${order.userId} and ${orders.productId} = ${order.productId} and ${orders.status} = 'paid') < ${product.perUserLimit}`,
        );
      }
      const current = await orderStatus(order.id);
      if (current !== 'pending' && current !== 'failed') return { ok: false as const, reason: 'ALREADY_SETTLED' as const };
      expectOrderStatus(u, order.id, ['pending', 'failed']);
      if (pay.paymentKey) {
        // 이 결제의 환불·취소 알림이 먼저(또는 동시에) 왔으면 지급하지 않는다 — 묶음 실행 시점에도 표시가 없어야 한다
        const voided = voidedKey(order.provider, pay.paymentKey);
        if (await isVoided(order.provider, pay.paymentKey)) return { ok: false as const, reason: 'VOIDED' as const };
        u.expect(sql`not exists (select 1 from ${webhookEvents} where ${webhookEvents.id} = ${voided})`);
      }
      u.write(
        db
          .update(orders)
          .set({ status: 'paid', providerPaymentKey: pay.paymentKey ?? order.providerPaymentKey, method: pay.method ?? order.method, paidAt: pay.paidAt, failureReason: null, updatedAt: Date.now() })
          .where(and(eq(orders.id, order.id), inArray(orders.status, ['pending', 'failed']))),
      );
      return { ok: true as const, granted: await fulfill(u, order, channel) };
    });

  /** pending 일 때만 실패로 표시(이미 paid 된 주문을 덮어쓰지 않음) */
  const failIfPending = async (orderId: string, reason: string) => {
    await db.update(orders).set({ status: 'failed', failureReason: reason.slice(0, 300), updatedAt: Date.now() }).where(and(eq(orders.id, orderId), eq(orders.status, 'pending')));
  };

  const EMPTY_GRANT = { credits: 0, entitlements: [] as string[], premiumUntil: null };

  return {
    db,
    alert,
    ledger,
    entitlements: ents,
    events,
    getProduct,
    paidCount,
    orderDto,
    getOwnedOrder,
    assertReading,
    assertOwnedProfile,
    settle,
    failIfPending,
    revokeOrder,
    restoreOrder,
    notifyRevoked,
    revokeAndNotify,
    runFulfilledListener,
    emptyGrant: EMPTY_GRANT,

    setReadingCheck(fn: ReadingCheck) {
      readingCheck = fn;
    },
    setFulfilledListener(fn: FulfilledListener) {
      fulfilledListener = fn;
    },
    /** 특정 grant(예: taekil:reading)를 가진 상품의 결과 소유·상품 일치 확인 */
    setGrantReadingCheck(grant: string, fn: ReadingCheck) {
      grantReadingChecks.set(grant, fn);
    },
  };
}

export type CommerceCore = ReturnType<typeof createCommerceCore>;
