/**
 * 잠긴 섹션의 사실 한 줄 — 신년운세 화면의 네 분야(재물·애정·직장·건강)와 궁합 화면의 세 섹션(strengths·cautions·advice).
 *
 * 경계: 무료 화면에서 다시 셀 수 있는 값만 쓴다.
 * - 신년운세: 원국의 십성 개수(무료 사주 화면의 원국 표)와, 그해 간지의 두 글자 가운데 그 분야의 십성 무리(건강은 일간의 오행)에
 *   해당하는 글자가 있는지(yearTouch). 무료 총운 문단은 그해 천간·지지의 십성 이름만 말하고 분야와 잇지는 않는다.
 *   그해 글자에 해당하는 것이 없고 원국에는 있으면, 그 글자가 놓인 기둥을 말한다(네 분야가 같은 '없어요' 문장으로 끝나지 않게).
 *   yearTouch 를 받지 못하면 네 분야 점수의 순서를 말한다(화면에 점수가 보여 새 정보가 적으므로 화면 연결에서는 yearTouch 를 넘긴다).
 *   달별 흐름(좋은 달 등)은 유료 본문이라 쓰지 않는다.
 * - 궁합: 잘 맞는 쪽과 조율이 필요한 쪽으로 계산된 요인의 개수와 그 요인이 나온 자리(일간·일지·띠·오행 분포), 두 사람의 일간 이름.
 *   요인이 어떤 관계인지(합·충 등)와 풀이는 유료 본문이라 쓰지 않는다. 등급 이름은 화면 위 점수 카드에 이미 보이므로
 *   people 을 받으면 되풀이하지 않는다.
 *   궁합 핵심(lens)의 사실 한 줄은 compatLens.ts 의 lensLockFact 가 만든다.
 * 해석·조언·점수 환산은 담지 않고, 합·충 같은 관계 용어와 운의 등급 낱말도 쓰지 않는다.
 *
 * 용어 뜻(재성·관성·배우자성·일간)은 reading.ts 의 defineTerms 가 화면에서 처음 나오는 자리에 괄호로 붙이므로 여기서는 풀어 쓰지 않는다.
 * 십성 개수는 일간을 뺀 원국 글자를 지지 본기로 센 값(chart.tenGodCount)이다. 지장간에만 있는 십성은 세지 않으므로
 * 0개일 때는 '없다'가 아니라 '글자 가운데 드러나 있지 않다'고 쓴다(기본 풀이의 연애 섹션과 같은 표현).
 *
 * reading.ts 가 이 파일을 불러 쓰므로 여기서는 reading.ts 를 import 하지 않는다.
 */
import { BRANCHES, STEMS, TEN_GOD_GROUP, evaluateFortune, yearPillarOf, type SajuChart, type TenGod, type TenGodGroup } from '@saju/core';
import { groupSpots, pillarPhrase } from './saju.js';

export type YearCategoryKey = 'wealth' | 'love' | 'career' | 'health';

const YEAR_KEYS: readonly YearCategoryKey[] = ['wealth', 'love', 'career', 'health'];

/** 순서 문장에 쓰는 분야 이름 — 섹션 제목('직장·사업운')이 아니라 한 낱말로 부른다 */
export const YEAR_LOCK_LABEL: Record<YearCategoryKey, string> = { wealth: '재물', love: '애정', career: '직장', health: '건강' };

export interface YearlyLockFactInput {
  year: number;
  category: YearCategoryKey;
  /** 순서 문장에서 부를 분야 이름. YEAR_LOCK_LABEL[category] 를 넘긴다 */
  categoryLabel: string;
  /** 화면에서 부를 이름('님' 없이). 없으면 null */
  name: string | null;
  /**
   * 분야와 연결해 보는 원국 값의 이름.
   * 재물은 '재성', 애정은 배우자성(남성 '재성'·여성 '관성'), 직장은 '관성', 건강은 일간 오행의 한글 이름('목'·'화'·'토'·'금'·'수').
   */
  natalLabel: string;
  /** 그 값의 개수. 건강은 일간과 같은 오행의 글자 수(일간 포함) */
  natalCount: number;
  /** 점수가 높은 순서(1~4). 같은 점수이면 같은 순서를 쓴다(1, 1, 3, 4) */
  rank: 1 | 2 | 3 | 4;
  /** 같은 점수의 분야가 또 있는가 */
  tied: boolean;
  /** 같은 점수인 분야의 이름. 둘 이상이면 ', '로 이어서 넘긴다('애정, 직장') */
  tiedWith?: string;
  /** 태어난 시각을 아는가. false 이면 여섯 글자로 센 값이라고 밝힌다. 기본값 true */
  hourKnown?: boolean;
  /** 그해 간지의 두 글자가 이 분야의 원국 값(natalLabel)에 해당하는지. 있으면 순서 문장 대신 이 사실을 말한다 */
  yearTouch?: YearTouch;
}

/** 그해 간지와 분야의 원국 값 사이의 사실 — yearlyTouchOf 가 구한다 */
export interface YearTouch {
  /** 그해 간지의 한글 이름('정미') */
  ganzhi: string;
  /** 천간의 한글 이름('정') */
  stem: string;
  /** 지지의 한글 이름('미') */
  branch: string;
  /** 천간이 그 분야의 십성 무리(건강은 일간과 같은 오행)에 해당하는가 */
  stemHit: boolean;
  /** 지지(본기 기준)가 해당하는가 */
  branchHit: boolean;
  /** 원국에서 그 십성 무리의 글자가 놓인 기둥('태어난 달과 시각의 기둥'). 글자가 없거나 건강 분야이면 없다 */
  natalWhere?: string;
}

/** 받침에 맞는 조사 — 한글이 아닌 끝 글자는 받침이 있는 쪽으로 붙인다 */
function josa(word: string, withBatchim: string, without: string): string {
  const ch = word.charCodeAt(word.length - 1);
  if (ch < 0xac00 || ch > 0xd7a3) return word + withBatchim;
  return word + ((ch - 0xac00) % 28 > 0 ? withBatchim : without);
}

const ORDINAL: Record<1 | 2 | 3 | 4, string> = { 1: '첫 번째', 2: '두 번째', 3: '세 번째', 4: '네 번째' };
const GROUP_KEYS: readonly TenGodGroup[] = ['비겁', '식상', '재성', '관성', '인성'];
const ELEMENT_KO: Record<string, string> = { wood: '목', fire: '화', earth: '토', metal: '금', water: '수' };

/** 0 이상의 정수로 — 음수·소수·NaN 이 들어와도 문장이 깨지지 않게 */
const whole = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
const cleanName = (name: string | null | undefined) => {
  const n = (name ?? '').trim();
  return n === '' ? null : n;
};

/** 분야와 연결해 보는 원국 값을 어떻게 부르는지 — 낱말만 다르고 문장 틀은 같다 */
const NATAL_ROLE: Record<Exclude<YearCategoryKey, 'health'>, string> = {
  wealth: '재물과 관련해 보는',
  love: '배우자성으로 보는',
  career: '직장과 관련해 보는',
};

/** 머리 문장 — 원국에서 센 값 */
function yearlyHead(input: YearlyLockFactInput, name: string | null): string {
  const n = whole(input.natalCount);
  const known = input.hourKnown !== false;
  if (input.category === 'health') {
    const el = input.natalLabel.replace(/\s*기운$/, '').trim() || '같은';
    const scope = known ? '사주의 여덟 글자 가운데' : '태어난 시각을 뺀 여섯 글자 가운데';
    const subject = `${name ? `${name}님의 ` : ''}일간과 같은 ${el} 기운은`;
    // 일간 자신은 늘 들어가므로 1 이하이면 일간 하나뿐이다
    return n <= 1 ? `${subject} ${scope} 일간 하나예요.` : `${subject} ${scope} 일간을 포함해 ${n}개 있어요.`;
  }
  const star = input.natalLabel.trim() || (input.category === 'career' ? '관성' : '재성');
  const role = NATAL_ROLE[input.category];
  const owner = name ? `${name}님 사주` : '이 사주';
  // 태어난 시각을 모르면 여섯 글자로 센 값이라고 밝힌다(시주에 있을 수 있는 글자는 세지 못했으므로)
  if (!known) {
    const lead = `${owner}에서 태어난 시각을 뺀 여섯 글자 가운데 ${role} ${josa(star, '은', '는')}`;
    return n === 0 ? `${lead} 드러나 있지 않아요.` : `${lead} ${n}개예요.`;
  }
  if (n === 0) return `${owner}의 여덟 글자 가운데 ${role} ${josa(star, '은', '는')} 드러나 있지 않아요.`;
  return `${owner}에는 ${role} ${josa(star, '이', '가')} ${n}개 있어요.`;
}

/** 꼬리 문장 — 네 분야 점수의 순서. 높고 낮음을 평가하는 낱말 없이 순서만 말한다 */
function yearlyTail(input: YearlyLockFactInput): string {
  const label = input.categoryLabel.trim() || YEAR_LOCK_LABEL[input.category];
  const rank = ORDINAL[input.rank] ?? ORDINAL[1];
  const lead = `${input.year}년 네 분야의 점수를 높은 순서로 놓으면 ${josa(label, '은', '는')}`;
  if (!input.tied) return `${lead} ${rank}예요.`;
  const others = (input.tiedWith ?? '').trim();
  return others ? `${lead} ${josa(others, '과', '와')} 함께 ${rank}예요.` : `${lead} 점수가 같은 분야와 함께 ${rank}예요.`;
}

/**
 * 꼬리 문장(yearTouch 가 있을 때) — 그해 간지의 두 글자 가운데 이 분야의 원국 값에 해당하는 글자.
 * 네 분야가 한 화면에 놓이므로 분야마다 부르는 말을 달리해 같은 문장이 되풀이되지 않게 한다(애정은 재성·관성 대신 '배우자성').
 */
function yearlyTouchTail(input: YearlyLockFactInput, touch: YearTouch): string {
  const health = input.category === 'health';
  const what = health
    ? `${input.natalLabel.replace(/\s*기운$/, '').trim() || '일간과 같은'} 기운`
    : input.category === 'love'
      ? '배우자성'
      : input.natalLabel.trim() || (input.category === 'career' ? '관성' : '재성');
  const year = `${input.year}년 ${touch.ganzhi}년`;
  const stem = `천간 ${touch.stem}`;
  const branch = `지지 ${touch.branch}`;
  if (touch.stemHit && touch.branchHit) return health ? `${year}의 ${josa(stem, '과', '와')} ${josa(branch, '은', '는')} 모두 ${what}의 글자예요.` : `${year}의 ${josa(stem, '과', '와')} ${josa(branch, '은', '는')} 모두 ${what}에 해당해요.`;
  if (!touch.stemHit && !touch.branchHit) {
    if (health) return `${year}의 ${josa(stem, '과', '와')} ${branch} 가운데 ${what}의 글자는 없어요.`;
    // 원국에 글자가 있으면 그 글자가 놓인 기둥을 말한다 — 재물과 애정이 같은 재성을 볼 수 있어 부르는 말을 달리한다
    const where = whole(input.natalCount) > 0 ? (touch.natalWhere ?? '').trim() : '';
    if (where) return input.category === 'love' ? `배우자성에 해당하는 이 글자는 ${where}에 놓여 있어요.` : `이 ${josa(what, '은', '는')} ${where}에 놓여 있어요.`;
    return `${year}의 ${josa(stem, '과', '와')} ${branch} 가운데${whole(input.natalCount) === 0 ? '에도' : ''} ${what}에 해당하는 글자는 없어요.`;
  }
  const hit = touch.stemHit ? stem : branch;
  return health ? `${year}의 두 글자 가운데 ${josa(hit, '이', '가')} ${what}의 글자예요.` : `${year}의 두 글자 가운데 ${josa(hit, '이', '가')} ${what}에 해당해요.`;
}

/**
 * 신년운세 화면의 잠긴 분야에 보여 줄 사실 한 줄.
 * 예: "서윤님 사주에는 재물과 관련해 보는 재성이 2개 있어요. 2027년 정미년의 두 글자 가운데 지지 미가 재성에 해당해요."
 *     "서윤님 사주에는 직장과 관련해 보는 관성이 1개 있어요. 이 관성은 태어난 달의 기둥에 놓여 있어요."(그해 글자에 관성이 없을 때)
 * yearTouch 가 없으면 꼬리가 순서 문장이다: "… 2027년 네 분야의 점수를 높은 순서로 놓으면 재물은 두 번째예요."
 */
export function yearlyLockFact(input: YearlyLockFactInput): string {
  const tail = input.yearTouch ? yearlyTouchTail(input, input.yearTouch) : yearlyTail(input);
  return `${yearlyHead(input, cleanName(input.name))} ${tail}`;
}

/**
 * 그해 간지의 두 글자가 분야의 원국 값에 해당하는지 — yearlyLockFact 의 yearTouch 를 구한다.
 * 재물은 재성, 직장은 관성, 애정은 배우자성(남성 재성·여성 관성), 건강은 일간과 같은 오행(십성으로는 비겁)이다. 지지는 지장간 본기 기준이다.
 */
export function yearlyTouchOf(chart: SajuChart, year: number, category: YearCategoryKey): YearTouch {
  const pillar = evaluateFortune(chart, yearPillarOf(year), `year-${year}`).pillar;
  const group: TenGodGroup = category === 'wealth' ? '재성' : category === 'career' ? '관성' : category === 'health' ? '비겁' : chart.input.gender === 'male' ? '재성' : '관성';
  const spots = category === 'health' ? [] : groupSpots(chart, group);
  return {
    ...(spots.length ? { natalWhere: pillarPhrase(spots) } : {}),
    ganzhi: pillar.ganzhi.hangul,
    stem: STEMS[pillar.stem]!.hangul,
    branch: BRANCHES[pillar.branch]!.hangul,
    stemHit: TEN_GOD_GROUP[pillar.stemTenGod] === group,
    branchHit: TEN_GOD_GROUP[pillar.branchTenGod] === group,
  };
}

/**
 * 분야와 연결해 보는 원국 값 — yearlyLockFact 의 natalLabel·natalCount·hourKnown 을 원국에서 구한다.
 * - 재물: 재성의 개수. 직장: 관성의 개수. 애정: 배우자성(전통적으로 남성은 재성, 여성은 관성)의 개수.
 * - 건강: 일간과 같은 오행의 글자 수(일간 포함, 화면의 오행 분포와 같은 기준).
 */
export function yearlyNatalOf(chart: SajuChart, category: YearCategoryKey): { natalLabel: string; natalCount: number; hourKnown: boolean } {
  const hourKnown = chart.hourKnown;
  if (category === 'health') {
    const el = chart.dayMaster.element;
    return { natalLabel: ELEMENT_KO[el] ?? '', natalCount: chart.elements.count[el] ?? 0, hourKnown };
  }
  const groups = Object.fromEntries(GROUP_KEYS.map((g) => [g, 0])) as Record<TenGodGroup, number>;
  for (const [tg, n] of Object.entries(chart.tenGodCount) as [TenGod, number][]) groups[TEN_GOD_GROUP[tg]] += n;
  const star: TenGodGroup = category === 'wealth' ? '재성' : category === 'career' ? '관성' : chart.input.gender === 'male' ? '재성' : '관성';
  return { natalLabel: star, natalCount: groups[star], hourKnown };
}

/**
 * 네 분야 점수에서 한 분야의 순서 — yearlyLockFact 의 rank·tied·tiedWith 를 구한다.
 * 같은 점수이면 같은 순서다(자기보다 점수가 높은 분야의 수 + 1).
 */
export function yearlyRankOf(
  scores: Record<YearCategoryKey, number>,
  category: YearCategoryKey,
  labels: Record<YearCategoryKey, string> = YEAR_LOCK_LABEL,
): { rank: 1 | 2 | 3 | 4; tied: boolean; tiedWith?: string } {
  const mine = scores[category];
  const rank = (YEAR_KEYS.filter((k) => scores[k] > mine).length + 1) as 1 | 2 | 3 | 4;
  const same = YEAR_KEYS.filter((k) => k !== category && scores[k] === mine);
  return same.length ? { rank, tied: true, tiedWith: same.map((k) => labels[k]).join(', ') } : { rank, tied: false };
}

export type CompatLockKey = 'strengths' | 'cautions' | 'advice';

export interface CompatLockFactInput {
  /** 잘 맞는 쪽으로 계산된 요인의 수(화면 문장으로 묶은 뒤의 개수) */
  positiveCount: number;
  /** 그 가운데 무료 요약('한눈에 보는 궁합')이 이미 보여 준 수 */
  shownPositiveCount: number;
  /** 조율이 필요한 쪽으로 계산된 요인의 수 */
  negativeCount: number;
  /** 등급 이름 — COMPAT_GRADE_LABEL 의 값('잘 맞는 사이' 등). 화면 위 점수 카드에 이미 보인다. people 이 있으면 쓰지 않는다 */
  gradeLabel: string;
  /** 무료 요약이 보여 주지 않은 잘 맞는 요인이 나온 자리(요인마다 하나, 겹쳐도 됨). 있으면 strengths 가 자리를 말한다 */
  restPositiveSources?: CompatSource[];
  /** 조율이 필요한 요인이 나온 자리(요인마다 하나, 겹쳐도 됨). 있으면 cautions 가 자리를 말한다 */
  negativeSources?: CompatSource[];
  /** 두 사람을 부르는 말('서윤님', '나', '상대')과 일간 이름('갑목'). 있으면 advice 가 등급 이름 대신 두 일간을 말한다 */
  people?: { a: string; b: string; stemA: string; stemB: string };
}

/** 궁합 요인이 나온 자리 — 무엇을 견주어 계산한 값인지만 말하고, 어떤 관계인지는 말하지 않는다 */
export type CompatSource = '일간' | '일지' | '띠' | '오행 분포';
const SOURCE_ORDER: readonly CompatSource[] = ['일간', '일지', '띠', '오행 분포'];

/** 엔진의 궁합 요인 key → 그 요인이 나온 자리 */
export function compatSourceOf(factorKey: string): CompatSource {
  if (factorKey.startsWith('stem_') || factorKey.startsWith('spouse_star_')) return '일간';
  if (factorKey.startsWith('day_branch_')) return '일지';
  if (factorKey.startsWith('zodiac_')) return '띠';
  return '오행 분포';
}

/** '일간', '일간과 띠', '일간, 일지와 띠' — 정해진 순서로 한 번씩 */
function sourcePhrase(sources: CompatSource[]): string {
  const uniq = SOURCE_ORDER.filter((x) => sources.includes(x));
  if (uniq.length <= 1) return uniq[0] ?? '';
  const head = uniq.slice(0, -1);
  return `${head.slice(0, -1).map((w) => `${w}, `).join('')}${josa(head.at(-1)!, '과', '와')} ${uniq.at(-1)!}`;
}

/**
 * 궁합 화면의 잠긴 섹션에 보여 줄 사실 한 줄.
 * 이름을 쓰지 않고 '두 사람의 사주에서 계산된' 값으로만 말한다 — 이름이 없을 때('나'·'상대')에도 같은 문장이고,
 * 최애·캐릭터 유형에서도 실제 인물이 아니라 입력한 생년월일로 계산한 결과에 대한 말이 된다.
 */
export function compatLockFact(key: CompatLockKey, input: CompatLockFactInput): string {
  const pos = whole(input.positiveCount);
  const neg = whole(input.negativeCount);
  const shown = Math.min(whole(input.shownPositiveCount), pos);

  if (key === 'strengths') {
    if (pos === 0) return '두 사람의 사주에서 잘 맞는 관계로 두드러지게 계산된 요인은 따로 없어요.';
    if (shown === 0) return `두 사람의 사주에서 잘 맞는 관계로 계산된 요인은 ${pos}가지예요.`;
    if (shown >= pos) return `두 사람의 사주에서 잘 맞는 관계로 계산된 요인은 위의 요약에서 소개한 ${pos}가지예요.`;
    const restFrom = sourcePhrase(input.restPositiveSources ?? []);
    if (restFrom) return `두 사람의 사주에서 잘 맞는 관계로 계산된 요인은 ${pos}가지예요. 위의 요약에서 소개하지 않은 ${pos - shown}가지는 서로의 ${josa(restFrom, '을', '를')} 견준 데서 나왔어요.`;
    return `두 사람의 사주에서 잘 맞는 관계로 계산된 요인은 ${pos}가지이고, 그 가운데 ${shown}가지는 위의 요약에서 먼저 소개했어요.`;
  }

  if (key === 'cautions') {
    // 중립으로 계산된 요인도 있으므로 전체 개수나 '모두'라는 말은 쓰지 않는다
    if (pos === 0 && neg === 0) return '두 사람의 사주에서 잘 맞는 쪽이나 조율이 필요한 쪽으로 두드러지게 계산된 요인은 없어요.';
    if (neg === 0) return `두 사람의 사주에서 잘 맞는 쪽으로 계산된 요인은 ${pos}가지이고, 조율이 필요한 쪽으로 계산된 요인은 없어요.`;
    // 개수는 섹션의 한 줄 요약이 이미 말하므로, 자리를 받으면 무엇을 견주어 나온 값인지를 말한다
    const negFrom = sourcePhrase(input.negativeSources ?? []);
    if (negFrom) return `두 사람의 사주에서 조율이 필요한 쪽으로 계산된 요인 ${neg}가지는 ${neg >= 2 && !negFrom.includes(' ') ? '모두 ' : ''}서로의 ${josa(negFrom, '을', '를')} 견준 데서 나왔어요.`;
    if (pos === 0) return `두 사람의 사주에서 조율이 필요한 쪽으로 계산된 요인은 ${neg}가지이고, 잘 맞는 쪽으로 두드러지게 계산된 요인은 없어요.`;
    return `두 사람의 사주에서 계산된 요인 가운데 잘 맞는 쪽은 ${pos}가지, 조율이 필요한 쪽은 ${neg}가지예요.`;
  }

  // 등급 이름은 화면 위 점수 카드에 이미 보인다 — 두 사람의 일간을 받으면 그것을 말한다
  const who = input.people;
  if (who && who.stemA.trim() && who.stemB.trim()) {
    const stems = who.stemA === who.stemB ? `두 사람의 일간은 모두 ${josa(who.stemA, '이에요', '예요')}.` : `${who.a}의 일간은 ${who.stemA}, ${who.b}의 일간은 ${josa(who.stemB, '이에요', '예요')}.`;
    return `${stems} 조언은 두 사람의 사주로 계산한 궁합 등급에 맞춰 정리했어요.`;
  }
  const grade = (input.gradeLabel ?? '').trim();
  if (!grade) return '조언은 두 사람의 사주로 계산한 궁합 등급에 맞춰 정리했어요.';
  // 닫는 따옴표 뒤의 '이에요/예요'는 등급 이름의 끝 글자 받침을 따른다
  return `두 사람의 궁합 등급은 ${josa(`'${grade}`, "'이에요", "'예요")}. 조언은 이 등급에 맞춰 정리했어요.`;
}
