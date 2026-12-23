/**
 * 여러 모듈(신살·운 평가·택일)이 함께 쓰는 조견표와 작은 판정 함수.
 * 패키지 내부 전용이다 — index.ts 에서 내보내지 않는다.
 */
import type { Element } from './constants.js';
import { mod } from './constants.js';
import type { YongsinAnalysis } from './elements.js';
import { threeCombineGroupOf } from './relations.js';

/** 천을귀인 — 일간 기준 지지 2개 */
export const CHEONEUL: readonly (readonly number[])[] = [[1, 7], [0, 8], [11, 9], [11, 9], [1, 7], [0, 8], [1, 7], [2, 6], [5, 3], [5, 3]];
/** 문창귀인 — 일간 기준 */
export const MUNCHANG: readonly number[] = [5, 6, 8, 9, 8, 9, 11, 0, 2, 3];
/** 양인 — 양간만 (甲卯 丙午 戊午 庚酉 壬子) */
export const YANGIN: Readonly<Record<number, number>> = { 0: 3, 2: 6, 4: 6, 6: 9, 8: 0 };

/** 월덕(月德) — 월지 삼합의 양간: 寅午戌→丙, 申子辰→壬, 亥卯未→甲, 巳酉丑→庚 */
const WOLDEOK_BY_WANG: Readonly<Record<number, number>> = { 6: 2, 0: 8, 3: 0, 9: 6 };
export function woldeokStem(monthBranch: number): number {
  return WOLDEOK_BY_WANG[threeCombineGroupOf(monthBranch)[1]]!;
}

/** 도화 — 기준 지지(년지·일지)가 속한 삼합의 왕지로 정한다: 子→酉, 午→卯, 卯→子, 酉→午 */
export function dohwaOf(base: number): number {
  return mod(threeCombineGroupOf(base)[1] + 9, 12);
}
/** 역마 — 삼합 첫 글자의 충: 申→寅, 寅→申, 亥→巳, 巳→亥 */
export function yeokmaOf(base: number): number {
  return mod(threeCombineGroupOf(base)[0] + 6, 12);
}
/** 화개 — 삼합 끝 글자: 辰, 戌, 未, 丑 */
export function hwagaeOf(base: number): number {
  return threeCombineGroupOf(base)[2];
}

export type ElementFit = 'yongsin' | 'heesin' | 'gisin' | 'neutral';

/** 오행이 그 사주의 용신·희신·기신 중 무엇에 해당하는가 */
export function elementFitOf(yongsin: YongsinAnalysis, el: Element): ElementFit {
  if (el === yongsin.yongsin) return 'yongsin';
  if (el === yongsin.heesin) return 'heesin';
  if (el === yongsin.gisin) return 'gisin';
  return 'neutral';
}
