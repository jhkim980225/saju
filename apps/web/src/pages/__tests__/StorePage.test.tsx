/**
 * 상점(StorePage) — 상품을 묶음 없이 한 목록에 진열하고, 라디오로 하나를 골라 아래 결제 버튼 하나('<고른 상품> 결제하기')로 결제한다.
 */
import type { OrderDto, ProductDto, ProfileDto, WalletDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSession } from '../../lib/session';
import { StorePage } from '../StorePage';

const m = vi.hoisted(() => ({
  products: vi.fn<() => Promise<ProductDto[]>>(),
  profiles: vi.fn<() => Promise<ProfileDto[]>>(),
  wallet: vi.fn<() => Promise<WalletDto>>(),
  orders: vi.fn<() => Promise<OrderDto[]>>(),
  purchase: vi.fn<(input: { product: ProductDto; profileId?: string; returnTo: string; allowNoProfile?: boolean }) => Promise<void>>(),
}));

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, api: { ...actual.api, products: m.products, profiles: m.profiles, wallet: m.wallet, orders: m.orders } };
});
vi.mock('../../hooks/usePurchase', () => ({ usePurchase: () => m.purchase }));

const product = (id: string, name: string, price: number, over: Partial<ProductDto> = {}): ProductDto => ({
  id,
  name,
  description: `${name} 설명`,
  type: 'one_time',
  price,
  credits: 0,
  grants: [],
  requiresProfile: true,
  requiresPartner: false,
  requiresReading: false,
  periodDays: null,
  perUserLimit: null,
  purchasable: true,
  badge: null,
  comingSoon: false,
  iosProductId: null,
  androidProductId: null,
  ...over,
});

const PRODUCTS = [
  product('report_saju_mini', '사주 미니 리포트', 990, { grants: ['report:mini'], badge: '계정당 1회', purchasable: false }),
  product('report_saju_lifetime', '평생 사주분석서', 9900, { grants: ['report:lifetime'], badge: '가장 인기' }),
  product('report_love', '연애·결혼운 리포트', 4900, { grants: ['report:love'] }),
  product('report_career_wealth', '재물·직업운 리포트', 4900, { grants: ['report:career_wealth'] }),
  product('chat_pack_10', 'AI 상담 질문권 10회', 3900, { type: 'credit_pack', requiresProfile: false, credits: 10 }),
  product('chat_pack_30', 'AI 상담 질문권 30회', 9900, { type: 'credit_pack', requiresProfile: false, credits: 30, badge: '인기' }),
  product('tarot_question_3', '질문 타로 3장 깊은 풀이', 990, { grants: ['tarot:reading'], requiresProfile: false, requiresReading: true }),
];
const PROFILE = { id: 'p1', name: '민수', relation: 'self', zodiac: '용', birth: { year: 1988, month: 5, day: 3 } } as unknown as ProfileDto;

function renderStore(url = '/store') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(h(QueryClientProvider, { client: qc }, h(MemoryRouter, { initialEntries: [url] }, h(StorePage))));
}
/** 상품 목록(묶음 없이 하나) */
const list = async () => screen.findByRole('region', { name: '상품' });

beforeEach(() => {
  m.products.mockReset().mockResolvedValue(PRODUCTS);
  m.profiles.mockReset().mockResolvedValue([PROFILE]);
  m.wallet.mockReset().mockResolvedValue({ credits: 0, paidCredits: 0, freeCredits: 0, ledger: [], entitlements: [] });
  m.purchase.mockReset().mockResolvedValue(undefined);
  m.orders.mockReset().mockResolvedValue([]);
  useSession.setState({ accessToken: 'token', refreshToken: 'refresh', user: null });
});
afterEach(() => {
  cleanup();
  useSession.setState({ accessToken: null, refreshToken: null, user: null });
});

describe('상점 — 골라서 결제', () => {
  it('평생 사주분석서를 고르면 견본 링크가 나오고, ?product= 로 온 상품을 먼저 골라 둔다', async () => {
    m.products.mockResolvedValue(PRODUCTS.map((p) => (p.id === 'report_saju_mini' ? { ...p, purchasable: true } : p)));
    renderStore('/store?product=report_saju_lifetime');
    const saju = await list();
    expect(within(saju).getByRole('radio', { name: /평생 사주분석서/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(saju).getByRole('link', { name: /평생 사주분석서 견본 보기/ })).toHaveAttribute('href', '/reports/sample');

    // 미니 리포트를 고르면 견본 링크는 사라진다(견본은 평생 사주분석서의 것)
    await userEvent.setup().click(within(saju).getByRole('radio', { name: /사주 미니 리포트/ }));
    expect(within(saju).queryByRole('link', { name: /견본 보기/ })).not.toBeInTheDocument();
  });

  it('관계별 미니 궁합은 두 사람을 정해야 살 수 있어서, 결제하지 않고 궁합 화면으로 보낸다', async () => {
    m.products.mockResolvedValue([...PRODUCTS, product('report_compat_mini', '관계별 미니 궁합', 990, { grants: ['report:compat_mini'], requiresPartner: true })]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(h(QueryClientProvider, { client: qc }, h(MemoryRouter, { initialEntries: ['/store'] }, h(Routes, null, h(Route, { path: '/store', element: h(StorePage) }), h(Route, { path: '/compatibility', element: h('p', null, '궁합 화면') })))));
    const all = await list();
    const user = userEvent.setup();
    await user.click(within(all).getByRole('radio', { name: /관계별 미니 궁합/ }));
    await user.click(screen.getByRole('button', { name: '관계별 미니 궁합 결제하기' }));
    expect(await screen.findByText('궁합 화면')).toBeInTheDocument();
    expect(m.purchase).not.toHaveBeenCalled();
  });

  it('묶음 제목 없이 한 목록에 진열하고, 결제 버튼은 화면에 하나뿐이며 고른 상품 이름을 쓴다', async () => {
    renderStore();
    const chat = await list();
    // 묶음 제목(사주 리포트·주제별 리포트·AI 상담 질문권)이 없고 목록도 하나다
    for (const title of ['사주 리포트', '주제별 리포트', 'AI 상담 질문권']) expect(screen.queryByRole('heading', { name: title })).not.toBeInTheDocument();
    expect(screen.getAllByRole('radiogroup')).toHaveLength(1);
    expect(within(chat).getByRole('radiogroup', { name: '상품 선택' })).toBeInTheDocument();
    expect(within(chat).getAllByRole('radio')).toHaveLength(6);
    expect(screen.getAllByRole('button', { name: /결제하기$/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: '구매하기' })).not.toBeInTheDocument();
    // 결과 화면에서만 파는 상품(타로)은 목록에 없다
    expect(screen.queryByRole('radio', { name: /질문 타로/ })).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(within(chat).getByRole('radio', { name: /AI 상담 질문권 30회/ }));
    const pay = within(chat).getByRole('button', { name: 'AI 상담 질문권 30회 결제하기' });
    // 결제 전 약관 동의 문구가 버튼 바로 아래에 있다
    expect(within(chat).getByRole('link', { name: /이용약관/ })).toHaveAttribute('href', '/legal/terms');
    await user.click(pay);
    expect(m.purchase).toHaveBeenCalledWith({ product: PRODUCTS[5], profileId: undefined, returnTo: '/my/payments' });
  });

  it('웹 결제창이 연결되지 않은 상품(webCheckout false)은 진열하지 않고, 주소로 지정해도 고르지 않는다', async () => {
    m.products.mockResolvedValue([
      ...PRODUCTS.map((p) => ({ ...p, webCheckout: p.id !== 'report_love' && p.id !== 'tarot_question_3' })),
      product('taekil_detail', '택일 상세', 1900, { grants: ['taekil:detail'], requiresProfile: false, requiresReading: true, webCheckout: true }),
    ]);
    renderStore('/store?product=report_love');
    const all = await list();
    expect(within(all).queryByRole('radio', { name: /연애·결혼운 리포트/ })).not.toBeInTheDocument();
    expect(within(all).getAllByRole('radio')).toHaveLength(5);
    // 주소의 상품이 진열에 없으면 고를 수 있는 첫 상품이 골라진다(미니 리포트는 구매 완료)
    expect(within(all).getByRole('radio', { name: /평생 사주분석서/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(all).getByRole('button', { name: '평생 사주분석서 결제하기' })).toBeEnabled();
    // PC 의 타로·택일 가격 안내에서도 연결되지 않은 상품은 빠진다
    expect(screen.getByText('택일 상세')).toBeInTheDocument();
    expect(screen.queryByText('질문 타로 3장 깊은 풀이')).not.toBeInTheDocument();
  });

  it('/store#credits 로 오면 첫 질문권 상품이 골라져 있다', async () => {
    renderStore('/store#credits');
    const all = await list();
    expect(within(all).getByRole('radio', { name: /AI 상담 질문권 10회/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(all).getByRole('radio', { name: /AI 상담 질문권 10회/ })).toHaveAttribute('id', 'credits');
    expect(within(all).getByRole('button', { name: 'AI 상담 질문권 10회 결제하기' })).toBeEnabled();
  });

  it('이미 산 상품(계정당 1회)은 고를 수 없고, 고를 수 있는 첫 상품이 골라져 있다', async () => {
    renderStore();
    const saju = await list();
    expect(within(saju).getByRole('radio', { name: /사주 미니 리포트.*구매 완료/ })).toBeDisabled();
    expect(within(saju).getByRole('radio', { name: /평생 사주분석서/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(saju).getByRole('button', { name: '평생 사주분석서 결제하기' })).toBeEnabled();
  });

  it('사주가 필요한 상품은 결제 버튼 → 사람 고르기 → 그 사람으로 결제(주제별 리포트는 카드 자리로 돌아온다)', async () => {
    renderStore();
    const topic = await list();
    const user = userEvent.setup();
    await user.click(within(topic).getByRole('radio', { name: /재물·직업운 리포트/ }));
    await user.click(within(topic).getByRole('button', { name: '재물·직업운 리포트 결제하기' }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('재물·직업운 리포트')).toBeInTheDocument();
    await user.click(await within(sheet).findByRole('button', { name: /민수/ }));
    expect(m.purchase).toHaveBeenCalledWith({ product: PRODUCTS[3], profileId: 'p1', returnTo: '/saju/p1#topic-reports' });
  });

  it('저장한 사주가 없는 회원은 사람 고르기 없이 바로 결제하고, 결제한 뒤 사주 입력으로 간다', async () => {
    m.profiles.mockResolvedValue([]);
    m.orders.mockResolvedValue([]);
    useSession.setState({ accessToken: 'token', refreshToken: 'refresh', user: { id: 'u1', provider: 'email' } as never });
    renderStore();
    const all = await list();
    const user = userEvent.setup();
    await user.click(within(all).getByRole('radio', { name: /재물·직업운 리포트/ }));
    await user.click(within(all).getByRole('button', { name: '재물·직업운 리포트 결제하기' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(m.purchase).toHaveBeenCalledWith({ product: PRODUCTS[3], profileId: undefined, returnTo: '/profiles/new?save=1&relation=self&next=/my/reports', allowNoProfile: true });
  });

  it('로그인하지 않았고 저장한 사주도 없으면 로그인한 뒤 고른 상품의 상점으로 돌아오게 한다', async () => {
    m.profiles.mockResolvedValue([]);
    renderStore();
    const all = await list();
    const user = userEvent.setup();
    await user.click(within(all).getByRole('radio', { name: /재물·직업운 리포트/ }));
    await user.click(within(all).getByRole('button', { name: '재물·직업운 리포트 결제하기' }));
    expect(m.purchase).toHaveBeenCalledWith({ product: PRODUCTS[3], profileId: undefined, returnTo: '/store?product=report_career_wealth', allowNoProfile: true });
  });

  it('먼저 결제한 리포트가 있으면 사주를 입력하라는 안내가 상점 위에 나온다', async () => {
    m.profiles.mockResolvedValue([]);
    m.orders.mockResolvedValue([{ id: 'o1', productId: 'report_love', orderName: '연애·결혼운 리포트', amount: 4900, status: 'paid', provider: 'groble', createdAt: '2026-12-15T00:00:00.000Z', paidAt: '2026-12-15T00:00:05.000Z', refundRequestedAt: null, refundReasons: [], needsProfile: true }]);
    useSession.setState({ accessToken: 'token', refreshToken: 'refresh', user: { id: 'u1', provider: 'email' } as never });
    renderStore();
    const notice = await screen.findByRole('region', { name: '결제한 리포트를 열 사주를 정해 주세요' });
    expect(within(notice).getByText(/연애·결혼운 리포트 결제가 끝났어요/)).toBeInTheDocument();
    expect(within(notice).getByRole('link', { name: '내 사주 입력하기' })).toHaveAttribute('href', '/profiles/new?save=1&relation=self&next=/my/reports');
  });
});
