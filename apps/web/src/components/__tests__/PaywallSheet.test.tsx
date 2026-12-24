/**
 * 결제 시트(PaywallSheet) — 살 수 있는 후보만 보여 주고(웹에서 결제창이 연결되지 않은 상품 제외), 고른 상품에 맞춘 제목·혜택(describe),
 * 결제 전 안내(notice), 다시 열 때의 기본 선택, 결제 오류 표시
 */
import type { ProductDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement as h, type ComponentProps } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PaywallSheet } from '../PaywallSheet';

const m = vi.hoisted(() => ({
  products: vi.fn<() => Promise<ProductDto[]>>(),
}));

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, api: { ...actual.api, products: m.products } };
});

const product = (id: string, name: string, price: number, over: Partial<ProductDto> = {}): ProductDto => ({
  id,
  name,
  description: `${name} 설명`,
  type: 'one_time',
  price,
  credits: 0,
  grants: [],
  requiresProfile: true,
  requiresPartner: true,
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

const MINI = product('report_compat_mini', '관계별 미니 궁합', 990, { grants: ['report:compat_mini'] });
const COMPAT = product('report_compatibility', '사주 궁합 리포트', 5900, { grants: ['report:compatibility'] });
const IDS = ['report_compat_mini', 'report_compatibility'];
const REVISIT = '보관함에서 언제든 다시 볼 수 있어요';

type Props = ComponentProps<typeof PaywallSheet>;
const onPurchase = vi.fn<(p: ProductDto) => Promise<void>>();

function tree(qc: QueryClient, props: Partial<Props>) {
  return h(QueryClientProvider, { client: qc }, h(MemoryRouter, null, h(PaywallSheet, { open: true, onClose: () => {}, productIds: IDS, onPurchase, ...props })));
}
function renderSheet(props: Partial<Props> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(tree(qc, props));
  return { ...view, update: (next: Partial<Props>) => view.rerender(tree(qc, next)) };
}

beforeEach(() => {
  m.products.mockReset().mockResolvedValue([MINI, COMPAT]);
  onPurchase.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

describe('PaywallSheet', () => {
  it('웹 결제창이 연결되지 않은 상품은 후보에서 빠지고, 연결된 상품이 기본 선택이 된다', async () => {
    m.products.mockResolvedValue([{ ...MINI, webCheckout: false }, { ...COMPAT, webCheckout: true }]);
    renderSheet();
    const sheet = await screen.findByRole('dialog');
    expect(await within(sheet).findByRole('radio', { name: /사주 궁합 리포트/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(sheet).queryByRole('radio', { name: /관계별 미니 궁합/ })).not.toBeInTheDocument();
    expect(within(sheet).getAllByRole('radio')).toHaveLength(1);
    const pay = within(sheet).getByRole('button', { name: '5,900원 결제하기' });
    await userEvent.setup().click(pay);
    expect(onPurchase).toHaveBeenCalledTimes(1);
    expect(onPurchase.mock.calls[0]![0].id).toBe('report_compatibility');
  });

  it('describe 가 돌려준 제목·소제목·혜택이 고정 속성보다 우선하고, 고른 상품이 바뀌면 다시 계산한다', async () => {
    renderSheet({
      subtitle: '고정 소제목',
      describe: (p) => (p?.id === 'report_compat_mini' ? { title: '관계별 미니 궁합', subtitle: '미니 소제목', benefits: ['결제하면 이 궁합 화면에서 바로 열려요'] } : { subtitle: '리포트 소제목' }),
    });
    const sheet = await screen.findByRole('dialog', { name: '관계별 미니 궁합' });
    // 넘긴 차례의 첫 상품(미니 궁합)이 기본 선택이다
    expect(await within(sheet).findByRole('radio', { name: /관계별 미니 궁합/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(sheet).getByRole('button', { name: '990원 결제하기' })).toBeEnabled();
    expect(within(sheet).getByText('미니 소제목')).toBeInTheDocument();
    expect(within(sheet).getByText('결제하면 이 궁합 화면에서 바로 열려요')).toBeInTheDocument();
    expect(within(sheet).queryByText(REVISIT)).not.toBeInTheDocument();
    expect(within(sheet).queryByText('고정 소제목')).not.toBeInTheDocument();

    // 궁합 리포트를 고르면 describe 가 준 소제목만 바뀌고, 제목과 혜택은 기본값으로 돌아간다
    await userEvent.setup().click(within(sheet).getByRole('radio', { name: /사주 궁합 리포트/ }));
    expect(within(sheet).getByText('리포트 소제목')).toBeInTheDocument();
    expect(within(sheet).getByText(REVISIT)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: '전체 풀이 열기' })).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: '5,900원 결제하기' })).toBeEnabled();
  });

  it('describe 와 notice 가 없으면 지금까지와 같이 고정 속성과 기본 혜택을 쓰고 안내 상자는 없다', async () => {
    renderSheet({ subtitle: '고정 소제목' });
    const sheet = await screen.findByRole('dialog');
    await within(sheet).findByRole('radio', { name: /관계별 미니 궁합/ });
    expect(within(sheet).getByText('고정 소제목')).toBeInTheDocument();
    expect(within(sheet).getByText(REVISIT)).toBeInTheDocument();
    expect(within(sheet).queryByRole('note')).not.toBeInTheDocument();
  });

  it('notice 를 넘기면 혜택 목록과 상품 목록 사이에 안내 상자로 보여 준다', async () => {
    renderSheet({ notice: '결제 전에 확인할 안내예요.' });
    const sheet = await screen.findByRole('dialog');
    const note = within(sheet).getByRole('note');
    expect(note).toHaveTextContent('결제 전에 확인할 안내예요.');
    const group = await within(sheet).findByRole('radiogroup');
    const benefit = within(sheet).getByText(REVISIT);
    expect(benefit.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(note.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('닫았다가 다시 열면 선택이 후보의 첫 상품으로 돌아온다(차례가 바뀌면 바뀐 차례의 첫 상품)', async () => {
    const user = userEvent.setup();
    const { update } = renderSheet();
    await user.click(await screen.findByRole('radio', { name: /사주 궁합 리포트/ }));
    expect(screen.getByRole('radio', { name: /사주 궁합 리포트/ })).toHaveAttribute('aria-checked', 'true');

    update({ open: false });
    update({ open: true });
    expect(await screen.findByRole('radio', { name: /관계별 미니 궁합/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: '990원 결제하기' })).toBeEnabled();

    // 다른 버튼으로 다시 열어 차례가 뒤집히면 그 차례의 첫 상품이 골라진다
    update({ open: false });
    update({ open: true, productIds: ['report_compatibility', 'report_compat_mini'] });
    expect(await screen.findByRole('radio', { name: /사주 궁합 리포트/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: '5,900원 결제하기' })).toBeEnabled();
  });

  it('결제가 한글 메시지의 오류로 실패하면 그 메시지를 role alert 로 보여 준다', async () => {
    onPurchase.mockRejectedValue(new Error('관계별 미니 궁합은 지금 결제할 수 없어요. 잠시 뒤에 다시 시도해 주세요.'));
    renderSheet();
    const sheet = await screen.findByRole('dialog');
    await userEvent.setup().click(await within(sheet).findByRole('button', { name: '990원 결제하기' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('관계별 미니 궁합은 지금 결제할 수 없어요. 잠시 뒤에 다시 시도해 주세요.');
  });
});
