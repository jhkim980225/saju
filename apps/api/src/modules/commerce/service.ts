/**
 * 커머스 코어 — 상품 / 주문 / 결제 승인 / 지급(fulfillment) / 질문권 원장 / 권한(entitlement).
 * 결제사 연동은 providers/* 게이트웨이가 담당하고, 여기서는 금액 검증과 지급의 원자성을 보장한다.
 */
import { and, asc, count, desc, eq, gte, inArray, like, ne, notInArray, sql } from 'drizzle-orm';
import type { CheckoutDto, IapRejectDetails, OrderCreateDto, OrderDto, PaymentProvider, PaymentResultDto, ProductDto, RefundReason, WalletDto } from '@saju/shared';
import { ERROR_CODES, REFUND_REASON_LABEL, REFUND_UNOPENED_DAYS } from '@saju/shared';
import type { AppConfig } from '../../config/env.js';
import { safeErrorText } from '../../lib/log.js';
import { atomic, type Unit } from '../../db/atomic.js';
import { isUniqueViolation, type Db } from '../../db/client.js';
import { createOpsAlert } from '../../lib/alert.js';
import type { OpsService } from '../ops/service.js';
import { creditLedger, entitlements, orders, products, profiles, users, webhookEvents, type Order, type Product } from '../../db/schema.js';
import { AppError, badRequest, conflict, forbidden, insufficientCredits, notConfigured, notFound } from '../../lib/errors.js';
import { newId, newOrderId } from '../../lib/ids.js';
import { CATALOG } from './catalog.js';
import type { Gateways } from './providers/index.js';
import { GatewayError } from './providers/types.js';

type Channel = 'web' | 'ios' | 'android' | 'toss' | 'system';

/** 결제 지급 완료 — 지급된 권한 키와 주문의 대상 프로필 */
export interface FulfilledEvent {
  userId: string;
  entitlements: string[];
  profileId?: string;
  partnerProfileId?: string;
}

const DAY = 86_400_000;
const KST_OFFSET = 9 * 3_600_000;
/** 오늘(KST) 0시의 epoch ms */
export const startOfSeoulDay = (now = Date.now()) => Math.floor((now + KST_OFFSET) / DAY) * DAY - KST_OFFSET;

/**
 * 결제창 링크로 결제하는 결제사(그로블)는 같은 주문으로 두 번 결제하는 것을 막지 못한다(ref 는 멱등 키가 아니다).
 * 그래서 같은 상품·같은 대상의 결제를 이 시간 안에 다시 시작하면 새 주문을 만들지 않고 진행 중인 주문으로 안내한다(409 PAYMENT_IN_PROGRESS)
 */
export const CHECKOUT_RESUME_WINDOW_MS = 30 * 60_000;
/**
 * 한 사용자가 24시간 안에 만들 수 있는 미결제 주문(결제 대기·실패·취소) 수 — 결제하지 않은 주문을 끝없이 만들어
 * D1 저장 공간을 채우는 것을 막는다(보안 점검 2026-11-30). 실패·취소도 세야 '만들고 바로 실패 처리'로 우회하지 못한다
 */
export const MAX_UNPAID_ORDERS_PER_DAY = 30;

/**
 * 결제 확인 화면에 이 시간 넘게 머문 그로블 대기 주문만 '결제를 기다리는 주문'(awaitingAt)으로 표시한다.
 * 결제창 진입 페이지에서 결제하지 않고 돌아와 바로 떠난 주문에 결제 확인 지연 알림이 가지 않게 한다
 */
export const AWAITING_MARK_AFTER_MS = 20_000;

/** AI 장애 환급 — 사용자마다 하루(KST) 최대 횟수. 장애가 아닌데 환급이 되풀이되는 경우(실패 유도 등)를 막는다 */
export const AI_REFUND_DAILY_LIMIT = 5;
/** 원장(credit_ledger.ref_type)에 남기는 AI 장애 환급 표시 — 하루 환급 횟수를 이것으로 센다 */
export const AI_REFUND_REF = 'ai_refund';

/**
 * webhook_events 의 표시 행 종류(event_type)
 *  - DUPLICATE_PAYMENT: 지급하지 않은 결제(같은 주문에 결제가 한 번 더 들어옴·이미 가진 콘텐츠를 다시 결제) — 운영자가 환불한다
 *  - DUPLICATE_EVENT: 이미 처리한 웹훅·스토어 알림을 다시 받음(중계·결제사 재전송). 다시 처리하지 않고 받은 시각만 남긴다 —
 *    id 는 '<처음 이벤트 키>#dup:<n>', payload 는 { of: 처음 이벤트 키, type: 이벤트 종류 } 뿐이고 결제자 정보는 넣지 않는다.
 *    한 이벤트에 DUPLICATE_EVENT_MAX 줄까지만 남기고, 정리 작업(ops cleanup)이 EVENT_RETENTION_MS.duplicate 가 지나면 지운다
 * 관리자 운영 상태(modules/adminOps)의 '결제 웹훅 최근 수신'이 둘 다 보여 준다
 */
export const DUPLICATE_PAYMENT_TYPE = 'DUPLICATE_PAYMENT';
export const DUPLICATE_EVENT_TYPE = 'DUPLICATE_EVENT';
export const DUPLICATE_EVENT_MAX = 5;

type FulfilledListener = (e: FulfilledEvent) => Promise<void> | void;
/** 결과 하나를 여는 상품(타로·택일)의 소유·상품 일치 확인 — 맞지 않으면 예외 */
type ReadingCheck = (userId: string, readingId: string, productId: string) => Promise<void> | void;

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

export const requiresProfile = (p: Pick<Product, 'grants'>) => p.grants.some((g) => g.startsWith('report:'));
export const requiresPartner = (p: Pick<Product, 'grants'>) => p.grants.includes('report:compatibility') || p.grants.includes('report:compat_mini');
/** 두 사람을 정해야만 살 수 있는 상품(미니 궁합) — 궁합 리포트와 달리 1회권으로 맡아 두지 않는다 */
export const requiresPair = (p: Pick<Product, 'grants'>) => p.grants.includes('report:compat_mini');
/** 타로 상세 리딩처럼 특정 리딩 하나를 여는 상품 */
export const requiresReading = (p: Pick<Product, 'grants'>) => p.grants.includes('tarot:reading') || p.grants.includes('taekil:reading');

/** 현재 판매가. 가격은 고정이라 날짜와 상관없이 상품 가격 그대로다(now 는 호출부 호환용으로만 받는다) */
export function currentPrice(p: Product, _now = Date.now()): number {
  return p.price;
}

/**
 * 원장에 적을 잔액 — 같은 묶음(batch) 안에서 잔액 갱신 바로 뒤에 넣으면 갱신된 값을 읽는다.
 * (drizzle 의 D1 batch 는 db.run(sql) 원시 문장에 인자가 있으면 실패해, insert 의 값 자리에 하위 쿼리로 넣는다)
 */
export const balanceNow = (userId: string) => sql<number>`(select ${users.credits} from ${users} where ${users.id} = ${userId})`;

export function compatKey(a: string, b: string) {
  const [x, y] = [a, b].sort();
  return `report:compatibility:${x}:${y}`;
}

/** 미니 궁합 권한 키 — 궁합 리포트처럼 두 사람의 순서와 무관하다 */
export function compatMiniKey(a: string, b: string) {
  const [x, y] = [a, b].sort();
  return `report:compat_mini:${x}:${y}`;
}

export function createCommerceService(config: AppConfig, db: Db, gateways: Gateways, ops?: OpsService) {
  /** 운영자가 처리해야 하는 결제(환불 필요) 알림 — 웹훅 처리 안에서 보내고 끝날 때까지 기다린다 */
  const alert = ops?.alert ?? createOpsAlert(config);
  const getProduct = async (id: string): Promise<Product> => {
    const [p] = await db.select().from(products).where(and(eq(products.id, id), eq(products.active, true)));
    if (!p) throw notFound('상품을 찾을 수 없어요.');
    return p;
  };

  const paidCount = async (userId: string, productId: string) =>
    (await db.select({ n: count() }).from(orders).where(and(eq(orders.userId, userId), eq(orders.productId, productId), eq(orders.status, 'paid'))))[0]?.n ?? 0;

  const productDto = async (p: Product, userId?: string): Promise<ProductDto> => {
    const price = currentPrice(p);
    const purchasable = !p.comingSoon && (p.perUserLimit === null || !userId || (await paidCount(userId, p.id)) < p.perUserLimit);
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
      badge: p.badge,
      comingSoon: p.comingSoon,
      iosProductId: p.iosProductId,
      androidProductId: p.androidProductId,
    };
  };

  /**
   * 사주 없이 먼저 결제해 리포트 대상이 아직 정해지지 않은 주문인가(2026-12-15) — 저장한 사주가 하나도 없는 회원은 결제부터 하고,
   * 사주를 저장하면 그 사주로 리포트가 열린다(assignPendingTargets). 주문 metadata 의 pendingTarget 으로 표시한다
   */
  const isPendingTarget = (o: Pick<Order, 'status' | 'metadata'>) => o.status === 'paid' && o.metadata?.pendingTarget === true;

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

  /** 같은 상품을 두 번 샀는지 볼 때 쓰는 주문 대상(프로필·상대·결과·연도) */
  const targetOf = (o: Order) => {
    const m = (o.metadata ?? {}) as Record<string, unknown>;
    return JSON.stringify([o.productId, m.profileId ?? null, m.partnerProfileId ?? null, m.readingId ?? null, m.year ?? null]);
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

  const getOwnedOrder = async (userId: string, orderId: string): Promise<Order> => {
    const [o] = await db.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, userId)));
    if (!o) throw notFound('주문을 찾을 수 없어요.');
    return o;
  };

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

  // ── 질문권 원장 ─────────────────────────────────────────────
  /**
   * 잔액 갱신(묶음에 넣기) — 누적은 SQL 로 해 동시 요청끼리 잔액을 덮어쓰지 않고,
   * 원장의 잔액은 같은 묶음 안에서 갱신 직후 사용자 행을 읽어 적는다
   */
  const addCredits = (u: Unit, userId: string, delta: number, opts: { reason: string; source: 'paid' | 'free'; channel: Channel; memo?: string; refType?: string; refId?: string }) => {
    u.write(
      db
        .update(users)
        .set({ credits: sql`${users.credits} + ${delta}`, ...(opts.source === 'paid' ? { paidCredits: sql`${users.paidCredits} + ${delta}` } : {}), updatedAt: Date.now() })
        .where(eq(users.id, userId)),
    );
    u.write(
      db.insert(creditLedger).values({
        id: newId(),
        userId,
        delta,
        reason: opts.reason,
        source: opts.source,
        channel: opts.channel,
        memo: opts.memo ?? null,
        refType: opts.refType ?? null,
        refId: opts.refId ?? null,
        balanceAfter: balanceNow(userId),
      }),
    );
  };

  const grantEntitlement = (u: Unit, userId: string, key: string, orderId: string | null, expiresAt: number | null = null) => {
    u.write(db.insert(entitlements).values({ id: newId(), userId, key, orderId, expiresAt }).onConflictDoNothing());
  };

  /** 주문이 실행 시점에도 이 상태들 중 하나여야 한다 */
  const expectOrderStatus = (u: Unit, orderId: string, statuses: string[]) =>
    u.expect(sql`exists (select 1 from ${orders} where ${orders.id} = ${orderId} and ${inArray(orders.status, statuses)})`);
  const orderStatus = async (orderId: string) => (await db.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId)))[0]?.status;

  /** grants 템플릿 → 이 주문의 실제 권한 키 (지급·환불 철회 공용) */
  const entitlementKeys = (product: Product, order: Order): string[] => {
    const meta = (order.metadata ?? {}) as { profileId?: string; partnerProfileId?: string; readingId?: string };
    // 사주 없이 먼저 결제한 주문 — 사주에 묶이는 리포트 권한은 'pending:<템플릿>:<주문 ID>' 로 맡아 두었다가 사주가 정해지면 실제 키로 바꾼다
    const pending = (g: string) => `pending:${g}:${order.id}`;
    return product.grants.map((g) => {
      if (g === 'ticket:compatibility') return `ticket:compatibility:${order.id}`;
      if (g === 'report:compatibility') return meta.profileId && meta.partnerProfileId ? compatKey(meta.profileId, meta.partnerProfileId) : `ticket:compatibility:${order.id}`;
      if (g === 'report:compat_mini') return compatMiniKey(String(meta.profileId), String(meta.partnerProfileId));
      if (g.startsWith('report:yearly:')) return meta.profileId ? `report:yearly:${meta.profileId}:${g.split(':')[2]}` : pending(g);
      if (g === 'tarot:reading') return `tarot:reading:${meta.readingId}`;
      if (g === 'taekil:reading') return `taekil:reading:${meta.readingId}`;
      return meta.profileId || !g.startsWith('report:') ? `${g}:${meta.profileId}` : pending(g);
    });
  };

  /** 다시 사면 새로 받는 것이 있는 상품(질문권 팩) — 같은 결제창으로 한 번 더 결제해도 새 주문으로 지급하면 된다 */
  const isRepeatable = (p: Product) => p.type === 'credit_pack' && p.perUserLimit === null && p.grants.length === 0;

  /**
   * 이 상품을 이 대상(프로필·리딩)으로 사면 받을 리포트·풀이를 이미 모두 가졌나 — 다시 결제할 이유가 없으면 true.
   * 리포트에 덤으로 딸린 질문권은 따지지 않는다(질문권만 더 필요하면 질문권 팩을 산다).
   * 질문권 팩·구독, 1회권(ticket)처럼 주문마다 새로 생기는 권한이 든 상품은 false
   */
  const ownsAllGrants = async (userId: string, product: Product, metadata: unknown) => {
    if (product.type !== 'one_time') return false;
    const keys = entitlementKeys(product, { id: '', metadata } as Order);
    if (keys.length === 0 || keys.some((k) => k.startsWith('ticket:') || k.startsWith('pending:') || k.includes('undefined'))) return false;
    const now = Date.now();
    // 평생 사주분석서(report:lifetime)는 미니 리포트(report:mini)가 여는 섹션을 모두 연다 — 평생 권한이 있으면 미니도 가진 것으로 본다(계정당 1회 기회를 헛되이 쓰지 않게)
    // 미니 궁합(report:compat_mini)이 여는 섹션은 같은 두 사람의 궁합 리포트(report:compatibility)로도 열린다
    const covering = (k: string) =>
      k.startsWith('report:mini:') ? [k, `report:lifetime:${k.slice('report:mini:'.length)}`] : k.startsWith('report:compat_mini:') ? [k, `report:compatibility:${k.slice('report:compat_mini:'.length)}`] : [k];
    const rows = await db.select({ key: entitlements.key, expiresAt: entitlements.expiresAt }).from(entitlements).where(and(eq(entitlements.userId, userId), inArray(entitlements.key, keys.flatMap(covering))));
    const owned = new Set(rows.filter((r) => r.expiresAt === null || r.expiresAt > now).map((r) => r.key));
    return keys.every((k) => covering(k).some((c) => owned.has(c)));
  };

  /**
   * 이 주문으로 지급(회수)할 질문권 수. 토스 미니앱 결제(iap_toss)는 리포트·타로에 딸린 질문권을 지급하지 않는다 —
   * 토스 첫 버전에는 AI 상담이 없어 쓸 곳이 없고, 상점 설명에도 질문권이 없다(설명과 지급 내용을 맞춘다). 질문권 팩은 그대로 지급한다
   */
  const creditsFor = (product: Pick<Product, 'type' | 'credits'>, toss: boolean) => (toss && product.type !== 'credit_pack' ? 0 : product.credits);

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
   * 회수할 주문의 권한 정리(묶음에 넣기). 권한 행은 (사용자, 키)마다 하나라 먼저 지급한 주문 ID 만 남는다.
   * 평생 사주분석서를 산 뒤 신년 패키지를 산 경우처럼 두 주문이 같은 키를 주면, 먼저 산 주문을 환불해도
   * 다른 유효(paid) 주문이 주는 권한은 지우지 않고 그 주문으로 넘긴다. 넘겨받을 주문이 없는 권한만 지운다.
   * 넘겨받는 주문이 묶음 실행 시점에도 paid 여야 한다(두 주문이 동시에 환불되면 다시 판단해 둘 다 지운다)
   */
  const releaseEntitlements = async (u: Unit, order: Order) => {
    const held = await db.select({ id: entitlements.id, key: entitlements.key, userId: entitlements.userId }).from(entitlements).where(eq(entitlements.orderId, order.id));
    if (held.length > 0) {
      // 권한 행의 주인 기준으로 넘겨받을 주문을 찾는다 — 권한을 가진 사람 자신의 다른 유효 주문만 그 권한을 넘겨받는다
      // (다른 사람의 주문이 이 권한을 떠받치지 않게. 지금은 권한을 늘 주문한 사람에게 주므로 주문한 사람 기준과 결과가 같다)
      const owners = [...new Set(held.map((h) => h.userId))];
      const others = await db
        .select()
        .from(orders)
        .where(and(inArray(orders.userId, owners), eq(orders.status, 'paid'), ne(orders.id, order.id)))
        .orderBy(asc(orders.paidAt), asc(orders.id));
      const productRows = others.length > 0 ? await db.select().from(products).where(inArray(products.id, [...new Set(others.map((o) => o.productId))])) : [];
      const productById = new Map(productRows.map((p) => [p.id, p]));
      for (const row of held) {
        const heir = others.find((o) => {
          const p = productById.get(o.productId);
          return o.userId === row.userId && p ? entitlementKeys(p, o).includes(row.key) : false;
        });
        if (!heir) continue;
        expectOrderStatus(u, heir.id, ['paid']);
        u.write(db.update(entitlements).set({ orderId: heir.id }).where(and(eq(entitlements.id, row.id), eq(entitlements.orderId, order.id))));
      }
    }
    u.write(db.delete(entitlements).where(eq(entitlements.orderId, order.id)));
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
   * 스토어·결제사가 무효화(환불·취소)한 거래 표시 — 앱이 검증하기 전에(또는 결제 완료 알림보다 먼저) 환불된 구매를 나중에 지급하지 않도록.
   * payload 를 뒤지지 않고 기본 키(provider:voided:거래 키)로 바로 찾는다
   */
  const voidedKey = (provider: string, transactionId: string) => `${provider}:voided:${transactionId}`;
  const isVoided = async (provider: string, transactionId: string) => (await db.select({ id: webhookEvents.id }).from(webhookEvents).where(eq(webhookEvents.id, voidedKey(provider, transactionId)))).length > 0;

  type Granted = Awaited<ReturnType<typeof fulfill>>;

  /**
   * 지급 직후 알림(산 리포트 미리 만들기) — 리포트 서비스가 만들어진 뒤 setFulfilledListener 로 연결된다.
   * 결제 응답은 규칙 기반 본문 저장까지 기다린다(보관함에 바로 보이게). AI 다듬기는 뒤에서 이어진다
   */
  let fulfilledListener: FulfilledListener | null = null;
  const notifyFulfilled = async (order: Order, granted: Granted) => {
    if (!fulfilledListener || granted.entitlements.length === 0) return;
    const meta = (order.metadata ?? {}) as { profileId?: string; partnerProfileId?: string };
    try {
      await fulfilledListener({ userId: order.userId, entitlements: granted.entitlements, profileId: meta.profileId, partnerProfileId: meta.partnerProfileId });
    } catch (e) {
      // 결제·지급은 이미 끝났다 — 후처리 실패가 결제 응답을 깨지 않게 한다
      console.error('[commerce] 지급 후처리 실패', safeErrorText(e));
    }
  };

  /**
   * 결제 확정 + 지급을 한 묶음(atomic)으로 원자적으로 처리한다.
   * - pending/failed 주문만 paid 로 바꾼다(실행 시점 상태 확인) → 동시 승인·웹훅 경쟁에서도 지급은 정확히 1회
   * - 계정당 구매 한도를 묶음 실행 시점에 다시 확인한다(주문 생성 시점 확인만으로는 우회 가능)
   * - 묶음이 실행된 뒤에만 지급 알림을 보낸다(웹 승인·인앱결제·웹훅 모두 여기를 지난다)
   */
  type Payment = { paymentKey: string | null; method: string | null; paidAt: number };
  type Settled = { ok: true; granted: Granted } | { ok: false; reason: 'ALREADY_SETTLED' | 'PER_USER_LIMIT' | 'VOIDED' };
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

  const balance = async (userId: string) => (await db.select({ credits: users.credits }).from(users).where(eq(users.id, userId)))[0]?.credits ?? 0;

  // ── 웹훅·스토어 알림 이벤트 기록 (webhook_events, 멱등) ─────────────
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

  // ── 앱 인앱결제 ─────────────────────────────────────────────
  type IapPlatform = 'ios' | 'android';
  type IapRejectReason = IapRejectDetails['reason'];
  const IAP_REJECT_BASE: Record<IapRejectReason, string> = {
    PER_USER_LIMIT: '이미 구매한 상품이에요. (계정당 1회)',
    ALREADY_OWNED: '이미 구매한 콘텐츠예요. 보관함에서 바로 볼 수 있어요.',
    NOT_FOR_SALE: '지금은 판매하지 않는 상품이에요.',
    REVOKED: '환불되었거나 취소된 구매예요.',
  };
  /**
   * 인앱결제로 지급할 수 없는 구매 — 앱이 스토어 거래를 어떻게 마무리할지(details.finish) 함께 알린다.
   * iOS 는 끝내지 않은 소모성 거래가 저절로 환불되지 않고 앱을 열 때마다 다시 검증되므로 거래를 끝내고 App Store 환불 요청을 안내한다.
   * Android 는 3일 안에 확인하지 않은 구매를 Google 이 자동 환불하므로 거래를 그대로 둔다. 이미 환불된 거래(REVOKED)는 둘 다 끝낸다.
   * checkOnly(결제 전 확인)는 아직 결제하지 않았으므로 환불 안내를 붙이지 않는다
   */
  const iapReject = (platform: IapPlatform, reason: IapRejectReason, checkOnly = false) => {
    const finish = reason === 'REVOKED' || platform === 'ios';
    const refund =
      checkOnly || reason === 'REVOKED'
        ? ''
        : platform === 'ios'
          ? ' 지급하지 않은 결제는 App Store 구매 내역(reportaproblem.apple.com)에서 환불을 요청해 주세요.'
          : ' 스토어 결제를 확정하지 않았으니 3일 안에 자동으로 환불돼요.';
    const details: IapRejectDetails & { code?: string } = { reason, finish, ...(reason === 'REVOKED' ? { code: 'REVOKED' } : {}) };
    return reason === 'REVOKED' ? new AppError(402, ERROR_CODES.PAYMENT_FAILED, IAP_REJECT_BASE[reason], details) : conflict(`${IAP_REJECT_BASE[reason]}${refund}`, details);
  };
  /** 주문 실패 사유 → 인앱결제 거절 사유. 다시 검증해도 같은 답을 주는(멱등) 데 쓴다 */
  const IAP_REJECT_REASONS = new Set<string>(['PER_USER_LIMIT', 'ALREADY_OWNED', 'NOT_FOR_SALE']);
  /** iOS 에서 지급하지 않은 결제 — 고객이 App Store 에 환불을 요청해야 한다. 운영자가 문의에 대응할 수 있게 거래마다 한 번 알린다 */
  const alertIapUnfulfilled = async (provider: string, orderId: string, transactionId: string, reason: IapRejectReason) => {
    if (provider !== 'iap_apple') return; // Google 은 확인하지 않은 구매를 3일 안에 자동 환불한다
    const inserted = await db
      .insert(webhookEvents)
      .values({ id: `${provider}:duplicate:${transactionId}`, provider, eventType: DUPLICATE_PAYMENT_TYPE, payload: { orderId, reason }, processedAt: Date.now() })
      .onConflictDoNothing()
      .returning({ id: webhookEvents.id });
    if (inserted.length > 0) await alert(`⚠️ 지급하지 않은 App Store 결제(${reason}) — 고객에게 App Store 환불 요청을 안내했어요. 주문 ${orderId}, 거래 ${transactionId}`);
  };
  /** 스토어 상품 ID → 카탈로그 상품(판매 중지 상품 포함 — 판매 여부는 호출하는 쪽이 판단한다) */
  const productByStoreId = async (platform: IapPlatform, storeProductId: string) =>
    (await db.select().from(products).where(platform === 'ios' ? eq(products.iosProductId, storeProductId) : eq(products.androidProductId, storeProductId)))[0];
  /**
   * 인앱결제 대상 확인 — 리포트 상품인데 대상 프로필이 오지 않았으면(앱의 끊긴 결제 복구에서 대상 기록을 잃은 경우) 대표 프로필로 채운다.
   * 대상이 내 것인지, 리딩 상품이면 내 리딩인지 확인한다. 반환값은 주문 metadata 다
   */
  const resolveIapTarget = async (userId: string, product: Product, input: { profileId?: string; readingId?: string }) => {
    // 두 사람을 정해야 하는 상품(미니 궁합)은 인앱결제가 상대 사주를 받지 않아 팔 수 없다 — 결제 전 확인에서 막는다
    if (requiresPair(product)) throw badRequest('이 상품은 달달사주 웹에서 살 수 있어요.');
    let profileId = input.profileId;
    if (requiresProfile(product)) {
      if (!profileId) {
        const [primary] = await db
          .select({ id: profiles.id })
          .from(profiles)
          .where(eq(profiles.userId, userId))
          .orderBy(desc(profiles.isPrimary), asc(profiles.createdAt))
          .limit(1);
        profileId = primary?.id;
      }
      if (!profileId) throw badRequest('리포트를 받을 사주를 먼저 저장해 주세요. 저장한 뒤 앱을 다시 열면 결제가 이어서 반영돼요.');
      await assertOwnedProfile(userId, profileId);
    }
    await assertReading(userId, product, input.readingId);
    return { profileId: requiresProfile(product) ? profileId : undefined, readingId: input.readingId };
  };
  /** 결제해도 지급할 수 없는 사유(판매 중지·출시 예정·한도 초과·이미 가진 콘텐츠). 없으면 null */
  const iapBlocker = async (userId: string, product: Product, metadata: { profileId?: string; readingId?: string }): Promise<IapRejectReason | null> => {
    if (!product.active || product.comingSoon) return 'NOT_FOR_SALE';
    if (product.perUserLimit !== null && (await paidCount(userId, product.id)) >= product.perUserLimit) return 'PER_USER_LIMIT';
    if (await ownsAllGrants(userId, product, metadata)) return 'ALREADY_OWNED';
    return null;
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
      if (gateway.checkoutUrl && !gateway.productRef?.(product.id)) throw notConfigured(`${product.name} 결제창`, gateway.envKeys);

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
        if (fulfilledListener) {
          try {
            await fulfilledListener({ userId, entitlements: after, profileId, partnerProfileId: undefined });
          } catch (e) {
            // 대상은 이미 정해졌다 — 미리 만들기 실패가 응답을 깨지 않게 한다(리포트는 열 때 다시 만든다)
            console.error('[commerce] 대상 지정 후처리 실패', safeErrorText(e));
          }
        }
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

    /**
     * 앱 인앱결제 — 스토어 결제창을 띄우기 전 확인. 스토어는 결제가 끝난 뒤에야 서버가 검증하므로,
     * 지급할 수 없는 구매(판매 중지·출시 예정·한도 초과·이미 가진 콘텐츠, 대상 프로필·리딩 오류)는 결제 전에 여기서 막는다
     */
    async checkIap(userId: string, input: { platform: IapPlatform; productId: string; profileId?: string; readingId?: string }): Promise<{ ok: true }> {
      const [user] = await db.select().from(users).where(eq(users.id, userId));
      if (!user || user.provider === 'guest') throw forbidden('구매 내역을 안전하게 보관하려면 로그인이 필요해요.');
      const verifier = gateways.iap[input.platform];
      if (!verifier.isConfigured()) throw notConfigured(input.platform === 'ios' ? 'App Store 결제' : 'Google Play 결제', verifier.envKeys);
      const product = await productByStoreId(input.platform, input.productId);
      if (!product) throw notFound('스토어 상품과 연결된 상품이 없어요.');
      if (!product.active || product.comingSoon) throw iapReject(input.platform, 'NOT_FOR_SALE', true);
      const metadata = await resolveIapTarget(userId, product, input);
      const blocker = await iapBlocker(userId, product, metadata);
      if (blocker) throw iapReject(input.platform, blocker, true);
      return { ok: true };
    },

    /**
     * 앱 인앱결제 영수증 검증 → 주문 생성 + 지급 (거래 ID 로 멱등).
     * 같은 거래를 다시 검증하면 그 주문의 최종 상태로 같은 답을 준다 — 지급했으면 200, 지급하지 않았으면 같은 거절(details.finish 포함).
     * 결제는 이미 끝난 뒤라, 이미 처리한 거래는 대상 확인보다 먼저 찾아 답한다(복구 때 대상 기록을 잃어도 이미 지급한 거래는 마무리된다)
     */
    async verifyIap(userId: string, input: { platform: IapPlatform; productId: string; receipt: string; profileId?: string; readingId?: string }): Promise<PaymentResultDto> {
      const [user] = await db.select().from(users).where(eq(users.id, userId));
      if (!user || user.provider === 'guest') throw forbidden('구매 내역을 안전하게 보관하려면 로그인이 필요해요.');
      const verifier = gateways.iap[input.platform];
      if (!verifier.isConfigured()) throw notConfigured(input.platform === 'ios' ? 'App Store 결제' : 'Google Play 결제', verifier.envKeys);
      const product = await productByStoreId(input.platform, input.productId);
      if (!product) throw notFound('스토어 상품과 연결된 상품이 없어요.');
      let v;
      try {
        v = await verifier.verify({ productId: input.productId, receipt: input.receipt });
      } catch (e) {
        if (e instanceof GatewayError) throw new AppError(402, ERROR_CODES.PAYMENT_FAILED, e.message);
        throw e;
      }
      const provider = input.platform === 'ios' ? 'iap_apple' : 'iap_google';
      const pay = { paymentKey: v.transactionId, method: 'IAP', paidAt: v.purchasedAt };
      const findByTransaction = async () => (await db.select().from(orders).where(and(eq(orders.provider, provider), eq(orders.providerPaymentKey, v.transactionId))))[0];

      /** 이 거래의 주문을 끝까지 처리하고 최종 상태로 답한다 — 대기 주문이면 지급을 시도한다(동시 요청끼리도 settle 이 1회만 지급) */
      const answer = async (order: Order): Promise<PaymentResultDto> => {
        if (order.userId !== userId) throw conflict('다른 계정에서 이미 사용된 구매예요.');
        let granted: Granted = EMPTY_GRANT;
        if (order.status === 'pending') {
          const settled = await settle(order, pay, input.platform);
          if (settled.ok) granted = settled.granted;
          else if (settled.reason === 'PER_USER_LIMIT') await failIfPending(order.id, 'PER_USER_LIMIT');
          else if (settled.reason === 'VOIDED') await failIfPending(order.id, 'REVOKED');
        }
        const current = await getOwnedOrder(userId, order.id);
        if (current.status === 'paid') return { order: orderDto(current), granted, creditsBalance: await balance(userId) };
        if (current.status === 'refunded' || current.status === 'canceled' || current.failureReason === 'REVOKED') throw iapReject(input.platform, 'REVOKED');
        if (current.status === 'failed' && current.failureReason && IAP_REJECT_REASONS.has(current.failureReason)) {
          const reason = current.failureReason as IapRejectReason;
          await alertIapUnfulfilled(provider, current.id, v.transactionId, reason);
          throw iapReject(input.platform, reason);
        }
        throw new AppError(402, ERROR_CODES.PAYMENT_FAILED, '결제를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.');
      };

      const existing = await findByTransaction();
      if (existing) return answer(existing);
      if (await isVoided(provider, v.transactionId)) throw iapReject(input.platform, 'REVOKED');
      const metadata = await resolveIapTarget(userId, product, input);
      // 지급할 수 없는 구매(판매 중지·한도 초과·이미 가진 콘텐츠)도 주문을 failed 로 남긴다 — 다시 검증해도 같은 답을 주고, 환불 문의에 쓸 기록이 된다
      const blocker = await iapBlocker(userId, product, metadata);
      try {
        await db.insert(orders).values({
          id: newOrderId(),
          userId,
          productId: product.id,
          orderName: product.name,
          amount: currentPrice(product),
          status: blocker ? 'failed' : 'pending',
          failureReason: blocker,
          provider,
          providerPaymentKey: v.transactionId,
          method: 'IAP',
          metadata,
        });
      } catch (e) {
        // 같은 거래가 동시에 검증되는 경우(유니크 인덱스) — 먼저 들어간 주문으로 답한다
        if (!isUniqueViolation(e)) throw e;
      }
      return answer((await findByTransaction())!);
    },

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

    /**
     * 스토어 서버 알림(App Store Server Notifications V2 / Google Play RTDN) — 스토어 환불·취소를 지급분에 반영.
     * 회수는 관리자 환불과 같은 revokeOrder 를 쓰고(스토어가 이미 환불했으므로 결제사 취소 호출은 없음), 알림 ID 로 멱등.
     * 외부 호출 없이 DB 만 다루므로 바로 응답한다. 모르는 유형·우리 주문이 없는 알림은 기록만 하고 성공 응답.
     */
    async handleStoreNotification(platform: 'ios' | 'android', headers: Record<string, string | string[] | undefined>, body: unknown) {
      const source = gateways.notifications[platform];
      if (!source.isConfigured()) throw notConfigured(platform === 'ios' ? 'App Store 서버 알림' : 'Google Play 실시간 개발자 알림', source.envKeys);
      const n = await source.parse({ headers, body });
      const provider = platform === 'ios' ? 'iap_apple' : 'iap_google';
      const eventKey = `${provider}:${n.id}`;
      if (await alreadyProcessed(eventKey, provider, n.type, n.raw)) return { duplicate: true, type: n.type, applied: false };

      let applied = false;
      let revokedOrder: Order | undefined;
      if (n.action !== 'none' && n.transactionIds.length > 0) {
        const [order] = await db.select().from(orders).where(and(eq(orders.provider, provider), inArray(orders.providerPaymentKey, n.transactionIds)));
        if (n.action === 'revoke') revokedOrder = order;
        applied = await atomic(db, async (u) => {
          let changed = false;
          if (n.action === 'revoke') {
            if (order) changed = await revokeOrder(u, order, n.revokeStatus ?? 'refunded', n.reason);
            // 앱이 아직 검증(/payments/iap/verify)하지 않은 구매도 있다 — 나중에 검증 요청이 와도 지급하지 않도록 표시
            for (const txId of n.transactionIds) {
              u.write(db.insert(webhookEvents).values({ id: voidedKey(provider, txId), provider, eventType: 'VOIDED', payload: { notification: n.id, reason: n.reason }, processedAt: Date.now() }).onConflictDoNothing());
            }
          } else {
            if (order) changed = await restoreOrder(u, order);
            for (const txId of n.transactionIds) u.write(db.delete(webhookEvents).where(eq(webhookEvents.id, voidedKey(provider, txId))));
          }
          return changed;
        });
      }
      if (applied && revokedOrder) notifyRevoked(revokedOrder, n.revokeStatus ?? 'refunded', n.reason);
      await markProcessed(eventKey);
      return { duplicate: false, type: n.type, applied };
    },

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

    // ── 권한 ───────────────────────────────────────────────────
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

    async hasEntitlement(userId: string, key: string): Promise<boolean> {
      const now = Date.now();
      const [row] = await db.select().from(entitlements).where(and(eq(entitlements.userId, userId), eq(entitlements.key, key)));
      return Boolean(row && (row.expiresAt === null || row.expiresAt > now));
    },
    /** 전체 이용 — 기간 이용권이 살아 있거나 관리자(role=admin). 관리자는 운영 점검을 위해 모든 유료 콘텐츠를 연다 */
    async isPremium(userId: string): Promise<boolean> {
      const [u] = await db.select({ premiumUntil: users.premiumUntil, role: users.role }).from(users).where(eq(users.id, userId));
      return Boolean(u && (u.role === 'admin' || (u.premiumUntil && u.premiumUntil > Date.now())));
    },
    /** 관리자 계정인지 — 관리자는 AI 상담·꿈풀이에서 질문권을 쓰지 않는다 */
    async isAdmin(userId: string): Promise<boolean> {
      const [u] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId));
      return u?.role === 'admin';
    },
    /** 1회권(ticket) 사용 → 실제 권한으로 전환. 사용 가능한 티켓이 없으면 false */
    async redeemTicket(userId: string, kind: 'compatibility', newKey: string): Promise<boolean> {
      return atomic(db, async (u) => {
        const [ticket] = await db
          .select()
          .from(entitlements)
          .where(and(eq(entitlements.userId, userId), like(entitlements.key, `ticket:${kind}:%`)))
          .orderBy(asc(entitlements.createdAt))
          .limit(1);
        if (!ticket) return false;
        // 같은 1회권을 두 요청이 함께 쓰지 않게 — 실행 시점에도 남아 있어야 한다(먼저 쓴 요청이 있으면 다음 1회권으로 다시)
        u.expect(sql`exists (select 1 from ${entitlements} where ${entitlements.id} = ${ticket.id})`);
        u.write(db.delete(entitlements).where(eq(entitlements.id, ticket.id)));
        grantEntitlement(u, userId, newKey, ticket.orderId);
        return true;
      });
    },
    async ticketCount(userId: string, kind: 'compatibility'): Promise<number> {
      return (await db.select({ id: entitlements.id }).from(entitlements).where(and(eq(entitlements.userId, userId), like(entitlements.key, `ticket:${kind}:%`)))).length;
    },

    // ── 질문권 ─────────────────────────────────────────────────
    /** 무상분부터 차감(유상분은 환불 대상으로 최대한 보존) */
    async consumeCredits(userId: string, amount: number, memo: string, refId?: string, refType: 'chat' | 'dream' = 'chat'): Promise<number> {
      await atomic(db, async (u) => {
        const [w] = await db.select({ credits: users.credits, paidCredits: users.paidCredits }).from(users).where(eq(users.id, userId));
        if (!w) throw notFound('사용자를 찾을 수 없어요.');
        if (w.credits < amount) throw insufficientCredits(amount, w.credits);
        const fromFree = Math.min(w.credits - w.paidCredits, amount);
        const fromPaid = amount - fromFree;
        // 나눈 몫이 실행 시점에도 그대로 남아 있어야 한다 — 동시 차감으로 줄었으면 다시 읽고 계산(모자라면 위에서 402)
        u.expect(
          sql`exists (select 1 from ${users} where ${users.id} = ${userId} and ${users.credits} - ${users.paidCredits} >= ${fromFree} and ${users.paidCredits} >= ${fromPaid})`,
        );
        // refType 으로 어디에 썼는지(상담 chat · 꿈풀이 dream) 원장만 보고 구분한다
        if (fromFree > 0) addCredits(u, userId, -fromFree, { reason: 'consume', source: 'free', channel: 'system', memo, refType, refId });
        if (fromPaid > 0) addCredits(u, userId, -fromPaid, { reason: 'consume', source: 'paid', channel: 'system', memo, refType, refId });
      });
      return balance(userId);
    },
    /**
     * AI 장애로 답하지 못한 상담·꿈풀이의 질문권 환급 — 사용자마다 하루(KST) AI_REFUND_DAILY_LIMIT 번까지.
     * 차감할 때와 같은 몫으로 돌려준다: 같은 refId 로 차감한 원장을 찾아 무상분은 무상으로, 유상분은 유상으로(환불할 수 있는 유상 잔액이 무상으로 바뀌지 않게).
     * refId 가 없거나 차감 기록을 찾지 못하면 전부 무상으로 돌려준다.
     * 원장의 환급 기록(refType=ai_refund)을 refId 단위로 세고(한 번 환급이 무상·유상 두 줄일 수 있다), 묶음 실행 시점에도 상한 안인지,
     * 같은 refId 를 이미 돌려주지 않았는지 다시 확인한다(동시 요청으로 넘지 않게).
     * 돌려줬으면 true, 상한에 걸리면 false(차감한 채로 둔다)
     */
    async refundAiFailure(userId: string, amount: number, memo: string, refId?: string): Promise<boolean> {
      const since = startOfSeoulDay();
      const todayRefunds = and(eq(creditLedger.userId, userId), eq(creditLedger.refType, AI_REFUND_REF), gte(creditLedger.createdAt, since));
      const refundCount = sql<number>`count(distinct coalesce(${creditLedger.refId}, ${creditLedger.id}))`;
      return atomic(db, async (u) => {
        const used = (await db.select({ n: refundCount }).from(creditLedger).where(todayRefunds))[0]?.n ?? 0;
        if (used >= AI_REFUND_DAILY_LIMIT) return false;
        u.expect(sql`(select ${refundCount} from ${creditLedger} where ${todayRefunds}) < ${AI_REFUND_DAILY_LIMIT}`);
        let paid = 0;
        if (refId) {
          const refundedAlready = and(eq(creditLedger.userId, userId), eq(creditLedger.refType, AI_REFUND_REF), eq(creditLedger.refId, refId));
          if ((await db.select({ id: creditLedger.id }).from(creditLedger).where(refundedAlready).limit(1)).length) return false;
          u.expect(sql`not exists (select 1 from ${creditLedger} where ${refundedAlready})`);
          const consumed = await db
            .select({ source: creditLedger.source, delta: creditLedger.delta })
            .from(creditLedger)
            .where(and(eq(creditLedger.userId, userId), eq(creditLedger.reason, 'consume'), eq(creditLedger.refId, refId)));
          paid = Math.min(amount, consumed.filter((r) => r.source === 'paid').reduce((n, r) => n - r.delta, 0));
        }
        const free = amount - paid;
        if (free > 0) addCredits(u, userId, free, { reason: 'bonus', source: 'free', channel: 'system', memo, refType: AI_REFUND_REF, refId });
        if (paid > 0) addCredits(u, userId, paid, { reason: 'bonus', source: 'paid', channel: 'system', memo, refType: AI_REFUND_REF, refId });
        return true;
      });
    },
    /**
     * 하루 한도가 있는 무상 지급(광고 보상) — since 이후 같은 memo 의 지급이 limit 번 미만일 때만, 묶음 실행 시점에도 확인한다.
     * 보상 요청이 동시에 여러 개 들어와도 한도를 넘지 않는다. 지급했으면 잔액, 한도에 걸리면 null
     */
    async grantDailyCapped(userId: string, amount: number, memo: string, limit: number, since: number): Promise<number | null> {
      if (!(await db.select({ id: users.id }).from(users).where(eq(users.id, userId))).length) throw notFound('사용자를 찾을 수 없어요.');
      const todays = and(eq(creditLedger.userId, userId), eq(creditLedger.reason, 'bonus'), eq(creditLedger.memo, memo), gte(creditLedger.createdAt, since));
      const granted = await atomic(db, async (u) => {
        const n = (await db.select({ n: count() }).from(creditLedger).where(todays))[0]?.n ?? 0;
        if (n >= limit) return false;
        u.expect(sql`(select count(*) from ${creditLedger} where ${todays}) < ${limit}`);
        addCredits(u, userId, amount, { reason: 'bonus', source: 'free', channel: 'system', memo });
        return true;
      });
      return granted ? balance(userId) : null;
    },
    /**
     * 다른 서비스의 원자적 쓰기(atomic) 묶음에 무상 질문권 지급을 넣는다(출석 보상 등) — 지급 조건 확인(guard)과
     * 지급이 같은 묶음에서 실행되게 할 때 쓴다. 잔액과 원장은 addCredits 와 같은 규칙으로 적는다
     */
    writeFreeCredits(u: Unit, userId: string, amount: number, opts: { memo: string; refType?: string; refId?: string }) {
      addCredits(u, userId, amount, { reason: 'bonus', source: 'free', channel: 'system', ...opts });
    },
    async grantFreeCredits(userId: string, amount: number, memo: string): Promise<number> {
      if (!(await db.select({ id: users.id }).from(users).where(eq(users.id, userId))).length) throw notFound('사용자를 찾을 수 없어요.');
      await atomic(db, async (u) => addCredits(u, userId, amount, { reason: 'bonus', source: 'free', channel: 'system', memo }));
      return balance(userId);
    },
    // 회원에게 매일 20:00 KST 에 주는 무상 질문권은 modules/dailyTicket/service.ts 가 묶음으로 지급한다(원장 ref_type='daily_ticket').
    // 예전의 '오늘의 무료 질문'(질문권 없이 하루 1번 묻기)은 2026-12-15 에 없앴다 — docs/decisions/2026-12-daily-evening-ticket.md
    async wallet(userId: string): Promise<WalletDto> {
      const [u] = await db.select({ credits: users.credits, paidCredits: users.paidCredits }).from(users).where(eq(users.id, userId));
      if (!u) throw notFound('사용자를 찾을 수 없어요.');
      const ledger = await db.select().from(creditLedger).where(eq(creditLedger.userId, userId)).orderBy(desc(creditLedger.createdAt)).limit(100);
      const ents = await db.select().from(entitlements).where(eq(entitlements.userId, userId)).orderBy(desc(entitlements.createdAt));
      return {
        credits: u.credits,
        paidCredits: u.paidCredits,
        freeCredits: u.credits - u.paidCredits,
        ledger: ledger.map((l) => ({ id: l.id, delta: l.delta, reason: l.reason, source: l.source === 'paid' ? 'paid' : 'free', memo: l.memo, balanceAfter: l.balanceAfter, createdAt: new Date(l.createdAt).toISOString() })),
        entitlements: ents.map((e) => ({ key: e.key, expiresAt: e.expiresAt ? new Date(e.expiresAt).toISOString() : null, createdAt: new Date(e.createdAt).toISOString() })),
      };
    },
  };
}

export type CommerceService = ReturnType<typeof createCommerceService>;
