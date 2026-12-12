/**
 * 오늘의 점괘 뽑기 — 사주 유무 분기(저장한 사주 · 입력해 둔 생년월일 · 없음), 하루 한 번 저장, 움직임 줄이기.
 */
import type { DailyFortuneDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { todayKst } from '@/lib/format';
import { FORTUNE_DRAW_KEY, generalFortuneOf, type DrawRecord } from '@/lib/fortuneDraw';
import { useSession } from '@/lib/session';
import { STORAGE_KEYS, storage } from '@/lib/storage';
import { FortuneDraw } from '../FortuneDraw';

const mocks = vi.hoisted(() => ({ profiles: vi.fn(), dailyByProfile: vi.fn(), dailyByBirth: vi.fn() }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return { ...real, api: { ...real.api, ...mocks } };
});

const member = { id: 'u1', provider: 'email', nickname: '서윤', email: 'a@example.com', role: 'user', credits: 0 } as never;
const daily = (headline: string) => ({ date: todayKst().iso, profileId: null, dayPillar: { hanja: '丙午', hangul: '병오' }, headline }) as unknown as DailyFortuneDto;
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

const drawButton = () => screen.getByRole('button', { name: /오늘의 점괘 뽑기|오늘 뽑은 점괘 다시 보기/ });

beforeEach(() => setReducedMotion(true));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  storage.remove(FORTUNE_DRAW_KEY);
  storage.remove(STORAGE_KEYS.birthDraft);
  storage.remove(STORAGE_KEYS.activeProfile);
  useSession.setState({ accessToken: null, refreshToken: null, user: null });
});

describe('FortuneDraw', () => {
  it('사주가 없으면 일진 점괘와 사주 입력 안내 — 서버를 부르지 않는다', async () => {
    renderDraw();
    expect(screen.getByRole('heading', { name: '오늘의 점괘 뽑기' })).toBeTruthy();
    expect(drawButton()).toHaveAccessibleName('점통을 흔들어 오늘의 점괘 뽑기');
    fireEvent.click(drawButton());
    const g = await generalFortuneOf(todayKst().iso);
    expect(await screen.findByText(g.headline)).toBeTruthy();
    expect(screen.getByText(new RegExp(`오늘의 일진 ${g.ganzhi.hangul}\\(${g.ganzhi.hanja}\\)일`))).toBeTruthy();
    expect(screen.getByText(/달달사주 기준 문장이에요/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /생년월일을 넣으면 내 사주에 맞춘 점괘를 볼 수 있어요/ })).toHaveAttribute('href', '#saju-form');
    expect(screen.queryByRole('link', { name: /오늘의 운세 자세히 보기/ })).toBeNull();
    expect(mocks.profiles).not.toHaveBeenCalled();
    expect(mocks.dailyByBirth).not.toHaveBeenCalled();
    // 결과는 aria-live 영역에
    expect(screen.getByText(g.headline).closest('[aria-live]')).toHaveAttribute('aria-live', 'polite');
    // 하루 한 번 저장
    const saved = storage.getJSON<DrawRecord>(FORTUNE_DRAW_KEY)!;
    expect(saved).toMatchObject({ date: todayKst().iso, kind: 'general', headline: g.headline });
    expect(drawButton()).toHaveAccessibleName('점통을 흔들어 오늘 뽑은 점괘 다시 보기');
  });

  it('같은 날 다시 열면 누르지 않아도 같은 점괘를 펼쳐 둔다', async () => {
    const rec: DrawRecord = { date: todayKst().iso, kind: 'general', owner: 'general', ganzhi: { hanja: '丙午', hangul: '병오' }, headline: '저장해 둔 한 줄이에요.', basis: '짜임입니다.' };
    storage.setJSON(FORTUNE_DRAW_KEY, rec);
    renderDraw();
    expect(screen.getByText('저장해 둔 한 줄이에요.')).toBeTruthy();
    fireEvent.click(drawButton());
    await waitFor(() => expect(storage.getJSON<DrawRecord>(FORTUNE_DRAW_KEY)?.headline).toBe('저장해 둔 한 줄이에요.'));
    expect(screen.getByText('저장해 둔 한 줄이에요.')).toBeTruthy();
  });

  it('어제 뽑은 점괘는 보이지 않는다', () => {
    storage.setJSON(FORTUNE_DRAW_KEY, { date: '2000-01-01', kind: 'general', owner: 'general', ganzhi: { hanja: '戊午', hangul: '무오' }, headline: '어제 한 줄' });
    renderDraw();
    expect(screen.queryByText('어제 한 줄')).toBeNull();
    expect(drawButton()).toHaveAccessibleName('점통을 흔들어 오늘의 점괘 뽑기');
  });

  it('저장한 사주가 있으면 오늘의 운세 한 줄과 /today 버튼, 두 번째는 서버를 다시 부르지 않는다', async () => {
    useSession.setState({ accessToken: 't', refreshToken: 'r', user: member });
    mocks.profiles.mockResolvedValue([profile]);
    mocks.dailyByProfile.mockResolvedValue(daily('하던 일에 속도가 붙기 쉬운 날이에요'));
    renderDraw();
    fireEvent.click(drawButton());
    expect(await screen.findByText('하던 일에 속도가 붙기 쉬운 날이에요')).toBeTruthy();
    expect(screen.getByText('서윤님의 오늘의 한 줄')).toBeTruthy();
    expect(screen.getByRole('link', { name: /오늘의 운세 자세히 보기/ })).toHaveAttribute('href', '/today');
    expect(screen.queryByRole('link', { name: /생년월일을 넣으면/ })).toBeNull();
    expect(mocks.dailyByProfile).toHaveBeenCalledWith('p1', todayKst().iso);
    expect(storage.getJSON<DrawRecord>(FORTUNE_DRAW_KEY)).toMatchObject({ kind: 'profile', owner: 'u1:p1' });

    fireEvent.click(drawButton());
    await act(async () => {});
    expect(mocks.dailyByProfile).toHaveBeenCalledTimes(1);
  });

  it('다른 사람이 로그인한 기기에서는 남의 점괘를 보여 주지 않는다', () => {
    storage.setJSON(FORTUNE_DRAW_KEY, { date: todayKst().iso, kind: 'profile', owner: 'u1:p1', ganzhi: { hanja: '丙午', hangul: '병오' }, headline: '서윤의 한 줄', name: '서윤' });
    useSession.setState({ accessToken: 't', refreshToken: 'r', user: { ...(member as object), id: 'u2' } as never });
    renderDraw();
    expect(screen.queryByText('서윤의 한 줄')).toBeNull();
  });

  it('입력해 둔 생년월일만 있으면 그 생년월일로 오늘의 운세 한 줄', async () => {
    storage.setJSON(STORAGE_KEYS.birthDraft, draft);
    mocks.dailyByBirth.mockResolvedValue(daily('미뤄 둔 일을 시작하기 좋은 날이에요'));
    renderDraw();
    fireEvent.click(drawButton());
    expect(await screen.findByText('미뤄 둔 일을 시작하기 좋은 날이에요')).toBeTruthy();
    expect(screen.getByText('하준님의 오늘의 한 줄')).toBeTruthy();
    expect(mocks.dailyByBirth).toHaveBeenCalledWith(draft.dto, todayKst().iso, '하준');
    expect(screen.getByRole('link', { name: /오늘의 운세 자세히 보기/ })).toHaveAttribute('href', '/today');
  });

  it('서버에 닿지 못하면 일진 점괘로 대신한다', async () => {
    storage.setJSON(STORAGE_KEYS.birthDraft, draft);
    mocks.dailyByBirth.mockRejectedValue(new Error('network'));
    renderDraw();
    fireEvent.click(drawButton());
    const g = await generalFortuneOf(todayKst().iso);
    expect(await screen.findByText(g.headline)).toBeTruthy();
  });

  it('움직임을 줄이지 않으면 흔들기 → 점대 올라오기 뒤에 카드를 펼친다', async () => {
    setReducedMotion(false);
    renderDraw();
    fireEvent.click(drawButton());
    const button = drawButton();
    expect(button).toHaveAttribute('data-phase', 'shaking');
    expect(button).toHaveAttribute('aria-busy', 'true');
    const g = await generalFortuneOf(todayKst().iso);
    expect(screen.queryByText(g.headline)).toBeNull();
    await waitFor(() => expect(button).toHaveAttribute('data-phase', 'rising'), { timeout: 3000 });
    expect(await screen.findByText(g.headline, undefined, { timeout: 3000 })).toBeTruthy();
    expect(button).toHaveAttribute('data-phase', 'open');
  });
});
