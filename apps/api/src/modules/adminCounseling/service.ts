/**
 * 관리자 상담 이용 현황(GET /admin/counseling) — 웹 /admin/counseling 화면이 쓴다(관리자만, routes.ts 에서 확인).
 * chat_messages 를 상담사별로 세고, 질문권 원장(credit_ledger)에서 상담 환급을 찾아 붙인다. 개수만 돌려준다 —
 * 대화 내용·이메일·이름·사용자 ID 는 넣지 않는다. 사용자가 지운 대화는 셀 수 없다(환급은 원장에 남아 요약에는 들어간다).
 *
 * - 질문: role='user' 줄. 들어온 경로는 질문 줄의 source(없으면 none — 주소로 바로 들어옴·0018 전 기록)
 * - 답: role='assistant' 줄의 reply_kind(ai·rule·filtered·crisis). 0018 전의 답은 null 이라 unrecorded('기록 전')
 * - 환급: 원장 ref_type='ai_refund' 줄 가운데 같은 사용자·같은 ref_id 의 상담 차감 줄(ref_type='chat', 옛 줄은 memo 'AI 사주 상담')이
 *   있는 것. ref_id 가 질문 줄 ID 라 상담사를 찾는다. 같은 질문의 유상·무상 두 줄은 한 건으로 센다
 */
import { and, eq, gte, lt, sql } from 'drizzle-orm';
import {
  CHAT_COUNSELORS,
  CHAT_REPLY_KINDS,
  CHAT_SOURCES,
  COUNSELOR_ORDER,
  type AdminCounselingDto,
  type AdminCounselingKindsDto,
  type AdminStatsDays,
  type ChatCounselor,
  type ChatReplyKind,
  type ChatSource,
} from '@saju/shared';
import type { Db } from '../../db/client.js';
import { chatMessages, creditLedger, users } from '../../db/schema.js';
import { AI_REFUND_REF } from '../commerce/service.js';
import { kstDate, kstDayStart } from '../ops/service.js';

const DAY = 86_400_000;
/** 상담 차감 줄 memo — ref_type 이 비어 있는 옛 줄을 가른다(chat 서비스의 consumeCredits 호출과 같다) */
const CHAT_MEMO = 'AI 사주 상담';

const isCounselor = (v: string | null): v is ChatCounselor => v !== null && (CHAT_COUNSELORS as readonly string[]).includes(v);
const emptyKinds = (): AdminCounselingKindsDto => ({ ai: 0, rule: 0, filtered: 0, crisis: 0, unrecorded: 0 });
const kindOf = (v: string | null): keyof AdminCounselingKindsDto => ((CHAT_REPLY_KINDS as readonly string[]).includes(v ?? '') ? (v as ChatReplyKind) : 'unrecorded');

export function createAdminCounselingService(db: Db, deps: { now?: () => number } = {}) {
  const now = deps.now ?? Date.now;
  const n = sql<number>`count(*)`.mapWith(Number);
  const m = chatMessages;

  return {
    async summary(days: AdminStatsDays): Promise<AdminCounselingDto> {
      const t = now();
      const today = kstDate(t);
      const end = kstDayStart(today) + DAY;
      const start = end - days * DAY;
      const inRange = and(gte(m.createdAt, start), lt(m.createdAt, end));
      const refund = creditLedger;

      const [questions, people, answers, refunds] = await Promise.all([
        db
          .select({ counselor: m.counselor, source: m.source, count: n })
          .from(m)
          .where(and(eq(m.role, 'user'), inRange))
          .groupBy(m.counselor, m.source),
        // 대화방(사용자·프로필)과 질문한 사람 — 회원은 게스트가 아닌 계정(가입), 게스트는 provider 'guest'
        db
          .select({
            counselor: m.counselor,
            rooms: sql<number>`count(distinct ${m.userId} || ':' || ${m.profileId})`.mapWith(Number),
            members: sql<number>`count(distinct case when ${users.provider} <> 'guest' then ${m.userId} end)`.mapWith(Number),
            guests: sql<number>`count(distinct case when ${users.provider} = 'guest' then ${m.userId} end)`.mapWith(Number),
          })
          .from(m)
          .innerJoin(users, eq(users.id, m.userId))
          .where(and(eq(m.role, 'user'), inRange))
          .groupBy(m.counselor),
        db
          .select({ counselor: m.counselor, kind: m.replyKind, count: n })
          .from(m)
          .where(and(eq(m.role, 'assistant'), inRange))
          .groupBy(m.counselor, m.replyKind),
        // 상담 환급 — 질문(ref_id) 단위, 대화를 지웠으면 상담사가 null
        db
          .select({ counselor: m.counselor, count: sql<number>`count(distinct ${refund.userId} || ':' || ${refund.refId})`.mapWith(Number) })
          .from(refund)
          .leftJoin(m, and(eq(m.id, refund.refId), eq(m.userId, refund.userId)))
          .where(
            and(
              eq(refund.refType, AI_REFUND_REF),
              gte(refund.createdAt, start),
              lt(refund.createdAt, end),
              // 같은 질문의 상담 차감 줄 — 안쪽 표는 별칭(c2)으로 바깥 원장 줄과 가른다
              sql`exists (select 1 from ${creditLedger} c2 where c2.user_id = ${refund.userId} and c2.ref_id = ${refund.refId} and c2.reason = 'consume' and (c2.ref_type = 'chat' or (c2.ref_type is null and c2.memo = ${CHAT_MEMO})))`,
            ),
          )
          .groupBy(m.counselor),
      ]);

      type Row = AdminCounselingDto['counselors'][number];
      const rows = new Map<ChatCounselor, Row>(COUNSELOR_ORDER.map((c) => [c, { counselor: c, questions: 0, rooms: 0, members: 0, guests: 0, answers: emptyKinds(), refunds: 0 }]));
      const zeroByCounselor = () => Object.fromEntries(COUNSELOR_ORDER.map((c) => [c, 0])) as Record<ChatCounselor, number>;
      const sources = new Map<ChatSource | 'none', Record<ChatCounselor, number>>([...CHAT_SOURCES, 'none' as const].map((s) => [s, zeroByCounselor()]));

      for (const q of questions) {
        if (!isCounselor(q.counselor)) continue;
        rows.get(q.counselor)!.questions += q.count;
        const s = (CHAT_SOURCES as readonly string[]).includes(q.source ?? '') ? (q.source as ChatSource) : 'none';
        sources.get(s)![q.counselor] += q.count;
      }
      for (const p of people) {
        if (!isCounselor(p.counselor)) continue;
        Object.assign(rows.get(p.counselor)!, { rooms: p.rooms, members: p.members, guests: p.guests });
      }
      const total = emptyKinds();
      for (const a of answers) {
        if (!isCounselor(a.counselor)) continue;
        const k = kindOf(a.kind);
        rows.get(a.counselor)!.answers[k] += a.count;
        total[k] += a.count;
      }
      let refundsAll = 0;
      let refundsWithoutRoom = 0;
      for (const r of refunds) {
        refundsAll += r.count;
        if (isCounselor(r.counselor)) rows.get(r.counselor)!.refunds += r.count;
        else refundsWithoutRoom += r.count;
      }
      const known = total.ai + total.rule + total.filtered + total.crisis;
      const list = [...rows.values()];

      return {
        generatedAt: t,
        days,
        from: kstDate(start),
        to: today,
        summary: {
          questions: list.reduce((s, r) => s + r.questions, 0),
          answers: total,
          aiRate: known > 0 ? total.ai / known : null,
          refunds: refundsAll,
          refundsWithoutRoom,
        },
        counselors: list,
        sources: [...sources.entries()].map(([source, byCounselor]) => ({ source, byCounselor, total: Object.values(byCounselor).reduce((s, v) => s + v, 0) })),
      };
    },
  };
}

export type AdminCounselingService = ReturnType<typeof createAdminCounselingService>;
