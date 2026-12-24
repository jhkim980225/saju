/**
 * 잠금 핵심 함수 — 잠긴 섹션의 응답이 허용 목록의 칸만 담는지, 사실 한 줄이 문단과 맞는지 본다.
 * 화면별 연결(사주 풀이·신년운세·궁합·타로)의 경계는 lock-boundary.test.ts 가 따로 본다.
 */
import type { ReadingSection } from '@saju/shared';
import { describe, expect, it } from 'vitest';
import { lock, syncLockFacts } from '../src/modules/interpretation/lock.js';

const ALLOWED = ['key', 'title', 'summary', 'paragraphs', 'toc', 'lockFact', 'locked', 'unlockProductId'];
const FACT = '사주에는 재성이 2개 있고, 태어난 달과 태어난 시각의 기둥에 놓여 있어요.';

/** 잠기면 빠져야 하는 칸을 모두 가진 섹션 */
function fullSection(): ReadingSection {
  return {
    key: 'wealth',
    title: '재물운',
    summary: '꾸준히 모으는 쪽이 잘 맞아요',
    paragraphs: ['첫 문단이에요.', '둘째 문단이에요.'],
    keywords: ['저축', '관리'],
    score: 72,
    tips: ['지출을 한 달 동안 적어 보세요.'],
    basis: '재성 2개, 식상 1개',
    toc: ['돈이 들어오는 방식', '지출 습관'],
    points: [{ label: '재물', text: '꾸준히 모으는 편이에요' }],
  };
}

describe('lock — 잠긴 섹션은 허용 목록의 칸만 담는다', () => {
  it('잠긴 결과의 칸이 허용 목록의 부분집합이다', () => {
    const out = lock(fullSection(), true, 'report_mini', { fact: FACT });
    for (const key of Object.keys(out)) expect(ALLOWED, key).toContain(key);
    expect(out.locked).toBe(true);
    expect(out.unlockProductId).toBe('report_mini');
    expect(out.key).toBe('wealth');
    expect(out.title).toBe('재물운');
    expect(out.summary).toBe('꾸준히 모으는 쪽이 잘 맞아요');
  });

  it('근거 줄·점수·키워드·해 볼 일·한눈에 보기는 남지 않는다', () => {
    const out = lock(fullSection(), true, 'report_mini', { fact: FACT });
    expect(out.basis).toBeUndefined();
    expect(out.score).toBeUndefined();
    expect(out.keywords).toBeUndefined();
    expect(out.tips).toBeUndefined();
    expect(out.points).toBeUndefined();
    // 본문은 사실 한 줄 하나뿐이고, 원래 문단은 응답 어디에도 없다
    expect(out.paragraphs).toEqual([FACT]);
    expect(out.lockFact).toBe(FACT);
    expect(JSON.stringify(out)).not.toContain('첫 문단');
    expect(JSON.stringify(out)).not.toContain('재성 2개, 식상 1개');
  });

  it("keep: ['score'] 이면 점수만 남는다", () => {
    const out = lock(fullSection(), true, 'fortune_yearly_2027', { fact: FACT, keep: ['score'] });
    expect(out.score).toBe(72);
    expect(out.basis).toBeUndefined();
    expect(out.keywords).toBeUndefined();
    expect(out.tips).toBeUndefined();
    expect(out.points).toBeUndefined();
    for (const key of Object.keys(out)) expect([...ALLOWED, 'score'], key).toContain(key);
    // 점수가 없는 섹션에는 칸을 만들지 않는다
    const { score: _score, ...noScore } = fullSection();
    expect('score' in lock(noScore, true, 'fortune_yearly_2027', { keep: ['score'] })).toBe(false);
  });

  it('사실 한 줄이 없으면 문단이 비고 lockFact 칸이 없다', () => {
    for (const opts of [undefined, {}, { fact: '' }, { fact: '   ' }]) {
      const out = lock(fullSection(), true, 'report_mini', opts);
      expect(out.paragraphs).toEqual([]);
      expect('lockFact' in out).toBe(false);
    }
  });

  it('목차는 넘긴 값이 먼저이고, 없으면 섹션의 목차를 쓰며, 둘 다 없으면 칸을 만들지 않는다', () => {
    expect(lock(fullSection(), true, 'report_mini', { toc: ['지금 대운의 흐름'] }).toc).toEqual(['지금 대운의 흐름']);
    expect(lock(fullSection(), true, 'report_mini').toc).toEqual(['돈이 들어오는 방식', '지출 습관']);
    const { toc: _toc, ...noToc } = fullSection();
    expect('toc' in lock(noToc, true, 'report_mini')).toBe(false);
  });

  it('잠그지 않으면 입력과 같은 참조를 돌려준다', () => {
    const section = fullSection();
    expect(lock(section, false, 'report_mini', { fact: FACT })).toBe(section);
  });

  it('잠가도 입력 섹션은 바뀌지 않는다', () => {
    const section = fullSection();
    lock(section, true, 'report_mini', { fact: FACT, keep: ['score'] });
    expect(section).toEqual(fullSection());
  });

  it('말줄임표를 붙이거나 길이를 자르지 않는다', () => {
    const long = `${FACT} `.repeat(6).trim();
    const out = lock(fullSection(), true, 'report_mini', { fact: long });
    expect(out.paragraphs[0]).toBe(long);
    expect(out.paragraphs[0]).not.toMatch(/…|\.\.\.$/);
  });
});

describe('syncLockFacts — 사실 한 줄을 첫 문단과 맞춘다', () => {
  it('첫 문단이 바뀌었으면 바뀐 글로 lockFact 를 맞춘다', () => {
    const locked = lock(fullSection(), true, 'report_mini', { fact: FACT });
    // 용어 뜻 붙이기가 끝난 상태를 흉내 낸다
    const defined = FACT.replace('재성이', '재성(재물·관리 능력을 상징)이');
    const input = [{ ...locked, paragraphs: [defined] }];
    const out = syncLockFacts(input);
    expect(out[0]!.lockFact).toBe(defined);
    expect(out[0]!.paragraphs).toEqual([defined]);
    // 입력은 그대로다
    expect(input[0]!.lockFact).toBe(FACT);
    expect(out).not.toBe(input);
  });

  it('문단이 비었으면 lockFact 칸을 지운다', () => {
    const locked = lock(fullSection(), true, 'report_mini', { fact: FACT });
    const input = [{ ...locked, paragraphs: [] }];
    const out = syncLockFacts(input);
    expect('lockFact' in out[0]!).toBe(false);
    expect(out[0]!.locked).toBe(true);
    expect(input[0]!.lockFact).toBe(FACT);
  });

  it('열린 섹션과 lockFact 가 없는 잠긴 섹션은 건드리지 않는다', () => {
    const open = fullSection();
    const lockedNoFact = lock(fullSection(), true, 'report_mini');
    const out = syncLockFacts([open, lockedNoFact]);
    expect(out[0]).toBe(open);
    expect(out[1]).toBe(lockedNoFact);
  });
});
