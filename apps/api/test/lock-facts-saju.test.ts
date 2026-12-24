/**
 * 사주 풀이 잠금 섹션 7개의 사실 한 줄과 목차 — 가상의 사주 400개(1965~2005년생, 고정 시드, 시간 모름 25%, 60일주)로
 * 문장이 비지 않는지, 길이·금지 표현, 가짓수, 자리 구절과 개수의 일치, 무료 화면 글과의 겹침을 본다.
 *
 * 가짓수 실측(2026-12-24, 이름 '서윤', 400개 가운데 서로 다른 문장 수):
 *   재물 326 · 연애 194 · 직업 256 · 건강 281 · 십성 349 · 대운 392 · 그해 운세 386
 *   (설계 하한: 재물·연애·직업·건강·십성 30, 대운 150, 그해 운세 60)
 * 길이 실측: 용어 뜻이 붙기 전 최대 117자, 한 문장에 모든 용어 뜻이 새로 붙을 때 최대 218자, 실제 화면 순서로는 최대 190자.
 */
import { calculateSaju, type BirthInput, type SajuChart, type TenGod, type TenGodGroup } from '@saju/core';
import { GRADE_PLAIN_LABEL } from '@saju/shared';
import { describe, expect, it } from 'vitest';
import { groupSpots, sajuLockFact, sajuLockKeyOf, sajuLockToc, spotCount, tenGodSpots, type SajuLockKey } from '../src/modules/interpretation/lockFacts/saju.js';
// 출력 비교용 — 무료 화면의 글과 용어 뜻 붙이기는 지금의 reading.ts 로 만든다(lockFacts/saju.ts 는 reading.ts 를 가져오지 않는다)
import { buildBasicReading, defineTerms, groupCount } from '../src/modules/interpretation/reading.js';

const NOW = new Date('2026-12-24T03:00:00Z');
const KEYS: SajuLockKey[] = ['wealth', 'love', 'career', 'health', 'tenGods', 'daeun', 'year'];
const GROUPS: TenGodGroup[] = ['비겁', '식상', '재성', '관성', '인성'];
const FREE = ['personality', 'elements', 'yongsin', 'shinsal'];
/** 용어 뜻이 붙기 전과 붙은 뒤의 길이 한도 */
const MAX_PLAIN = 120;
const MAX_DEFINED = 220;
/** 설계안의 가짓수 하한 */
const MIN_DISTINCT: Record<SajuLockKey, number> = { wealth: 30, love: 30, career: 30, health: 30, tenGods: 30, daeun: 150, year: 60 };

/** 선형 합동 난수(고정 시드) — 해와 달은 무작위, 일주는 60개가 고르게 들어가게 날짜를 60일 간격 + i % 60 으로 잡는다 */
function makeBirths(n: number): BirthInput[] {
  let seed = 20261224;
  return Array.from({ length: n }, (_, i) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const d = new Date(Date.UTC(1965, 0, 1 + (seed % 250) * 60 + (i % 60)));
    const unknown = i % 4 === 0;
    return {
      calendar: 'solar',
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: unknown ? null : (seed >> 8) % 24,
      minute: unknown ? null : 30,
      gender: i % 2 ? 'male' : 'female',
    } as BirthInput;
  });
}

const charts: SajuChart[] = makeBirths(400).map((b) => calculateSaju(b));
const facts = (chart: SajuChart, name: string | null) => KEYS.map((k) => sajuLockFact(k, chart, { now: NOW, name }));
const label = (chart: SajuChart) => `${chart.solarDate.year}-${chart.solarDate.month}-${chart.solarDate.day} ${chart.hourKnown ? '' : '(시간 모름)'}`;

describe('sajuLockFact — 잠긴 섹션의 사실 한 줄', () => {
  it('표본이 설계대로다: 400개, 시간 모름 100개, 일주 60가지, 1965~2005년생', () => {
    expect(charts.length).toBe(400);
    expect(charts.filter((c) => !c.hourKnown).length).toBe(100);
    expect(new Set(charts.map((c) => c.pillars.day.ganzhi.index)).size).toBe(60);
    const years = charts.map((c) => c.solarDate.year);
    expect(Math.min(...years)).toBeGreaterThanOrEqual(1965);
    expect(Math.max(...years)).toBeLessThanOrEqual(2006);
  });

  for (const name of ['서윤', null]) {
    it(`이름 ${name ? '있음' : '없음'} — 비지 않고 '요.'로 끝나며 길이 한도와 금지 표현을 지킨다`, () => {
      const grades = Object.values(GRADE_PLAIN_LABEL);
      for (const chart of charts) {
        const list = facts(chart, name);
        list.forEach((text, i) => {
          const where = `${label(chart)} ${KEYS[i]}: ${text}`;
          expect(typeof text, where).toBe('string');
          expect(text.trim().length, where).toBeGreaterThan(0);
          expect(text, where).toMatch(/요\.$/);
          expect(text.length, where).toBeLessThanOrEqual(MAX_PLAIN);
          // 그 문장에서 모든 용어 뜻이 처음 붙는 가장 긴 경우에도 한도 안이다
          expect(defineTerms([text], new Set())[0]!.length, where).toBeLessThanOrEqual(MAX_DEFINED);
          expect(text, where).not.toMatch(/[㐀-鿿]/); // 한자
          expect(text, where).not.toMatch(/…|\.\.\./);
          expect(text, where).not.toContain('당신');
          expect(text, where).not.toMatch(/undefined|null|NaN/);
          expect(text, where).not.toMatch(/충|원진/);
          expect(text, where).not.toMatch(/\d점/);
          expect(text, where).not.toMatch(/ {2,}|\{|\}/);
          for (const g of grades) expect(text.includes(g), `${where} — 등급 낱말 '${g}'`).toBe(false);
          if (!name) expect(text, where).not.toContain('님');
          else expect(text, where).not.toContain('님님');
        });
        // 한 사람의 일곱 문장은 서로 다르고, 12자를 넘는 같은 문장이 두 카드에 나오지 않는다
        expect(new Set(list).size, label(chart)).toBe(KEYS.length);
        const sentences = list.flatMap((t) => t.split(/(?<=[.!?])\s+/)).filter((s) => s.length > 12);
        expect(new Set(sentences).size, `${label(chart)} 문장 반복`).toBe(sentences.length);
      }
    });
  }

  it('가짓수가 설계 하한을 넘는다', () => {
    for (const [i, key] of KEYS.entries()) {
      const distinct = new Set(charts.map((c) => facts(c, '서윤')[i]!));
      expect(distinct.size, key).toBeGreaterThanOrEqual(MIN_DISTINCT[key]);
    }
  });

  it('자리 구절로 센 글자 수가 십성 개수와 같다', () => {
    for (const chart of charts) {
      const g = groupCount(chart);
      for (const group of GROUPS) expect(spotCount(groupSpots(chart, group)), `${label(chart)} ${group}`).toBe(g[group]);
      for (const [tg, n] of Object.entries(chart.tenGodCount) as [TenGod, number][]) expect(spotCount(tenGodSpots(chart, tg)), `${label(chart)} ${tg}`).toBe(n);
      if (!chart.hourKnown) expect(GROUPS.every((group) => groupSpots(chart, group).every((s) => s.position !== 'hour'))).toBe(true);
    }
  });

  it('문장의 숫자가 원국과 맞는다: 재성·배우자성 개수, 일간 오행, 시간 모름의 글자 수', () => {
    const EL = { wood: '목', fire: '화', earth: '토', metal: '금', water: '수' } as const;
    for (const chart of charts) {
      const g = groupCount(chart);
      const [wealth, love, career, health, tenGods] = facts(chart, '서윤') as [string, string, string, string, string];
      if (g.재성 > 0) expect(wealth, label(chart)).toContain(`${g.재성}개가 `);
      else expect(wealth, label(chart)).toContain('가운데에는 없어요');
      const spouse = chart.input.gender === 'male' ? '재성' : '관성';
      expect(love, label(chart)).toContain(`배우자성에 해당하는 ${spouse}`);
      if (g[spouse] > 0) expect(love, label(chart)).toContain(`${g[spouse]}개이고`);
      for (const k of ['관성', '식상', '인성'] as const) expect(career, label(chart)).toContain(k);
      expect(health, label(chart)).toContain(`일간은 ${EL[chart.dayMaster.element]} 기운이고, ${chart.hourKnown ? '여덟' : '여섯'} 글자`);
      expect(tenGods, label(chart)).toContain(`일간을 뺀 ${chart.hourKnown ? '일곱' : '다섯'} 글자`);
      expect(wealth + love + career + tenGods, label(chart)).not.toContain(chart.hourKnown ? '다섯 글자' : '일곱 글자');
      if (!chart.hourKnown) expect(facts(chart, '서윤').join(' '), label(chart)).not.toContain('태어난 시각');
    }
  });

  it('대운: 정의 문장으로 시작하지 않고, 지금 대운의 한글 간지와 시작·끝 연도를 담는다', () => {
    const year = NOW.getFullYear();
    let withCurrent = 0;
    for (const chart of charts) {
      const text = sajuLockFact('daeun', chart, { now: NOW, name: '서윤' });
      expect(text.startsWith('대운은 태어난 달의 기둥에서')).toBe(false);
      const current = chart.daeun.periods.slice(0, 8).find((p) => year >= p.startYear && year <= p.endYear);
      if (!current) continue;
      withCurrent += 1;
      expect(text, label(chart)).toContain(`${current.ganzhi.hangul} 대운`);
      expect(text, label(chart)).toContain(`${current.startYear}~${current.endYear}년`);
      expect(text, label(chart)).toContain(`만 ${current.startAge}세부터 ${current.endAge}세까지`);
      expect(text, label(chart)).toContain(current.stemTenGod);
    }
    expect(withCurrent).toBeGreaterThan(350);
  });

  it('대운이 아직 시작되지 않은 나이와 여덟 대운을 지난 나이에도 문장이 나온다', () => {
    const child = calculateSaju({ calendar: 'solar', year: 2025, month: 3, day: 14, hour: 10, minute: 0, gender: 'female' });
    const elder = calculateSaju({ calendar: 'solar', year: 1930, month: 8, day: 2, hour: null, minute: null, gender: 'male' });
    for (const name of ['서윤', null]) {
      const before = sajuLockFact('daeun', child, { now: NOW, name });
      expect(before).toContain(`첫 대운은 만 ${child.daeun.startAge}세인 ${child.daeun.periods[0]!.startYear}년에 시작하는 ${child.daeun.periods[0]!.ganzhi.hangul} 대운이에요.`);
      expect(sajuLockFact('year', child, { now: NOW, name, year: 2027 })).toContain('보다 앞에 있어요.');
      const after = sajuLockFact('daeun', elder, { now: NOW, name });
      expect(after).toContain('여덟 번째인');
      expect(sajuLockFact('year', elder, { now: NOW, name, year: 2027 })).toContain('여덟 번째 대운이 끝난 뒤에 있어요.');
      for (const chart of [child, elder]) {
        for (const key of KEYS) {
          const text = sajuLockFact(key, chart, { now: NOW, name });
          expect(text.length, `${key}: ${text}`).toBeGreaterThan(0);
          expect(text.length, `${key}: ${text}`).toBeLessThanOrEqual(MAX_PLAIN);
          expect(text, key).toMatch(/요\.$/);
          expect(text, key).not.toMatch(/undefined|null|NaN/);
          if (!name) expect(text, key).not.toContain('님');
        }
      }
    }
  });

  it('그해 운세: 대상 연도의 간지와 십성을 담고, 연도를 주지 않으면 운세 대상 연도를 쓴다', () => {
    for (const chart of charts.slice(0, 60)) {
      const text = sajuLockFact('year', chart, { now: NOW, name: null, year: 2027 });
      expect(text.startsWith('2027년은 정미년이고, 천간 정은 이 사주에서 ')).toBe(true);
      // 2026-12-24 의 운세 대상 연도는 2027년(10월부터 다음 해)
      expect(sajuLockFact('year', chart, { now: NOW, name: null })).toBe(text);
      const other = sajuLockFact('year', chart, { now: NOW, name: null, year: 2028 });
      expect(other.startsWith('2028년은 무신년이고, 천간 무는 이 사주에서 ')).toBe(true);
      const at = chart.daeun.periods.slice(0, 8).find((p) => p.startYear <= 2027 && 2027 <= p.endYear);
      if (at) expect(text).toContain(`이 해는 ${at.ganzhi.hangul} 대운의 `);
    }
  });

  it('무료 화면의 글·요약과 12자를 넘게 겹치는 구간이 없다(60개, 화면과 같은 순서로 용어 뜻을 붙인 뒤)', () => {
    const SPAN = 13;
    for (const chart of charts.slice(0, 60)) {
      for (const name of ['서윤', null]) {
        const r = buildBasicReading(chart, { access: 'none', now: NOW, name });
        const freeSecs = r.sections.filter((s) => FREE.includes(s.key));
        const freeLines = [
          r.headline,
          ...(r.keyPoints ?? []).map((k) => k.text),
          ...freeSecs.flatMap((s) => [s.summary, ...s.paragraphs, ...(s.tips ?? [])]),
          ...r.sections.filter((s) => s.locked).map((s) => s.summary),
        ].filter(Boolean);
        const grams = new Set<string>();
        for (const line of freeLines) for (let i = 0; i + SPAN <= line.length; i++) grams.add(line.slice(i, i + SPAN));
        // 무료 섹션에서 이미 설명된 용어를 다시 세고, 그 뒤에 사실 한 줄이 놓일 때의 글을 만든다
        const defined = new Set<string>();
        defineTerms(freeSecs.flatMap((s) => s.paragraphs), defined);
        const shown = defineTerms(facts(chart, name), defined);
        shown.forEach((text, k) => {
          expect(text.length, `${label(chart)} ${KEYS[k]}`).toBeLessThanOrEqual(MAX_DEFINED);
          for (let i = 0; i + SPAN <= text.length; i++) {
            const span = text.slice(i, i + SPAN);
            expect(grams.has(span), `${label(chart)} ${KEYS[k]} — 무료 글과 겹침: '${span}'`).toBe(false);
          }
        });
        // 한 화면에 같은 문장이 두 번 나오지 않는다(plain-reading.test.ts 와 같은 기준)
        const sentences = [...freeLines, ...shown].flatMap((l) => l.split(/(?<=[.!?…])\s+/)).map((x) => x.trim()).filter((x) => x.length > 12);
        expect(new Set(sentences).size, `${label(chart)} 화면 문장 반복`).toBe(sentences.length);
      }
    }
  });
});

describe('sajuLockToc — 잠금 카드의 목차', () => {
  it("항목은 2~4개이고 비어 있지 않으며 '시기별'이 없다", () => {
    for (const chart of charts) {
      for (const key of KEYS) {
        const toc = sajuLockToc(key, chart);
        expect(toc.length, `${label(chart)} ${key}`).toBeGreaterThanOrEqual(2);
        expect(toc.length, `${label(chart)} ${key}`).toBeLessThanOrEqual(4);
        expect(new Set(toc).size).toBe(toc.length);
        for (const item of toc) {
          expect(item.trim().length).toBeGreaterThan(0);
          expect(item).not.toContain('시기별');
          expect(item).not.toMatch(/[㐀-鿿]|…|[.!?]$/);
        }
      }
    }
  });

  it('본문에 실제로 있는 문단만 항목으로 낸다', () => {
    let noSpouse = 0;
    let hasSpouse = 0;
    for (const chart of charts) {
      const g = groupCount(chart);
      const spouse = g[chart.input.gender === 'male' ? '재성' : '관성'];
      const love = sajuLockToc('love', chart);
      if (spouse === 0) {
        noSpouse += 1;
        expect(love).toContain('인연이 닿기 쉬운 때를 보는 방법');
      } else {
        hasSpouse += 1;
        expect(love.some((t) => t.includes('인연이 닿기 쉬운 때'))).toBe(false);
      }
      const wealth = sajuLockToc('wealth', chart);
      expect(wealth.includes('재능을 수입으로 연결하는 방법')).toBe(g.식상 >= 2);
      expect(wealth.includes('돈이 얽히는 관계에서 지킬 점')).toBe(g.비겁 >= 3);
      const career = sajuLockToc('career', chart);
      if (g.관성 < 2) expect(career.some((t) => t.includes('조직과 제도'))).toBe(false);
      if (g.식상 < 2) expect(career.some((t) => t.includes('자신의 방식'))).toBe(false);
      if (g.인성 < 2) expect(career.some((t) => t.includes('전문성'))).toBe(false);
      expect(sajuLockToc('tenGods', chart).includes('없는 무리가 뜻하는 것')).toBe(GROUPS.some((k) => g[k] === 0));
      const health = sajuLockToc('health', chart);
      const none = Object.values(chart.elements.count).some((n) => n === 0);
      const many = Object.values(chart.elements.count).some((n) => n >= 3);
      expect(health.some((t) => t.includes('없는 기운'))).toBe(none);
      expect(health.some((t) => t.includes('많은 기운'))).toBe(many);
    }
    expect(noSpouse).toBeGreaterThan(0);
    expect(hasSpouse).toBeGreaterThan(0);
  });
});

describe('sajuLockKeyOf — 섹션 key 를 잠금 문장의 key 로', () => {
  it("'year2027' 은 'year' 로, 잠금 대상이 아닌 섹션은 null 로 바꾼다", () => {
    expect(sajuLockKeyOf('wealth')).toBe('wealth');
    expect(sajuLockKeyOf('tenGods')).toBe('tenGods');
    expect(sajuLockKeyOf('year2027')).toBe('year');
    expect(sajuLockKeyOf('personality')).toBeNull();
    expect(sajuLockKeyOf('yearly')).toBeNull();
  });
});
