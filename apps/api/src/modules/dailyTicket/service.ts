/**
 * 매일 저녁 질문권(docs/features/ask.md 「매일 저녁 질문권」, docs/decisions/2026-12-daily-evening-ticket.md) —
 * 매일 20:00 KST 예약 실행(src/worker.ts)이 회원에게 무상 질문권 DAILY_TICKET_CREDITS(1)회를 준다.
 * 예전의 '오늘의 무료 질문'(회원이 하루 1번 질문권 없이 묻기)을 대신한다.
 *
 * - 대상: 회원(provider 가 guest 가 아님)이고 탈퇴하지 않았으며(deleted_at 없음 — 로그인으로 합쳐진 게스트도 여기서 빠진다),
 *   무상 질문권 잔액(credits - paid_credits)이 DAILY_TICKET_FREE_CAP(2)보다 적은 사람. 유상 잔액은 세지 않는다.
 *   관리자도 회원이라 받는다 — 관리자는 질문권을 차감하지 않으므로 무상 2회에서 멈춘다.
 * - 하루 한 번: 원장(credit_ledger)에 ref_type='daily_ticket', ref_id=<지급한 KST 날짜> 줄이 있는 회원은 그날 다시 받지 않는다.
 *   예약 실행이 같은 날 두 번 돌거나 도중에 끊겨 다시 돌아도 한 사람에게 하루 1회다.
 * - 묶음 처리: 회원을 한 명씩 오가지 않고 ID 순서로 chunkSize 명씩 읽어, 묶음마다 atomic() 한 번(전제 확인 1 + 쓰기 2)으로 지급한다.
 *   전제(guard)는 "이 묶음의 회원이 실행 시점에도 모두 대상이다" — 그사이 누가 질문권을 받았거나(출석·광고) 다른 실행이 먼저 지급했으면
 *   묶음을 취소하고 그 묶음을 다시 읽는다. 그래서 잔액 갱신과 원장 줄이 늘 같은 사람들에게 함께 들어간다.
 * - D1 은 한 문장에 넣을 수 있는 인자가 100개라 회원 ID 를 IN (?, ?, …) 으로 넘기지 않고, JSON 배열 인자 하나를 json_each 로 푼다.
 * - 원장 줄은 다른 무상 지급과 같은 꼴이다: reason='bonus', source='free', channel='system', memo='매일 저녁 질문권'.
 *   잔액은 상대 SQL(credits = credits + 1)로 올리고, balance_after 는 같은 묶음 안에서 갱신된 잔액을 읽어 적는다.
 * - 로그·운영 집계에는 지급한 회원 수만 남긴다(이메일·이름·ID 를 남기지 않는다). 지급 전에 대상 회원·건너뛸 회원 수를 함께 세어
 *   결과로 돌려주고, 예약 실행 기록(cron_runs.result)에 남아 관리자 질문권 화면의 '저녁 8시 지급 기록'이 읽는다.
 */
import { and, asc, count, gt, isNull, ne, sql } from 'drizzle-orm';
import { DAILY_TICKET_CREDITS, DAILY_TICKET_FREE_CAP } from '@saju/shared';
import { atomic } from '../../db/atomic.js';
import type { Db } from '../../db/client.js';
import { creditLedger, users } from '../../db/schema.js';
import { newId } from '../../lib/ids.js';
import { safeErrorText } from '../../lib/log.js';
import { kstDate } from '../ops/service.js';

/** 원장 memo — 지갑의 내역에 그대로 보인다 */
export const DAILY_TICKET_MEMO = '매일 저녁 질문권';
/** 원장 ref_type — ref_id 에는 지급한 KST 날짜('YYYY-MM-DD')를 넣는다. 이 둘로 "그날 이미 받았는지"를 판정한다 */
export const DAILY_TICKET_REF = 'daily_ticket';
/**
 * 한 묶음의 회원 수. 묶음마다 D1 문장 4개(읽기 1 + 전제 확인 1 + 쓰기 2)를 쓴다 — 한 번 실행에 쓸 수 있는 D1 문장 수(유료 요금제 1,000)를
 * 넘지 않으려면 대상 회원이 약 12만 명을 넘기 전에 이 수를 키운다(ID 500개의 JSON 은 약 20KB 로 문장 크기 한도 100KB 안이다)
 */
export const DAILY_TICKET_CHUNK = 500;

export interface DailyTicketDeps {
  /** 테스트용 시계 */
  now?: () => number;
  /** 테스트용 묶음 크기 */
  chunkSize?: number;
}

export interface DailyTicketResult {
  /** 지급 기준 KST 날짜 */
  date: string;
  /** 실행을 시작할 때의 대상 회원 수(게스트·탈퇴 제외) — 세지 못했으면 null */
  members: number | null;
  /** 이번 실행에서 질문권을 받은 회원 수 */
  granted: number;
  /** 실행을 시작할 때 무상 잔액이 상한(DAILY_TICKET_FREE_CAP) 이상이라 건너뛴 회원 수(그날 이미 받은 회원은 빼고) — 세지 못했으면 null */
  skipped: number | null;
  /** 실행을 시작할 때 그날 몫을 이미 받은 회원 수(같은 날 다시 실행한 경우) — 세지 못했으면 null */
  already: number | null;
  /** 지급하지 못하고 건너뛴 묶음 수(0이 정상) */
  failedChunks: number;
}

export function createDailyTicketService(db: Db, deps: DailyTicketDeps = {}) {
  const now = deps.now ?? Date.now;
  const chunkSize = deps.chunkSize ?? DAILY_TICKET_CHUNK;

  /** 그날(KST) 지급 대상인 회원 — 회원·탈퇴 전·무상 잔액이 상한 미만·그날 지급 원장 없음 */
  const eligible = (date: string) =>
    sql`${users.provider} <> 'guest' and ${users.deletedAt} is null and ${users.credits} - ${users.paidCredits} < ${DAILY_TICKET_FREE_CAP} and not exists (select 1 from ${creditLedger} where ${creditLedger.userId} = ${users.id} and ${creditLedger.refType} = ${DAILY_TICKET_REF} and ${creditLedger.refId} = ${date})`;

  /** 그날(KST) 지급 원장이 이미 있는 회원 */
  const receivedOn = (date: string) => sql`exists (select 1 from ${creditLedger} where ${creditLedger.userId} = ${users.id} and ${creditLedger.refType} = ${DAILY_TICKET_REF} and ${creditLedger.refId} = ${date})`;

  /** 실행을 시작할 때의 대상 회원·이미 받은 회원·상한이라 건너뛸 회원 수 — 세는 데 실패해도 지급은 이어 간다 */
  const census = async (date: string): Promise<Pick<DailyTicketResult, 'members' | 'skipped' | 'already'>> => {
    try {
      const [row] = await db
        .select({
          members: count(),
          already: sql<number>`coalesce(sum(case when ${receivedOn(date)} then 1 else 0 end), 0)`.mapWith(Number),
          skipped: sql<number>`coalesce(sum(case when ${users.credits} - ${users.paidCredits} >= ${DAILY_TICKET_FREE_CAP} and not ${receivedOn(date)} then 1 else 0 end), 0)`.mapWith(Number),
        })
        .from(users)
        .where(and(ne(users.provider, 'guest'), isNull(users.deletedAt)));
      return { members: row?.members ?? 0, skipped: row?.skipped ?? 0, already: row?.already ?? 0 };
    } catch (e) {
      console.error('[daily-ticket] 대상 회원 수 세기 실패', safeErrorText(e));
      return { members: null, skipped: null, already: null };
    }
  };

  return {
    /**
     * 오늘(KST) 몫을 지급한다. 같은 날 다시 불러도 이미 받은 회원은 건너뛴다.
     * 한 묶음이 실패해도(D1 오류 등) 다음 묶음은 이어서 하고, 실패한 묶음 수를 돌려준다 — 그 회원들은 같은 날 다시 실행하면 받는다
     */
    async grant(): Promise<DailyTicketResult> {
      const t = now();
      const date = kstDate(t);
      const counted = await census(date);
      let granted = 0;
      let failedChunks = 0;
      // ID(UUIDv7) 순서로 훑는다 — cursor 보다 뒤의 대상 회원을 chunkSize 명씩
      let cursor = '';
      for (;;) {
        // 이번 묶음에서 읽은 마지막 ID — 묶음이 실패해도 그 뒤부터 이어 간다
        let last: string | undefined;
        let size = 0;
        try {
          size = await atomic(db, async (u) => {
            const rows = await db
              .select({ id: users.id })
              .from(users)
              .where(and(gt(users.id, cursor), eligible(date)))
              .orderBy(asc(users.id))
              .limit(chunkSize);
            last = rows.at(-1)?.id;
            if (rows.length === 0) return 0;
            const ids = rows.map((r) => r.id);
            const inChunk = sql`${users.id} in (select value from json_each(${JSON.stringify(ids)}))`;
            // 전제 — 실행 시점에도 이 묶음의 회원이 모두 대상이어야 한다(무상 잔액이 상한 미만이고 오늘 지급 원장이 없음).
            // 하나라도 어긋나면 묶음 전체를 취소하고 다시 읽는다: 아래 두 쓰기가 늘 같은 사람들에게 들어가게 하려는 것이다
            u.expect(sql`(select count(*) from ${users} where ${inChunk} and ${eligible(date)}) = ${ids.length}`);
            u.write(
              db
                .update(users)
                .set({ credits: sql`${users.credits} + ${DAILY_TICKET_CREDITS}`, updatedAt: t })
                .where(inChunk),
            );
            // 원장 줄 — ID 는 여기서 만들어 [회원 ID, 원장 ID] 쌍으로 넘기고, 잔액은 바로 앞 문장이 올린 값을 읽는다.
            // 컬럼 순서는 credit_ledger 정의(id, user_id, delta, reason, source, channel, memo, ref_type, ref_id, balance_after, created_at)와 같아야 한다
            const pairs = JSON.stringify(ids.map((id) => [id, newId()]));
            u.write(
              db.insert(creditLedger).select(
                sql`select json_extract(j.value, '$[1]'), ${users.id}, ${DAILY_TICKET_CREDITS}, 'bonus', 'free', 'system', ${DAILY_TICKET_MEMO}, ${DAILY_TICKET_REF}, ${date}, ${users.credits}, ${t} from json_each(${pairs}) as j inner join ${users} on ${users.id} = json_extract(j.value, '$[0]')`,
              ),
            );
            return ids.length;
          });
          granted += size;
        } catch (e) {
          failedChunks++;
          console.error('[daily-ticket] 묶음 지급 실패', safeErrorText(e));
          // 읽기부터 실패했으면 어디까지 봤는지 알 수 없다 — 더 나아가지 않는다
          if (!last) break;
        }
        if (!last) break;
        cursor = last;
        if (size > 0 && size < chunkSize) break;
      }
      return { date, members: counted.members, granted, skipped: counted.skipped, already: counted.already, failedChunks };
    },
  };
}

export type DailyTicketService = ReturnType<typeof createDailyTicketService>;
