/**
 * 커머스 서비스 — 상품 / 주문 / 결제 승인 / 환불 요청·환불. 결제사 연동은 providers/* 게이트웨이가 담당한다.
 * 역할별 파일:
 *  - rules.ts: 공용 상수·규칙(상품 판정, 권한 키)
 *  - core.ts: 결제 확정 + 지급(settle)·회수(revoke)·환불 철회(restore) — 금액 검증 뒤 지급의 원자성을 보장한다
 *  - credits.ts: 질문권 원장 / entitlements.ts: 권한 / webhookEvents.ts: 웹훅·알림 이벤트 기록(멱등)
 *  - webhooks.ts: 결제사 웹훅 / storeIap.ts: 앱 인앱결제와 스토어 서버 알림 / tossIap.ts: 토스 인앱 결제
 * 모듈 밖에서는 이 파일이 내보내는 이름만 쓴다.
 */
import { and, asc, count, desc, eq, gte, inArray, ne, notInArray, sql } from 'drizzle-orm';
import type { CheckoutDto, OrderCreateDto, OrderDto, PaymentResultDto, ProductDto, RefundReason } from '@saju/shared';
import { ERROR_CODES, REFUND_REASON_LABEL, REFUND_UNOPENED_DAYS } from '@saju/shared';
import type { AppConfig } from '../../config/env.js';
import { safeErrorText } from '../../lib/log.js';
import { atomic } from '../../db/atomic.js';
import type { Db } from '../../db/client.js';
import type { OpsService } from '../ops/service.js';
import { entitlements, orders, products, profiles, users, type Order, type Product } from '../../db/schema.js';
import { AppError, badRequest, conflict, notConfigured, notFound } from '../../lib/errors.js';
import { newOrderId } from '../../lib/ids.js';
import { pp } from '../interpretation/topicReportKit.js';
import { CATALOG } from './catalog.js';
import { createCommerceCore } from './core.js';
import type { Gateways } from './providers/index.js';
import { GatewayError } from './providers/types.js';
import {
  AWAITING_MARK_AFTER_MS,
  CHECKOUT_RESUME_WINDOW_MS,
  DAY,
  MAX_UNPAID_ORDERS_PER_DAY,
  currentPrice,
  entitlementKeys,
  expectOrderStatus,
  isPendingTarget,
  requiresPair,
  requiresPartner,
  requiresProfile,
  requiresReading,
  targetOf,
} from './rules.js';
import { createStoreIapHandlers } from './storeIap.js';
import { createWebhookHandlers } from './webhooks.js';

export {
  AI_REFUND_DAILY_LIMIT,
  AI_REFUND_REF,
  AWAITING_MARK_AFTER_MS,
  CHECKOUT_RESUME_WINDOW_MS,
  DUPLICATE_EVENT_MAX,
  DUPLICATE_EVENT_TYPE,
  DUPLICATE_PAYMENT_TYPE,
  MAX_UNPAID_ORDERS_PER_DAY,
  balanceNow,
  compatKey,
  compatMiniKey,
  currentPrice,
  requiresPair,
  requiresPartner,
  requiresProfile,
  requiresReading,
  startOfSeoulDay,
  type FulfilledEvent,
} from './rules.js';

/** 카탈로그 → DB upsert(한 묶음). 카탈로그에서 뺀 상품은 지우지 않고 판매 중지(active=false) — 지난 주문이 참조한다 */
export async function seedCatalog(db: Db) {
  const deactivate = db
    .update(products)
    .set({ active: false, updatedAt: Date.now() })
    .where(and(eq(products.active, true), notInArray(products.id, CATALOG.map((c) => c.id))));
  const upserts = CATALOG.map((c, i) => {
    const values = {
      name: c.name,
      description: c.description,
      type: c.type,
      price: c.price,
      credits: c.credits ?? 0,
      grants: c.grants ?? [],
      periodDays: c.periodDays ?? null,
      perUserLimit: c.perUserLimit ?? null,
      badge: c.badge ?? null,
      comingSoon: c.comingSoon ?? false,
      iosProductId: c.iosProductId ?? null,
      androidProductId: c.androidProductId ?? null,
      active: true,
      sortOrder: i,
      updatedAt: Date.now(),
    };
    return db.insert(products).values({ id: c.id, ...values }).onConflictDoUpdate({ target: products.id, set: values });
  });
  await db.batch([deactivate, ...upserts]);
}

export function createCommerceService(config: AppConfig, db: Db, gateways: Gateways, ops?: OpsService) {
  const core = createCommerceCore(config, db, ops);
  const { alert, getProduct, paidCount, orderDto, getOwnedOrder, assertReading, assertOwnedProfile, settle, failIfPending, revokeOrder, revokeAndNotify } = core;
  const { balance, consumeCredits, refundAiFailure, grantDailyCapped, writeFreeCredits, grantFreeCredits, wallet } = core.ledger;
  const { ownsAllGrants, hasEntitlement, isPremium, isAdmin, redeemTicket, ticketCount } = core.entitlements;
  const EMPTY_GRANT = core.emptyGrant;

  const productDto = async (p: Product, userId?: string): Promise<ProductDto> => {
    const price = currentPrice(p);
    const purchasable = !p.comingSoon && (p.perUserLimit === null || !userId || (await paidCount(userId, p.id)) < p.perUserLimit);
    // 링크형 결제사(그로블)가 설정돼 있는데 이 상품의 결제창만 연결되지 않았으면 웹에서 살 수 없다. 목업 결제나 결제사 미설정 환경에서는 true 다
    const gateway = gateways.active;
    const webCheckout = !(gateway.isConfigured() && Boolean(gateway.checkoutUrl) && !gateway.productRef?.(p.id));
    return {
      id: p.id,
      name: p.name,
      description: p.description,
      type: p.type as ProductDto['type'],
      price,
      credits: p.credits,
      grants: p.grants,
      requiresProfile: requiresProfile(p),
      requiresPartner: requiresPartner(p),
      requiresReading: requiresReading(p),
      periodDays: p.periodDays,
      perUserLimit: p.perUserLimit,
      purchasable,
      webCheckout,
      badge: p.badge,
      comingSoon: p.comingSoon,
      iosProductId: p.iosProductId,
      androidProductId: p.androidProductId,
    };
  };

  /**
   * 이 주문으로 지금 요청할 수 있는 환불 사유 — 이용약관 제5조.
   * - not_opened: 구매 7일 안이고 콘텐츠를 열지 않았으며(openedAt 없음) 함께 받은 유상 질문권도 쓰지 않았다.
   *   질문권만 든 상품(질문권 팩)은 기간 없이 쓰지 않았으면 된다(제5조 ③). 유상 질문권은 계정 합계로 보므로 남은 유상분이 이 상품의 질문권 수 이상이면 쓰지 않은 것으로 본다
   * - duplicate: 같은 대상으로 같은 상품을 먼저 결제한 다른 주문이 있다(나중 주문만 요청할 수 있다)
   */
  const refundReasonsFor = (o: Order, mine: Order[], paidCredits: number): RefundReason[] => {
    if (o.status !== 'paid' || o.provider.startsWith('iap') || typeof o.metadata?.refundRequestedAt === 'number') return [];
    const product = CATALOG.find((p) => p.id === o.productId);
    const credits = product?.credits ?? 0;
    const creditsOnly = product?.type === 'credit_pack';
    const paidAt = o.paidAt ?? o.createdAt;
    const creditsUnused = credits === 0 || paidCredits >= credits;
    const contentUnopened = creditsOnly || (o.metadata?.openedAt == null && Date.now() - paidAt <= REFUND_UNOPENED_DAYS * 86_400_000);
    const reasons: RefundReason[] = [];
    if (creditsUnused && contentUnopened) reasons.push('not_opened');
    const key = targetOf(o);
    if (mine.some((x) => x.id !== o.id && x.status === 'paid' && targetOf(x) === key && (x.paidAt ?? x.createdAt) < paidAt)) reasons.push('duplicate');
    return reasons;
  };
  const paidCreditsOf = async (userId: string) => (await db.select({ paidCredits: users.paidCredits }).from(users).where(eq(users.id, userId)))[0]?.paidCredits ?? 0;

  /** 주문의 결제창 파라미터 — 새 주문과 이어서 결제하는 주문 모두 */
  const checkoutFor = (user: typeof users.$inferSelect, saved: Order): CheckoutDto => {
    const gateway = gateways.byId[saved.provider as keyof Gateways['byId']] ?? gateways.active;
    const web = config.PUBLIC_WEB_URL.replace(/\/$/, '');
    return {
      order: orderDto(saved),
      provider: gateway.id,
      checkout: {
        clientKey: gateway.id === 'toss' ? config.TOSS_CLIENT_KEY : undefined,
        storeId: gateway.id === 'portone' ? config.PORTONE_STORE_ID : undefined,
        channelKey: gateway.id === 'portone' ? config.PORTONE_CHANNEL_KEY : undefined,
        customerKey: saved.userId,
        orderId: saved.id,
        orderName: saved.orderName,
        amount: saved.amount,
        successUrl: `${web}/payments/success`,
        failUrl: `${web}/payments/fail`,
        customerEmail: user.email ?? undefined,
        customerName: user.nickname,
        redirectUrl: gateway.checkoutUrl?.(saved.productId, saved.id) ?? undefined,
      },
    };
  };

  return {
    getProduct,
    productDto,
    orderDto,
    /** 토스 인앱 결제(tossIap.ts)가 같은 검증·지급·회수 흐름을 쓰도록 내어 주는 내부 도구 */
    internals: { getProduct, paidCount, assertOwnedProfile, assertReading, getOwnedOrder, settle, failIfPending, revokeOrder, revokeAndNotify, balance, emptyGrant: EMPTY_GRANT },

    async listProducts(userId?: string): Promise<ProductDto[]> {
      const rows = await db.select().from(products).where(eq(products.active, true)).orderBy(asc(products.sortOrder));
      return Promise.all(rows.map((p) => productDto(p, userId)));
    },

    /** 주문 생성 → 결제창 파라미터 반환 */
    async createOrder(userId: string, dto: OrderCreateDto): Promise<CheckoutDto> {
      const [user] = await db.select().from(users).where(eq(users.id, userId));
      if (!user) throw notFound('사용자를 찾을 수 없어요.');
      if (user.provider === 'guest') throw new AppError(403, ERROR_CODES.FORBIDDEN, '구매 내역을 안전하게 보관하려면 로그인이 필요해요.', { reason: 'LOGIN_REQUIRED' });
      const product = await getProduct(dto.productId);
      if (product.comingSoon) throw badRequest('곧 출시될 상품이에요.');
      if (product.perUserLimit !== null && (await paidCount(userId, product.id)) >= product.perUserLimit) throw conflict('이미 구매한 상품이에요. (계정당 1회)');
      // 저장한 사주가 하나도 없는 회원은 사주 없이 먼저 결제할 수 있다 — 결제한 뒤 사주를 저장하면 그 사주로 리포트가 열린다(2026-12-15 운영자 결정).
      // 사주가 있는 회원은 지금처럼 결제 전에 대상을 고른다(결제한 뒤에는 사람을 바꿀 수 없다)
      let pendingTarget = false;
      if (requiresPair(product) && (!dto.profileId || !dto.partnerProfileId || dto.profileId === dto.partnerProfileId)) throw badRequest('궁합을 볼 두 사람을 먼저 선택해 주세요.');
      if (requiresProfile(product)) {
        if (dto.profileId) await assertOwnedProfile(userId, dto.profileId);
        else {
          const [{ n: saved } = { n: 0 }] = await db.select({ n: count() }).from(profiles).where(eq(profiles.userId, userId));
          if (saved > 0) throw badRequest('리포트를 받을 프로필을 선택해 주세요.');
          // 궁합 리포트는 두 사람을 정하지 않고 사면 원래 궁합 1회권으로 지급한다(entitlementKeys) — 맡아 둘 권한이 없으므로 대상 미정으로 표시하지 않는다
          if (!requiresPartner(product)) {
            const mine = await db.select().from(orders).where(and(eq(orders.userId, userId), eq(orders.productId, product.id), eq(orders.status, 'paid')));
            if (mine.some(isPendingTarget)) throw conflict('이미 결제한 리포트가 있어요. 사주를 저장하면 바로 열려요.', { reason: 'PENDING_TARGET' });
            pendingTarget = true;
          }
        }
      }
      if (dto.partnerProfileId) await assertOwnedProfile(userId, dto.partnerProfileId);
      await assertReading(userId, product, dto.readingId);

      const gateway = gateways.active;
      if (!gateway.isConfigured()) throw notConfigured('결제', gateway.envKeys);
      // 링크형 결제사(그로블)는 상품마다 결제창이 따로 있어야 한다 — 연결 안 된 상품은 주문을 만들기 전에 막는다
      // 손님에게 보이는 문구라 설정 이름을 넣지 않는다. 응답의 details.reason 으로 이 경우를 알 수 있다(웹은 진열 단계에서 먼저 거른다)
      if (gateway.checkoutUrl && !gateway.productRef?.(product.id)) {
        throw new AppError(501, ERROR_CODES.NOT_CONFIGURED, `${pp(product.name, '은', '는')} 지금 결제할 수 없어요. 다른 상품을 고르거나 잠시 뒤에 다시 시도해 주세요.`, {
          envKeys: gateway.envKeys,
          reason: 'CHECKOUT_NOT_LINKED',
        });
      }

      // 상품에 필요한 대상만 저장한다 — 쓰지 않는 값까지 받아 두면 주문 행이 임의 값의 저장소가 된다(보안 점검 2026-11-30)
      const metadata = {
        profileId: requiresProfile(product) ? dto.profileId : undefined,
        partnerProfileId: requiresProfile(product) ? dto.partnerProfileId : undefined,
        readingId: requiresReading(product) ? dto.readingId : undefined,
        pendingTarget: pendingTarget ? true : undefined,
      };
      dto = { ...dto, profileId: metadata.profileId, partnerProfileId: metadata.partnerProfileId, readingId: metadata.readingId };
      // 이미 가진 리포트·풀이를 다시 사는 것은 결제 전에 막는다(다시 결제해도 새로 받는 것이 없다)
      if (await ownsAllGrants(userId, product, metadata)) throw conflict('이미 구매한 콘텐츠예요. 보관함에서 바로 볼 수 있어요.', { reason: 'ALREADY_OWNED' });

      const amount = currentPrice(product);
      /** 같은 상품·같은 대상·같은 금액으로 최근에 시작한 미결 주문(결제창 링크형 결제사만) — 오래된 것부터 */
      const openCheckouts = async () => {
        if (!gateway.checkoutUrl) return [];
        const rows = await db
          .select()
          .from(orders)
          .where(and(eq(orders.userId, userId), eq(orders.productId, product.id), eq(orders.provider, gateway.id), eq(orders.status, 'pending'), gte(orders.createdAt, Date.now() - CHECKOUT_RESUME_WINDOW_MS)))
          .orderBy(asc(orders.createdAt), asc(orders.id));
        return rows.filter((o) => {
          const m = (o.metadata ?? {}) as Record<string, unknown>;
          return o.amount === amount && (m.profileId ?? null) === (dto.profileId ?? null) && (m.partnerProfileId ?? null) === (dto.partnerProfileId ?? null) && (m.readingId ?? null) === (dto.readingId ?? null);
        });
      };
      const inProgress = (o: Order) =>
        conflict('같은 상품의 결제가 진행 중이에요. 결제를 마치셨다면 확인될 때까지 잠시 기다려 주세요.', { reason: 'PAYMENT_IN_PROGRESS', orderId: o.id, amount: o.amount, productId: product.id });

      const [open] = await openCheckouts();
      if (open) {
        // 사용자가 "결제하지 않았다"고 확인하고 이어서 결제하면 같은 주문(같은 ref)으로 결제창을 다시 연다
        if (dto.resumeOrderId === open.id) return checkoutFor(user, open);
        throw inProgress(open);
      }
      if (dto.resumeOrderId) {
        const [prev] = await db.select({ status: orders.status }).from(orders).where(and(eq(orders.id, dto.resumeOrderId), eq(orders.userId, userId)));
        if (prev?.status === 'paid') throw conflict('이미 결제가 확인된 주문이에요.', { reason: 'ALREADY_PAID', orderId: dto.resumeOrderId });
      }

      // 결제하지 않은 주문을 끝없이 만들어 저장 공간을 채우는 것을 막는다 — 정상 사용자는 하루에 몇 건이면 충분하다
      const [{ n: unpaidToday } = { n: 0 }] = await db
        .select({ n: count() })
        .from(orders)
        .where(and(eq(orders.userId, userId), ne(orders.status, 'paid'), ne(orders.status, 'refunded'), gte(orders.createdAt, Date.now() - DAY)));
      if (unpaidToday >= MAX_UNPAID_ORDERS_PER_DAY) throw new AppError(429, ERROR_CODES.RATE_LIMITED, '결제를 시작한 주문이 너무 많아요. 잠시 뒤에 다시 시도해 주세요.');

      const order: typeof orders.$inferInsert = { id: newOrderId(), userId, productId: product.id, orderName: product.name, amount, status: 'pending', provider: gateway.id, metadata };
      await db.insert(orders).values(order);
      if (gateway.checkoutUrl) {
        // 두 탭에서 동시에 눌러 주문이 둘 생겼으면 먼저 만든 하나만 남긴다
        const [first] = await openCheckouts();
        if (first && first.id !== order.id) {
          await db.update(orders).set({ status: 'canceled', canceledAt: Date.now(), failureReason: 'DUPLICATE_CHECKOUT', updatedAt: Date.now() }).where(and(eq(orders.id, order.id), eq(orders.status, 'pending')));
          throw inProgress(first);
        }
      }
      return checkoutFor(user, await getOwnedOrder(userId, order.id));
    },

    /**
     * 환불 요청 — 결제 내역의 '환불 요청' 버튼. 그로블은 환불 API 가 없어 바로 환불하지 않고, 주문에 요청 시각·사유를 적고 운영자에게 알린다.
     * 운영자가 결제사 화면(그로블)이나 관리자 환불 API 로 환불하면 기존 환불 처리(revokeOrder)가 주문을 refunded 로 바꾼다.
     * 같은 주문에 다시 요청하면 알림 없이 그대로 응답한다. 인앱결제는 스토어에서만 환불할 수 있어 400 이다
     */
    async requestRefund(userId: string, orderId: string, reason: RefundReason): Promise<OrderDto> {
      const order = await getOwnedOrder(userId, orderId);
      if (order.provider.startsWith('iap')) throw badRequest('앱에서 결제한 상품은 App Store나 Google Play의 구매 내역에서 환불을 요청해 주세요.');
      if (order.status !== 'paid') throw conflict('결제가 완료된 주문만 환불을 요청할 수 있어요.');
      if (typeof order.metadata?.refundRequestedAt === 'number') return orderDto(order);
      const mine = await db.select().from(orders).where(eq(orders.userId, userId));
      if (!refundReasonsFor(order, mine, await paidCreditsOf(userId)).includes(reason)) {
        throw conflict(
          reason === 'duplicate'
            ? '같은 상품을 먼저 결제한 내역이 없어요. 다른 문제라면 고객센터로 알려 주세요.'
            : `이미 열어 봤거나 질문권을 쓴 상품, 구매한 지 ${REFUND_UNOPENED_DAYS}일이 지난 상품은 환불을 요청할 수 없어요.`,
        );
      }
      const now = Date.now();
      const updated = await db
        .update(orders)
        .set({ metadata: sql`json_set(coalesce(${orders.metadata}, '{}'), '$.refundRequestedAt', ${now}, '$.refundReason', ${reason})` })
        .where(and(eq(orders.id, order.id), eq(orders.status, 'paid'), sql`json_extract(coalesce(${orders.metadata}, '{}'), '$.refundRequestedAt') is null`))
        .returning({ id: orders.id });
      if (updated.length > 0) {
        const where = order.provider === 'groble' ? '그로블 판매자 화면에서 환불해 주세요' : '관리자 환불 API 로 환불해 주세요';
        await alert(`🙋 환불 요청 · ${order.orderName} ${order.amount.toLocaleString('ko-KR')}원 · 사유: ${REFUND_REASON_LABEL[reason]} · ${where} · 주문 ${order.id}`);
      }
      return orderDto(await getOwnedOrder(userId, orderId));
    },

    /**
     * 산 콘텐츠를 처음 열었다는 표시 — 이 권한 키들을 준 주문에 openedAt 을 남긴다(환불 요청 판정, 이용약관 제5조 ①).
     * 결과 화면의 잠금 섹션·리포트·타로·택일 상세를 사용자가 실제로 받을 때 부른다(결제 직후 미리 만들기는 열람이 아니다). 이미 있으면 그대로 둔다
     */
    async markOpened(userId: string, keys: string[]): Promise<void> {
      if (keys.length === 0) return;
      const rows = await db.select({ orderId: entitlements.orderId }).from(entitlements).where(and(eq(entitlements.userId, userId), inArray(entitlements.key, keys)));
      const ids = [...new Set(rows.map((r) => r.orderId).filter((id): id is string => Boolean(id)))];
      if (ids.length === 0) return;
      await db
        .update(orders)
        .set({ metadata: sql`json_set(coalesce(${orders.metadata}, '{}'), '$.openedAt', ${Date.now()})` })
        .where(and(inArray(orders.id, ids), eq(orders.userId, userId), sql`json_extract(coalesce(${orders.metadata}, '{}'), '$.openedAt') is null`));
    },

    /**
     * 사주 없이 먼저 결제한 주문(대상 미정)에 사주를 정한다 — 맡아 둔 'pending:…' 권한을 그 사주의 실제 권한 키로 바꾸고 주문에 대상을 적는다.
     * 주문에 대상을 적어 두므로 환불·환불 철회 때 권한 키(entitlementKeys)가 정한 뒤의 키와 맞는다.
     * 그 사주로 같은 리포트를 이미 가졌으면 거절한다(같은 것을 두 번 받게 되므로 다른 사주를 고르게 한다).
     * 정한 뒤에는 지급 직후와 같이 리포트를 미리 만든다. 정한 주문 수를 돌려준다
     */
    async assignPendingTargets(userId: string, profileId: string): Promise<{ assigned: number }> {
      await assertOwnedProfile(userId, profileId);
      const waiting = (await db.select().from(orders).where(and(eq(orders.userId, userId), eq(orders.status, 'paid'))).orderBy(asc(orders.paidAt), asc(orders.id))).filter(isPendingTarget);
      let assigned = 0;
      for (const order of waiting) {
        const [product] = await db.select().from(products).where(eq(products.id, order.productId));
        if (!product) continue;
        const { pendingTarget: _done, ...rest } = (order.metadata ?? {}) as Record<string, unknown>;
        const metadata = { ...rest, profileId };
        const before = entitlementKeys(product, order);
        const after = entitlementKeys(product, { ...order, metadata });
        const done = await atomic(db, async (u) => {
          const [current] = await db.select().from(orders).where(eq(orders.id, order.id));
          if (!current || !isPendingTarget(current)) return false;
          const moves = before.map((from, i) => ({ from, to: after[i]! })).filter((m) => m.from !== m.to);
          if (moves.length > 0) {
            const taken = await db.select({ key: entitlements.key }).from(entitlements).where(and(eq(entitlements.userId, userId), inArray(entitlements.key, moves.map((m) => m.to))));
            if (taken.length > 0) throw conflict('이 사주로 이미 가진 리포트예요. 다른 사주를 골라 주세요.', { reason: 'ALREADY_OWNED' });
          }
          expectOrderStatus(u, order.id, ['paid']);
          for (const m of moves) u.write(db.update(entitlements).set({ key: m.to }).where(and(eq(entitlements.userId, userId), eq(entitlements.orderId, order.id), eq(entitlements.key, m.from))));
          // 다른 쓰기(환불 요청 표시 등)가 넣은 값을 덮어쓰지 않게 metadata 전체가 아니라 두 값만 바꾼다
          u.write(
            db
              .update(orders)
              .set({ metadata: sql`json_remove(json_set(coalesce(${orders.metadata}, '{}'), '$.profileId', ${profileId}), '$.pendingTarget')`, updatedAt: Date.now() })
              .where(and(eq(orders.id, order.id), eq(orders.status, 'paid'))),
          );
          return true;
        });
        if (!done) continue;
        assigned += 1;
        // 대상은 이미 정해졌다 — 미리 만들기 실패가 응답을 깨지 않게 한다(리포트는 열 때 다시 만든다)
        await core.runFulfilledListener({ userId, entitlements: after, profileId, partnerProfileId: undefined }, '[commerce] 대상 지정 후처리 실패');
      }
      return { assigned };
    },

    /** 사주를 처음 저장했을 때 — 사주 없이 먼저 결제해 둔 주문이 있으면 방금 저장한 사주로 정한다. 사주가 둘 이상이면 고르게 두고 아무것도 하지 않는다 */
    async assignPendingToFirstProfile(userId: string, profileId: string): Promise<{ assigned: number }> {
      const [{ n: saved } = { n: 0 }] = await db.select({ n: count() }).from(profiles).where(eq(profiles.userId, userId));
      if (saved !== 1) return { assigned: 0 };
      return this.assignPendingTargets(userId, profileId);
    },

    async listOrders(userId: string): Promise<OrderDto[]> {
      const [mine, paidCredits] = await Promise.all([db.select().from(orders).where(eq(orders.userId, userId)).orderBy(desc(orders.createdAt)), paidCreditsOf(userId)]);
      return mine.map((o) => orderDto(o, refundReasonsFor(o, mine, paidCredits)));
    },

    /**
     * 주문 조회 — 결제 확인 화면이 결제 완료를 기다리며 부른다. 결제창 링크형 결제사(그로블)의 대기 주문이면
     * 결제를 기다리는 주문이라는 표시(awaitingAt)를 남겨, 30분이 지나도 결제 알림이 오지 않을 때 운영자에게 알린다(ops.checkPendingPayments).
     * 그로블 결제창의 진입 페이지도 결제 확인 화면이라 결제하지 않고 돌아온 사용자도 여기를 부른다. 그래서 처음 조회 시각(firstPolledAt)만
     * 적어 두고, 그 뒤 AWAITING_MARK_AFTER_MS 넘게 화면에 남아 다시 조회할 때(결제했다고 보고 기다리는 경우)에만 awaitingAt 을 남긴다.
     * 결제하지 않고 바로 떠난 주문과 '결제하지 않고 돌아가기'로 나간 주문(failed USER_CANCEL)은 알림 대상이 아니다
     */
    async getOrder(userId: string, orderId: string): Promise<OrderDto> {
      const order = await getOwnedOrder(userId, orderId);
      const meta = (order.metadata ?? {}) as { awaitingAt?: number; firstPolledAt?: number };
      const linkGateway = Boolean(gateways.byId[order.provider as keyof Gateways['byId']]?.checkoutUrl);
      if (order.status === 'pending' && linkGateway && meta.awaitingAt === undefined) {
        const now = Date.now();
        const mark = meta.firstPolledAt === undefined ? 'firstPolledAt' : now - meta.firstPolledAt >= AWAITING_MARK_AFTER_MS ? 'awaitingAt' : null;
        if (mark) {
          await db
            .update(orders)
            .set({ metadata: sql`json_set(coalesce(${orders.metadata}, '{}'), ${`$.${mark}`}, ${now})` })
            .where(and(eq(orders.id, order.id), eq(orders.status, 'pending'), sql`json_extract(coalesce(${orders.metadata}, '{}'), ${`$.${mark}`}) is null`));
        }
      }
      return orderDto(order);
    },

    /** 결제 승인 — 금액 검증 → 결제사 승인 → 지급 (멱등) */
    async confirmPayment(userId: string, input: { orderId: string; amount: number; paymentKey?: string }): Promise<PaymentResultDto> {
      const order = await getOwnedOrder(userId, input.orderId);
      const already = async () => ({ order: orderDto(await getOwnedOrder(userId, order.id)), granted: EMPTY_GRANT, creditsBalance: await balance(userId) });
      if (order.status === 'paid') return already();
      if (order.status !== 'pending') throw conflict('이미 처리된 주문이에요.');
      if (input.amount !== order.amount) {
        await failIfPending(order.id, 'AMOUNT_MISMATCH');
        throw badRequest('결제 금액이 주문 금액과 달라요. 다시 시도해 주세요.');
      }
      const gateway = gateways.byId[order.provider as keyof Gateways['byId']];
      if (!gateway) throw badRequest('지원하지 않는 결제 수단이에요.');
      let confirmed;
      try {
        confirmed = await gateway.confirm({ orderId: order.id, amount: order.amount, paymentKey: input.paymentKey ?? '' });
      } catch (e) {
        if (e instanceof GatewayError) {
          await failIfPending(order.id, `${e.code}: ${e.message}`);
          // 동시 요청 중 다른 요청이 이미 확정했다면 실패가 아니라 완료로 응답
          if ((await getOwnedOrder(userId, order.id)).status === 'paid') return already();
          throw new AppError(402, ERROR_CODES.PAYMENT_FAILED, e.message, { code: e.code });
        }
        throw e;
      }
      if (confirmed.totalAmount !== order.amount) {
        await gateway.cancel({ paymentKey: confirmed.paymentKey, reason: '결제 금액 불일치' }).catch(() => undefined);
        await failIfPending(order.id, 'AMOUNT_MISMATCH_AFTER_CONFIRM');
        throw badRequest('결제 금액 검증에 실패해 결제를 취소했어요.');
      }
      const settled = await settle(order, { paymentKey: confirmed.paymentKey, method: confirmed.method, paidAt: confirmed.approvedAt }, 'web');
      if (!settled.ok) {
        if (settled.reason === 'PER_USER_LIMIT') {
          // 한도 초과 미지급 주문의 상태 규칙(모든 결제 경로 공통): 결제사에서 결제를 취소했으면 canceled,
          // 취소하지 못해 돈이 그대로 결제된 상태면 failed(운영자·스토어 환불 대상). 사유는 둘 다 PER_USER_LIMIT
          const canceled = await gateway
            .cancel({ paymentKey: confirmed.paymentKey, reason: '계정당 구매 한도 초과' })
            .then(() => true)
            .catch((e: unknown) => {
              console.error('[commerce] 한도 초과 결제 자동 취소 실패', safeErrorText(e));
              return false;
            });
          await db
            .update(orders)
            .set({ status: canceled ? 'canceled' : 'failed', canceledAt: canceled ? Date.now() : null, failureReason: 'PER_USER_LIMIT', updatedAt: Date.now() })
            .where(and(eq(orders.id, order.id), inArray(orders.status, ['pending', 'failed'])));
          if (canceled) throw conflict('이미 구매한 상품이라 결제를 취소했어요. (계정당 1회)', { reason: 'PER_USER_LIMIT' });
          await alert(`⚠️ 환불 필요 — 계정당 구매 한도를 넘은 결제를 자동으로 취소하지 못했어요. 결제사 ${order.provider}, 주문 ${order.id}, 결제 ${confirmed.paymentKey}`);
          throw conflict('이미 구매한 상품이라 지급하지 않았어요. (계정당 1회) 결제 취소는 고객센터에서 도와드려요.', { reason: 'PER_USER_LIMIT' });
        }
        return already();
      }
      return { order: orderDto(await getOwnedOrder(userId, order.id)), granted: settled.granted, creditsBalance: await balance(userId) };
    },

    /** 결제창에서 사용자가 취소/실패한 경우 */
    async markFailed(userId: string, orderId: string, reason: string) {
      const order = await getOwnedOrder(userId, orderId);
      if (order.status === 'pending') await failIfPending(order.id, reason);
      return orderDto(await getOwnedOrder(userId, orderId));
    },

    // ── 앱 인앱결제 · 스토어 서버 알림(storeIap.ts) ─────────────
    ...createStoreIapHandlers(core, gateways),

    // ── 결제사 웹훅(webhooks.ts) ────────────────────────────────
    ...createWebhookHandlers(core, config, gateways, ops),

    /** 환불 — 결제사 취소 후 지급분 회수 (관리자/CS 용) */
    async refund(orderId: string, reason: string) {
      const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
      if (!order) throw notFound('주문을 찾을 수 없어요.');
      if (order.status !== 'paid') throw conflict('결제 완료된 주문만 환불할 수 있어요.');
      // 스토어 환불은 스토어 서버 알림(handleStoreNotification)으로 같은 revokeOrder 가 적용된다
      if (order.provider.startsWith('iap_')) throw badRequest('인앱결제는 스토어(App Store/Google Play)에서 환불이 진행돼요.');
      // 그로블은 환불 API 가 없다 — 판매자 화면에서 환불하면 payment.refunded 웹훅으로 같은 revokeOrder 가 적용된다
      if (order.provider === 'groble') throw badRequest('그로블 결제는 그로블 판매자 화면에서 환불해 주세요. 환불되면 지급분이 자동으로 회수돼요.');
      const gateway = gateways.byId[order.provider as keyof Gateways['byId']];
      // 질문권 팩은 미사용 유상 질문권 비율만큼만 부분 환불 (PAYMENTS.md 환불 정책)
      const [product] = await db.select().from(products).where(eq(products.id, order.productId));
      let cancelAmount: number | undefined;
      if (product?.type === 'credit_pack' && product.credits > 0) {
        const paid = (await db.select({ paidCredits: users.paidCredits }).from(users).where(eq(users.id, order.userId)))[0]?.paidCredits ?? 0;
        const unused = Math.min(product.credits, paid);
        if (unused === 0) throw conflict('이미 모두 사용한 질문권은 환불할 수 없어요.');
        if (unused < product.credits) cancelAmount = Math.floor((order.amount * unused) / product.credits);
      }
      if (order.providerPaymentKey) await gateway.cancel({ paymentKey: order.providerPaymentKey, reason, amount: cancelAmount });
      await revokeAndNotify(order, 'refunded', reason, cancelAmount);
      return orderDto((await db.select().from(orders).where(eq(orders.id, order.id)))[0]!);
    },

    // ── 권한(entitlements.ts) ───────────────────────────────────
    setReadingCheck: core.setReadingCheck,
    setFulfilledListener: core.setFulfilledListener,
    setGrantReadingCheck: core.setGrantReadingCheck,
    hasEntitlement,
    isPremium,
    isAdmin,
    redeemTicket,
    ticketCount,

    // ── 질문권(credits.ts) ──────────────────────────────────────
    consumeCredits,
    refundAiFailure,
    grantDailyCapped,
    writeFreeCredits,
    grantFreeCredits,
    wallet,
  };
}

export type CommerceService = ReturnType<typeof createCommerceService>;
