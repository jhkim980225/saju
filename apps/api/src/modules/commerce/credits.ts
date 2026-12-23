/**
 * 질문권 원장 — 잔액 갱신과 원장 기록(addCredits), 차감·환급·무상 지급, 지갑 조회.
 * 결제 지급·회수(core.ts)와 다른 서비스의 묶음(writeFreeCredits)이 같은 addCredits 규칙으로 쓴다.
 */
import { and, count, desc, eq, gte, sql } from 'drizzle-orm';
import type { WalletDto } from '@saju/shared';
import { atomic, type Unit } from '../../db/atomic.js';
import type { Db } from '../../db/client.js';
import { creditLedger, entitlements, users } from '../../db/schema.js';
import { insufficientCredits, notFound } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { AI_REFUND_DAILY_LIMIT, AI_REFUND_REF, balanceNow, startOfSeoulDay, type Channel } from './rules.js';

export function createCreditLedger(db: Db) {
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

  const balance = async (userId: string) => (await db.select({ credits: users.credits }).from(users).where(eq(users.id, userId)))[0]?.credits ?? 0;

  return {
    addCredits,
    balance,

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
