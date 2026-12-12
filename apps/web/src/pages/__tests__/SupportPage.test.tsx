/**
 * 문의하기 화면 — /support 는 유형 세 가지(오류 문의·의견 보내기·환불 요청)와 내 문의 내역, 이메일 문의처를 보여 준다.
 * 세션이 없으면 게스트를 만들지 않고 빈 내역과 로그인 안내를 보인다. 작성은 남길 때 세션을 만들고, 남기면 상세로 간다.
 * 환불 요청은 결제 내역·환불 규정 링크와 (회원이면) 결제 고르기가 있다. 상세는 답변이 있으면 답변을, 없으면 준비 중 안내를 보인다.
 * API 는 vi.mock 으로 바꾼다.
 */
import type { InquiryDto, InquirySummaryDto, OrderDto, PublicConfigDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureSession, useSession } from '../../lib/session';
import { SupportDetailPage, SupportPage, SupportWritePage } from '../SupportPage';

const m = vi.hoisted(() => ({
  config: vi.fn(),
  inquiries: vi.fn(),
  inquiry: vi.fn(),
  createInquiry: vi.fn(),
  orders: vi.fn(),
}));
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, api: { ...actual.api, ...m } };
});
vi.mock('../../lib/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/session')>();
  return { ...actual, ensureSession: vi.fn(async () => undefined) };
});

const guestUser = { id: 'g1', email: null, nickname: '게스트', provider: 'guest', role: 'user', credits: 0, marketingConsent: false, isPremium: false, premiumUntil: null, createdAt: '' } as const;
const memberUser = { ...guestUser, id: 'u1', email: 'me@example.com', provider: 'email' } as const;

const summary = (over: Partial<InquirySummaryDto> = {}): InquirySummaryDto => ({
  id: 'q1',
  type: 'error',
  status: 'open',
  preview: '오늘의 운세가 열리지 않아요',
  createdAt: '2026-12-13T01:00:00.000Z',
  answeredAt: null,
  ...over,
});
const detail = (over: Partial<InquiryDto> = {}): InquiryDto => ({
  ...summary(),
  body: '오늘의 운세가 열리지 않아요.\n어제부터 그래요.',
  answer: null,
  contactEmail: null,
  order: null,
  updatedAt: '2026-12-13T01:00:00.000Z',
  ...over,
});
const order = (over: Partial<OrderDto> = {}): OrderDto => ({
  id: 'ORD-20261210-AAAA',
  productId: 'report_saju_lifetime',
  orderName: '평생 사주분석서',
  amount: 9900,
  status: 'paid',
  provider: 'groble',
  createdAt: '2026-12-10T00:00:00.000Z',
  paidAt: '2026-12-10T00:00:00.000Z',
  refundRequestedAt: null,
  refundReasons: [],
  ...over,
});

function renderAt(url: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    h(
      QueryClientProvider,
      { client: qc },
      h(
        MemoryRouter,
        { initialEntries: [url] },
        h(
          Routes,
          null,
          h(Route, { path: '/support', element: h(SupportPage) }),
          h(Route, { path: '/support/write', element: h(SupportWritePage) }),
          h(Route, { path: '/support/:id', element: h(SupportDetailPage) }),
        ),
      ),
    ),
  );
}

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset();
  m.config.mockResolvedValue({ supportEmail: 'help@example.com' } as PublicConfigDto);
  m.inquiries.mockResolvedValue([]);
  m.orders.mockResolvedValue([]);
  vi.mocked(ensureSession).mockClear();
  useSession.setState({ accessToken: null, user: null });
});
afterEach(() => {
  cleanup();
});

describe('/support', () => {
  it('세션이 없으면 유형 세 가지와 빈 내역, 로그인 안내, 이메일 문의처를 보이고 게스트를 만들지 않는다', async () => {
    renderAt('/support');
    expect(screen.getByRole('heading', { name: '문의 유형을 골라 주세요' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /오류 문의/ })).toHaveAttribute('href', '/support/write?type=error');
    expect(screen.getByRole('link', { name: /의견 보내기/ })).toHaveAttribute('href', '/support/write?type=feedback');
    expect(screen.getByRole('link', { name: /환불 요청/ })).toHaveAttribute('href', '/support/write?type=refund');
    expect(screen.queryByRole('link', { name: /리뷰/ })).toBeNull();
    expect(screen.getByText('아직 남긴 문의가 없어요')).toBeInTheDocument();
    expect(screen.getByText(/이 기기에서만 볼 수 있어요/)).toBeInTheDocument();
    expect(await screen.findByText('help@example.com')).toBeInTheDocument();
    expect(m.inquiries).not.toHaveBeenCalled();
    expect(ensureSession).not.toHaveBeenCalled();
  });

  it('남긴 문의를 상태와 함께 보이고, 회원에게는 로그인 안내가 없다', async () => {
    useSession.setState({ accessToken: 't', user: memberUser as never });
    m.inquiries.mockResolvedValue([summary(), summary({ id: 'q2', type: 'refund', status: 'answered', preview: '환불을 요청해요' })]);
    renderAt('/support');
    const answered = await screen.findByRole('link', { name: /환불을 요청해요/ });
    expect(answered).toHaveAttribute('href', '/support/q2');
    expect(within(answered).getByText('답변 완료')).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: /오늘의 운세가 열리지 않아요/ })).getByText('답변 대기')).toBeInTheDocument();
    expect(screen.queryByText(/이 기기에서만 볼 수 있어요/)).toBeNull();
  });
});

describe('/support/write', () => {
  it('짧은 글은 보내지 않고, 남기면 세션을 만든 뒤 보내고 상세로 간다', async () => {
    // 남길 때 게스트 세션이 생긴다
    vi.mocked(ensureSession).mockImplementationOnce(async () => useSession.setState({ accessToken: 'guest', user: guestUser as never }));
    m.createInquiry.mockResolvedValue(detail({ id: 'new1' }));
    m.inquiry.mockResolvedValue(detail({ id: 'new1' }));
    renderAt('/support/write?type=error');
    expect(screen.getByRole('heading', { name: '오류 문의' })).toBeInTheDocument();
    const box = screen.getByLabelText('문의 내용');
    await userEvent.type(box, '안돼요');
    await userEvent.click(screen.getByRole('button', { name: '문의 남기기' }));
    expect(screen.getByRole('alert')).toHaveTextContent('5자 이상');
    expect(m.createInquiry).not.toHaveBeenCalled();

    await userEvent.type(box, ' 화면이 하얗게 보여요');
    await userEvent.type(screen.getByLabelText('답변 알림을 받을 이메일(선택)'), ' reply@example.com ');
    await userEvent.click(screen.getByRole('button', { name: '문의 남기기' }));
    expect(ensureSession).toHaveBeenCalled();
    expect(m.createInquiry).toHaveBeenCalledWith({ type: 'error', body: '안돼요 화면이 하얗게 보여요', contactEmail: 'reply@example.com' });
    expect(await screen.findByText(/어제부터 그래요/)).toBeInTheDocument();
  });

  it('환불 요청은 결제 내역·환불 규정 링크가 있고, 회원이면 결제를 고를 수 있다(결제 완료·환불된 주문만)', async () => {
    useSession.setState({ accessToken: 't', user: memberUser as never });
    m.orders.mockResolvedValue([order(), order({ id: 'ORD-PENDING', status: 'pending', orderName: '결제 대기 상품' })]);
    m.createInquiry.mockResolvedValue(detail({ id: 'r1', type: 'refund' }));
    m.inquiry.mockResolvedValue(detail({ id: 'r1', type: 'refund' }));
    renderAt('/support/write?type=refund');
    expect(screen.getByRole('link', { name: '결제 내역' })).toHaveAttribute('href', '/my/payments');
    expect(screen.getByRole('link', { name: '환불 규정' })).toHaveAttribute('href', '/legal/refund');
    const select = await screen.findByLabelText('관련 결제(선택)');
    expect(within(select).queryByText(/결제 대기 상품/)).toBeNull();
    await userEvent.selectOptions(select, 'ORD-20261210-AAAA');
    // 회원 이메일을 미리 채운다
    expect(screen.getByLabelText('답변 알림을 받을 이메일(선택)')).toHaveValue('me@example.com');
    await userEvent.type(screen.getByLabelText('문의 내용'), '실수로 두 번 결제했어요');
    await userEvent.click(screen.getByRole('button', { name: '문의 남기기' }));
    expect(m.createInquiry).toHaveBeenCalledWith({ type: 'refund', body: '실수로 두 번 결제했어요', contactEmail: 'me@example.com', orderId: 'ORD-20261210-AAAA' });
  });

  it('게스트는 결제 목록을 부르지 않는다', async () => {
    useSession.setState({ accessToken: 't', user: guestUser as never });
    renderAt('/support/write?type=refund');
    expect(screen.queryByLabelText('관련 결제(선택)')).toBeNull();
    expect(m.orders).not.toHaveBeenCalled();
    expect(screen.getByText(/이 기기에서만 볼 수 있어요/)).toBeInTheDocument();
  });
});

describe('/support/:id', () => {
  it('답변이 없으면 준비 중 안내, 있으면 답변을 보인다', async () => {
    useSession.setState({ accessToken: 't', user: guestUser as never });
    m.inquiry.mockResolvedValue(detail());
    renderAt('/support/q1');
    expect(await screen.findByText(/답변을 준비하고 있어요/)).toBeInTheDocument();
    cleanup();
    m.inquiry.mockResolvedValue(detail({ status: 'answered', answer: '확인해 보니 일시적인 오류였어요.', answeredAt: '2026-12-13T03:00:00.000Z' }));
    renderAt('/support/q1');
    expect(await screen.findByText('확인해 보니 일시적인 오류였어요.')).toBeInTheDocument();
    expect(screen.getByText('답변 완료')).toBeInTheDocument();
  });

  it('세션이 없으면 찾을 수 없다고 안내한다', () => {
    renderAt('/support/q1');
    expect(screen.getByText('문의를 찾을 수 없어요')).toBeInTheDocument();
    expect(m.inquiry).not.toHaveBeenCalled();
  });
});
