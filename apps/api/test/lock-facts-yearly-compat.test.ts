/**
 * 신년운세·궁합 잠금 섹션의 사실 한 줄 — 모든 입력 조합에서 문장이 비지 않고, 길이 한도 안이며,
 * 한자·말줄임표·'당신'·undefined·불안을 주는 용어·등급 낱말이 없고, 한 화면의 문장이 서로 겹치지 않는지 본다.
 *
 * 가짓수 실측(2026-12-24, 아래와 같은 방식의 가상 사주 400개·2027년, 이름 6가지 가운데 2가지는 이름 없음):
 * - 신년운세 서로 다른 문장: 재물 130, 애정 225, 직장 150, 건강 283 (이름을 지운 틀로는 70, 146, 83, 207)
 * - 길이: 용어 뜻이 붙기 전 최대 105자, 붙은 뒤 최대 168자
 * - 궁합(가상 400쌍): strengths 7, cautions 29, advice 4 — 요인 개수와 등급만 쓰는 문장이라 가짓수가 적다
 *
 * 2026-12-24 화면 연결(w4-a) 때 더한 입력: 화면에 이미 보이는 값(분야 점수의 순서, 등급 이름, 요약의 개수)을 되풀이하지 않도록
 * 신년운세는 yearTouch(그해 간지의 두 글자가 분야의 십성 무리에 해당하는지, 없으면 원국에서 놓인 기둥),
 * 궁합은 요인이 나온 자리(restPositiveSources·negativeSources)와 두 사람의 일간(people)을 받는다. 받지 않으면 위의 옛 문장 그대로다.
 */
import { calculateSaju, evaluateFortune, yearPillarOf, type BirthInput } from '@saju/core';
import { describe, expect, it } from 'vitest';
import { YEAR_LOCK_LABEL, compatLockFact, compatSourceOf, yearlyLockFact, yearlyNatalOf, yearlyRankOf, yearlyTouchOf, type CompatSource, type YearCategoryKey } from '../src/modules/interpretation/lockFacts/yearlyCompat.js';
import { COMPAT_GRADE_LABEL, defineTerms } from '../src/modules/interpretation/reading.js';

const KEYS: YearCategoryKey[] = ['wealth', 'love', 'career', 'health'];
const RANKS = [1, 2, 3, 4] as const;
/** 용어 뜻이 붙기 전의 한도(설계안)와 붙은 뒤의 한도 */
const RAW_MAX = 110;
const DEFINED_MAX = 220;
/** 운의 등급 낱말(GRADE_PLAIN_LABEL·YEAR_GRADE_PLAIN 계열)과 불안을 주는 용어, 구매를 재촉하는 표현 */
const FORBIDDEN = /아주 좋음|좋음|보통|조심|쉬어 갈|충|원진|기신|지금 바로|서두르|놓치/;

function expectClean(text: string, max = RAW_MAX) {
  expect(text.trim().length, text).toBeGreaterThan(0);
  expect(text.length, text).toBeLessThanOrEqual(max);
  expect(text, text).not.toMatch(/[㐀-鿿]/);
  expect(text, text).not.toMatch(/…|\.\.\./);
  expect(text, text).not.toContain('당신');
  expect(text, text).not.toMatch(/undefined|null|NaN/);
  expect(text, text).not.toMatch(/ {2,}/);
  expect(text, text).not.toMatch(FORBIDDEN);
  expect(text, text).toMatch(/요\.$/);
}

const sentencesOf = (text: string) => text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);

/** 분야별 원국 값의 이름 — 애정은 남성 재성·여성 관성, 건강은 일간 오행의 한글 이름 */
const natalLabels = (key: YearCategoryKey) => (key === 'wealth' ? ['재성'] : key === 'career' ? ['관성'] : key === 'love' ? ['재성', '관성'] : ['목', '화', '토', '금', '수']);

describe('yearlyLockFact — 신년운세 분야', () => {
  it('분야 4 × 원국 개수 0~6 × 순서 1~4 × 동점 여부 × 이름 유무 × 시각 유무에서 비지 않고 한도 안이다', () => {
    let count = 0;
    for (const category of KEYS) {
      for (const natalLabel of natalLabels(category)) {
        for (let natalCount = 0; natalCount <= 6; natalCount++) {
          for (const rank of RANKS) {
            for (const tie of [undefined, '애정', '직장, 건강', ''] as const) {
              for (const name of ['서윤', '지후', '하은별', null]) {
                for (const hourKnown of [true, false, undefined]) {
                  const text = yearlyLockFact({
                    year: 2027,
                    category,
                    categoryLabel: YEAR_LOCK_LABEL[category],
                    name,
                    natalLabel,
                    natalCount,
                    rank,
                    tied: tie !== undefined,
                    ...(tie ? { tiedWith: tie } : {}),
                    ...(hourKnown === undefined ? {} : { hourKnown }),
                  });
                  expectClean(text);
                  // 최악의 경우(앞에서 아무 용어도 설명되지 않았을 때)에도 뜻이 붙은 뒤 한도 안이다
                  expect(defineTerms([text])[0]!.length, text).toBeLessThanOrEqual(DEFINED_MAX);
                  expect(sentencesOf(text)).toHaveLength(2);
                  if (name === null) expect(text, text).not.toContain('님');
                  else expect(text.startsWith(`${name}님`), text).toBe(true);
                  count += 1;
                }
              }
            }
          }
        }
      }
    }
    expect(count).toBeGreaterThan(5000);
  });

  it('개수와 순서가 입력과 맞는다', () => {
    const base = { year: 2027, name: '서윤', rank: 2 as const, tied: false };
    expect(yearlyLockFact({ ...base, category: 'wealth', categoryLabel: '재물', natalLabel: '재성', natalCount: 2 })).toBe(
      '서윤님 사주에는 재물과 관련해 보는 재성이 2개 있어요. 2027년 네 분야의 점수를 높은 순서로 놓으면 재물은 두 번째예요.',
    );
    expect(yearlyLockFact({ ...base, category: 'love', categoryLabel: '애정', natalLabel: '관성', natalCount: 0, rank: 4 })).toBe(
      '서윤님 사주의 여덟 글자 가운데 배우자성으로 보는 관성은 드러나 있지 않아요. 2027년 네 분야의 점수를 높은 순서로 놓으면 애정은 네 번째예요.',
    );
    expect(yearlyLockFact({ ...base, category: 'career', categoryLabel: '직장', natalLabel: '관성', natalCount: 1, hourKnown: false, rank: 1 })).toBe(
      '서윤님 사주에서 태어난 시각을 뺀 여섯 글자 가운데 직장과 관련해 보는 관성은 1개예요. 2027년 네 분야의 점수를 높은 순서로 놓으면 직장은 첫 번째예요.',
    );
    expect(yearlyLockFact({ ...base, category: 'health', categoryLabel: '건강', natalLabel: '화', natalCount: 3, rank: 3 })).toBe(
      '서윤님의 일간과 같은 화 기운은 사주의 여덟 글자 가운데 일간을 포함해 3개 있어요. 2027년 네 분야의 점수를 높은 순서로 놓으면 건강은 세 번째예요.',
    );
    // 일간 자신만 있을 때는 '1개 있어요' 대신 일간 하나라고 말한다
    expect(yearlyLockFact({ ...base, category: 'health', categoryLabel: '건강', natalLabel: '수', natalCount: 1 })).toContain('수 기운은 사주의 여덟 글자 가운데 일간 하나예요.');
  });

  it('이름이 없으면 주어를 바꾸고, 조사는 받침에 맞춘다', () => {
    const wealth = (name: string | null) => yearlyLockFact({ year: 2027, category: 'wealth', categoryLabel: '재물', name, natalLabel: '재성', natalCount: 1, rank: 1, tied: false });
    expect(wealth('서윤')).toMatch(/^서윤님 사주에는 /);
    expect(wealth('지후')).toMatch(/^지후님 사주에는 /);
    expect(wealth(null)).toMatch(/^이 사주에는 /);
    expect(wealth('  ')).toMatch(/^이 사주에는 /);
    const health = yearlyLockFact({ year: 2027, category: 'health', categoryLabel: '건강', name: null, natalLabel: '목', natalCount: 2, rank: 1, tied: false });
    expect(health).toMatch(/^일간과 같은 목 기운은 /);

    // 분야 이름 뒤의 은/는, 동점 분야 뒤의 과/와
    const tail = (categoryLabel: string, tiedWith?: string) =>
      yearlyLockFact({ year: 2028, category: 'wealth', categoryLabel, name: null, natalLabel: '재성', natalCount: 1, rank: 2, tied: tiedWith !== undefined, ...(tiedWith ? { tiedWith } : {}) });
    expect(tail('재물')).toContain('2028년 네 분야의 점수를 높은 순서로 놓으면 재물은 두 번째예요.');
    expect(tail('직장')).toContain('직장은 두 번째예요.');
    expect(tail('재물운')).toContain('재물운은 두 번째예요.');
    expect(tail('재물', '애정')).toContain('재물은 애정과 함께 두 번째예요.');
    expect(tail('재물', '직장, 건강')).toContain('재물은 직장, 건강과 함께 두 번째예요.');
    expect(tail('애정', '재물')).toContain('애정은 재물과 함께 두 번째예요.');
    // 동점인데 분야 이름을 받지 못한 경우
    expect(tail('재물', '')).toContain('재물은 점수가 같은 분야와 함께 두 번째예요.');
  });

  it('값이 비거나 어긋나게 들어와도 빈 문장이 되지 않는다', () => {
    for (const category of KEYS) {
      const text = yearlyLockFact({ year: 2027, category, categoryLabel: '', name: '', natalLabel: '', natalCount: Number.NaN, rank: 7 as unknown as 1, tied: true });
      expectClean(text);
      expect(text).not.toContain('님');
    }
    // 건강의 이름에 ' 기운'을 붙여 넘겨도 한 번만 쓴다
    expect(yearlyLockFact({ year: 2027, category: 'health', categoryLabel: '건강', name: null, natalLabel: '화 기운', natalCount: 2, rank: 1, tied: false })).toContain('같은 화 기운은');
  });

  it('yearlyRankOf — 같은 점수는 같은 순서이고 동점 분야의 이름을 준다', () => {
    expect(yearlyRankOf({ wealth: 70, love: 60, career: 50, health: 40 }, 'career')).toEqual({ rank: 3, tied: false });
    const scores = { wealth: 55, love: 62, career: 62, health: 40 };
    expect(yearlyRankOf(scores, 'love')).toEqual({ rank: 1, tied: true, tiedWith: '직장' });
    expect(yearlyRankOf(scores, 'career')).toEqual({ rank: 1, tied: true, tiedWith: '애정' });
    expect(yearlyRankOf(scores, 'wealth')).toEqual({ rank: 3, tied: false });
    expect(yearlyRankOf(scores, 'health')).toEqual({ rank: 4, tied: false });
    expect(yearlyRankOf({ wealth: 50, love: 50, career: 50, health: 50 }, 'health')).toEqual({ rank: 1, tied: true, tiedWith: '재물, 애정, 직장' });
  });
});

// ---------------------------------------------------------------------------
// 실제 원국으로 — 가상의 사주 400개(1965~2006년생, 고정 시드, 시간 모름 약 25%)
// ---------------------------------------------------------------------------

function births(n: number): BirthInput[] {
  let s = 20261224;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  return Array.from({ length: n }, () => {
    const unknown = rnd() < 0.25;
    return { calendar: 'solar', year: int(1965, 2006), month: int(1, 12), day: int(1, 28), hour: unknown ? null : int(0, 23), minute: unknown ? null : int(0, 59), gender: rnd() < 0.5 ? 'male' : 'female' } satisfies BirthInput;
  });
}

describe('yearlyLockFact — 가상의 사주 400개', () => {
  const NAMES = ['서윤', '지후', null, '민준', '하은', null];
  const YEAR = 2027;
  const rows = births(400).map((input, i) => {
    const chart = calculateSaju(input);
    const name = NAMES[i % NAMES.length]!;
    const ev = evaluateFortune(chart, yearPillarOf(YEAR), `year-${YEAR}`);
    const scores = { wealth: ev.scores.wealth, love: ev.scores.love, career: ev.scores.career, health: ev.scores.health };
    const facts = KEYS.map((key) => yearlyLockFact({ year: YEAR, category: key, categoryLabel: YEAR_LOCK_LABEL[key], name, ...yearlyNatalOf(chart, key), ...yearlyRankOf(scores, key) }));
    return { chart, name, scores, facts };
  });

  it('yearlyNatalOf 가 원국에서 센 값과 맞는다', () => {
    for (const { chart } of rows) {
      const c = chart.tenGodCount;
      expect(yearlyNatalOf(chart, 'wealth')).toEqual({ natalLabel: '재성', natalCount: c.편재 + c.정재, hourKnown: chart.hourKnown });
      expect(yearlyNatalOf(chart, 'career')).toEqual({ natalLabel: '관성', natalCount: c.편관 + c.정관, hourKnown: chart.hourKnown });
      // 배우자성 — 전통적으로 남성은 재성, 여성은 관성
      const male = chart.input.gender === 'male';
      expect(yearlyNatalOf(chart, 'love')).toEqual({ natalLabel: male ? '재성' : '관성', natalCount: male ? c.편재 + c.정재 : c.편관 + c.정관, hourKnown: chart.hourKnown });
      // 일간과 같은 오행 — 기둥의 천간·지지를 직접 세어 맞춰 본다(일간 포함)
      const pillars = [chart.pillars.year, chart.pillars.month, chart.pillars.day, ...(chart.pillars.hour ? [chart.pillars.hour] : [])];
      const same = pillars.flatMap((p) => [p.stem.element, p.branch.element]).filter((e) => e === chart.dayMaster.element).length;
      const health = yearlyNatalOf(chart, 'health');
      expect(health.natalCount).toBe(same);
      expect(health.natalCount).toBeGreaterThanOrEqual(1);
      expect(health.natalLabel).toMatch(/^[목화토금수]$/);
    }
  });

  it('모든 문장이 비지 않고 한도 안이며, 이름이 없으면 님이 없다', () => {
    expect(rows.filter((r) => !r.chart.hourKnown).length).toBeGreaterThan(60);
    for (const { name, facts } of rows) {
      for (const text of facts) {
        expectClean(text);
        if (name === null) expect(text, text).not.toContain('님');
      }
      // 한 화면에 함께 보일 때 — 앞 분야에서 설명된 용어는 다시 풀지 않는다
      for (const text of defineTerms(facts)) expect(text.length, text).toBeLessThanOrEqual(DEFINED_MAX);
    }
  });

  it('시각을 모르는 사주는 여섯 글자로 셌다고 밝히고, 아는 사주는 그 말이 없다', () => {
    for (const { chart, facts } of rows) {
      for (const text of facts) expect(text.includes('태어난 시각을 뺀 여섯 글자'), text).toBe(!chart.hourKnown);
    }
  });

  it('한 사람의 네 분야 문장은 모두 다르고, 12자를 넘는 같은 문장 조각이 없다', () => {
    for (const { facts } of rows) {
      expect(new Set(facts).size).toBe(4);
      const long = facts.flatMap(sentencesOf).filter((s) => s.length > 12);
      expect(new Set(long).size, facts.join(' / ')).toBe(long.length);
    }
  });

  it('순서 문장이 점수와 맞는다', () => {
    const ordinal = ['첫 번째', '두 번째', '세 번째', '네 번째'];
    for (const { scores, facts } of rows) {
      KEYS.forEach((key, i) => {
        const higher = KEYS.filter((k) => scores[k] > scores[key]).length;
        expect(facts[i], facts[i]).toMatch(new RegExp(`${ordinal[higher]}예요\\.$`));
        const tied = KEYS.some((k) => k !== key && scores[k] === scores[key]);
        expect(facts[i]!.includes('함께'), facts[i]).toBe(tied);
      });
    }
  });

  it('분야마다 서로 다른 문장이 30가지 이상 나온다', () => {
    KEYS.forEach((_key, i) => {
      expect(new Set(rows.map((r) => r.facts[i])).size).toBeGreaterThanOrEqual(30);
    });
  });
});

describe('yearlyLockFact — 그해 간지와 분야를 잇는 꼬리(yearTouch)', () => {
  const base = { year: 2027, name: '서윤', rank: 2 as const, tied: false };
  const touch = { ganzhi: '정미', stem: '정', branch: '미', stemHit: false, branchHit: false };

  it('그해 글자가 해당하면 그 글자를, 둘 다 해당하면 모두라고 말한다', () => {
    expect(yearlyLockFact({ ...base, category: 'wealth', categoryLabel: '재물', natalLabel: '재성', natalCount: 2, yearTouch: { ...touch, branchHit: true } })).toBe(
      '서윤님 사주에는 재물과 관련해 보는 재성이 2개 있어요. 2027년 정미년의 두 글자 가운데 지지 미가 재성에 해당해요.',
    );
    expect(yearlyLockFact({ ...base, category: 'career', categoryLabel: '직장', natalLabel: '관성', natalCount: 0, yearTouch: { ...touch, stemHit: true } })).toBe(
      '서윤님 사주의 여덟 글자 가운데 직장과 관련해 보는 관성은 드러나 있지 않아요. 2027년 정미년의 두 글자 가운데 천간 정이 관성에 해당해요.',
    );
    expect(yearlyLockFact({ ...base, category: 'love', categoryLabel: '애정', natalLabel: '재성', natalCount: 1, yearTouch: { ...touch, stemHit: true, branchHit: true } })).toContain(
      '2027년 정미년의 천간 정과 지지 미는 모두 배우자성에 해당해요.',
    );
    expect(yearlyLockFact({ ...base, category: 'health', categoryLabel: '건강', natalLabel: '화', natalCount: 3, yearTouch: { ...touch, stemHit: true } })).toContain('2027년 정미년의 두 글자 가운데 천간 정이 화 기운의 글자예요.');
  });

  it('그해 글자에 없으면 원국에서 놓인 기둥을, 원국에도 없으면 그해에도 없다고 말한다', () => {
    expect(yearlyLockFact({ ...base, category: 'wealth', categoryLabel: '재물', natalLabel: '재성', natalCount: 1, yearTouch: { ...touch, natalWhere: '태어난 달의 기둥' } })).toBe(
      '서윤님 사주에는 재물과 관련해 보는 재성이 1개 있어요. 이 재성은 태어난 달의 기둥에 놓여 있어요.',
    );
    // 재물과 애정이 같은 재성을 볼 때 두 카드의 문장이 같아지지 않는다
    expect(yearlyLockFact({ ...base, category: 'love', categoryLabel: '애정', natalLabel: '재성', natalCount: 1, yearTouch: { ...touch, natalWhere: '태어난 달의 기둥' } })).toContain(
      '배우자성에 해당하는 이 글자는 태어난 달의 기둥에 놓여 있어요.',
    );
    expect(yearlyLockFact({ ...base, category: 'career', categoryLabel: '직장', natalLabel: '관성', natalCount: 0, yearTouch: touch })).toContain('2027년 정미년의 천간 정과 지지 미 가운데에도 관성에 해당하는 글자는 없어요.');
    expect(yearlyLockFact({ ...base, category: 'health', categoryLabel: '건강', natalLabel: '수', natalCount: 1, yearTouch: touch })).toContain('2027년 정미년의 천간 정과 지지 미 가운데 수 기운의 글자는 없어요.');
  });

  it('가상의 사주 400개 × 2027·2028년: 한도 안이고, 네 분야에 같은 문장이 없고, 순서 문장을 쓰지 않는다', () => {
    const NAMES = ['서윤', null, '지후'];
    const distinct = new Set<string>();
    births(400).forEach((input, i) => {
      const chart = calculateSaju(input);
      for (const year of [2027, 2028]) {
        const ev = evaluateFortune(chart, yearPillarOf(year), `year-${year}`);
        const facts = KEYS.map((key) => {
          const yearTouch = yearlyTouchOf(chart, year, key);
          // 지지는 본기 기준 — 그해 간지의 십성과 맞는다
          if (key === 'wealth') expect(yearTouch.stemHit).toBe(['편재', '정재'].includes(ev.pillar.stemTenGod));
          if (key === 'career') expect(yearTouch.branchHit).toBe(['편관', '정관'].includes(ev.pillar.branchTenGod));
          if (key === 'health') expect(yearTouch.natalWhere).toBeUndefined();
          return yearlyLockFact({ year, category: key, categoryLabel: YEAR_LOCK_LABEL[key], name: NAMES[i % 3]!, ...yearlyNatalOf(chart, key), ...yearlyRankOf(ev.scores, key), yearTouch });
        });
        for (const text of facts) {
          expectClean(text);
          expect(text).not.toMatch(/높은 순서|번째/);
          distinct.add(text.replace(/^[가-힣]+님/, ''));
        }
        for (const text of defineTerms(facts)) expect(text.length, text).toBeLessThanOrEqual(DEFINED_MAX);
        expect(new Set(facts).size).toBe(4);
        const long = facts.flatMap(sentencesOf).filter((s) => s.length > 12);
        expect(new Set(long).size, facts.join(' / ')).toBe(long.length);
      }
    });
    expect(distinct.size).toBeGreaterThanOrEqual(100);
  });
});

describe('compatLockFact — 요인이 나온 자리와 두 사람의 일간', () => {
  const input = { positiveCount: 4, shownPositiveCount: 2, negativeCount: 2, gradeLabel: '잘 맞는 사이' };

  it('compatSourceOf — 엔진 요인 key 를 자리 네 가지로 나눈다', () => {
    expect(compatSourceOf('stem_combine')).toBe('일간');
    expect(compatSourceOf('spouse_star_a')).toBe('일간');
    expect(compatSourceOf('day_branch_clash')).toBe('일지');
    expect(compatSourceOf('zodiac_wonjin')).toBe('띠');
    expect(compatSourceOf('complement_a_water')).toBe('오행 분포');
    expect(compatSourceOf('gisin_b')).toBe('오행 분포');
  });

  it('strengths — 무료 요약이 보여 주지 않은 요인이 나온 자리를 말한다', () => {
    expect(compatLockFact('strengths', { ...input, restPositiveSources: ['띠', '일지'] })).toBe(
      '두 사람의 사주에서 잘 맞는 관계로 계산된 요인은 4가지예요. 위의 요약에서 소개하지 않은 2가지는 서로의 일지와 띠를 견준 데서 나왔어요.',
    );
    // 남은 요인이 없으면 자리를 넘겨도 옛 문장 그대로다
    expect(compatLockFact('strengths', { ...input, positiveCount: 2, restPositiveSources: [] })).toBe('두 사람의 사주에서 잘 맞는 관계로 계산된 요인은 위의 요약에서 소개한 2가지예요.');
  });

  it('cautions — 조율이 필요한 요인이 나온 자리를 말한다', () => {
    expect(compatLockFact('cautions', { ...input, negativeSources: ['일간', '띠'] })).toBe('두 사람의 사주에서 조율이 필요한 쪽으로 계산된 요인 2가지는 서로의 일간과 띠를 견준 데서 나왔어요.');
    expect(compatLockFact('cautions', { ...input, negativeSources: ['일지', '일지'] })).toBe('두 사람의 사주에서 조율이 필요한 쪽으로 계산된 요인 2가지는 모두 서로의 일지를 견준 데서 나왔어요.');
    expect(compatLockFact('cautions', { ...input, negativeCount: 3, negativeSources: ['오행 분포', '일간', '일지'] })).toContain('3가지는 서로의 일간, 일지와 오행 분포를 견준 데서 나왔어요.');
    expect(compatLockFact('cautions', { ...input, negativeCount: 1, negativeSources: ['오행 분포'] })).toContain('1가지는 서로의 오행 분포를 견준 데서 나왔어요.');
    // 조율이 필요한 요인이 없으면 옛 문장 그대로다
    expect(compatLockFact('cautions', { ...input, negativeCount: 0, negativeSources: [] })).toContain('조율이 필요한 쪽으로 계산된 요인은 없어요.');
  });

  it('advice — 두 사람의 일간을 말하고 등급 이름을 되풀이하지 않는다', () => {
    expect(compatLockFact('advice', { ...input, people: { a: '서윤님', b: '지후님', stemA: '을목', stemB: '경금' } })).toBe(
      '서윤님의 일간은 을목, 지후님의 일간은 경금이에요. 조언은 두 사람의 사주로 계산한 궁합 등급에 맞춰 정리했어요.',
    );
    expect(compatLockFact('advice', { ...input, people: { a: '나', b: '상대', stemA: '정화', stemB: '계수' } })).toContain('나의 일간은 정화, 상대의 일간은 계수예요.');
    expect(compatLockFact('advice', { ...input, people: { a: '나', b: '상대', stemA: '갑목', stemB: '갑목' } })).toContain('두 사람의 일간은 모두 갑목이에요.');
  });

  it('자리와 일간을 모두 받은 모든 조합에서 비지 않고 한도 안이며, 세 문장이 서로 다르다', () => {
    const SOURCES: CompatSource[] = ['일간', '일지', '띠', '오행 분포'];
    for (let positiveCount = 0; positiveCount <= 6; positiveCount++) {
      for (let negativeCount = 0; negativeCount <= 4; negativeCount++) {
        for (let shownPositiveCount = 0; shownPositiveCount <= 2; shownPositiveCount++) {
          for (let mask = 1; mask < 16; mask++) {
            const picked = SOURCES.filter((_, i) => mask & (1 << i));
            const facts = (['strengths', 'cautions', 'advice'] as const).map((key) =>
              compatLockFact(key, {
                positiveCount,
                shownPositiveCount,
                negativeCount,
                gradeLabel: '맞춰 가면 좋은 사이',
                restPositiveSources: picked.slice(0, Math.max(0, positiveCount - shownPositiveCount)),
                negativeSources: picked.slice(0, negativeCount),
                people: { a: '하은별님', b: '상대', stemA: '무토', stemB: '임수' },
              }),
            );
            for (const text of facts) {
              expectClean(text, 120);
              expect(text).not.toContain('맞춰 가면 좋은 사이');
              expect(defineTerms([text])[0]!.length).toBeLessThanOrEqual(DEFINED_MAX);
            }
            expect(new Set(facts).size).toBe(3);
          }
        }
      }
    }
  });
});

describe('compatLockFact — 궁합 섹션', () => {
  const GRADES = Object.values(COMPAT_GRADE_LABEL);
  const SECTIONS = ['strengths', 'cautions', 'advice'] as const;

  it('요인 0~6개 × 무료로 보여 준 수 0~2 × 등급 전부에서 비지 않고 한도 안이며, 세 문장이 서로 다르다', () => {
    for (let positiveCount = 0; positiveCount <= 6; positiveCount++) {
      for (let negativeCount = 0; negativeCount <= 6; negativeCount++) {
        for (let shownPositiveCount = 0; shownPositiveCount <= 2; shownPositiveCount++) {
          for (const gradeLabel of [...GRADES, '']) {
            const input = { positiveCount, shownPositiveCount, negativeCount, gradeLabel };
            const facts = SECTIONS.map((key) => compatLockFact(key, input));
            for (const text of facts) {
              expectClean(text);
              expect(defineTerms([text])[0]!.length).toBeLessThanOrEqual(DEFINED_MAX);
              // 이름을 쓰지 않으므로 이름이 있든 없든('나'·'상대') 같은 문장이다
              expect(text, text).not.toMatch(/님|상대/);
            }
            expect(new Set(facts).size).toBe(3);
            const long = facts.flatMap(sentencesOf).filter((s) => s.length > 12);
            expect(new Set(long).size).toBe(long.length);
          }
        }
      }
    }
  });

  it('strengths — 무료 요약이 보여 준 수와 남은 수를 구분한다', () => {
    const input = { negativeCount: 1, gradeLabel: '잘 맞는 사이' };
    expect(compatLockFact('strengths', { ...input, positiveCount: 4, shownPositiveCount: 2 })).toBe('두 사람의 사주에서 잘 맞는 관계로 계산된 요인은 4가지이고, 그 가운데 2가지는 위의 요약에서 먼저 소개했어요.');
    expect(compatLockFact('strengths', { ...input, positiveCount: 2, shownPositiveCount: 2 })).toBe('두 사람의 사주에서 잘 맞는 관계로 계산된 요인은 위의 요약에서 소개한 2가지예요.');
    expect(compatLockFact('strengths', { ...input, positiveCount: 1, shownPositiveCount: 1 })).toContain('소개한 1가지예요.');
    expect(compatLockFact('strengths', { ...input, positiveCount: 0, shownPositiveCount: 0 })).toBe('두 사람의 사주에서 잘 맞는 관계로 두드러지게 계산된 요인은 따로 없어요.');
    // 보여 준 수가 전체보다 크게 들어와도 전체 수로 맞춘다
    expect(compatLockFact('strengths', { ...input, positiveCount: 1, shownPositiveCount: 2 })).toContain('소개한 1가지예요.');
    expect(compatLockFact('strengths', { ...input, positiveCount: 3, shownPositiveCount: 0 })).toBe('두 사람의 사주에서 잘 맞는 관계로 계산된 요인은 3가지예요.');
  });

  it('cautions — 섹션 요약(미리 알아 두면 좋은 점이 N가지 있어요)과 같은 말이 아니고 두 쪽의 개수를 함께 말한다', () => {
    const input = { shownPositiveCount: 2, gradeLabel: '잘 맞는 사이' };
    expect(compatLockFact('cautions', { ...input, positiveCount: 4, negativeCount: 2 })).toBe('두 사람의 사주에서 계산된 요인 가운데 잘 맞는 쪽은 4가지, 조율이 필요한 쪽은 2가지예요.');
    expect(compatLockFact('cautions', { ...input, positiveCount: 4, negativeCount: 0 })).toBe('두 사람의 사주에서 잘 맞는 쪽으로 계산된 요인은 4가지이고, 조율이 필요한 쪽으로 계산된 요인은 없어요.');
    expect(compatLockFact('cautions', { ...input, positiveCount: 0, negativeCount: 3 })).toBe('두 사람의 사주에서 조율이 필요한 쪽으로 계산된 요인은 3가지이고, 잘 맞는 쪽으로 두드러지게 계산된 요인은 없어요.');
    expect(compatLockFact('cautions', { ...input, positiveCount: 0, negativeCount: 0 })).toBe('두 사람의 사주에서 잘 맞는 쪽이나 조율이 필요한 쪽으로 두드러지게 계산된 요인은 없어요.');
    for (let n = 0; n <= 6; n++) expect(compatLockFact('cautions', { ...input, positiveCount: 2, negativeCount: n })).not.toContain('미리 알아 두면');
  });

  it('advice — 등급 이름을 그대로 담고 받침에 맞게 끝맺는다', () => {
    const input = { positiveCount: 3, shownPositiveCount: 2, negativeCount: 1 };
    for (const gradeLabel of GRADES) {
      expect(compatLockFact('advice', { ...input, gradeLabel })).toBe(`두 사람의 궁합 등급은 '${gradeLabel}'예요. 조언은 이 등급에 맞춰 정리했어요.`);
    }
    expect(compatLockFact('advice', { ...input, gradeLabel: '좋은 인연' })).toContain("'좋은 인연'이에요.");
    expect(compatLockFact('advice', { ...input, gradeLabel: '' })).toBe('조언은 두 사람의 사주로 계산한 궁합 등급에 맞춰 정리했어요.');
  });
});
