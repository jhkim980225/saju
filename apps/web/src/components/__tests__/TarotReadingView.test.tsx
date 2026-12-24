/**
 * 타로 결과 본문(TarotReadingView)
 *  - 잠긴 섹션: 서버가 내려 준 사실 한 줄(lockFact)을 상자로 그리고, 사실 한 줄이 없는 옛 응답은 받은 문단을 그대로 그린다
 *  - 잠금 카드의 목차: 실제 응답의 잠긴 자리 수와 펼침별 견주기 쌍의 수로 만든다
 *  - '자리끼리 견주어 읽기' 섹션, 켈틱 크로스의 고민 분야 표시
 *  - AI 이야기 상태 안내: 다시 만들 수 있는 시각이 지나야 '다시 만들기'를 누를 수 있고, 횟수를 다 쓰면 '문의하기'를 보여 준다
 */
import { TAROT_SPREADS, type ReadingSection, type TarotPlacedCardDto, type TarotReadingDto, type TarotSpread } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createElement as h, type ComponentProps } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '../../lib/copy';
import { TarotReadingView } from '../TarotReadingView';

const m = vi.hoisted(() => ({ products: vi.fn(), config: vi.fn() }));

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, api: { ...actual.api, products: m.products, config: m.config } };
});
// 광고 슬롯은 환경 값에 따라 외부 스크립트를 부르므로 이 테스트에서는 그리지 않는다
vi.mock('../AdSlot', () => ({ AdSlot: () => null }));

const NOW = Date.parse('2026-12-24T06:00:00.000Z'); // 한국 시간 오후 3시

const cardsOf = (spread: TarotSpread): TarotPlacedCardDto[] =>
  TAROT_SPREADS[spread].positions.map((position, i) => ({
    id: `cups-${i + 1}`,
    index: i,
    nameKo: `컵 ${i + 1}`,
    nameEn: `Cups ${i + 1}`,
    arcana: 'minor',
    suit: 'cups',
    number: i + 1,
    orientation: 'upright',
    image: `/tarot/cards/cups-${String(i + 1).padStart(2, '0')}.webp`,
    imagery: '그림 설명',
    keywords: ['키워드1', '키워드2', '키워드3'],
    meaning: `컵 ${i + 1}의 뜻`,
    element: 'water',
    yesNo: 'yes',
    position: { ...position },
    line: `컵 ${i + 1}의 한 줄 풀이`,
  }));

const factOf = (label: string) => `${label} 자리에는 컵 카드가 정방향으로 놓였어요.`;
const LINKS_FACT = '열 장 가운데 다섯 쌍의 자리를 견주어 읽을 수 있어요.';
const STORY_FACT = '열 장 가운데 정방향이 열 장이에요.';
const ACTIONS_FACT = '나의 태도 자리와 다가오는 것 자리의 카드에서 해 볼 일을 골랐어요.';

/** 새 서버의 잠긴 섹션 — paragraphs 는 lockFact 와 같은 문장 하나다 */
const lockedSec = (key: string, title: string, fact: string): ReadingSection => ({ key, title, summary: `${title} 요약`, paragraphs: [fact], lockFact: fact, locked: true, unlockProductId: 'tarot_celtic_10' });

function reading(spread: TarotSpread, opts: { locked: boolean; links?: boolean; over?: Partial<TarotReadingDto> }): TarotReadingDto {
  const cards = cardsOf(spread);
  const free = TAROT_SPREADS[spread].freeCards;
  const pos = cards.map((c, i): ReadingSection => {
    const key = `pos-${c.position.key}`;
    const title = `${c.position.label} · ${c.nameKo}`;
    if (opts.locked && i >= free) return lockedSec(key, title, factOf(c.position.label));
    return { key, title, summary: `${c.nameKo} 카드로 ${c.position.label}을 읽어요`, paragraphs: [`${c.position.label} 첫 문단이에요.`, `${c.position.label} 둘째 문단이에요.`] };
  });
  const rest: ReadingSection[] = opts.locked
    ? [...(opts.links === false ? [] : [lockedSec('links', '자리끼리 견주어 읽기', LINKS_FACT)]), lockedSec('story', '카드끼리 이어지는 이야기', STORY_FACT), lockedSec('actions', '지금 해 볼 수 있는 행동', ACTIONS_FACT)]
    : [
        ...(opts.links === false ? [] : [{ key: 'links', title: '자리끼리 견주어 읽기', summary: '두 자리에 놓인 카드를 나란히 놓고 읽어요', paragraphs: ['첫째 쌍을 견준 문단이에요.', '견주는 기준 안내예요.'] }]),
        { key: 'story', title: '카드끼리 이어지는 이야기', summary: '이야기 요약', paragraphs: ['규칙으로 엮은 이야기예요.'] },
        { key: 'actions', title: '지금 해 볼 수 있는 행동', summary: '행동 요약', paragraphs: ['첫째 행동이에요.', '둘째 행동이에요.', '다시 살펴볼 신호: 셋째 줄이에요.'] },
      ];
  return {
    id: 'r1',
    spread,
    spreadName: TAROT_SPREADS[spread].name,
    topic: spread === 'celtic' ? 'celtic' : spread === 'choice' ? 'choice' : 'love',
    question: '이직해도 괜찮을까요?',
    date: '2026-12-24',
    createdAt: '2026-12-24T05:00:00.000Z',
    cards,
    headline: '카드가 건네는 한 줄',
    sections: [{ key: 'overview', title: '총평', summary: '카드가 건네는 한 줄', paragraphs: ['총평 문단이에요.'] }, ...pos, ...rest],
    locked: opts.locked,
    productId: TAROT_SPREADS[spread].productId,
    profileName: null,
    basis: null,
    generator: 'rule',
    disclaimer: '타로는 참고 정보예요.',
    ...opts.over,
  };
}

type Props = ComponentProps<typeof TarotReadingView>;
function renderView(props: Props) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (p: Props) => h(QueryClientProvider, { client: qc }, h(MemoryRouter, null, h(TarotReadingView, p)));
  const view = render(tree(props));
  return { ...view, update: (next: Props) => view.rerender(tree(next)) };
}

const factBoxes = () => screen.queryAllByRole('group', { name: t('tarot.paywall.factLabel') });
const retryButton = () => screen.queryByRole('button', { name: t('tarot.result.aiStory.retry.cta') });
const supportLink = () => screen.queryByRole('link', { name: t('tarot.result.aiStory.failed.cta') });

beforeEach(() => {
  m.products.mockReset().mockResolvedValue([]);
  m.config.mockReset().mockResolvedValue({ ai: { enabled: true }, ads: { enabled: false } });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('잠긴 섹션의 사실 한 줄', () => {
  it('lockFact 가 있는 잠긴 자리 섹션은 라벨과 그 문장을 상자로 한 번만 그리고, 본문 페이드를 그리지 않는다', () => {
    const { container } = renderView({ reading: reading('celtic', { locked: true }), onUnlock: () => {} });
    const fact = factOf('가로막는 것');
    expect(screen.getAllByText(fact)).toHaveLength(1);
    const box = screen.getByText(fact).closest('[role="group"]') as HTMLElement;
    expect(within(box).getByText(t('tarot.paywall.factLabel'))).toBeInTheDocument();
    // 자리 10 + 견주기 + 이야기 + 행동
    expect(factBoxes()).toHaveLength(13);
    expect(container.querySelector('.fade-out-bottom')).toBeNull();
    // 사실 상자가 있는 자리에는 '이 자리에서 읽으면' 머리말을 겹쳐 두지 않는다
    expect(screen.queryByText(t('tarot.result.inPositionTitle'))).not.toBeInTheDocument();
    // 잠금 표시는 섹션마다 그대로 있고, 누르면 결제 창을 연다
    expect(screen.getAllByRole('button', { name: t('tarot.paywall.lockInline') })).toHaveLength(13);
  });

  it('lockFact 가 없는 옛 응답의 잠긴 섹션은 받은 문단을 지금처럼 그린다', () => {
    const r = reading('celtic', { locked: true });
    const old = { ...r, sections: r.sections.map((s) => (s.locked ? { ...s, lockFact: undefined, paragraphs: [`${s.title} 미리보기 문단…`] } : s)) };
    const { container } = renderView({ reading: old, onUnlock: () => {} });
    expect(factBoxes()).toHaveLength(0);
    expect(screen.getByText('카드끼리 이어지는 이야기 미리보기 문단…')).toBeInTheDocument();
    expect(container.querySelectorAll('.fade-out-bottom')).toHaveLength(13);
    expect(screen.getAllByText(t('tarot.result.inPositionTitle'))).toHaveLength(10);
  });

  it('잠긴 행동 섹션은 번호 목록 대신 사실 한 줄을 그리고, 열린 행동 섹션은 번호 목록을 그린다', () => {
    const view = renderView({ reading: reading('celtic', { locked: true }), onUnlock: () => {} });
    const lockedActions = screen.getByRole('heading', { name: t('tarot.result.adviceTitle') }).closest('section') as HTMLElement;
    expect(within(lockedActions).getByRole('group', { name: t('tarot.paywall.factLabel') })).toHaveTextContent(ACTIONS_FACT);
    expect(lockedActions.querySelector('ol')).toBeNull();

    view.update({ reading: reading('celtic', { locked: false }) });
    const openActions = screen.getByRole('heading', { name: t('tarot.result.adviceTitle') }).closest('section') as HTMLElement;
    expect(within(openActions).getAllByRole('listitem')).toHaveLength(3);
    expect(factBoxes()).toHaveLength(0);
  });
});

describe('자리끼리 견주어 읽기와 잠금 카드의 목차', () => {
  it('links 섹션이 있으면 자리 풀이 뒤, 이야기 앞에 제목과 문단을 그린다', () => {
    renderView({ reading: reading('celtic', { locked: false }) });
    const links = screen.getByRole('heading', { name: '자리끼리 견주어 읽기' });
    const story = screen.getByRole('heading', { name: '카드끼리 이어지는 이야기' });
    expect(links.compareDocumentPosition(story) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('첫째 쌍을 견준 문단이에요.')).toBeInTheDocument();
    expect(screen.getByText('견주는 기준 안내예요.')).toBeInTheDocument();
  });

  it('links 섹션이 없는 응답(옛 응답)에서는 견주기 제목과 목차 줄을 그리지 않는다', () => {
    renderView({ reading: reading('three', { locked: true, links: false }), onUnlock: () => {} });
    expect(screen.queryByRole('heading', { name: '자리끼리 견주어 읽기' })).not.toBeInTheDocument();
    expect(screen.getByText(t('tarot.paywall.toc.position', { count: 3 }))).toBeInTheDocument();
    expect(screen.queryByText(/쌍$/)).not.toBeInTheDocument();
  });

  it("잠긴 켈틱 크로스의 목차에 '10자리'와 '5쌍'이 보인다", () => {
    renderView({ reading: reading('celtic', { locked: true }), onUnlock: () => {} });
    const toc = screen.getByText(t('tarot.paywall.tocTitle')).nextElementSibling as HTMLElement;
    const items = within(toc).getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual([t('tarot.paywall.toc.position', { count: 10 }), t('tarot.paywall.toc.links', { count: 5 }), t('tarot.paywall.toc.flow'), t('tarot.paywall.toc.advice')]);
    expect(items[0]).toContain('10자리');
    expect(items[1]).toContain('5쌍');
    expect(screen.getByText(t('tarot.paywall.lockBody', { count: 10 }))).toBeInTheDocument();
  });

  it('5장 펼침은 무료 첫 자리를 뺀 4자리와 2쌍, 양자택일은 견주기 없이 선택지용 문구를 쓴다', () => {
    renderView({ reading: reading('feelings5', { locked: true }), onUnlock: () => {} });
    expect(screen.getByText(t('tarot.paywall.toc.position', { count: 4 }))).toBeInTheDocument();
    expect(screen.getByText(t('tarot.paywall.toc.links', { count: 2 }))).toBeInTheDocument();
    cleanup();

    renderView({ reading: reading('choice', { locked: true, links: false, over: { options: { a: '남기', b: '옮기기' } } }), onUnlock: () => {} });
    expect(screen.getByText(t('tarot.paywall.lockBodyChoice', { count: 3 }))).toBeInTheDocument();
    expect(screen.getByText(t('tarot.paywall.toc.position', { count: 2 }))).toBeInTheDocument();
    expect(screen.getByText(t('tarot.paywall.toc.adviceChoice'))).toBeInTheDocument();
    expect(screen.queryByText(t('tarot.paywall.toc.advice'))).not.toBeInTheDocument();
    expect(screen.queryByText(/쌍$/)).not.toBeInTheDocument();
  });
});

describe('켈틱 크로스의 고민 분야', () => {
  it('focus 가 있으면 질문 아래에 분야 이름을 보여 주고, 없거나 다른 펼침이면 보여 주지 않는다', () => {
    const label = t('tarot.result.focusLabel', { label: t('tarot.topics.career.label') });
    expect(label).toBe('고민 분야: 일·진로');
    const view = renderView({ reading: reading('celtic', { locked: false, over: { focus: 'career' } }) });
    expect(screen.getByText(label)).toBeInTheDocument();
    view.update({ reading: reading('celtic', { locked: false, over: { focus: null } }) });
    expect(screen.queryByText(/고민 분야/)).not.toBeInTheDocument();
    view.update({ reading: reading('celtic', { locked: false }) });
    expect(screen.queryByText(/고민 분야/)).not.toBeInTheDocument();
    view.update({ reading: reading('three', { locked: false, over: { focus: 'career' } }) });
    expect(screen.queryByText(/고민 분야/)).not.toBeInTheDocument();
  });
});

describe('AI 이야기 상태 안내', () => {
  const open = (over: Partial<TarotReadingDto>) => reading('celtic', { locked: false, over });

  it("retry 이고 다시 만들 수 있는 시각이 지나지 않았으면 '다시 만들기'가 비활성이고, 시각이 지나면 활성화된다", () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const onRetryStory = vi.fn();
    renderView({ reading: open({ aiStory: { status: 'retry', retryAt: new Date(NOW + 5 * 60_000).toISOString() } }), onRetryStory });
    expect(screen.getByText(t('tarot.result.aiStory.retry.title'))).toBeInTheDocument();
    // 한국 시간으로 다시 만들 수 있는 시각을 알려 준다
    expect(screen.getByText(t('tarot.result.aiStory.retry.body', { time: '오후 3시 5분' }))).toBeInTheDocument();
    expect(retryButton()).toBeDisabled();
    fireEvent.click(retryButton()!);
    expect(onRetryStory).not.toHaveBeenCalled();

    // 1분마다 다시 확인하므로 한 번에 1분씩 흘려 보낸다
    for (let i = 0; i < 4; i++) act(() => void vi.advanceTimersByTime(60_100));
    expect(retryButton()).toBeDisabled();
    for (let i = 0; i < 2; i++) act(() => void vi.advanceTimersByTime(60_100));
    expect(retryButton()).toBeEnabled();
    fireEvent.click(retryButton()!);
    expect(onRetryStory).toHaveBeenCalledTimes(1);
    // 누른 직후에는 서버가 같은 시각을 다시 주어도 연달아 요청하지 않게 잠시 막는다
    expect(retryButton()).toBeDisabled();
    expect(supportLink()).not.toBeInTheDocument();
  });

  it('retry 이고 시각이 이미 지났으면 바로 누를 수 있고, 불러오는 동안에는 비활성과 진행 문구로 바뀐다', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const r = open({ aiStory: { status: 'retry', retryAt: new Date(NOW - 60_000).toISOString() } });
    const view = renderView({ reading: r, onRetryStory: () => {} });
    expect(retryButton()).toBeEnabled();
    view.update({ reading: r, onRetryStory: () => {}, retryingStory: true });
    expect(retryButton()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t('tarot.result.aiStory.retry.loading') })).toBeDisabled();
  });

  it("failed 이면 안내와 문의 작성 화면으로 가는 '문의하기'를 보여 주고 '다시 만들기'는 없다", () => {
    renderView({ reading: open({ aiStory: { status: 'failed', retryAt: null } }), onRetryStory: () => {} });
    expect(screen.getByText(t('tarot.result.aiStory.failed.title'))).toBeInTheDocument();
    expect(screen.getByText(t('tarot.result.aiStory.failed.body'))).toBeInTheDocument();
    expect(supportLink()).toHaveAttribute('href', '/support/write');
    expect(retryButton()).not.toBeInTheDocument();
    // 규칙으로 엮은 이야기는 그대로 읽을 수 있다
    expect(screen.getByText('규칙으로 엮은 이야기예요.')).toBeInTheDocument();
  });

  it('ready·off·none 이거나 aiStory 가 없는 옛 응답, 잠긴 리딩에서는 안내를 그리지 않는다', () => {
    const none = () => {
      expect(retryButton()).not.toBeInTheDocument();
      expect(supportLink()).not.toBeInTheDocument();
      expect(screen.queryByText(t('tarot.result.aiStory.retry.title'))).not.toBeInTheDocument();
      expect(screen.queryByText(t('tarot.result.aiStory.failed.title'))).not.toBeInTheDocument();
    };
    const view = renderView({ reading: open({}), onRetryStory: () => {} });
    none();
    for (const status of ['ready', 'off', 'none'] as const) {
      view.update({ reading: open({ aiStory: { status, retryAt: null }, generator: status === 'ready' ? 'ai' : 'rule' }), onRetryStory: () => {} });
      none();
    }
    // 잠긴 리딩에 retry 가 실려 와도(서버는 none 을 준다) 그리지 않는다
    view.update({ reading: reading('celtic', { locked: true, over: { aiStory: { status: 'retry', retryAt: null } } }), onUnlock: () => {}, onRetryStory: () => {} });
    none();
  });

  it("generator 가 ai 이면 'AI가 쓴 풀이' 배지를 이야기 섹션에 한 번만 그린다", () => {
    const view = renderView({ reading: open({ generator: 'ai', aiStory: { status: 'ready', retryAt: null } }) });
    const badges = screen.getAllByText(t('tarot.result.aiBadge'));
    expect(badges).toHaveLength(1);
    expect(badges[0]!.closest('section')).toContainElement(screen.getByRole('heading', { name: '카드끼리 이어지는 이야기' }));
    view.update({ reading: open({ generator: 'rule' }) });
    expect(screen.queryByText(t('tarot.result.aiBadge'))).not.toBeInTheDocument();
  });
});
