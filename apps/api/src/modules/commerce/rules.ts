/**
 * 커머스 공용 상수·규칙 — 상품 판정, 권한 키, 주문 상태 전제(guard)처럼 서비스 상태 없이 쓰는 것들.
 * 모듈 밖에서는 service.ts 가 다시 내보내는 이름으로 가져다 쓴다.
 */
import { inArray, sql } from 'drizzle-orm';
import type { Unit } from '../../db/atomic.js';
import { orders, users, type Order, type Product } from '../../db/schema.js';

export type Channel = 'web' | 'ios' | 'android' | 'toss' | 'system';

/** 결제 지급 완료 — 지급된 권한 키와 주문의 대상 프로필 */
export interface FulfilledEvent {
  userId: string;
  entitlements: string[];
  profileId?: string;
  partnerProfileId?: string;
}

export const DAY = 86_400_000;
const KST_OFFSET = 9 * 3_600_000;
/** 오늘(KST) 0시의 epoch ms */
export const startOfSeoulDay = (now = Date.now()) => Math.floor((now + KST_OFFSET) / DAY) * DAY - KST_OFFSET;

/**
 * 결제창 링크로 결제하는 결제사(그로블)는 같은 주문으로 두 번 결제하는 것을 막지 못한다(ref 는 멱등 키가 아니다).
 * 그래서 같은 상품·같은 대상의 결제를 이 시간 안에 다시 시작하면 새 주문을 만들지 않고 진행 중인 주문으로 안내한다(409 PAYMENT_IN_PROGRESS)
 */
export const CHECKOUT_RESUME_WINDOW_MS = 30 * 60_000;
/**
 * 한 사용자가 24시간 안에 만들 수 있는 미결제 주문(결제 대기·실패·취소) 수 — 결제하지 않은 주문을 끝없이 만들어
 * D1 저장 공간을 채우는 것을 막는다(보안 점검 2026-11-30). 실패·취소도 세야 '만들고 바로 실패 처리'로 우회하지 못한다
 */
export const MAX_UNPAID_ORDERS_PER_DAY = 30;

/**
 * 결제 확인 화면에 이 시간 넘게 머문 그로블 대기 주문만 '결제를 기다리는 주문'(awaitingAt)으로 표시한다.
 * 결제창 진입 페이지에서 결제하지 않고 돌아와 바로 떠난 주문에 결제 확인 지연 알림이 가지 않게 한다
 */
export const AWAITING_MARK_AFTER_MS = 20_000;

/** AI 장애 환급 — 사용자마다 하루(KST) 최대 횟수. 장애가 아닌데 환급이 되풀이되는 경우(실패 유도 등)를 막는다 */
export const AI_REFUND_DAILY_LIMIT = 5;
/** 원장(credit_ledger.ref_type)에 남기는 AI 장애 환급 표시 — 하루 환급 횟수를 이것으로 센다 */
export const AI_REFUND_REF = 'ai_refund';

/**
 * webhook_events 의 표시 행 종류(event_type)
 *  - DUPLICATE_PAYMENT: 지급하지 않은 결제(같은 주문에 결제가 한 번 더 들어옴·이미 가진 콘텐츠를 다시 결제) — 운영자가 환불한다
 *  - DUPLICATE_EVENT: 이미 처리한 웹훅·스토어 알림을 다시 받음(중계·결제사 재전송). 다시 처리하지 않고 받은 시각만 남긴다 —
 *    id 는 '<처음 이벤트 키>#dup:<n>', payload 는 { of: 처음 이벤트 키, type: 이벤트 종류 } 뿐이고 결제자 정보는 넣지 않는다.
 *    한 이벤트에 DUPLICATE_EVENT_MAX 줄까지만 남기고, 정리 작업(ops cleanup)이 EVENT_RETENTION_MS.duplicate 가 지나면 지운다
 * 관리자 운영 상태(modules/adminOps)의 '결제 웹훅 최근 수신'이 둘 다 보여 준다
 */
export const DUPLICATE_PAYMENT_TYPE = 'DUPLICATE_PAYMENT';
export const DUPLICATE_EVENT_TYPE = 'DUPLICATE_EVENT';
export const DUPLICATE_EVENT_MAX = 5;

export type FulfilledListener = (e: FulfilledEvent) => Promise<void> | void;
/** 결과 하나를 여는 상품(타로·택일)의 소유·상품 일치 확인 — 맞지 않으면 예외 */
export type ReadingCheck = (userId: string, readingId: string, productId: string) => Promise<void> | void;

export const requiresProfile = (p: Pick<Product, 'grants'>) => p.grants.some((g) => g.startsWith('report:'));
export const requiresPartner = (p: Pick<Product, 'grants'>) => p.grants.includes('report:compatibility') || p.grants.includes('report:compat_mini');
/** 두 사람을 정해야만 살 수 있는 상품(미니 궁합) — 궁합 리포트와 달리 1회권으로 맡아 두지 않는다 */
export const requiresPair = (p: Pick<Product, 'grants'>) => p.grants.includes('report:compat_mini');
/** 타로 상세 리딩처럼 특정 리딩 하나를 여는 상품 */
export const requiresReading = (p: Pick<Product, 'grants'>) => p.grants.includes('tarot:reading') || p.grants.includes('taekil:reading');

/** 현재 판매가. 가격은 고정이라 날짜와 상관없이 상품 가격 그대로다(now 는 호출부 호환용으로만 받는다) */
export function currentPrice(p: Product, _now = Date.now()): number {
  return p.price;
}

/**
 * 원장에 적을 잔액 — 같은 묶음(batch) 안에서 잔액 갱신 바로 뒤에 넣으면 갱신된 값을 읽는다.
 * (drizzle 의 D1 batch 는 db.run(sql) 원시 문장에 인자가 있으면 실패해, insert 의 값 자리에 하위 쿼리로 넣는다)
 */
export const balanceNow = (userId: string) => sql<number>`(select ${users.credits} from ${users} where ${users.id} = ${userId})`;

export function compatKey(a: string, b: string) {
  const [x, y] = [a, b].sort();
  return `report:compatibility:${x}:${y}`;
}

/** 미니 궁합 권한 키 — 궁합 리포트처럼 두 사람의 순서와 무관하다 */
export function compatMiniKey(a: string, b: string) {
  const [x, y] = [a, b].sort();
  return `report:compat_mini:${x}:${y}`;
}

/**
 * 사주 없이 먼저 결제해 리포트 대상이 아직 정해지지 않은 주문인가(2026-12-15) — 저장한 사주가 하나도 없는 회원은 결제부터 하고,
 * 사주를 저장하면 그 사주로 리포트가 열린다(assignPendingTargets). 주문 metadata 의 pendingTarget 으로 표시한다
 */
export const isPendingTarget = (o: Pick<Order, 'status' | 'metadata'>) => o.status === 'paid' && o.metadata?.pendingTarget === true;

/** 같은 상품을 두 번 샀는지 볼 때 쓰는 주문 대상(프로필·상대·결과·연도) */
export const targetOf = (o: Order) => {
  const m = (o.metadata ?? {}) as Record<string, unknown>;
  return JSON.stringify([o.productId, m.profileId ?? null, m.partnerProfileId ?? null, m.readingId ?? null, m.year ?? null]);
};

/** 주문이 실행 시점에도 이 상태들 중 하나여야 한다 */
export const expectOrderStatus = (u: Unit, orderId: string, statuses: string[]) =>
  u.expect(sql`exists (select 1 from ${orders} where ${orders.id} = ${orderId} and ${inArray(orders.status, statuses)})`);

/** grants 템플릿 → 이 주문의 실제 권한 키 (지급·환불 철회 공용) */
export const entitlementKeys = (product: Product, order: Order): string[] => {
  const meta = (order.metadata ?? {}) as { profileId?: string; partnerProfileId?: string; readingId?: string };
  // 사주 없이 먼저 결제한 주문 — 사주에 묶이는 리포트 권한은 'pending:<템플릿>:<주문 ID>' 로 맡아 두었다가 사주가 정해지면 실제 키로 바꾼다
  const pending = (g: string) => `pending:${g}:${order.id}`;
  return product.grants.map((g) => {
    if (g === 'ticket:compatibility') return `ticket:compatibility:${order.id}`;
    if (g === 'report:compatibility') return meta.profileId && meta.partnerProfileId ? compatKey(meta.profileId, meta.partnerProfileId) : `ticket:compatibility:${order.id}`;
    if (g === 'report:compat_mini') return compatMiniKey(String(meta.profileId), String(meta.partnerProfileId));
    if (g.startsWith('report:yearly:')) return meta.profileId ? `report:yearly:${meta.profileId}:${g.split(':')[2]}` : pending(g);
    if (g === 'tarot:reading') return `tarot:reading:${meta.readingId}`;
    if (g === 'taekil:reading') return `taekil:reading:${meta.readingId}`;
    return meta.profileId || !g.startsWith('report:') ? `${g}:${meta.profileId}` : pending(g);
  });
};

/** 다시 사면 새로 받는 것이 있는 상품(질문권 팩) — 같은 결제창으로 한 번 더 결제해도 새 주문으로 지급하면 된다 */
export const isRepeatable = (p: Product) => p.type === 'credit_pack' && p.perUserLimit === null && p.grants.length === 0;

/**
 * 이 주문으로 지급(회수)할 질문권 수. 토스 미니앱 결제(iap_toss)는 리포트·타로에 딸린 질문권을 지급하지 않는다 —
 * 토스 첫 버전에는 AI 상담이 없어 쓸 곳이 없고, 상점 설명에도 질문권이 없다(설명과 지급 내용을 맞춘다). 질문권 팩은 그대로 지급한다
 */
export const creditsFor = (product: Pick<Product, 'type' | 'credits'>, toss: boolean) => (toss && product.type !== 'credit_pack' ? 0 : product.credits);
