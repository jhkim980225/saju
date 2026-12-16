/**
 * 관리자 상담 화면(/admin/counseling) — 요약 숫자(질문·AI 답 비율·문체 탈락·환급·위기 안내), 상담사별 표, 들어온 경로 표,
 * '기록 전' 안내와 대화를 지운 환급 안내, 기간 바꾸기(7·14·30일). 서버가 준 숫자를 그대로 보이는지 본다
 */
import type { AdminCounselingDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminCounselingPage } from '../CounselingPage';

const mocks = vi.hoisted(() => ({ adminCounseling: vi.fn() }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return { ...real, api: { ...real.api, adminCounseling: mocks.adminCounseling } };
});

const kinds = (ai: number, rule: number, filtered: number, crisis: number, unrecorded = 0) => ({ ai, rule, filtered, crisis, unrecorded });
const data: AdminCounselingDto = {
  generatedAt: Date.parse('2026-12-16T06:00:00Z'),
  days: 7,
  from: '2026-12-10',
  to: '2026-12-16',
  summary: { questions: 31, answers: kinds(24, 3, 2, 1, 1), aiRate: 0.8, refunds: 4, refundsWithoutRoom: 1 },
  counselors: [
    { counselor: 'jin', questions: 12, rooms: 7, members: 5, guests: 2, answers: kinds(10, 1, 0, 0, 1), refunds: 1 },
    { counselor: 'jae', questions: 9, rooms: 4, members: 3, guests: 1, answers: kinds(6, 1, 2, 0), refunds: 2 },
    { counselor: 'mong', questions: 6, rooms: 3, members: 2, guests: 1, answers: kinds(4, 1, 0, 1), refunds: 0 },
    { counselor: 'do', questions: 4, rooms: 2, members: 2, guests: 0, answers: kinds(4, 0, 0, 0), refunds: 0 },
  ],
  sources: [
    { source: 'list', byCounselor: { jin: 5, jae: 4, mong: 2, do: 1 }, total: 12 },
    { source: 'today', byCounselor: { jin: 3, jae: 3, mong: 2, do: 2 }, total: 10 },
    { source: 'draw', byCounselor: { jin: 1, jae: 1, mong: 1, do: 0 }, total: 3 },
    { source: 'none', byCounselor: { jin: 3, jae: 1, mong: 1, do: 1 }, total: 6 },
  ],
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(createElement(QueryClientProvider, { client: qc }, createElement(MemoryRouter, null, createElement(AdminCounselingPage))));
}

afterEach(() => {
  cleanup();
  mocks.adminCounseling.mockReset();
});

describe('관리자 상담 화면', () => {
  it('요약 숫자와 상담사별 표·들어온 경로 표를 서버 숫자 그대로 보인다', async () => {
    mocks.adminCounseling.mockResolvedValue(data);
    renderPage();
    const summary = await screen.findByRole('region', { name: '최근 7일 요약' });
    expect(within(summary).getByText('2026-12-10 ~ 2026-12-16', { exact: false })).toBeInTheDocument();
    expect(within(summary).getByText('31')).toBeInTheDocument();
    expect(within(summary).getByText('80%')).toBeInTheDocument();
    expect(within(summary).getByText('AI 24 · 그 밖 6')).toBeInTheDocument();
    expect(within(summary).getByText('109 안내를 한 답, 개수만')).toBeInTheDocument();
    expect(screen.getByText(/기록하기 전\(마이그레이션 0018 적용 전\)의 답 1개/)).toBeInTheDocument();
    expect(screen.getByText(/대화를 지워 상담사를 알 수 없는 환급 1건/)).toBeInTheDocument();

    const tables = screen.getAllByRole('table');
    const jae = within(tables[0]!).getByText('재').closest('tr')!;
    expect(within(jae).getByText('팩폭형')).toBeInTheDocument();
    expect(within(jae).getByText('3 / 1')).toBeInTheDocument();
    expect(within(jae).getByText('6 (67%)')).toBeInTheDocument();
    const draw = within(tables[1]!).getByText('운세 뽑기 결과 링크').closest('tr')!;
    expect(within(draw).getAllByRole('cell').map((c) => c.textContent)).toEqual(['운세 뽑기 결과 링크', '1', '1', '1', '0', '3']);
    // 대화 내용은 화면에 없다 — 개수만
    expect(screen.getByText(/대화 내용은 보이지 않고 개수만 세요/)).toBeInTheDocument();
  });

  it('기간을 바꾸면 그 기간으로 다시 묻는다', async () => {
    mocks.adminCounseling.mockResolvedValue(data);
    renderPage();
    await screen.findByRole('region', { name: '최근 7일 요약' });
    expect(mocks.adminCounseling).toHaveBeenLastCalledWith(7);
    mocks.adminCounseling.mockResolvedValue({ ...data, days: 30, summary: { ...data.summary, aiRate: null } });
    fireEvent.click(screen.getByRole('radio', { name: '30일' }));
    await waitFor(() => expect(mocks.adminCounseling).toHaveBeenLastCalledWith(30));
    const summary = await screen.findByRole('region', { name: '최근 30일 요약' });
    // 종류를 아는 답이 없으면 비율 대신 '-'
    expect(within(summary).getByText('-')).toBeInTheDocument();
  });

  it('불러오지 못하면 다시 시도 안내', async () => {
    mocks.adminCounseling.mockRejectedValue(new Error('관리자만 사용할 수 있어요.'));
    renderPage();
    expect(await screen.findByText('상담 집계를 불러오지 못했어요')).toBeInTheDocument();
  });
});
