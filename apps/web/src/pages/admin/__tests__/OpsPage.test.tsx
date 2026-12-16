/**
 * 관리자 운영 상태(/admin/ops) — 요약 숫자, 예약 실행(설계 보드처럼 같은 크론 작업은 한 줄, 정상·실패·지연·꺼짐), 결제 웹훅 목록
 * (처리함·중복·대상 미정·환불 필요·처리 안 됨, 주문 화면 링크), 날짜별 지표, 기간 바꾸기.
 * 대시보드 맨 위 '확인할 일' 줄 — 늘 보이고, 항목별 링크와 서버가 고른 마감(콘텐츠 점검으로 이어짐)
 */
import type { AdminContentDeadlineDto, AdminOpsDto, AdminTodoDto } from '@saju/shared';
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
    job({ name: '운영 하루 요약', lastDurationMs: 500 }),
    job({ name: '묶음 알림 정리', schedule: '10분마다', cron: '*/10 * * * *', lastStartedAt: T - 5 * 60_000 }),
    job({ name: '오늘의 운세 푸시', enabled: false, status: 'off', lastStartedAt: null, lastDurationMs: null, lastOk: null, runs: 0 }),
    job({ name: '토스 환불 확인', enabled: false, status: 'off', lastStartedAt: null, lastDurationMs: null, lastOk: null, runs: 0 }),
  ],
  webhooks: [
    { receivedAt: T - 60_000, provider: 'groble', providerLabel: '웹(그로블)', type: 'payment.completed', productName: 'AI 상담 10회', amount: 3900, orderId: 'order-abc', result: 'processed' },
    { receivedAt: T - 120_000, provider: 'groble', providerLabel: '웹(그로블)', type: 'payment.refunded', productName: null, amount: 1000, orderId: null, result: 'unprocessed' },
    { receivedAt: T - 180_000, provider: 'groble', providerLabel: '웹(그로블)', type: 'payment.completed', productName: 'AI 상담 30회', amount: 9900, orderId: 'order-dup', result: 'duplicate' },
    { receivedAt: T - 240_000, provider: 'groble', providerLabel: '웹(그로블)', type: 'payment.completed', productName: '2027 신년운세', amount: 5900, orderId: 'order-pending', result: 'pending_target' },
    { receivedAt: T - 300_000, provider: 'iap_apple', providerLabel: 'App Store', type: 'DUPLICATE_PAYMENT', productName: '평생 사주분석서', amount: 9900, orderId: 'order-twice', result: 'refund_needed' },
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
  it('요약·예약 실행·결제 웹훅·날짜별 지표를 설계 보드의 칸으로 보여 준다', async () => {
    mocks.adminOps.mockResolvedValue(data);
    renderWith(createElement(AdminOpsPage));
    expect(await screen.findByText('예약 실행')).toBeTruthy();
    expect(mocks.adminOps).toHaveBeenCalledWith(7);

    // 요약 — 서버 오류·AI 호출은 기간 합계
    expect(screen.getByText('5건')).toBeTruthy();
    expect(screen.getByText('15회')).toBeTruthy();
    expect(screen.getByText('상담·꿈풀이·타로·다듬기 · 실패 2회')).toBeTruthy();
    expect(screen.getByText('10분마다 재확인 · 30분 넘김 1건')).toBeTruthy();
    expect(screen.getByText('실패 누적으로 잠긴 계정')).toBeTruthy();
    expect(screen.getByText('2개')).toBeTruthy();

    // 예약 실행 — 같은 크론의 작업은 한 줄(결과는 더 나쁜 쪽), 순서와 칸은 설계 보드와 같다
    expect(screen.getByText('결과 칸 색: 초록 정상 · 회색 꺼짐 · 빨강 실패나 지연')).toBeTruthy();
    const cronCard = within(screen.getByText('예약 실행').closest('div')!.parentElement!);
    expect(cronCard.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['일', '주기', '마지막 실행', '소요', '결과']);
    expect(cronCard.getAllByRole('row').slice(1).map((r) => r.querySelector('td')!.textContent)).toEqual(['매일 저녁 질문권', '운영 하루 요약 · 집계 정리', '오늘의 운세 푸시', '결제 확인 지연 · 묶음 알림 정리', '토스 환불 확인']);
    const row = (name: string) => cronCard.getByText(name).closest('tr')!;
    expect(within(row('매일 저녁 질문권')).getByText('정상')).toBeTruthy();
    expect(within(row('매일 저녁 질문권')).getByText('1.5초')).toBeTruthy();
    expect(within(row('결제 확인 지연 · 묶음 알림 정리')).getByText('지연')).toBeTruthy();
    expect(within(row('운영 하루 요약 · 집계 정리')).getByText('실패')).toBeTruthy();
    expect(within(row('운영 하루 요약 · 집계 정리')).getByText('Error: D1 시간 초과')).toBeTruthy();
    // 묶은 줄의 소요는 합
    expect(within(row('운영 하루 요약 · 집계 정리')).getByText('2.0초')).toBeTruthy();
    expect(within(row('오늘의 운세 푸시')).getByText('꺼짐')).toBeTruthy();
    expect(within(row('토스 환불 확인')).getByText('매일 08:00 KST(토스 보류)')).toBeTruthy();

    // 결제 웹훅 — 종류 이름, 금액, 처리 결과, 주문 화면 링크
    const hookCard = within(screen.getByText('결제 웹훅 최근 수신').parentElement!);
    expect(hookCard.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['받은 시각', '종류', '상품', '금액', '처리', '주문']);
    const hook = (product: string) => hookCard.getByText(product).closest('tr')!;
    expect(within(hook('AI 상담 10회')).getByText('결제 완료')).toBeTruthy();
    expect(within(hook('AI 상담 10회')).getByText('3,900원')).toBeTruthy();
    expect(within(hook('AI 상담 10회')).getByText('처리함')).toBeTruthy();
    expect(within(hook('AI 상담 10회')).getByRole('link', { name: '주문 화면으로' }).getAttribute('href')).toBe('/admin/orders?q=order-abc');
    expect(within(hook('AI 상담 30회')).getByText('중복')).toBeTruthy();
    expect(within(hook('2027 신년운세')).getByText('대상 미정')).toBeTruthy();
    expect(within(hook('2027 신년운세')).getByRole('link', { name: '사주 저장 전 결제' }).getAttribute('href')).toBe('/admin/orders?q=order-pending');
    expect(within(hook('평생 사주분석서')).getByText('환불 필요')).toBeTruthy();
    expect(within(hook('평생 사주분석서')).getByText('App Store')).toBeTruthy();
    const refund = hookCard.getByText('결제 취소(환불)').closest('tr')!;
    expect(within(refund).getByText('처리 안 됨')).toBeTruthy();
    expect(within(refund).getByText('주문 없음')).toBeTruthy();

    // 날짜별 지표 — 최근 날짜부터, 다듬기는 리포트+택일
    const dailyCard = within(screen.getByText('날짜별 운영 지표').parentElement!);
    expect(dailyCard.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['날짜', '서버 오류', 'AI 호출', 'AI 예상 비용', '상담 답', '꿈풀이', '다듬기']);
    const today = dailyCard.getByText('12-16').closest('tr')!;
    expect(within(today).getAllByRole('cell').map((c) => c.textContent)).toEqual(['12-16', '1', '5', '120원', '2', '0', '2']);
  });

  it('기간을 바꾸면 그 기간으로 다시 부른다', async () => {
    mocks.adminOps.mockImplementation(async (days: number) => ({ ...data, days }));
    renderWith(createElement(AdminOpsPage));
    await screen.findByText('예약 실행');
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
  const deadline = (over: Partial<AdminContentDeadlineDto>): AdminContentDeadlineDto => ({
    id: 'newyear_2028',
    title: '2028 신년운세 상품·결제창 추가',
    dueDate: '2027-09-30',
    dueLabel: '2027-09-30',
    daysLeft: 288,
    status: 'upcoming',
    source: 'CLAUDE.md',
    note: null,
    ...over,
  });
  const todo = (over: Partial<AdminTodoDto>): AdminTodoDto => ({
    generatedAt: T,
    openInquiries: 0,
    refundRequests: 0,
    delayedCronJobs: 0,
    failedCronJobs: 0,
    deadlines: [deadline({})],
    ...over,
  });

  it('항목마다 해당 화면으로 잇고, 마감은 콘텐츠 점검으로 잇는다', async () => {
    mocks.adminStats.mockReturnValue(new Promise(() => {}));
    mocks.adminTodo.mockResolvedValue(todo({ openInquiries: 2, refundRequests: 1, delayedCronJobs: 1, failedCronJobs: 1 }));
    renderWith(createElement(AdminDashboardPage));
    const bar = await screen.findByRole('region', { name: '확인할 일' });
    const link = (name: string) => within(bar).getByRole('link', { name }).getAttribute('href');
    expect(link('답변 대기 문의 2건')).toBe('/admin/inquiries?status=open');
    expect(link('환불 요청 1건')).toBe('/admin/orders?status=refund_requested');
    expect(link('실패하거나 늦은 예약 실행 2개')).toBe('/admin/ops');
    expect(link('2028 신년운세 상품·결제창 추가 마감까지 288일')).toBe('/admin/content');
    expect(link('운영 상태 보기')).toBe('/admin/ops');
  });

  it('모두 0 이어도 줄은 보인다(설계 보드처럼)', async () => {
    mocks.adminStats.mockReturnValue(new Promise(() => {}));
    mocks.adminTodo.mockResolvedValue(todo({ deadlines: [] }));
    renderWith(createElement(AdminDashboardPage));
    const bar = await screen.findByRole('region', { name: '확인할 일' });
    expect(within(bar).getByText('답변 대기 문의 0건')).toBeTruthy();
    expect(within(bar).queryByText(/마감/)).toBeNull();
  });

  it('서버가 고른 마감을 모두 띄운다 — 기한 지남, 곧 마감', async () => {
    mocks.adminStats.mockReturnValue(new Promise(() => {}));
    mocks.adminTodo.mockResolvedValue(
      todo({ deadlines: [deadline({ daysLeft: -2, status: 'overdue' }), deadline({ id: 'mail_order_report', title: '통신판매업 신고 여부 판단(2027년 거래 50회 기준)', dueDate: '2027-12-31', dueLabel: '2027-12-31', daysLeft: 0, status: 'soon' })] }),
    );
    renderWith(createElement(AdminDashboardPage));
    const bar = await screen.findByRole('region', { name: '확인할 일' });
    expect(within(bar).getByText('2028 신년운세 상품·결제창 추가 기한이 2일 지났어요')).toBeTruthy();
    expect(within(bar).getByText('통신판매업 신고 여부 판단(2027년 거래 50회 기준) 마감 오늘(2027-12-31)')).toBeTruthy();
  });
});
