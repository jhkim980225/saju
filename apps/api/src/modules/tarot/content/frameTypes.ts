/**
 * 자리 틀 문장·행동 계획·견주기 문단·주제 문장의 타입 계약.
 * 자리 틀 파일(positions.*.ts), 견주기 파일(links.*.ts), 주제 문장 파일(lens.ts)은 이 타입을 만족해야 하며,
 * 조립 엔진이 토큰을 카드 이름·조각으로 바꿔 문장을 만든다.
 *
 * 토큰 규칙
 * - {card} 는 카드 이름, {core} 는 그 카드 조각의 core 값(facets/types.ts 의 TarotFacet.core),
 *   {kw} 는 그 카드 키워드 앞의 두 개를 쉼표로 이은 말이다.
 * - {card:은} {core:을} 처럼 콜론 뒤에 조사를 쓰면 앞 낱말의 받침에 맞춘 조사만 출력한다.
 * - 쓸 수 있는 조사 쌍은 은/는, 이/가, 을/를, 과/와 네 가지다. 쌍의 어느 쪽을 적어도 결과가 같다({b:은} 과 {b:는} 은 같다).
 * - '으로/로'는 ㄹ 받침 예외가 있어 토큰으로 쓰지 않고 문장을 바꿔 쓴다.
 * - 견주기 문단(LinkDef 의 lead·kinds)은 두 자리의 카드 이름 {a} {b} 와 조각 {aCore} {bCore} 를 쓰고, 조사 토큰도 같은 방식으로 쓴다({a:은} {bCore:을}).
 * - 섹션 요약(PositionFrame.summary)과 행동 머리말(ActionPlan 의 prefix)은 {card} 만 쓴다. 요약은 잠긴 응답에도 그대로 나가므로 {core} 같은 유료 조각을 넣지 않는다.
 */
import type { TarotYesNoLean } from '@saju/shared';

/** 자리 성격 — 둘째 문단의 재료를 고르는 기준 */
export type PositionRole = 'now' | 'block' | 'origin' | 'wish' | 'ahead' | 'self' | 'others' | 'around' | 'act';

export interface PositionFrame {
  role: PositionRole;
  /** 자리가 묻는 것. 한 문장 30~48자, '~봅니다.'로 끝난다 */
  asks: string;
  /**
   * 자리 섹션의 요약 한 줄 — 그 자리가 무엇을 보는지와 카드 이름만 말한다. 토큰은 {card} 뿐이고 마침표 없이 끝낸다.
   * 잠긴 응답에도 그대로 보이므로 카드의 뜻·조각을 넣지 않고, 잠금 사실 한 줄(방향·카드 종류·장 수)과 같은 내용을 되풀이하지 않는다.
   */
  summary: string;
  /** 카드를 끼워 읽는 문장 두 가지. 토큰 {card} {card:은} {core} {core:이} 를 쓴다 */
  read: [string, string];
  /** 카드의 기울기에 따라 read 대신 쓰는 문장 두 가지(일부 자리만). 밝은 카드가 걸림돌 자리에 놓일 때처럼 read 가 어색해지는 경우에 둔다 */
  readByLean?: Partial<Record<TarotYesNoLean, [string, string]>>;
  /** 역방향일 때 read 뒤에 붙는 한 문장 */
  reversed: string;
  /** 기울기별 덧붙임 한 문장(일부 자리만) */
  lean?: Record<TarotYesNoLean, string>;
  /** 키워드 틀 문장(role 이 around 인 자리만). 토큰 {kw} {kw:과} 를 쓴다 */
  kw?: string;
}

/** 키는 자리 key (packages/shared 의 TAROT_SPREADS positions) */
export type PositionFrameTable = Record<string, PositionFrame>;

export interface ActionSource {
  pos: string;
  prefix: string;
  fallback?: string;
}

/** '지금 해 볼 수 있는 행동' 섹션 — 행동 두 줄을 가져올 자리와 머리말, 다시 살펴볼 신호 한 줄 */
export interface ActionPlan {
  /**
   * 행동 문장을 가져올 자리 key 와 그 줄의 머리말. 머리말은 어느 자리의 어느 카드에서 가져온 행동인지만 밝힌다(토큰 {card} {card:이}).
   * fallback 은 그 카드의 조언을 쓸 수 없을 때(재회 펼침에서 연락을 권하는 조언) 대신 쓰는 문장이다(토큰 {core} {core:을}).
   */
  sources: [ActionSource, ActionSource];
  /** 다시 살펴볼 신호를 정할 때 기울기를 보는 자리 key */
  signalFrom: string;
  /** 기울기별 신호 문장 */
  signal: Record<TarotYesNoLean, string>;
}

/** 두 자리를 견준 결과 — 두 카드의 예·아니오 기울기로 나눈 달달사주 기준 */
export type LinkKind = 'bothOpen' | 'bothHeavy' | 'easing' | 'tightening' | 'unsettled';

/** '자리끼리 견주어 읽기'의 한 쌍. a·b 는 자리 key */
export interface LinkDef {
  a: string;
  b: string;
  /** 쌍의 제목 */
  title: string;
  /** 두 카드를 소개하는 첫 문장. 토큰 {a} {b} {aCore} {bCore} 를 쓴다 */
  lead: string;
  /** 견준 결과별 문단 */
  kinds: Record<LinkKind, string>;
}

/** 주제 문장 — 고민 분야(주제) → 자리 key → 문장. 견주기 쌍의 주제 문장은 키가 'a자리-b자리'다 */
export type LensTable = Record<'love' | 'career' | 'money' | 'relation' | 'self', Record<string, string>>;

/** 고민 분야마다 한 문장 — 이야기와 다시 살펴볼 신호에 덧붙인다 */
export type LensLine = Record<'love' | 'career' | 'money' | 'relation' | 'self', string>;
