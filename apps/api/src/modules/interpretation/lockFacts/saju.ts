/**
 * 사주 결과 화면의 잠긴 섹션 7개(재물·연애·직업·건강·십성·대운·그해 운세)에 보여 줄 '이 사주만의 사실 한 줄'과 목차.
 *
 * 경계: 문장에는 무료로 내려가는 원국(chart)에서 누구나 다시 셀 수 있는 계산 사실만 쓴다
 * (십성 개수와 놓인 자리, 오행 개수, 대운의 간지·나이·연도, 그해 간지의 십성).
 * 달달사주가 환산한 등급·점수와 해석·조언은 유료 본문에 두고 여기에 쓰지 않는다.
 * 무료 '타고난 성격' 섹션이 이미 말하는 일지 십성·월지 십성·세력이 큰 십성 무리·강약·용신도 되풀이하지 않는다.
 *
 * 세는 기준은 chart.tenGodCount 와 같다: 네 기둥의 천간과 지지를 세되 일간은 빼고, 지지는 지장간 본기 기준이며,
 * 태어난 시간을 모르면 시주가 없다(그래서 글자 수는 일곱 또는 다섯이다).
 *
 * 용어(재성·식상·배우자성·십성·대운·천간·지지 등)의 뜻은 뒤 단계의 defineTerms 가 처음 나오는 자리에 괄호로 붙이므로
 * 문장 안에서 따로 풀어 쓰지 않는다. reading.ts 가 이 파일을 가져다 쓰므로 여기서는 reading.ts 를 import 하지 않는다.
 */
import {
  BRANCHES,
  ELEMENTS,
  STEMS,
  TEN_GOD_GROUP,
  TEN_GOD_GROUPS,
  elementOfGroup,
  evaluateFortune,
  yearPillarOf,
  type DaeunPeriod,
  type Element,
  type PillarPosition,
  type SajuChart,
  type TenGod,
  type TenGodGroup,
} from '@saju/core';
import { targetFortuneYear } from '@saju/shared/fortune-year';
import { nameSubject } from '../content/plain.js';
import { EL_NAME, groupCount } from '../topicReportKit.js';
import { topTenGods } from '../verdicts.js';

export type SajuLockKey = 'wealth' | 'love' | 'career' | 'health' | 'tenGods' | 'daeun' | 'year';

export interface SajuLockCtx {
  /** 지금 시각 — 대운과 그해 운세의 기준 */
  now: Date;
  /** displayName 을 거친 이름. 없으면 null */
  name: string | null;
  /** 그해 운세 섹션의 대상 연도. 없으면 targetFortuneYear(now) */
  year?: number;
}

/** 섹션 key('wealth', 'year2027' 등) → 잠금 문장의 key. 잠금 대상이 아니면 null */
export function sajuLockKeyOf(sectionKey: string): SajuLockKey | null {
  if (/^year\d{4}$/.test(sectionKey)) return 'year';
  return (['wealth', 'love', 'career', 'health', 'tenGods', 'daeun', 'year'] as const).find((k) => k === sectionKey) ?? null;
}

// ---------------------------------------------------------------------------
// 조사와 낱말
// ---------------------------------------------------------------------------

/** 낱말 + 조사 — 받침이 있으면 앞의 것(reading.ts 의 josa 와 같은 규칙) */
const josa = (word: string, withBatchim: string, without: string) => {
  const ch = word.charCodeAt(word.length - 1);
  if (ch < 0xac00 || ch > 0xd7a3) return word + withBatchim;
  return word + ((ch - 0xac00) % 28 > 0 ? withBatchim : without);
};

/** 사주의 주인 — '서윤님 사주' 또는 '이 사주' */
const owner = (name: string | null) => (name ? `${name}님 사주` : '이 사주');

/** 일간을 뺀 글자 수 — 시간을 모르면 다섯 */
const restCount = (chart: SajuChart) => (chart.hourKnown ? '일곱' : '다섯');
/** 일간을 포함한 글자 수 — 시간을 모르면 여섯 */
const allCount = (chart: SajuChart) => (chart.hourKnown ? '여덟' : '여섯');

const ORDINAL = ['첫', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'] as const;
/** '첫 번째' ~ '열 번째' */
const nth = (n: number) => `${ORDINAL[Math.min(Math.max(n, 1), 10) - 1]} 번째`;

/** 'A', 'A와 B', 'A, B와 C' */
function andList(words: string[]): string {
  if (words.length <= 1) return words[0] ?? '';
  const head = words.slice(0, -1);
  return `${head.slice(0, -1).map((w) => `${w}, `).join('')}${josa(head.at(-1)!, '과', '와')} ${words.at(-1)!}`;
}

// ---------------------------------------------------------------------------
// 십성이 놓인 자리
// ---------------------------------------------------------------------------

const POSITIONS: readonly PillarPosition[] = ['year', 'month', 'day', 'hour'];
const PILLAR_WORD: Record<PillarPosition, string> = { year: '해', month: '달', day: '날', hour: '시각' };

/** 어떤 십성(무리)의 글자가 놓인 자리 — 기둥별로 천간·지지 가운데 무엇이 해당하는지 */
export interface TenGodSpot {
  position: PillarPosition;
  stem: boolean;
  branch: boolean;
}

/** 조건에 맞는 십성이 놓인 자리. 일간은 세지 않는다(chart.tenGodCount 와 같은 기준) */
function spotsOf(chart: SajuChart, match: (tg: TenGod) => boolean): TenGodSpot[] {
  const out: TenGodSpot[] = [];
  for (const position of POSITIONS) {
    const p = chart.pillars[position];
    if (!p) continue;
    const stem = p.stem.tenGod !== '일간' && match(p.stem.tenGod);
    const branch = match(p.branch.tenGod);
    if (stem || branch) out.push({ position, stem, branch });
  }
  return out;
}

/** 십성 무리가 놓인 자리 — 글자 수의 합은 groupCount(chart)[group] 과 같다 */
export const groupSpots = (chart: SajuChart, group: TenGodGroup): TenGodSpot[] => spotsOf(chart, (tg) => TEN_GOD_GROUP[tg] === group);
/** 십성 하나가 놓인 자리 — 글자 수의 합은 chart.tenGodCount[tenGod] 와 같다 */
export const tenGodSpots = (chart: SajuChart, tenGod: TenGod): TenGodSpot[] => spotsOf(chart, (tg) => tg === tenGod);
/** 자리 목록의 글자 수 */
export const spotCount = (spots: TenGodSpot[]) => spots.reduce((n, s) => n + (s.stem ? 1 : 0) + (s.branch ? 1 : 0), 0);

/** 기둥 단위 — '태어난 달의 기둥', '태어난 달과 시각의 기둥', '태어난 해와 달, 날의 기둥', '네 기둥 모두' */
export function pillarPhrase(spots: TenGodSpot[]): string {
  const words = spots.map((s) => PILLAR_WORD[s.position]);
  if (words.length >= 4) return '네 기둥 모두';
  if (words.length === 3) return `태어난 ${josa(words[0]!, '과', '와')} ${words[1]}, ${words[2]}의 기둥`;
  if (words.length === 2) return `태어난 ${josa(words[0]!, '과', '와')} ${words[1]}의 기둥`;
  return `태어난 ${words[0]}의 기둥`;
}

/** 글자 단위 — '태어난 해의 천간', '태어난 해의 천간과 태어난 달의 지지', '태어난 해의 천간과 지지, 태어난 시각의 지지' */
function charPhrase(spots: TenGodSpot[]): string {
  const parts = spots.map((s) => `태어난 ${PILLAR_WORD[s.position]}의 ${s.stem && s.branch ? '천간과 지지' : s.stem ? '천간' : '지지'}`);
  if (parts.length === 2) return `${josa(parts[0]!, '과', '와')} ${parts[1]}`;
  return parts.join(', ');
}

/**
 * 무리별 개수 문장의 뒷부분 — '식상은 1개, 비겁은 2개예요' / '식상은 1개이고 비겁은 없어요' / '식상과 비겁은 모두 없어요'.
 * 있는 무리를 먼저, 없는 무리를 뒤에 말한다.
 */
function countClause(g: Record<TenGodGroup, number>, groups: TenGodGroup[]): string {
  const have = groups.filter((k) => g[k] > 0);
  const none = groups.filter((k) => g[k] === 0);
  if (have.length === 0) return `${josa(andList(none), '은', '는')} 모두 없어요.`;
  const counted = have.map((k) => `${josa(k, '은', '는')} ${g[k]}개`).join(', ');
  if (none.length === 0) return `${counted}예요.`;
  return `${counted}이고 ${josa(andList(none), '은', '는')} 없어요.`;
}

/** 두 문장을 잇되, 한도를 넘으면 앞 문장만 쓴다 */
const MAX = 120;
const fit = (head: string, ...tails: string[]) => {
  let out = head;
  for (const t of tails) {
    if (!t || `${out} ${t}`.length > MAX) break;
    out = `${out} ${t}`;
  }
  return out;
};

// ---------------------------------------------------------------------------
// 섹션별 사실 한 줄
// ---------------------------------------------------------------------------

/** 재물 — 재성이 어느 오행의 글자인지, 몇 개가 어느 기둥에 있는지 + 재물 풀이가 함께 보는 식상·비겁의 개수 */
function wealthFact(chart: SajuChart, name: string | null): string {
  const g = groupCount(chart);
  const el = EL_NAME[elementOfGroup(chart.dayMaster.index, '재성')];
  const head =
    g.재성 === 0
      ? `${owner(name)}에서 재성은 ${el} 기운의 글자인데, 일간을 뺀 ${restCount(chart)} 글자 가운데에는 없어요.`
      : `${owner(name)}에서 재성은 ${el} 기운의 글자이고, ${g.재성}개가 ${pillarPhrase(groupSpots(chart, '재성'))}에 놓여 있어요.`;
  return fit(head, `재물 풀이에서 함께 보는 ${countClause(g, ['식상', '비겁'])}`);
}

/** 연애 — 배우자성(남성은 재성, 여성은 관성)의 개수와 놓인 글자 자리 + 배우자성과 생하는 관계에 있는 무리의 개수 */
function loveFact(chart: SajuChart, name: string | null): string {
  const g = groupCount(chart);
  const male = chart.input.gender === 'male';
  const spouse: TenGodGroup = male ? '재성' : '관성';
  const head =
    g[spouse] === 0
      ? `${owner(name)}의 ${restCount(chart)} 글자 가운데 배우자성에 해당하는 ${spouse}의 글자는 없어요.`
      : `${owner(name)}에서 배우자성에 해당하는 ${josa(spouse, '은', '는')} ${g[spouse]}개이고, ${charPhrase(groupSpots(chart, spouse))}에 놓여 있어요.`;
  // 오행의 생하는 순서: 식상 → 재성 → 관성 → 인성. 남성은 재성을 생하는 식상, 여성은 관성이 생하는 인성을 둘째 사실로 쓴다
  const side: TenGodGroup = male ? '식상' : '인성';
  const rel = male ? '배우자성을 생하는' : '배우자성이 생하는';
  if (g[spouse] === 0 && g[side] === 0) return `${owner(name)}의 ${restCount(chart)} 글자 가운데 배우자성에 해당하는 ${spouse}의 글자와 ${rel} ${side}의 글자는 모두 없어요.`;
  const tail = g[side] === 0 ? `${rel} ${side}의 글자는 없어요.` : `${rel} ${josa(side, '은', '는')} ${g[side]}개예요.`;
  return fit(head, tail);
}

/** 직업 — 관성·식상·인성 세 무리의 개수 + 가장 많은 무리가 놓인 기둥 */
function careerFact(chart: SajuChart, name: string | null): string {
  const g = groupCount(chart);
  const trio: TenGodGroup[] = ['관성', '식상', '인성'];
  const head = `${owner(name)}에서 일과 적성 풀이에 쓰는 ${countClause(g, trio)}`;
  const max = Math.max(...trio.map((k) => g[k]));
  if (max === 0) return fit(head, `${restCount(chart)} 글자는 모두 비겁과 재성에 해당해요.`);
  const tops = trio.filter((k) => g[k] === max);
  const where = (k: TenGodGroup) => pillarPhrase(groupSpots(chart, k));
  if (tops.length === 1) return fit(head, `가장 많은 ${josa(tops[0]!, '은', '는')} ${where(tops[0]!)}에 놓여 있어요.`);
  if (tops.length === 2) return fit(head, `${josa(tops[0]!, '은', '는')} ${where(tops[0]!)}에, ${josa(tops[1]!, '은', '는')} ${where(tops[1]!)}에 놓여 있어요.`);
  return fit(head, `이 가운데 ${josa(tops[0]!, '은', '는')} ${where(tops[0]!)}에 놓여 있어요.`);
}

/** 건강 — 일간의 오행과 그 오행의 글자 수(천간·지지별) + 가장 적은 오행 */
function healthFact(chart: SajuChart, name: string | null): string {
  const el = chart.dayMaster.element;
  const k = EL_NAME[el];
  const count = chart.elements.count;
  const ps = POSITIONS.map((pos) => chart.pillars[pos]).filter((p) => p !== null);
  const stems = ps.filter((p) => p.stem.element === el).length;
  const branches = ps.filter((p) => p.branch.element === el).length;
  const n = allCount(chart);
  const spread =
    stems + branches <= 1
      ? `${n} 글자 가운데 ${k} 기운은 일간 하나예요.`
      : branches === 0
        ? `${n} 글자 가운데 ${k} 기운은 일간을 포함해 천간에만 ${stems}개 있어요.`
        : `${n} 글자 가운데 ${k} 기운은 일간을 포함해 천간에 ${stems}개, 지지에 ${branches}개 있어요.`;
  const head = `${name ? `${name}님의 일간은` : '일간은'} ${k} 기운이고, ${spread}`;
  const others = (els: Element[]) => andList(els.map((e) => EL_NAME[e]));
  const none = ELEMENTS.filter((e) => count[e] === 0);
  const min = Math.min(...ELEMENTS.map((e) => count[e]));
  const max = Math.max(...ELEMENTS.map((e) => count[e]));
  const least = ELEMENTS.filter((e) => count[e] === min);
  const tail =
    none.length > 0
      ? `다섯 기운 가운데 글자가 없는 것은 ${others(none)} 기운이에요.`
      : max - min <= 1
        ? '다섯 기운의 글자 수는 서로 1개 넘게 차이 나지 않아요.'
        : least.length === 1
          ? `글자 수가 가장 적은 것은 ${others(least)} 기운으로 ${min}개예요.`
          : `글자 수가 가장 적은 것은 ${others(least)} 기운으로 ${min}개씩이에요.`;
  return fit(head, tail);
}

/** 무리 이름에 붙는 뜻풀이의 길이(괄호 포함) — reading.ts TERM_DEFS 와 같은 값. 순환 import 를 피하려고 숫자로만 둔다 */
const GROUP_DEF_LENGTH: Record<TenGodGroup, number> = { 비겁: 24, 식상: 25, 재성: 28, 관성: 28, 인성: 25 };

/** 십성 — 일간을 뺀 글자가 열 가지 가운데 몇 가지에 해당하는지, 글자 수가 가장 많은 십성과 놓인 기둥 + 글자가 없는 무리 */
function tenGodsFact(chart: SajuChart, name: string | null): string {
  const g = groupCount(chart);
  const tops = topTenGods(chart);
  const kinds = (Object.values(chart.tenGodCount) as number[]).filter((n) => n > 0).length;
  const lead = `${owner(name)}에서 일간을 뺀 ${restCount(chart)} 글자는 십성 열 가지 가운데 ${kinds}가지`;
  const top = tops[0];
  const max = top ? chart.tenGodCount[top] : 0;
  const head =
    !top || max <= 1
      ? `${lead}이고, 글자마다 서로 다른 십성이에요.`
      : tops.length === 1
        ? `${lead}이고, 가장 많은 ${top} ${max}개는 ${pillarPhrase(tenGodSpots(chart, top))}에 놓여 있어요.`
        : tops.length <= 3
          ? `${lead}이고, 가장 많은 것은 ${max}개씩인 ${josa(andList(tops), '이에요', '예요')}.`
          : `${lead}이고, 가장 많은 십성은 ${max}개씩으로 ${tops.length}가지예요.`;
  // 무리 이름은 괄호 밖에 적는다 — 화면에서 처음 나오는 이름이면 defineTerms 가 뜻을 붙인다.
  // (미니 리포트로 재물·연애·직업이 열린 화면에서는 앞의 잠금 카드가 없어, 괄호 안에 적으면 뜻 없이 이름만 보인다)
  // 이름은 둘까지만 적는다: 없는 무리가 셋 이상이면 글자가 있는 무리를 말한다.
  const absent = TEN_GOD_GROUPS.filter((k) => g[k] === 0);
  if (absent.length === 0) return fit(head, '십성 다섯 무리에 모두 글자가 있어요.');
  const present = TEN_GOD_GROUPS.filter((k) => g[k] > 0);
  const names = absent.length <= 2 ? absent : present;
  // '뿐' 앞에 수를 띄어 적는다 — 이름 바로 뒤에 '뿐'이 붙으면 defineTerms 가 용어로 알아보지 못한다
  const named =
    absent.length <= 2 ? `글자가 없는 십성 무리는 ${josa(andList(absent), '이에요', '예요')}.` : `글자가 있는 십성 무리는 ${andList(present)} ${present.length === 1 ? '하나' : '둘'}뿐이에요.`;
  // 뜻이 모두 처음 붙는 가장 긴 경우에도 220자를 넘지 않게 한다(reading.ts TERM_DEFS 의 괄호 포함 길이: 일간 28 + 십성 33 = 61).
  // 넘치면 이름 없이 개수만 말한다. 뜻풀이를 고치면 lock-facts-saju.test.ts 의 길이 검사가 알려 준다
  const defs = names.reduce((n, k) => n + GROUP_DEF_LENGTH[k], 0);
  const tail = `${head} ${named}`.length + defs + 61 <= 220 ? named : `글자가 없는 십성 무리는 ${absent.length}개예요.`;
  return fit(head, tail);
}

/** 풀이에 쓰는 여덟 대운(daeunSection 과 같은 범위) */
const daeunPeriods = (chart: SajuChart) => chart.daeun.periods.slice(0, 8);
/** 그 연도가 드는 대운 */
const daeunAt = (chart: SajuChart, year: number): DaeunPeriod | undefined => daeunPeriods(chart).find((p) => year >= p.startYear && year <= p.endYear);
/** '천간 임은 상관, 지지 자는 정재' */
const pillarTenGods = (p: { stem: number; branch: number; stemTenGod: TenGod; branchTenGod: TenGod }) =>
  `천간 ${josa(STEMS[p.stem]!.hangul, '은', '는')} ${p.stemTenGod}, 지지 ${josa(BRANCHES[p.branch]!.hangul, '은', '는')} ${p.branchTenGod}`;

/** 대운 — 지금 지나는 대운의 간지·나이·연도, 그 천간과 지지의 십성, 다음 대운으로 넘어가는 해 */
function daeunFact(chart: SajuChart, name: string | null, now: Date): string {
  const year = now.getFullYear();
  const periods = daeunPeriods(chart);
  const first = periods[0];
  if (!first) return `${nameSubject(name, '의')}첫 대운은 만 ${chart.daeun.startAge}세에 시작해요.`;
  const current = daeunAt(chart, year);
  if (current) {
    const i = periods.indexOf(current);
    const next = periods[i + 1];
    const head = `${nameSubject(name, '은')}지금 만 ${current.startAge}세부터 ${current.endAge}세까지(${current.startYear}~${current.endYear}년)에 해당하는 ${current.ganzhi.hangul} 대운을 지나고 있어요.`;
    const tg = `이 대운의 ${pillarTenGods(current)}에 해당`;
    const full = next ? `${tg}하고, ${next.startYear}년부터는 ${next.ganzhi.hangul} 대운으로 넘어가요.` : `${tg}하고, 첫 대운부터 세면 ${nth(i + 1)} 대운이에요.`;
    const out = fit(head, full);
    return out === head ? fit(head, `${tg}해요.`) : out;
  }
  if (year < first.startYear) {
    return fit(
      `${nameSubject(name, '의')}첫 대운은 만 ${first.startAge}세인 ${first.startYear}년에 시작하는 ${first.ganzhi.hangul} 대운이에요.`,
      `이 대운의 ${pillarTenGods(first)}에 해당해요.`,
    );
  }
  const last = periods.at(-1)!;
  return fit(
    `${nameSubject(name, '은')}첫 대운부터 세어 ${nth(periods.length)}인 ${last.ganzhi.hangul} 대운(${last.startYear}~${last.endYear}년)까지 지나왔어요.`,
    `첫 대운은 만 ${first.startAge}세인 ${first.startYear}년에 시작한 ${first.ganzhi.hangul} 대운이었어요.`,
  );
}

/** 그해 운세 — 그해 간지와 천간·지지의 십성 + 그해가 그 시점 대운의 몇 번째 해인지 */
function yearFact(chart: SajuChart, name: string | null, year: number): string {
  const pillar = evaluateFortune(chart, yearPillarOf(year), `year-${year}`).pillar;
  const stem = STEMS[pillar.stem]!.hangul;
  const branch = BRANCHES[pillar.branch]!.hangul;
  const head = `${year}년은 ${pillar.ganzhi.hangul}년이고, 천간 ${josa(stem, '은', '는')} ${owner(name)}에서 ${pillar.stemTenGod}, 지지 ${josa(branch, '은', '는')} ${pillar.branchTenGod}에 해당해요.`;
  const periods = daeunPeriods(chart);
  const first = periods[0];
  const at = daeunAt(chart, year);
  const tail = at
    ? `이 해는 ${at.ganzhi.hangul} 대운의 ${nth(year - at.startYear + 1)} 해예요.`
    : first && year < first.startYear
      ? `이 해는 첫 대운인 ${first.ganzhi.hangul} 대운이 시작되는 ${first.startYear}년보다 앞에 있어요.`
      : `이 해는 첫 대운부터 세어 ${nth(periods.length)} 대운이 끝난 뒤에 있어요.`;
  return fit(head, tail);
}

/**
 * 잠긴 섹션의 사실 한 줄. 어떤 사주에서도 '~요.'로 끝나는 완성 문장 1~2개를 돌려준다(용어 뜻이 붙기 전 120자 이하).
 * name 은 호출하는 쪽이 displayName 을 거친 값을 넘긴다.
 */
export function sajuLockFact(key: SajuLockKey, chart: SajuChart, ctx: SajuLockCtx): string {
  const name = ctx.name && ctx.name.trim() ? ctx.name.trim() : null;
  switch (key) {
    case 'wealth':
      return wealthFact(chart, name);
    case 'love':
      return loveFact(chart, name);
    case 'career':
      return careerFact(chart, name);
    case 'health':
      return healthFact(chart, name);
    case 'tenGods':
      return tenGodsFact(chart, name);
    case 'daeun':
      return daeunFact(chart, name, ctx.now);
    case 'year':
      return yearFact(chart, name, ctx.year ?? targetFortuneYear(ctx.now));
  }
}

// ---------------------------------------------------------------------------
// 목차 — 그 사람의 본문에 실제로 들어가는 문단만 항목으로 낸다(reading.ts 의 섹션 함수와 같은 조건)
// ---------------------------------------------------------------------------

/** 잠금 카드의 목차. 항목은 명사구 2~4개이고, 본문에 없는 내용은 약속하지 않는다 */
export function sajuLockToc(key: SajuLockKey, chart: SajuChart): string[] {
  const g = groupCount(chart);
  switch (key) {
    case 'wealth': {
      const toc = ['재물을 모으는 방식', '재성 개수로 본 재물의 구조'];
      if (g.식상 >= 2) toc.push('재능을 수입으로 연결하는 방법');
      if (g.비겁 >= 3) toc.push('돈이 얽히는 관계에서 지킬 점');
      return toc;
    }
    case 'love': {
      const spouse = g[chart.input.gender === 'male' ? '재성' : '관성'];
      const toc = ['연애할 때의 성향', '일주로 본 관계 방식'];
      if (spouse === 0) toc.push('인연이 닿기 쉬운 때를 보는 방법');
      else if (spouse >= 3) toc.push('배우자성이 많을 때 인연을 고르는 기준');
      return toc;
    }
    case 'career': {
      const toc = ['일하는 방식과 강점', '잘 맞는 일의 종류'];
      const extra: [TenGodGroup, string][] = [
        ['관성', '조직과 제도 안에서 경력을 쌓는 분야'],
        ['식상', '자신의 방식으로 일할 수 있는 자리'],
        ['인성', '공부로 전문성을 쌓는 일'],
      ];
      // 본문에는 2개 이상인 무리의 문단이 모두 들어가지만, 목차는 네 줄까지라 개수가 많은 순서로 둘만 적는다
      const picked = extra.filter(([k]) => g[k] >= 2).sort((a, b) => g[b[0]] - g[a[0]]).slice(0, 2);
      return [...toc, ...picked.map(([, label]) => label)];
    }
    case 'health': {
      const many = ELEMENTS.some((e) => chart.elements.count[e] >= 3);
      const none = ELEMENTS.some((e) => chart.elements.count[e] === 0);
      const toc = ['일간의 기운과 연결해 보는 부분'];
      if (many && none) toc.push('많은 기운과 없는 기운에 따른 관리');
      else if (many) toc.push('많은 기운에 따른 관리');
      else if (none) toc.push('없는 기운에 따른 관리');
      toc.push('건강 풀이를 참고할 때의 기준');
      return toc;
    }
    case 'tenGods': {
      const toc = ['가장 많은 십성의 뜻', '강하게 드러날 때의 모습'];
      if (TEN_GOD_GROUPS.some((k) => g[k] === 0)) toc.push('없는 무리가 뜻하는 것');
      return toc;
    }
    case 'daeun':
      return ['여덟 대운의 10년별 등급과 풀이', '첫 대운이 시작되는 나이', '달달사주의 대운 계산 기준'];
    case 'year':
      return ['그해의 전체 흐름', '재물·애정·일·건강 한 줄씩'];
  }
}
