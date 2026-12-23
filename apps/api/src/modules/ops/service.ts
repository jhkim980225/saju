/**
 * 운영 알림·집계 — 운영 채널(OPS_ALERT_WEBHOOK_URL)에 보내는 알림을 한곳에서 만든다.
 *
 * 바로 보내는 알림: 회원 가입, 결제 완료, 환불·결제 취소, 부분 환불, 환불이 필요한 결제(commerce), 결제 확인 지연,
 * AI 장애(잔액 부족·키 오류·요청 한도·서버 장애), 서버 오류(5분 창으로 묶음), 서명이 틀린 결제 웹훅, 새 문의(유형만).
 * 하루 한 번(08:00 KST): 어제의 가입·탈퇴, 매출·환불, 이용량, AI 호출·예상 비용, 푸시 발송 결과, 보안 지표 요약.
 *
 * 알림에는 이메일·이름·생년월일·질문 내용을 넣지 않는다 — 가입 방식, 상품, 금액, 주문 번호만 적는다.
 * 사용자 응답을 기다리게 하지 않도록 요청 처리 중의 알림은 응답 뒤에 보낸다(lib/alert.ts background).
 */
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { INQUIRY_TYPE_LABEL, type AdminStatsDays, type InquiryType } from '@saju/shared';
import type { AppConfig } from '../../config/env.js';
import type { Db } from '../../db/client.js';
import { opsCounters, orders, users } from '../../db/schema.js';
import { background, createOpsAlert } from '../../lib/alert.js';
import { kstClock, kstDate } from '../../lib/kst.js';
import { safeErrorText } from '../../lib/log.js';
import { dayCounterKey } from './counters.js';
import { dailySummaryText } from './dailySummary.js';
import { AI_KIND_LABELS, paymentLabel, providerLabel, won } from './labels.js';
import { cleanupOldRecords } from './retention.js';
import { adminStats } from './stats.js';

// 역할별로 나눈 파일의 것을 예전처럼 이 파일에서도 내보낸다 — 다른 모듈·테스트가 '../ops/service.js' 에서 가져다 쓴다
export { kstDate, kstDayStart } from '../../lib/kst.js';
export { USD_KRW, aiCostOf } from './counters.js';
export { paymentLabel, providerLabel } from './labels.js';
export { ATTENDANCE_RETENTION_MS, CRON_RUN_RETENTION_MS, DAILY_FREE_CHAT_RETENTION_MS, EVENT_RETENTION_MS, INQUIRY_RETENTION_MS } from './retention.js';

/** 서버 오류 알림 묶음 창 — 창의 첫 오류는 바로 알리고, 나머지는 창이 끝난 뒤 'N건 더'로 한 번에 알린다 */
export const ERROR_ALERT_WINDOW_MS = 5 * 60_000;
/** AI 장애·웹훅 서명 오류 알림 묶음 창 */
export const INCIDENT_ALERT_WINDOW_MS = 30 * 60_000;
/** 결제 확인 화면에 들어온 뒤 이만큼 지나도 결제 알림이 없으면 운영자에게 알린다 */
export const PAYMENT_DELAY_MS = 30 * 60_000;
/** 웹훅 서명 실패를 기록하는 최소 간격(같은 isolate 기준) */
const WEBHOOK_REJECT_RECORD_GAP_MS = 10_000;
const lastWebhookReject = new Map<string, number>();

export type AiFailureKind = 'credit' | 'auth' | 'rate' | 'outage';
const AI_FAILURE_TEXT: Record<AiFailureKind, string> = {
  credit: 'Anthropic 잔액(크레딧)이 부족해 AI 응답이 실패하고 있어요. 콘솔에서 충전해 주세요. 그동안 상담·꿈풀이는 실패하고 리포트는 규칙 기반 본문으로 나가요',
  auth: 'ANTHROPIC_API_KEY 가 유효하지 않아 AI 응답이 실패하고 있어요. 키를 확인해 주세요',
  rate: 'Anthropic 요청 한도를 넘어 AI 응답 일부가 실패하고 있어요',
  outage: 'Anthropic 서버 장애·연결 실패로 AI 응답이 실패하고 있어요',
};

export interface AiUsage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * 주소의 ID 부분(주문 번호·프로필 ID 등)을 :id 로 바꿔 같은 종류의 오류를 같은 글로 묶는다.
 * ID 로 보는 것: UUID, 숫자가 3개 이상 이어진 조각, 숫자가 섞인 12자 이상 조각. /compatibility 같은 긴 고정 이름은 그대로 둔다
 */
export const routeOf = (path: string) =>
  path
    .split('/')
    .map((seg) => (UUID.test(seg) || /\d{3,}/.test(seg) || (seg.length >= 12 && /\d/.test(seg)) ? ':id' : seg))
    .join('/');

export function createOpsService(config: Pick<AppConfig, 'OPS_ALERT_WEBHOOK_URL' | 'APP_NAME'>, db: Db, now: () => number = () => Date.now()) {
  const alert = createOpsAlert(config);
  /** DB 를 쓸 수 없을 때(그것 자체가 장애) 묶음 창을 이 인스턴스 메모리로 대신한다 — 끝난 창은 flushWindows 가 'N건 더'로 알린다 */
  const memoryWindows = new Map<string, { count: number; note: string }>();

  const dayKey = (name: string, t = now()) => dayCounterKey(kstDate(t), name);

  /** 하루 횟수 올리기 — 여러 개를 한 묶음으로 */
  const bump = async (entries: Record<string, number>) => {
    const t = now();
    const rows = Object.entries(entries).filter(([, n]) => n > 0);
    if (rows.length === 0) return;
    const stmts = rows.map(([name, n]) =>
      db
        .insert(opsCounters)
        .values({ key: dayKey(name, t), value: n, updatedAt: t })
        .onConflictDoUpdate({ target: opsCounters.key, set: { value: sql`${opsCounters.value} + ${n}`, updatedAt: t } }),
    );
    await db.batch(stmts as [(typeof stmts)[number], ...(typeof stmts)[number][]]);
  };

  /**
   * 묶음 창 알림 — 같은 종류는 창마다 첫 건만 바로 보낸다. 나머지는 세어 두었다가 창이 끝난 뒤 flushWindows 가 'N건 더'로 알린다.
   * 인스턴스가 여러 개여도 DB 의 한 행을 올려서 세므로 창마다 한 번이다
   */
  const once = async (kind: string, windowMs: number, text: string): Promise<boolean> => {
    const t = now();
    const end = (Math.floor(t / windowMs) + 1) * windowMs;
    const key = `b:${kind}:${end}`;
    let first: boolean;
    try {
      const [row] = await db
        .insert(opsCounters)
        .values({ key, value: 1, note: text.slice(0, 300), updatedAt: t })
        .onConflictDoUpdate({ target: opsCounters.key, set: { value: sql`${opsCounters.value} + 1`, updatedAt: t } })
        .returning({ value: opsCounters.value });
      first = row?.value === 1;
    } catch {
      const w = memoryWindows.get(key) ?? { count: 0, note: text.slice(0, 300) };
      w.count++;
      memoryWindows.set(key, w);
      first = w.count === 1;
    }
    if (first) await alert(`${text}\n(같은 알림은 ${kstClock(end)}까지 묶어서 보내요)`);
    return first;
  };

  return {
    /** 바로 보내고 끝날 때까지 기다린다(웹훅·예약 실행처럼 사용자가 기다리지 않는 곳). 전달됐으면(또는 웹훅이 없어 로그만 남겼으면) true */
    alert,
    /** 응답 뒤에 보낸다(사용자 요청 처리 중) */
    later(text: string) {
      background(alert(text));
    },
    count(name: string, n = 1) {
      background(bump({ [name]: n }));
    },

    // ── 바로 알림 ───────────────────────────────────────────
    /** 회원 가입(바로 가입·게스트 전환) — 게스트 생성은 알리지 않는다 */
    signup(input: { provider: string; converted: boolean }) {
      background(
        (async () => {
          const [row] = await db
            .select({ n: sql<number>`count(*)`.mapWith(Number) })
            .from(users)
            .where(and(isNotNull(users.registeredAt), sql`${users.deletedAt} is null`));
          const how = `${providerLabel(input.provider)}${input.converted ? ' (게스트에서 전환)' : ''}`;
          await alert(`👤 새 회원이 가입했어요 · ${how} · 전체 회원 ${(row?.n ?? 0).toLocaleString('ko-KR')}명`);
        })(),
      );
    },
    paid(input: { productName: string; amount: number; provider: string; orderId: string; repeat?: boolean }) {
      background(alert(`💳 결제 완료 · ${input.productName} ${won(input.amount)} · ${paymentLabel(input.provider)}${input.repeat ? ' · 같은 결제창으로 한 번 더 결제(새 주문으로 지급)' : ''} · 주문 ${input.orderId}`));
    },
    /**
     * 환불·결제 취소로 지급분을 회수했을 때. refundedAmount 는 실제로 돌려준 금액(관리자의 질문권 팩 부분 취소처럼 주문 금액과 다를 때만 넘긴다).
     * 하루 요약의 환불 건수·금액도 여기서 센다
     */
    refunded(input: { productName: string; amount: number; refundedAmount?: number; provider: string; orderId: string; status: 'refunded' | 'canceled'; reason: string }) {
      const what = input.status === 'refunded' ? '환불' : '결제 취소';
      const money = input.refundedAmount ?? input.amount;
      const shown = money === input.amount ? won(input.amount) : `${won(input.amount)} 중 ${won(money)}`;
      background(
        Promise.all([
          bump({ 'refund.count': 1, 'refund.amount': money }),
          alert(`↩️ ${what} · ${input.productName} ${shown} · ${paymentLabel(input.provider)} · 지급분 회수 완료 · 주문 ${input.orderId} · ${input.reason}`),
        ]),
      );
    },
    /** 결제사가 부분 환불을 알렸을 때 — 자동으로 회수하지 않으니 운영자가 회수할 질문권을 정한다. 웹훅 안에서 부르므로 보낼 때까지 기다린다 */
    async partialRefund(input: { productName: string; amount: number | null; provider: string; orderId: string }) {
      await Promise.all([
        bump({ 'refund.partial.count': 1, 'refund.partial.amount': input.amount ?? 0 }).catch(() => undefined),
        alert(`↩️ 부분 환불 · ${input.productName} 중 ${input.amount === null ? '?' : won(input.amount)} · ${paymentLabel(input.provider)} · 자동으로 회수하지 않았어요. 회수할 질문권을 확인해 주세요 · 주문 ${input.orderId}`),
      ]);
    },
    /** 처리하지 못한 서버 오류(500) — 5분 창으로 묶는다 */
    serverError(method: string, path: string, error: unknown) {
      const route = routeOf(path);
      const first = safeErrorText(error).split('\n')[0]!.slice(0, 200);
      background(Promise.all([bump({ 'server.error': 1 }), once(`err:${method}:${route}`, ERROR_ALERT_WINDOW_MS, `🔥 서버 오류 · ${method} ${route} · ${first}`)]));
    },
    /** AI 호출 결과 — 하루 호출 수·토큰을 모델별로 센다(하루 요약의 예상 비용) */
    aiUsage(kind: string, model: string, usage: AiUsage) {
      background(
        bump({
          [`ai.kind.${kind}`]: 1,
          [`ai.model.${model}.calls`]: 1,
          [`ai.model.${model}.in`]: usage.input_tokens,
          [`ai.model.${model}.out`]: usage.output_tokens,
          [`ai.model.${model}.cw`]: usage.cache_creation_input_tokens ?? 0,
          [`ai.model.${model}.cr`]: usage.cache_read_input_tokens ?? 0,
        }),
      );
    },
    aiFailure(kind: AiFailureKind, where: string) {
      background(Promise.all([bump({ 'ai.fail': 1 }), once(`ai:${kind}`, INCIDENT_ALERT_WINDOW_MS, `🤖 AI 장애 · ${AI_FAILURE_TEXT[kind]} (처음 실패: ${AI_KIND_LABELS[where] ?? where})`)]));
    },
    /** 서명·형식 검증에 실패한 결제 웹훅 — 웹훅 비밀값이 바뀌었으면 결제가 확인되지 않으니 바로 알린다 */
    async webhookRejected(providerId: string) {
      // 서명이 틀린 요청을 쏟아부어도 D1 쓰기가 요청마다 생기지 않게 같은 isolate 에서는 짧게 묶는다(알림 자체는 once 로 이미 묶인다)
      const t = Date.now();
      if (t - (lastWebhookReject.get(providerId) ?? 0) < WEBHOOK_REJECT_RECORD_GAP_MS) return;
      lastWebhookReject.set(providerId, t);
      await Promise.all([
        bump({ 'webhook.rejected': 1 }),
        once(`webhook:${providerId}`, INCIDENT_ALERT_WINDOW_MS, `🚫 결제 웹훅 검증 실패 · ${paymentLabel(providerId)} · 서명이 틀린 알림을 거절했어요. 웹훅 비밀값(시크릿)이 결제사 설정과 같은지 확인해 주세요. 계속되면 결제가 확인되지 않아요`),
      ]);
    },
    /** 새 문의 — 유형만 알린다. 본문·이메일·이름은 넣지 않는다(응답 뒤에 보낸다) */
    inquiry(type: InquiryType) {
      background(alert(`📮 새 문의 1건 · ${INQUIRY_TYPE_LABEL[type]} · 관리자 화면의 문의 메뉴에서 확인해 주세요`));
    },
    /** 이메일 로그인 잠금 발동(같은 이메일로 여러 번 틀림) */
    loginLocked() {
      background(bump({ 'auth.locked': 1 }));
    },
    /** 오늘의 운세 푸시 발송 결과 — 다음 날 하루 요약에 나온다. 예약 실행 안이라 기록할 때까지 기다린다 */
    async pushResult(result: { users: number; skipped: number; sent: number; failed: number; removed: number }) {
      await bump({ 'push.users': result.users, 'push.skipped': result.skipped, 'push.sent': result.sent, 'push.failed': result.failed, 'push.removed': result.removed });
    },
    /** 매일 저녁 질문권(20:00 KST) 지급 결과 — 받은 회원 수만 센다. 다음 날 하루 요약에 나온다. 예약 실행 안이라 기록할 때까지 기다린다 */
    async dailyTicketResult(result: { granted: number }) {
      await bump({ 'ticket.daily': result.granted });
    },

    // ── 예약 실행 ───────────────────────────────────────────
    /**
     * 끝난 묶음 창 정리 — 창 안에서 같은 알림이 더 있었으면 'N건 더'를 알린다.
     * DB 장애 중 메모리로 센 창도 같은 방식으로 알린다(그 인스턴스에서 센 만큼만)
     */
    async flushWindows() {
      const t = now();
      let dbError: unknown;
      try {
        const rows = await db.select().from(opsCounters).where(sql`${opsCounters.key} like 'b:%'`);
        for (const row of rows) {
          const end = Number(row.key.slice(row.key.lastIndexOf(':') + 1));
          if (!Number.isFinite(end) || end > t) continue;
          if (row.value > 1) await alert(`↪︎ 같은 알림 ${row.value - 1}건 더 (${kstClock(end)}까지) · ${row.note ?? row.key}`);
          await db.delete(opsCounters).where(eq(opsCounters.key, row.key));
        }
      } catch (e) {
        dbError = e;
      }
      for (const [key, w] of memoryWindows) {
        const end = Number(key.slice(key.lastIndexOf(':') + 1));
        if (end > t) continue;
        if (w.count > 1) await alert(`↪︎ 같은 알림 ${w.count - 1}건 더 (${kstClock(end)}까지, DB 장애 중 이 인스턴스에서 센 수) · ${w.note}`);
        memoryWindows.delete(key);
      }
      if (dbError) throw dbError;
    },

    /**
     * 결제 확인 지연 — 결제를 기다리는 주문(awaitingAt, commerce getOrder 가 결제 확인 화면에 머문 주문에만 남긴다)인데
     * 30분이 지나도 결제 알림이 오지 않은 주문. 웹훅 전달이 끊긴 경우를 잡으려는 것이다.
     * '결제하지 않고 돌아가기'로 나간 주문은 failed 라 여기 걸리지 않는다. 주문마다 알림이 전달된 뒤에만 표시(delayAlerted)해서,
     * 전송이 실패하면 다음 실행에서 다시 알린다
     */
    async checkPendingPayments() {
      const t = now();
      const stale = await db
        .select({ id: orders.id, orderName: orders.orderName, amount: orders.amount, provider: orders.provider })
        .from(orders)
        .where(
          and(
            eq(orders.status, 'pending'),
            sql`json_extract(${orders.metadata}, '$.awaitingAt') <= ${t - PAYMENT_DELAY_MS}`,
            sql`json_extract(${orders.metadata}, '$.delayAlerted') is null`,
          ),
        )
        .limit(20);
      if (stale.length === 0) return 0;
      const lines = stale.map((o) => `· ${o.orderName} ${won(o.amount)} · ${paymentLabel(o.provider)} · 주문 ${o.id}`);
      const delivered = await alert(
        `⏳ 결제 확인 지연 · 결제 확인 화면에서 기다렸지만 30분 넘게 결제 알림이 오지 않은 주문 ${stale.length}건이에요. 결제사 판매자 화면에서 결제됐는지 확인하고, 결제됐으면 웹훅 설정을 점검해 주세요\n${lines.join('\n')}`,
      );
      if (!delivered) return 0;
      await db
        .update(orders)
        .set({ metadata: sql`json_set(coalesce(${orders.metadata}, '{}'), '$.delayAlerted', ${t})` })
        .where(and(inArray(orders.id, stale.map((o) => o.id)), eq(orders.status, 'pending')));
      return stale.length;
    },

    /** 관리자 통계(GET /admin/stats) — 오늘을 포함한 최근 days 일(KST). 계산은 stats.ts */
    stats: (days: AdminStatsDays) => adminStats(db, now(), days),

    /** 어제(KST) 하루 요약 글 — dailySummary.ts */
    dailySummaryText: () => dailySummaryText(db, now()),
    async sendDailySummary() {
      await alert(await dailySummaryText(db, now()));
    },
    /** 오래된 기록 지우기(매일 08:00 KST) — 보관 기간과 지우는 대상은 retention.ts */
    cleanup: () => cleanupOldRecords(db, now()),
  };
}

export type OpsService = ReturnType<typeof createOpsService>;
