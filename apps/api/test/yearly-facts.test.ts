/**
 * 신년운세 사실 계산기(yearlyFacts) — 리포트 조립기와 문안이 기대는 값의 모양과 계산을 확인한다.
 * - 달 점수는 사주분석서의 열두 달과, 일진 점수는 오늘의 운세와 같아야 한다(같은 씨앗).
 * - 날짜 범위는 절기 기준으로 이어지고 한 날짜가 두 달에 들어가지 않는다.
 * - 십성·12운성·합·충은 엔진의 낱개 함수로 다시 계산해 맞춰 본다.
 */
import {
  TEN_GOD_GROUP,
  branchClash,
  calculateSaju,
  dayPillarOf,
  evaluateFortune,
  mainHiddenStem,
  sixCombine,
  stemClash,
  stemCombine,
  tenGodOf,
  twelveStageOf,
  wolun,
  yearPillarOf,
  type BirthInput,
} from '@saju/core';
import { describe, expect, it } from 'vitest';
import { RELATION_PLAIN } from '../src/modules/interpretation/content/reportPlain.js';
import { buildDailyFortune } from '../src/modules/interpretation/reading.js';
import { monthSections } from '../src/modules/interpretation/report.js';
import { daeunEval } from '../src/modules/interpretation/verdicts.js';
import { YEAR_AREAS, yearlyFacts, type DayPick, type NatalTouch } from '../src/modules/interpretation/yearlyFacts.js';

const BIRTHS: { name: string; input: BirthInput }[] = [
  { name: '1995년생 여성', input: { calendar: 'solar', year: 1995, month: 3, day: 14, hour: 14, minute: 30, gender: 'female' } },
  { name: '1988년생 남성', input: { calendar: 'solar', year: 1988, month: 11, day: 2, hour: 6, minute: 10, gender: 'male' } },
  { name: '2001년생 여성(시간 모름)', input: { calendar: 'solar', year: 2001, month: 7, day: 23, hour: null, minute: null, gender: 'female' } },
];
const YEARS = [2027, 2028];

const DAY_MS = 86_400_000;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const POSITION_ORDER = { day: 0, month: 1, year: 2, hour: 3 } as const;
const KIND_ORDER = { clash: 0, pull: 1, tense: 2, sore: 3, drift: 4 } as const;
const dayMs = (d: { year: number; month: number; day: number }) => Date.UTC(d.year, d.month - 1, d.day);
/** 절입 시각의 한국 날짜 */
const kstDate = (iso: string) => {
  const d = new Date(Date.parse(iso) + 9 * 3_600_000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
};
const sameKey = (t: NatalTouch) => `${t.position}:${t.kind}`;
const isSorted = (list: NatalTouch[]) =>
  list.every((t, i) => {
    if (i === 0) return true;
    const p = list[i - 1]!;
    return POSITION_ORDER[p.position] < POSITION_ORDER[t.position] || (p.position === t.position && KIND_ORDER[p.kind] <= KIND_ORDER[t.kind]);
  });

describe('신년운세 사실 계산기', () => {
  for (const { name, input } of BIRTHS) {
    const chart = calculateSaju(input);
    for (const year of YEARS) {
      const f = yearlyFacts(chart, year);
      const label = `${name} ${year}년`;

      it(`${label}: 달 12개와 달마다 좋은 날 3개·여유를 둘 날 2개가 그달 범위 안에서 서로 다르게 나온다`, () => {
        expect(f.year).toBe(year);
        expect(f.months).toHaveLength(12);
        f.months.forEach((m, i) => {
          expect(m.index).toBe(i);
          expect(m.luck.order).toBe(i + 1);
          expect(m.goodDays).toHaveLength(3);
          expect(m.carefulDays).toHaveLength(2);
          const start = kstDate(m.luck.startsAt);
          const first = dayMs(start);
          const last = dayMs(kstDate(m.luck.endsAt)) - DAY_MS;
          expect(m.firstDay).toEqual({ month: start.month, day: start.day });
          const lastDate = new Date(last);
          expect(m.lastDay).toEqual({ month: lastDate.getUTCMonth() + 1, day: lastDate.getUTCDate() });
          const picks: DayPick[] = [...m.goodDays, ...m.carefulDays];
          for (const p of picks) {
            expect(dayMs(p)).toBeGreaterThanOrEqual(first);
            expect(dayMs(p)).toBeLessThanOrEqual(last);
            expect(p.weekday).toBe(WEEKDAYS[new Date(dayMs(p)).getUTCDay()]);
          }
          expect(new Set(picks.map(dayMs)).size).toBe(5);
          // 날짜순으로 다시 정렬되어 있다
          expect(m.goodDays.map(dayMs)).toEqual([...m.goodDays.map(dayMs)].sort((a, b) => a - b));
          expect(m.carefulDays.map(dayMs)).toEqual([...m.carefulDays.map(dayMs)].sort((a, b) => a - b));
          // 좋은 날은 여유를 둘 날보다 점수가 낮지 않다
          expect(Math.min(...m.goodDays.map((d) => d.score))).toBeGreaterThanOrEqual(Math.max(...m.carefulDays.map((d) => d.score)));
        });
        // 첫 달은 그해 2월 초(입춘), 열두 번째 달은 다음 해로 넘어간다
        expect(f.months[0]!.firstDay.month).toBe(2);
        expect(f.months[11]!.goodDays.every((d) => d.year === year + 1)).toBe(true);
        expect(f.months[0]!.goodDays.every((d) => d.year === year)).toBe(true);
      });

      it(`${label}: 인접한 두 달의 날짜 범위가 겹치지 않고 이어진다`, () => {
        for (let i = 0; i < 11; i++) {
          const a = f.months[i]!;
          const b = f.months[i + 1]!;
          const nextOfLast = dayMs(kstDate(a.luck.endsAt));
          const d = new Date(nextOfLast);
          expect(b.firstDay).toEqual({ month: d.getUTCMonth() + 1, day: d.getUTCDate() });
          expect(dayMs(kstDate(b.luck.startsAt))).toBe(nextOfLast);
        }
      });

      it(`${label}: 달 총운이 사주분석서 열두 달의 점수와 같다`, () => {
        const sections = new Map(monthSections(chart, year).map((s) => [s.key, s]));
        for (const m of f.months) expect(m.ev.scores.total).toBe(sections.get(`month-${m.luck.order}`)!.score);
      });

      it(`${label}: 고른 날의 점수가 오늘의 운세 총운과 같고, 그달에서 실제로 가장 높은 세 날이다`, () => {
        for (const m of f.months) {
          for (const p of [...m.goodDays, ...m.carefulDays]) {
            expect(p.score).toBe(buildDailyFortune(chart, { year: p.year, month: p.month, day: p.day }, null).evaluation.scores.total);
          }
        }
        // 한 달은 날마다 직접 돌려 순위를 확인한다
        const m = f.months[4]!;
        const all: number[] = [];
        const startYear = kstDate(m.luck.startsAt).year;
        for (let ms = dayMs({ year: startYear, ...m.firstDay }); ms <= dayMs(kstDate(m.luck.endsAt)) - DAY_MS; ms += DAY_MS) {
          const d = new Date(ms);
          const date = { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
          const seed = `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}|${chart.birthUtc}`;
          all.push(evaluateFortune(chart, dayPillarOf(date), seed).scores.total);
        }
        const desc = [...all].sort((a, b) => b - a);
        expect(m.goodDays.map((d) => d.score).sort((a, b) => b - a)).toEqual(desc.slice(0, 3));
        expect(Math.min(...m.carefulDays.map((d) => d.score))).toBe(desc[desc.length - 1]);
      });

      it(`${label}: 분기 순위는 1~4 순열이고 평균·방향·최고 달이 달 점수와 맞는다`, () => {
        expect(f.quarters).toHaveLength(4);
        expect(f.quarters.map((q) => q.rank).sort()).toEqual([1, 2, 3, 4]);
        f.quarters.forEach((q, i) => {
          expect(q.index).toBe(i);
          expect(q.months).toEqual([i * 3, i * 3 + 1, i * 3 + 2]);
          const totals = q.months.map((x) => f.months[x]!.ev.scores.total);
          expect(q.avg).toBe(Math.round((totals[0]! + totals[1]! + totals[2]!) / 3));
          const diff = totals[2]! - totals[0]!;
          expect(q.trend).toBe(diff >= 6 ? 'up' : diff <= -6 ? 'down' : 'flat');
          expect(q.months).toContain(q.bestMonth);
          expect(f.months[q.bestMonth]!.ev.scores.total).toBe(Math.max(...totals));
          const sum = (a: (typeof YEAR_AREAS)[number]) => q.months.reduce((s, x) => s + f.months[x]!.ev.scores[a], 0);
          expect(sum(q.topArea)).toBe(Math.max(...YEAR_AREAS.map(sum)));
        });
        // 순위가 높은 구간의 평균이 낮은 구간보다 작지 않다
        const byRank = [...f.quarters].sort((a, b) => a.rank - b.rank);
        const mean = (q: (typeof byRank)[number]) => q.months.reduce((s, x) => s + f.months[x]!.ev.scores.total, 0) / 3;
        for (let i = 0; i < 3; i++) expect(mean(byRank[i]!)).toBeGreaterThanOrEqual(mean(byRank[i + 1]!));
      });

      it(`${label}: 관계 목록은 자리·종류 순으로 정렬되고 달의 touches 에 같은 (자리, 종류)가 두 번 없다`, () => {
        for (const m of f.months) {
          expect(m.allTouches).toHaveLength(m.ev.interactions.length);
          expect(isSorted(m.allTouches)).toBe(true);
          expect(m.touches.length).toBeLessThanOrEqual(2);
          expect(new Set(m.touches.map(sameKey)).size).toBe(m.touches.length);
          // touches 는 중복을 뺀 목록의 앞부분이다
          const distinct = [...new Map(m.allTouches.map((t) => [sameKey(t), t])).keys()];
          expect(m.touches.map(sameKey)).toEqual(distinct.slice(0, 2));
          for (const t of m.allTouches) expect(t.kind).toBe(RELATION_PLAIN[t.type].kind);
        }
        expect(isSorted(f.touches)).toBe(true);
        expect(new Set(f.touches.map(sameKey)).size).toBe(f.touches.length);
        expect(new Set(f.touches.map(sameKey))).toEqual(new Set(f.ev.interactions.map((it) => `${it.with}:${RELATION_PLAIN[it.type].kind}`)));
      });

      it(`${label}: 세운·월운의 십성과 12운성, 원국 자리와의 합·충이 엔진의 낱개 계산과 같다`, () => {
        const ds = chart.dayMaster.index;
        const yp = yearPillarOf(year);
        expect(f.ev.pillar.stem).toBe(yp.stem);
        expect(f.ev.pillar.branch).toBe(yp.branch);
        expect(f.ev.pillar.stemTenGod).toBe(tenGodOf(ds, yp.stem));
        expect(f.ev.pillar.branchTenGod).toBe(tenGodOf(ds, mainHiddenStem(yp.branch)));
        expect(f.ev.pillar.twelveStage).toBe(twelveStageOf(ds, yp.branch));
        expect(f.prevEv.pillar.stem).toBe(yearPillarOf(year - 1).stem);
        const lucks = wolun(ds, year);
        for (const m of f.months) {
          expect(m.luck).toEqual(lucks[m.index]);
          // 월운의 지지는 인월부터 차례로
          expect(m.luck.branch).toBe((m.index + 2) % 12);
          expect(m.ev.pillar.ganzhi.index).toBe(m.luck.ganzhi.index);
          expect(m.luck.stemTenGod).toBe(tenGodOf(ds, m.luck.stem));
          expect(m.luck.branchTenGod).toBe(tenGodOf(ds, mainHiddenStem(m.luck.branch)));
          expect(m.luck.twelveStage).toBe(twelveStageOf(ds, m.luck.branch));
          expect(m.stemGroup).toBe(TEN_GOD_GROUP[m.luck.stemTenGod]);
          expect(m.branchGroup).toBe(TEN_GOD_GROUP[m.luck.branchTenGod]);
          expect(m.high).toBe(m.ev.grade !== 'caution' && m.ev.grade !== 'bad');
          // 합·충 네 가지는 원국 글자와 직접 맞춰 본다
          for (const p of [chart.pillars.year, chart.pillars.month, chart.pillars.day, chart.pillars.hour]) {
            if (!p) continue;
            const has = (type: string) => m.allTouches.some((t) => t.position === p.position && t.type === type);
            expect(has('천간합')).toBe(stemCombine(m.luck.stem, p.stem.index) !== null);
            expect(has('천간충')).toBe(stemClash(m.luck.stem, p.stem.index));
            expect(has('육합')).toBe(sixCombine(m.luck.branch, p.branch.index) !== null);
            expect(has('충')).toBe(branchClash(m.luck.branch, p.branch.index));
          }
          for (const t of m.allTouches) {
            expect(t.target).toBe(t.type === '천간합' || t.type === '천간충' ? 'stem' : 'branch');
            expect(t.tone).toBe(t.kind === 'pull' ? 'positive' : 'negative');
          }
        }
      });

      it(`${label}: 분야 순위·분야별 달·이어지는 달이 달 점수에서 나온다`, () => {
        for (const m of f.months) {
          expect(m.areaRank.map((r) => r.area).sort()).toEqual([...YEAR_AREAS].sort());
          for (const r of m.areaRank) expect(r.score).toBe(m.ev.scores[r.area]);
          for (let i = 0; i < 4; i++) {
            const a = m.areaRank[i]!;
            const b = m.areaRank[i + 1]!;
            expect(a.score > b.score || (a.score === b.score && YEAR_AREAS.indexOf(a.area) < YEAR_AREAS.indexOf(b.area))).toBe(true);
          }
        }
        const ascending = (list: number[]) => list.every((x, i) => i === 0 || list[i - 1]! < x);
        for (const a of YEAR_AREAS) {
          const s = f.area[a];
          expect(s.series).toEqual(f.months.map((m) => m.ev.scores[a]));
          expect(s.best).toHaveLength(3);
          expect(s.worst).toHaveLength(2);
          expect(ascending(s.best) && ascending(s.worst) && ascending(s.ahead)).toBe(true);
          const desc = [...s.series].sort((x, y) => y - x);
          expect(s.best.map((i) => s.series[i]!).sort((x, y) => y - x)).toEqual(desc.slice(0, 3));
          expect(s.worst.map((i) => s.series[i]!).sort((x, y) => x - y)).toEqual(desc.slice(-2).reverse());
          expect(s.ahead.length).toBeLessThanOrEqual(3);
          for (const i of s.ahead) expect(s.series[i]! - f.months[i]!.ev.scores.total).toBeGreaterThanOrEqual(8);
          // 8점 이상 앞서는 달이 세 달 이하면 모두 들어 있다
          const allAhead = f.months.filter((m) => s.series[m.index]! - m.ev.scores.total >= 8).map((m) => m.index);
          if (allAhead.length <= 3) expect(s.ahead).toEqual(allAhead);
        }
        const hit = (i: number, position: string) => f.months[i]!.allTouches.some((t) => t.position === position && (t.kind === 'pull' || t.kind === 'clash'));
        f.months.forEach((m, i) => {
          expect(f.link.love.includes(i)).toBe(hit(i, 'day'));
          expect(f.link.career.includes(i)).toBe(hit(i, 'month'));
          expect(f.link.health.includes(i)).toBe(m.allTouches.filter((t) => (t.position === 'day' || t.position === 'month') && t.tone === 'negative').length >= 2);
          expect(f.link.wealth.includes(i)).toBe((m.stemGroup === '재성' && m.ev.fit.stem !== 'gisin') || (m.branchGroup === '재성' && m.ev.fit.branch !== 'gisin'));
          expect(f.link.study.includes(i)).toBe(m.ev.highlights.includes('munchang'));
        });
        for (const k of YEAR_AREAS) expect(ascending(f.link[k])).toBe(true);
      });

      it(`${label}: 전년 대비 방향·십성 무리·대운·등급 묶음이 규칙대로다`, () => {
        const delta = f.ev.scores.total - f.prevEv.scores.total;
        expect(f.shift).toBe(delta >= 8 ? 'up' : delta <= -8 ? 'down' : 'flat');
        const band = (g: string) => (g === 'great' || g === 'good' ? 'good' : g === 'normal' ? 'normal' : 'low');
        expect(f.yearBand).toBe(band(f.ev.grade));
        const groups = [...new Set([TEN_GOD_GROUP[f.ev.pillar.stemTenGod], TEN_GOD_GROUP[f.ev.pillar.branchTenGod]])];
        expect(f.groupMeets.map((g) => g.group)).toEqual(groups);
        for (const g of f.groupMeets) {
          const n = Object.entries(chart.tenGodCount).reduce((s, [tg, c]) => s + (TEN_GOD_GROUP[tg as keyof typeof TEN_GOD_GROUP] === g.group ? c : 0), 0);
          expect(g.natal).toBe(n === 0 ? 'absent' : n >= 3 ? 'many' : 'some');
        }
        if (f.daeun) {
          expect(year).toBeGreaterThanOrEqual(f.daeun.startYear);
          expect(year).toBeLessThanOrEqual(f.daeun.endYear);
          expect(f.daeunBand).toBe(band(daeunEval(chart, f.daeun).grade));
        } else {
          expect(f.daeunBand).toBeNull();
        }
      });
    }
  }

  it('시간을 모르는 사주에는 시주와의 관계가 없다', () => {
    const chart = calculateSaju(BIRTHS[2]!.input);
    expect(chart.pillars.hour).toBeNull();
    for (const year of YEARS) {
      const f = yearlyFacts(chart, year);
      expect(f.touches.some((t) => t.position === 'hour')).toBe(false);
      for (const m of f.months) expect(m.allTouches.some((t) => t.position === 'hour')).toBe(false);
    }
  });

  it('같은 입력에는 언제 불러도 같은 결과를 낸다(현재 시각에 기대지 않는다)', () => {
    const chart = calculateSaju(BIRTHS[0]!.input);
    expect(yearlyFacts(chart, 2027)).toEqual(yearlyFacts(chart, 2027));
  });

  it('2027년은 정미년, 2028년은 무신년이고 첫 달은 각각 임인월·갑인월이다', () => {
    const chart = calculateSaju(BIRTHS[0]!.input);
    const a = yearlyFacts(chart, 2027);
    const b = yearlyFacts(chart, 2028);
    expect(a.ev.pillar.ganzhi.hangul).toBe('정미');
    expect(b.ev.pillar.ganzhi.hangul).toBe('무신');
    expect(a.months[0]!.luck.ganzhi.hangul).toBe('임인');
    expect(b.months[0]!.luck.ganzhi.hangul).toBe('갑인');
    expect(a.months[11]!.luck.ganzhi.hangul).toBe('계축');
  });

  it('여러 사주에서 예외 없이 계산되고 날짜가 겹치지 않는다', () => {
    let x = 7;
    const r = (m: number) => ((x = (x * 1103515245 + 12345) % 2147483648), x % m);
    for (let i = 0; i < 20; i++) {
      const input: BirthInput = {
        calendar: 'solar',
        year: 1950 + r(60),
        month: 1 + r(12),
        day: 1 + r(28),
        hour: i % 5 === 0 ? null : r(24),
        minute: i % 5 === 0 ? null : r(60),
        gender: i % 2 ? 'male' : 'female',
      };
      const f = yearlyFacts(calculateSaju(input), YEARS[i % 2]!);
      const seen = new Set<number>();
      for (const m of f.months) {
        const picks = [...m.goodDays, ...m.carefulDays];
        expect(picks).toHaveLength(5);
        for (const p of picks) {
          expect(seen.has(dayMs(p))).toBe(false);
          seen.add(dayMs(p));
        }
      }
    }
  });
});
