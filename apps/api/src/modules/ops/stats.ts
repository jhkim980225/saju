/**
 * 관리자 통계(GET /admin/stats) — 오늘을 포함한 최근 days 일(KST)의 날짜별 지표와 누적 합계.
 * 결제 수·매출은 그날 결제된 주문(나중에 환불된 주문 포함)이고, 환불은 그날 실제로 회수한 하루 집계(refund.*)다(어제 요약과 같은 기준).
 * 하루 집계는 40일 보관하므로 days 는 30일까지다. 회원 이메일·이름은 돌려주지 않는다
 */
import { and, eq, gte, inArray, isNotNull, lt, sql } from 'drizzle-orm';
import type { AdminDailyStatDto, AdminStatsDays, AdminStatsDto, OrderDto } from '@saju/shared';
import type { Db } from '../../db/client.js';
import { chatMessages, orders, reports, tarotReadings, users } from '../../db/schema.js';
import { kstDaySql as day, kstRecentDays } from '../../lib/kst.js';
import { USD_KRW, dayCounters, readDailyCounters } from './counters.js';
import { paymentLabel, providerLabel } from './labels.js';

export async function adminStats(db: Db, t: number, days: AdminStatsDays): Promise<AdminStatsDto> {
  const { today, start, end, dates } = kstRecentDays(t, days);
  const inRange = (col: Parameters<typeof gte>[0]) => and(gte(col, start), lt(col, end));
  const n = sql<number>`count(*)`.mapWith(Number);
  const sum = (col: Parameters<typeof gte>[0]) => sql<number>`coalesce(sum(${col}), 0)`.mapWith(Number);
  const live = sql`${users.deletedAt} is null`;

  const [newUsers, signups, withdrawals, paid, tarot, chat, reportRows, counters, products, providers, members, guests, paidTotal, refundedTotal, recent] = await Promise.all([
    db.select({ d: day(users.createdAt), n }).from(users).where(inRange(users.createdAt)).groupBy(day(users.createdAt)),
    db.select({ d: day(users.registeredAt), n }).from(users).where(inRange(users.registeredAt)).groupBy(day(users.registeredAt)),
    db
      .select({ d: day(users.deletedAt), n })
      .from(users)
      .where(and(inRange(users.deletedAt), isNotNull(users.registeredAt)))
      .groupBy(day(users.deletedAt)),
    db.select({ d: day(orders.paidAt), n, sum: sum(orders.amount) }).from(orders).where(inRange(orders.paidAt)).groupBy(day(orders.paidAt)),
    db.select({ d: day(tarotReadings.createdAt), n }).from(tarotReadings).where(inRange(tarotReadings.createdAt)).groupBy(day(tarotReadings.createdAt)),
    db
      .select({ d: day(chatMessages.createdAt), n })
      .from(chatMessages)
      .where(and(inRange(chatMessages.createdAt), eq(chatMessages.role, 'assistant')))
      .groupBy(day(chatMessages.createdAt)),
    db.select({ d: day(reports.createdAt), n }).from(reports).where(inRange(reports.createdAt)).groupBy(day(reports.createdAt)),
    readDailyCounters(db, dates[0]!, today),
    db
      .select({ productId: orders.productId, name: orders.orderName, count: n, revenue: sum(orders.amount) })
      .from(orders)
      .where(inRange(orders.paidAt))
      .groupBy(orders.productId, orders.orderName)
      .orderBy(sql`count(*) desc`, sql`sum(${orders.amount}) desc`),
    db.select({ provider: users.provider, count: n }).from(users).where(inRange(users.registeredAt)).groupBy(users.provider).orderBy(sql`count(*) desc`),
    db.select({ n }).from(users).where(and(isNotNull(users.registeredAt), live)),
    db.select({ n }).from(users).where(and(eq(users.provider, 'guest'), sql`${users.registeredAt} is null`, live)),
    db.select({ n, sum: sum(orders.amount) }).from(orders).where(eq(orders.status, 'paid')),
    db.select({ n }).from(orders).where(and(inArray(orders.status, ['refunded', 'canceled']), isNotNull(orders.paidAt))),
    db
      .select({ id: orders.id, userId: orders.userId, name: orders.orderName, amount: orders.amount, status: orders.status, provider: orders.provider, createdAt: orders.createdAt, paidAt: orders.paidAt })
      .from(orders)
      .orderBy(sql`${orders.createdAt} desc`)
      .limit(20),
  ]);

  const byDate = (rows: { d: string; n: number }[]) => new Map(rows.map((r) => [r.d, r.n]));
  const count = { newUsers: byDate(newUsers), signups: byDate(signups), withdrawals: byDate(withdrawals), tarot: byDate(tarot), chat: byDate(chat), reports: byDate(reportRows) };
  const pay = new Map(paid.map((r) => [r.d, r]));

  const daily: AdminDailyStatDto[] = dates.map((date) => {
    const { get, ai } = dayCounters(counters, date);
    return {
      date,
      newUsers: count.newUsers.get(date) ?? 0,
      signups: count.signups.get(date) ?? 0,
      withdrawals: count.withdrawals.get(date) ?? 0,
      paidCount: pay.get(date)?.n ?? 0,
      revenue: pay.get(date)?.sum ?? 0,
      refundCount: get('refund.count'),
      refundAmount: get('refund.amount'),
      tarot: count.tarot.get(date) ?? 0,
      chatAnswers: count.chat.get(date) ?? 0,
      dreams: get('ai.kind.dream'),
      reports: count.reports.get(date) ?? 0,
      aiCalls: ai.calls,
      aiCostKrw: Math.round(ai.usd * USD_KRW),
      serverErrors: get('server.error'),
    };
  });

  return {
    generatedAt: t,
    days,
    totals: {
      members: members[0]?.n ?? 0,
      guests: guests[0]?.n ?? 0,
      paidOrders: paidTotal[0]?.n ?? 0,
      revenue: paidTotal[0]?.sum ?? 0,
      refundedOrders: refundedTotal[0]?.n ?? 0,
    },
    daily,
    products,
    signupsByProvider: providers.map((p) => ({ ...p, label: providerLabel(p.provider) })),
    recentOrders: recent.map((o) => ({ ...o, status: o.status as OrderDto['status'], providerLabel: paymentLabel(o.provider) })),
  };
}
