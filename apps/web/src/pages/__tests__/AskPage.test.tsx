/**
 * 물어보기(AI 상담 대화방) — 먼저 건네는 인사(오늘의 운세에서 가장 좋은 분야), 맞춤 질문 카드(이 기기에 저장·질문할 때 context 로 전송),
 * 오늘 무료 알약(회원)·로그인 안내(게스트), 서버 응답에 새 칸(dailyFreeChat·usedFree)이 없을 때도 깨지지 않는지 본다.
 * API 는 vi.mock 으로 바꾼다.
 */
import type { ChatMessageDto, ChatReplyDto, DailyFortuneDto, ProfileDto, PublicConfigDto, WalletDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '../../components/Toast';
import { todayKst } from '../../lib/format';
import { dateDividerLabel, timeLabel } from '../../lib/askChat';
import { useSession } from '../../lib/session';
import { STORAGE_KEYS, setStorageAdapter, storage } from '../../lib/storage';
import { AskPage } from '../AskPage';

const m = vi.hoisted(() => ({
  config: vi.fn(),
  profiles: vi.fn(),
  wallet: vi.fn(),
  chatHistory: vi.fn(),
  chatSend: vi.fn(),
  dailyByProfile: vi.fn(),
}));
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, api: { ...actual.api, ...m } };
});

const guestUser = { id: 'g1', email: null, nickname: '게스트', provider: 'guest', role: 'user', credits: 0, marketingConsent: false, isPremium: false, premiumUntil: null, createdAt: '' } as const;
const memberUser = { ...guestUser, id: 'u1', email: 'me@example.com', provider: 'email' } as const;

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

const wallet = (over: Partial<WalletDto> = {}): WalletDto => ({ credits: 3, paidCredits: 0, freeCredits: 3, ledger: [], entitlements: [], ...over }) as WalletDto;
const daily = (scores: Record<string, number>) => ({ categories: Object.entries(scores).map(([key, score]) => ({ key, label: key, score, message: '' })) }) as unknown as DailyFortuneDto;
const reply = (over: Partial<ChatReplyDto> = {}): ChatReplyDto => ({
  reply: { id: 'a1', role: 'assistant', content: '답이에요', createdAt: new Date().toISOString() },
  creditsLeft: 3,
  generator: 'ai',
  ...over,
});

function renderAsk() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(h(QueryClientProvider, { client: qc }, h(MemoryRouter, { initialEntries: ['/ask'] }, h(Routes, null, h(Route, { path: '/ask', element: h(AskPage) }), h(Route, { path: '/login', element: h('p', null, '로그인 화면') })))));
}

/** 맞춤 질문 카드를 이미 끝낸 상태로 둔다 */
const skipQuiz = () => storage.set(STORAGE_KEYS.chatContext, JSON.stringify({ p1: { done: true } }));

// Node 의 실험적 전역 localStorage 가 jsdom 것을 가리므로 메모리 저장소를 쓴다
const mem = new Map<string, string>();
setStorageAdapter({ get: (k) => mem.get(k) ?? null, set: (k, v) => void mem.set(k, v), remove: (k) => void mem.delete(k) });

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset();
  mem.clear();
  m.config.mockResolvedValue({ ai: { enabled: true, creditCost: 1 } } as PublicConfigDto);
  m.profiles.mockResolvedValue([profile]);
  m.wallet.mockResolvedValue(wallet());
  m.chatHistory.mockResolvedValue([]);
  m.chatSend.mockResolvedValue(reply());
  m.dailyByProfile.mockResolvedValue(daily({ wealth: 60, love: 55, career: 88, health: 70, study: 40 }));
  useSession.setState({ accessToken: 't', user: memberUser as never });
  useToast.setState({ message: null });
});
afterEach(() => cleanup());

describe('물어보기 대화방', () => {
  it('머리말·오늘 날짜 구분선 아래에 오늘의 운세에서 가장 좋은 분야로 먼저 인사한다(질문권·서버 저장 없음)', async () => {
    skipQuiz();
    renderAsk();
    expect(await screen.findByRole('heading', { name: '달달 상담' })).toBeInTheDocument();
    expect(screen.getByText('AI 사주 상담 · 내 사주 풀이를 바탕으로 답해요')).toBeInTheDocument();
    expect(await screen.findByText('서윤님, 오늘의 운세를 보면 일 운이 가장 좋아요. 미뤄 둔 일이나 계획이 있으면 같이 정리해 볼까요?')).toBeInTheDocument();
    expect(screen.getByRole('separator', { name: dateDividerLabel(todayKst().iso) })).toBeInTheDocument();
    expect(m.dailyByProfile).toHaveBeenCalledWith('p1', todayKst().iso);
    expect(m.chatSend).not.toHaveBeenCalled();
    expect(screen.getByText('달달 상담은 AI 상담이에요. 중요한 결정은 한 번 더 확인해 주세요.')).toBeInTheDocument();
  });

  it('대화 말풍선에 시각과 복사 버튼이 있다', async () => {
    skipQuiz();
    const at = '2026-12-12T18:35:00.000Z'; // KST 12월 13일 오전 3:35
    m.chatHistory.mockResolvedValue([
      { id: 'u1', role: 'user', content: '올해 이직해도 될까요?', createdAt: at },
      { id: 'a1', role: 'assistant', content: '지금은 준비하는 시기예요.', createdAt: at },
    ] satisfies ChatMessageDto[]);
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderAsk();
    expect(await screen.findByText('지금은 준비하는 시기예요.')).toBeInTheDocument();
    expect(timeLabel(at)).toBe('오전 3:35');
    expect(screen.getAllByText('오전 3:35')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: '복사' }));
    expect(writeText).toHaveBeenCalledWith('지금은 준비하는 시기예요.');
    expect(useToast.getState().message).toBe('답변을 복사했어요');
  });

  it('맞춤 질문 카드 — 세 가지를 차례로 답하면 이 기기에 저장하고, 질문할 때 context 로 함께 보낸다', async () => {
    const user = userEvent.setup();
    renderAsk();
    const card = await screen.findByRole('region', { name: '맞춤 질문 1/3' });
    expect(within(card).getByText('요즘 곁에 있는 사람은 어떤가요?')).toBeInTheDocument();
    expect(screen.getByText('질문권을 쓰지 않아요 · 오른쪽 위 메뉴에서 언제든 바꿀 수 있어요')).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: '만나는 사람이 있어요' }));
    const card2 = screen.getByRole('region', { name: '맞춤 질문 2/3' });
    expect(within(card2).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2');
    await user.click(within(card2).getByRole('button', { name: '말하고 싶지 않아요' }));
    await user.click(within(screen.getByRole('region', { name: '맞춤 질문 3/3' })).getByRole('button', { name: '돈·재물' }));
    expect(screen.queryByRole('region', { name: /맞춤 질문/ })).toBeNull();
    expect(STORAGE_KEYS.chatContext).toBe('yd.chatContext');
    expect(JSON.parse(storage.get(STORAGE_KEYS.chatContext)!).p1).toEqual({ love: 'dating', work: 'private', focus: 'money', done: true });

    // 가장 궁금한 것(돈·재물)의 인기 질문이 추천 질문 맨 앞에 온다
    const chips = within(screen.getByRole('group', { name: '이런 걸 물어볼 수 있어요' })).getAllByRole('button');
    expect(chips[0]).toHaveTextContent('올해 돈 관리에서 주의할 점은 무엇일까요?');
    await user.click(chips[0]!);
    await waitFor(() => expect(m.chatSend).toHaveBeenCalled());
    expect(m.chatSend.mock.calls[0]![0]).toBe('p1');
    expect(m.chatSend.mock.calls[0]![1]).toBe('올해 돈 관리에서 주의할 점은 무엇일까요?');
    expect(m.chatSend.mock.calls[0]![3]).toEqual({ love: 'dating', work: 'private', focus: 'money' });
  });

  it('상담 메뉴에서 맞춤 정보를 다시 고칠 수 있다', async () => {
    const user = userEvent.setup();
    storage.set(STORAGE_KEYS.chatContext, JSON.stringify({ p1: { love: 'single', work: 'student', focus: 'work', done: true } }));
    renderAsk();
    await user.click(await screen.findByRole('button', { name: '상담 메뉴' }));
    await user.click(screen.getByRole('button', { name: '맞춤 정보 바꾸기' }));
    const card = screen.getByRole('region', { name: '맞춤 질문 1/3' });
    expect(within(card).getByRole('button', { name: '지금은 혼자예요' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(card).getByRole('button', { name: '배우자가 있어요' }));
    expect(JSON.parse(storage.get(STORAGE_KEYS.chatContext)!).p1.love).toBe('married');
  });

  it('회원 — 오늘 무료 알약을 보이고, 무료 질문을 쓰면 알리고 지갑을 다시 받는다', async () => {
    const user = userEvent.setup();
    skipQuiz();
    m.wallet.mockResolvedValue(wallet({ dailyFreeChat: { limit: 1, remaining: 1, resetsAt: '2026-12-13T15:00:00.000Z' } }));
    m.chatSend.mockResolvedValue(reply({ usedFree: true, freeChatLeft: 0 }));
    renderAsk();
    const status = await screen.findByRole('group', { name: '상담 이용 현황' });
    expect(await within(status).findByText('오늘 무료 1/1')).toBeInTheDocument();
    expect(within(status).getByRole('button', { name: /질문권 3/ })).toBeInTheDocument();
    expect(within(status).queryByText('로그인하면 매일 1회 무료')).toBeNull();
    const walletCalls = m.wallet.mock.calls.length;
    await user.type(screen.getByRole('textbox', { name: '어떤 고민이든 편하게 적어 주세요' }), '오늘 무엇을 하면 좋을까요?{Enter}');
    await waitFor(() => expect(useToast.getState().message).toBe('오늘의 무료 질문을 썼어요'));
    await waitFor(() => expect(m.wallet.mock.calls.length).toBeGreaterThan(walletCalls));
  });

  it('게스트 — 오늘 무료 알약 대신 로그인 안내를 보인다', async () => {
    skipQuiz();
    useSession.setState({ accessToken: 't', user: guestUser as never });
    m.wallet.mockResolvedValue(wallet({ dailyFreeChat: null }));
    renderAsk();
    const status = await screen.findByRole('group', { name: '상담 이용 현황' });
    expect(within(status).getByRole('link', { name: '로그인하면 매일 1회 무료' })).toHaveAttribute('href', '/login?next=/ask');
    expect(within(status).queryByText(/오늘 무료/)).toBeNull();
  });

  it('서버에 새 칸이 없어도 깨지지 않는다 — dailyFreeChat·usedFree 가 없고 운세를 못 받으면 일반 인사', async () => {
    const user = userEvent.setup();
    skipQuiz();
    m.dailyByProfile.mockRejectedValue(new Error('down'));
    m.chatSend.mockResolvedValue(reply());
    renderAsk();
    expect(await screen.findByText('서윤님, 안녕하세요. 사주 풀이를 바탕으로 궁금한 점에 답해 드릴게요.')).toBeInTheDocument();
    const status = await screen.findByRole('group', { name: '상담 이용 현황' });
    await within(status).findByRole('button', { name: /질문권 3/ });
    expect(within(status).queryByText(/오늘 무료/)).toBeNull();
    await user.type(screen.getByRole('textbox', { name: '어떤 고민이든 편하게 적어 주세요' }), '궁금해요{Enter}');
    await waitFor(() => expect(m.chatSend).toHaveBeenCalled());
    // 맞춤 정보를 답하지 않았으면 context 를 보내지 않는다
    expect(m.chatSend.mock.calls[0]![3]).toBeUndefined();
    await waitFor(() => expect(m.chatHistory.mock.calls.length).toBeGreaterThan(1));
    expect(useToast.getState().message).toBeNull();
  });
});
