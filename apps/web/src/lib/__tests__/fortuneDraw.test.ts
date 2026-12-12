/**
 * 오늘의 점괘 뽑기 — 일진(천간·지지)으로 문장 고르기, 하루 한 번 저장(사람별).
 */
import { BRANCHES, STEMS, dayPillarOf } from '@saju/core';
import { afterEach, describe, expect, it } from 'vitest';
import { FORTUNE_DRAW_KEY, STEM_LINES, draftOwner, generalFortune, generalFortuneOf, josa, pillarRelation, saveDraw, todaysDraw, type DrawRecord } from '../fortuneDraw';
import { storage } from '../storage';

const stem = (h: string) => STEMS.find((s) => s.hanja === h)!;
const branch = (h: string) => BRANCHES.find((b) => b.hanja === h)!;
/** 육십갑자 — 천간과 지지의 음양이 같은 짝만 */
const SIXTY = Array.from({ length: 60 }, (_, i) => [STEMS[i % 10]!, BRANCHES[i % 12]!] as const);

describe('일진 → 점괘 문장', () => {
  it('천간·지지 오행 관계 다섯 가지', () => {
    expect(pillarRelation('fire', 'fire')).toBe('same'); // 丙午
    expect(pillarRelation('wood', 'water')).toBe('branchFeedsStem'); // 甲子: 수생목
    expect(pillarRelation('wood', 'fire')).toBe('stemFeedsBranch'); // 甲午: 목생화
    expect(pillarRelation('wood', 'earth')).toBe('stemControlsBranch'); // 甲辰: 목극토
    expect(pillarRelation('wood', 'metal')).toBe('branchControlsStem'); // 甲申: 금극목
  });

  it('천간마다 같은 오행·생·극 세 문장이 있고, 관계에 따라 그중 하나를 고른다', () => {
    expect(Object.keys(STEM_LINES).sort()).toEqual(STEMS.map((s) => s.hanja).sort());
    expect(generalFortune(stem('丙'), branch('午')).headline).toBe(STEM_LINES['丙']!.same);
    expect(generalFortune(stem('甲'), branch('子')).headline).toBe(STEM_LINES['甲']!.flow);
    expect(generalFortune(stem('甲'), branch('午')).headline).toBe(STEM_LINES['甲']!.flow);
    expect(generalFortune(stem('甲'), branch('辰')).headline).toBe(STEM_LINES['甲']!.check);
    expect(generalFortune(stem('甲'), branch('申')).headline).toBe(STEM_LINES['甲']!.check);
  });

  it('육십갑자 모두 문장이 있고, 천간마다 세 묶음이 모두 쓰인다', () => {
    const used = new Map<string, Set<string>>();
    for (const [s, b] of SIXTY) {
      const g = generalFortune(s, b);
      expect(g.headline.length).toBeGreaterThan(10);
      expect(g.basis).toMatch(/짜임이에요\.$/);
      expect(g.basis).not.toMatch(/undefined|\s{2}/);
      const group = Object.entries(STEM_LINES[s.hanja]!).find(([, v]) => v === g.headline)![0];
      used.set(s.hanja, (used.get(s.hanja) ?? new Set()).add(group));
    }
    for (const s of STEMS) expect([...used.get(s.hanja)!].sort(), s.hanja).toEqual(['check', 'flow', 'same']);
  });

  it('일진 짜임 설명 — 조사와 오행 이름', () => {
    expect(generalFortune(stem('丙'), branch('午')).basis).toBe('천간 병과 지지 오가 모두 화(火)에 속해, 같은 오행이 겹친 짜임이에요.');
    expect(generalFortune(stem('己'), branch('丑')).basis).toBe('천간 기와 지지 축이 모두 토(土)에 속해, 같은 오행이 겹친 짜임이에요.');
    expect(generalFortune(stem('甲'), branch('子')).basis).toBe('지지 자의 수(水)가 천간 갑의 목(木)을 생(生)하여 돕는 짜임이에요.');
    expect(generalFortune(stem('戊'), branch('申')).basis).toBe('천간 무의 토(土)가 지지 신의 금(金)을 생(生)하여 기운이 이어지는 짜임이에요.');
    expect(generalFortune(stem('庚'), branch('寅')).basis).toBe('천간 경의 금(金)이 지지 인의 목(木)을 극(剋)하여 제어하는 짜임이에요.');
    expect(generalFortune(stem('癸'), branch('巳')).basis).toBe('천간 계의 수(水)가 지지 사의 화(火)를 극(剋)하여 제어하는 짜임이에요.');
    expect(generalFortune(stem('甲'), branch('申')).basis).toBe('지지 신의 금(金)이 천간 갑의 목(木)을 극(剋)하여 견제하는 짜임이에요.');
    expect(josa('천간 무', '과', '와')).toBe('천간 무와');
    expect(josa('천간 갑', '과', '와')).toBe('천간 갑과');
  });

  it('날짜의 일진은 만세력 엔진으로 — 2000-01-01 은 무오일', async () => {
    const g = await generalFortuneOf('2000-01-01');
    expect(g.ganzhi).toEqual({ hanja: '戊午', hangul: '무오' });
    expect(g.relation).toBe('branchFeedsStem'); // 午(화)가 戊(토)를 생한다
    expect(g.headline).toBe(STEM_LINES['戊']!.flow);
    const dp = dayPillarOf({ year: 2026, month: 12, day: 13 });
    expect((await generalFortuneOf('2026-12-13')).ganzhi.hanja).toBe(STEMS[dp.stem]!.hanja + BRANCHES[dp.branch]!.hanja);
  });
});

describe('하루 한 번 저장', () => {
  afterEach(() => storage.remove(FORTUNE_DRAW_KEY));
  const base: DrawRecord = { date: '2026-12-13', kind: 'general', owner: 'general', ganzhi: { hanja: '丙午', hangul: '병오' }, headline: '한 줄', basis: '짜임' };
  const nobody = { userId: null, draft: null };

  it('사주 없이 본 점괘 — 같은 날이면 그대로, 다음 날이면 없음', () => {
    expect(todaysDraw('2026-12-13', nobody)).toBeNull();
    saveDraw(base);
    expect(storage.getJSON(FORTUNE_DRAW_KEY)).toEqual(base);
    expect(todaysDraw('2026-12-13', nobody)).toEqual(base);
    expect(todaysDraw('2026-12-14', nobody)).toBeNull();
  });

  it('저장한 사주의 점괘는 같은 사용자에게만', () => {
    saveDraw({ ...base, kind: 'profile', owner: 'u1:p1', name: '서윤' });
    expect(todaysDraw('2026-12-13', { userId: 'u1', draft: null })?.owner).toBe('u1:p1');
    expect(todaysDraw('2026-12-13', { userId: 'u2', draft: null })).toBeNull();
    expect(todaysDraw('2026-12-13', nobody)).toBeNull();
  });

  it('입력해 둔 생년월일의 점괘는 같은 입력일 때만', () => {
    const a = { calendar: 'solar', year: 1995, month: 3, day: 14 };
    saveDraw({ ...base, kind: 'draft', owner: draftOwner(a) });
    expect(draftOwner(a)).toBe(draftOwner({ ...a }));
    expect(todaysDraw('2026-12-13', { userId: null, draft: draftOwner(a) })).not.toBeNull();
    expect(todaysDraw('2026-12-13', { userId: null, draft: draftOwner({ ...a, day: 15 }) })).toBeNull();
  });

  it('깨진 값은 무시한다', () => {
    storage.set(FORTUNE_DRAW_KEY, '{bad');
    expect(todaysDraw('2026-12-13', nobody)).toBeNull();
    storage.setJSON(FORTUNE_DRAW_KEY, { date: '2026-12-13' });
    expect(todaysDraw('2026-12-13', nobody)).toBeNull();
  });
});
