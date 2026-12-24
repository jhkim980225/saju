/**
 * 물어보기 — 상담사 목록(/ask)과 상담사별 대화방(/ask/:counselor).
 * 목록: 상담사 네 줄(진·재·몽·도, 사진·이름·'AI 상담사'·말투 유형·마지막 메시지 또는 한 줄 소개), 질문권 알약과 매일 저녁 질문권 안내.
 * 대화방: 잘못된 상담사 키는 목록으로, 먼저 건네는 인사(오늘의 운세에서 가장 좋은 분야를 상담사 말투로), 입력창 아래 안내의 받침,
 * 맞춤 질문 카드(프로필마다 저장해 상담사들이 함께 씀·질문할 때 context 로 전송), 전송에 상담사가 실리는지, 그 방만 지우기,
 * 오늘의 운세에서 들어오면 첫 추천 질문이 오늘의 운세를 더 묻는 질문인지, 질문권이 모자랄 때 결제 시트가 열리는지 본다.
 * API 는 vi.mock 으로 바꾼다.
 */
import { COUNSELOR_ORDER, COUNSELOR_PERSONAS, type ChatCounselor, type ChatMessageDto, type ChatReplyDto, type ChatRoomDto, type DailyFortuneDto, type ProfileDto, type PublicConfigDto, type WalletDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '../../components/Toast';
import { todayKst } from '../../lib/format';
import { counselorVars, dateDividerLabel, timeLabel } from '../../lib/askChat';
import { useSession } from '../../lib/session';
import { STORAGE_KEYS, setStorageAdapter, storage } from '../../lib/storage';
import { ApiError } from '../../lib/api';
import { AskPage, AskRoomPage, suggestionList } from '../AskPage';
import ko from '../../i18n/ko.json';

const m = vi.hoisted(() => ({
  config: vi.fn(),
  profiles: vi.fn(),
  wallet: vi.fn(),
  chatHistory: vi.fn(),
  chatRooms: vi.fn(),
  chatSend: vi.fn(),
  chatClear: vi.fn(),
  dailyByProfile: vi.fn(),
  products: vi.fn(),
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

const LABEL: Record<string, string> = { wealth: '재물운', love: '애정운', career: '직장·사업운', health: '건강운', study: '학업운' };
const wallet = (over: Partial<WalletDto> = {}): WalletDto => ({ credits: 3, paidCredits: 0, freeCredits: 3, ledger: [], entitlements: [], ...over }) as WalletDto;
const daily = (scores: Record<string, number>) => ({ categories: Object.entries(scores).map(([key, score]) => ({ key, label: LABEL[key] ?? key, score, message: '' })) }) as unknown as DailyFortuneDto;
const reply = (counselor: ChatCounselor = 'jin', over: Partial<ChatReplyDto> = {}): ChatReplyDto => ({
  reply: { id: 'a1', role: 'assistant', counselor, content: '답이에요', createdAt: new Date().toISOString() },
  creditsLeft: 3,
  generator: 'ai',
  ...over,
});

function Where() {
  const loc = useLocation();
  return h('p', { 'data-testid': 'where' }, `${loc.pathname}${loc.search}`);
}

function renderAt(path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    h(
      QueryClientProvider,
      { client: qc },
      h(
        MemoryRouter,
        { initialEntries: [path] },
        h(Routes, null, h(Route, { path: '/ask', element: h(AskPage) }), h(Route, { path: '/ask/:counselor', element: h(AskRoomPage) }), h(Route, { path: '/login', element: h('p', null, '로그인 화면') })),
        h(Where),
      ),
    ),
  );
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
  m.chatRooms.mockResolvedValue([]);
  m.chatSend.mockResolvedValue(reply());
  m.chatClear.mockResolvedValue(undefined);
  m.dailyByProfile.mockResolvedValue(daily({ wealth: 60, love: 55, career: 88, health: 70, study: 40 }));
  useSession.setState({ accessToken: 't', user: memberUser as never });
  useToast.setState({ message: null });
});
afterEach(() => cleanup());

describe('물어보기 상담사 목록', () => {
  it('상담사 네 줄 — 사진·이름·AI 상담사·말투 유형, 대화가 있으면 마지막 메시지와 시각, 없으면 한 줄 소개', async () => {
    const at = new Date().toISOString();
    m.chatRooms.mockResolvedValue([
      { counselor: 'jin', lastMessage: '지금은 준비하는 시기입니다.', lastAt: at },
      { counselor: 'jae', lastMessage: null, lastAt: null },
    ] satisfies ChatRoomDto[]);
    const { container } = renderAt('/ask');
    const list = await screen.findByRole('list', { name: '상담사 목록' });
    const rows = within(list).getAllByRole('link');
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.getAttribute('href'))).toEqual(COUNSELOR_ORDER.map((c) => `/ask/${c}`));
    expect(COUNSELOR_ORDER).toEqual(['jin', 'jae', 'mong', 'do']);
    for (const [i, c] of COUNSELOR_ORDER.entries()) {
      const p = COUNSELOR_PERSONAS[c];
      expect(within(rows[i]!).getByText(p.name, { exact: true })).toBeInTheDocument();
      expect(within(rows[i]!).getByText('AI 상담사')).toBeInTheDocument();
      expect(within(rows[i]!).getByText(`${p.style} · ${p.styleNote}`)).toBeInTheDocument();
      // 사진(그림이 없으면 달 아이콘)은 장식이다
      expect(rows[i]!.querySelector(`[data-counselor="${c}"]`)).toHaveAttribute('aria-hidden');
    }
    // 진: 마지막 메시지와 오늘 시각, 나머지: 한 줄 소개
    expect(await within(rows[0]!).findByText('지금은 준비하는 시기입니다.')).toBeInTheDocument();
    expect(within(rows[0]!).getByText(timeLabel(at))).toBeInTheDocument();
    expect(within(rows[1]!).getByText(COUNSELOR_PERSONAS.jae.tagline)).toBeInTheDocument();
    expect(rows[0]).toHaveAccessibleName(`진, AI 상담사, 정리형, ${COUNSELOR_PERSONAS.jin.styleNote}. ${timeLabel(at)}, 지금은 준비하는 시기입니다.`);
    expect(rows[1]).toHaveAccessibleName(`재, AI 상담사, 팩폭형, ${COUNSELOR_PERSONAS.jae.styleNote}. ${COUNSELOR_PERSONAS.jae.tagline}`);
    expect(m.chatRooms).toHaveBeenCalledWith('p1');
    expect(container.querySelectorAll('[data-counselor-row]')).toHaveLength(4);
  });

  it('회원 — 목록 위에 질문권 알약과 매일 저녁 질문권 안내, 대화방 목록을 받지 못해도 한 줄 소개로 보인다', async () => {
    m.chatRooms.mockRejectedValue(new Error('down'));
    renderAt('/ask');
    const status = await screen.findByRole('group', { name: '상담 이용 현황' });
    expect(await within(status).findByRole('button', { name: /질문권 3/ })).toBeInTheDocument();
    expect(within(status).getByText('매일 저녁 8시에 질문권 1회를 드려요. 무료로 받은 질문권은 2회까지 모여요.')).toBeInTheDocument();
    expect(within(status).queryByRole('link')).toBeNull();
    expect(await screen.findByText(COUNSELOR_PERSONAS.jin.tagline)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '상담 대상 바꾸기, 지금 나 · 서윤' })).toBeInTheDocument();
  });

  it('게스트 — 가입하면 매일 저녁 질문권을 받는다는 안내가 가입 화면(돌아올 곳은 목록)으로 간다', async () => {
    useSession.setState({ accessToken: 't', user: guestUser as never });
    renderAt('/ask');
    const status = await screen.findByRole('group', { name: '상담 이용 현황' });
    expect(within(status).getByRole('link', { name: '가입하면 매일 저녁 8시에 질문권 1회를 받아요.' })).toHaveAttribute('href', '/signup?next=/ask');
    expect(within(status).queryByText(/무료로 받은 질문권은/)).toBeNull();
    expect(await within(status).findByRole('button', { name: /질문권 3/ })).toBeInTheDocument();
  });

  it('게스트 — 공개 설정의 가입 보너스가 1 이상이면 가입 즉시 받는 질문권도 함께 안내하고, 0 이면 예전 문구 그대로다', async () => {
    useSession.setState({ accessToken: 't', user: guestUser as never });
    m.config.mockResolvedValue({ ai: { enabled: true, creditCost: 1 }, signupBonusCredits: 1 } as PublicConfigDto);
    renderAt('/ask');
    const status = await screen.findByRole('group', { name: '상담 이용 현황' });
    expect(within(status).getByRole('link', { name: '가입하면 바로 질문권 1회를 받고, 매일 저녁 8시에도 1회를 받아요.' })).toHaveAttribute('href', '/signup?next=/ask');
    expect(within(status).queryByText('가입하면 매일 저녁 8시에 질문권 1회를 받아요.')).toBeNull();
    cleanup();

    m.config.mockResolvedValue({ ai: { enabled: true, creditCost: 1 }, signupBonusCredits: 0 } as PublicConfigDto);
    renderAt('/ask');
    const plain = await screen.findByRole('group', { name: '상담 이용 현황' });
    expect(within(plain).getByRole('link', { name: '가입하면 매일 저녁 8시에 질문권 1회를 받아요.' })).toBeInTheDocument();
    expect(within(plain).queryByText(/가입하면 바로/)).toBeNull();
  });

  it('사주가 없으면 목록 위에 입력 안내를 두고, 목록은 그대로 보인다', async () => {
    m.profiles.mockResolvedValue([]);
    renderAt('/ask');
    expect(await screen.findByText('상담하려면 내 사주가 필요해요')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: '상담사 목록' })).getAllByRole('link')).toHaveLength(4);
    expect(m.chatRooms).not.toHaveBeenCalled();
  });

  it('줄을 누르면 그 상담사 대화방으로 간다', async () => {
    skipQuiz();
    renderAt('/ask');
    await userEvent.click(await screen.findByRole('link', { name: /^재, AI 상담사/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/ask/jae');
    expect(await screen.findByRole('heading', { name: '재' })).toBeInTheDocument();
  });
});

describe('상담사 대화방', () => {
  it('모르는 상담사 키는 목록으로 보낸다', async () => {
    renderAt('/ask/seo');
    expect(await screen.findByRole('list', { name: '상담사 목록' })).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/ask$/);
    expect(m.chatHistory).not.toHaveBeenCalled();
  });

  it('연은 궁합 화면의 얼굴로만 남아 물어보기 상담사가 아니다 — /ask/yeon 은 목록으로 보낸다', async () => {
    renderAt('/ask/yeon');
    expect(await screen.findByRole('list', { name: '상담사 목록' })).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/ask$/);
    expect(screen.queryByRole('link', { name: /^연, AI 상담사/ })).toBeNull();
    expect(m.chatHistory).not.toHaveBeenCalled();
  });

  it('진 — 머리말·오늘 날짜 구분선 아래에 오늘의 운세에서 가장 좋은 분야로 진의 말투로 먼저 인사한다(질문권·서버 저장 없음)', async () => {
    skipQuiz();
    renderAt('/ask/jin');
    expect(await screen.findByRole('heading', { name: '진' })).toBeInTheDocument();
    expect(screen.getByText('AI 상담사 · 정리형')).toBeInTheDocument();
    expect(await screen.findByText('서윤님, 결론부터 말씀드리겠습니다. 오늘의 운세에서는 직장·사업운이 가장 좋습니다. 미뤄 둔 일이 있으시면 순서를 정리해 드리겠습니다.')).toBeInTheDocument();
    expect(screen.getByRole('separator', { name: dateDividerLabel(todayKst().iso) })).toBeInTheDocument();
    expect(m.dailyByProfile).toHaveBeenCalledWith('p1', todayKst().iso);
    expect(m.chatHistory).toHaveBeenCalledWith('p1', 'jin');
    expect(m.chatSend).not.toHaveBeenCalled();
    expect(screen.getByText('진은 AI 상담사예요. 중요한 결정은 한 번 더 확인해 주세요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '상담사 목록으로' })).toBeInTheDocument();
  });

  it.each([
    ['jae', '서윤님, 오늘은 직장·사업운이 제일 좋아. 미뤄 둔 일이 있으면 오늘 손대는 게 맞아. 뭐가 막혀 있는지 말하면 바로 짚어 줄게.', '재는', '팩폭형'],
    ['mong', '서윤님, 오늘은 직장·사업운이 가장 좋아요. 음, 그래도 일 때문에 지쳐 있다면… 그 마음부터 같이 살펴봐요.', '몽은', '감성형'],
    ['do', '서윤님, 오늘 가장 좋은 분야는 직장·사업운이에요. 그렇다면 이직이나 새 일처럼 고르기 어려운 일을 장단점으로 나눠 보죠.', '도는', '분석형'],
  ] as const)('%s — 상담사 말투의 인사, 머리말의 말투 유형·말풍선 이름, 입력창 아래 안내의 받침', async (c, greeting, subject, style) => {
    skipQuiz();
    renderAt(`/ask/${c}`);
    const name = COUNSELOR_PERSONAS[c].name;
    expect(await screen.findByRole('heading', { name })).toBeInTheDocument();
    expect(screen.getByText(`AI 상담사 · ${style}`)).toBeInTheDocument();
    const hello = await screen.findByText(greeting);
    expect(hello.closest('li')!.querySelector(`[data-counselor="${c}"]`)).not.toBeNull();
    expect(screen.getByText(`${subject} AI 상담사예요. 중요한 결정은 한 번 더 확인해 주세요.`)).toBeInTheDocument();
    expect(m.chatHistory).toHaveBeenCalledWith('p1', c);
  });

  it('받침에 맞는 조사 — 진은·재는·몽은·도는, 진과·재와', () => {
    expect(COUNSELOR_ORDER.map((c) => `${counselorVars(c).counselor}${counselorVars(c).eun}`)).toEqual(['진은', '재는', '몽은', '도는']);
    expect(COUNSELOR_ORDER.map((c) => `${counselorVars(c).counselor}${counselorVars(c).wa}`)).toEqual(['진과', '재와', '몽과', '도와']);
    expect(COUNSELOR_ORDER.map((c) => `${counselorVars(c).counselor}${counselorVars(c).ga}`)).toEqual(['진이', '재가', '몽이', '도가']);
  });

  it('대화 말풍선에 시각과 복사 버튼이 있고, 다른 상담사의 말풍선은 섞이지 않는다', async () => {
    skipQuiz();
    const at = '2026-12-12T18:35:00.000Z'; // KST 12월 13일 오전 3:35
    m.chatHistory.mockResolvedValue([
      { id: 'u1', role: 'user', counselor: 'mong', content: '올해 이직해도 될까요?', createdAt: at },
      { id: 'a1', role: 'assistant', counselor: 'mong', content: '지금은 준비하는 시기예요.', createdAt: at },
      { id: 'x1', role: 'assistant', counselor: 'jae', content: '다른 방의 답이야.', createdAt: at },
    ] satisfies ChatMessageDto[]);
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderAt('/ask/mong');
    expect(await screen.findByText('지금은 준비하는 시기예요.')).toBeInTheDocument();
    expect(screen.queryByText('다른 방의 답이야.')).toBeNull();
    expect(screen.getAllByText('오전 3:35')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: '복사' }));
    expect(writeText).toHaveBeenCalledWith('지금은 준비하는 시기예요.');
    expect(useToast.getState().message).toBe('답변을 복사했어요');
  });

  it('맞춤 질문 카드 — 세 가지를 답하면 프로필마다 저장하고, 질문할 때 상담사와 context 를 함께 보낸다', async () => {
    const user = userEvent.setup();
    renderAt('/ask/jin');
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

    // 가장 궁금한 것(돈·재물)의 분야별 추천 질문이 추천 질문 맨 앞에 온다(상담사 넷 모두 모든 분야를 받는다)
    const chips = within(screen.getByRole('group', { name: '이런 걸 물어볼 수 있어요' })).getAllByRole('button');
    expect(chips[0]).toHaveTextContent('올해 돈 관리에서 주의할 점은 무엇일까요?');
    await user.click(chips[0]!);
    await waitFor(() => expect(m.chatSend).toHaveBeenCalled());
    const body = m.chatSend.mock.calls[0]![0];
    expect(body).toMatchObject({ profileId: 'p1', counselor: 'jin', message: '올해 돈 관리에서 주의할 점은 무엇일까요?', context: { love: 'dating', work: 'private', focus: 'money' } });
    expect(typeof body.requestId).toBe('string');
  });

  it('맞춤 정보는 상담사들이 함께 쓴다 — 다른 방에서는 카드를 다시 띄우지 않고 같은 context 를 보낸다', async () => {
    const user = userEvent.setup();
    storage.set(STORAGE_KEYS.chatContext, JSON.stringify({ p1: { love: 'single', work: 'employee', focus: 'love', done: true } }));
    m.chatSend.mockResolvedValue(reply('jin'));
    renderAt('/ask/jin');
    await screen.findByRole('heading', { name: '진' });
    expect(screen.queryByRole('region', { name: /맞춤 질문/ })).toBeNull();
    // 가장 궁금한 것으로 연애를 고른 사람에게는 연애 질문이 앞에 온다
    const chips = within(screen.getByRole('group', { name: '이런 걸 물어볼 수 있어요' })).getAllByRole('button');
    expect(chips[0]).toHaveTextContent('지금 만나는 사람과 잘 맞는지 궁금해요');
    await user.type(screen.getByRole('textbox', { name: '어떤 고민이든 편하게 적어 주세요' }), '요즘 서운해요{Enter}');
    await waitFor(() => expect(m.chatSend).toHaveBeenCalled());
    expect(m.chatSend.mock.calls[0]![0]).toMatchObject({ counselor: 'jin', message: '요즘 서운해요', context: { love: 'single', work: 'employee', focus: 'love' } });
  });

  it('상담 메뉴에서 맞춤 정보를 다시 고칠 수 있다', async () => {
    const user = userEvent.setup();
    storage.set(STORAGE_KEYS.chatContext, JSON.stringify({ p1: { love: 'single', work: 'student', focus: 'work', done: true } }));
    renderAt('/ask/do');
    await user.click(await screen.findByRole('button', { name: '상담 메뉴' }));
    await user.click(screen.getByRole('button', { name: '맞춤 정보 바꾸기' }));
    const card = screen.getByRole('region', { name: '맞춤 질문 1/3' });
    expect(within(card).getByRole('button', { name: '지금은 혼자예요' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(card).getByRole('button', { name: '배우자가 있어요' }));
    expect(JSON.parse(storage.get(STORAGE_KEYS.chatContext)!).p1.love).toBe('married');
  });

  it('대화 지우기는 그 상담사 방만 지운다고 묻고, 그 방만 지운다', async () => {
    const user = userEvent.setup();
    skipQuiz();
    const at = new Date().toISOString();
    m.chatHistory.mockResolvedValue([{ id: 'u1', role: 'user', counselor: 'jae', content: '돈 관리 어떻게 해?', createdAt: at }] satisfies ChatMessageDto[]);
    renderAt('/ask/jae');
    await user.click(await screen.findByRole('button', { name: '이 대화 지우기' }));
    const sheet = await screen.findByRole('dialog', { name: '재와 나눈 대화를 지울까요?' });
    expect(within(sheet).getByText('서윤님의 사주로 재와 나눈 질문과 답변만 지워지고 되돌릴 수 없어요. 다른 상담사와 나눈 대화는 그대로 남아요. 이미 쓴 질문권은 돌아오지 않아요.')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: '지우기' }));
    await waitFor(() => expect(m.chatClear).toHaveBeenCalledWith('p1', 'jae'));
    await waitFor(() => expect(useToast.getState().message).toBe('재와 나눈 대화를 지웠어요'));
  });

  it('오늘의 운세에서 들어오면 첫 추천 질문이 오늘의 운세를 더 묻는 질문이고, 자동으로 보내지 않는다', async () => {
    skipQuiz();
    renderAt('/ask/jae?from=today');
    const group = await screen.findByRole('group', { name: '이런 걸 물어볼 수 있어요' });
    await waitFor(() => expect(within(group).getAllByRole('button')[0]).toHaveTextContent('오늘의 직장·사업운을 더 자세히 알고 싶어요'));
    expect(m.chatSend).not.toHaveBeenCalled();
  });

  it('추천 질문 순서 — 오늘의 운세 질문, 가장 궁금한 것의 분야 질문(어느 상담사든), 그 상담사의 말투가 드러나는 질문', () => {
    // 상담사는 말투 유형으로 나뉘고 모두 모든 분야를 받는다 — 어느 방이든 '가장 궁금한 것' 분야의 질문이 앞에 온다
    for (const c of COUNSELOR_ORDER) {
      expect(suggestionList(c, 'love')[0], c).toBe('지금 만나는 사람과 잘 맞는지 궁금해요');
      expect(suggestionList(c, 'money')[0], c).toBe('올해 돈 관리에서 주의할 점은 무엇일까요?');
      expect(suggestionList(c, 'health')[0], c).toBe(Object.values(ko.ask.popular.health)[0]);
    }
    expect(suggestionList('do', 'love', '오늘의 학업운을 더 자세히 알고 싶어요')[0]).toBe('오늘의 학업운을 더 자세히 알고 싶어요');
    // 맞춤 정보가 없거나 '말하고 싶지 않아요'면 그 상담사의 질문부터
    expect(suggestionList('jae', undefined)[0]).toBe('내 사주에서 고쳐야 할 습관을 솔직하게 말해 주세요');
    expect(suggestionList('mong', 'private')[0]).toBe('요즘 쉽게 지치는데 마음을 어떻게 추스르면 좋을까요?');
    expect(suggestionList('do', undefined)[0]).toBe('이직할지 남을지 장단점을 비교해 주세요');
    expect(suggestionList('jin', undefined)[0]).toBe('지금 나는 어떤 시기를 지나고 있는지 결론부터 알려 주세요');
    // 상담사 질문은 방마다 다르다(말투 유형이 드러나는 질문)
    for (const c of COUNSELOR_ORDER) expect(suggestionList(c, undefined)).toEqual(Object.values(ko.ask.counselorQuestions[c]));
  });

  it('질문권이 없어 402 가 오면 질문권 결제 시트를 연다 — 회원에게도 무료로 묻는 길이 없다', async () => {
    const user = userEvent.setup();
    skipQuiz();
    m.wallet.mockResolvedValue(wallet({ credits: 0, freeCredits: 0 }));
    m.products.mockResolvedValue([]);
    m.chatSend.mockRejectedValue(new ApiError(402, 'INSUFFICIENT_CREDITS', '질문권이 부족해요.'));
    renderAt('/ask/jin');
    const status = await screen.findByRole('group', { name: '상담 이용 현황' });
    expect(await within(status).findByRole('button', { name: /질문권 0/ })).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: '어떤 고민이든 편하게 적어 주세요' }), '궁금해요{Enter}');
    await waitFor(() => expect(m.chatSend).toHaveBeenCalled());
    expect(await screen.findByText(/질문권은 유효기간이 없어요/)).toBeInTheDocument();
  });

  it('AI 가 꺼져 있으면 알약 대신 질문권을 차감하지 않는다는 안내만 보인다', async () => {
    skipQuiz();
    m.config.mockResolvedValue({ ai: { enabled: false, creditCost: 1 } } as PublicConfigDto);
    renderAt('/ask/jin');
    expect(await screen.findByText(/질문권은 차감되지 않아요/)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '상담 이용 현황' })).toBeNull();
  });

  it('운세를 못 받으면 상담사 말투의 일반 인사를 하고, 맞춤 정보를 답하지 않았으면 context 없이 보낸다', async () => {
    const user = userEvent.setup();
    skipQuiz();
    m.dailyByProfile.mockRejectedValue(new Error('down'));
    renderAt('/ask/jin');
    expect(await screen.findByText('서윤님, 안녕하십니까. 사주 전체를 보고 지금이 어떤 시기인지부터 정리해 드리겠습니다.')).toBeInTheDocument();
    const status = await screen.findByRole('group', { name: '상담 이용 현황' });
    await within(status).findByRole('button', { name: /질문권 3/ });
    await user.type(screen.getByRole('textbox', { name: '어떤 고민이든 편하게 적어 주세요' }), '궁금해요{Enter}');
    await waitFor(() => expect(m.chatSend).toHaveBeenCalled());
    expect(m.chatSend.mock.calls[0]![0].context).toBeUndefined();
    await waitFor(() => expect(m.chatHistory.mock.calls.length).toBeGreaterThan(1));
    expect(useToast.getState().message).toBeNull();
  });

  it('사주가 없으면 그 상담사 이름으로 안내하고, 입력 뒤 이 방으로 돌아온다', async () => {
    m.profiles.mockResolvedValue([]);
    renderAt('/ask/mong');
    expect(await screen.findByText('몽에게 물어보려면 내 사주가 필요해요')).toBeInTheDocument();
    expect(screen.getByText('생년월일을 저장하면 몽이 내 사주 풀이를 바탕으로 고민에 답해 드려요.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '내 사주 입력하기' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/profiles/new?save=1&relation=self&next=/ask/mong');
  });
});
