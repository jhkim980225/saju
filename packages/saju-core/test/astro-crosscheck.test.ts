/**
 * 독립 천문 계산과의 교차 검증 — 엔진이 쓰지 않는 astronomy-engine(VSOP87 기반, devDependency)으로
 * 절입 시각·년주·월주·대운수·음력 초하루·윤달을 다시 계산해 엔진 결과와 비교한다(docs/SAJU_ENGINE.md §4).
 * 화면 '달달사주는 이렇게 계산해요'(/accuracy)에 공개한 수치의 재현용이다.
 *
 * 2026-12-02 전체 검증(무작위 출생 20,000건)과 같은 방법이고, 빠르게 돌도록 출생은 2,000건만 본다.
 */
import * as A from 'astronomy-engine';
import { describe, expect, it } from 'vitest';
import { calculateSaju, dayGanzhiIndex, monthBoundaries, solarToLunar, timeZoneOffsetMinutes } from '../src/index.js';

const DAY = 86_400_000;
/** monthBoundaries(y) 의 13개 절(입춘 … 소한, 다음 해 입춘)의 태양 황경 */
const JIE_LON = [315, 345, 15, 45, 75, 105, 135, 165, 195, 225, 255, 285, 315];

const sunLongitudeAt = (lon: number, fromMs: number, limitDays: number): number => {
  const t = A.SearchSunLongitude(lon, new Date(fromMs), limitDays);
  if (!t) throw new Error(`태양 황경 ${lon}° 시각을 찾지 못했어요`);
  return t.date.getTime();
};

describe('절입 시각 — 1900~2100년 전부', () => {
  it('엔진과 독립 계산의 차이가 120초 이하', { timeout: 120_000 }, () => {
    const diffs: number[] = [];
    for (let y = 1900; y <= 2100; y++) {
      const b = monthBoundaries(y);
      for (let i = 0; i < 13; i++) {
        const eng = b[i]!.utcMs;
        diffs.push(Math.abs(eng - sunLongitudeAt(JIE_LON[i]!, eng - 5 * DAY, 10)) / 1000);
      }
    }
    diffs.sort((a, b) => a - b);
    expect(diffs.length).toBe(201 * 13);
    expect(diffs.at(-1)!).toBeLessThanOrEqual(120);
    // 공개 수치: 중앙값 약 10초, 99% 약 43초, 최대 62초
    expect(diffs[Math.floor(diffs.length / 2)]!).toBeLessThan(20);
  });
});

describe('일진 기준점', () => {
  it('1949-10-01 갑자, 2000-01-01 무오, 1900-01-01 갑술', () => {
    expect(dayGanzhiIndex(1949, 10, 1)).toBe(0);
    expect(dayGanzhiIndex(2000, 1, 1)).toBe(54);
    expect(dayGanzhiIndex(1900, 1, 1)).toBe(10);
  });
});

describe('무작위 출생 2,000건 — 년주·월주·대운수', () => {
  it('년·월주는 모두 같고, 대운수는 일수÷3 이 x.5 인 반올림 경계에서만 다를 수 있다', { timeout: 120_000 }, () => {
    let seed = 20261202;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    const from = Date.UTC(1901, 0, 1);
    const to = Date.UTC(2099, 11, 31);
    const pillarBad: string[] = [];
    const daeunBad: string[] = [];
    for (let k = 0; k < 2000; k++) {
      const t = from + Math.floor(rnd() * (to - from));
      const kst = new Date(t + timeZoneOffsetMinutes(t, 'Asia/Seoul') * 60_000);
      const gender = rnd() < 0.5 ? 'male' : 'female';
      const c = calculateSaju({ calendar: 'solar', year: kst.getUTCFullYear(), month: kst.getUTCMonth() + 1, day: kst.getUTCDate(), hour: kst.getUTCHours(), minute: kst.getUTCMinutes(), gender });
      const birth = Date.parse(c.birthUtc);

      // 월지: 태양 황경 315°(입춘)부터 30°마다 寅·卯·辰…
      const lon = A.SunPosition(new Date(birth)).elon;
      const mIdx = Math.floor((((lon - 315) % 360) + 360) % 360 / 30);
      // 사주 연도: 그해 입춘 전이면 전년도
      const y = new Date(birth + 9 * 3_600_000).getUTCFullYear();
      const sy = birth < sunLongitudeAt(315, Date.UTC(y, 0, 20), 40) ? y - 1 : y;
      const ys = (((sy - 4) % 10) + 10) % 10;
      const yb = (((sy - 4) % 12) + 12) % 12;
      const ms = ((ys % 5) * 2 + 2 + mIdx) % 10; // 오호둔: 甲己년 丙寅월 …
      const p = c.pillars;
      if (p.year.stem.index !== ys || p.year.branch.index !== yb || p.month.stem.index !== ms || p.month.branch.index !== (mIdx + 2) % 12) pillarBad.push(c.birthUtc);

      // 대운수: 양남음녀 순행(다음 절까지), 음남양녀 역행(지난 절부터) 일수 ÷ 3, 반올림, 1~10
      const forward = (ys % 2 === 0) === (gender === 'male');
      const prevLon = (315 + mIdx * 30) % 360;
      const jt = forward ? sunLongitudeAt((prevLon + 30) % 360, birth, 36) : sunLongitudeAt(prevLon, birth - 35 * DAY, 36);
      const third = Math.abs(jt - birth) / DAY / 3;
      const age = Math.min(10, Math.max(1, Math.round(third)));
      if (c.daeun.startAge !== age && Math.abs((third % 1) - 0.5) > 0.002) daeunBad.push(`${c.birthUtc} ${gender} 엔진 ${c.daeun.startAge} 독립 ${age}`);
    }
    expect(pillarBad).toEqual([]);
    expect(daeunBad).toEqual([]);
  });
});

describe('음력 — 한국천문연구원 자료와 합삭·중기', () => {
  // 1900-02-01 ~ 2050-12-31 의 음력 초하루(엔진 solarToLunar)
  const starts: { date: string; ms: number; leap: boolean; year: number }[] = [];
  for (let t = Date.UTC(1900, 1, 1); t <= Date.UTC(2050, 11, 31); t += DAY) {
    const d = new Date(t);
    const l = solarToLunar({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() });
    if (l?.day === 1) starts.push({ date: d.toISOString().slice(0, 10), ms: t, leap: l.isLeapMonth, year: d.getUTCFullYear() });
  }

  it('초하루는 당시 한국 표준시의 합삭일과 같다(1903~1911년 일부만 다름)', { timeout: 120_000 }, () => {
    const bad: string[] = [];
    for (const st of starts.slice(0, -1)) {
      const nm = A.SearchMoonPhase(0, new Date(st.ms - 3 * DAY), 6);
      if (!nm) throw new Error(`${st.date} 근처 합삭을 찾지 못했어요`);
      // 당시 표준시(서머타임 제외): UTC+9 또는 UTC+8:30
      const off = timeZoneOffsetMinutes(nm.date.getTime(), 'Asia/Seoul');
      const std = off === 600 ? 540 : off === 570 ? 510 : off;
      const local = new Date(nm.date.getTime() + std * 60_000).toISOString().slice(0, 10);
      if (local !== st.date) bad.push(`${st.date}(${st.year})`);
    }
    expect(starts.length - 1).toBe(1865);
    // 2026-12-02 검증: 다른 5개는 모두 1903~1911년(중국 시각 기준과 같은 날, 당시 기준 미확인)
    expect(bad.length).toBeLessThanOrEqual(5);
    for (const b of bad) expect(Number(b.slice(0, 4))).toBeLessThanOrEqual(1911);
  });

  it('윤달에는 중기(태양 황경 30°의 배수)가 없다', { timeout: 60_000 }, () => {
    const leaps: string[] = [];
    const bad: string[] = [];
    for (let k = 0; k < starts.length - 1; k++) {
      const st = starts[k]!;
      if (!st.leap) continue;
      leaps.push(st.date);
      const lonA = A.SunPosition(new Date(st.ms - 9 * 3_600_000)).elon;
      const lonB = A.SunPosition(new Date(starts[k + 1]!.ms - 9 * 3_600_000)).elon;
      if (Math.floor(lonA / 30) !== Math.floor((lonB + (lonB < lonA ? 360 : 0)) / 30)) bad.push(st.date);
    }
    expect(leaps.length).toBe(56);
    expect(bad).toEqual([]);
  });
});
