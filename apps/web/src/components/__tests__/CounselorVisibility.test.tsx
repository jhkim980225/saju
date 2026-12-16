/**
 * 목록에 보이기(관리자가 /admin/personas 에서 숨긴 상담사)와 대화방에 들어온 경로 — docs/features/ask.md 「관리자 상담·페르소나 화면」.
 * - 공개 목록(GET /chat/counselors)에서 빠진 상담사는 상담사 목록·오늘의 운세 카드·운세 뽑기 카드에 보이지 않는다
 * - 목록을 받지 못하면 넷 모두 보인다(숨긴 상담사에게 보낸 질문은 서버가 거절한다)
 * - 질문을 보낼 때 들어온 경로(목록 'list'·오늘의 운세 'today'·운세 뽑기 'draw')를 싣고, 모르면 싣지 않는다
 * API 는 vi.mock 으로 바꾼다.
 */
import { COUNSELOR_PERSONAS, type ChatReplyDto, type DailyFortuneDto, type ProfileDto, type PublicConfigDto, type WalletDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetVisibleCounselors } from '../../lib/counselorVisibility';
import { useSession } from '../../lib/session';
import { STORAGE_KEYS, setStorageAdapter, storage } from '../../lib/storage';
import { AskPage, AskRoomPage } from '../../pages/AskPage';
import { FortuneCounselorCard } from '../Counselor';

const m = vi.hoisted(() => ({
  chatCounselors: vi.fn(),
  config: vi.fn(),
  profiles: vi.fn(),
  wallet: vi.fn(),
  chatHistory: vi.fn(),
  chatRooms: vi.fn(),
  chatSend: vi.fn(),
  dailyByProfile: vi.fn(),
  products: vi.fn(),
}));
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, api: { ...actual.api, ...m } };
});

const member = { id: 'u1', email: 'me@example.com', nickname: '서윤', provider: 'email', role: 'user', credits: 0, marketingConsent: false, isPremium: false, premiumUntil: null, createdAt: '' } as const;
const profile = {
  id: 'p1',
  name: '서윤',
  relation: 'self',
  relationLabel: null,
  birth: { calendar: 'solar', year: 1995, month: 3, day: 14, gender: 'female', isLeapMonth: false, hour: 9, minute: 30, timeZone: 'Asia/Seoul', longitude: 127, timeCorrection: 'lmt', ziHourRule: 'nextDay' },
  cityName: null,
  isPrimary: true,
  dayPillar: '甲辰',
  zodiac: '돼지',
  createdAt: '',
} as ProfileDto;
const daily = { categories: [{ key: 'love', label: '애정운', score: 80, message: '' }] } as unknown as DailyFortuneDto;

const mem = new Map<string, string>();
setStorageAdapter({ get: (k) => mem.get(k) ?? null, set: (k, v) => void mem.set(k, v), remove: (k) => void mem.delete(k) });

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset();
  mem.clear();
  resetVisibleCounselors();
  m.config.mockResolvedValue({ ai: { enabled: true, creditCost: 1 } } as PublicConfigDto);
  m.profiles.mockResolvedValue([profile]);
  m.wallet.mockResolvedValue({ credits: 3, paidCredits: 0, freeCredits: 3, ledger: [], entitlements: [] } as unknown as WalletDto);
  m.chatHistory.mockResolvedValue([]);
  m.chatRooms.mockResolvedValue([]);
  m.chatSend.mockResolvedValue({ reply: { id: 'a1', role: 'assistant', counselor: 'jin', content: '답이에요', createdAt: new Date().toISOString() }, creditsLeft: 2, generator: 'ai' } satisfies ChatReplyDto);
  m.dailyByProfile.mockResolvedValue(daily);
  // 맞춤 질문 카드는 끝낸 상태
  storage.set(STORAGE_KEYS.chatContext, JSON.stringify({ p1: { done: true } }));
  useSession.setState({ accessToken: 't', user: member as never });
});
afterEach(() => cleanup());

function renderRoutes(entry: string | { pathname: string; search?: string; state?: unknown }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    h(
      QueryClientProvider,
      { client: qc },
      h(MemoryRouter, { initialEntries: [entry] }, h(Routes, null, h(Route, { path: '/ask', element: h(AskPage) }), h(Route, { path: '/ask/:counselor', element: h(AskRoomPage) }))),
    ),
  );
}

describe('목록에 보이기', () => {
  it('오늘의 운세 카드 — 숨긴 상담사는 빠진다', async () => {
    m.chatCounselors.mockResolvedValue({ counselors: ['jin', 'mong'] });
    render(h(MemoryRouter, null, h(FortuneCounselorCard, { daily })));
    await waitFor(() => expect(screen.getAllByRole('link')).toHaveLength(2));
    expect(screen.getByRole('link', { name: '진에게 물어보기, 정리형' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '몽에게 물어보기, 감성형' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /재에게/ })).toBeNull();
  });

  it('목록을 받지 못하면 넷 모두 보인다', async () => {
    m.chatCounselors.mockRejectedValue(new Error('network'));
    render(h(MemoryRouter, null, h(FortuneCounselorCard, { daily })));
    await waitFor(() => expect(m.chatCounselors).toHaveBeenCalled());
    expect(screen.getAllByRole('link')).toHaveLength(4);
  });

  it('상담사 목록 — 숨긴 상담사의 줄이 없다', async () => {
    m.chatCounselors.mockResolvedValue({ counselors: ['jin', 'jae', 'mong'] });
    renderRoutes('/ask');
    const list = await screen.findByRole('list', { name: '상담사 목록' });
    await waitFor(() => expect(within(list).getAllByRole('link')).toHaveLength(3));
    expect(list.querySelector('[data-counselor-row="do"]')).toBeNull();
  });
});

describe('들어온 경로', () => {
  const sendFrom = async (entry: Parameters<typeof renderRoutes>[0]) => {
    m.chatCounselors.mockResolvedValue({ counselors: ['jin', 'jae', 'mong', 'do'] });
    const user = userEvent.setup();
    renderRoutes(entry);
    await screen.findByRole('heading', { name: COUNSELOR_PERSONAS.jin.name });
    await user.type(screen.getByRole('textbox', { name: '어떤 고민이든 편하게 적어 주세요' }), '요즘 어때요{Enter}');
    await waitFor(() => expect(m.chatSend).toHaveBeenCalled());
    return m.chatSend.mock.calls[0]![0] as { source?: string };
  };

  it('상담사 목록에서 고르면 list', async () => {
    expect((await sendFrom({ pathname: '/ask/jin', state: { from: 'list' } })).source).toBe('list');
  });
  it('오늘의 운세 카드(?from=today)면 today', async () => {
    expect((await sendFrom('/ask/jin?from=today')).source).toBe('today');
  });
  it('운세 뽑기 링크(?from=today + state draw)면 draw', async () => {
    expect((await sendFrom({ pathname: '/ask/jin', search: '?from=today', state: { from: 'draw' } })).source).toBe('draw');
  });
  it('주소로 바로 들어오면 싣지 않는다', async () => {
    expect((await sendFrom('/ask/jin')).source).toBeUndefined();
  });
});
