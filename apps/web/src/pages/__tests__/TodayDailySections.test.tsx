/**
 * 오늘 화면의 '하루를 길게 읽는' 섹션 — 오늘 들어오는 기운·분야별 운·오늘의 실천·식사·장소·사람·마지막 한마디·상품 카드.
 * 선택 칸(energy·tips·meals·spot·helper·closing)이 있으면 그리고, 없으면 섹션을 그리지 않는다. 비회원 입력(birthDraft) 기준.
 * 분야별 운 아래 '이 운세로 상담하기' 카드는 상담사 넷(말투 유형)을 보여 주고 고른 상담사 방으로 잇는다(질문은 보내지 않는다).
 */
import type { DailyFortuneDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { createElement } from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setStorageAdapter } from '@/lib/storage';
import { TodayPage } from '../TodayPage';

const mocks = vi.hoisted(() => ({
  fortuneMonth: vi.fn(),
  dailyByBirth: vi.fn(),
}));

vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return { ...real, api: { ...real.api, fortuneMonth: mocks.fortuneMonth, dailyByBirth: mocks.dailyByBirth } };
});
vi.mock('@/hooks/queries', () => ({
  useProfiles: () => ({ data: [], isFetched: true, isLoading: false }),
  useProducts: () => ({ data: [] }),
  useConfig: () => ({ data: undefined }),
  useWallet: () => ({ data: undefined }),
}));
vi.mock('@/hooks/useSessionGate', () => ({ useSessionGate: () => ({ ready: true, failed: false, retry: () => {} }), SessionGateError: () => null }));

function baseDto(date: string): DailyFortuneDto {
  return {
    date,
    profileId: null,
    dayPillar: { hanja: '甲子', hangul: '갑자' },
    evaluation: { grade: 'good', scores: { total: 70, wealth: 58, love: 70, career: 70, health: 70, study: 70 } } as unknown as DailyFortuneDto['evaluation'],
    gradeLabel: '좋은 날',
    headline: '정리한 만큼 성과가 남는 날이에요',
    message: '지훈님, 오늘은 무난한 날이에요.',
    categories: [
      { key: 'wealth', label: '돈', score: 58, message: '지출 계획을 다시 확인하는 게 좋아요.' },
      { key: 'love', label: '연애', score: 72, message: '대화가 순조롭게 이어지는 날이에요.' },
    ],
    advice: '계획을 정리하세요.',
    lucky: { color: '흰색', number: 4, direction: '서쪽', item: '수첩', time: '오후' },
    shareText: '좋은 하루예요.',
  };
}

function fullDto(date: string): DailyFortuneDto {
  return {
    ...baseDto(date),
    energy: {
      headline: '오늘은 재물 기운이 가장 크게 들어와요',
      groups: [
        { key: '비겁', label: '나의 힘', element: 'wood', base: 2, today: 0 },
        { key: '식상', label: '표현과 활동', element: 'fire', base: 1, today: 0 },
        { key: '재성', label: '재물', element: 'earth', base: 2, today: 2 },
        { key: '관성', label: '일과 책임', element: 'metal', base: 1, today: 0 },
        { key: '인성', label: '배움과 도움', element: 'water', base: 2, today: 0 },
      ],
    },
    tips: [
      { label: '1분 실천', text: '오늘 쓸 돈을 아침에 메모해 두세요.' },
      { label: '오늘의 마음가짐', text: '결정은 숫자를 확인한 뒤에 내립니다.' },
    ],
    meals: [
      { label: '점심', menu: '된장찌개', reason: '토(土)의 기운을 더하는 메뉴예요.' },
      { label: '저녁', menu: '고구마 조림', reason: '소화가 편한 메뉴로 하루를 마무리해요.' },
    ],
    spot: { place: '도서관', reason: '조용히 계획을 정리하기 좋은 곳이에요.' },
    helper: { who: '숫자에 밝은 동료', reason: '지출과 일정을 객관적으로 짚어 줘요.' },
    closing: '오늘은 들어온 만큼 정리해 두는 날이에요. 내일의 선택이 가벼워져요.',
  };
}

const mem = new Map<string, string>();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-03T03:00:00Z'));
  mem.clear();
  setStorageAdapter({ get: (k) => mem.get(k) ?? null, set: (k, v) => void mem.set(k, v), remove: (k) => void mem.delete(k) });
  mem.set('yd.birthDraft', JSON.stringify({ form: { name: '지훈' }, dto: { calendar: 'solar', year: 1992, month: 8, day: 20, hour: 9, minute: 15, gender: 'male' } }));
  mocks.fortuneMonth.mockImplementation(async (b: { year: number; month: number }) => ({ year: b.year, month: b.month, profileId: null, days: [] }));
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
  render(createElement(QueryClientProvider, { client: qc }, createElement(RouterProvider, { router })));
  await screen.findByText('지훈님, 오늘은 무난한 날이에요.');
}

describe('오늘 화면 — 하루를 길게 읽는 섹션', () => {
  it('선택 칸이 있으면 기운·실천·식사·장소·사람·마지막 한마디를 그린다', async () => {
    mocks.dailyByBirth.mockImplementation(async (_b: unknown, date: string) => fullDto(date));
    await renderToday();

    // 오늘 들어오는 기운 — 제목은 headline, 줄마다 숫자를 aria-label 로(색만으로 전달하지 않는다)
    const energy = screen.getByRole('region', { name: '오늘은 재물 기운이 가장 크게 들어와요' });
    expect(within(energy).getByText('오늘 들어오는 기운')).toBeInTheDocument();
    expect(within(energy).getByRole('img', { name: '재물, 토(土) 원국 2개, 오늘 더해지는 글자 2개' })).toBeInTheDocument();
    expect(within(energy).getByRole('img', { name: '나의 힘, 목(木) 원국 2개, 오늘 더해지는 글자 0개' })).toBeInTheDocument();
    expect(within(energy).getByText('+2')).toBeInTheDocument();
    expect(within(energy).getAllByText(/^\+/)).toHaveLength(1); // 더해지는 값이 있는 줄만
    expect(within(energy).getByText(/원국 여덟 글자의 오행 수에 오늘 일진 두 글자를 더했어요/)).toBeInTheDocument();

    // 분야별 운 — 점수 원과 문장
    expect(screen.getByRole('heading', { name: '분야별 운' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '돈 58점' })).toBeInTheDocument();
    expect(screen.getByText('지출 계획을 다시 확인하는 게 좋아요.')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: '오늘의 실천' })).toBeInTheDocument();
    expect(screen.getByText('오늘 쓸 돈을 아침에 메모해 두세요.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '오늘 뭐 먹지' })).toBeInTheDocument();
    expect(screen.getByText('된장찌개')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '가 보면 좋은 곳' })).toBeInTheDocument();
    expect(screen.getByText('도서관')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '도움이 되는 사람' })).toBeInTheDocument();
    expect(screen.getByText('숫자에 밝은 동료')).toBeInTheDocument();
    const closing = screen.getByRole('region', { name: '마지막 한마디' });
    expect(closing).toHaveTextContent('오늘은 들어온 만큼 정리해 두는 날이에요.');

    // 맨 아래 상품 카드 — 네 장
    const products = screen.getByRole('region', { name: '이런 운세는 어때요?' });
    expect(within(products).getAllByRole('link')).toHaveLength(4);
  });

  it('이 운세로 상담하기 — 가장 좋은 분야(연애)를 짚고, 상담사 넷을 말투 유형과 함께 보여 주며 고른 상담사 방으로 잇는다', async () => {
    mocks.dailyByBirth.mockImplementation(async (_b: unknown, date: string) => baseDto(date));
    await renderToday();
    const card = screen.getByRole('region', { name: '이 운세로 상담하기' });
    expect(within(card).getByText('오늘은 연애가 가장 높아요. 말투가 맞는 상담사를 골라 이 운세를 이어서 물어보세요.')).toBeInTheDocument();
    expect(within(card).getByText('결론부터 말씀드리겠습니다. 오늘 흐름을 짧게 정리해 드리겠습니다.')).toBeInTheDocument();
    expect(within(card).getAllByRole('link')).toHaveLength(4);
    expect(within(card).getByRole('link', { name: '진에게 물어보기, 정리형' })).toHaveAttribute('href', '/ask/jin?from=today');
    expect(within(card).getByRole('link', { name: '몽에게 물어보기, 감성형' })).toHaveAttribute('href', '/ask/mong?from=today');
  });

  it('시주를 모르면(원국 여섯 글자) 설명도 여섯 글자로 쓴다', async () => {
    mocks.dailyByBirth.mockImplementation(async (_b: unknown, date: string) => {
      const dto = fullDto(date);
      dto.energy!.groups = dto.energy!.groups.map((g) => (g.key === '인성' ? { ...g, base: 0 } : g));
      return dto;
    });
    await renderToday();
    expect(screen.getByText(/원국 여섯 글자의 오행 수에/)).toBeInTheDocument();
  });

  it('선택 칸이 없으면 그 섹션을 그리지 않는다', async () => {
    mocks.dailyByBirth.mockImplementation(async (_b: unknown, date: string) => baseDto(date));
    await renderToday();
    expect(screen.queryByText('오늘 들어오는 기운')).not.toBeInTheDocument();
    for (const name of ['오늘의 실천', '오늘 뭐 먹지', '가 보면 좋은 곳', '도움이 되는 사람', '마지막 한마디']) {
      expect(screen.queryByRole('heading', { name })).not.toBeInTheDocument();
    }
    // 원래 있던 분야별 운과 상품 카드는 그대로
    expect(screen.getByRole('img', { name: '돈 58점' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '이런 운세는 어때요?' })).toBeInTheDocument();
  });
});
