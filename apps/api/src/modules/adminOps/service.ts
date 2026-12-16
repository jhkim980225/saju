/**
 * 관리자 운영 상태(GET /admin/ops)와 대시보드 '확인할 일'(GET /admin/todo).
 *  - 예약 실행 기록(cron_runs): worker.ts 의 run() 이 작업마다 한 줄 남기고(recordRun), 여기서 일마다 마지막 실행·실패 수·지연을 낸다
 *  - 결제 웹훅 최근 수신: webhook_events 에서 시각·종류·상품·금액·처리 결과만 꺼낸다(결제자 정보는 돌려주지 않는다).
 *    처리 결과는 처리함 / 중복(이미 처리한 이벤트를 다시 받음, commerce 의 DUPLICATE_EVENT 행) / 대상 미정('pending:' 권한이 남은 주문) /
 *    환불 필요(DUPLICATE_PAYMENT 행: 지급하지 않은 결제) / 처리 안 됨
 *  - 날짜별 서버 오류·AI 호출·AI 예상 비용: 하루 집계(ops_counters)를 관리자 통계와 같은 함수(aiCostOf)로 계산한다
 * 응답에 이메일·이름·생년월일·질문 내용을 넣지 않는다.
 */
import { and, count, desc, eq, gte, inArray, like, lt, min, notInArray, sql } from 'drizzle-orm';
import { type AdminCronJobDto, type AdminOpsDailyDto, type AdminOpsDto, type AdminStatsDays, type AdminTodoDto, type AdminWebhookEventDto, type CronJobName } from '@saju/shared';
import type { Db } from '../../db/client.js';
import { cronRuns, entitlements, inquiries, loginFailures, opsCounters, orders, webhookEvents } from '../../db/schema.js';
import { newId } from '../../lib/ids.js';
import { safeErrorText } from '../../lib/log.js';
import { REQUEST_CLAIM_PROVIDER } from '../../lib/requestClaim.js';
import { LOGIN_MAX_FAILURES, LOGIN_WINDOW_MS } from '../auth/loginThrottle.js';
import { listDeadlines } from '../adminContent/service.js';
import { DUPLICATE_EVENT_TYPE, DUPLICATE_PAYMENT_TYPE } from '../commerce/service.js';
import { PAYMENT_DELAY_MS, USD_KRW, aiCostOf, kstDate, kstDayStart, paymentLabel } from '../ops/service.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * 기록하는 예약 작업 — 크론 글은 wrangler.jsonc triggers.crons 와 worker.ts(DAILY_CRON, EVENING_TICKET_CRON)의 분기와 같아야 한다.
 * maxGapMs 보다 오래 실행되지 않으면 '지연'이다. 10분 작업은 세 번 거르면(30분), 하루 작업은 한 시간 넘게 늦으면(25시간) 지연으로 본다.
 * when 이 있는 작업은 그 설정이 켜져 있을 때만 실행된다(꺼져 있으면 '꺼짐'이고 지연으로 세지 않는다)
 */
export const CRON_JOBS: { name: CronJobName; cron: string; schedule: string; maxGapMs: number; when?: 'push' | 'toss' }[] = [
  { name: '매일 저녁 질문권', cron: '0 11 * * *', schedule: '매일 20:00 KST', maxGapMs: DAY + HOUR },
  { name: '결제 확인 지연', cron: '*/10 * * * *', schedule: '10분마다', maxGapMs: 30 * MINUTE },
  { name: '묶음 알림 정리', cron: '*/10 * * * *', schedule: '10분마다', maxGapMs: 30 * MINUTE },
  { name: '운영 하루 요약', cron: '0 23 * * *', schedule: '매일 08:00 KST', maxGapMs: DAY + HOUR },
  { name: '운영 집계 정리', cron: '0 23 * * *', schedule: '매일 08:00 KST', maxGapMs: DAY + HOUR },
  { name: '오늘의 운세 푸시', cron: '0 23 * * *', schedule: '매일 08:00 KST(켜져 있을 때)', maxGapMs: DAY + HOUR, when: 'push' },
  { name: '토스 환불 확인', cron: '0 23 * * *', schedule: '매일 08:00 KST(토스 결제가 켜져 있을 때)', maxGapMs: DAY + HOUR, when: 'toss' },
];

/** 매일 저녁 질문권 예약 작업 이름 — 관리자 질문권 화면이 이 이름의 실행 기록(결과 수치)을 읽는다 */
export const DAILY_TICKET_JOB: CronJobName = '매일 저녁 질문권';

/** 예약 실행 결과 수치(cron_runs.result) — 숫자·날짜만 담는다(개인정보 없음) */
export type CronRunResult = Record<string, number | string | null>;

/** 결제 웹훅 목록에서 뺄 기록 — 요청 ID 선점·광고 보상, 먼저 온 환불 표시(VOIDED). 중복 수신·중복 결제 표시 행은 목록에 넣는다 */
const NON_PAYMENT_PROVIDERS = [REQUEST_CLAIM_PROVIDER, 'admob', 'toss_ad'];
const MARKER_TYPES = ['VOIDED'];
const WEBHOOK_LIST_SIZE = 30;
/** 오류 글은 이름과 짧은 메시지만(SQL 값은 safeErrorText 가 지운다) */
const ERROR_TEXT_MAX = 200;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const at = (o: unknown, path: string): unknown => path.split('.').reduce<unknown>((v, k) => (isObj(v) ? v[k] : undefined), o);
const firstStr = (o: unknown, paths: string[]) => paths.map((p) => at(o, p)).find((v): v is string => typeof v === 'string' && v !== '') ?? null;
const firstNum = (o: unknown, paths: string[]) => paths.map((p) => at(o, p)).find((v): v is number => typeof v === 'number' && Number.isFinite(v)) ?? null;

/**
 * 결제사별 웹훅 사본에서 주문을 찾을 단서와 금액만 꺼낸다(구매자 정보는 읽지 않는다).
 * 그로블 data.object.*, 토스페이먼츠·포트원 verified.*(재조회한 결제), 테스트 결제는 본문, 스토어 알림은 voided.orderId
 */
function webhookHints(payload: unknown) {
  return {
    orderId: firstStr(payload, ['verified.orderId', 'orderId', 'voided.orderId']),
    paymentKey: firstStr(payload, ['data.object.merchantUid', 'verified.paymentKey', 'verified.paymentId']),
    amount: firstNum(payload, ['data.object.pricing.finalAmount', 'data.object.refund.amount', 'verified.totalAmount', 'verified.amount.total', 'amount']),
  };
}

export function createAdminOpsService(db: Db, flags: { push: () => boolean; toss: () => boolean }, now: () => number = () => Date.now()) {
  /** 일마다 마지막 실행과 지연 판정 — 기간(start 이후) 실행·실패 수도 함께 */
  const cronJobs = async (start: number): Promise<AdminCronJobDto[]> => {
    const t = now();
    const [lasts, counts, [since]] = await Promise.all([
      Promise.all(
        CRON_JOBS.map(async (job) => (await db.select().from(cronRuns).where(eq(cronRuns.name, job.name)).orderBy(desc(cronRuns.startedAt)).limit(1))[0]),
      ),
      db
        .select({ name: cronRuns.name, runs: count(), failures: sql<number>`coalesce(sum(case when ${cronRuns.ok} = 0 then 1 else 0 end), 0)`.mapWith(Number) })
        .from(cronRuns)
        .where(gte(cronRuns.startedAt, start))
        .groupBy(cronRuns.name),
      // 기록을 처음 남긴 때 — 기록이 없는 작업도 이보다 한 주기 넘게 지났으면 지연이다(배포 직후에는 기록이 없어도 지연이 아니다)
      db.select({ first: min(cronRuns.startedAt) }).from(cronRuns),
    ]);
    const recordingSince = since?.first ?? null;
    const byName = new Map(counts.map((c) => [c.name, c]));
    return CRON_JOBS.map((job, i) => {
      const last = lasts[i];
      const enabled = job.when ? flags[job.when]() : true;
      const delayed = enabled && (last ? t - last.startedAt > job.maxGapMs : recordingSince !== null && t - recordingSince > job.maxGapMs);
      const status: AdminCronJobDto['status'] = !enabled ? 'off' : delayed ? 'delayed' : !last ? 'never' : last.ok ? 'ok' : 'failed';
      return {
        name: job.name,
        schedule: job.schedule,
        cron: job.cron,
        enabled,
        lastStartedAt: last?.startedAt ?? null,
        lastDurationMs: last ? last.finishedAt - last.startedAt : null,
        lastOk: last ? last.ok === 1 : null,
        lastError: last?.error ?? null,
        runs: byName.get(job.name)?.runs ?? 0,
        failures: byName.get(job.name)?.failures ?? 0,
        delayed,
        status,
      };
    });
  };

  /**
   * 최근 받은 결제 웹훅·스토어 알림 — 이어진 주문의 상품 이름과 금액만 붙인다.
   *  - 중복 수신 행(DUPLICATE_EVENT)은 처음 받은 이벤트 행(payload.of)의 사본으로 주문을 찾고, 종류는 처음 이벤트의 종류다
   *  - 중복 결제 표시 행(DUPLICATE_PAYMENT)은 payload 의 주문 ID·금액을 쓴다
   *  - 처리한 이벤트의 주문에 'pending:' 권한이 남아 있으면 대상 미정(사주 저장 전 결제)이다
   */
  const recentWebhooks = async (): Promise<AdminWebhookEventDto[]> => {
    const rows = await db
      .select({ provider: webhookEvents.provider, type: webhookEvents.eventType, payload: webhookEvents.payload, processedAt: webhookEvents.processedAt, createdAt: webhookEvents.createdAt })
      .from(webhookEvents)
      .where(and(notInArray(webhookEvents.provider, NON_PAYMENT_PROVIDERS), notInArray(webhookEvents.eventType, MARKER_TYPES)))
      .orderBy(desc(webhookEvents.createdAt))
      .limit(WEBHOOK_LIST_SIZE);
    // 중복 수신 행이 가리키는 처음 이벤트의 사본
    const originKeys = [...new Set(rows.filter((r) => r.type === DUPLICATE_EVENT_TYPE).map((r) => firstStr(r.payload, ['of'])).filter((v): v is string => v !== null))];
    const origins = originKeys.length > 0 ? await db.select({ id: webhookEvents.id, type: webhookEvents.eventType, payload: webhookEvents.payload }).from(webhookEvents).where(inArray(webhookEvents.id, originKeys)) : [];
    const originOf = new Map(origins.map((o) => [o.id, o]));
    const views = rows.map((r) => {
      if (r.type === DUPLICATE_EVENT_TYPE) {
        const origin = originOf.get(firstStr(r.payload, ['of']) ?? '');
        return { kind: 'duplicate' as const, type: origin?.type ?? firstStr(r.payload, ['type']) ?? r.type, hints: webhookHints(origin?.payload) };
      }
      if (r.type === DUPLICATE_PAYMENT_TYPE) return { kind: 'refund_needed' as const, type: r.type, hints: webhookHints(r.payload) };
      return { kind: r.processedAt ? ('processed' as const) : ('unprocessed' as const), type: r.type, hints: webhookHints(r.payload) };
    });
    const orderIds = [...new Set(views.map((v) => v.hints.orderId).filter((v): v is string => v !== null))];
    const keys = [...new Set(views.map((v) => v.hints.paymentKey).filter((v): v is string => v !== null))];
    const pick = { id: orders.id, name: orders.orderName, amount: orders.amount, provider: orders.provider, paymentKey: orders.providerPaymentKey };
    const [byId, byKey] = await Promise.all([
      orderIds.length > 0 ? db.select(pick).from(orders).where(inArray(orders.id, orderIds)) : Promise.resolve([]),
      keys.length > 0 ? db.select(pick).from(orders).where(inArray(orders.providerPaymentKey, keys)) : Promise.resolve([]),
    ]);
    // 다른 결제사의 주문과 이어지지 않게 결제사까지 맞춘다(스토어 알림은 iap_* 주문)
    const linked = rows.map((r, i) => {
      const h = views[i]!.hints;
      return byId.find((o) => o.id === h.orderId && o.provider === r.provider) ?? byKey.find((o) => o.paymentKey === h.paymentKey && o.provider === r.provider);
    });
    const linkedIds = [...new Set(linked.map((o) => o?.id).filter((v): v is string => Boolean(v)))];
    // 사주 없이 먼저 결제해 대상이 정해지지 않은 주문 — 'pending:<템플릿>:<주문 ID>' 권한이 남아 있다(commerce entitlementKeys)
    const pendingOrders =
      linkedIds.length > 0
        ? new Set(
            (await db.selectDistinct({ orderId: entitlements.orderId }).from(entitlements).where(and(inArray(entitlements.orderId, linkedIds), like(entitlements.key, 'pending:%')))).map((e) => e.orderId),
          )
        : new Set<string | null>();
    return rows.map((r, i) => {
      const v = views[i]!;
      const order = linked[i];
      const result: AdminWebhookEventDto['result'] = v.kind === 'processed' && order && pendingOrders.has(order.id) ? 'pending_target' : v.kind;
      return {
        receivedAt: r.createdAt,
        provider: r.provider,
        providerLabel: paymentLabel(r.provider),
        type: v.type,
        productName: order?.name ?? null,
        amount: v.hints.amount ?? order?.amount ?? null,
        orderId: order?.id ?? null,
        result,
      };
    });
  };

  /**
   * 예약 작업 실행 한 번을 기록한다. 오류는 이름과 짧은 메시지만 200자까지 남긴다(safeErrorText 가 SQL 값을 지운다).
   * result 는 작업이 돌려준 결과 수치(숫자·날짜만)
   */
  const recordRun = async (input: { name: CronJobName; startedAt: number; finishedAt: number; failed: boolean; error?: unknown; result?: CronRunResult | null }) => {
    await db.insert(cronRuns).values({
      id: newId(),
      name: input.name,
      startedAt: input.startedAt,
      finishedAt: input.finishedAt,
      ok: input.failed ? 0 : 1,
      error: input.failed ? safeErrorText(input.error).split('\n')[0]!.slice(0, ERROR_TEXT_MAX) : null,
      result: input.result ?? null,
    });
  };

  return {
    recordRun,
    /**
     * 예약 작업 하나를 실행하고 기록한다(worker.ts run). 작업이 실패해도, 기록이 실패해도(DB 장애 등) 예외를 던지지 않는다 —
     * 하나가 실패해도 다음 작업을 이어서 하고, 기록 때문에 예약 작업이 막히지 않게 한다.
     * summarize 를 주면 작업이 돌려준 값을 결과 수치로 바꿔 함께 남긴다(매일 저녁 질문권의 대상·지급·건너뜀)
     */
    async track<T>(name: CronJobName, task: () => Promise<T>, summarize?: (value: T) => CronRunResult) {
      const startedAt = now();
      let failed = false;
      let error: unknown;
      let result: CronRunResult | null = null;
      try {
        const value = await task();
        if (summarize) {
          try {
            result = summarize(value);
          } catch {
            result = null;
          }
        }
      } catch (e) {
        failed = true;
        error = e;
        console.error(`[scheduled] ${name} 실패`, safeErrorText(e).split('\n')[0]);
      }
      try {
        await recordRun({ name, startedAt, finishedAt: now(), failed, error, result });
      } catch (e) {
        console.error(`[scheduled] ${name} 실행 기록 실패`, safeErrorText(e).split('\n')[0]);
      }
    },

    /** 운영 상태(GET /admin/ops) — 오늘을 포함한 최근 days 일(KST) */
    async overview(days: AdminStatsDays): Promise<AdminOpsDto> {
      const t = now();
      const today = kstDate(t);
      const end = kstDayStart(today) + DAY;
      const start = end - days * DAY;
      const dates = Array.from({ length: days }, (_, i) => kstDate(start + i * DAY));
      const awaitingAt = sql<number>`json_extract(${orders.metadata}, '$.awaitingAt')`;

      const [jobs, webhooks, [pending], [locked], counters] = await Promise.all([
        cronJobs(start),
        recentWebhooks(),
        db
          .select({ n: count(), delayed: sql<number>`coalesce(sum(case when ${awaitingAt} <= ${t - PAYMENT_DELAY_MS} then 1 else 0 end), 0)`.mapWith(Number) })
          .from(orders)
          .where(and(eq(orders.status, 'pending'), sql`${awaitingAt} >= ${start}`)),
        db
          .select({ n: count() })
          .from(loginFailures)
          .where(and(gte(loginFailures.count, LOGIN_MAX_FAILURES), gte(loginFailures.windowStart, t - LOGIN_WINDOW_MS))),
        db
          .select({ key: opsCounters.key, value: opsCounters.value })
          .from(opsCounters)
          .where(and(gte(opsCounters.key, `d:${dates[0]}:`), lt(opsCounters.key, `d:${today};`))),
      ]);

      const cnt = new Map<string, Map<string, number>>();
      for (const r of counters) {
        const date = r.key.slice(2, 12);
        if (!cnt.has(date)) cnt.set(date, new Map());
        cnt.get(date)!.set(r.key.slice(13), r.value);
      }
      const daily: AdminOpsDailyDto[] = dates.map((date) => {
        const c = cnt.get(date) ?? new Map<string, number>();
        const get = (k: string) => c.get(k) ?? 0;
        const ai = aiCostOf(c.keys(), get);
        return {
          date,
          serverErrors: get('server.error'),
          aiCalls: ai.calls,
          aiFailures: get('ai.fail'),
          aiCostKrw: Math.round(ai.usd * USD_KRW),
          aiByKind: { report: get('ai.kind.report'), taekil: get('ai.kind.taekil'), chat: get('ai.kind.chat'), tarot: get('ai.kind.tarot'), dream: get('ai.kind.dream') },
        };
      });

      return {
        generatedAt: t,
        days,
        cronJobs: jobs,
        webhooks,
        pendingPayments: pending?.n ?? 0,
        delayedPayments: pending?.delayed ?? 0,
        lockedLogins: locked?.n ?? 0,
        daily,
      };
    },

    /**
     * 대시보드 '확인할 일'(GET /admin/todo) — 답변 대기 문의, 환불 요청, 지연·실패한 예약 실행, 마감.
     * 마감은 콘텐츠 점검과 같은 목록(adminContent listDeadlines)에서 날짜가 있고 끝나지 않은 일 가운데 기한 지난 일, 30일 이내 일, 그리고 다음 마감 하나
     */
    async todo(): Promise<AdminTodoDto> {
      const t = now();
      const [[open], [refunds], jobs] = await Promise.all([
        db.select({ n: count() }).from(inquiries).where(eq(inquiries.status, 'open')),
        db
          .select({ n: count() })
          .from(orders)
          .where(and(eq(orders.status, 'paid'), sql`json_extract(${orders.metadata}, '$.refundRequestedAt') is not null`)),
        cronJobs(t - DAY),
      ]);
      const dated = listDeadlines(kstDate(t))
        .filter((d) => d.status === 'upcoming' || d.status === 'soon' || d.status === 'overdue')
        .sort((a, b) => a.daysLeft! - b.daysLeft!);
      // 다음 마감(기한이 아직 지나지 않은 일 가운데 가장 가까운 것) — 30일 밖이어도 하나는 띄운다
      const next = dated.find((d) => d.daysLeft! >= 0);
      return {
        generatedAt: t,
        openInquiries: open?.n ?? 0,
        refundRequests: refunds?.n ?? 0,
        delayedCronJobs: jobs.filter((j) => j.status === 'delayed').length,
        failedCronJobs: jobs.filter((j) => j.status === 'failed').length,
        deadlines: dated.filter((d) => d === next || d.status !== 'upcoming'),
      };
    },
  };
}

export type AdminOpsService = ReturnType<typeof createAdminOpsService>;
