/**
 * 출석 카드 — 7칸 도장(오늘 표시), 연속 일수, 남은 날·지급·월 상한 안내.
 * useAttendance — 로그인한 회원일 때만 부르고(비회원·게스트는 부르지 않는다), 7일째 첫 출석이면 토스트를 한 번만 띄운다. 토스 미니앱은 다루지 않는다.
 */
import type { AttendanceDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/Toast';
import { useSession } from '@/lib/session';
import { AttendanceCard, useAttendance } from '../AttendanceCard';

const mocks = vi.hoisted(() => ({ attendanceCheck: vi.fn() }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return { ...real, api: { ...real.api, attendanceCheck: mocks.attendanceCheck } };
});

const base: AttendanceDto = { date: '2026-12-03', streak: 3, cycleDay: 3, cycleDays: 7, rewardCredits: 1, rewardedToday: 0, rewardSkipped: null, firstCheckToday: true, credits: 0 };
const member = { id: 'u1', provider: 'email', nickname: '서윤', email: 'a@example.com', role: 'user', credits: 0 } as never;
const guest = { id: 'g1', provider: 'guest', nickname: '별빛1234', email: null, role: 'user', credits: 0 } as never;

function wrap(children: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return createElement(QueryClientProvider, { client: qc }, children);
}

beforeEach(() => {
  useSession.setState({ accessToken: 't', refreshToken: 'r', user: member });
  useToast.setState({ message: null });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  useSession.setState({ accessToken: null, refreshToken: null, user: null });
});

describe('AttendanceCard', () => {
  it('3일째: 도장 3칸·오늘 표시·남은 날 안내', () => {
    render(wrap(createElement(AttendanceCard, { data: base })));
    expect(screen.getByRole('heading', { name: '출석 체크' })).toBeTruthy();
    expect(screen.getByText('3일째 출석 중')).toBeTruthy();
    const stamps = document.querySelectorAll('li[data-stamp]');
    expect(stamps).toHaveLength(7);
    expect([...stamps].filter((li) => li.getAttribute('data-stamp') === 'done')).toHaveLength(3);
    expect(document.querySelector('li[aria-current="date"]')?.textContent).toContain('3일째 출석함, 오늘');
    expect(screen.getByText('7일째 출석하면 질문권 1회')).toBeTruthy();
    expect(screen.getByText('4일 더 이어서 출석하면 AI 상담 질문권 1회를 받아요.')).toBeTruthy();
  });

  it('7일째 지급: 받았다는 안내', () => {
    render(wrap(createElement(AttendanceCard, { data: { ...base, streak: 7, cycleDay: 7, rewardedToday: 1, credits: 1 } })));
    expect(screen.getByText('7일 연속 출석으로 AI 상담 질문권 1회를 받았어요.')).toBeTruthy();
    expect(document.querySelectorAll('li[data-stamp="done"]')).toHaveLength(7);
  });

  it('14일째(두 번째 주기)도 7칸 기준, 월 상한이면 그 안내', () => {
    render(wrap(createElement(AttendanceCard, { data: { ...base, streak: 14, cycleDay: 7, rewardSkipped: 'MONTHLY_CAP' } })));
    expect(screen.getByText('14일째 출석 중')).toBeTruthy();
    expect(screen.getByText(/이번 달 출석 보상은 모두 받았어요/)).toBeTruthy();
  });

});

describe('useAttendance', () => {
  function Probe({ enabled }: { enabled: boolean }) {
    const q = useAttendance(enabled);
    return createElement('p', null, q.data ? `streak:${q.data.streak}` : 'none');
  }

  it('세션이 없으면 부르지 않는다', async () => {
    useSession.setState({ accessToken: null, user: null });
    render(wrap(createElement(Probe, { enabled: true })));
    await act(async () => {});
    expect(mocks.attendanceCheck).not.toHaveBeenCalled();
    expect(screen.getByText('none')).toBeTruthy();
  });

  it('게스트 세션이면 부르지 않는다(출석은 로그인한 회원만)', async () => {
    useSession.setState({ accessToken: 'g', user: guest });
    render(wrap(createElement(Probe, { enabled: true })));
    await act(async () => {});
    expect(mocks.attendanceCheck).not.toHaveBeenCalled();
    expect(screen.getByText('none')).toBeTruthy();
  });

  it('7일째 첫 출석이면 토스트 — 같은 사용자·날짜로 다시 열어도 다시 띄우지 않는다', async () => {
    const reward = { ...base, date: '2026-12-04', streak: 7, cycleDay: 7, rewardedToday: 1, credits: 1 };
    mocks.attendanceCheck.mockResolvedValue(reward);
    render(wrap(createElement(Probe, { enabled: true })));
    await waitFor(() => expect(screen.getByText('streak:7')).toBeTruthy());
    expect(mocks.attendanceCheck).toHaveBeenCalledTimes(1);
    expect(useToast.getState().message).toBe('출석 보상으로 질문권 1회를 받았어요');

    cleanup();
    useToast.setState({ message: null });
    render(wrap(createElement(Probe, { enabled: true })));
    await waitFor(() => expect(screen.getByText('streak:7')).toBeTruthy());
    expect(useToast.getState().message).toBeNull();
  });

  it('지급이 없는 날이나 두 번째 확인이면 토스트를 띄우지 않는다', async () => {
    mocks.attendanceCheck.mockResolvedValue({ ...base, date: '2026-12-05', firstCheckToday: false, rewardedToday: 1, streak: 7, cycleDay: 7 });
    render(wrap(createElement(Probe, { enabled: true })));
    await waitFor(() => expect(screen.getByText('streak:7')).toBeTruthy());
    expect(useToast.getState().message).toBeNull();
  });
});
