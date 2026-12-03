/**
 * '서로 끌리는 상대' — 일간과 천간합을 이루는 천간을 고르고, 그림 속 인물은 사용자와 반대 성별이다.
 */
import { calculateSaju, type BirthInput } from '@saju/core';
import { describe, expect, it } from 'vitest';
import { buildBasicReading, idealMatchOf } from '../src/modules/interpretation/reading.js';

const HANJA = '甲乙丙丁戊己庚辛壬癸';
const PAIRS: Record<string, string> = { 甲: '己', 己: '甲', 乙: '庚', 庚: '乙', 丙: '辛', 辛: '丙', 丁: '壬', 壬: '丁', 戊: '癸', 癸: '戊' };

describe('idealMatchOf', () => {
  it('열 개 일간 모두 천간합 짝을 고르고, 성별을 반대로 둔다', () => {
    const seen = new Set<number>();
    for (let day = 1; day <= 10; day++) {
      for (const gender of ['male', 'female'] as const) {
        const birth: BirthInput = { calendar: 'solar', year: 1990, month: 3, day, hour: 12, minute: 0, gender };
        const chart = calculateSaju(birth);
        const m = idealMatchOf(chart);
        expect(HANJA[m.stemIndex]).toBe(PAIRS[chart.dayMaster.hanja]);
        expect(m.name).toContain(HANJA[m.stemIndex]);
        expect(m.gender).toBe(gender === 'male' ? 'female' : 'male');
        seen.add(chart.dayMaster.index);
      }
    }
    expect(seen.size).toBe(10);
  });

  it('무료 결과에도 들어간다', () => {
    const chart = calculateSaju({ calendar: 'solar', year: 1995, month: 7, day: 15, hour: 9, minute: 0, gender: 'female' });
    const r = buildBasicReading(chart, { access: 'none' });
    expect(r.idealMatch?.gender).toBe('male');
    expect(r.idealMatch?.summary).toMatch(/요\.$/);
  });
});
