/**
 * 신년운세 리포트의 품질 기준 — 평생 사주분석서와 얼마나 다른 글인지, 사람마다 얼마나 다르게 나오는지, 분량과 형식이 지켜지는지.
 * 문안이나 조립기를 고쳤을 때 품질이 다시 떨어지면(예: 신년운세가 다시 분석서의 열두 달과 같은 글이 되면) 이 파일이 실패한다.
 * 기준을 넘으면 기준을 낮추지 말고 실패 메시지의 섹션별 겹침 글자 수를 보고 문안·조립기를 고친다.
 *
 * 재는 방법
 * - 표본: 고정 씨앗(20261224)의 출생 정보 40개(다섯에 하나는 시간 모름, 성별 번갈아, 1950~2019년생이라 미성년과 만 65세 이상 포함),
 *   그 가운데 여섯 명과 일주가 같은 사람 12개, 대운 시작 전의 어린 사주·청소년 사주 14개. 이름은 모두 '서윤'(같은 이름이라 사람 사이 겹침이 가장 크게 나오는 조건).
 *   2027년(기준일 2026-12-24)과 2028년(기준일 2027-10-02)을 모두 돌린다. 겹침·분량 통계는 앞의 40개로 낸다.
 * - 글: 화면에 보이는 글 전체(제목·요약·칩·한눈에 보기·본문·목록). basis('사주로 보면')는 뺀다.
 *   문장은 마침표·물음표 뒤의 공백에서 나누고, 글자 수는 공백을 뺀다. 비율은 글자 수 기준이다.
 * - 분석서와 같은 문장: 같은 사람·같은 기준일의 buildSajuAnalysis 출력(올해 장만이 아니라 문서 전체)에 글자 그대로 있는 문장.
 * - 사람 사이 같은 문장: 한 사람의 문장 가운데 다른 사람의 리포트에도 글자 그대로 있는 문장.
 *
 * 실측(2026-12-24, 검토 담당자의 수정이 끝난 뒤의 상태에서 잼. 설계 목표 → 이 파일의 기준 → 2027년 / 2028년 실측)
 * - 분석서와 같은 문장 비율: 평균 20% 이하·최대 25% 이하 → 평균 12%·최대 14% 이하 → 평균 9.0%·최대 10.6% / 평균 9.0%·최대 10.5%
 *   (바꾸기 전에는 76.1%였다. 지금 겹치는 것은 달의 한 줄 요약, 그해 한 줄 제목, 용어의 뜻, 신살 문장이다)
 * - 문단 앞머리('천간의 X로 보면, ' 등)를 떼고 견준 비율: 평균 25% 이하 → 평균 13% 이하 → 9.1% / 9.2%
 * - 분석서에 없는 글: 평균 7,500자 이상 → 평균 10,000자 이상 → 13,287자 / 13,283자
 * - 분량: 평균 15,000자 이하·모든 표본 9,000자 이상 → 평균 15,000자 이하·모든 표본 12,000자 이상 → 평균 14,602자(13,929~15,010) / 평균 14,598자(14,259~15,071)
 * - 사람 사이 같은 문장 비율(목표값 그대로): 모든 쌍 평균 30% 이하 → 28.4% / 28.5%, 이웃한 쌍 평균 30%·최대 50% 이하 → 27.9%·40.2% / 28.4%·42.9%,
 *   일간이 다른 쌍 최대 50% 이하 → 38.0% / 38.2%
 * - 일주(태어난 날의 간지)가 같은 두 사람은 달의 십성과 12운성이 모두 같아 겹침이 크다: 이 표본에서 최대 48.2% / 48.1%(평균 36.9% / 38.9%).
 *   표본을 200개로 늘려 재면 설계 목표 50%를 넘는 쌍이 나온다(최대 52~54%, 검토 담당자의 수정 전 측정). 다시 늘지 않게 55% 이하로 묶어 둔다.
 * - 한 권 안 반복·깨진 이음새·조사 오류·채워지지 않은 토큰·빈 섹션 0건, 낮은 점수 분야의 긍정 문안 0건, 12운성의 성격 문장 0건,
 *   변형을 다 써서 나오는 대체 문장 0건, 미성년 표본의 직장·금융 장면 할 일과 만 65세 이상 표본의 직장·시험 장면 할 일 0건,
 *   한 섹션 안에서 같은 자리의 뜻풀이가 두 번 나온 경우 0건.
 * - 조립 시간: 리포트 한 건 평균 30~58ms / 27~32ms(다른 작업이 함께 도는 PC 에서 잰 값. 기준 300ms 이하). 이 파일 전체는 테스트 본체 18~23초.
 */
import fs from 'node:fs';
import path from 'node:path';
import { calculateSaju, type BirthInput, type SajuChart } from '@saju/core';
import type { ReadingSection } from '@saju/shared';
import { describe, expect, it } from 'vitest';
import { TEN_GOD_CONTENT, TWELVE_STAGE_CONTENT } from '../src/modules/interpretation/content/index.js';
import * as yearlyAreas from '../src/modules/interpretation/content/yearlyAreas.js';
import * as yearlyMonth from '../src/modules/interpretation/content/yearlyMonth.js';
import * as yearlyMonthDown from '../src/modules/interpretation/content/yearlyMonthDown.js';
import * as yearlyMonthUp from '../src/modules/interpretation/content/yearlyMonthUp.js';
import * as yearlyRelations from '../src/modules/interpretation/content/yearlyRelations.js';
import * as yearlyYear from '../src/modules/interpretation/content/yearlyYear.js';
import { buildSajuAnalysis, buildYearlyReport } from '../src/modules/interpretation/report.js';
import { yearlyFacts, type YearFacts } from '../src/modules/interpretation/yearlyFacts.js';

// ---------------------------------------------------------------------------
// 기준값
// ---------------------------------------------------------------------------
const LIMIT = {
  /** 분석서와 같은 문장 비율(설계 목표 평균 20%·최대 25%) */
  lifetimeAvg: 0.12,
  lifetimeMax: 0.14,
  /** 문단 앞머리를 떼고 견준 비율(설계 목표 평균 25%) */
  lifetimeLooseAvg: 0.13,
  /** 분석서에 없는 글(설계 목표 평균 7,500자) */
  freshAvg: 10_000,
  /** 분량 — 평균은 넘지 않게(AI 다듬기 비용과 읽는 부담), 모든 표본은 이 값 이상(설계 목표 9,000자) */
  charsAvgMax: 15_000,
  charsMin: 12_000,
  /** 사람 사이 같은 문장 비율 — 설계 목표값 그대로 */
  peopleAvg: 0.3,
  peopleMax: 0.5,
  /** 일주가 같은 두 사람 — 설계 목표(50%)를 넘는 것으로 알려진 경우라 따로 묶는다 */
  sameDayPillarMax: 0.55,
  /** 리포트 한 건의 조립 시간(ms) */
  buildMsAvg: 300,
} as const;

const CASES = [
  { year: 2027, now: new Date('2026-12-24T03:00:00Z') },
  { year: 2028, now: new Date('2027-10-02T03:00:00Z') },
] as const;
const NAME = '서윤';
const KEYS = ['total', 'yearNatal', 'daeunContext', 'quarters', 'timing', 'wealth', 'love', 'career', 'health', 'study', 'months', ...Array.from({ length: 12 }, (_, i) => `month-${i + 1}`)];
const AREA_KEYS = ['wealth', 'love', 'career', 'health', 'study'] as const;

// ---------------------------------------------------------------------------
// 표본
// ---------------------------------------------------------------------------
/** 결정적 의사난수(선형 합동) — 아래쪽 비트는 주기가 짧아 위쪽 비트를 쓴다(시각이 4의 배수로만 나오지 않게) */
function births(n: number, seed: number): BirthInput[] {
  let x = seed;
  const r = (m: number) => ((x = (x * 1103515245 + 12345) % 2147483648), Math.floor(x / 65536) % m);
  return Array.from({ length: n }, (_, i) => ({
    calendar: 'solar' as const,
    year: 1950 + r(70),
    month: 1 + r(12),
    day: 1 + r(28),
    hour: i % 5 === 0 ? null : r(24),
    minute: i % 5 === 0 ? null : r(60),
    gender: i % 2 ? ('male' as const) : ('female' as const),
  }));
}
/** 대운 시작 전의 어린 사주 12개(셋에 하나는 시간 모름)와 대운이 시작된 청소년 2개 */
function youngBirths(year: number): BirthInput[] {
  const infants = Array.from({ length: 12 }, (_, i) => ({
    calendar: 'solar' as const,
    year: year - 1 - (i % 3),
    month: 1 + ((i * 5) % 12),
    day: 1 + ((i * 7) % 28),
    hour: i % 3 === 0 ? null : (i * 5) % 24,
    minute: i % 3 === 0 ? null : 10,
    gender: i % 2 ? ('male' as const) : ('female' as const),
  }));
  const teens: BirthInput[] = [
    { calendar: 'solar', year: year - 15, month: 4, day: 9, hour: 7, minute: 20, gender: 'female' },
    { calendar: 'solar', year: year - 17, month: 10, day: 23, hour: null, minute: null, gender: 'male' },
  ];
  return [...infants, ...teens];
}
const GENERAL = births(40, 20261224);
/**
 * 일주가 같은 사람들 — 일반 표본 앞의 여섯 명에게서 60일의 배수만큼 떨어진 날에 태어난 사람(일진은 60일마다 되풀이된다).
 * 태어난 달과 해, 시각, 성별이 달라 원국의 나머지 글자는 다르다. 사람 사이 겹침이 가장 큰 경우를 재려고 둔다.
 */
const SAME_DAY: BirthInput[] = GENERAL.slice(0, 6).flatMap((b, i) =>
  [60 * (2 + i), 60 * (37 + 3 * i)].map((days, k): BirthInput => {
    const d = new Date(Date.UTC(b.year, b.month - 1, b.day) + days * 86_400_000);
    return { calendar: 'solar', year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: (5 + 7 * i + 9 * k) % 24, minute: 15, gender: b.gender === 'male' ? 'female' : 'male' };
  }),
);

// ---------------------------------------------------------------------------
// 글 모으기
// ---------------------------------------------------------------------------
/** 화면에 보이는 글 — basis 는 '사주로 보면'에 접혀 있으므로 뺀다(plain-report.test.ts 와 같은 범위) */
const visibleOf = (s: ReadingSection) => [s.title, s.summary, ...(s.keywords ?? []), ...(s.points ?? []).flatMap((p) => [p.label, p.text]), ...s.paragraphs, ...(s.tips ?? [])].filter(Boolean);
const visible = (secs: ReadingSection[]) => secs.flatMap(visibleOf);
const sentences = (lines: string[]) => lines.flatMap((l) => l.split(/(?<=[.!?…])\s+/)).map((x) => x.trim()).filter(Boolean);
/** 공백을 뺀 글자 수 */
const size = (t: string) => t.replace(/\s/g, '').length;
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const avg = (a: number[]) => sum(a) / a.length;
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
/** 문단 앞머리 — 분석서와 신년운세가 같은 문장에 다른 머리말을 붙인 경우를 잡는다 */
const stripLead = (s: string) => s.replace(/^(천간의 [가-힣]+로 보면, |지지의 [가-힣]+로 보면, |한편 )/, '');
/** 여러 겹으로 묶인 문안 상수에서 문자열만 꺼낸다(경로와 함께) */
function strings(v: unknown, at: string): { at: string; text: string }[] {
  if (typeof v === 'string') return [{ at, text: v }];
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => strings(x, `${at}.${k}`));
  return [];
}

interface Sample {
  birth: BirthInput;
  chart: SajuChart;
  facts: YearFacts;
  secs: ReadingSection[];
  lines: string[];
  sents: string[];
  sentSet: Set<string>;
  /** 같은 사람·같은 기준일의 평생 사주분석서에 보이는 문장 */
  life: Set<string>;
  /** 공백 뺀 전체 글자 수 */
  chars: number;
  /** 분석서에 글자 그대로 있는 문장의 글자 수 */
  same: number;
  /** 앞머리를 떼고 견주었을 때 같은 문장의 글자 수 */
  sameLoose: number;
  /** 섹션 key 별 겹침 글자 수(달 섹션은 'month-*' 로 묶음) */
  sameBySection: Record<string, number>;
  ms: number;
  hourKnown: boolean;
  minor: boolean;
  preDaeun: boolean;
  where: string;
}
const cache = new Map<number, Sample[]>();
/** 한 해의 표본 전체(앞 40개가 일반 표본, 그 뒤 12개가 일주를 맞춘 표본, 끝의 14개가 어린 사주) — 한 번만 만들어 여러 단언이 함께 쓴다 */
function samplesOf(year: number, now: Date): Sample[] {
  const hit = cache.get(year);
  if (hit) return hit;
  const out = [...GENERAL, ...SAME_DAY, ...youngBirths(year)].map((birth, i): Sample => {
    const chart = calculateSaju(birth);
    const t0 = performance.now();
    const secs = buildYearlyReport(chart, year, NAME);
    const ms = performance.now() - t0;
    const lifeSet = new Set(sentences(visible(buildSajuAnalysis(chart, now, NAME))));
    const lifeLoose = new Set([...lifeSet].map(stripLead));
    const lines = visible(secs);
    const sents = sentences(lines);
    const sameBySection: Record<string, number> = {};
    for (const s of secs) {
      const k = /^month-/.test(s.key) ? 'month-*' : s.key;
      sameBySection[k] = (sameBySection[k] ?? 0) + sum(sentences(visibleOf(s)).filter((x) => lifeSet.has(x)).map(size));
    }
    const facts = yearlyFacts(chart, year);
    return {
      birth,
      chart,
      facts,
      secs,
      lines,
      sents,
      sentSet: new Set(sents),
      life: lifeSet,
      chars: sum(sents.map(size)),
      same: sum(sents.filter((x) => lifeSet.has(x)).map(size)),
      sameLoose: sum(sents.filter((x) => lifeSet.has(x) || lifeLoose.has(stripLead(x))).map(size)),
      sameBySection,
      ms,
      hourKnown: chart.pillars.hour !== null,
      minor: year - chart.solarDate.year < 19,
      preDaeun: facts.daeun === null,
      where: `${year}년 #${i} ${JSON.stringify(birth)}`,
    };
  });
  cache.set(year, out);
  return out;
}
const sec = (s: Sample, key: string) => s.secs.find((x) => x.key === key)!;
const monthSecs = (s: Sample) => s.secs.filter((x) => /^month-\d+$/.test(x.key));

/** 섹션별 평균 겹침 글자 수 — 기준을 넘었을 때 어느 섹션이 겹치는지 보여 준다 */
function sectionReport(list: Sample[]): string {
  const keys = [...new Set(list.flatMap((s) => Object.keys(s.sameBySection)))];
  return `섹션별 분석서 겹침(평균 글자 수) ${keys.map((k) => `${k} ${Math.round(avg(list.map((s) => s.sameBySection[k] ?? 0)))}`).join(' · ')}`;
}

/** 한 사람의 문장 가운데 다른 사람의 리포트에도 있는 문장의 비율(글자 기준) */
function shared(a: Sample, b: Sample): number {
  return sum(a.sents.filter((x) => b.sentSet.has(x)).map(size)) / a.chars;
}
/** 조립기가 나이에 따라 뒤로 미루는 장면의 낱말(yearlyReport.ts 의 ADULT_TIP·WORK_TIP) — 목록이 바뀌어도 어긋나지 않게 원본에서 읽는다 */
function sceneRegex(name: 'ADULT_TIP' | 'WORK_TIP'): RegExp {
  const src = fs.readFileSync(path.resolve(__dirname, '../src/modules/interpretation/yearlyReport.ts'), 'utf8');
  const m = new RegExp(`const ${name} =\\s*/(.+)/;`).exec(src);
  if (!m) throw new Error(`yearlyReport.ts 에서 ${name} 을 찾지 못했어요.`);
  return new RegExp(m[1]!);
}
const dayPillar = (c: SajuChart) => `${c.pillars.day.stem.hangul}${c.pillars.day.branch.hangul}`;

// ---------------------------------------------------------------------------
// 깨진 글 검사
// ---------------------------------------------------------------------------
const BROKEN = /undefined|NaN|null(?![가-힣])|\[object|\$\{|\{[A-Za-z]+[:}]|\s{2,}|\.\.|,,|\s[,.]|님님|이\(가\)|을\(를\)|은\(는\)|과\(와\)/;
const batchim = (ch: string) => (ch.charCodeAt(0) - 0xac00) % 28 > 0;
/** 받침에 맞지 않는 조사 — plain-report.test.ts 의 검사에 간지 글자 뒤의 은/는·이/가·과/와를 더했다 */
function josaErrors(line: string): string[] {
  const out: string[] = [];
  for (const m of line.matchAll(/([가-힣])(를|와|예요|을|이에요)(?=[\s.,!?'"·)]|$)/g)) {
    const [, prev, p] = m as unknown as [string, string, string];
    const wrong = (p === '를' || p === '와' || p === '예요') === batchim(prev);
    if (wrong && !/(가을|마을|고을|노을)$/.test(line.slice(0, m.index! + 2))) out.push(`${prev}${p}`);
  }
  for (const m of line.matchAll(/(?:천간|지지|[연월일시][간지]) ([갑을병정무기경신임계자축인묘진사오미유술해])(은|는|이|가|과|와)(?=\s)/g)) {
    const [, prev, p] = m as unknown as [string, string, string];
    if ((p === '은' || p === '이' || p === '과') !== batchim(prev)) out.push(`글자 ${prev}${p}`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 해마다 같은 기준
// ---------------------------------------------------------------------------
/** 표본 전체를 도는 단언은 어긋난 곳만 모아 한 번에 견준다(표본마다 expect 를 부르면 수만 번이 되어 느리다) */
function collector() {
  const list: string[] = [];
  return { list, bad: (wrong: boolean, message: () => string) => void (wrong && list.length < 12 && list.push(message())) };
}

describe.each(CASES)('신년운세 리포트 $year년', ({ year, now }) => {
  const all = () => samplesOf(year, now);
  const general = () => all().slice(0, GENERAL.length);

  it('표본에 시간 모름·미성년·대운 시작 전·일주가 같은 사주가 들어 있다', () => {
    const list = all();
    expect(list).toHaveLength(GENERAL.length + SAME_DAY.length + 14);
    expect(list.filter((s) => !s.hourKnown).length).toBeGreaterThanOrEqual(12);
    expect(list.filter((s) => s.preDaeun).length).toBeGreaterThanOrEqual(3);
    expect(list.filter((s) => s.preDaeun && !s.hourKnown).length).toBeGreaterThanOrEqual(1);
    expect(list.filter((s) => s.minor && !s.preDaeun).length).toBeGreaterThanOrEqual(2);
    expect(list.filter((s) => !s.minor).length).toBeGreaterThanOrEqual(35);
  });

  it('섹션 23개가 정해진 key 와 순서로 나오고, 제목·요약·본문·근거가 비지 않는다', () => {
    const { list, bad } = collector();
    for (const s of all()) {
      bad(s.secs.map((x) => x.key).join() !== KEYS.join(), () => `key 순서 ${s.where} — ${s.secs.map((x) => x.key).join()}`);
      for (const x of s.secs) {
        const empty = !x.title.trim() || !x.summary.trim() || !x.basis?.trim() || !x.paragraphs.length || x.paragraphs.some((p) => p.trim().length <= 5);
        bad(empty, () => `빈 칸 ${s.where} ${x.key}`);
        // 잠금 표시는 무료 화면(buildYearlyFortune)의 것이다 — 리포트 본문에는 붙지 않는다
        bad(Boolean(x.locked), () => `잠금 표시 ${s.where} ${x.key}`);
      }
      bad(sec(s, 'total').title !== `${year}년 한눈에 보기` || sec(s, 'months').title !== `${year}년 열두 달의 흐름`, () => `제목의 연도 ${s.where}`);
      bad((sec(s, 'total').points?.length ?? 0) < 5, () => `한눈에 보기 ${s.where}`);
    }
    expect(list).toEqual([]);
  });

  it('분석서와 글자 그대로 같은 문장이 적다 — 평균·최대·앞머리를 뗀 비율, 분석서에 없는 글의 분량', () => {
    const list = general();
    const ratio = list.map((s) => s.same / s.chars);
    const loose = list.map((s) => s.sameLoose / s.chars);
    const fresh = list.map((s) => s.chars - s.same);
    const worst = list[ratio.indexOf(Math.max(...ratio))]!;
    const detail = `${sectionReport(list)} / 가장 많이 겹친 표본 ${worst.where} ${JSON.stringify(worst.sameBySection)}`;
    console.info(
      `[신년운세 ${year}] 분석서와 같은 문장 비율 평균 ${pct(avg(ratio))} · 최대 ${pct(Math.max(...ratio))} · 앞머리 떼고 평균 ${pct(avg(loose))} · 최대 ${pct(Math.max(...loose))} | 분석서에 없는 글 평균 ${Math.round(avg(fresh))}자 · 최소 ${Math.min(...fresh)}자 | ${sectionReport(list)}`,
    );
    expect(avg(ratio), detail).toBeLessThanOrEqual(LIMIT.lifetimeAvg);
    expect(Math.max(...ratio), detail).toBeLessThanOrEqual(LIMIT.lifetimeMax);
    expect(avg(loose), detail).toBeLessThanOrEqual(LIMIT.lifetimeLooseAvg);
    expect(avg(fresh), detail).toBeGreaterThanOrEqual(LIMIT.freshAvg);
  });

  it('분량 — 평균은 1만 5천 자를 넘지 않고, 어느 표본도 1만 2천 자 아래로 내려가지 않는다', () => {
    const chars = general().map((s) => s.chars);
    const every = all().map((s) => s.chars);
    console.info(`[신년운세 ${year}] 분량(공백 제외) 평균 ${Math.round(avg(chars))}자 · 최소 ${Math.min(...chars)}자 · 최대 ${Math.max(...chars)}자 | 어린 사주 등을 더한 ${every.length}건의 최소 ${Math.min(...every)}자 · 최대 ${Math.max(...every)}자`);
    expect(avg(chars)).toBeLessThanOrEqual(LIMIT.charsAvgMax);
    expect(Math.min(...every)).toBeGreaterThanOrEqual(LIMIT.charsMin);
  });

  it('두 사람의 리포트가 같은 문장을 나눠 쓰는 비율 — 평균 30% 이하, 이웃한 쌍과 일간이 다른 쌍은 최대 50% 이하', () => {
    const list = general();
    const neighbor: number[] = [];
    const everyPair: number[] = [];
    const otherStem: number[] = [];
    const sameStem: number[] = [];
    let top = { r: 0, a: '', b: '' };
    list.forEach((a, i) =>
      list.forEach((b, j) => {
        if (i === j) return;
        const r = shared(a, b);
        everyPair.push(r);
        if (j === i + 1) neighbor.push(r);
        if (a.chart.dayMaster.index !== b.chart.dayMaster.index) otherStem.push(r);
        else if (dayPillar(a.chart) !== dayPillar(b.chart)) sameStem.push(r);
        if (r > top.r) top = { r, a: a.where, b: b.where };
      }),
    );
    // 일주가 같은 쌍은 일반 표본에 몇 쌍 없어, 일부러 일주를 맞춘 표본(SAME_DAY)을 더해 잰다
    const samePillar: number[] = [];
    let topSame = { r: 0, a: '', b: '' };
    const pool = all().slice(0, GENERAL.length + SAME_DAY.length);
    pool.forEach((a, i) =>
      pool.forEach((b, j) => {
        if (i === j || dayPillar(a.chart) !== dayPillar(b.chart)) return;
        const r = shared(a, b);
        samePillar.push(r);
        if (r > topSame.r) topSame = { r, a: a.where, b: b.where };
      }),
    );
    const line = (name: string, v: number[]) => `${name} ${v.length}쌍 평균 ${pct(avg(v))} · 최대 ${pct(Math.max(...v))}`;
    console.info(
      `[신년운세 ${year}] 사람 사이 같은 문장 비율 — ${line('모든 쌍', everyPair)} | ${line('이웃한 쌍', neighbor)} | ${line('일간이 다른 쌍', otherStem)} | ${line('일간만 같은 쌍', sameStem)} | ${line('일주가 같은 쌍(표본 추가)', samePillar)}`,
    );
    const detail = `가장 많이 겹친 쌍 ${pct(top.r)}: ${top.a} ↔ ${top.b}`;
    expect(avg(everyPair), detail).toBeLessThanOrEqual(LIMIT.peopleAvg);
    expect(avg(neighbor), detail).toBeLessThanOrEqual(LIMIT.peopleAvg);
    expect(Math.max(...neighbor), detail).toBeLessThanOrEqual(LIMIT.peopleMax);
    expect(Math.max(...otherStem), detail).toBeLessThanOrEqual(LIMIT.peopleMax);
    // 일주가 같으면 달마다의 십성·12운성이 모두 같아 겹침이 크다. 설계 목표(50%)를 넘는 쌍이 있어 따로 묶고, 여기서 더 늘지 않게 한다
    expect(samePillar.length).toBeGreaterThanOrEqual(2 * SAME_DAY.length);
    expect(Math.max(...samePillar), `일주가 같은 쌍 ${pct(topSame.r)}: ${topSame.a} ↔ ${topSame.b}`).toBeLessThanOrEqual(LIMIT.sameDayPillarMax);
  });

  it('한 권 안에서 같은 문장이 되풀이되지 않고, 깨진 이음새·조사 오류·채워지지 않은 자리표시가 없다', () => {
    const { list, bad } = collector();
    for (const s of all()) {
      for (const line of s.lines) {
        bad(BROKEN.test(line), () => `깨진 이음새 ${s.where} — ${line}`);
        bad(/\{[A-Za-z]+\}/.test(line), () => `자리표시 ${s.where} — ${line}`);
        bad(/[一-鿿]/.test(line.replace(/\([一-鿿·]+\)/g, '')), () => `한자 ${s.where} — ${line}`);
        bad(/당신|—/.test(line), () => `금지 표현 ${s.where} — ${line}`);
        // 점수·순위는 한 해 안에서 견준 상대값이고, 시간 모름 사주는 자리가 셋이다
        bad(/가장 좋은 때|최고의|반드시|네 자리|네 기둥/.test(line), () => `절대적인 표현·틀릴 수 있는 개수 ${s.where} — ${line}`);
        const jo = josaErrors(line);
        bad(jo.length > 0, () => `조사 ${jo.join(',')} ${s.where} — ${line}`);
      }
      const seen = new Set<string>();
      for (const x of s.sents) {
        bad(x.length > 12 && seen.has(x), () => `반복 ${s.where} — ${x}`);
        seen.add(x);
      }
    }
    expect(list).toEqual([]);
  });

  it('점수가 50점 미만인 분야에는 좋은 해의 문안(TEN_GOD_CONTENT 의 inLuck)을 쓰지 않는다', () => {
    const { list, bad } = collector();
    let low = 0;
    for (const key of ['wealth', 'love', 'career', 'health'] as const) {
      const positive = new Set(Object.values(TEN_GOD_CONTENT).flatMap((t) => sentences([t.inLuck[key]])));
      for (const s of all()) {
        const x = sec(s, key);
        if (x.score === undefined || x.score >= 50) continue;
        low++;
        for (const sentence of sentences(x.paragraphs)) bad(positive.has(sentence) || positive.has(stripLead(sentence)), () => `${s.where} ${key}(${x.score}점) — ${sentence}`);
      }
    }
    expect(list).toEqual([]);
    // 낮은 점수의 분야가 표본에 충분히 있어야 이 단언이 뜻이 있다
    expect(low).toBeGreaterThan(40);
  });

  it('12운성의 성격 풀이 문장(TWELVE_STAGE_CONTENT 의 meaning)을 싣지 않는다', () => {
    const meaning = new Set(Object.values(TWELVE_STAGE_CONTENT).flatMap((x) => sentences([x.meaning])));
    const { list, bad } = collector();
    for (const s of all()) for (const x of s.sents) bad(meaning.has(x), () => `${s.where} — ${x}`);
    expect(list).toEqual([]);
  });

  it('분야 섹션 다섯 개는 점수와 열두 달 점수 줄을 갖는다', () => {
    const { list, bad } = collector();
    for (const s of all()) {
      for (const key of AREA_KEYS) {
        const x = sec(s, key);
        bad(x.score !== s.facts.ev.scores[key], () => `${s.where} ${key} 점수`);
        const series = x.paragraphs.find((p) => /점수\(달달사주 기준\): /.test(p)) ?? '';
        const shown = (series.match(/\d+점/g) ?? []).map((v) => Number(v.slice(0, -1)));
        bad(shown.join() !== s.facts.area[key].series.join(), () => `${s.where} ${key} 달 점수 줄 — ${series}`);
      }
    }
    expect(list).toEqual([]);
  });

  it('열두 달 섹션 — 첫 문장이 달마다 다르고, 목록 네 줄(해 볼 일·미룰 일·좋은 날 3개·여유를 둘 날 2개)의 날짜가 그달 안에 있다', () => {
    const DATE = /(다음 해 )?(\d+)월 (\d+)일\([월화수목금토일]\)/g;
    const TIP_AREA = '(재물|애정|일·사업|건강|학업·자기계발)';
    const { list, bad } = collector();
    for (const s of all()) {
      const months = monthSecs(s);
      bad(months.length !== 12, () => `달 섹션 수 ${s.where}`);
      const heads = months.map((m) => sentences([m.paragraphs[0]!]));
      // 첫 문장(날짜 범위·간지·십성·순위)과 그 뒤의 조합 풀이 문장이 열두 달 모두 다르다
      bad(new Set(heads.map((h) => h[0])).size !== 12, () => `첫 문장이 같은 달 ${s.where}`);
      bad(new Set(heads.map((h) => h[1])).size !== 12, () => `둘째 문장이 같은 달 ${s.where}`);
      months.forEach((m, k) => {
        const f = s.facts.months[k]!;
        const at = `${s.where} ${m.key}`;
        bad(m.score !== f.ev.scores.total || !m.paragraphs[0]!.includes(`총운 ${f.ev.scores.total}점은`), () => `점수 ${at}`);
        const [up = '', down = '', good = '', careful = ''] = m.tips ?? [];
        bad(m.tips?.length !== 4, () => `목록 줄 수 ${at} — ${JSON.stringify(m.tips)}`);
        bad(!new RegExp(`^해 볼 일\\(${TIP_AREA}\\): .{10,}`).test(up), () => `해 볼 일 ${at} — ${up}`);
        bad(!new RegExp(`^미룰 일\\(${TIP_AREA}\\): .{10,}`).test(down), () => `미룰 일 ${at} — ${down}`);
        bad(!good.startsWith('흐름이 좋은 날(달달사주 기준): '), () => `좋은 날 ${at} — ${good}`);
        bad(!careful.startsWith('여유를 둘 날: '), () => `여유를 둘 날 ${at} — ${careful}`);
        // 날짜는 계산기가 고른 날 그대로이고, 그달의 시작일부터 마지막 날 사이에 있다
        const ord = (d: { month: number; day: number }) => ((d.month - f.firstDay.month + 12) % 12) * 31 + d.day;
        const labelYear = k === 11 ? year + 1 : year;
        for (const [tip, picks, n] of [
          [good, f.goodDays, 3],
          [careful, f.carefulDays, 2],
        ] as const) {
          const found = [...tip.matchAll(DATE)];
          bad(found.length !== n || picks.length !== n, () => `날짜 수 ${at} — ${tip}`);
          found.forEach((hit, idx) => {
            const pick = picks[idx];
            if (!pick) return;
            bad(Number(hit[2]) !== pick.month || Number(hit[3]) !== pick.day, () => `계산기와 다른 날짜 ${at} — ${hit[0]}`);
            bad(ord(pick) < ord(f.firstDay) || ord(pick) > ord(f.lastDay), () => `그달 밖의 날짜 ${at} — ${hit[0]}`);
            // 섹션이 말하는 해보다 뒤의 날짜에는 '다음 해'를 붙인다
            bad(Boolean(hit[1]) !== pick.year > labelYear, () => `'다음 해' 표시 ${at} — ${hit[0]}`);
          });
        }
        // 12월 섹션은 다음 해 1월 초까지 이어지므로 날짜 범위에 '다음 해'를 밝힌다. 다른 달에는 붙지 않는다
        const range = m.paragraphs[0]!.slice(0, m.paragraphs[0]!.indexOf(')은 '));
        bad(k === 10 ? !/^12월\(12월 \d+일~다음 해 1월 \d+일$/.test(range) : range.includes('다음 해'), () => `날짜 범위 ${at} — ${range}`);
      });
      bad(!months[11]?.title.startsWith(`${year + 1}년 1월 · `) || !months[0]?.title.startsWith('2월 · '), () => `달 제목 ${s.where}`);
    }
    expect(list).toEqual([]);
  });

  it('같은 달에 서로 엇갈리는 할 일이 함께 나오지 않고, 변형을 다 써서 나오는 대체 문장이 없다', () => {
    const conflicts: [string, string][] = [
      [yearlyMonthUp.MONTH_AREA_UP.love.식상[1]!, yearlyMonthDown.MONTH_AREA_DOWN.health.식상[1]!],
      [yearlyMonthUp.MONTH_AREA_UP.wealth.식상[1]!, yearlyMonthDown.MONTH_AREA_DOWN.career.재성[1]!],
    ];
    const { list, bad } = collector();
    for (const s of all()) {
      for (const m of monthSecs(s)) {
        for (const [up, down] of conflicts) bad(Boolean(m.tips?.[0]?.endsWith(up) && m.tips[1]?.endsWith(down)), () => `엇갈리는 할 일 ${s.where} ${m.key}`);
        // 자리 문안(POSITION_RELATION)과 달 조합 문안(MONTH_PAIR)의 변형이 모자라면 나오는 문장 — 나오면 변형 수를 늘려야 한다
        for (const p of m.paragraphs) bad(/에 다시 나타나요\.|그때의 풀이를 .* 다시 읽으면 됩니다\./.test(p), () => `대체 문장 ${s.where} ${m.key} — ${p}`);
      }
    }
    expect(list).toEqual([]);
  });

  it('태어난 시간을 모르는 사주 — 시주를 말하지 않고, 시주를 빼고 봤다고 알린다', () => {
    const ALLOWED = /태어난 시간을 몰라 시주는 빼고 (봤어요|셈)|시주 제외/g;
    const { list, bad } = collector();
    for (const s of all()) {
      const head = sec(s, 'yearNatal').paragraphs[0]!;
      if (s.hourKnown) {
        bad(!head.includes('연주·월주·일주·시주') || s.lines.some((l) => l.includes('태어난 시간을 몰라')), () => `시간을 아는 사주 ${s.where} — ${head}`);
        continue;
      }
      bad(!head.includes('태어난 시간을 몰라 시주는 빼고 봤어요') || !head.includes('연주·월주·일주로'), () => `안내 없음 ${s.where} — ${head}`);
      for (const line of [...s.lines, ...s.secs.map((x) => x.basis ?? '')]) {
        const rest = line.replace(ALLOWED, '');
        const mentions = /(?<![가-힣])(시주|시지)(?=[와과에의는을를이가·,.)\s]|$)/.test(rest) || /(?<![가-힣])시간 [갑을병정무기경신임계][과와] |연·월·일·시|연간·월간·일간·시간/.test(rest);
        bad(mentions, () => `시주 언급 ${s.where} — ${line}`);
      }
    }
    expect(list).toEqual([]);
  });

  it('대운이 시작되기 전의 사주 — 오류 없이 첫 대운이 시작하는 해를 알린다', () => {
    const { list, bad } = collector();
    for (const s of all()) {
      const d = sec(s, 'daeunContext');
      if (!s.preDaeun) {
        bad(!/^\d+~\d+세 [가-힣]{2} 대운 안의 한 해예요$/.test(d.summary) || !d.paragraphs[0]!.includes(`${year}년은`), () => `대운 안의 해 ${s.where} — ${d.summary}`);
        continue;
      }
      const first = s.chart.daeun.periods[0]!;
      bad(d.summary !== '첫 대운이 시작되기 전의 한 해예요', () => `요약 ${s.where} — ${d.summary}`);
      bad(!d.paragraphs.join(' ').includes(`첫 대운은 ${first.startAge}세가 되는 ${first.startYear}년에 ${first.ganzhi.hangul} 대운으로 시작해요.`), () => `첫 대운 안내 ${s.where} — ${d.paragraphs.join(' ')}`);
      // 대운 시작 전은 모두 어린 나이라 읽는 법 안내가 함께 붙는다
      bad(first.startYear <= year || !s.minor, () => `대운 시작 전인데 ${s.where}`);
    }
    expect(list).toEqual([]);
  });

  it('성인이 되기 전의 나이(만 19세 미만) — 바꾸어 읽는 법을 한눈에 보기의 둘째 문단에 붙이고, 할 일에 직장·금융 장면을 쓰지 않는다', () => {
    const skip = sceneRegex('ADULT_TIP');
    const { list, bad } = collector();
    let minors = 0;
    for (const s of all()) {
      const paragraphs = sec(s, 'total').paragraphs;
      const guide = paragraphs.filter((p) => p.startsWith('성인이 되기 전의 나이에 해당하는 사주예요.'));
      bad(guide.length !== (s.minor ? 1 : 0), () => `읽는 법 안내 ${guide.length}개 ${s.where}`);
      if (!s.minor) continue;
      minors++;
      bad(paragraphs[1] !== guide[0], () => `안내의 자리 ${s.where} — ${paragraphs[1]}`);
      for (const m of monthSecs(s)) for (const tip of (m.tips ?? []).slice(0, 2)) bad(skip.test(tip.replace(/^[^:]+: /, '')), () => `성인의 장면 ${s.where} ${m.key} — ${tip}`);
    }
    expect(list).toEqual([]);
    expect(minors).toBeGreaterThanOrEqual(14);
  });

  it('일터를 떠났을 수 있는 나이(만 65세 이상) — 바꾸어 읽는 법을 한눈에 보기의 둘째 문단에 붙이고, 할 일에 직장·시험 장면을 쓰지 않는다', () => {
    const skip = sceneRegex('WORK_TIP');
    const HEAD = '이 리포트의 분야 풀이와 달마다의 할 일은 일터에 다니는 성인의 생활을 기준으로 쓴 글이에요.';
    const { list, bad } = collector();
    let seniors = 0;
    for (const s of all()) {
      const senior = year - s.chart.solarDate.year >= 65;
      const paragraphs = sec(s, 'total').paragraphs;
      const guide = paragraphs.filter((p) => p.startsWith(HEAD));
      bad(guide.length !== (senior ? 1 : 0), () => `읽는 법 안내 ${guide.length}개 ${s.where}`);
      if (!senior) continue;
      seniors++;
      bad(paragraphs[1] !== guide[0], () => `안내의 자리 ${s.where} — ${paragraphs[1]}`);
      for (const m of monthSecs(s)) for (const tip of (m.tips ?? []).slice(0, 2)) bad(skip.test(tip.replace(/^[^:]+: /, '')), () => `일터의 장면 ${s.where} ${m.key} — ${tip}`);
    }
    expect(list).toEqual([]);
    expect(seniors).toBeGreaterThanOrEqual(5);
  });

  it('한 섹션 안에서 같은 자리의 뜻풀이(\'일주는 … 자리여서,\')를 두 번 하지 않는다', () => {
    const { list, bad } = collector();
    let explained = 0;
    for (const s of all()) {
      for (const x of s.secs) {
        const count: Record<string, number> = {};
        for (const hit of x.paragraphs.join(' ').matchAll(/([연월일시])주는 [^.]*?자리여서,/g)) count[hit[1]!] = (count[hit[1]!] ?? 0) + 1;
        explained += Object.keys(count).length;
        for (const [pos, n] of Object.entries(count)) bad(n > 1, () => `${pos}주 뜻풀이 ${n}번 ${s.where} ${x.key}`);
      }
    }
    expect(list).toEqual([]);
    // 뜻풀이가 실제로 나오는 표본이어야 이 단언이 뜻이 있다
    expect(explained).toBeGreaterThan(100);
  });

  it('같은 입력이면 같은 본문이 나오고, 이름이 없으면 이름을 부르지 않는다', () => {
    for (const s of all().filter((_, i) => i % 8 === 0)) {
      expect(buildYearlyReport(s.chart, year, NAME), s.where).toEqual(s.secs);
      const anonymous = buildYearlyReport(s.chart, year, null);
      expect(anonymous.map((x) => x.key), s.where).toEqual(KEYS);
      expect(visible(anonymous).filter((line) => /님(은|이|의|에게|도|을|과)/.test(line)), s.where).toEqual([]);
      expect(s.lines.some((line) => line.includes(`${NAME}님`)), s.where).toBe(true);
    }
  });

  it(`리포트 한 건을 만드는 시간이 평균 ${LIMIT.buildMsAvg}ms 이하다`, () => {
    const ms = all().map((s) => s.ms);
    console.info(`[신년운세 ${year}] 조립 시간 평균 ${avg(ms).toFixed(1)}ms · 최대 ${Math.max(...ms).toFixed(1)}ms (${ms.length}건)`);
    expect(avg(ms)).toBeLessThanOrEqual(LIMIT.buildMsAvg);
  });
});

// ---------------------------------------------------------------------------
// 문안 상수의 형식
// ---------------------------------------------------------------------------
describe('신년운세 전용 문안의 형식', () => {
  const FILES = { yearlyAreas, yearlyMonth, yearlyMonthUp, yearlyMonthDown, yearlyRelations, yearlyYear };
  const everything = Object.entries(FILES).flatMap(([file, mod]) => strings(mod, file));
  const GROUPS = ['비겁', '식상', '재성', '관성', '인성'];
  const TEN_GODS = ['비견', '겁재', '식신', '상관', '편재', '정재', '편관', '정관', '편인', '정인'];
  const STAGES = ['장생', '목욕', '관대', '건록', '제왕', '쇠', '병', '사', '묘', '절', '태', '양'];
  const AREAS = ['wealth', 'love', 'career', 'health', 'study'];
  const keys = (v: object) => Object.keys(v).sort();
  const sorted = (v: string[]) => [...v].sort();
  const tokens = (t: string) => (t.match(/\{[^}]*\}/g) ?? []).sort();
  /** 완성된 문장으로 끝나는가 — '~요.' 또는 '~다.' */
  const closes = (t: string) => /[요다]\.$/.test(t);
  const count = (t: string) => sentences([t]).length;

  it('모든 문안 — 한자·엠대시·당신·느낌표·말줄임표·겹친 공백이 없고, 자리표시는 정해진 네 가지뿐이며, 같은 문안·같은 문장이 두 번 없다', () => {
    expect(everything.length).toBeGreaterThanOrEqual(687);
    for (const { at, text } of everything) {
      expect(text, at).not.toMatch(/[一-鿿]|—|당신|!|…|\s{2,}|\.\.|^\s|\s$/);
      expect(text.trim(), at).not.toBe('');
      for (const tk of tokens(text)) expect(['{when}', '{months}', '{prev}', '{cur}'], `${at} ${tk}`).toContain(tk);
    }
    const texts = everything.map((x) => x.text);
    expect(texts.length - new Set(texts).size).toBe(0);
    // 여섯 파일을 통틀어 12자 넘는 같은 문장이 없다(한 권에 함께 실리면 되풀이가 된다)
    const seen = new Map<string, string>();
    const twice: string[] = [];
    for (const { at, text } of everything) {
      for (const x of sentences([text])) {
        if (x.length <= 12) continue;
        if (seen.has(x)) twice.push(`${seen.get(x)} = ${at}: ${x}`);
        seen.set(x, at);
      }
    }
    expect(twice).toEqual([]);
  });

  it('POSITION_RELATION — 자리 넷 × 관계 다섯, 조합마다 변형 3~8개, {when} 한 번, 두 문장, 자리의 뜻을 말하는 변형이 하나 이상', () => {
    const P = yearlyRelations.POSITION_RELATION;
    expect(keys(P)).toEqual(['day', 'hour', 'month', 'year']);
    let total = 0;
    for (const [pos, byKind] of Object.entries(P)) {
      expect(keys(byKind), pos).toEqual(['clash', 'drift', 'pull', 'sore', 'tense']);
      for (const [kind, list] of Object.entries(byKind)) {
        const at = `${pos}.${kind}`;
        expect(list.length, at).toBeGreaterThanOrEqual(3);
        expect(list.length, at).toBeLessThanOrEqual(8);
        total += list.length;
        for (const text of list) {
          expect(tokens(text), `${at} ${text}`).toEqual(['{when}']);
          expect(count(text), `${at} ${text}`).toBe(2);
          expect(closes(text), `${at} ${text}`).toBe(true);
          expect(text.length, `${at} ${text}`).toBeGreaterThanOrEqual(70);
          expect(text.length, `${at} ${text}`).toBeLessThanOrEqual(125);
        }
        // 그 자리가 한 권에서 처음 나올 때 쓰는 변형('일주는 … 자리여서,')
        expect(list.filter((text) => /^[연월일시]주는 [^.]*?자리여서,/.test(text)).length, at).toBeGreaterThanOrEqual(1);
      }
    }
    // 변형의 수는 한 권에 같은 (자리, 관계)가 나오는 횟수의 최댓값에 맞춘 것이다 — 줄이면 대체 문장이 나온다
    expect(total).toBeGreaterThanOrEqual(95);
    expect(tokens(yearlyRelations.NO_RELATION)).toEqual(['{when}']);
    expect(tokens(yearlyRelations.RELATION_CAVEAT)).toEqual([]);
    expect(yearlyRelations.NO_RELATION).not.toMatch(/네 자리/);
  });

  it('MONTH_PAIR·MONTH_PAIR_AGAIN·MONTH_STAGE — 무리 5×5와 12운성 12단계, 높은 쪽·낮은 쪽마다 변형 3개', () => {
    expect(keys(yearlyMonth.MONTH_PAIR)).toEqual(sorted(GROUPS));
    for (const [a, row] of Object.entries(yearlyMonth.MONTH_PAIR)) {
      expect(keys(row), a).toEqual(sorted(GROUPS));
      for (const [b, cell] of Object.entries(row)) {
        expect(keys(cell), `${a}.${b}`).toEqual(['high', 'low']);
        for (const tone of ['high', 'low'] as const) {
          expect(cell[tone], `${a}.${b}.${tone}`).toHaveLength(3);
          for (const text of cell[tone]) {
            expect(tokens(text), text).toEqual([]);
            expect(closes(text), text).toBe(true);
            expect(count(text), text).toBeLessThanOrEqual(2);
            expect(text.length, text).toBeGreaterThanOrEqual(60);
            expect(text.length, text).toBeLessThanOrEqual(120);
          }
        }
      }
    }
    expect(keys(yearlyMonth.MONTH_PAIR_AGAIN)).toEqual(sorted(GROUPS));
    for (const [g, cell] of Object.entries(yearlyMonth.MONTH_PAIR_AGAIN)) {
      expect(keys(cell), g).toEqual(['high', 'low']);
      for (const text of Object.values(cell)) {
        expect(tokens(text), text).toEqual([]);
        expect(closes(text), text).toBe(true);
      }
    }
    expect(keys(yearlyMonth.MONTH_STAGE)).toEqual(sorted(STAGES));
    for (const [stage, cell] of Object.entries(yearlyMonth.MONTH_STAGE)) {
      expect(keys(cell), stage).toEqual(['high', 'low']);
      for (const tone of ['high', 'low'] as const) {
        expect(cell[tone], `${stage}.${tone}`).toHaveLength(3);
        for (const text of cell[tone]) {
          expect(tokens(text), text).toEqual([]);
          expect(closes(text), text).toBe(true);
          expect(count(text), text).toBe(2);
          expect(text.length, text).toBeGreaterThanOrEqual(55);
          expect(text.length, text).toBeLessThanOrEqual(105);
        }
      }
    }
  });

  it('MONTH_AREA_UP·MONTH_AREA_DOWN — 분야 5 × 무리 5 × 변형 3, 머리말 없는 한 문장', () => {
    for (const [name, table] of [
      ['MONTH_AREA_UP', yearlyMonthUp.MONTH_AREA_UP],
      ['MONTH_AREA_DOWN', yearlyMonthDown.MONTH_AREA_DOWN],
    ] as const) {
      expect(keys(table), name).toEqual(sorted(AREAS));
      for (const [area, row] of Object.entries(table)) {
        expect(keys(row), `${name}.${area}`).toEqual(sorted(GROUPS));
        for (const [g, list] of Object.entries(row)) {
          expect(list, `${name}.${area}.${g}`).toHaveLength(3);
          for (const text of list) {
            expect(tokens(text), text).toEqual([]);
            expect(count(text), text).toBe(1);
            expect(text, text).toMatch(/요\.$/);
            // 조립기가 '해 볼 일(재물): ' 같은 머리말을 붙인다
            expect(text, text).not.toMatch(/^(해 볼 일|미룰 일)|:/);
            expect(text.length, text).toBeGreaterThanOrEqual(25);
            expect(text.length, text).toBeLessThanOrEqual(60);
          }
        }
      }
    }
  });

  it('분야 문안(yearlyAreas.ts) — 달 목록이 들어갈 자리와 키', () => {
    const A = yearlyAreas;
    for (const [name, table] of [
      ['AREA_HIGH', A.AREA_HIGH],
      ['AREA_LOW', A.AREA_LOW],
      ['AREA_AHEAD', A.AREA_AHEAD],
    ] as const) {
      expect(keys(table), name).toEqual(sorted(AREAS));
      for (const text of Object.values(table)) {
        expect(tokens(text), `${name} ${text}`).toEqual(['{months}']);
        expect(closes(text), `${name} ${text}`).toBe(true);
      }
    }
    // 일 분야의 낮은 달 문단은 높은 달 문단 바로 뒤에 놓인다는 전제로 쓴 문장이다(조립기 AREA_ORDER)
    expect(keys(A.AREA_LINK)).toEqual(sorted(AREAS));
    for (const [area, cell] of Object.entries(A.AREA_LINK)) {
      expect(tokens(cell.some), `AREA_LINK.${area}.some`).toEqual(['{months}']);
      expect(tokens(cell.none), `AREA_LINK.${area}.none`).toEqual([]);
      expect(closes(cell.some) && closes(cell.none), area).toBe(true);
    }
    for (const [name, table] of [
      ['AREA_PUSH', A.AREA_PUSH],
      ['AREA_HOLD', A.AREA_HOLD],
    ] as const) {
      expect(keys(table), name).toEqual(sorted(AREAS));
      for (const list of Object.values(table)) {
        expect(list, name).toHaveLength(3);
        for (const text of list) {
          expect(tokens(text), text).toEqual([]);
          expect(count(text), text).toBe(1);
          expect(closes(text), text).toBe(true);
        }
      }
    }
    expect(keys(A.AREA_NATAL)).toEqual(sorted(AREAS));
    for (const k of ['wealth', 'career', 'study'] as const) expect(keys(A.AREA_NATAL[k]), k).toEqual(['absent', 'many', 'some']);
    expect(keys(A.AREA_NATAL.love)).toEqual(sorted(GROUPS));
    expect(keys(A.AREA_NATAL.health)).toEqual(['even', 'strong', 'weak']);
    expect(keys(A.IN_LUCK_LOW)).toEqual(sorted(TEN_GODS));
    for (const [tg, cell] of Object.entries(A.IN_LUCK_LOW)) {
      expect(keys(cell), tg).toEqual(['career', 'health', 'love', 'wealth']);
      for (const text of Object.values(cell)) expect(closes(text) && tokens(text).length === 0, text).toBe(true);
    }
    expect(keys(A.STUDY_IN_LUCK)).toEqual(sorted(TEN_GODS));
    for (const [tg, cell] of Object.entries(A.STUDY_IN_LUCK)) {
      expect(keys(cell), tg).toEqual(['high', 'low']);
      for (const text of Object.values(cell)) expect(closes(text) && tokens(text).length === 0, text).toBe(true);
    }
    // 요약 줄은 마침표 없이 끝난다(다른 분야의 요약 YEAR_AREA_SUMMARY 와 같은 모양)
    expect(keys(A.STUDY_YEAR_SUMMARY)).toEqual(['high', 'low', 'mid']);
    for (const text of Object.values(A.STUDY_YEAR_SUMMARY)) expect(text).toMatch(/[가-힣]$/);
  });

  it('한 해 문안(yearlyYear.ts) — 전년 비교의 점수 자리와 키', () => {
    const Y = yearlyYear;
    expect(keys(Y.YEAR_COMPARE)).toEqual(['down', 'flat', 'up']);
    for (const text of Object.values(Y.YEAR_COMPARE)) {
      expect(tokens(text), text).toEqual(['{cur}', '{prev}']);
      expect(closes(text), text).toBe(true);
    }
    expect(keys(Y.YEAR_STAGE)).toEqual(sorted(STAGES));
    expect(keys(Y.YEAR_GROUP_MEETS)).toEqual(sorted(GROUPS));
    for (const [g, cell] of Object.entries(Y.YEAR_GROUP_MEETS)) expect(keys(cell), g).toEqual(['absent', 'many']);
    expect(keys(Y.DAEUN_SEUN)).toEqual(['good', 'low', 'normal']);
    for (const [k, row] of Object.entries(Y.DAEUN_SEUN)) expect(keys(row), k).toEqual(['good', 'low', 'normal']);
    expect(keys(Y.QUARTER_GUIDE)).toEqual(['bottom', 'mid', 'top']);
    for (const rank of ['top', 'bottom', 'mid'] as const) expect(keys(Y.QUARTER_GUIDE[rank]), rank).toEqual(['down', 'flat', 'up']);
    for (const list of Object.values(Y.QUARTER_GUIDE.mid)) expect(list).toHaveLength(2);
    expect(Y.TIMING_GUIDE.good).toHaveLength(3);
    expect(Y.TIMING_GUIDE.careful).toHaveLength(3);
    // 시기의 근거는 문장 가운데('~고')와 끝('~는/~인 달이에요')에 놓이는 두 모양을 갖는다
    expect(keys(Y.TIMING_REASON)).toEqual(sorted(['stemYongsin', 'stemHeesin', 'stemGisin', 'branchYongsin', 'branchHeesin', 'branchGisin', 'stageHigh', 'stageLow', 'cheoneul', 'gongmang']));
    for (const [k, cell] of Object.entries(Y.TIMING_REASON)) {
      expect(cell.mid, k).toMatch(/고$/);
      expect(cell.end, k).toMatch(/[는인]$/);
    }
    for (const { at, text } of strings({ YEAR_STAGE: Y.YEAR_STAGE, YEAR_GROUP_MEETS: Y.YEAR_GROUP_MEETS, YEAR_GROUP_SOME: Y.YEAR_GROUP_SOME, DAEUN_SEUN: Y.DAEUN_SEUN, QUARTER_GUIDE: Y.QUARTER_GUIDE, TIMING_GUIDE: Y.TIMING_GUIDE }, 'yearlyYear')) {
      expect(tokens(text), at).toEqual([]);
      expect(closes(text), `${at} ${text}`).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// 조립기의 구조
// ---------------------------------------------------------------------------
describe('조립기의 구조', () => {
  const dir = path.resolve(__dirname, '../src/modules/interpretation');
  const read = (file: string) => fs.readFileSync(path.join(dir, file), 'utf8');
  /** 주석을 뺀 코드 */
  const code = (file: string) =>
    read(file)
      .split(/\r?\n/)
      .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
      .join('\n');
  const YEARLY_CONTENT = ['yearlyAreas', 'yearlyMonth', 'yearlyMonthUp', 'yearlyMonthDown', 'yearlyRelations', 'yearlyYear'];

  it('조립기가 색인으로 가리키는 문안(TIP_CONFLICTS 등)이 실제로 있다', () => {
    const tables: Record<string, unknown> = { MONTH_AREA_UP: yearlyMonthUp.MONTH_AREA_UP, MONTH_AREA_DOWN: yearlyMonthDown.MONTH_AREA_DOWN };
    const refs = [...code('yearlyReport.ts').matchAll(/(MONTH_AREA_UP|MONTH_AREA_DOWN)\.([a-z]+)\.([가-힣]+)\[(\d+)\]/g)];
    // 엇갈리는 짝 두 쌍(네 곳)
    expect(refs.length).toBeGreaterThanOrEqual(4);
    for (const [whole, table, area, group, index] of refs) {
      const value = (tables[table!] as Record<string, Record<string, string[]>>)[area!]?.[group!]?.[Number(index)];
      expect(typeof value, whole).toBe('string');
    }
    // 가져온 문안 상수는 모두 그 파일에 있다(이름이 바뀌면 타입 검사보다 먼저 여기서 알 수 있게 목록으로 고정)
    const exported: Record<string, object> = { yearlyAreas, yearlyMonth, yearlyMonthUp, yearlyMonthDown, yearlyRelations, yearlyYear };
    for (const file of YEARLY_CONTENT) {
      const m = new RegExp(`import \\{([^}]+)\\} from './content/${file}\\.js'`).exec(code('yearlyReport.ts'));
      expect(m, file).toBeTruthy();
      for (const name of m![1]!.split(',').map((x) => x.trim()).filter(Boolean)) expect(exported[file], `${file}.${name}`).toHaveProperty(name);
    }
  });

  it('연도를 코드에 적지 않는다 — 다음 해 상품이 같은 코드를 쓴다', () => {
    for (const file of ['yearlyReport.ts', 'yearlyFacts.ts', ...YEARLY_CONTENT.map((f) => `content/${f}.ts`)]) expect(code(file), file).not.toMatch(/\b20[2-9]\d\b/);
  });

  it('평생 사주분석서의 조립기(report.ts)는 신년운세 전용 문안과 계산기를 가져오지 않는다', () => {
    const src = code('report.ts');
    expect(src).not.toMatch(/content\/yearly[A-Za-z]*\.js/);
    expect(src).not.toMatch(/yearlyFacts\.js/);
    // yearlyReport.ts 는 다시 내보내기만 한다(분석서 본문이 그 값을 쓰지 않는다)
    const uses = src.split('\n').filter((l) => /yearlyReport\.js/.test(l));
    expect(uses).toEqual(["export { buildYearlyReport } from './yearlyReport.js';"]);
    expect(src.replace(uses[0]!, '')).not.toMatch(/buildYearlyReport/);
  });

  it('평생 사주분석서의 본문에 신년운세 전용 문안의 문장이 하나도 없다', () => {
    const FILES = { yearlyAreas, yearlyMonth, yearlyMonthUp, yearlyMonthDown, yearlyRelations, yearlyYear };
    const yearlyOnly = new Set(
      Object.entries(FILES)
        .flatMap(([file, mod]) => strings(mod, file))
        .flatMap((x) => sentences([x.text]))
        .filter((x) => x.length > 12 && !x.includes('{')),
    );
    expect(yearlyOnly.size).toBeGreaterThan(900);
    // 표본은 위의 측정이 만든 분석서를 그대로 쓴다(66건 × 두 기준일)
    const found: string[] = [];
    for (const { year, now } of CASES) {
      for (const s of samplesOf(year, now)) for (const x of s.life) if (yearlyOnly.has(x)) found.push(`${s.where} — ${x}`);
    }
    expect(found.slice(0, 10)).toEqual([]);
  });
});
