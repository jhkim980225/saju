/**
 * 관리자 콘텐츠 점검(/admin/content) — 설계 보드(Content)와 같은 칸: 그림 준비 상태(묶음 이름·빠진 그림 이름),
 * 상품과 결제창 연결(상품 이름·가격·결제창·스토어 상품 ID·상태), 마감이 있는 일(할 일·기한·남은 기간·상태, 날짜 없는 일은 '출시 전'·남음)
 */
import type { AdminContentDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminContentPage } from '../ContentPage';

const mocks = vi.hoisted(() => ({ adminContent: vi.fn() }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return { ...real, api: { ...real.api, adminContent: mocks.adminContent } };
});

const data: AdminContentDto = {
  today: '2026-12-17',
  payments: { provider: 'groble', grobleActive: true, grobleConfigured: true, linkedCount: 1, linksInvalid: false },
  products: [
    { productId: 'chat_pack_10', name: 'AI 상담 질문권 10회', type: 'credit_pack', price: 3900, grobleLinked: true, iosProductId: 'com.daldalsaju.chat.10', androidProductId: 'chat_pack_10', status: 'ok' },
    { productId: 'report_taekil', name: '택일 상세 풀이', type: 'one_time', price: 990, grobleLinked: false, iosProductId: null, androidProductId: null, status: 'no_checkout' },
  ],
  deadlines: [
    { id: 'newyear_2028', title: '2028 신년운세 상품·결제창 추가', dueDate: '2027-09-30', dueLabel: '2027-09-30', daysLeft: 287, status: 'upcoming', source: 'CLAUDE.md', note: null },
    { id: 'mail_order_report', title: '통신판매업 신고 여부 판단(2027년 거래 50회 기준)', dueDate: '2027-12-31', dueLabel: '2027-12-31', daysLeft: 379, status: 'upcoming', source: 'docs/LAUNCH_TODO.md', note: null },
    { id: 'ai_notice_legal', title: 'AI 생성 그림·풀이 고지 문구 법무 확인', dueDate: null, dueLabel: '출시 전', daysLeft: null, status: 'open', source: 'docs/PRD.md', note: null },
  ],
};

const renderPage = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(createElement(QueryClientProvider, { client: qc }, createElement(AdminContentPage)));
};
const headers = (title: string) =>
  within(screen.getByRole('heading', { name: title }).closest('section')!)
    .getAllByRole('columnheader')
    .map((h) => h.textContent);
const cells = (text: string) =>
  within(screen.getByText(text).closest('tr')!)
    .getAllByRole('cell')
    .map((c) => c.textContent);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('AdminContentPage', () => {
  it('세 표의 칸과 묶음 이름이 설계 보드와 같다', async () => {
    mocks.adminContent.mockResolvedValue(data);
    renderPage();
    expect(await screen.findByText('2028 신년운세 상품·결제창 추가')).toBeTruthy();
    expect(headers('그림 준비 상태')).toEqual(['묶음', '들어온 그림', '빠진 그림', '상태']);
    expect(headers('상품과 결제창 연결')).toEqual(['상품', '가격', '그로블 결제창', '스토어 상품 ID', '상태']);
    expect(headers('마감이 있는 일')).toEqual(['할 일', '기한', '남은 기간', '상태']);
    for (const name of ['상담사 사진', '무료 카드(전체 운세)', '안내 배너', '상품 카드']) expect(screen.getByText(name)).toBeTruthy();
    expect(screen.getByText('가격은 서버 값 그대로, 할인 표시 없음')).toBeTruthy();
  });

  it('상품은 이름과 가격, 결제창 연결 여부를 보이고 링크 주소는 없다', async () => {
    mocks.adminContent.mockResolvedValue(data);
    renderPage();
    await screen.findByText('AI 상담 질문권 10회');
    expect(cells('AI 상담 질문권 10회').slice(0, 3)).toEqual(['AI 상담 질문권 10회', '3,900원', '연결됨']);
    expect(cells('AI 상담 질문권 10회').at(-1)).toBe('정상');
    expect(cells('택일 상세 풀이')).toEqual(['택일 상세 풀이', '990원', '없음', '없음', '결제창 없음']);
    expect(document.body.textContent).not.toContain('groble.im');
  });

  it('마감 — 날짜가 있으면 남은 날과 예정, 날짜 없는 일은 기한 글과 남음', async () => {
    mocks.adminContent.mockResolvedValue(data);
    renderPage();
    await screen.findByText('2028 신년운세 상품·결제창 추가');
    expect(cells('2028 신년운세 상품·결제창 추가')).toEqual(['2028 신년운세 상품·결제창 추가', '2027-09-30', '287일 남음', '예정']);
    expect(cells('AI 생성 그림·풀이 고지 문구 법무 확인')).toEqual(['AI 생성 그림·풀이 고지 문구 법무 확인', '출시 전', '-', '남음']);
  });
});
