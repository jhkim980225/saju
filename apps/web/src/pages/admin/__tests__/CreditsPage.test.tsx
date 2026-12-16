/**
 * 관리자 질문권 화면(/admin/credits) — 요약 숫자, 출처별 원장(0건인 가입 보너스·병합·기타는 숨김, 유상분은 질문권 칸 아래),
 * 저녁 8시 지급 기록(실행 시각·대상 회원·지급·건너뜀·결과, 기록 전 날 표시), 잔액 분포, 기간 바꾸기(7·14·30일)
 */
import type { AdminCreditsDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminCreditsPage } from '../CreditsPage';

const mocks = vi.hoisted(() => ({ adminCredits: vi.fn() }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return { ...real, api: { ...real.api, adminCredits: mocks.adminCredits } };
});

const zero = { count: 0, delta: 0, paidDelta: 0 };
const data: AdminCreditsDto = {
  generatedAt: Date.parse('2026-12-16T06:00:00Z'),
  days: 7,
  from: '2026-12-10',
  to: '2026-12-16',
  summary: {
    granted: { paid: 30, free: 12 },
    used: { paid: 4, free: 9 },
    aiRefunded: { paid: 1, free: 2 },
    revoked: 10,
    balance: { paid: 26, free: 40 },
    dailyTicketCappedNow: 7,
    dailyTicketMembersNow: 20,
  },
  categories: [
    { category: 'purchase', count: 3, delta: 30, paidDelta: 30 },
    { category: 'daily_ticket', count: 8, delta: 8, paidDelta: 0 },
    { category: 'attendance', count: 1, delta: 1, paidDelta: 0 },
    { category: 'rewarded_ad', count: 2, delta: 2, paidDelta: 0 },
    { category: 'admin_grant', count: 1, delta: 1, paidDelta: 0 },
    { category: 'signup_bonus', ...zero },
    { category: 'consume_chat', count: 10, delta: -11, paidDelta: -4 },
    { category: 'consume_dream', count: 2, delta: -2, paidDelta: 0 },
    { category: 'ai_refund', count: 3, delta: 3, paidDelta: 1 },
    { category: 'order_refund', count: 1, delta: -10, paidDelta: -10 },
    { category: 'guest_merge', ...zero },
    { category: 'other', count: 1, delta: 5, paidDelta: 0 },
  ],
  dailyTicket: {
    firstDate: '2026-12-15',
    days: [
      { date: '2026-12-16', granted: 0, ranAt: null, members: null, skipped: null, recorded: false, status: 'waiting' },
      { date: '2026-12-15', granted: 8, ranAt: Date.parse('2026-12-15T11:00:04Z'), members: 20, skipped: 12, recorded: true, status: 'ok' },
      { date: '2026-12-14', granted: 5, ranAt: Date.parse('2026-12-14T11:00:02Z'), members: null, skipped: null, recorded: false, status: 'ok' },
      { date: '2026-12-13', granted: 0, ranAt: null, members: null, skipped: null, recorded: false, status: 'missed' },
      { date: '2026-12-12', granted: 0, ranAt: Date.parse('2026-12-12T11:00:01Z'), members: 18, skipped: 18, recorded: true, status: 'all_capped' },
      { date: '2026-12-11', granted: 0, ranAt: null, members: null, skipped: null, recorded: false, status: 'before_start' },
    ],
  },
  balances: {
    members: 20,
    buckets: [
      { bucket: '0', members: 5, withPaid: 0 },
      { bucket: '1', members: 6, withPaid: 1 },
      { bucket: '2', members: 4, withPaid: 0 },
      { bucket: '3-10', members: 4, withPaid: 3 },
      { bucket: '11+', members: 1, withPaid: 1 },
    ],
  },
};

const renderPage = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(createElement(QueryClientProvider, { client: qc }, createElement(AdminCreditsPage)));
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('AdminCreditsPage', () => {
  it('요약·출처별 원장·저녁 질문권 기록·잔액 분포를 보여 준다', async () => {
    mocks.adminCredits.mockResolvedValue(data);
    renderPage();
    expect(await screen.findByText('출처별 원장')).toBeTruthy();
    expect(mocks.adminCredits).toHaveBeenCalledWith(7);

    // 요약
    expect(screen.getByText('유상 30 · 무상 12')).toBeTruthy();
    expect(screen.getByText('상담 11 · 꿈풀이 2')).toBeTruthy();
    expect(screen.getByText('7명')).toBeTruthy();

    // 출처별 원장 — 0건인 가입 보너스·게스트 병합은 숨기고, 기타는 건수가 있어 보인다
    const ledgerCard = screen.getByText('출처별 원장').closest('div')!.parentElement!;
    const ledger = within(ledgerCard);
    expect(ledger.getByText('매일 저녁 질문권')).toBeTruthy();
    expect(ledger.getByText('상담에 씀')).toBeTruthy();
    expect(ledger.getByText('기타')).toBeTruthy();
    expect(ledger.queryByText('가입 보너스')).toBeNull();
    expect(ledger.queryByText('게스트 병합 이동')).toBeNull();
    // 설계 보드와 같은 칸
    expect(ledger.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['출처', '구분', '건수', '질문권', '원장 표시']);
    const chatRow = ledger.getByText('상담에 씀').closest('tr')!;
    expect(within(chatRow).getByText('−11')).toBeTruthy();
    expect(within(chatRow).getByText('유상 −4')).toBeTruthy();
    // 모두 유상이면 유상 줄을 따로 쓰지 않는다
    const refundRow = ledger.getByText('결제 환불로 회수').closest('tr')!;
    expect(within(refundRow).getByText('−10')).toBeTruthy();
    expect(within(refundRow).queryByText(/유상 −/)).toBeNull();

    // 저녁 8시 지급 기록 — 실행 시각은 KST, 대상 회원·지급·건너뜀
    const ticketCard = within(screen.getByText('저녁 8시 지급 기록').closest('div')!.parentElement!);
    expect(ticketCard.getByText('건너뜀 = 무상 잔액이 상한 2회 이상인 회원')).toBeTruthy();
    expect(ticketCard.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['날짜', '실행 시각', '대상 회원', '지급', '건너뜀', '결과']);
    const cells = (date: string) => within(screen.getByText(date).closest('tr')!).getAllByRole('cell').map((c) => c.textContent);
    expect(cells('2026-12-15')).toEqual(['2026-12-15', '20:00:04', '20명', '8명', '12명', '정상']);
    // 실행 결과를 남기기 전 날은 원장으로 센 지급 수와 '기록 전'
    expect(cells('2026-12-14')).toEqual(['2026-12-14', '20:00:02', '-', '5명', '-', '정상기록 전']);
    expect(cells('2026-12-16').at(-1)).toBe('대기');
    expect(cells('2026-12-13').at(-1)).toBe('실행 빠짐');
    expect(cells('2026-12-12').at(-1)).toBe('정상(모두 상한)');
    expect(cells('2026-12-11').at(-1)).toBe('제도 시작 전');

    // 잔액 분포
    const row = screen.getByText('3~10회').closest('tr')!;
    expect(within(row).getByText('4명')).toBeTruthy();
    expect(within(row).getByText('3명')).toBeTruthy();
    expect(within(row).getByText('20%')).toBeTruthy();
  });

  it('기간을 바꾸면 그 기간으로 다시 부른다', async () => {
    mocks.adminCredits.mockImplementation(async (days: number) => ({ ...data, days }));
    renderPage();
    await screen.findByText('출처별 원장');
    fireEvent.click(screen.getByRole('radio', { name: '30일' }));
    await waitFor(() => expect(mocks.adminCredits).toHaveBeenCalledWith(30));
    expect(await screen.findByText(/최근 30일/)).toBeTruthy();
  });

  it('불러오지 못하면 다시 시도 안내를 보인다', async () => {
    mocks.adminCredits.mockRejectedValue(new Error('관리자만 사용할 수 있어요.'));
    renderPage();
    expect(await screen.findByText('질문권 집계를 불러오지 못했어요')).toBeTruthy();
  });
});
