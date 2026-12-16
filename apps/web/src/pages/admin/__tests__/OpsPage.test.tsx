/**
 * 관리자 운영 상태(/admin/ops) — 요약 숫자, 예약 실행 결과(정상·실패·지연·꺼짐), 결제 웹훅 목록(주문 화면 링크), 날짜별 지표, 기간 바꾸기.
 * 대시보드 맨 위 '확인할 일' 줄 — 항목별 링크, 모두 0 이고 마감이 90일 넘게 남았으면 숨김
 */
import type { AdminOpsDto, AdminTodoDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement, type ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminDashboardPage } from '../DashboardPage';
import { AdminOpsPage } from '../OpsPage';

const mocks = vi.hoisted(() => ({ adminOps: vi.fn(), adminTodo: vi.fn(), adminStats: vi.fn() }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return { ...real, api: { ...real.api, adminOps: mocks.adminOps, adminTodo: mocks.adminTodo, adminStats: mocks.adminStats } };
});

const T = Date.parse('2026-12-16T06:00:00Z');
const job = (over: Partial<AdminOpsDto['cronJobs'][number]>): AdminOpsDto['cronJobs'][number] => ({
  name: '운영 하루 요약',
  schedule: '매일 08:00 KST',
  cron: '0 23 * * *',
  enabled: true,
  lastStartedAt: T - 3_600_000,
  lastDurationMs: 1500,
  lastOk: true,
  lastError: null,
  runs: 7,
  failures: 0,
  delayed: false,
  status: 'ok',
  ...over,
});
const day = (date: string, over: Partial<AdminOpsDto['daily'][number]> = {}): AdminOpsDto['daily'][number] => ({
  date,
  serverErrors: 0,
  aiCalls: 0,
  aiFailures: 0,
  aiCostKrw: 0,
  aiByKind: { report: 0, taekil: 0, chat: 0, tarot: 0, dream: 0 },
  ...over,
});
const data: AdminOpsDto = {
  generatedAt: T,
  days: 7,
  cronJobs: [
    job({ name: '매일 저녁 질문권', schedule: '매일 20:00 KST', cron: '0 11 * * *' }),
    job({ name: '결제 확인 지연', schedule: '10분마다', cron: '*/10 * * * *', delayed: true, status: 'delayed', lastStartedAt: T - 40 * 60_000 }),
    job({ name: '운영 집계 정리', status: 'failed', lastOk: false, lastError: 'Error: D1 시간 초과', failures: 2 }),
    job({ name: '오늘의 운세 푸시', enabled: false, status: 'off', lastStartedAt: null, lastDurationMs: null, lastOk: null, runs: 0 }),
  ],
  webhooks: [
    { receivedAt: T - 60_000, provider: 'groble', providerLabel: '웹(그로블)', type: 'payment.completed', productName: 'AI 상담 10회', amount: 3900, orderId: 'order-abc', result: 'processed' },
    { receivedAt: T - 120_000, provider: 'groble', providerLabel: '웹(그로블)', type: 'payment.refunded', productName: null, amount: 1000, orderId: null, result: 'unprocessed' },
  ],
  pendingPayments: 3,
  delayedPayments: 1,
  lockedLogins: 2,
  daily: [day('2026-12-15', { serverErrors: 4, aiCalls: 10 }), day('2026-12-16', { serverErrors: 1, aiCalls: 5, aiFailures: 2, aiCostKrw: 120, aiByKind: { report: 1, taekil: 1, chat: 2, tarot: 1, dream: 0 } })],
};

const renderWith = (el: ReactElement) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(createElement(QueryClientProvider, { client: qc }, createElement(MemoryRouter, null, el)));
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('AdminOpsPage', () => {
  it('요약·예약 실행 결과·결제 웹훅·날짜별 지표를 보여 준다', async () => {
    mocks.adminOps.mockResolvedValue(data);
    renderWith(createElement(AdminOpsPage));
    expect(await screen.findByText('예약 실행 결과')).toBeTruthy();
    expect(mocks.adminOps).toHaveBeenCalledWith(7);

    // 요약 — 서버 오류·AI 호출은 기간 합계
    expect(screen.getByText('5건')).toBeTruthy();
    expect(screen.getByText('15회')).toBeTruthy();
    expect(screen.getByText('실패 2회')).toBeTruthy();
    expect(screen.getByText('30분 넘김 1건')).toBeTruthy();
    expect(screen.getByText('2개')).toBeTruthy();

    // 예약 실행 — 상태 표시와 실패 오류
    const row = (name: string) => screen.getByText(name).closest('tr')!;
    expect(within(row('매일 저녁 질문권')).getByText('정상')).toBeTruthy();
    expect(within(row('매일 저녁 질문권')).getByText('1.5초')).toBeTruthy();
    expect(within(row('결제 확인 지연')).getByText('지연')).toBeTruthy();
    expect(within(row('운영 집계 정리')).getByText('실패')).toBeTruthy();
    expect(within(row('운영 집계 정리')).getByText('Error: D1 시간 초과')).toBeTruthy();
    expect(within(row('오늘의 운세 푸시')).getByText('꺼짐')).toBeTruthy();

    // 결제 웹훅 — 종류 이름, 금액, 처리 결과, 주문 화면 링크
    const paid = screen.getByText('결제 완료').closest('tr')!;
    expect(within(paid).getByText('AI 상담 10회')).toBeTruthy();
    expect(within(paid).getByText('3,900원')).toBeTruthy();
    expect(within(paid).getByText('처리함')).toBeTruthy();
    expect(within(paid).getByRole('link', { name: 'order-abc' }).getAttribute('href')).toBe('/admin/orders?q=order-abc');
    const refund = screen.getByText('환불').closest('tr')!;
    expect(within(refund).getByText('처리 안 됨')).toBeTruthy();
    expect(within(refund).getByText('주문 없음')).toBeTruthy();

    // 날짜별 지표 — 최근 날짜부터, 다듬기는 리포트+택일
    const today = screen.getByText('12/16').closest('tr')!;
    const cells = within(today).getAllByRole('cell').map((c) => c.textContent);
    expect(cells).toEqual(['12/16', '1', '5', '2', '120원', '2', '0', '1', '2']);
  });

  it('기간을 바꾸면 그 기간으로 다시 부른다', async () => {
    mocks.adminOps.mockImplementation(async (days: number) => ({ ...data, days }));
    renderWith(createElement(AdminOpsPage));
    await screen.findByText('예약 실행 결과');
    fireEvent.click(screen.getByRole('radio', { name: '30일' }));
    await waitFor(() => expect(mocks.adminOps).toHaveBeenCalledWith(30));
    expect(await screen.findByText('최근 30일')).toBeTruthy();
  });

  it('불러오지 못하면 다시 시도 안내를 보인다', async () => {
    mocks.adminOps.mockRejectedValue(new Error('관리자만 사용할 수 있어요.'));
    renderWith(createElement(AdminOpsPage));
    expect(await screen.findByText('운영 상태를 불러오지 못했어요')).toBeTruthy();
  });
});

describe('대시보드 확인할 일', () => {
  const todo = (over: Partial<AdminTodoDto>): AdminTodoDto => ({
    generatedAt: T,
    openInquiries: 0,
    refundRequests: 0,
    delayedCronJobs: 0,
    newYearDeadline: '2027-09-30',
    daysToNewYearDeadline: 288,
    ...over,
  });

  it('항목마다 해당 화면으로 잇는다', async () => {
    mocks.adminStats.mockReturnValue(new Promise(() => {}));
    mocks.adminTodo.mockResolvedValue(todo({ openInquiries: 2, refundRequests: 1, delayedCronJobs: 1 }));
    renderWith(createElement(AdminDashboardPage));
    const bar = await screen.findByRole('region', { name: '확인할 일' });
    const link = (name: string) => within(bar).getByRole('link', { name }).getAttribute('href');
    expect(link('답변 대기 문의 2건')).toBe('/admin/inquiries?status=open');
    expect(link('환불 요청 1건')).toBe('/admin/orders?status=refund_requested');
    expect(link('지연된 예약 실행 1개')).toBe('/admin/ops');
    // 마감이 90일 넘게 남았으면 마감 항목은 없다
    expect(within(bar).queryByText(/2028 신년운세/)).toBeNull();
  });

  it('모두 0 이고 마감이 90일 넘게 남았으면 줄을 숨긴다', async () => {
    mocks.adminStats.mockReturnValue(new Promise(() => {}));
    mocks.adminTodo.mockResolvedValue(todo({}));
    renderWith(createElement(AdminDashboardPage));
    await waitFor(() => expect(mocks.adminTodo).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByRole('region', { name: '확인할 일' })).toBeNull();
  });

  it('마감이 90일 안으로 들어오면 다른 항목이 0 이어도 보인다', async () => {
    mocks.adminStats.mockReturnValue(new Promise(() => {}));
    mocks.adminTodo.mockResolvedValue(todo({ daysToNewYearDeadline: 45 }));
    renderWith(createElement(AdminDashboardPage));
    const bar = await screen.findByRole('region', { name: '확인할 일' });
    expect(within(bar).getByText('2028 신년운세 상품 추가 마감(2027-09-30)까지 45일')).toBeTruthy();
  });
});
