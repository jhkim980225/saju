/**
 * 상품 고르기 목록(ProductPicker) — 라디오 그룹 역할·기본 선택·키보드 이동(화살표·Home·End, 고를 수 없는 줄 건너뛰기)
 */
import type { ProductDto } from '@saju/shared';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement as h, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { ProductPicker, defaultSelection, useEnsureSelection } from '../ProductPicker';

const product = (id: string, name: string, price: number, over: Partial<ProductDto> = {}): ProductDto => ({
  id,
  name,
  description: `${name} 설명`,
  type: 'credit_pack',
  price,
  credits: 10,
  grants: [],
  requiresProfile: false,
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

const A = product('a', '상품 가', 990);
const B = product('b', '상품 나', 3900, { badge: '인기' });
const SOLD = product('sold', '상품 다', 4900, { purchasable: false });
const C = product('c', '상품 라', 9900);

function Harness({ products }: { products: ProductDto[] }) {
  const [value, setValue] = useState<string | null>(() => defaultSelection(products));
  useEnsureSelection(products, value, setValue);
  return h('div', null, h(ProductPicker, { products, value, onChange: setValue, label: '질문권' }), h('p', { 'data-testid': 'value' }, value ?? '없음'));
}

afterEach(cleanup);

describe('ProductPicker', () => {
  it('라디오 그룹으로 그리고, 고를 수 있는 첫 상품을 골라 둔다(배지가 있어도 첫 상품)', () => {
    render(h(Harness, { products: [A, B, SOLD, C] }));
    expect(screen.getByRole('radiogroup', { name: '질문권' })).toBeInTheDocument();
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(4);
    expect(screen.getByRole('radio', { name: /상품 가/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /상품 나/ })).toHaveAttribute('aria-checked', 'false');
    // 이름 옆에 서버 배지, 가격은 판매가 하나만
    expect(screen.getByRole('radio', { name: /상품 나/ })).toHaveAccessibleName(/인기.*3,900원/);
    // 고른 줄만 설명을 펼친다
    expect(screen.getByText('상품 가 설명')).toBeInTheDocument();
    expect(screen.queryByText('상품 나 설명')).not.toBeInTheDocument();
    // 이미 산 상품은 보이되 고를 수 없다
    expect(screen.getByRole('radio', { name: /상품 다/ })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /상품 다/ })).toHaveAccessibleName(/구매 완료/);
  });

  it('누르면 그 줄이 골라지고, Tab 으로는 고른 줄 하나에만 들어온다', async () => {
    const user = userEvent.setup();
    render(h(Harness, { products: [A, B, C] }));
    await user.click(screen.getByRole('radio', { name: /상품 나/ }));
    expect(screen.getByRole('radio', { name: /상품 나/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /상품 가/ })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('상품 나 설명')).toBeInTheDocument();
    expect(screen.getAllByRole('radio').map((r) => r.tabIndex)).toEqual([-1, 0, -1]);
  });

  it('화살표·Home·End 로 옮기며 고르고, 고를 수 없는 줄은 건너뛰며 끝에서 처음으로 돈다', async () => {
    const user = userEvent.setup();
    render(h(Harness, { products: [A, B, SOLD, C] }));
    await user.tab();
    expect(screen.getByRole('radio', { name: /상품 가/ })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('radio', { name: /상품 나/ })).toHaveFocus();
    expect(screen.getByTestId('value')).toHaveTextContent('b');
    await user.keyboard('{ArrowRight}');
    // 구매 완료(상품 다)를 건너뛴다
    expect(screen.getByRole('radio', { name: /상품 라/ })).toHaveFocus();
    expect(screen.getByTestId('value')).toHaveTextContent('c');
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('radio', { name: /상품 가/ })).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('radio', { name: /상품 라/ })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(screen.getByTestId('value')).toHaveTextContent('a');
    await user.keyboard('{End}');
    expect(screen.getByTestId('value')).toHaveTextContent('c');
    expect(screen.getByRole('radio', { name: /상품 라/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('고른 상품을 살 수 없게 되면(구매 완료) 고를 수 있는 첫 상품으로 돌아가고, 고를 상품이 없으면 비운다', () => {
    const { rerender } = render(h(Harness, { products: [A, B] }));
    expect(screen.getByTestId('value')).toHaveTextContent('a');
    rerender(h(Harness, { products: [{ ...A, purchasable: false }, B] }));
    expect(screen.getByTestId('value')).toHaveTextContent('b');
    rerender(h(Harness, { products: [{ ...A, purchasable: false }, { ...B, comingSoon: true }] }));
    expect(screen.getByTestId('value')).toHaveTextContent('없음');
  });

  it('웹 결제창이 연결되지 않은 상품(webCheckout false)은 그리지 않고 기본 선택·키보드 이동에서도 뺀다', async () => {
    const UNLINKED = product('unlinked', '상품 마', 500, { webCheckout: false });
    const LINKED = product('linked', '상품 바', 700, { webCheckout: true });
    expect(defaultSelection([UNLINKED, LINKED, A])).toBe('linked');
    expect(defaultSelection([UNLINKED])).toBeNull();

    const user = userEvent.setup();
    render(h(Harness, { products: [UNLINKED, LINKED, A] }));
    expect(screen.queryByRole('radio', { name: /상품 마/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByRole('radio', { name: /상품 바/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('value')).toHaveTextContent('linked');
    // 끝에서 처음으로 돌 때도 숨긴 상품을 거치지 않는다
    await user.tab();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByTestId('value')).toHaveTextContent('a');
    await user.keyboard('{ArrowDown}');
    expect(screen.getByTestId('value')).toHaveTextContent('linked');
  });

  it('고른 상품의 결제창 연결이 끊기면 고를 수 있는 첫 상품으로 돌아간다', () => {
    const { rerender } = render(h(Harness, { products: [A, B] }));
    expect(screen.getByTestId('value')).toHaveTextContent('a');
    rerender(h(Harness, { products: [{ ...A, webCheckout: false }, B] }));
    expect(screen.getByTestId('value')).toHaveTextContent('b');
    expect(screen.queryByRole('radio', { name: /상품 가/ })).not.toBeInTheDocument();
  });
});
