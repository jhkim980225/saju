/**
 * 관리자 마케팅 집계(GET /admin/marketing) — 웹 /admin/marketing 화면이 쓴다(관리자만, routes.ts 에서 확인).
 * 모두 SQL 집계(count·sum·group by)로 계산하고 숫자만 돌려준다. 이메일·이름·닉네임·생년월일·사용자 ID 는 넣지 않는다.
 * 날짜는 모두 KST 이고 기간은 오늘을 포함한다(최근 7일 = 오늘과 그 앞 6일).
 *
 * 계산 방식
 *  - 회원: registered_at 이 있는 사용자(게스트는 null). 지금 회원 수·마케팅 동의·푸시 받는 회원은 탈퇴 제외,
 *    기간 안 신규 회원 수는 registered_at 기준이라 나중에 탈퇴한 회원도 센다(관리자 통계의 가입 수와 같은 기준)
 *  - 가입 경로: 최근 30일 신규 회원의 users.provider. 게스트에서 바뀐 회원도 바뀐 뒤의 회원 방법으로 센다
 *  - 새 게스트: 그날 created_at 인 사용자 가운데 게스트로 만들어진 행 — registered_at 이 없거나(지금 게스트·합쳐진 게스트),
 *    registered_at 이 created_at 보다 GUEST_CONVERT_GAP_MS 넘게 늦은 행(게스트로 시작해 나중에 회원이 된 계정).
 *    바로 가입한 계정은 created_at(DB 기본값, 초 단위)과 registered_at(같은 요청의 Date.now())이 거의 같다.
 *    게스트는 기기마다 하나라 방문 수가 아니다(같은 기기는 다시 세지 않고, 저장소를 지운 기기는 다시 센다)
 *  - 첫 결제: 회원마다 가장 이른 orders.paid_at(나중에 환불·취소된 주문 포함)이 그날인 회원 수
 *  - 궁합 초대: compat_invites 의 created_at·connected_at. 연결은 connected_at 이 있는 초대(공유를 그만둬도 connected_at 은 남는다),
 *    만료는 status pending 이고 expires_at 이 지난 초대
 *  - 오늘의 운세 푸시: 하루 집계(ops_counters, 'd:<날짜>:push.*')를 운영 상태 화면과 같은 방식으로 읽는다. 0 은 남기지 않으므로
 *    작업이 꺼져 있었거나 보낼 대상이 없던 날은 기록이 없다. 하루 집계는 40일 보관이라 7일은 늘 남아 있다
 *  - 출석: attendance 행(회원만 출석한다). 정리 작업이 ATTENDANCE_RETENTION_MS(40일)보다 오래된 행을 지운다
 */
import { and, eq, gte, isNotNull, like, lt, min, sql, type SQL } from 'drizzle-orm';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import {
  ADMIN_MARKETING_DAILY_DAYS,
  ADMIN_MARKETING_PROVIDERS,
  ADMIN_MARKETING_PUSH_DAYS,
  type AdminMarketingDailyDto,
  type AdminMarketingDto,
  type AdminMarketingPushDayDto,
} from '@saju/shared';
import type { Db } from '../../db/client.js';
import { attendance, compatInvites, opsCounters, orders, pushTokens, users } from '../../db/schema.js';
import { ATTENDANCE_RETENTION_MS, kstDate, kstDayStart } from '../ops/service.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const KST_OFFSET = 9 * HOUR;
/**
 * 게스트로 시작해 회원이 된 계정으로 보는 간격 — 바로 가입한 계정의 created_at·registered_at 차이(1~2초)보다 넉넉히 크고,
 * 게스트가 가입 화면을 거쳐 회원이 되는 데 걸리는 시간보다 작다
 */
export const GUEST_CONVERT_GAP_MS = 10_000;
/** 푸시 하루 집계 이름 — ops.pushResult 가 올리는 값 */
const PUSH_KEYS = ['users', 'sent', 'failed', 'removed', 'skipped'] as const;

export function createAdminMarketingService(db: Db, flags: { push: () => boolean }, now: () => number = () => Date.now()) {
  const n = sql<number>`count(*)`.mapWith(Number);
  const sumIf = (cond: SQL) => sql<number>`coalesce(sum(case when ${cond} then 1 else 0 end), 0)`.mapWith(Number);
  /** epoch ms 열의 KST 날짜 */
  const day = (col: AnySQLiteColumn | SQL.Aliased<number | null>) => sql<string>`strftime('%Y-%m-%d', (${col} + ${sql.raw(String(KST_OFFSET))}) / 1000, 'unixepoch')`;
  const between = (col: AnySQLiteColumn, from: number, to: number) => sql`${col} >= ${from} and ${col} < ${to}`;

  return {
    async overview(): Promise<AdminMarketingDto> {
      const t = now();
      const today = kstDate(t);
      const end = kstDayStart(today) + DAY;
      const start7 = end - 7 * DAY;
      const start14 = end - 14 * DAY;
      const start30 = end - 30 * DAY;
      const dailyStart = end - ADMIN_MARKETING_DAILY_DAYS * DAY;
      const dailyDates = Array.from({ length: ADMIN_MARKETING_DAILY_DAYS }, (_, i) => kstDate(end - (i + 1) * DAY));
      const pushDates = dailyDates.slice(0, ADMIN_MARKETING_PUSH_DAYS);
      const date7 = kstDate(start7);
      const date30 = kstDate(start30);

      const member = sql`${users.registeredAt} is not null`;
      const live = sql`${users.deletedAt} is null`;
      const hasPaid = sql`exists (select 1 from ${orders} where ${orders.userId} = ${users.id} and ${orders.paidAt} is not null)`;
      const new30 = between(users.registeredAt, start30, end);
      const createdAsGuest = sql`(${users.registeredAt} is null or ${users.registeredAt} - ${users.createdAt} > ${GUEST_CONVERT_GAP_MS})`;
      // 회원마다 처음 결제를 마친 시각
      const firstPaid = db
        .select({ first: min(orders.paidAt).as('first_paid_at') })
        .from(orders)
        .where(isNotNull(orders.paidAt))
        .groupBy(orders.userId)
        .as('first_paid');

      const [[m], [pushed], providers, guests, signups, firstPayers, created, connected, [inv], counters, [att]] = await Promise.all([
        db
          .select({
            total: sumIf(sql`${member} and ${live}`),
            new7d: sumIf(between(users.registeredAt, start7, end)),
            prev7d: sumIf(between(users.registeredAt, start14, start7)),
            new30d: sumIf(new30),
            marketingConsent: sumIf(sql`${member} and ${live} and ${users.marketingConsent} = 1`),
            paidOf30d: sumIf(sql`${new30} and ${hasPaid}`),
          })
          .from(users),
        // 푸시를 받는 사용자 — push_tokens 를 한 번 훑어 사용자 행(기본 키)과 잇는다. 기기가 여럿이어도 한 명
        db
          .select({
            members: sql<number>`count(distinct case when ${member} then ${users.id} end)`.mapWith(Number),
            all: sql<number>`count(distinct ${users.id})`.mapWith(Number),
          })
          .from(pushTokens)
          .innerJoin(users, eq(users.id, pushTokens.userId))
          .where(and(live, eq(users.pushEnabled, true))),
        db.select({ provider: users.provider, count: n }).from(users).where(new30).groupBy(users.provider),
        db
          .select({ d: day(users.createdAt), n })
          .from(users)
          .where(and(between(users.createdAt, dailyStart, end), createdAsGuest))
          .groupBy(day(users.createdAt)),
        db.select({ d: day(users.registeredAt), n }).from(users).where(between(users.registeredAt, dailyStart, end)).groupBy(day(users.registeredAt)),
        db
          .select({ d: day(firstPaid.first), n })
          .from(firstPaid)
          .where(and(gte(firstPaid.first, dailyStart), lt(firstPaid.first, end)))
          .groupBy(day(firstPaid.first)),
        db.select({ d: day(compatInvites.createdAt), n }).from(compatInvites).where(between(compatInvites.createdAt, dailyStart, end)).groupBy(day(compatInvites.createdAt)),
        db.select({ d: day(compatInvites.connectedAt), n }).from(compatInvites).where(between(compatInvites.connectedAt, dailyStart, end)).groupBy(day(compatInvites.connectedAt)),
        db
          .select({
            created: n,
            connected: sumIf(sql`${compatInvites.connectedAt} is not null`),
            revoked: sumIf(sql`${compatInvites.status} = 'revoked'`),
            expired: sumIf(sql`${compatInvites.status} = 'pending' and ${compatInvites.expiresAt} <= ${t}`),
          })
          .from(compatInvites)
          .where(between(compatInvites.createdAt, start30, end)),
        db
          .select({ key: opsCounters.key, value: opsCounters.value })
          .from(opsCounters)
          .where(and(gte(opsCounters.key, `d:${pushDates.at(-1)}:`), lt(opsCounters.key, `d:${today};`), like(opsCounters.key, 'd:%:push.%'))),
        db
          .select({
            today: sumIf(sql`${attendance.date} = ${today}`),
            last7d: sumIf(sql`${attendance.date} >= ${date7}`),
            rewards30d: sumIf(sql`${attendance.rewardCredits} > 0`),
          })
          .from(attendance)
          .where(gte(attendance.date, date30)),
      ]);

      const byDate = (rows: { d: string; n: number }[]) => new Map(rows.map((r) => [r.d, r.n]));
      const [g, s, f, c, k] = [guests, signups, firstPayers, created, connected].map(byDate) as Map<string, number>[];
      const daily: AdminMarketingDailyDto[] = dailyDates.map((date) => ({
        date,
        newGuests: g!.get(date) ?? 0,
        signups: s!.get(date) ?? 0,
        firstPayers: f!.get(date) ?? 0,
        invitesCreated: c!.get(date) ?? 0,
        invitesConnected: k!.get(date) ?? 0,
      }));

      const push = new Map<string, Map<string, number>>();
      for (const r of counters) {
        const date = r.key.slice(2, 12);
        if (!push.has(date)) push.set(date, new Map());
        push.get(date)!.set(r.key.slice(`d:${date}:push.`.length), r.value);
      }
      const pushDays: AdminMarketingPushDayDto[] = pushDates.map((date) => {
        const p = push.get(date);
        const v = (key: (typeof PUSH_KEYS)[number]) => (p ? (p.get(key) ?? 0) : null);
        return { date, recorded: Boolean(p), users: v('users'), sent: v('sent'), failed: v('failed'), removed: v('removed'), skipped: v('skipped') };
      });

      const fixed = new Set<string>(ADMIN_MARKETING_PROVIDERS);
      const providerCount = new Map(providers.map((p) => [p.provider, p.count]));
      const signupsByProvider = [
        ...ADMIN_MARKETING_PROVIDERS.map((provider) => ({ provider, count: providerCount.get(provider) ?? 0 })),
        ...providers.filter((p) => !fixed.has(p.provider)).sort((a, b) => b.count - a.count),
      ];

      return {
        generatedAt: t,
        today,
        members: {
          total: m?.total ?? 0,
          new7d: m?.new7d ?? 0,
          prev7d: m?.prev7d ?? 0,
          new30d: m?.new30d ?? 0,
          marketingConsent: m?.marketingConsent ?? 0,
          pushReceivers: pushed?.members ?? 0,
          pushReceiversWithGuests: pushed?.all ?? 0,
          paidOf30d: m?.paidOf30d ?? 0,
        },
        signupsByProvider,
        daily,
        invites: { created: inv?.created ?? 0, connected: inv?.connected ?? 0, revoked: inv?.revoked ?? 0, expired: inv?.expired ?? 0 },
        push: { enabled: flags.push(), days: pushDays },
        attendance: {
          today: att?.today ?? 0,
          last7d: att?.last7d ?? 0,
          rewards30d: att?.rewards30d ?? 0,
          retentionDays: Math.round(ATTENDANCE_RETENTION_MS / DAY),
        },
      };
    },
  };
}

export type AdminMarketingService = ReturnType<typeof createAdminMarketingService>;
