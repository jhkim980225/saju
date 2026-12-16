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
import { and, eq, gte, inArray, isNotNull, lt, sql } from 'drizzle-orm';
import { INQUIRY_RETENTION_YEARS, INQUIRY_TYPE_LABEL, type AdminDailyStatDto, type AdminStatsDays, type AdminStatsDto, type InquiryType, type OrderDto } from '@saju/shared';
import type { AppConfig } from '../../config/env.js';
import type { Db } from '../../db/client.js';
import { DUPLICATE_EVENT_TYPE } from '../commerce/service.js';
import { attendance, chatMessages, cronRuns, dailyFreeChats, emailVerifications, inquiries, loginFailures, opsCounters, orders, reports, tarotReadings, users, webhookEvents } from '../../db/schema.js';
import { background, createOpsAlert } from '../../lib/alert.js';
import { safeErrorText } from '../../lib/log.js';
import { REQUEST_CLAIM_PROVIDER } from '../../lib/requestClaim.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const KST_OFFSET = 9 * HOUR;

/** 서버 오류 알림 묶음 창 — 창의 첫 오류는 바로 알리고, 나머지는 창이 끝난 뒤 'N건 더'로 한 번에 알린다 */
export const ERROR_ALERT_WINDOW_MS = 5 * 60_000;
/** AI 장애·웹훅 서명 오류 알림 묶음 창 */
export const INCIDENT_ALERT_WINDOW_MS = 30 * 60_000;
/** 결제 확인 화면에 들어온 뒤 이만큼 지나도 결제 알림이 없으면 운영자에게 알린다 */
export const PAYMENT_DELAY_MS = 30 * 60_000;
/** 하루 집계 행 보관 기간 */
const COUNTER_RETENTION_MS = 40 * DAY;

/**
 * webhook_events 보관 기간(정리 작업 cleanup 이 지운다)
 *  - 요청 ID 선점(provider app): 같은 요청의 재전송은 몇 초~몇 분 안에 온다. 꿈풀이 결과 전체·프로필 이름이 담기므로 짧게 둔다
 *  - 광고 보상(admob, toss_ad): 거래 ID 중복 차단용. AdMob 재전송과 토스 날짜 열기(당일만 읽음)에 30일이면 충분하다
 *  - 결제 웹훅·스토어 알림·환불 표시: 재전송·늦은 환불(카드 이의 제기 등)을 막아야 하므로 180일
 *  - 중복 수신 표시(event_type DUPLICATE_EVENT, commerce): 관리자 운영 상태에서 최근 수신을 보는 데만 쓰므로 30일
 */
export const EVENT_RETENTION_MS = { request: 2 * DAY, reward: 30 * DAY, payment: 180 * DAY, duplicate: 30 * DAY } as const;
const REWARD_PROVIDERS = ['admob', 'toss_ad'];
/** 로그인 실패 집계 보관 기간 — 집계 창(15분)이 지난 행은 없는 것과 같다 */
const LOGIN_FAILURE_RETENTION_MS = DAY;
/** 출석 기록 보관 기간 — 연속 출석 판단에는 어제 행만 쓴다(modules/attendance) */
export const ATTENDANCE_RETENTION_MS = 40 * DAY;
/** 예전 '오늘의 무료 질문' 기록 보관 기간 — 2026-12-15 부터 새 행을 쓰지 않는다. 운영에 남은 행을 지우려고 정리는 그대로 둔다(db/schema.ts dailyFreeChats) */
export const DAILY_FREE_CHAT_RETENTION_MS = 7 * DAY;
/** 처리를 마친 문의 보관 기간 — 마지막으로 바뀐 때부터 3년(전자상거래법의 소비자 불만·분쟁 처리 기록). 답변 대기 문의는 지우지 않는다 */
export const INQUIRY_RETENTION_MS = INQUIRY_RETENTION_YEARS * 365 * DAY;
/** 예약 실행 기록(cron_runs) 보관 기간 — 운영 상태 화면은 30일까지만 본다 */
export const CRON_RUN_RETENTION_MS = 90 * DAY;
/** 웹훅 서명 실패를 기록하는 최소 간격(같은 isolate 기준) */
const WEBHOOK_REJECT_RECORD_GAP_MS = 10_000;
const lastWebhookReject = new Map<string, number>();

/** AI 단가(달러 / 100만 토큰: 입력, 출력). 캐시 쓰기는 입력의 1.25배, 캐시 읽기는 0.1배로 어림한다 */
const AI_PRICES: [prefix: string, input: number, output: number][] = [
  ['claude-haiku-5-5', 0.1, 0.5],
  ['claude-sonnet-5-5', 2, 10],
  ['claude-opus-5-5', 4, 20],
];
/** 비용을 원으로 어림할 때 쓰는 환율 */
export const USD_KRW = 1450;

const PROVIDER_LABELS: Record<string, string> = {
  guest: '게스트',
  email: '이메일',
  kakao: '카카오',
  naver: '네이버',
  google: '구글',
  apple: '애플',
  toss: '토스',
};
const PAYMENT_LABELS: Record<string, string> = {
  groble: '웹(그로블)',
  toss: '웹(토스페이먼츠)',
  portone: '웹(포트원)',
  mock: '테스트 결제',
  iap_toss: '토스 미니앱',
  iap_apple: 'App Store',
  iap_google: 'Google Play',
};
const AI_KIND_LABELS: Record<string, string> = { report: '리포트 다듬기', taekil: '택일 상세', chat: 'AI 상담', tarot: '타로 이야기', dream: 'AI 꿈풀이' };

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

export const kstDate = (t: number) => new Date(t + KST_OFFSET).toISOString().slice(0, 10);
/** KST 날짜(YYYY-MM-DD) 하루의 시작 시각(epoch ms) */
export const kstDayStart = (date: string) => Date.parse(`${date}T00:00:00Z`) - KST_OFFSET;
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const tokens = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : String(n));
const hhmm = (t: number) => new Date(t + KST_OFFSET).toISOString().slice(11, 16);
export const providerLabel = (p: string) => PROVIDER_LABELS[p] ?? p;
export const paymentLabel = (p: string) => PAYMENT_LABELS[p] ?? p;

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

/**
 * 하루 집계의 모델별 토큰(ai.model.<모델>.<in|out|cw|cr|calls>)으로 AI 호출 수·토큰·예상 비용(달러)을 낸다.
 * 단가를 모르는 모델은 비용에서 빼고 unpriced 로 알린다
 */
export function aiCostOf(keys: Iterable<string>, get: (k: string) => number) {
  const models = [...new Set([...keys].filter((k) => k.startsWith('ai.model.')).map((k) => k.slice('ai.model.'.length, k.lastIndexOf('.'))))];
  let usd = 0;
  let unpriced = false;
  let calls = 0;
  let inTok = 0;
  let outTok = 0;
  for (const m of models) {
    const [inp, out, cw, cr] = ['in', 'out', 'cw', 'cr'].map((s) => get(`ai.model.${m}.${s}`)) as [number, number, number, number];
    calls += get(`ai.model.${m}.calls`);
    inTok += inp + cw + cr;
    outTok += out;
    const price = AI_PRICES.find(([prefix]) => m.startsWith(prefix));
    if (!price) {
      unpriced = true;
      continue;
    }
    usd += ((inp + cw * 1.25 + cr * 0.1) * price[1] + out * price[2]) / 1_000_000;
  }
  return { calls, inTok, outTok, usd, unpriced };
}

export function createOpsService(config: Pick<AppConfig, 'OPS_ALERT_WEBHOOK_URL' | 'APP_NAME'>, db: Db, now: () => number = () => Date.now()) {
  const alert = createOpsAlert(config);
  /** DB 를 쓸 수 없을 때(그것 자체가 장애) 묶음 창을 이 인스턴스 메모리로 대신한다 — 끝난 창은 flushWindows 가 'N건 더'로 알린다 */
  const memoryWindows = new Map<string, { count: number; note: string }>();

  const dayKey = (name: string, t = now()) => `d:${kstDate(t)}:${name}`;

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
    if (first) await alert(`${text}\n(같은 알림은 ${hhmm(end)}까지 묶어서 보내요)`);
    return first;
  };

  /** 어제(KST) 하루 요약 글 */
  const dailySummaryText = async (): Promise<string> => {
    const today = kstDate(now());
    const end = kstDayStart(today);
    const start = end - DAY;
    const date = kstDate(start);
    const inDay = (col: Parameters<typeof gte>[0]) => and(gte(col, start), lt(col, end));
    const n = sql<number>`count(*)`.mapWith(Number);

    const [signups, withdrawals, members, paid, byProduct, tarot, chat, reportRows, counters] = await Promise.all([
      db.select({ provider: users.provider, n }).from(users).where(inDay(users.registeredAt)).groupBy(users.provider),
      // 탈퇴는 회원(registered_at 있음)만 센다 — 로그인으로 합쳐져 정리된 게스트는 registered_at 이 없어 빠진다
      db.select({ n }).from(users).where(and(inDay(users.deletedAt), isNotNull(users.registeredAt))),
      db.select({ n }).from(users).where(and(isNotNull(users.registeredAt), sql`${users.deletedAt} is null`)),
      db.select({ n, sum: sql<number>`coalesce(sum(${orders.amount}), 0)`.mapWith(Number) }).from(orders).where(inDay(orders.paidAt)),
      db.select({ name: orders.orderName, n }).from(orders).where(inDay(orders.paidAt)).groupBy(orders.orderName).orderBy(sql`count(*) desc`),
      db.select({ n }).from(tarotReadings).where(inDay(tarotReadings.createdAt)),
      db.select({ n }).from(chatMessages).where(and(inDay(chatMessages.createdAt), eq(chatMessages.role, 'assistant'))),
      db.select({ n }).from(reports).where(inDay(reports.createdAt)),
      db.select().from(opsCounters).where(sql`${opsCounters.key} like ${`d:${date}:%`}`),
    ]);
    const c = new Map(counters.map((r) => [r.key.slice(`d:${date}:`.length), r.value]));
    const get = (k: string) => c.get(k) ?? 0;

    const signupTotal = signups.reduce((s, r) => s + r.n, 0);
    const signupBy = signups
      .sort((a, b) => b.n - a.n)
      .map((r) => `${providerLabel(r.provider)} ${r.n}`)
      .join(' · ');

    // AI 호출·비용 — 모델별 토큰에 단가를 곱한다
    const { calls, inTok, outTok, usd, unpriced } = aiCostOf(c.keys(), get);
    const cost = calls === 0 ? '' : ` · 예상 비용 약 ${won(Math.round(usd * USD_KRW))} ($${usd.toFixed(2)})${unpriced ? ' · 단가를 모르는 모델 제외' : ''}`;
    const byKind = Object.keys(AI_KIND_LABELS)
      .filter((k) => get(`ai.kind.${k}`) > 0)
      .map((k) => `${AI_KIND_LABELS[k]} ${get(`ai.kind.${k}`)}`)
      .join(' · ');

    // 환불 — 실제로 회수한 환불·취소(전액·관리자 부분 취소는 돌려준 금액)와 자동 회수하지 않은 부분 환불 웹훅을 나눠 센다
    const partial = get('refund.partial.count') > 0 ? ` · 부분 환불 ${get('refund.partial.count')}건 ${won(get('refund.partial.amount'))}(자동 회수 안 함)` : '';
    const push =
      get('push.users') + get('push.skipped') + get('push.sent') + get('push.failed') + get('push.removed') > 0
        ? [`🔔 오늘의 운세 푸시 · 대상 ${get('push.users')}명 · 보냄 ${get('push.sent')} · 실패 ${get('push.failed')} · 지운 토큰 ${get('push.removed')} · 건너뜀 ${get('push.skipped')}명`]
        : [];
    const ticket = get('ticket.daily') > 0 ? [`🎟️ 매일 저녁 질문권 · ${get('ticket.daily')}명에게 1회씩 지급`] : [];

    const lines = [
      `📊 어제(${date}) 요약`,
      `👤 가입 ${signupTotal}명${signupBy ? ` (${signupBy})` : ''} · 탈퇴 ${withdrawals[0]?.n ?? 0}명 · 전체 회원 ${(members[0]?.n ?? 0).toLocaleString('ko-KR')}명`,
      `💰 결제 ${paid[0]?.n ?? 0}건 ${won(paid[0]?.sum ?? 0)} · 환불·취소 ${get('refund.count')}건 ${won(get('refund.amount'))}${partial}`,
      ...(byProduct.length > 0 ? [`   └ ${byProduct.map((p) => `${p.name} ${p.n}건`).join(', ')}`] : []),
      `🔮 타로 ${tarot[0]?.n ?? 0}회 · AI 꿈풀이 ${get('ai.kind.dream')}회 · 상담 답변 ${chat[0]?.n ?? 0}회 · 리포트 ${reportRows[0]?.n ?? 0}건`,
      `🧾 AI 호출 ${calls}회${byKind ? ` (${byKind})` : ''} · 입력 ${tokens(inTok)} / 출력 ${tokens(outTok)} 토큰${cost}${get('ai.fail') > 0 ? ` · 실패 ${get('ai.fail')}회` : ''}`,
      ...push,
      ...ticket,
      `🛡️ 로그인 잠금 ${get('auth.locked')}회 · 검증 실패 웹훅 ${get('webhook.rejected')}건 · 서버 오류 ${get('server.error')}건`,
    ];
    return lines.join('\n');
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
          if (row.value > 1) await alert(`↪︎ 같은 알림 ${row.value - 1}건 더 (${hhmm(end)}까지) · ${row.note ?? row.key}`);
          await db.delete(opsCounters).where(eq(opsCounters.key, row.key));
        }
      } catch (e) {
        dbError = e;
      }
      for (const [key, w] of memoryWindows) {
        const end = Number(key.slice(key.lastIndexOf(':') + 1));
        if (end > t) continue;
        if (w.count > 1) await alert(`↪︎ 같은 알림 ${w.count - 1}건 더 (${hhmm(end)}까지, DB 장애 중 이 인스턴스에서 센 수) · ${w.note}`);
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

    /**
     * 관리자 통계(GET /admin/stats) — 오늘을 포함한 최근 days 일(KST)의 날짜별 지표와 누적 합계.
     * 결제 수·매출은 그날 결제된 주문(나중에 환불된 주문 포함)이고, 환불은 그날 실제로 회수한 하루 집계(refund.*)다(어제 요약과 같은 기준).
     * 하루 집계는 40일 보관하므로 days 는 30일까지다. 회원 이메일·이름은 돌려주지 않는다
     */
    async stats(days: AdminStatsDays): Promise<AdminStatsDto> {
      const t = now();
      const today = kstDate(t);
      const end = kstDayStart(today) + DAY;
      const start = end - days * DAY;
      const dates = Array.from({ length: days }, (_, i) => kstDate(start + i * DAY));
      const inRange = (col: Parameters<typeof gte>[0]) => and(gte(col, start), lt(col, end));
      const n = sql<number>`count(*)`.mapWith(Number);
      const sum = (col: Parameters<typeof gte>[0]) => sql<number>`coalesce(sum(${col}), 0)`.mapWith(Number);
      const day = (col: Parameters<typeof gte>[0]) => sql<string>`strftime('%Y-%m-%d', (${col} + ${sql.raw(String(KST_OFFSET))}) / 1000, 'unixepoch')`;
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
        db
          .select({ key: opsCounters.key, value: opsCounters.value })
          .from(opsCounters)
          .where(and(gte(opsCounters.key, `d:${dates[0]}:`), lt(opsCounters.key, `d:${today};`))),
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
      const [nu, su, wd, ta, ch, rp] = [newUsers, signups, withdrawals, tarot, chat, reportRows].map(byDate) as Map<string, number>[];
      const pay = new Map(paid.map((r) => [r.d, r]));
      const cnt = new Map<string, Map<string, number>>();
      for (const r of counters) {
        const date = r.key.slice(2, 12);
        const name = r.key.slice(13);
        if (!cnt.has(date)) cnt.set(date, new Map());
        cnt.get(date)!.set(name, r.value);
      }

      const daily: AdminDailyStatDto[] = dates.map((date) => {
        const c = cnt.get(date) ?? new Map<string, number>();
        const get = (k: string) => c.get(k) ?? 0;
        const ai = aiCostOf(c.keys(), get);
        return {
          date,
          newUsers: nu!.get(date) ?? 0,
          signups: su!.get(date) ?? 0,
          withdrawals: wd!.get(date) ?? 0,
          paidCount: pay.get(date)?.n ?? 0,
          revenue: pay.get(date)?.sum ?? 0,
          refundCount: get('refund.count'),
          refundAmount: get('refund.amount'),
          tarot: ta!.get(date) ?? 0,
          chatAnswers: ch!.get(date) ?? 0,
          dreams: get('ai.kind.dream'),
          reports: rp!.get(date) ?? 0,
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
    },

    dailySummaryText,
    async sendDailySummary() {
      await alert(await dailySummaryText());
    },
    /**
     * 오래된 기록 지우기(매일 08:00 KST) — 하루 집계 40일, 요청 ID 선점 2일, 광고 보상 기록 30일, 결제 웹훅·스토어 알림 기록 180일,
     * 지난 로그인 실패 집계(1일), 가입 이메일 인증(인증번호·가입용 토큰이 모두 만료되고 하루 지난 행), 출석 기록 40일(연속 판단에는 어제 행만 쓴다),
     * 예전 '오늘의 무료 질문' 기록 7일(2026-12-15 부터 새로 쌓이지 않는다), 처리를 마친 문의 3년(마지막으로 바뀐 때부터), 예약 실행 기록 90일.
     * 개인정보가 담길 수 있는 기록이 끝없이 쌓이지 않게 한다
     */
    async cleanup() {
      const t = now();
      const old = (ms: number) => lt(webhookEvents.createdAt, t - ms);
      await db.batch([
        db.delete(opsCounters).where(and(sql`${opsCounters.key} like 'd:%'`, lt(opsCounters.updatedAt, t - COUNTER_RETENTION_MS))),
        db.delete(webhookEvents).where(and(eq(webhookEvents.provider, REQUEST_CLAIM_PROVIDER), old(EVENT_RETENTION_MS.request))),
        db.delete(webhookEvents).where(and(inArray(webhookEvents.provider, REWARD_PROVIDERS), old(EVENT_RETENTION_MS.reward))),
        db.delete(webhookEvents).where(and(eq(webhookEvents.eventType, DUPLICATE_EVENT_TYPE), old(EVENT_RETENTION_MS.duplicate))),
        db.delete(webhookEvents).where(
          and(sql`${webhookEvents.provider} not in (${sql.join([REQUEST_CLAIM_PROVIDER, ...REWARD_PROVIDERS].map((p) => sql`${p}`), sql`, `)})`, old(EVENT_RETENTION_MS.payment)),
        ),
        db.delete(loginFailures).where(lt(loginFailures.windowStart, t - LOGIN_FAILURE_RETENTION_MS)),
        db.delete(emailVerifications).where(sql`max(${emailVerifications.expiresAt}, coalesce(${emailVerifications.tokenExpiresAt}, 0)) < ${t - DAY}`),
        db.delete(attendance).where(lt(attendance.date, kstDate(t - ATTENDANCE_RETENTION_MS))),
        db.delete(dailyFreeChats).where(lt(dailyFreeChats.date, kstDate(t - DAILY_FREE_CHAT_RETENTION_MS))),
        db.delete(inquiries).where(and(inArray(inquiries.status, ['answered', 'closed']), lt(inquiries.updatedAt, t - INQUIRY_RETENTION_MS))),
        db.delete(cronRuns).where(lt(cronRuns.startedAt, t - CRON_RUN_RETENTION_MS)),
      ]);
    },
  };
}

export type OpsService = ReturnType<typeof createOpsService>;
