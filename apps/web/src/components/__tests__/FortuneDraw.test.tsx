/**
 * 오늘의 운세 뽑기 — 사주 유무 분기(저장한 사주 · 입력해 둔 생년월일 · 없음), 하루 한 번 저장, 움직임 줄이기.
 */
import type { DailyFortuneDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { todayKst } from '@/lib/format';
import { FORTUNE_DRAW_KEY, drawFromDaily, type DrawRecord } from '@/lib/fortuneDraw';
import { useSession } from '@/lib/session';
import { STORAGE_KEYS, storage } from '@/lib/storage';
import { FortuneDraw } from '../FortuneDraw';

const mocks = vi.hoisted(() => ({ profiles: vi.fn(), dailyByProfile: vi.fn(), dailyByBirth: vi.fn(), createProfile: vi.fn() }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return { ...real, api: { ...real.api, ...mocks } };
});

const member = { id: 'u1', provider: 'email', nickname: '서윤', email: 'a@example.com', role: 'user', credits: 0 } as never;
const daily = (headline: string, total = 72) =>
  ({
    date: todayKst().iso,
    profileId: null,
    dayPillar: { hanja: '丙午', hangul: '병오' },
    evaluation: { scores: { total } },
    gradeLabel: '좋음',
    headline,
    lucky: { color: '초록', number: 3, direction: '동쪽', item: '나무 소품', time: '오전' },
    shareText: '오늘의 한마디',
  }) as unknown as DailyFortuneDto;
const profile = { id: 'p1', name: '서윤', isPrimary: true, relation: 'self', birth: { calendar: 'solar', year: 1995, month: 3, day: 14 } };
const draft = { form: { name: '하준' }, dto: { calendar: 'solar', year: 1990, month: 5, day: 1, gender: 'male' } };

function setReducedMotion(on: boolean) {
  window.matchMedia = ((q: string) => ({ matches: on && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as never;
}

function renderDraw() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (node: ReactNode) => (
    <QueryClientProvider client={qc}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>
  );
  return render(ui(<FortuneDraw />));
}

const drawButton = () => screen.getByRole('button', { name: /오늘의 운세 뽑기|오늘 뽑은 운세 다시 보기/ });

beforeEach(() => {
  setReducedMotion(true);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  storage.remove(FORTUNE_DRAW_KEY);
  storage.remove(STORAGE_KEYS.birthDraft);
  storage.remove(STORAGE_KEYS.activeProfile);
  useSession.setState({ accessToken: null, refreshToken: null, user: null });
});

describe('FortuneDraw', () => {
  it('운세 카드 아래에 상담사 넷(말투 유형)의 방으로 가는 링크가 있고, 가장 좋은 분야를 안내한다(질문은 보내지 않는다)', async () => {
    useSession.setState({ accessToken: 't', refreshToken: 'r', user: member });
    mocks.profiles.mockResolvedValue([profile]);
    mocks.dailyByProfile.mockResolvedValue({
      ...daily('하던 일에 속도가 붙기 쉬운 날이에요'),
      categories: [
        { key: 'total', label: '총운', score: 95, message: '' },
        { key: 'love', label: '애정운', score: 60, message: '' },
        { key: 'study', label: '학업운', score: 84, message: '' },
      ],
    });
    renderDraw();
    fireEvent.click(drawButton());
    const card = await screen.findByRole('article');
    expect(within(card).getByText('오늘은 학업운이 가장 높아요. 말투가 맞는 상담사를 골라 이 운세를 이어서 물어보세요.')).toBeTruthy();
    expect(within(card).getByRole('link', { name: '진에게 이 운세로 상담하기, 정리형' })).toHaveAttribute('href', '/ask/jin?from=today');
    expect(within(card).getByRole('link', { name: '재에게 이 운세로 상담하기, 팩폭형' })).toHaveAttribute('href', '/ask/jae?from=today');
    expect(within(card).getByRole('link', { name: '몽에게 이 운세로 상담하기, 감성형' })).toHaveAttribute('href', '/ask/mong?from=today');
    expect(within(card).getByRole('link', { name: '도에게 이 운세로 상담하기, 분석형' })).toHaveAttribute('href', '/ask/do?from=today');
    expect(storage.getJSON<DrawRecord>(FORTUNE_DRAW_KEY)).toMatchObject({ field: 'study' });
  });

  it('예전에 저장한 결과(분야 없음)는 분야 없이 안내하고 상담사 넷을 보여 준다', async () => {
    useSession.setState({ accessToken: 't', refreshToken: 'r', user: member });
    mocks.profiles.mockResolvedValue([profile]);
    mocks.dailyByProfile.mockResolvedValue(daily('하던 일에 속도가 붙기 쉬운 날이에요'));
    renderDraw();
    fireEvent.click(drawButton());
    const card = await screen.findByRole('article');
    expect(within(card).getByText('말투가 맞는 상담사를 골라 오늘의 운세를 이어서 물어보세요.')).toBeTruthy();
    expect(card.querySelectorAll('[data-draw-counselor]')).toHaveLength(4);
    expect(within(card).getByRole('link', { name: '진에게 이 운세로 상담하기, 정리형' })).toHaveAttribute('href', '/ask/jin?from=today');
  });

  it('사주가 없으면 안내를 띄우고, 누르면 사주 입력 팝업이 열린다 — 서버를 부르지 않는다', async () => {
    renderDraw();
    expect(screen.getByRole('heading', { name: '오늘의 운세 뽑기' })).toBeTruthy();
    expect(screen.getByText('점통을 누르면 내 사주로 본 오늘의 운세가 나와요.')).toBeTruthy();
    expect(drawButton()).toHaveAccessibleName('점통을 흔들어 오늘의 운세 뽑기');
    expect(drawButton()).toHaveAccessibleDescription(/생년월일을 넣으면 내 사주로 본 오늘의 운세를 뽑을 수 있어요/);
    expect(drawButton()).toHaveAccessibleDescription(/점통을 누르면 입력 창이 열려요/);
    fireEvent.click(drawButton());
    const dialog = await screen.findByRole('dialog', { name: '내 사주 입력하기' });
    expect(dialog.querySelector('#draw-birthDate')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: '오늘의 운세 보기' })).toBeTruthy();
    expect(drawButton()).toHaveAttribute('data-phase', 'idle');
    expect(screen.queryByRole('article')).toBeNull();
    expect(mocks.profiles).not.toHaveBeenCalled();
    expect(mocks.dailyByBirth).not.toHaveBeenCalled();
    expect(storage.getJSON(FORTUNE_DRAW_KEY)).toBeNull();
  });

  it('팝업에서 사주를 넣으면 팝업이 닫히고 그 자리에서 오늘의 운세 카드가 펼쳐진다', async () => {
    mocks.dailyByBirth.mockResolvedValue(daily('차분히 정리하기 좋은 날이에요'));
    const user = userEvent.setup();
    renderDraw();
    await user.click(drawButton());
    const dialog = await screen.findByRole('dialog', { name: '내 사주 입력하기' });
    await user.type(within(dialog).getByLabelText('이름'), '하준');
    await user.click(within(dialog).getByRole('radio', { name: '남성' }));
    await user.type(dialog.querySelector('#draw-birthDate') as HTMLInputElement, '19900501');
    await user.click(within(dialog).getByRole('button', { name: '시간을 몰라요' }));
    await user.click(within(dialog).getByRole('button', { name: '오늘의 운세 보기' }));
    const card = await screen.findByRole('article');
    expect(within(card).getByText('차분히 정리하기 좋은 날이에요')).toBeTruthy();
    expect(within(card).getByText('하준님의 오늘')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mocks.dailyByBirth).toHaveBeenCalledWith(expect.objectContaining({ calendar: 'solar', year: 1990, month: 5, day: 1, gender: 'male' }), todayKst().iso, '하준');
    expect(storage.getJSON<{ dto: { year: number } }>(STORAGE_KEYS.birthDraft)?.dto.year).toBe(1990);
    expect(storage.getJSON<DrawRecord>(FORTUNE_DRAW_KEY)).toMatchObject({ kind: 'draft', score: 72 });
  });

  it('저장한 사주가 있으면 점수·등급·한 줄·행운 세 칸과 운세 더보기, 두 번째는 서버를 다시 부르지 않는다', async () => {
    useSession.setState({ accessToken: 't', refreshToken: 'r', user: member });
    mocks.profiles.mockResolvedValue([profile]);
    mocks.dailyByProfile.mockResolvedValue(daily('하던 일에 속도가 붙기 쉬운 날이에요'));
    renderDraw();
    fireEvent.click(drawButton());
    const card = await screen.findByRole('article');
    expect(within(card).getByText('하던 일에 속도가 붙기 쉬운 날이에요')).toBeTruthy();
    expect(within(card).getByText('서윤님의 오늘')).toBeTruthy();
    expect(within(card).getByTestId('draw-score')).toHaveTextContent('72/ 100');
    expect(within(card).getByText('좋음')).toBeTruthy();
    expect(within(card).getByText('행운의 숫자').nextSibling).toHaveTextContent('3');
    expect(within(card).getByText('행운의 색').nextSibling).toHaveTextContent('초록');
    expect(within(card).getByText('행운의 물건').nextSibling).toHaveTextContent('나무 소품');
    expect(within(card).getByRole('link', { name: /운세 더보기/ })).toHaveAttribute('href', '/today');
    expect(within(card).getByRole('button', { name: /공유하기/ })).toBeTruthy();
    expect(screen.queryByText(/생년월일을 넣으면/)).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mocks.dailyByProfile).toHaveBeenCalledWith('p1', todayKst().iso);
    expect(card.closest('[aria-live]')).toHaveAttribute('aria-live', 'polite');
    expect(storage.getJSON<DrawRecord>(FORTUNE_DRAW_KEY)).toMatchObject({ kind: 'profile', owner: 'u1:p1', score: 72 });
    expect(drawButton()).toHaveAccessibleName('점통을 흔들어 오늘 뽑은 운세 다시 보기');

    fireEvent.click(drawButton());
    await act(async () => {});
    expect(mocks.dailyByProfile).toHaveBeenCalledTimes(1);
  });

  it('공유하기는 공유 시트를 연다', async () => {
    useSession.setState({ accessToken: 't', refreshToken: 'r', user: member });
    mocks.profiles.mockResolvedValue([profile]);
    mocks.dailyByProfile.mockResolvedValue(daily('한 줄이에요'));
    renderDraw();
    fireEvent.click(drawButton());
    fireEvent.click(await screen.findByRole('button', { name: /공유하기/ }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('같은 날 다시 열면 누르지 않아도 같은 결과를 펼쳐 둔다, 다른 사람이 로그인하면 보이지 않는다', () => {
    const rec = drawFromDaily(daily('저장해 둔 한 줄이에요.', 64), { date: todayKst().iso, kind: 'profile', owner: 'u1:p1', name: '서윤' });
    storage.setJSON(FORTUNE_DRAW_KEY, rec);
    useSession.setState({ accessToken: 't', refreshToken: 'r', user: member });
    mocks.profiles.mockResolvedValue([profile]);
    renderDraw();
    expect(screen.getByText('저장해 둔 한 줄이에요.')).toBeTruthy();
    expect(screen.getByTestId('draw-score')).toHaveTextContent('64');
    cleanup();
    useSession.setState({ accessToken: 't', refreshToken: 'r', user: { ...(member as object), id: 'u2' } as never });
    renderDraw();
    expect(screen.queryByText('저장해 둔 한 줄이에요.')).toBeNull();
  });

  it('예전 형식(일반 점괘)이 남아 있으면 무시한다', () => {
    storage.setJSON(FORTUNE_DRAW_KEY, { date: todayKst().iso, kind: 'general', owner: 'general', ganzhi: { hanja: '丙午', hangul: '병오' }, headline: '예전 점괘' });
    renderDraw();
    expect(screen.queryByText('예전 점괘')).toBeNull();
    expect(drawButton()).toHaveAccessibleName('점통을 흔들어 오늘의 운세 뽑기');
  });

  it('입력해 둔 생년월일만 있으면 그 생년월일로 오늘의 운세', async () => {
    storage.setJSON(STORAGE_KEYS.birthDraft, draft);
    mocks.dailyByBirth.mockResolvedValue(daily('미뤄 둔 일을 시작하기 좋은 날이에요'));
    renderDraw();
    expect(screen.queryByText(/생년월일을 넣으면/)).toBeNull();
    fireEvent.click(drawButton());
    expect(await screen.findByText('미뤄 둔 일을 시작하기 좋은 날이에요')).toBeTruthy();
    expect(screen.getByText('하준님의 오늘')).toBeTruthy();
    expect(mocks.dailyByBirth).toHaveBeenCalledWith(draft.dto, todayKst().iso, '하준');
    expect(screen.getByRole('link', { name: /운세 더보기/ })).toHaveAttribute('href', '/today');
  });

  it('로그인한 회원은 기기에 입력값이 남아 있어도 저장한 사주가 없으면 팝업을 연다 — 남의 입력값으로 뽑지 않는다', async () => {
    useSession.setState({ accessToken: 't', refreshToken: 'r', user: member });
    storage.setJSON(STORAGE_KEYS.birthDraft, draft);
    mocks.profiles.mockResolvedValue([]);
    renderDraw();
    await waitFor(() => expect(screen.getByText(/생년월일을 넣으면/)).toBeTruthy());
    fireEvent.click(drawButton());
    expect(await screen.findByRole('dialog', { name: '내 사주 입력하기' })).toBeTruthy();
    expect(mocks.dailyByBirth).not.toHaveBeenCalled();
  });

  it('회원이 팝업에서 사주를 넣으면 계정의 내 사주로 저장한 뒤 그 사주로 뽑고, 기기 입력값은 남기지 않는다', async () => {
    useSession.setState({ accessToken: 't', refreshToken: 'r', user: member });
    mocks.profiles.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValue([profile]);
    mocks.createProfile.mockResolvedValue(profile);
    mocks.dailyByProfile.mockResolvedValue(daily('차분히 정리하기 좋은 날이에요'));
    const user = userEvent.setup();
    renderDraw();
    await waitFor(() => expect(screen.getByText(/생년월일을 넣으면/)).toBeTruthy());
    await user.click(drawButton());
    const dialog = await screen.findByRole('dialog', { name: '내 사주 입력하기' });
    await user.click(within(dialog).getByRole('radio', { name: '여성' }));
    await user.type(dialog.querySelector('#draw-birthDate') as HTMLInputElement, '19950314');
    await user.click(within(dialog).getByRole('button', { name: '시간을 몰라요' }));
    await user.click(within(dialog).getByRole('button', { name: '오늘의 운세 보기' }));
    const card = await screen.findByRole('article');
    expect(within(card).getByText('차분히 정리하기 좋은 날이에요')).toBeTruthy();
    expect(mocks.createProfile).toHaveBeenCalledWith(expect.objectContaining({ relation: 'self', birth: expect.objectContaining({ year: 1995, month: 3, day: 14, gender: 'female' }) }));
    expect(mocks.dailyByBirth).not.toHaveBeenCalled();
    expect(mocks.dailyByProfile).toHaveBeenCalledWith('p1', todayKst().iso);
    expect(storage.getJSON(STORAGE_KEYS.birthDraft)).toBeNull();
    expect(storage.getJSON<DrawRecord>(FORTUNE_DRAW_KEY)).toMatchObject({ kind: 'profile' });
  });

  it('서버에 닿지 못하면 숫자를 만들지 않고 다시 누르게 안내한다', async () => {
    storage.setJSON(STORAGE_KEYS.birthDraft, draft);
    mocks.dailyByBirth.mockRejectedValue(new Error('network'));
    renderDraw();
    fireEvent.click(drawButton());
    expect(await screen.findByText(/오늘의 운세를 불러오지 못했어요/)).toBeTruthy();
    expect(screen.queryByRole('article')).toBeNull();
    expect(drawButton()).toHaveAttribute('data-phase', 'idle');
  });

  it('움직임을 줄이지 않으면 흔들기 → 점대 올라오기 뒤에 카드를 펼친다', async () => {
    setReducedMotion(false);
    storage.setJSON(STORAGE_KEYS.birthDraft, draft);
    mocks.dailyByBirth.mockResolvedValue(daily('천천히 펼쳐지는 한 줄이에요'));
    renderDraw();
    fireEvent.click(drawButton());
    const button = drawButton();
    expect(button).toHaveAttribute('data-phase', 'shaking');
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('천천히 펼쳐지는 한 줄이에요')).toBeNull();
    await waitFor(() => expect(button).toHaveAttribute('data-phase', 'rising'), { timeout: 3000 });
    expect(await screen.findByText('천천히 펼쳐지는 한 줄이에요', undefined, { timeout: 3000 })).toBeTruthy();
    expect(button).toHaveAttribute('data-phase', 'open');
  });
});
