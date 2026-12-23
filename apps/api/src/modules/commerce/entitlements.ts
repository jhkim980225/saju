/**
 * 권한(entitlement) — 지급·보유 확인·회수 때 다른 주문으로 넘기기·1회권 사용, 전체 이용·관리자 판정.
 */
import { and, asc, eq, inArray, like, ne, sql } from 'drizzle-orm';
import { atomic, type Unit } from '../../db/atomic.js';
import type { Db } from '../../db/client.js';
import { entitlements, orders, products, users, type Order, type Product } from '../../db/schema.js';
import { newId } from '../../lib/ids.js';
import { entitlementKeys, expectOrderStatus } from './rules.js';

export function createEntitlementStore(db: Db) {
  const grantEntitlement = (u: Unit, userId: string, key: string, orderId: string | null, expiresAt: number | null = null) => {
    u.write(db.insert(entitlements).values({ id: newId(), userId, key, orderId, expiresAt }).onConflictDoNothing());
  };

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

  return {
    grantEntitlement,
    ownsAllGrants,
    releaseEntitlements,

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
  };
}
