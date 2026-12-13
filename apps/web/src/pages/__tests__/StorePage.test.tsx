/**
 * 상점(StorePage) — 묶음마다 라디오로 상품을 고르고, 아래 결제 버튼 하나('<고른 상품> 결제하기')로 결제한다.
 * jsdom 에서는 화면 폭 CSS(lg:hidden)가 먹지 않아 모바일·PC 묶음이 함께 그려지므로 모바일 묶음(앞쪽)만 본다.
 */
import type { ProductDto, ProfileDto, WalletDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSession } from '../../lib/session';
import { StorePage } from '../StorePage';

const m = vi.hoisted(() => ({
  products: vi.fn<() => Promise<ProductDto[]>>(),
  profiles: vi.fn<() => Promise<ProfileDto[]>>(),
  wallet: vi.fn<() => Promise<WalletDto>>(),
  purchase: vi.fn<(input: { product: ProductDto; profileId?: string; returnTo: string }) => Promise<void>>(),
}));

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, api: { ...actual.api, products: m.products, profiles: m.profiles, wallet: m.wallet } };
});
vi.mock('../../hooks/usePurchase', () => ({ usePurchase: () => m.purchase }));

const product = (id: string, name: string, price: number, over: Partial<ProductDto> = {}): ProductDto => ({
  id,
  name,
  description: `${name} 설명`,
  type: 'one_time',
  price,
  listPrice: null,
  credits: 0,
  grants: [],
  requiresProfile: true,
  requiresPartner: false,
  requiresReading: false,
  periodDays: null,
  perUserLimit: null,
  purchasable: true,
  saleEndsAt: null,
  badge: null,
  comingSoon: false,
  iosProductId: null,
  androidProductId: null,
  ...over,
});

const PRODUCTS = [
  product('report_saju_mini', '첫 사주 미니 리포트', 990, { grants: ['report:mini'], badge: '계정당 1회', purchasable: false }),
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
/** 모바일 묶음(먼저 그려진 쪽) */
const group = async (title: string) => (await screen.findAllByRole('region', { name: title }))[0]!;

beforeEach(() => {
  m.products.mockReset().mockResolvedValue(PRODUCTS);
  m.profiles.mockReset().mockResolvedValue([PROFILE]);
  m.wallet.mockReset().mockResolvedValue({ credits: 0, paidCredits: 0, freeCredits: 0, ledger: [], entitlements: [] });
  m.purchase.mockReset().mockResolvedValue(undefined);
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
    const saju = await group('사주 리포트');
    expect(within(saju).getByRole('radio', { name: /평생 사주분석서/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(saju).getByRole('link', { name: /평생 사주분석서 견본 보기/ })).toHaveAttribute('href', '/reports/sample');

    // 미니 리포트를 고르면 견본 링크는 사라진다(견본은 평생 사주분석서의 것)
    await userEvent.setup().click(within(saju).getByRole('radio', { name: /첫 사주 미니 리포트/ }));
    expect(within(saju).queryByRole('link', { name: /견본 보기/ })).not.toBeInTheDocument();
  });

  it('상품마다 구매 버튼을 두지 않고, 묶음마다 결제 버튼 하나에 고른 상품 이름을 쓴다', async () => {
    renderStore();
    const chat = await group('AI 상담 질문권');
    expect(within(chat).getByRole('radiogroup', { name: 'AI 상담 질문권' })).toBeInTheDocument();
    expect(within(chat).getByRole('radio', { name: /AI 상담 질문권 10회/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(chat).getAllByRole('button', { name: /결제하기$/ })).toHaveLength(1);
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

  it('이미 산 상품(계정당 1회)은 고를 수 없고, 고를 수 있는 첫 상품이 골라져 있다', async () => {
    renderStore();
    const saju = await group('사주 리포트');
    expect(within(saju).getByRole('radio', { name: /첫 사주 미니 리포트.*구매 완료/ })).toBeDisabled();
    expect(within(saju).getByRole('radio', { name: /평생 사주분석서/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(saju).getByRole('button', { name: '평생 사주분석서 결제하기' })).toBeEnabled();
  });

  it('사주가 필요한 상품은 결제 버튼 → 사람 고르기 → 그 사람으로 결제(주제별 리포트는 카드 자리로 돌아온다)', async () => {
    renderStore();
    const topic = await group('주제별 리포트');
    const user = userEvent.setup();
    await user.click(within(topic).getByRole('radio', { name: /재물·직업운 리포트/ }));
    await user.click(within(topic).getByRole('button', { name: '재물·직업운 리포트 결제하기' }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('재물·직업운 리포트')).toBeInTheDocument();
    await user.click(await within(sheet).findByRole('button', { name: /민수/ }));
    expect(m.purchase).toHaveBeenCalledWith({ product: PRODUCTS[3], profileId: 'p1', returnTo: '/saju/p1#topic-reports' });
  });
});
