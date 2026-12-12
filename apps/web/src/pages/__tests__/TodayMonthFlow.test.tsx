/**
 * 오늘 화면의 이달의 흐름 — 달력 렌더(등급 기호·점수·오늘 표시·범례), 날짜 선택으로 그날 운세 바꾸기,
 * 이전·다음 달 범위(지난달~다음 달), 이번 주 흐름도 한 달 요청으로 채우기(날마다 요청하지 않음). 비회원 입력(birthDraft) 기준.
 */
import type { DailyFortuneDto, FortuneMonthDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setStorageAdapter } from '@/lib/storage';
import { TodayPage } from '../TodayPage';

const GRADES = ['great', 'good', 'normal', 'caution', 'bad'] as const;
const LABEL = { great: '아주 좋은 날', good: '좋은 날', normal: '무난한 날', caution: '조심할 날', bad: '쉬어 가는 날' } as const;
const pad = (n: number) => String(n).padStart(2, '0');

const mocks = vi.hoisted(() => ({
  fortuneMonth: vi.fn(),
  dailyByBirth: vi.fn(),
  dailyByProfile: vi.fn(),
}));

vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return { ...real, api: { ...real.api, fortuneMonth: mocks.fortuneMonth, dailyByBirth: mocks.dailyByBirth, dailyByProfile: mocks.dailyByProfile } };
});
vi.mock('@/hooks/queries', () => ({
  useProfiles: () => ({ data: [], isFetched: true, isLoading: false }),
  useProducts: () => ({ data: [] }),
  useConfig: () => ({ data: undefined }),
  // 머리말 버튼 묶음(HeaderActions)·마이페이지 패널이 지갑을 읽는다
  useWallet: () => ({ data: undefined }),
}));
vi.mock('@/hooks/useSessionGate', () => ({ useSessionGate: () => ({ ready: true, failed: false, retry: () => {} }), SessionGateError: () => null }));

function monthDto(year: number, month: number): FortuneMonthDto {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    year,
    month,
    profileId: null,
    days: Array.from({ length: last }, (_, i) => {
      const grade = GRADES[i % 5]!;
      return { date: `${year}-${pad(month)}-${pad(i + 1)}`, score: 40 + i, grade, gradeLabel: LABEL[grade], headline: `${month}월 ${i + 1}일의 한 줄이에요` };
    }),
  };
}

function dailyDto(date: string): DailyFortuneDto {
  return {
    date,
    profileId: null,
    dayPillar: { hanja: '甲子', hangul: '갑자' },
    evaluation: { grade: 'good', scores: { total: 70, wealth: 70, love: 70, career: 70, health: 70, study: 70 } } as unknown as DailyFortuneDto['evaluation'],
    gradeLabel: '좋은 날',
    headline: `${date} 한 줄`,
    message: '지훈님, 오늘은 무난한 날이에요.',
    categories: [{ key: 'wealth', label: '돈', score: 70, message: '돈 관리가 순조로워요.' }],
    advice: '계획을 정리하세요.',
    lucky: { color: '흰색', number: 4, direction: '서쪽', item: '수첩', time: '오후' },
    shareText: '좋은 하루예요.',
  };
}

const mem = new Map<string, string>();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-03T03:00:00Z')); // KST 2026-12-03 목요일
  mem.clear();
  setStorageAdapter({ get: (k) => mem.get(k) ?? null, set: (k, v) => void mem.set(k, v), remove: (k) => void mem.delete(k) });
  mem.set('yd.birthDraft', JSON.stringify({ form: { name: '지훈' }, dto: { calendar: 'solar', year: 1992, month: 8, day: 20, hour: 9, minute: 15, gender: 'male' } }));
  mocks.fortuneMonth.mockImplementation(async (b: { year: number; month: number }) => monthDto(b.year, b.month));
  mocks.dailyByBirth.mockImplementation(async (_birth: unknown, date: string) => dailyDto(date));
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

async function renderToday() {
  const router = createMemoryRouter([{ path: '/today', element: createElement(TodayPage) }], { initialEntries: ['/today'] });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(createElement(QueryClientProvider, { client: qc }, createElement(RouterProvider, { router })));
}

describe('오늘 화면 — 이달의 흐름', () => {
  it('이번 달 달력에 날마다 등급(기호와 이름)·점수를 그리고 오늘을 표시한다', async () => {
    await renderToday();
    const grid = await screen.findByRole('grid', { name: '2026년 12월' });
    const days = await within(grid).findAllByRole('button', { name: /점$/ });
    expect(days).toHaveLength(31);
    // 12월 1일 = great, 3일 = normal(오늘)
    expect(within(grid).getByRole('button', { name: '2026년 12월 1일 화요일, 아주 좋은 날 40점' })).toHaveTextContent('◎');
    const today = within(grid).getByRole('button', { name: '2026년 12월 3일 목요일 오늘, 무난한 날 42점' });
    expect(today).toHaveAttribute('aria-pressed', 'true');
    expect(today).toHaveAttribute('title', '12월 3일의 한 줄이에요');
    // 색만으로 구분하지 않는다 — 범례에 기호와 이름
    const legend = screen.getByRole('list', { name: '등급 표시' });
    for (const g of GRADES) expect(legend).toHaveTextContent(LABEL[g]);
    for (const mark of ['◎', '○', '·', '△', '▽']) expect(legend).toHaveTextContent(mark);
  });

  it('이번 주 흐름도 한 달 요청으로 채운다 — 날마다 /fortune/daily 를 부르지 않는다', async () => {
    await renderToday();
    const week = await screen.findAllByRole('button', { name: /^[월화수목금토일]요일 [1-9]\d*점$/ });
    expect(week).toHaveLength(7);
    // 이번 주(11/30~12/6)는 11월·12월에 걸쳐 두 달을 받는다. 오늘 본문만 daily 로 받는다
    await waitFor(() => expect(mocks.dailyByBirth).toHaveBeenCalledTimes(1));
    const months = mocks.fortuneMonth.mock.calls.map(([b]) => `${b.year}-${b.month}`);
    expect(new Set(months)).toEqual(new Set(['2026-11', '2026-12']));
    expect(mocks.fortuneMonth.mock.calls[0]![0]).toHaveProperty('birth');
    // 월요일 = 11월 30일(11월 데이터의 30번째 날: 40+29점)
    expect(week[0]).toHaveAccessibleName('월요일 69점');
  });

  it('날짜를 누르면 그날 운세로 바뀌고 맨 위로 올라간다', async () => {
    const user = userEvent.setup();
    await renderToday();
    const grid = await screen.findByRole('grid', { name: '2026년 12월' });
    const target = await within(grid).findByRole('button', { name: /^2026년 12월 20일 일요일, / });
    await user.click(target);
    expect(await screen.findByRole('heading', { level: 1, name: /12월 20일 일요일/ })).toBeInTheDocument();
    expect(mocks.dailyByBirth).toHaveBeenLastCalledWith(expect.anything(), '2026-12-20', '지훈');
    // 본문을 다시 그리므로 칸을 새로 찾는다
    expect(await screen.findByRole('button', { name: /^2026년 12월 20일 일요일, / })).toHaveAttribute('aria-pressed', 'true');
    expect(window.scrollTo).toHaveBeenCalled();
  });

  it('이전·다음 달은 지난달~다음 달 안에서만 움직인다', async () => {
    const user = userEvent.setup();
    await renderToday();
    await screen.findByRole('grid', { name: '2026년 12월' });
    await user.click(screen.getByRole('button', { name: '다음 달 보기' }));
    const jan = await screen.findByRole('grid', { name: '2027년 1월' });
    expect(await within(jan).findAllByRole('button', { name: /점$/ })).toHaveLength(31);
    expect(screen.getByRole('button', { name: '다음 달 보기' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '지난달 보기' }));
    await user.click(screen.getByRole('button', { name: '지난달 보기' }));
    const nov = await screen.findByRole('grid', { name: '2026년 11월' });
    expect(await within(nov).findAllByRole('button', { name: /점$/ })).toHaveLength(30);
    expect(screen.getByRole('button', { name: '지난달 보기' })).toBeDisabled();
    expect(mocks.fortuneMonth.mock.calls.map(([b]) => `${b.year}-${b.month}`)).toContain('2027-1');
  });
});
