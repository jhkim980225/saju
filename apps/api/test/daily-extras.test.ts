/**
 * 오늘의 운세 덧붙임 칸 — 오늘 들어오는 기운·실천·식사·장소·도움 되는 사람·마지막 한마디.
 * - 칸이 모두 채워지는지(60일주 × 날짜 여러 개)
 * - energy 의 원국 글자 수·오늘 더해지는 수가 손으로 센 값과 같은지(시간 앎/모름 한 명씩)
 * - 같은 사람·같은 날이면 늘 같은 결과인지
 */
import { TEN_GOD_GROUP, calculateSaju, type BirthInput } from '@saju/core';
import { describe, expect, it } from 'vitest';
import { ENERGY_LABEL } from '../src/modules/interpretation/content/dailyExtras.js';
import { buildDailyFortune } from '../src/modules/interpretation/reading.js';

const DATE = { year: 2026, month: 12, day: 13 }; // 일진 辛酉 — 천간 辛(금), 지지 酉(금)

const groupsOf = (d: ReturnType<typeof buildDailyFortune>) => d.energy!.groups.map((g) => [g.key, g.element, g.base, g.today]);

describe('오늘 들어오는 기운 — 손으로 센 값', () => {
  it('시간을 아는 사주: 庚午·辛巳·庚辰·辛巳 시 — 일간 庚(금), 오늘 辛酉', () => {
    const chart = calculateSaju({ calendar: 'solar', year: 1990, month: 5, day: 15, hour: 10, minute: 30, gender: 'female' });
    expect([chart.pillars.year, chart.pillars.month, chart.pillars.day, chart.pillars.hour!].map((p) => p.ganzhi.hanja)).toEqual(['庚午', '辛巳', '庚辰', '辛巳']);
    const d = buildDailyFortune(chart, DATE, null);
    expect(d.dayPillar.hanja).toBe('辛酉');
    // 천간 庚·辛·庚·辛 = 금 4 / 지지 午·巳·辰·巳 = 화 3, 토 1
    // 일간 금 기준: 비겁=금, 식상=수, 재성=목, 관성=화, 인성=토. 오늘 辛(금)·酉(금) → 비겁 +2
    expect(groupsOf(d)).toEqual([
      ['비겁', 'metal', 4, 2],
      ['식상', 'water', 0, 0],
      ['재성', 'wood', 0, 0],
      ['관성', 'fire', 3, 0],
      ['인성', 'earth', 1, 0],
    ]);
    expect(d.energy!.groups.map((g) => g.label)).toEqual(['나의 힘', '표현과 활동', '재물', '일과 책임', '배움과 도움']);
    // 천간·지지가 같은 묶음(겁재·겁재 → 비겁)이면 두 글자가 모두 그 기운이라고 말한다
    expect(d.energy!.headline).toBe("오늘은 일진 두 글자가 모두 '나의 힘' 기운이라, 이 기운이 특히 크게 들어와요");
  });

  it('시간을 모르는 사주: 乙丑·丙戌·丙午(시주 빼고 여섯 글자) — 일간 丙(화), 오늘 辛酉', () => {
    const chart = calculateSaju({ calendar: 'solar', year: 1985, month: 11, day: 3, hour: null, minute: null, gender: 'male' });
    expect(chart.pillars.hour).toBeNull();
    expect([chart.pillars.year, chart.pillars.month, chart.pillars.day].map((p) => p.ganzhi.hanja)).toEqual(['乙丑', '丙戌', '丙午']);
    const d = buildDailyFortune(chart, DATE, null);
    // 천간 乙(목)·丙(화)·丙(화) / 지지 丑(토)·戌(토)·午(화) → 목 1, 화 3, 토 2
    // 일간 화 기준: 비겁=화, 식상=토, 재성=금, 관성=수, 인성=목. 오늘 辛酉 → 재성 +2
    expect(groupsOf(d)).toEqual([
      ['비겁', 'fire', 3, 0],
      ['식상', 'earth', 2, 0],
      ['재성', 'metal', 0, 2],
      ['관성', 'water', 0, 0],
      ['인성', 'wood', 1, 0],
    ]);
    const total = d.energy!.groups.reduce((s, g) => s + g.base, 0);
    expect(total).toBe(6);
  });

  it('천간과 지지의 오행이 다른 날은 두 묶음에 1씩 더하고, 머리말은 천간의 묶음을 앞세운다', () => {
    const chart = calculateSaju({ calendar: 'solar', year: 1990, month: 5, day: 15, hour: 10, minute: 30, gender: 'female' });
    let checked = 0;
    for (let i = 0; i < 60; i++) {
      const dt = new Date(Date.UTC(2026, 0, 1 + i));
      const d = buildDailyFortune(chart, { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() }, null);
      const p = d.evaluation.pillar;
      const sg = TEN_GOD_GROUP[p.stemTenGod];
      const bg = TEN_GOD_GROUP[p.branchTenGod];
      expect(d.energy!.groups.reduce((s, g) => s + g.today, 0)).toBe(2);
      if (sg === bg) {
        expect(d.energy!.groups.find((g) => g.key === sg)!.today).toBe(2);
        expect(d.energy!.headline).toContain('두 글자가 모두');
      } else {
        expect(d.energy!.groups.find((g) => g.key === sg)!.today).toBe(1);
        expect(d.energy!.groups.find((g) => g.key === bg)!.today).toBe(1);
        expect(d.energy!.headline).toBe(`오늘은 '${ENERGY_LABEL[sg]}' 기운이 가장 크게 들어와요`);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('덧붙임 칸이 모두 채워진다', () => {
  const births: BirthInput[] = Array.from({ length: 60 }, (_, i) => {
    const d = new Date(Date.UTC(1990, 0, 1 + i));
    return { calendar: 'solar', year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: i % 3 === 0 ? null : 9 + (i % 12), minute: i % 3 === 0 ? null : 0, gender: i % 2 ? 'male' : 'female' };
  });
  const dates = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 9, 1 + i * 17));
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
  });

  it('60일주 × 12일 — energy·tips·meals·spot·helper·closing', () => {
    for (const b of births) {
      const chart = calculateSaju(b);
      for (const date of dates) {
        const d = buildDailyFortune(chart, date, null);
        const where = `${b.year}-${b.month}-${b.day} @ ${d.date}`;
        expect(d.energy?.groups.map((g) => g.key), where).toEqual(['비겁', '식상', '재성', '관성', '인성']);
        expect(d.energy!.groups.reduce((s, g) => s + g.base, 0), where).toBe(chart.hourKnown ? 8 : 6);
        expect(d.energy!.headline, where).toMatch(/^오늘은 /);
        expect(d.tips?.map((t) => t.label), where).toEqual(['1분 실천', '오늘의 마음가짐']);
        expect(d.meals?.map((m) => m.label), where).toEqual(['점심', '저녁']);
        for (const m of d.meals!) {
          expect(m.menu, where).not.toBe('');
          // 근거는 전통 오행 배속을 밝힌다 — 행운 오행 이름이 들어간다
          expect(m.reason, where).toContain(`${{ wood: '목', fire: '화', earth: '토', metal: '금', water: '수' }[d.evaluation.lucky.element]} 오행`);
        }
        expect(d.spot?.place, where).toBeTruthy();
        expect(d.spot?.reason, where).toBeTruthy();
        expect(d.helper?.who, where).toBeTruthy();
        expect(d.helper?.reason, where).toMatch(/^오늘의 행운 오행인 /);
        const sentences = d.closing!.split(/(?<=[.!?])\s+/);
        expect(sentences.length, where).toBeGreaterThanOrEqual(2);
        expect(sentences.length, where).toBeLessThanOrEqual(3);
      }
    }
  });
});

describe('결정성 — 같은 사람·같은 날이면 같은 결과', () => {
  it('두 번 만들어도 덧붙임 칸이 같고, 이름은 결과를 바꾸지 않는다', () => {
    const chart = calculateSaju({ calendar: 'solar', year: 1992, month: 8, day: 21, hour: 14, minute: 0, gender: 'male' });
    const pickExtras = (d: ReturnType<typeof buildDailyFortune>) => ({ energy: d.energy, tips: d.tips, meals: d.meals, spot: d.spot, helper: d.helper, closing: d.closing });
    for (const day of [1, 2, 3, 15, 28]) {
      const date = { year: 2026, month: 12, day };
      const a = buildDailyFortune(chart, date, null);
      const b = buildDailyFortune(calculateSaju({ calendar: 'solar', year: 1992, month: 8, day: 21, hour: 14, minute: 0, gender: 'male' }), date, 'p1', '서윤');
      expect(pickExtras(b)).toEqual(pickExtras(a));
    }
  });

  it('날짜가 바뀌면 고르는 문장도 달라질 수 있다(한 달 동안 한 가지로 고정되지 않음)', () => {
    const chart = calculateSaju({ calendar: 'solar', year: 1992, month: 8, day: 21, hour: 14, minute: 0, gender: 'male' });
    const seen = new Set<string>();
    for (let day = 1; day <= 31; day++) seen.add(buildDailyFortune(chart, { year: 2026, month: 12, day }, null).meals![0]!.menu);
    expect(seen.size).toBeGreaterThan(1);
  });
});
