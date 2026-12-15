/**
 * 출석 체크(docs/features/attendance.md) — KST 하루에 한 번, 오늘의 운세 화면을 열 때 출석을 기록하고
 * ATTENDANCE_CYCLE_DAYS(7)일을 이어서 출석한 날에 무상 질문권(ATTENDANCE_REWARD_CREDITS, 1회)을 준다.
 *
 * - 로그인한 회원만 출석한다(2026-12-15, docs/decisions/2026-12-attendance-members-only.md). 게스트는 403 이고 기록도 지급도 없다.
 *   그전에 게스트로 쌓인 출석 행은 로그인으로 합칠 때 회원 계정으로 옮겨진다(users.mergeGuestInto).
 * - 같은 날 여러 번 불러도 한 행이다((사용자, 날짜) 유니크 + "오늘 행 없음" 전제 확인). 두 번째부터는 같은 출석을 돌려준다.
 * - 연속 일수: 어제 행이 있으면 어제 streak + 1, 없으면 1. 7의 배수인 날에 지급하고, 다음 날부터 새 주기(1일째)로 센다.
 * - 지급은 원장(credit_ledger, reason='bonus', memo='출석 보상', ref_type='attendance', ref_id=지급한 KST 날짜)으로 센다.
 *   · 같은 주기에 한 번: 최근 7일(오늘 포함) 안에 출석 지급 원장이 없어야 한다.
 *   · 한 달(KST)에 ATTENDANCE_MONTHLY_CAP 번까지: ref_id 가 이번 달인 출석 지급 원장 수로 센다.
 *   두 조건과 출석 행 쓰기는 atomic() 한 묶음이라 동시 요청이 겹쳐도 지급은 한 번이다.
 * - 광고 보상(memo='광고 보상')의 하루 한도와는 원장 memo 가 달라 서로 세지 않는다.
 * - 연속 판단에는 어제 행만 쓰므로 정리 작업(ops.cleanup)이 ATTENDANCE_RETENTION_MS(40일)보다 오래된 행을 지운다.
 */
import { and, count, eq, gte, like, lte, sql } from 'drizzle-orm';
import { ATTENDANCE_CYCLE_DAYS, ATTENDANCE_REWARD_CREDITS, type AttendanceDto } from '@saju/shared';
import { atomic } from '../../db/atomic.js';
import type { Db } from '../../db/client.js';
import { attendance, creditLedger, users, type Attendance } from '../../db/schema.js';
import { forbidden, notFound } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import type { CommerceService } from '../commerce/service.js';
import { kstDate } from '../ops/service.js';

/** 원장 memo — 광고 보상('광고 보상')과 따로 센다 */
export const ATTENDANCE_MEMO = '출석 보상';
/** 원장 ref_type — ref_id 에는 지급한 KST 날짜('YYYY-MM-DD')를 넣는다 */
export const ATTENDANCE_REF = 'attendance';
/** 한 달(KST)에 줄 수 있는 출석 보상 최대 횟수 — 정상 출석으로는 한 달에 4~5번이 최대라, 병합 등으로 연속 일수가 튀는 경우의 상한이다 */
export const ATTENDANCE_MONTHLY_CAP = 5;

const DAY = 86_400_000;

/** 'YYYY-MM-DD' 에 날수를 더한 날짜 */
export const shiftDate = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
/** 연속 일수 → 이번 주기의 몇째 날(1~7) */
export const cycleDayOf = (streak: number) => ((Math.max(1, streak) - 1) % ATTENDANCE_CYCLE_DAYS) + 1;

export interface AttendanceDeps {
  /** 테스트용 시계 */
  now?: () => number;
}

export function createAttendanceService(db: Db, commerce: CommerceService, deps: AttendanceDeps = {}) {
  const now = deps.now ?? Date.now;

  const grantsOf = (userId: string) => and(eq(creditLedger.userId, userId), eq(creditLedger.refType, ATTENDANCE_REF), eq(creditLedger.memo, ATTENDANCE_MEMO));

  const toDto = (row: Pick<Attendance, 'date' | 'streak' | 'rewardCredits'>, first: boolean, skipped: AttendanceDto['rewardSkipped'], credits: number): AttendanceDto => ({
    date: row.date,
    streak: row.streak,
    cycleDay: cycleDayOf(row.streak),
    cycleDays: ATTENDANCE_CYCLE_DAYS,
    rewardCredits: ATTENDANCE_REWARD_CREDITS,
    rewardedToday: row.rewardCredits,
    rewardSkipped: skipped,
    firstCheckToday: first,
    credits,
  });

  return {
    /**
     * 오늘(KST) 출석 — 처음이면 기록하고 주기를 채웠으면 질문권을 준다. 같은 날 다시 부르면 기록된 출석을 그대로 돌려준다
     */
    async check(userId: string): Promise<AttendanceDto> {
      const t = now();
      const today = kstDate(t);
      const yesterday = shiftDate(today, -1);
      const onDate = (date: string) => and(eq(attendance.userId, userId), eq(attendance.date, date));

      const result = await atomic(db, async (u) => {
        const [user] = await db.select({ deletedAt: users.deletedAt, provider: users.provider }).from(users).where(eq(users.id, userId));
        if (!user || user.deletedAt) throw notFound('사용자를 찾을 수 없어요.');
        if (user.provider === 'guest') throw forbidden('출석 체크는 로그인한 뒤에 할 수 있어요.');
        const [existing] = await db.select().from(attendance).where(onDate(today));
        if (existing) {
          // 주기를 채운 날인데 지급하지 않았으면 이번 달 상한에 걸린 것이다
          const skipped = existing.streak % ATTENDANCE_CYCLE_DAYS === 0 && existing.rewardCredits === 0 ? 'MONTHLY_CAP' : null;
          return { row: existing, first: false, skipped } as const;
        }
        const [prev] = await db.select({ streak: attendance.streak }).from(attendance).where(onDate(yesterday));
        const streak = (prev?.streak ?? 0) + 1;
        // 판단의 전제 — 실행 시점에도 오늘 행이 없고, 어제 행(연속 일수)이 그대로여야 한다. 깨졌으면 다시 읽고 판단한다
        u.expect(sql`not exists (select 1 from ${attendance} where ${onDate(today)})`);
        u.expect(
          prev
            ? sql`exists (select 1 from ${attendance} where ${onDate(yesterday)} and ${attendance.streak} = ${prev.streak})`
            : sql`not exists (select 1 from ${attendance} where ${onDate(yesterday)})`,
        );

        let reward = 0;
        let skipped: AttendanceDto['rewardSkipped'] = null;
        if (streak % ATTENDANCE_CYCLE_DAYS === 0) {
          // 같은 주기에 한 번 — 오늘을 포함한 최근 7일 안에 출석 지급이 없어야 한다(원장 ref_id = 지급한 날짜)
          const sameCycle = and(grantsOf(userId), gte(creditLedger.refId, shiftDate(today, -(ATTENDANCE_CYCLE_DAYS - 1))), lte(creditLedger.refId, today));
          // 한 달 상한 — ref_id 가 이번 달(KST)인 출석 지급 수
          const thisMonth = and(grantsOf(userId), like(creditLedger.refId, `${today.slice(0, 7)}-%`));
          const inCycle = (await db.select({ id: creditLedger.id }).from(creditLedger).where(sameCycle).limit(1)).length > 0;
          const monthCount = (await db.select({ n: count() }).from(creditLedger).where(thisMonth))[0]?.n ?? 0;
          if (!inCycle && monthCount < ATTENDANCE_MONTHLY_CAP) {
            u.expect(sql`not exists (select 1 from ${creditLedger} where ${sameCycle})`);
            u.expect(sql`(select count(*) from ${creditLedger} where ${thisMonth}) < ${ATTENDANCE_MONTHLY_CAP}`);
            commerce.writeFreeCredits(u, userId, ATTENDANCE_REWARD_CREDITS, { memo: ATTENDANCE_MEMO, refType: ATTENDANCE_REF, refId: today });
            reward = ATTENDANCE_REWARD_CREDITS;
          } else if (!inCycle) {
            skipped = 'MONTHLY_CAP';
          }
        }
        const row = { id: newId(), userId, date: today, streak, rewardCredits: reward, createdAt: t };
        u.write(db.insert(attendance).values(row));
        return { row, first: true, skipped } as const;
      });

      const [w] = await db.select({ credits: users.credits }).from(users).where(eq(users.id, userId));
      return toDto(result.row, result.first, result.skipped, w?.credits ?? 0);
    },
  };
}

export type AttendanceService = ReturnType<typeof createAttendanceService>;
