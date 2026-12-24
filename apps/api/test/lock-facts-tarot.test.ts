/**
 * 타로 잠금 섹션의 사실 한 줄 — 78장·두 방향·모든 자리 이름에서 문장이 비지 않고, 장 수가 입력과 맞고,
 * 한자·말줄임표·'당신'·undefined 가 없으며, 한 리딩 안에서 문장이 서로 겹치지 않는지 본다.
 */
import { TAROT_SPREADS } from '@saju/shared';
import { describe, expect, it } from 'vitest';
import { DECK } from '../src/modules/tarot/content/index.js';
import { tarotActionsFact, tarotCompatSajuFact, tarotLinksFact, tarotPositionFact, tarotSajuFact, tarotStoryFact, type LockFactCard } from '../src/modules/tarot/lockFacts.js';

/** 자리 문장의 길이 한도(설계안)와 사실 한 줄 전체의 한도 */
const POSITION_MAX = 110;
const FACT_MAX = 220;

/** 모든 펼침의 자리 이름(겹치는 이름은 한 번만) */
const ALL_LABELS = [...new Set(Object.values(TAROT_SPREADS).flatMap((s) => s.positions.map((p) => p.label)))];
const CELTIC_LABELS = TAROT_SPREADS.celtic.positions.map((p) => p.label);

function cardAt(index: number, orientation: 'upright' | 'reversed', positionLabel: string): LockFactCard {
  const c = DECK[index]!;
  // 오행은 문장에 쓰지 않는 칸이라 고정값을 넣는다
  return { positionLabel, nameKo: c.nameKo, orientation, arcana: c.arcana, suit: c.suit, element: 'wood' };
}

/** 켈틱 10장 — 덱에서 일정한 간격으로 뽑고 일부만 역방향 */
function celticReading(start: number, step: number, reversedAt: number[]): LockFactCard[] {
  return CELTIC_LABELS.map((label, i) => cardAt((start + i * step) % DECK.length, reversedAt.includes(i) ? 'reversed' : 'upright', label));
}

function expectClean(text: string, max = FACT_MAX) {
  expect(text.trim().length, text).toBeGreaterThan(0);
  expect(text.length, text).toBeLessThanOrEqual(max);
  expect(text, text).not.toMatch(/[㐀-鿿]/);
  expect(text, text).not.toMatch(/…|\.\.\./);
  expect(text, text).not.toContain('당신');
  expect(text, text).not.toMatch(/undefined|null|NaN/);
  expect(text, text).not.toMatch(/ {2,}/);
  expect(text, text).toMatch(/요\.$/);
}

describe('tarotPositionFact — 자리별 풀이', () => {
  it('78장 × 두 방향 × 모든 자리 이름에서 비지 않고 110자 이하이며 카드와 자리 이름을 담는다', () => {
    expect(ALL_LABELS.length).toBeGreaterThanOrEqual(10);
    const others = [cardAt(0, 'upright', '다른 자리 1'), cardAt(30, 'reversed', '다른 자리 2'), cardAt(60, 'upright', '다른 자리 3'), cardAt(77, 'upright', '다른 자리 4')];
    for (let index = 0; index < DECK.length; index++) {
      for (const orientation of ['upright', 'reversed'] as const) {
        for (const label of ALL_LABELS) {
          const card = cardAt(index, orientation, label);
          const text = tarotPositionFact(card, [card, ...others]);
          expectClean(text, POSITION_MAX);
          expect(text).toContain(`'${label}' 자리에`);
          expect(text).toContain(`${card.nameKo} 카드는`);
          expect(text).toContain(orientation === 'reversed' ? '역방향으로 놓인' : '정방향으로 놓인');
        }
      }
    }
  });

  it('같은 종류 카드의 장 수가 입력과 맞는다', () => {
    const reading = celticReading(3, 7, [1, 4]);
    for (const card of reading) {
      const text = tarotPositionFact(card, reading);
      const expected = reading.filter((c) => (card.arcana === 'major' ? c.arcana === 'major' : c.arcana === 'minor' && c.suit === card.suit)).length;
      expect(text).toContain('이번에 뽑은 열 장 가운데');
      expect(text, text).toMatch(new RegExp(`카드는 ${expected}장이에요\\.$`));
      expect(text).toContain(card.arcana === 'major' ? '메이저 아르카나' : '슈트');
    }
  });

  it('메이저와 네 슈트를 구분해 말한다', () => {
    const major = cardAt(17, 'upright', '다가오는 것');
    const cup = cardAt(38, 'upright', '조언');
    const all = [major, cup, cardAt(0, 'upright', '지금 상황'), cardAt(40, 'reversed', '흐름'), cardAt(70, 'upright', '주변')];
    expect(tarotPositionFact(major, all)).toBe(
      `'다가오는 것' 자리에 정방향으로 놓인 ${major.nameKo} 카드는 인생의 큰 주제를 다루는 메이저 아르카나에 속하고, 이번에 뽑은 다섯 장 가운데 메이저 아르카나 카드는 2장이에요.`,
    );
    expect(tarotPositionFact(cup, all)).toBe(`'조언' 자리에 정방향으로 놓인 ${cup.nameKo} 카드는 감정과 관계를 다루는 컵 슈트에 속하고, 이번에 뽑은 다섯 장 가운데 컵 슈트의 카드는 2장이에요.`);
    const seen = new Set(['wands', 'cups', 'swords', 'pentacles'].map((suit) => tarotPositionFact({ ...cup, suit }, all).replace(/\d+장/, '')));
    expect(seen.size).toBe(4);
  });
});

describe('tarotStoryFact — 카드끼리 이어지는 이야기', () => {
  it('정방향과 역방향 장 수의 합이 입력 장 수와 같다', () => {
    for (const total of [3, 5, 10]) {
      for (let reversed = 1; reversed < total; reversed++) {
        const cards = Array.from({ length: total }, (_, i) => cardAt(i * 5, i < reversed ? 'reversed' : 'upright', ALL_LABELS[i]!));
        const text = tarotStoryFact(cards);
        expectClean(text);
        const up = Number(/정방향 카드는 (\d+)장/.exec(text)?.[1]);
        const down = Number(/역방향 카드는 .*?(\d+)장이에요/.exec(text)?.[1]);
        expect(up + down, text).toBe(total);
        expect(down, text).toBe(reversed);
        expect(text).toContain(`이번에 뽑은 ${total === 3 ? '세 장' : total === 5 ? '다섯 장' : '열 장'} 가운데`);
      }
    }
  });

  it('역방향이 세 장 이하이면 그 카드가 놓인 자리를 적는다', () => {
    const text = tarotStoryFact(celticReading(0, 7, [1, 7, 9]));
    expect(text).toBe("이번에 뽑은 열 장 가운데 정방향 카드는 7장이고, 역방향 카드는 '가로막는 것', '주변', '흐름의 방향' 자리의 3장이에요.");
    expect(tarotStoryFact(celticReading(0, 7, [0, 2, 4, 6]))).toBe('이번에 뽑은 열 장 가운데 정방향 카드는 6장, 역방향 카드는 4장이에요.');
  });

  it('모두 같은 방향이면 그렇게 말하고, 빈 입력에도 빈 문자열을 돌려주지 않는다', () => {
    const three = ['지금 상황', '흐름', '조언'].map((label, i) => cardAt(i, 'upright', label));
    expect(tarotStoryFact(three)).toBe('이번에 뽑은 세 장은 모두 정방향으로 놓였어요.');
    expect(tarotStoryFact(three.map((c) => ({ ...c, orientation: 'reversed' as const })))).toBe('이번에 뽑은 세 장은 모두 역방향으로 놓였어요.');
    expectClean(tarotStoryFact([]));
    expectClean(tarotStoryFact([three[0]!]));
  });
});

describe('tarotActionsFact — 지금 해 볼 수 있는 행동', () => {
  it('신호 자리가 있으면 행동과 신호를 가져오는 자리를 따로 말한다', () => {
    expect(tarotActionsFact(['가로막는 것', '다가오는 것'], '흐름의 방향')).toBe("행동 두 가지는 '가로막는 것'과 '다가오는 것' 자리의 카드에서, 다시 살펴볼 신호는 '흐름의 방향' 자리의 카드에서 가져와요.");
    expect(tarotActionsFact(['나의 태도', '조언'], '흐름')).toBe("행동 두 가지는 '나의 태도'와 '조언' 자리의 카드에서, 다시 살펴볼 신호는 '흐름' 자리의 카드에서 가져와요.");
  });

  it('신호 자리가 없으면 행동을 가져오는 자리만 말한다', () => {
    expect(tarotActionsFact(['지금의 나', 'A를 고르면', 'B를 고르면'], null)).toBe("행동 세 가지는 '지금의 나', 'A를 고르면', 'B를 고르면' 자리에 놓인 카드의 조언에서 가져와요.");
    expect(tarotActionsFact(['조언'], null)).toBe("행동 한 가지는 '조언' 자리에 놓인 카드의 조언에서 가져와요.");
  });

  it('모든 자리 이름 조합에서 문체 기준을 지키고 자리 이름을 담는다', () => {
    for (const a of ALL_LABELS) {
      for (const b of ALL_LABELS) {
        if (a === b) continue;
        const withSignal = tarotActionsFact([a, b], ALL_LABELS[0]!);
        expectClean(withSignal);
        expect(withSignal).toContain(`'${a}'`);
        expect(withSignal).toContain(`'${b}'`);
        // 받침에 맞는 조사 — 한글로 끝나는 자리 이름만 확인한다
        const code = a.charCodeAt(a.length - 1);
        if (code >= 0xac00 && code <= 0xd7a3) expect(withSignal).toContain(`'${a}'${(code - 0xac00) % 28 > 0 ? '과' : '와'} '${b}'`);
        expectClean(tarotActionsFact([a, b, ALL_LABELS[1]!], null));
      }
    }
    expectClean(tarotActionsFact([], null));
    expectClean(tarotActionsFact([], '흐름'));
    expectClean(tarotActionsFact(['조언'], '  '));
  });
});

describe('tarotLinksFact — 자리끼리 견주어 읽기', () => {
  it('쌍의 수와 첫 쌍의 제목을 말한다', () => {
    const celtic = ['지금 상황과 가로막는 것', '바탕과 바라는 것', '지나가는 것과 다가오는 것', '나의 태도와 주변', '바라는 것과 흐름의 방향'];
    expect(tarotLinksFact(celtic)).toBe("이번 펼침에서 견주어 읽는 자리는 다섯 쌍이고, 첫 쌍은 '지금 상황과 가로막는 것'이에요.");
    expect(tarotLinksFact(celtic.slice(3, 5))).toBe("이번 펼침에서 견주어 읽는 자리는 두 쌍이고, 첫 쌍은 '나의 태도와 주변'이에요.");
  });

  it("쌍이 하나면 '한 쌍이고, 그 쌍은'으로 쓰고 받침에 맞게 끝낸다", () => {
    expect(tarotLinksFact(['지금 상황과 흐름'])).toBe("이번 펼침에서 견주어 읽는 자리는 한 쌍이고, 그 쌍은 '지금 상황과 흐름'이에요.");
    expect(tarotLinksFact(['흐름과 나의 태도'])).toBe("이번 펼침에서 견주어 읽는 자리는 한 쌍이고, 그 쌍은 '흐름과 나의 태도'예요.");
  });

  it('쌍의 수가 달라도 문체 기준을 지키고, 빈 입력에도 빈 문자열을 돌려주지 않는다', () => {
    for (let n = 0; n <= 12; n++) {
      const titles = Array.from({ length: n }, (_, i) => `${ALL_LABELS[i]!}과 ${ALL_LABELS[i + 1]!}`);
      const text = tarotLinksFact(titles);
      expectClean(text);
      if (n > 0) expect(text).toContain(`'${titles[0]}'`);
    }
  });
});

describe('tarotSajuFact — 사주로 본 근거', () => {
  it('같은 오행의 카드가 있으면 장 수를, 없으면 없다고 말한다', () => {
    expect(tarotSajuFact({ name: '서윤', dayElementKo: '목', sameElementCount: 2, total: 10 })).toBe(
      '서윤님의 일간(태어난 날의 천간으로, 나 자신을 나타내는 글자)은 목 기운이고, 달달사주 기준으로 같은 목 기운에 대응하는 카드는 이번에 뽑은 열 장 가운데 2장이에요.',
    );
    expect(tarotSajuFact({ name: null, dayElementKo: '수', sameElementCount: 0, total: 5 })).toBe(
      '일간(태어난 날의 천간으로, 나 자신을 나타내는 글자)은 수 기운이고, 달달사주 기준으로 같은 수 기운에 대응하는 카드는 이번에 뽑은 카드 가운데 없어요.',
    );
  });

  it("모든 오행과 장 수에서 문체 기준을 지키고 '달달사주 기준으로'를 담는다", () => {
    for (const el of ['목', '화', '토', '금', '수']) {
      for (const total of [1, 3, 5, 10]) {
        for (let count = 0; count <= total; count++) {
          for (const name of ['서윤', '  ', null, '가나다라마바사아자차카타']) {
            const text = tarotSajuFact({ name, dayElementKo: el, sameElementCount: count, total });
            expectClean(text);
            expect(text).toContain('달달사주 기준으로');
            expect(text).toContain(`${el} 기운`);
            if (count > 0 && total > 1) expect(text).toContain(`${count}장이에요.`);
          }
        }
      }
    }
    // '목 기운'으로 넘겨도 '기운'이 겹치지 않는다
    expect(tarotSajuFact({ name: null, dayElementKo: '목 기운', sameElementCount: 1, total: 3 })).not.toContain('기운 기운');
  });
});

describe('한 리딩의 문장은 서로 모두 다르다', () => {
  it('켈틱 10장의 자리 문장 10개와 견주기·이야기·행동·사주 문장이 겹치지 않는다', () => {
    for (const [start, step, reversedAt] of [
      [0, 7, [1, 7, 9]],
      [22, 1, []],
      [5, 11, [0, 1, 2, 3, 4, 5]],
      [36, 3, [2]],
    ] as const) {
      const reading = celticReading(start, step, [...reversedAt]);
      const facts = [
        ...reading.map((card) => tarotPositionFact(card, reading)),
        tarotLinksFact(['지금 상황과 가로막는 것', '바탕과 바라는 것', '지나가는 것과 다가오는 것', '나의 태도와 주변', '바라는 것과 흐름의 방향']),
        tarotStoryFact(reading),
        tarotActionsFact(['가로막는 것', '다가오는 것'], '흐름의 방향'),
        tarotSajuFact({ name: '서윤', dayElementKo: '목', sameElementCount: 2, total: 10 }),
      ];
      for (const text of facts) expectClean(text);
      expect(new Set(facts).size).toBe(facts.length);
    }
  });
});

describe('tarotCompatSajuFact — 궁합 타로의 사주 섹션', () => {
  it('두 사람의 일간 오행과 그 오행에 대응하는 카드 수를 말하고, 이야기 섹션의 사실 한 줄과 다르다', () => {
    const text = tarotCompatSajuFact({ meName: '민수', partnerName: '지은', meElementKo: '금', partnerElementKo: '수', meCount: 1, partnerCount: 2, total: 5 });
    expect(text).toBe('민수님의 일간(태어난 날의 천간으로, 나 자신을 나타내는 글자)은 금 기운, 지은님의 일간은 수 기운이고, 달달사주 기준으로 이번에 뽑은 다섯 장 가운데 금 기운에 대응하는 카드는 1장, 수 기운에 대응하는 카드는 2장이에요.');
    expectClean(text);
    const five = [0, 1, 2, 3, 4].map((i) => cardAt(i * 9, i % 2 ? 'reversed' : 'upright', TAROT_SPREADS.compat.positions[i]!.label));
    expect(text).not.toBe(tarotStoryFact(five));
  });

  it('두 사람의 오행이 같으면 한 번만 세고, 이름이 없거나 값이 범위를 벗어나도 문장이 깨지지 않는다', () => {
    expect(tarotCompatSajuFact({ meName: '민수', partnerName: '지은', meElementKo: '화', partnerElementKo: '화 기운', meCount: 0, partnerCount: 0, total: 5 })).toMatch(/두 사람과 같은 화 기운에 대응하는 카드는 이번에 뽑은 다섯 장 가운데 없어요\.$/);
    expect(tarotCompatSajuFact({ meName: '민수', partnerName: '지은', meElementKo: '화', partnerElementKo: '화', meCount: 3, partnerCount: 3, total: 5 })).toMatch(/가운데 3장이에요\.$/);
    const loose = tarotCompatSajuFact({ meName: ' ', partnerName: '', meElementKo: '목', partnerElementKo: '토', meCount: 9, partnerCount: -1, total: 5 });
    expect(loose).toContain('나의 일간(');
    expect(loose).toContain('상대의 일간은 토 기운');
    expect(loose).toMatch(/목 기운에 대응하는 카드는 5장, 토 기운에 대응하는 카드는 0장이에요\.$/);
    expectClean(loose);
  });
});
