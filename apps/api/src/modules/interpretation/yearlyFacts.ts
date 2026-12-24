/**
 * 신년운세 사실 계산기 — 신년운세 리포트가 쓸 사실(세운·월운의 평가, 원국 자리와의 합·충·형, 분야별 달 점수,
 * 분기 흐름, 달마다의 일진)을 한 번에 계산한다.
 * - 문장은 만들지 않는다. 사용자에게 보이는 문자열은 요일 한 글자뿐이다.
 * - 현재 시각에 기대지 않는다. 연도를 인자로 받아 어느 해든 같은 결과를 낸다.
 * - 씨앗: 달 평가는 사주분석서의 열두 달(report.ts monthSections)과, 일진은 오늘의 운세(reading.ts buildDailyFortune)와
 *   같은 씨앗을 써서 화면마다 점수가 어긋나지 않게 한다.
 */
import { TEN_GOD_GROUP, dayPillarOf, evaluateFortune, wolun, yearPillarOf } from '@saju/core';
import type { DaeunPeriod, FortuneEvaluation, FortuneGrade, LuckInteraction, MonthLuck, PillarPosition, RelationType, SajuChart, TenGodGroup } from '@saju/core';
import { RELATION_PLAIN } from './content/reportPlain.js';
import { groupCount } from './topicReportKit.js';
import { daeunEval, isLowGrade } from './verdicts.js';

/** 리포트가 다루는 다섯 분야(무료 화면은 학업을 뺀 네 개) */
export type YearArea = 'wealth' | 'love' | 'career' | 'health' | 'study';
export const YEAR_AREAS: readonly YearArea[] = ['wealth', 'love', 'career', 'health', 'study'];

/** 관계 종류 — RELATION_PLAIN[type].kind 와 같다(pull 합, clash 충, tense 형, drift 파·해, sore 원진) */
export type RelKind = 'pull' | 'clash' | 'tense' | 'drift' | 'sore';

/** 운의 글자가 원국 한 자리와 맺는 관계 한 건 */
export interface NatalTouch {
  /** 원국 자리(년주·월주·일주·시주) */
  position: PillarPosition;
  type: RelationType;
  kind: RelKind;
  /** 천간끼리의 관계인지 지지끼리의 관계인지 */
  target: 'stem' | 'branch';
  tone: 'positive' | 'negative';
}

/** 일진으로 고른 하루. 열두 번째 달은 다음 해 1~2월이므로 연도를 함께 둔다 */
export interface DayPick {
  year: number;
  month: number;
  day: number;
  /** '월'~'일' */
  weekday: string;
  /** 그날 총운 점수(오늘의 운세 화면의 총운과 같은 값) */
  score: number;
}

export interface MonthFacts {
  /** 0~11 (0 이 인월, 양력 2월 무렵) */
  index: number;
  luck: MonthLuck;
  ev: FortuneEvaluation;
  /** 월운 천간 십성의 무리 */
  stemGroup: TenGodGroup;
  /** 월운 지지(본기) 십성의 무리 */
  branchGroup: TenGodGroup;
  /** 등급이 '조심'·'쉬어 갈 때'가 아니면 true */
  high: boolean;
  /** 정렬하고 같은 (자리, 종류)를 합친 뒤 앞의 2건까지 */
  touches: NatalTouch[];
  /** 정렬만 한 전부 */
  allTouches: NatalTouch[];
  /** 다섯 분야를 점수 내림차순으로(동점이면 YEAR_AREAS 순서). 맨 앞이 최고, 맨 뒤가 최저 분야 */
  areaRank: { area: YearArea; score: number }[];
  /** 그달이 시작하는 날(절입 시각의 한국 날짜) */
  firstDay: { month: number; day: number };
  /** 그달의 마지막 날(다음 달 시작일의 전날) */
  lastDay: { month: number; day: number };
  /** 총운 점수가 높은 3일, 날짜순 */
  goodDays: DayPick[];
  /** 총운 점수가 낮은 2일, 날짜순 */
  carefulDays: DayPick[];
}

export interface QuarterFacts {
  index: 0 | 1 | 2 | 3;
  /** 구간에 든 달 index 세 개 */
  months: number[];
  /** 세 달 총운 평균의 반올림 */
  avg: number;
  /** 네 구간 가운데 순위(1 이 가장 높음) */
  rank: 1 | 2 | 3 | 4;
  /** 구간 첫 달에서 마지막 달로의 방향 */
  trend: 'up' | 'down' | 'flat';
  /** 구간에서 총운이 가장 높은 달 index */
  bestMonth: number;
  /** 세 달 평균이 가장 높은 분야 */
  topArea: YearArea;
}

export interface YearFacts {
  year: number;
  /** 세운(그해 간지) 평가 */
  ev: FortuneEvaluation;
  /** 전년 세운 평가 */
  prevEv: FortuneEvaluation;
  /** 전년 대비 총운의 방향 */
  shift: 'up' | 'down' | 'flat';
  /** 세운이 원국 자리와 맺는 관계 — 정렬하고 같은 (자리, 종류)를 합친 전부 */
  touches: NatalTouch[];
  /** 세운 천간·지지 십성의 무리가 원국에 얼마나 있는지(무리가 같으면 한 건) */
  groupMeets: { group: TenGodGroup; natal: 'absent' | 'many' | 'some' }[];
  /** 그해가 속한 대운 */
  daeun: DaeunPeriod | null;
  daeunBand: 'good' | 'normal' | 'low' | null;
  yearBand: 'good' | 'normal' | 'low';
  months: MonthFacts[];
  quarters: QuarterFacts[];
  area: Record<
    YearArea,
    {
      /** 달 12개의 그 분야 점수 */
      series: number[];
      /** 점수가 높은 3달 index, 달력 순 */
      best: number[];
      /** 점수가 낮은 2달 index, 달력 순 */
      worst: number[];
      /** 분야 점수가 그달 총운보다 8점 이상 높은 달 index, 달력 순, 최대 3 */
      ahead: number[];
    }
  >;
  /** 분야와 이어지는 사실이 있는 달 index(달력 순) */
  link: { love: number[]; career: number[]; health: number[]; wealth: number[]; study: number[] };
}

const DAY_MS = 86_400_000;
const KST_OFFSET_MS = 9 * 3_600_000;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

/** 정렬 순서 — 자리는 일주 > 월주 > 년주 > 시주, 종류는 충 > 합 > 형 > 원진 > 파·해 */
const POSITION_ORDER: Record<PillarPosition, number> = { day: 0, month: 1, year: 2, hour: 3 };
const KIND_ORDER: Record<RelKind, number> = { clash: 0, pull: 1, tense: 2, sore: 3, drift: 4 };

const pad2 = (n: number) => String(n).padStart(2, '0');
const asc = (a: number, b: number) => a - b;

/** 등급 묶음 — 좋음 이상 / 보통 / 조심 이하 */
function bandOf(grade: FortuneGrade): 'good' | 'normal' | 'low' {
  return grade === 'great' || grade === 'good' ? 'good' : grade === 'normal' ? 'normal' : 'low';
}

/** 엔진의 관계 목록을 자리·종류 순으로 정렬한 NatalTouch 목록으로 옮긴다(같은 순위는 엔진이 낸 순서 유지) */
function sortedTouches(interactions: LuckInteraction[]): NatalTouch[] {
  return interactions
    .map((it, order) => ({ order, touch: { position: it.with, type: it.type, kind: RELATION_PLAIN[it.type].kind, target: it.target, tone: it.tone } satisfies NatalTouch }))
    .sort((a, b) => POSITION_ORDER[a.touch.position] - POSITION_ORDER[b.touch.position] || KIND_ORDER[a.touch.kind] - KIND_ORDER[b.touch.kind] || a.order - b.order)
    .map((x) => x.touch);
}

/** 같은 (자리, 종류)는 앞의 한 건만 남긴다 — 일간과 천간합, 일지와 반합이 함께 있으면 한 건으로 본다 */
function dedupeTouches(touches: NatalTouch[]): NatalTouch[] {
  const seen = new Set<string>();
  return touches.filter((t) => {
    const key = `${t.position}:${t.kind}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** 절입 시각(ISO)을 한국 날짜의 자정(UTC 로 표현한 ms)으로 바꾼다 */
function kstDateMs(iso: string): number {
  const d = new Date(Date.parse(iso) + KST_OFFSET_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

const ymdOf = (ms: number) => {
  const d = new Date(ms);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: WEEKDAYS[d.getUTCDay()]! };
};

/** 점수가 높은(dir 'desc') 또는 낮은('asc') 달 index 를 n 개 골라 달력 순으로 돌려준다. 동점이면 앞 달 */
function pickMonths(series: number[], n: number, dir: 'desc' | 'asc'): number[] {
  return series
    .map((s, i) => ({ i, s }))
    .sort((a, b) => (dir === 'desc' ? b.s - a.s : a.s - b.s) || a.i - b.i)
    .slice(0, n)
    .map((x) => x.i)
    .sort(asc);
}

/** 그달의 날짜 범위와 일진으로 고른 날 — 오늘의 운세와 같은 씨앗이어서 그날 화면의 총운과 같다 */
function daysOfMonth(chart: SajuChart, luck: MonthLuck): Pick<MonthFacts, 'firstDay' | 'lastDay' | 'goodDays' | 'carefulDays'> {
  const first = kstDateMs(luck.startsAt);
  const last = kstDateMs(luck.endsAt) - DAY_MS;
  const days: (DayPick & { ms: number })[] = [];
  for (let ms = first; ms <= last; ms += DAY_MS) {
    const d = ymdOf(ms);
    const seed = `${d.year}-${pad2(d.month)}-${pad2(d.day)}|${chart.birthUtc}`;
    const score = evaluateFortune(chart, dayPillarOf({ year: d.year, month: d.month, day: d.day }), seed).scores.total;
    days.push({ ...d, score, ms });
  }
  const strip = (list: (DayPick & { ms: number })[]): DayPick[] =>
    list.sort((a, b) => a.ms - b.ms).map((d) => ({ year: d.year, month: d.month, day: d.day, weekday: d.weekday, score: d.score }));
  const good = [...days].sort((a, b) => b.score - a.score || a.ms - b.ms).slice(0, 3);
  // 점수가 거의 같은 달에도 같은 날이 양쪽에 들어가지 않게, 좋은 날로 고른 날은 후보에서 뺀다
  const taken = new Set(good.map((d) => d.ms));
  const careful = days.filter((d) => !taken.has(d.ms)).sort((a, b) => a.score - b.score || a.ms - b.ms).slice(0, 2);
  const f = ymdOf(first);
  const l = ymdOf(last);
  return { firstDay: { month: f.month, day: f.day }, lastDay: { month: l.month, day: l.day }, goodDays: strip(good), carefulDays: strip(careful) };
}

function monthFacts(chart: SajuChart, year: number, luck: MonthLuck, index: number): MonthFacts {
  // 사주분석서의 열두 달(report.ts monthSections)과 같은 씨앗
  const ev = evaluateFortune(chart, luck, `${year}-${chart.birthUtc}-m${luck.order}`);
  const allTouches = sortedTouches(ev.interactions);
  const areaRank = YEAR_AREAS.map((area, order) => ({ area, score: ev.scores[area], order }))
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map(({ area, score }) => ({ area, score }));
  return {
    index,
    luck,
    ev,
    stemGroup: TEN_GOD_GROUP[luck.stemTenGod],
    branchGroup: TEN_GOD_GROUP[luck.branchTenGod],
    high: !isLowGrade(ev.grade),
    touches: dedupeTouches(allTouches).slice(0, 2),
    allTouches,
    areaRank,
    ...daysOfMonth(chart, luck),
  };
}

function quarterFacts(months: MonthFacts[]): QuarterFacts[] {
  const raw = ([0, 1, 2, 3] as const).map((index) => {
    const ms = [index * 3, index * 3 + 1, index * 3 + 2];
    const totals = ms.map((i) => months[i]!.ev.scores.total);
    const mean = totals.reduce((a, b) => a + b, 0) / totals.length;
    const diff = totals[totals.length - 1]! - totals[0]!;
    // 동점이면 앞 달·앞 분야가 남도록 '더 클 때만' 바꾼다
    let bestMonth = ms[0]!;
    for (const i of ms) if (months[i]!.ev.scores.total > months[bestMonth]!.ev.scores.total) bestMonth = i;
    const areaSum = (a: YearArea) => ms.reduce((sum, i) => sum + months[i]!.ev.scores[a], 0);
    let topArea: YearArea = YEAR_AREAS[0]!;
    for (const a of YEAR_AREAS) if (areaSum(a) > areaSum(topArea)) topArea = a;
    const trend: QuarterFacts['trend'] = diff >= 6 ? 'up' : diff <= -6 ? 'down' : 'flat';
    return { index, months: ms, mean, avg: Math.round(mean), trend, bestMonth, topArea };
  });
  // 순위는 반올림 전 평균으로, 동점이면 앞 구간이 높은 순위
  const order = [...raw].sort((a, b) => b.mean - a.mean || a.index - b.index).map((q) => q.index);
  return raw.map(({ mean: _mean, ...q }) => ({ ...q, rank: (order.indexOf(q.index) + 1) as QuarterFacts['rank'] }));
}

/**
 * 신년운세 리포트가 쓸 사실 전체.
 * @param year 사주 연도(입춘~다음 입춘). 열두 번째 달(축월)은 다음 해 1~2월 날짜가 된다.
 */
export function yearlyFacts(chart: SajuChart, year: number): YearFacts {
  const ev = evaluateFortune(chart, yearPillarOf(year), `year-${year}`);
  const prevEv = evaluateFortune(chart, yearPillarOf(year - 1), `year-${year - 1}`);
  const delta = ev.scores.total - prevEv.scores.total;
  const shift: YearFacts['shift'] = delta >= 8 ? 'up' : delta <= -8 ? 'down' : 'flat';

  // 세운의 십성 무리가 원국에 없으면(0) absent, 3 이상이면 many — 전통 기준이 아니라 달달사주 자체 기준이다.
  // 개수는 일간을 뺀 원국 글자를 지지 본기로 센 값(chart.tenGodCount)이다.
  const natalGroups = groupCount(chart);
  const yearGroups = [...new Set([TEN_GOD_GROUP[ev.pillar.stemTenGod], TEN_GOD_GROUP[ev.pillar.branchTenGod]])];
  const groupMeets = yearGroups.map((group) => {
    const n = natalGroups[group];
    return { group, natal: n === 0 ? ('absent' as const) : n >= 3 ? ('many' as const) : ('some' as const) };
  });

  const daeun = chart.daeun.periods.find((p) => year >= p.startYear && year <= p.endYear) ?? null;

  const months = wolun(chart.dayMaster.index, year).map((luck, i) => monthFacts(chart, year, luck, i));

  const area = {} as YearFacts['area'];
  for (const a of YEAR_AREAS) {
    const series = months.map((m) => m.ev.scores[a]);
    const ahead = months
      .map((m, i) => ({ i, d: series[i]! - m.ev.scores.total }))
      .filter((x) => x.d >= 8)
      .sort((x, y) => y.d - x.d || x.i - y.i)
      .slice(0, 3)
      .map((x) => x.i)
      .sort(asc);
    area[a] = { series, best: pickMonths(series, 3, 'desc'), worst: pickMonths(series, 2, 'asc'), ahead };
  }

  const where = (test: (m: MonthFacts) => boolean) => months.filter(test).map((m) => m.index);
  const meets = (m: MonthFacts, position: PillarPosition) => m.allTouches.some((t) => t.position === position && (t.kind === 'pull' || t.kind === 'clash'));
  const link: YearFacts['link'] = {
    // 일주(나와 배우자 자리)와 합·충이 있는 달
    love: where((m) => meets(m, 'day')),
    // 월주(사회 환경과 일의 자리)와 합·충이 있는 달
    career: where((m) => meets(m, 'month')),
    // 일주·월주와의 부정 관계가 두 건 이상인 달
    health: where((m) => m.allTouches.filter((t) => (t.position === 'day' || t.position === 'month') && t.tone === 'negative').length >= 2),
    // 재성이 들어오고 그 글자가 기신이 아닌 달
    wealth: where((m) => (m.stemGroup === '재성' && m.ev.fit.stem !== 'gisin') || (m.branchGroup === '재성' && m.ev.fit.branch !== 'gisin')),
    // 문창귀인이 드는 달
    study: where((m) => m.ev.highlights.includes('munchang')),
  };

  return {
    year,
    ev,
    prevEv,
    shift,
    touches: dedupeTouches(sortedTouches(ev.interactions)),
    groupMeets,
    daeun,
    daeunBand: daeun ? bandOf(daeunEval(chart, daeun).grade) : null,
    yearBand: bandOf(ev.grade),
    months,
    quarters: quarterFacts(months),
    area,
    link,
  };
}
