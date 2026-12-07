import { calculateSaju } from '@saju/core';
import { describe, expect, it } from 'vitest';
import { AI_PROMPT_INSTRUCTION, chartToAiPrompt } from '../sajuSummary';

/** 사주 요약의 'AI에 물어볼 글로 복사' — 구조화된 사주 데이터 글 */
describe('chartToAiPrompt', () => {
  const now = new Date('2026-12-03T03:00:00Z');
  const chart = calculateSaju({ calendar: 'solar', year: 1990, month: 5, day: 15, hour: 10, minute: 0, gender: 'female' });
  const text = chartToAiPrompt(chart, now);

  it('첫 줄은 간지를 다시 계산하지 말라는 지시문이다', () => {
    expect(text.split('\n')[0]).toBe(AI_PROMPT_INSTRUCTION);
    expect(AI_PROMPT_INSTRUCTION).toContain('간지를 새로 계산하지 말고');
  });

  it('원국 여덟 글자(천간·지지·오행·십성)를 시·일·월·년 순서로 담는다', () => {
    const p = chart.pillars;
    expect(text).toContain(`년주 ${p.year.ganzhi.hanja}(${p.year.ganzhi.hangul})`);
    expect(text).toContain(`월주 ${p.month.ganzhi.hanja}(${p.month.ganzhi.hangul})`);
    expect(text).toContain(`일주 ${p.day.ganzhi.hanja}(${p.day.ganzhi.hangul}): 천간 ${p.day.stem.hanja}(${p.day.stem.hangul})`);
    expect(text).toContain('일간(나)');
    expect(text).toContain(`지지 ${p.month.branch.hanja}(${p.month.branch.hangul})`);
    expect(text).toContain(p.month.branch.tenGod);
    expect(text.indexOf('시주 ')).toBeLessThan(text.indexOf('일주 '));
    expect(text.indexOf('월주 ')).toBeLessThan(text.indexOf('년주 '));
  });

  it('오행 개수·강약·용신(간이 억부)·대운 시작 나이·계산 기준을 담는다', () => {
    const count = chart.elements.count;
    expect(text).toContain(`목(木) ${count.wood} · 화(火) ${count.fire} · 토(土) ${count.earth} · 금(金) ${count.metal} · 수(水) ${count.water}`);
    expect(text).toContain(`${chart.strength.level} ${chart.strength.score}점`);
    expect(text).toContain('억부 중심의 간이 계산');
    expect(text).toContain(`대운수 ${chart.daeun.startAge}`);
    for (const d of chart.daeun.periods) expect(text).toContain(`${d.startAge}세~: ${d.ganzhi.hanja}`);
    expect(text.match(/← 지금/g)).toHaveLength(1);
    expect(text).toContain('출생지 경도 보정(지방평균태양시) · 기록된 시각보다 32분 이른 시각');
    expect(text).toContain('통자시');
    expect(text).toContain('입춘');
  });

  it('이름·생년월일·출생 시각·대운 시작 연도는 넣지 않는다', () => {
    expect(text).not.toMatch(/1990/);
    expect(text).not.toMatch(/05[.-]15|5월 15일/);
    expect(text).not.toMatch(/10:00/);
    for (const d of chart.daeun.periods) expect(text).not.toContain(String(d.startYear));
  });

  it('시간을 모르면 시주 없음과 정오 기준을 밝힌다', () => {
    const noHour = chartToAiPrompt(calculateSaju({ calendar: 'solar', year: 1990, month: 5, day: 15, hour: null, gender: 'male' }), now);
    expect(noHour).toContain('시주: 없음 (태어난 시간을 몰라 시주 없이 여섯 글자로 계산)');
    expect(noHour).toContain('생일 정오 기준');
  });

  it('고급 설정(진태양시·야자시·보정 없음)을 그대로 적는다', () => {
    const night = chartToAiPrompt(calculateSaju({ calendar: 'solar', year: 1990, month: 5, day: 15, hour: 23, minute: 50, gender: 'male', timeCorrection: 'trueSolar', ziHourRule: 'midnight' }), now);
    expect(night).toContain('진태양시');
    expect(night).toContain('야자시');
    const clock = chartToAiPrompt(calculateSaju({ calendar: 'solar', year: 1990, month: 5, day: 15, hour: 9, gender: 'male', timeCorrection: 'clock' }), now);
    expect(clock).toContain('보정 없음(시계 시각 그대로)');
  });
});
