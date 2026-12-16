/**
 * 관리자 질문권 집계(GET /admin/credits) — 웹 /admin/credits 화면이 쓴다(관리자만, routes.ts 에서 확인).
 * 질문권 원장(credit_ledger)을 출처별로 묶고, 매일 저녁 질문권 지급 기록과 회원 잔액 분포를 함께 돌려준다.
 * 집계만 돌려준다 — 회원 이메일·이름·ID 는 넣지 않는다.
 *
 * 출처 구분(원장 줄을 만드는 곳과 맞춘다. 바뀌면 이 표와 packages/shared/src/adminCredits.ts 를 같이 고친다)
 *  - 결제 지급·환불 철회 복구: reason='purchase'(commerce settle·reinstate)
 *  - 사용: reason='consume', ref_type 'chat'(상담) · 'dream'(꿈풀이)(commerce.consumeCredits)
 *  - AI 장애·문체 탈락 환급: ref_type='ai_refund'(commerce.refundAiFailure, reason bonus, 차감한 몫 그대로 유상·무상)
 *  - 결제 환불·취소 회수: reason='refund'(commerce revokeOrder)
 *  - 매일 저녁 질문권: ref_type='daily_ticket'(dailyTicket)
 *  - 출석 보상: ref_type='attendance'(attendance)
 *  - 보상형 광고: reason='bonus', memo='광고 보상', ref_type 없음(rewards·toss rewards 의 grantDailyCapped)
 *  - 가입 보너스: reason='bonus', memo='가입 축하 크레딧'(users.grantSignupBonus, 운영 0)
 *  - 관리자 지급: reason='bonus', ref_type 없음, 그 밖의 memo(commerce.grantFreeCredits, 기본 '운영 지급')
 *  - 게스트 병합 이동: reason='admin', memo 두 가지(users.mergeGuestInto)
 *  - 그 밖은 기타
 */
import { and, eq, gte, isNotNull, isNull, lt, lte, ne, sql } from 'drizzle-orm';
import {
  ADMIN_CREDIT_BALANCE_BUCKETS,
  ADMIN_CREDIT_CATEGORIES,
  DAILY_TICKET_FREE_CAP,
  type AdminCreditCategory,
  type AdminCreditsDto,
  type AdminDailyTicketStatus,
  type AdminStatsDays,
} from '@saju/shared';
import type { Db } from '../../db/client.js';
import { creditLedger, users } from '../../db/schema.js';
import { ATTENDANCE_REF } from '../attendance/service.js';
import { AI_REFUND_REF } from '../commerce/service.js';
import { DAILY_TICKET_REF } from '../dailyTicket/service.js';
import { kstDate } from '../ops/service.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const KST_OFFSET = 9 * HOUR;
/** 매일 저녁 질문권 예약 실행 시각(KST 20시) — src/worker.ts 의 크론(11:00 UTC)과 같다 */
const DAILY_TICKET_HOUR_KST = 20;

/** 원장 memo — 각 지급 코드의 값과 같아야 한다 */
const AD_REWARD_MEMO = '광고 보상';
const SIGNUP_BONUS_MEMO = '가입 축하 크레딧';
/** 사용 줄 memo — ref_type 이 비어 있는 옛 줄도 memo 로 가른다(chat·dream 서비스의 consumeCredits 호출과 같다) */
const CHAT_MEMO = 'AI 사주 상담';
const DREAM_MEMO = 'AI 꿈풀이';
const GUEST_MERGE_MEMOS = ['로그인한 회원 계정으로 이동', '게스트로 받은 질문권 이동'];

/** 지급 합계에 넣는 출처 — 환급(ai_refund)·병합 이동·기타는 빼고 */
const GRANT_CATEGORIES: AdminCreditCategory[] = ['purchase', 'daily_ticket', 'attendance', 'rewarded_ad', 'admin_grant', 'signup_bonus'];
const USE_CATEGORIES: AdminCreditCategory[] = ['consume_chat', 'consume_dream'];

/** KST 날짜(YYYY-MM-DD)의 0시(epoch ms) */
const kstDayStart = (date: string) => Date.parse(`${date}T00:00:00Z`) - KST_OFFSET;

export function createAdminCreditsService(db: Db, deps: { now?: () => number } = {}) {
  const now = deps.now ?? Date.now;
  const n = sql<number>`count(*)`.mapWith(Number);
  const l = creditLedger;

  /** 원장 한 줄의 출처 — 위 주석의 표를 위에서부터 차례로 맞춘다 */
  const category = sql<AdminCreditCategory>`case
    when ${l.reason} = 'purchase' then 'purchase'
    when ${l.reason} = 'consume' and (${l.refType} = 'chat' or (${l.refType} is null and ${l.memo} = ${CHAT_MEMO})) then 'consume_chat'
    when ${l.reason} = 'consume' and (${l.refType} = 'dream' or (${l.refType} is null and ${l.memo} = ${DREAM_MEMO})) then 'consume_dream'
    when ${l.refType} = ${AI_REFUND_REF} then 'ai_refund'
    when ${l.reason} = 'refund' then 'order_refund'
    when ${l.refType} = ${DAILY_TICKET_REF} then 'daily_ticket'
    when ${l.refType} = ${ATTENDANCE_REF} then 'attendance'
    when ${l.reason} = 'bonus' and ${l.refType} is null and ${l.memo} = ${AD_REWARD_MEMO} then 'rewarded_ad'
    when ${l.reason} = 'bonus' and ${l.refType} is null and ${l.memo} = ${SIGNUP_BONUS_MEMO} then 'signup_bonus'
    when ${l.reason} = 'admin' and ${l.memo} in (${sql.join(
      GUEST_MERGE_MEMOS.map((m) => sql`${m}`),
      sql`, `,
    )}) then 'guest_merge'
    when ${l.reason} = 'bonus' and ${l.refType} is null then 'admin_grant'
    else 'other' end`;

  return {
    async summary(days: AdminStatsDays): Promise<AdminCreditsDto> {
      const t = now();
      const today = kstDate(t);
      const end = kstDayStart(today) + DAY;
      const start = end - days * DAY;
      const dates = Array.from({ length: days }, (_, i) => kstDate(start + i * DAY));
      const from = dates[0]!;
      const live = isNull(users.deletedAt);
      const free = sql`${users.credits} - ${users.paidCredits}`;

      const [byCategory, tickets, firstTicket, balance, ticketMembers, buckets] = await Promise.all([
        // 건수는 같은 회원·같은 대상(ref_id, 없으면 줄 ID)을 한 건으로 센다 — 상담 한 번을 무상·유상 두 줄로 차감한 경우 등
        db
          .select({
            category,
            count: sql<number>`count(distinct ${l.userId} || ':' || coalesce(${l.refId}, ${l.id}))`.mapWith(Number),
            delta: sql<number>`coalesce(sum(${l.delta}), 0)`.mapWith(Number),
            paidDelta: sql<number>`coalesce(sum(case when ${l.source} = 'paid' then ${l.delta} else 0 end), 0)`.mapWith(Number),
          })
          .from(l)
          .where(and(gte(l.createdAt, start), lt(l.createdAt, end)))
          // 출처 식에 인자가 있어 select 의 첫 열 번호로 묶는다
          .groupBy(sql`1`),
        // 저녁 질문권은 ref_id 가 지급한 KST 날짜다
        db
          .select({ date: l.refId, granted: n, ranAt: sql<number>`min(${l.createdAt})`.mapWith(Number) })
          .from(l)
          .where(and(eq(l.refType, DAILY_TICKET_REF), gte(l.refId, from), lte(l.refId, today)))
          .groupBy(l.refId),
        db
          .select({ date: sql<string | null>`min(${l.refId})` })
          .from(l)
          .where(eq(l.refType, DAILY_TICKET_REF)),
        db
          .select({
            paid: sql<number>`coalesce(sum(${users.paidCredits}), 0)`.mapWith(Number),
            free: sql<number>`coalesce(sum(${free}), 0)`.mapWith(Number),
          })
          .from(users)
          .where(live),
        // 저녁 질문권 대상(dailyTicket 의 대상과 같은 기준: 게스트 아님·탈퇴 전)과 그중 무상 잔액이 상한 이상인 회원
        db
          .select({ members: n, capped: sql<number>`coalesce(sum(case when ${free} >= ${DAILY_TICKET_FREE_CAP} then 1 else 0 end), 0)`.mapWith(Number) })
          .from(users)
          .where(and(ne(users.provider, 'guest'), live)),
        // 회원(가입, 탈퇴 제외)의 잔액 분포
        db
          .select({
            bucket: sql<string>`case when ${users.credits} <= 0 then '0' when ${users.credits} = 1 then '1' when ${users.credits} = 2 then '2' when ${users.credits} <= 10 then '3-10' else '11+' end`,
            members: n,
            withPaid: sql<number>`coalesce(sum(case when ${users.paidCredits} > 0 then 1 else 0 end), 0)`.mapWith(Number),
          })
          .from(users)
          .where(and(isNotNull(users.registeredAt), live))
          .groupBy(sql`1`),
      ]);

      const cat = new Map(byCategory.map((r) => [r.category, r]));
      const categories = ADMIN_CREDIT_CATEGORIES.map((c) => {
        const r = cat.get(c);
        return { category: c, count: r?.count ?? 0, delta: r?.delta ?? 0, paidDelta: r?.paidDelta ?? 0 };
      });
      const split = (list: AdminCreditCategory[], sign: 1 | -1) => {
        const rows = categories.filter((c) => list.includes(c.category));
        const total = rows.reduce((s, r) => s + r.delta, 0);
        const paid = rows.reduce((s, r) => s + r.paidDelta, 0);
        return { paid: sign * paid, free: sign * (total - paid) };
      };
      const of = (c: AdminCreditCategory) => categories.find((x) => x.category === c)!;

      const firstDate = firstTicket[0]?.date ?? null;
      const ticketByDate = new Map(tickets.map((r) => [r.date, r]));
      const ticketTime = kstDayStart(today) + DAILY_TICKET_HOUR_KST * HOUR;
      const ticketDays = [...dates].reverse().map((date) => {
        const r = ticketByDate.get(date);
        const granted = r?.granted ?? 0;
        let status: AdminDailyTicketStatus;
        if (granted > 0) status = 'ok';
        else if (date === today && t < ticketTime) status = 'waiting';
        else if (!firstDate || date < firstDate) status = 'before_start';
        else status = 'none';
        return { date, granted, ranAt: r?.ranAt ?? null, status };
      });

      const bucketMap = new Map(buckets.map((b) => [b.bucket, b]));
      return {
        generatedAt: t,
        days,
        from,
        to: today,
        summary: {
          granted: split(GRANT_CATEGORIES, 1),
          used: split(USE_CATEGORIES, -1),
          aiRefunded: split(['ai_refund'], 1),
          revoked: -of('order_refund').delta,
          balance: { paid: balance[0]?.paid ?? 0, free: balance[0]?.free ?? 0 },
          dailyTicketCappedNow: ticketMembers[0]?.capped ?? 0,
          dailyTicketMembersNow: ticketMembers[0]?.members ?? 0,
        },
        categories,
        dailyTicket: { firstDate, days: ticketDays },
        balances: {
          members: buckets.reduce((s, b) => s + b.members, 0),
          buckets: ADMIN_CREDIT_BALANCE_BUCKETS.map((bucket) => ({ bucket, members: bucketMap.get(bucket)?.members ?? 0, withPaid: bucketMap.get(bucket)?.withPaid ?? 0 })),
        },
      };
    },
  };
}

export type AdminCreditsService = ReturnType<typeof createAdminCreditsService>;
