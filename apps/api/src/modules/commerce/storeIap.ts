/**
 * 앱 인앱결제(App Store · Google Play) — 결제 전 확인, 영수증 검증 → 주문 생성 + 지급, 스토어 서버 알림(환불·환불 철회) 반영.
 * 지급·회수는 core.ts 의 settle / revokeOrder / restoreOrder 를 쓴다.
 */
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { IapRejectDetails, PaymentResultDto } from '@saju/shared';
import { ERROR_CODES } from '@saju/shared';
import { atomic } from '../../db/atomic.js';
import { isUniqueViolation } from '../../db/client.js';
import { orders, products, profiles, users, webhookEvents, type Order, type Product } from '../../db/schema.js';
import { AppError, badRequest, conflict, forbidden, notConfigured, notFound } from '../../lib/errors.js';
import { newOrderId } from '../../lib/ids.js';
import type { CommerceCore, Granted } from './core.js';
import type { Gateways } from './providers/index.js';
import { GatewayError } from './providers/types.js';
import { DUPLICATE_PAYMENT_TYPE, currentPrice, requiresPair, requiresProfile } from './rules.js';
import { voidedKey } from './webhookEvents.js';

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

export function createStoreIapHandlers(core: CommerceCore, gateways: Gateways) {
  const { db, alert, paidCount, orderDto, getOwnedOrder, assertOwnedProfile, assertReading, settle, failIfPending, revokeOrder, restoreOrder, notifyRevoked } = core;
  const { balance } = core.ledger;
  const { ownsAllGrants } = core.entitlements;
  const { alreadyProcessed, markProcessed, isVoided } = core.events;
  const EMPTY_GRANT = core.emptyGrant;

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

  /** 인앱결제 요청의 공통 전제 — 로그인한 회원이고, 스토어 검증이 설정돼 있으며, 스토어 상품 ID 가 우리 상품과 연결돼 있어야 한다 */
  const requireIapPurchase = async (userId: string, platform: IapPlatform, storeProductId: string) => {
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    if (!user || user.provider === 'guest') throw forbidden('구매 내역을 안전하게 보관하려면 로그인이 필요해요.');
    const verifier = gateways.iap[platform];
    if (!verifier.isConfigured()) throw notConfigured(platform === 'ios' ? 'App Store 결제' : 'Google Play 결제', verifier.envKeys);
    const product = await productByStoreId(platform, storeProductId);
    if (!product) throw notFound('스토어 상품과 연결된 상품이 없어요.');
    return { verifier, product };
  };

  return {
    /**
     * 앱 인앱결제 — 스토어 결제창을 띄우기 전 확인. 스토어는 결제가 끝난 뒤에야 서버가 검증하므로,
     * 지급할 수 없는 구매(판매 중지·출시 예정·한도 초과·이미 가진 콘텐츠, 대상 프로필·리딩 오류)는 결제 전에 여기서 막는다
     */
    async checkIap(userId: string, input: { platform: IapPlatform; productId: string; profileId?: string; readingId?: string }): Promise<{ ok: true }> {
      const { product } = await requireIapPurchase(userId, input.platform, input.productId);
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
      const { verifier, product } = await requireIapPurchase(userId, input.platform, input.productId);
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
  };
}
