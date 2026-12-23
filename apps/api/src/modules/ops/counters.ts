/**
 * 하루 집계(ops_counters 의 'd:<KST 날짜>:<이름>' 행) 읽기와 AI 예상 비용 계산.
 * 어제 요약·관리자 통계·운영 상태·마케팅 화면이 같은 행을 같은 방식으로 읽는다. 쓰기(bump)는 service.ts 에 있다.
 */
import { and, gte, lt } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { opsCounters } from '../../db/schema.js';

/** AI 단가(달러 / 100만 토큰: 입력, 출력). 캐시 쓰기는 입력의 1.25배, 캐시 읽기는 0.1배로 어림한다 */
const AI_PRICES: [prefix: string, input: number, output: number][] = [
  ['claude-haiku-5-5', 0.1, 0.5],
  ['claude-sonnet-5-5', 2, 10],
  ['claude-opus-5-5', 4, 20],
];
/** 비용을 원으로 어림할 때 쓰는 환율 */
export const USD_KRW = 1450;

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

/** 하루 집계 키 — 'd:<KST 날짜>:<이름>' */
export const dayCounterKey = (date: string, name: string) => `d:${date}:${name}`;

/** 날짜(KST) → 그날의 집계 이름 → 값 */
export type DailyCounters = Map<string, Map<string, number>>;

/** 하루 집계 행을 날짜별로 묶는다 — 키의 날짜(10자) 뒤가 이름이다 */
export function groupDailyCounters(rows: { key: string; value: number }[]): DailyCounters {
  const byDate: DailyCounters = new Map();
  for (const r of rows) {
    const date = r.key.slice(2, 12);
    if (!byDate.has(date)) byDate.set(date, new Map());
    byDate.get(date)!.set(r.key.slice(13), r.value);
  }
  return byDate;
}

/** from 부터 today 까지(둘 다 KST 날짜, 포함) 하루 집계를 날짜별로 읽는다 — ';' 는 ':' 바로 다음 글자라 today 의 행까지 들어간다 */
export async function readDailyCounters(db: Db, from: string, today: string): Promise<DailyCounters> {
  const rows = await db
    .select({ key: opsCounters.key, value: opsCounters.value })
    .from(opsCounters)
    .where(and(gte(opsCounters.key, `d:${from}:`), lt(opsCounters.key, `d:${today};`)));
  return groupDailyCounters(rows);
}

/** 한 날의 집계를 읽는 함수와 그날의 AI 호출·예상 비용 — 기록이 없는 날은 모두 0 */
export function dayCounters(all: DailyCounters, date: string) {
  const c = all.get(date) ?? new Map<string, number>();
  const get = (k: string) => c.get(k) ?? 0;
  return { get, ai: aiCostOf(c.keys(), get) };
}
