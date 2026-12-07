/**
 * 선물하기 — 신년운세를 사서 다른 사람에게 보낸다(docs/features/gift.md).
 * - 결제 확정 때 commerce.fulfill 이 선물 행(gifts)을 만든다(산 사람에게는 지급하지 않음).
 * - 산 사람이 링크를 만들면(issueLink) 32바이트 난수 토큰을 주고 DB 에는 SHA-256 해시만 둔다. 다시 만들면 전 링크는 열리지 않는다.
 * - 받는 사람(게스트 가능)이 자기 사주를 골라 받으면(redeem) 그 사용자·사주에 권한을 준다. 동시 요청에도 한 번만(atomic + guard).
 * - 환불은 commerce.revokeOrder 가 선물을 무효(refunded)로 바꾸고, 받은 뒤라면 받은 사람의 권한을 지운다.
 * 받는 사람 호칭·메시지는 사용자가 쓴 글이라 로그·운영 알림에 넣지 않는다.
 */
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { GiftDto, GiftLinkDto, GiftPublicDto, GiftRedeemResultDto, GiftStatus } from '@saju/shared';
import type { AppConfig } from '../../config/env.js';
import { atomic } from '../../db/atomic.js';
import type { Db } from '../../db/client.js';
import { entitlements, gifts, products, type Gift, type Order, type Product } from '../../db/schema.js';
import { conflict, notFound } from '../../lib/errors.js';
import { randomToken } from '../../lib/ids.js';
import { hashToken } from '../../lib/tokens.js';
import type { CommerceService } from '../commerce/service.js';

/** 선물의 지금 상태 — 받을 수 있는 기간이 지난 대기 선물은 expired 로 보인다(DB 상태는 pending 그대로) */
export const giftStatus = (g: Pick<Gift, 'status' | 'expiresAt'>, now = Date.now()): GiftStatus =>
  g.status === 'pending' && g.expiresAt <= now ? 'expired' : (g.status as GiftStatus);

/** 권한 템플릿의 신년운세 연도(report:yearly:2027 → 2027) */
const yearOf = (grants: string[]) => {
  const g = grants.find((x) => x.startsWith('report:yearly:'));
  return g ? Number(g.split(':')[2]) || null : null;
};

export function createGiftService(config: AppConfig, db: Db, commerce: CommerceService) {
  const { entitlementKeys, grantEntitlement, expectOrderStatus, assertOwnedProfile, notifyGranted } = commerce.internals;
  const web = () => config.PUBLIC_WEB_URL.replace(/\/$/, '');

  const byToken = async (token: string) => (await db.select().from(gifts).where(eq(gifts.tokenHash, hashToken(token))))[0];
  const productNames = async (ids: string[]) => {
    if (ids.length === 0) return new Map<string, string>();
    const rows = await db.select({ id: products.id, name: products.name }).from(products).where(inArray(products.id, [...new Set(ids)]));
    return new Map(rows.map((r) => [r.id, r.name]));
  };
  /** 선물이 주는 권한 키 — 결제 때 복사한 grants 템플릿을 받는 사람의 사주로 바꾼다(지급·환불 공용 규칙) */
  const keysFor = (g: Gift, profileId: string) => entitlementKeys({ grants: g.grants } as Product, { id: g.orderId, metadata: { profileId } } as unknown as Order);
  const notFoundGift = () => notFound('선물을 찾을 수 없어요. 받은 링크를 다시 확인해 주세요.');

  const toDto = (g: Gift, names: Map<string, string>): GiftDto => ({
    id: g.id,
    orderId: g.orderId,
    productId: g.productId,
    productName: names.get(g.productId) ?? '',
    year: yearOf(g.grants),
    senderLabel: g.senderLabel,
    recipientLabel: g.recipientLabel,
    message: g.message,
    status: giftStatus(g),
    expiresAt: new Date(g.expiresAt).toISOString(),
    createdAt: new Date(g.createdAt).toISOString(),
    redeemedAt: g.redeemedAt ? new Date(g.redeemedAt).toISOString() : null,
    linkIssued: g.tokenHash !== null,
  });

  return {
    /** 산 사람의 선물 목록(최근 50개) — 보관함·마이·결제 완료 화면 */
    async listMine(userId: string): Promise<GiftDto[]> {
      const rows = await db.select().from(gifts).where(eq(gifts.buyerUserId, userId)).orderBy(desc(gifts.createdAt), desc(gifts.id)).limit(50);
      const names = await productNames(rows.map((r) => r.productId));
      return rows.map((r) => toDto(r, names));
    },

    /**
     * 선물 링크 만들기 — 새 토큰을 만들고 해시만 저장한다. 원문은 이 응답에만 있다.
     * 이미 만든 링크가 있으면 바꾼다(전 링크는 더 이상 열리지 않는다). 받기 전(대기·기간 안)인 선물만
     */
    async issueLink(userId: string, giftId: string): Promise<GiftLinkDto> {
      const [g] = await db.select().from(gifts).where(and(eq(gifts.id, giftId), eq(gifts.buyerUserId, userId)));
      if (!g) throw notFound('선물을 찾을 수 없어요.');
      const status = giftStatus(g);
      if (status === 'redeemed') throw conflict('이미 받은 선물이라 링크를 다시 만들 수 없어요.', { reason: 'GIFT_ALREADY_REDEEMED' });
      if (status === 'refunded') throw conflict('환불된 선물이라 링크를 만들 수 없어요.', { reason: 'GIFT_REFUNDED' });
      if (status === 'expired') throw conflict('받을 수 있는 기간이 지난 선물이에요.', { reason: 'GIFT_EXPIRED' });
      const token = randomToken(32);
      const updated = await db
        .update(gifts)
        .set({ tokenHash: hashToken(token), updatedAt: Date.now() })
        .where(and(eq(gifts.id, g.id), eq(gifts.status, 'pending')))
        .returning({ id: gifts.id });
      if (updated.length === 0) throw conflict('이미 받았거나 환불된 선물이에요.', { reason: 'GIFT_NOT_PENDING' });
      return { giftId: g.id, token, url: `${web()}/gift/${token}` };
    },

    /**
     * 선물 링크로 보는 공개 정보 — 상품명·보내는 사람 이름·받는 사람 호칭·메시지·상태·기한만 준다(산 사람의 이메일·계정 정보는 없음).
     * 메시지는 받기 전이거나 받은 본인·산 사람이 볼 때만 보인다
     */
    async lookup(token: string, viewerId?: string): Promise<GiftPublicDto> {
      const g = await byToken(token);
      if (!g) throw notFoundGift();
      const status = giftStatus(g);
      const redeemer = Boolean(viewerId) && g.redeemedByUserId === viewerId;
      const mine = Boolean(viewerId) && g.buyerUserId === viewerId;
      const names = await productNames([g.productId]);
      return {
        productId: g.productId,
        productName: names.get(g.productId) ?? '',
        year: yearOf(g.grants),
        senderLabel: g.senderLabel,
        recipientLabel: g.recipientLabel,
        message: status === 'pending' || redeemer || mine ? g.message : null,
        status,
        expiresAt: new Date(g.expiresAt).toISOString(),
        redeemedProfileId: redeemer && status === 'redeemed' ? g.redeemedProfileId : null,
        mine,
      };
    },

    /**
     * 선물 받기 — 받는 사람(게스트 가능)의 사주에 권한을 준다. 같은 선물을 동시에 여러 번 받아도 한 번만 지급한다:
     * 묶음 실행 시점에도 선물이 대기·기간 안·같은 토큰이고, 주문이 paid(그사이 환불되지 않음)이며, 같은 권한이 아직 없어야 한다.
     * 이미 받은 본인이 다시 부르면 처음 결과를 그대로 준다
     */
    async redeem(userId: string, token: string, profileId: string): Promise<GiftRedeemResultDto> {
      const tokenHash = hashToken(token);
      const outcome = await atomic(db, async (u) => {
        const g = await byToken(token);
        if (!g) throw notFoundGift();
        const status = giftStatus(g);
        if (status === 'redeemed') {
          if (g.redeemedByUserId !== userId) throw conflict('이미 받은 선물이에요.', { reason: 'GIFT_ALREADY_REDEEMED' });
          const pid = g.redeemedProfileId ?? profileId;
          return { fresh: false, result: { giftId: g.id, profileId: pid, year: yearOf(g.grants), entitlements: keysFor(g, pid) } };
        }
        if (status === 'refunded') throw conflict('환불되어 받을 수 없는 선물이에요.', { reason: 'GIFT_REFUNDED' });
        if (status === 'expired') throw conflict('받을 수 있는 기간이 지난 선물이에요.', { reason: 'GIFT_EXPIRED' });
        await assertOwnedProfile(userId, profileId);
        const keys = keysFor(g, profileId);
        const owned = await db.select({ key: entitlements.key }).from(entitlements).where(and(eq(entitlements.userId, userId), inArray(entitlements.key, keys)));
        if (owned.length > 0) throw conflict('이 사주로는 이미 받은 신년운세가 있어요. 다른 사주를 골라 주세요.', { reason: 'ALREADY_OWNED' });
        const now = Date.now();
        // 판단의 전제를 묶음 실행 시점에 다시 확인한다 — 동시에 받기·링크 다시 만들기·환불이 끼어들면 처음부터 다시 판단
        u.expect(sql`exists (select 1 from ${gifts} where ${gifts.id} = ${g.id} and ${gifts.status} = 'pending' and ${gifts.tokenHash} = ${tokenHash} and ${gifts.expiresAt} > ${now})`);
        expectOrderStatus(u, g.orderId, ['paid']);
        u.expect(sql`not exists (select 1 from ${entitlements} where ${entitlements.userId} = ${userId} and ${inArray(entitlements.key, keys)})`);
        u.write(
          db
            .update(gifts)
            .set({ status: 'redeemed', redeemedByUserId: userId, redeemedProfileId: profileId, redeemedAt: now, updatedAt: now })
            .where(and(eq(gifts.id, g.id), eq(gifts.status, 'pending'))),
        );
        for (const key of keys) grantEntitlement(u, userId, key, g.orderId);
        return { fresh: true, result: { giftId: g.id, profileId, year: yearOf(g.grants), entitlements: keys } };
      });
      // 받은 리포트를 미리 만든다(결제 확정 때와 같은 지급 알림) — 실패해도 받기는 끝났다
      if (outcome.fresh) await notifyGranted({ userId, entitlements: outcome.result.entitlements, profileId });
      return outcome.result;
    },
  };
}

export type GiftService = ReturnType<typeof createGiftService>;
