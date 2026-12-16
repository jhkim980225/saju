/**
 * 오늘의 운세 뽑기 — 오늘의 운세 응답에서 결과 카드 값 고르기, 하루 한 번 저장(사람별), 예전 형식 무시.
 */
import type { DailyFortuneDto } from '@saju/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { FORTUNE_DRAW_KEY, draftOwner, drawFromDaily, saveDraw, todaysDraw, type DrawRecord } from '../fortuneDraw';
import { storage } from '../storage';

const daily = {
  date: '2026-12-13',
  profileId: 'p1',
  dayPillar: { hanja: '丙午', hangul: '병오' },
  evaluation: { scores: { total: 72 } },
  gradeLabel: '좋음',
  headline: '하던 일에 속도가 붙기 쉬운 날이에요',
  lucky: { color: '초록', number: 3, direction: '동쪽', item: '나무 소품', time: '오전' },
  shareText: '오늘의 한마디',
  categories: [
    { key: 'total', label: '총운', score: 90, message: '' },
    { key: 'wealth', label: '재물운', score: 60, message: '' },
    { key: 'health', label: '건강운', score: 81, message: '' },
  ],
} as unknown as DailyFortuneDto;

describe('오늘의 운세 → 결과 카드 값', () => {
  it('점수·등급·한 줄·행운의 숫자·색·물건·공유 문구와 상담사를 고를 분야(총운 제외 최고 점수)만 남긴다', () => {
    const r = drawFromDaily(daily, { date: '2026-12-13', kind: 'profile', owner: 'u1:p1', name: '서윤' });
    expect(r).toEqual({
      v: 2,
      date: '2026-12-13',
      kind: 'profile',
      owner: 'u1:p1',
      name: '서윤',
      ganzhi: { hanja: '丙午', hangul: '병오' },
      score: 72,
      gradeLabel: '좋음',
      headline: '하던 일에 속도가 붙기 쉬운 날이에요',
      lucky: { number: 3, color: '초록', item: '나무 소품' },
      shareText: '오늘의 한마디',
      field: 'health',
    });
  });
});

describe('하루 한 번 저장', () => {
  afterEach(() => storage.remove(FORTUNE_DRAW_KEY));
  const base: DrawRecord = drawFromDaily(daily, { date: '2026-12-13', kind: 'profile', owner: 'u1:p1', name: '서윤' });
  const nobody = { userId: null, draft: null };

  it('저장한 사주의 운세는 같은 날, 같은 사용자에게만', () => {
    saveDraw(base);
    expect(storage.getJSON(FORTUNE_DRAW_KEY)).toEqual(base);
    expect(todaysDraw('2026-12-13', { userId: 'u1', draft: null })?.owner).toBe('u1:p1');
    expect(todaysDraw('2026-12-14', { userId: 'u1', draft: null })).toBeNull();
    expect(todaysDraw('2026-12-13', { userId: 'u2', draft: null })).toBeNull();
    expect(todaysDraw('2026-12-13', nobody)).toBeNull();
  });

  it('입력해 둔 생년월일의 운세는 같은 입력일 때만', () => {
    const a = { calendar: 'solar', year: 1995, month: 3, day: 14 };
    saveDraw({ ...base, kind: 'draft', owner: draftOwner(a) });
    expect(draftOwner(a)).toBe(draftOwner({ ...a }));
    expect(todaysDraw('2026-12-13', { userId: null, draft: draftOwner(a) })).not.toBeNull();
    expect(todaysDraw('2026-12-13', { userId: null, draft: draftOwner({ ...a, day: 15 }) })).toBeNull();
  });

  it('예전 형식(일진 일반 점괘)과 깨진 값은 무시한다', () => {
    storage.setJSON(FORTUNE_DRAW_KEY, { date: '2026-12-13', kind: 'general', owner: 'general', ganzhi: { hanja: '丙午', hangul: '병오' }, headline: '한 줄' });
    expect(todaysDraw('2026-12-13', nobody)).toBeNull();
    storage.setJSON(FORTUNE_DRAW_KEY, { date: '2026-12-13', kind: 'profile', owner: 'u1:p1', ganzhi: { hanja: '丙午', hangul: '병오' }, headline: '한 줄', name: '서윤' });
    expect(todaysDraw('2026-12-13', { userId: 'u1', draft: null })).toBeNull();
    storage.set(FORTUNE_DRAW_KEY, '{bad');
    expect(todaysDraw('2026-12-13', nobody)).toBeNull();
  });
});
