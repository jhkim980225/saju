/**
 * 풀이 섹션 카드(ReadingSectionCard)의 잠금 표시 — 서버가 내려 준 사실 한 줄(lockFact)을 상자로 보여 주고,
 * 사실 한 줄이 없는 옛 응답은 받은 문단을 그대로 그린다. 잠긴 섹션의 키워드·점수·근거는 그리지 않는다.
 */
import type { ReadingSection } from '@saju/shared';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { t } from '../../lib/copy';
import { ReadingSectionCard } from '../ReadingSection';

afterEach(cleanup);

const FACT = '서윤님 사주에는 재성이 2개 있고, 태어난 달과 태어난 시각의 기둥에 놓여 있어요. 식상은 1개예요.';

/** 새 서버의 잠긴 섹션 — paragraphs 는 lockFact 와 같은 문장 하나다 */
const lockedNew = (over: Partial<ReadingSection> = {}): ReadingSection => ({
  key: 'wealth',
  title: '재물운',
  summary: '재성이 알맞아 꾸준히 모으는 편이에요',
  paragraphs: [FACT],
  lockFact: FACT,
  toc: ['재물이 모이는 방식', '나에게 맞는 재물 관리 습관'],
  locked: true,
  unlockProductId: 'report_saju_mini',
  ...over,
});

/** 옛 서버의 잠긴 섹션 — 80자 본문 미리보기와 키워드·점수·근거가 남아 있다 */
const lockedOld = (over: Partial<ReadingSection> = {}): ReadingSection => ({
  key: 'wealth',
  title: '재물운',
  summary: '꾸준히 모으는 편이에요',
  paragraphs: ['돈을 다루는 방식이 차분하고, 한 번 세운 계획을…'],
  keywords: ['안정 추구', '보통'],
  score: 72,
  basis: '재성 2개 · 식상 1개',
  tips: ['지출을 기록해 보세요'],
  locked: true,
  unlockProductId: 'report_saju_mini',
  ...over,
});

const factBox = (label = t('paywall.factLabel')) => screen.queryByRole('group', { name: label });

describe('ReadingSectionCard 잠금 카드', () => {
  it('lockFact 가 있으면 라벨과 사실 한 줄을 상자로 한 번만 그리고 본문 페이드를 그리지 않는다', () => {
    const { container } = render(h(ReadingSectionCard, { section: lockedNew(), price: '990원', productName: '사주 미니 리포트', onUnlock: () => {} }));
    const box = factBox();
    expect(box).not.toBeNull();
    expect(within(box!).getByText(t('paywall.factLabel'))).toBeTruthy();
    expect(within(box!).getByText(FACT)).toBeTruthy();
    // paragraphs 에도 같은 문장이 오지만 화면에는 한 번만 보인다
    expect(screen.getAllByText(FACT)).toHaveLength(1);
    expect(container.querySelector('.fade-out-bottom')).toBeNull();
    expect(container.querySelector('.prose-reading')).toBeNull();
    // 무료로 보이는 요약은 그대로
    expect(screen.getByText('재성이 알맞아 꾸준히 모으는 편이에요')).toBeTruthy();
  });

  it('잠금 카드의 aria-label, 안내 문장, 목차, 버튼 이름은 그대로다', async () => {
    const onUnlock = vi.fn();
    const section = lockedNew();
    render(h(ReadingSectionCard, { section, price: '990원', productName: '사주 미니 리포트', onUnlock }));
    const lock = screen.getByLabelText(t('a11y.lockedSection'));
    expect(within(lock).getByText(t('paywall.lockTitle'))).toBeTruthy();
    expect(within(lock).getByText(t('paywall.lockBody', { section: t('result.sections.wealth.label') }))).toBeTruthy();
    expect(within(lock).getByText('· 재물이 모이는 방식')).toBeTruthy();
    const button = within(lock).getByRole('button', { name: t('paywall.ctaProduct', { product: '사주 미니 리포트', price: '990원' }) });
    await userEvent.click(button);
    expect(onUnlock).toHaveBeenCalledWith(section);
  });

  it('잠긴 섹션에서는 keywords, score, basis, tips 를 그리지 않는다(옛 응답에 남아 있어도)', () => {
    render(h(ReadingSectionCard, { section: lockedOld({ lockFact: FACT }) }));
    expect(factBox()).not.toBeNull();
    expect(screen.queryByLabelText(t('result.keywordsLabel'))).toBeNull();
    expect(screen.queryByText('안정 추구')).toBeNull();
    expect(screen.queryByLabelText(/72점/)).toBeNull();
    expect(screen.queryByText('재성 2개 · 식상 1개')).toBeNull();
    expect(screen.queryByText('지출을 기록해 보세요')).toBeNull();
    // lockFact 가 있으면 옛 미리보기 문단도 그리지 않는다
    expect(screen.queryByText(/돈을 다루는 방식이 차분하고/)).toBeNull();
  });

  it('lockFact 가 없는 옛 응답은 받은 문단을 흐리게 끝내 그리고 사실 상자는 없다', () => {
    const { container } = render(h(ReadingSectionCard, { section: lockedOld() }));
    expect(factBox()).toBeNull();
    expect(screen.queryByText(t('paywall.factLabel'))).toBeNull();
    const body = container.querySelector('.prose-reading');
    expect(body?.className).toContain('fade-out-bottom');
    expect(within(body as HTMLElement).getByText(/돈을 다루는 방식이 차분하고/)).toBeTruthy();
    // 옛 응답이어도 키워드는 그리지 않는다
    expect(screen.queryByText('안정 추구')).toBeNull();
    // 서버 목차가 없으면 고정 목차를 쓴다
    expect(within(screen.getByLabelText(t('a11y.lockedSection'))).getByText('· 나에게 맞는 재물 관리 습관')).toBeTruthy();
  });

  it('사실 한 줄도 문단도 없는 잠긴 섹션은 빈 본문 없이 잠금 카드만 그린다', () => {
    const { container } = render(h(ReadingSectionCard, { section: lockedNew({ key: 'lens', title: '궁합 핵심', paragraphs: [], lockFact: undefined, toc: undefined }) }));
    expect(factBox()).toBeNull();
    expect(container.querySelector('.prose-reading')).toBeNull();
    // 고정 목차에도 없는 key 는 기본 한 줄
    expect(within(screen.getByLabelText(t('a11y.lockedSection'))).getByText(`· ${t('paywall.tocFallback')}`)).toBeTruthy();
  });

  it('factLabel 을 주면 라벨이 바뀐다', () => {
    render(h(ReadingSectionCard, { section: lockedNew(), factLabel: t('paywall.factLabelCompat') }));
    expect(factBox(t('paywall.factLabelCompat'))).not.toBeNull();
    expect(screen.queryByText(t('paywall.factLabel'))).toBeNull();
  });

  it('lockBody 를 주면 큰 잠금 카드와 한 줄 잠금 카드의 안내 문장을 대신한다', () => {
    const body = t('compatibility.mini.lockBodyFull');
    const basic = t('paywall.lockBody', { section: t('result.sections.wealth.label') });
    render(h(ReadingSectionCard, { section: lockedNew(), lockBody: body }));
    expect(within(screen.getByLabelText(t('a11y.lockedSection'))).getByText(body)).toBeTruthy();
    expect(screen.queryByText(basic)).toBeNull();
    cleanup();
    render(h(ReadingSectionCard, { section: lockedNew(), lockBody: body, compactLock: true, onUnlock: () => {} }));
    const compact = screen.getByLabelText(t('a11y.lockedSection'));
    expect(within(compact).getByText(body)).toBeTruthy();
    expect(within(compact).getByRole('button', { name: t('paywall.ctaNoPrice') })).toBeTruthy();
    // 한 줄 잠금 카드에서도 사실 상자는 보인다
    expect(factBox()).not.toBeNull();
    expect(screen.queryByText(basic)).toBeNull();
  });

  it('compactToc 를 주면 한 줄 잠금 카드 아래에 서버 목차를 잇고, 서버 목차가 없으면 고정 목차로 채우지 않는다', () => {
    render(h(ReadingSectionCard, { section: lockedNew(), compactLock: true, compactToc: true, onUnlock: () => {} }));
    const compact = screen.getByLabelText(t('a11y.lockedSection'));
    expect(within(compact).getByText('· 재물이 모이는 방식')).toBeTruthy();
    expect(within(compact).getByText('· 나에게 맞는 재물 관리 습관')).toBeTruthy();
    // 큰 잠금 카드의 제목은 없다
    expect(screen.queryByText(t('paywall.lockTitle'))).toBeNull();
    cleanup();
    // compactToc 가 없으면 지금까지처럼 한 줄만
    render(h(ReadingSectionCard, { section: lockedNew(), compactLock: true, onUnlock: () => {} }));
    expect(screen.queryByText('· 재물이 모이는 방식')).toBeNull();
    cleanup();
    render(h(ReadingSectionCard, { section: lockedNew({ toc: undefined }), compactLock: true, compactToc: true, onUnlock: () => {} }));
    expect(screen.queryByText(/^· /)).toBeNull();
  });

  it('분류 이름이 없는 섹션의 잠금 안내는 ko.json 의 기본 문장을 쓴다', () => {
    render(h(ReadingSectionCard, { section: lockedNew({ key: 'lens', title: '궁합 핵심' }) }));
    expect(within(screen.getByLabelText(t('a11y.lockedSection'))).getByText('나머지 내용을 이어서 읽을 수 있어요.')).toBeTruthy();
    expect(t('paywall.lockBodyGeneric')).toBe('나머지 내용을 이어서 읽을 수 있어요.');
  });

  it('preview 는 사실 상자 다음, 잠금 카드 앞에 온다', () => {
    render(h(ReadingSectionCard, { section: lockedNew({ key: 'daeun', title: '대운' }), preview: h('div', { 'data-testid': 'preview' }, '대운 표') }));
    const box = factBox()!;
    const preview = screen.getByTestId('preview');
    const lock = screen.getByLabelText(t('a11y.lockedSection'));
    expect(box.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(preview.compareDocumentPosition(lock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('열린 섹션은 지금처럼 문단, 키워드, 근거를 그리고 사실 상자는 없다', () => {
    const { container } = render(h(ReadingSectionCard, { section: { key: 'wealth', title: '재물운', summary: '꾸준히 모으는 편이에요', paragraphs: ['첫 문단이에요.', '둘째 문단이에요.'], keywords: ['안정 추구'], basis: '재성 2개', lockFact: FACT } }));
    expect(factBox()).toBeNull();
    expect(screen.getByText('첫 문단이에요.')).toBeTruthy();
    expect(screen.getByText('안정 추구')).toBeTruthy();
    expect(screen.getByText('재성 2개')).toBeTruthy();
    expect(container.querySelector('.fade-out-bottom')).toBeNull();
    expect(screen.queryByLabelText(t('a11y.lockedSection'))).toBeNull();
  });
});
