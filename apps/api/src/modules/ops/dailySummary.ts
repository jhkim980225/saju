/**
 * 어제(KST) 하루 요약 글 — 매일 08:00 KST 예약 실행 '운영 하루 요약'이 운영 채널로 보낸다.
 * 가입·탈퇴, 매출·환불, 이용량, AI 호출·예상 비용, 푸시 발송 결과, 보안 지표. 이메일·이름·생년월일·질문 내용은 넣지 않는다.
 */
import { and, eq, gte, isNotNull, lt, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { chatMessages, opsCounters, orders, reports, tarotReadings, users } from '../../db/schema.js';
import { DAY_MS, kstDate, kstDayStart } from '../../lib/kst.js';
import { USD_KRW, aiCostOf, dayCounterKey } from './counters.js';
import { AI_KIND_LABELS, providerLabel, tokens, won } from './labels.js';

export async function dailySummaryText(db: Db, t: number): Promise<string> {
  const today = kstDate(t);
  const end = kstDayStart(today);
  const start = end - DAY_MS;
  const date = kstDate(start);
  const inDay = (col: Parameters<typeof gte>[0]) => and(gte(col, start), lt(col, end));
  const n = sql<number>`count(*)`.mapWith(Number);
  const prefix = dayCounterKey(date, '');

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
    db.select().from(opsCounters).where(sql`${opsCounters.key} like ${`${prefix}%`}`),
  ]);
  const c = new Map(counters.map((r) => [r.key.slice(prefix.length), r.value]));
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
}
