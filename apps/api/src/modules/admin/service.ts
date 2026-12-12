/**
 * 관리자 회원·주문 조회 — 웹 /admin 의 회원·주문 화면이 쓴다(관리자만, routes.ts 에서 확인).
 * 고객 문의 응대(환불·질문권 지급)에 필요한 만큼 회원 이메일·ID 를 보여 준다. 생년월일과 질문 내용은 넣지 않는다.
 */
import { and, desc, eq, inArray, isNotNull, isNull, like, or, sql, type SQL } from 'drizzle-orm';
import {
  ADMIN_PAGE_SIZE,
  type AdminOrderListDto,
  type AdminOrderListQuery,
  type AdminOrderRowDto,
  type AdminUserDetailDto,
  type AdminUserListDto,
  type AdminUserListQuery,
  type AdminUserRowDto,
  type OrderStatus,
} from '@saju/shared';
import type { Db } from '../../db/client.js';
import { chatMessages, creditLedger, entitlements, orders, profiles, reports, tarotReadings, userIdentities, users } from '../../db/schema.js';
import { notFound } from '../../lib/errors.js';
import { paymentLabel, providerLabel } from '../ops/service.js';

/** 부분 일치 검색어(관리자 전용이라 %·_ 는 와일드카드 그대로 둔다) */
const likeText = (q: string) => `%${q}%`;
const n = sql<number>`count(*)`.mapWith(Number);

export function createAdminService(db: Db) {
  const userColumns = {
    id: users.id,
    email: users.email,
    nickname: users.nickname,
    provider: users.provider,
    role: users.role,
    credits: users.credits,
    paidCredits: users.paidCredits,
    createdAt: users.createdAt,
    registeredAt: users.registeredAt,
    deletedAt: users.deletedAt,
    updatedAt: users.updatedAt,
    // 한 표만 고르는 select 에서는 drizzle 이 열 이름을 표 이름 없이 쓰므로, 상관 하위 질의는 표 이름을 직접 적는다
    profileCount: sql<number>`(select count(*) from profiles p where p.user_id = "users"."id")`.mapWith(Number),
    paidOrders: sql<number>`(select count(*) from orders o where o.user_id = "users"."id" and o.status = 'paid')`.mapWith(Number),
    paidTotal: sql<number>`(select coalesce(sum(o.amount), 0) from orders o where o.user_id = "users"."id" and o.status = 'paid')`.mapWith(Number),
  };
  const userDto = (u: Omit<AdminUserRowDto, 'role' | 'providerLabel'> & { role: string }): AdminUserRowDto => ({ ...u, role: u.role === 'admin' ? 'admin' : 'user', providerLabel: providerLabel(u.provider) });

  const orderColumns = {
    id: orders.id,
    userId: orders.userId,
    userEmail: users.email,
    userNickname: users.nickname,
    productId: orders.productId,
    name: orders.orderName,
    amount: orders.amount,
    status: orders.status,
    provider: orders.provider,
    method: orders.method,
    failureReason: orders.failureReason,
    createdAt: orders.createdAt,
    paidAt: orders.paidAt,
    canceledAt: orders.canceledAt,
    metadata: orders.metadata,
  };
  const orderDto = ({ metadata, ...o }: { metadata: Record<string, unknown> | null } & Omit<AdminOrderRowDto, 'providerLabel' | 'refundRequestedAt' | 'status'> & { status: string }): AdminOrderRowDto => ({
    ...o,
    status: o.status as OrderStatus,
    providerLabel: paymentLabel(o.provider),
    refundRequestedAt: typeof metadata?.refundRequestedAt === 'number' ? metadata.refundRequestedAt : null,
  });
  const refundRequested = sql`json_extract(${orders.metadata}, '$.refundRequestedAt') is not null`;

  return {
    async listUsers({ q, kind, page }: AdminUserListQuery): Promise<AdminUserListDto> {
      const filters: (SQL | undefined)[] = [];
      if (kind === 'members') filters.push(isNotNull(users.registeredAt), isNull(users.deletedAt));
      else if (kind === 'guests') filters.push(eq(users.provider, 'guest'), isNull(users.registeredAt), isNull(users.deletedAt));
      else if (kind === 'deleted') filters.push(isNotNull(users.deletedAt));
      if (q) filters.push(or(like(users.id, `${q}%`), like(users.email, likeText(q)), like(users.nickname, likeText(q))));
      const where = and(...filters);
      const [rows, [count]] = await Promise.all([
        db
          .select(userColumns)
          .from(users)
          .where(where)
          .orderBy(desc(sql`coalesce(${users.registeredAt}, ${users.createdAt})`), desc(users.id))
          .limit(ADMIN_PAGE_SIZE)
          .offset((page - 1) * ADMIN_PAGE_SIZE),
        db.select({ n }).from(users).where(where),
      ]);
      return { items: rows.map(userDto), total: count?.n ?? 0, page, pageSize: ADMIN_PAGE_SIZE };
    },

    async userDetail(id: string): Promise<AdminUserDetailDto> {
      const [[row], [extra], linked, profileRows, orderRows, ledger, ents, [tarot], [chat], [reportCount]] = await Promise.all([
        db.select(userColumns).from(users).where(eq(users.id, id)),
        db.select({ marketingConsent: users.marketingConsent, pushEnabled: users.pushEnabled, emailVerifiedAt: users.emailVerifiedAt }).from(users).where(eq(users.id, id)),
        db.select({ provider: userIdentities.provider, createdAt: userIdentities.createdAt }).from(userIdentities).where(eq(userIdentities.userId, id)),
        db
          .select({ id: profiles.id, name: profiles.name, relation: profiles.relation, relationLabel: profiles.relationLabel, isPrimary: profiles.isPrimary, createdAt: profiles.createdAt })
          .from(profiles)
          .where(eq(profiles.userId, id))
          .orderBy(desc(profiles.isPrimary), profiles.createdAt),
        db.select(orderColumns).from(orders).leftJoin(users, eq(users.id, orders.userId)).where(eq(orders.userId, id)).orderBy(desc(orders.createdAt)).limit(100),
        db
          .select({ id: creditLedger.id, delta: creditLedger.delta, reason: creditLedger.reason, source: creditLedger.source, channel: creditLedger.channel, memo: creditLedger.memo, balanceAfter: creditLedger.balanceAfter, createdAt: creditLedger.createdAt })
          .from(creditLedger)
          .where(eq(creditLedger.userId, id))
          .orderBy(desc(creditLedger.createdAt), desc(creditLedger.id))
          .limit(100),
        db.select({ key: entitlements.key, orderId: entitlements.orderId, expiresAt: entitlements.expiresAt, createdAt: entitlements.createdAt }).from(entitlements).where(eq(entitlements.userId, id)).orderBy(desc(entitlements.createdAt)),
        db.select({ n }).from(tarotReadings).where(eq(tarotReadings.userId, id)),
        db.select({ n }).from(chatMessages).where(and(eq(chatMessages.userId, id), eq(chatMessages.role, 'assistant'))),
        db.select({ n }).from(reports).where(eq(reports.userId, id)),
      ]);
      if (!row || !extra) throw notFound('회원을 찾을 수 없어요.');
      return {
        user: { ...userDto(row), ...extra, linkedProviders: linked.map((l) => ({ ...l, label: providerLabel(l.provider) })) },
        profiles: profileRows,
        orders: orderRows.map(orderDto),
        ledger,
        entitlements: ents,
        activity: { tarot: tarot?.n ?? 0, chatAnswers: chat?.n ?? 0, reports: reportCount?.n ?? 0 },
      };
    },

    async listOrders({ q, status, page }: AdminOrderListQuery): Promise<AdminOrderListDto> {
      const filters: (SQL | undefined)[] = [];
      if (status === 'refund_requested') filters.push(eq(orders.status, 'paid'), refundRequested);
      else if (status !== 'all') filters.push(inArray(orders.status, [status]));
      if (q) filters.push(or(like(orders.id, likeText(q)), like(orders.userId, likeText(q)), like(users.email, likeText(q))));
      const where = and(...filters);
      const [rows, [count]] = await Promise.all([
        db
          .select(orderColumns)
          .from(orders)
          .leftJoin(users, eq(users.id, orders.userId))
          .where(where)
          .orderBy(desc(orders.createdAt), desc(orders.id))
          .limit(ADMIN_PAGE_SIZE)
          .offset((page - 1) * ADMIN_PAGE_SIZE),
        db.select({ n }).from(orders).leftJoin(users, eq(users.id, orders.userId)).where(where),
      ]);
      return { items: rows.map(orderDto), total: count?.n ?? 0, page, pageSize: ADMIN_PAGE_SIZE };
    },

    /** 주문 한 건(관리자 표의 한 줄 모양) — 문의 상세가 이어 붙인 주문을 보여 줄 때 쓴다 */
    async orderById(id: string): Promise<AdminOrderRowDto | null> {
      const [row] = await db.select(orderColumns).from(orders).leftJoin(users, eq(users.id, orders.userId)).where(eq(orders.id, id));
      return row ? orderDto(row) : null;
    },
  };
}
export type AdminService = ReturnType<typeof createAdminService>;
