/**
 * 타로 2차 펼침 방식 — 질문 초안 확인, 켈틱 크로스의 고민 분야, 문구 키, 자리 배치(켈틱 크로스의 가로 카드), 예·아니오 기울기 막대, 양자택일 비교.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { TAROT_FOCUS_KEYS, TAROT_LINK_PAIRS, TAROT_SPREADS, TAROT_SPREAD_TOPICS, type TarotFocus, type TarotPlacedCardDto } from '@saju/shared';
import { createElement as h } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TarotChoiceCompare, TarotSpreadSlots, TarotYesNoScale } from '@/components/TarotSpread';
import { TarotAskPage } from '@/pages/TarotAskPage';
import { t } from '../copy';
import { storage } from '../storage';
import { TAROT_DRAFT_KEY, draftError, draftExtras, draftFocus, isPaidSpread, retryTimeLabel, type TarotDraft } from '../tarot';

// 질문 화면은 게스트 세션을 만들려고 서버를 부르므로 이 테스트에서는 막아 둔다
vi.mock('@/hooks/useSessionGate', () => ({ useSessionGate: () => ({ ready: true, failed: false, retry: () => {} }), SessionGateError: () => null }));

afterEach(() => {
  cleanup();
  storage.remove(TAROT_DRAFT_KEY);
});

describe('질문 초안 확인', () => {
  it('예·아니오는 질문이 있어야 섞을 수 있다', () => {
    expect(draftError({ topic: 'yesno', question: '  ' })).toBe(t('tarot.spreads.yesno.questionRequired'));
    expect(draftError({ topic: 'yesno', question: '먼저 연락해 볼까요?' })).toBeNull();
    // 다른 주제는 질문 없이도 된다
    expect(draftError({ topic: 'love', question: '' })).toBeNull();
    expect(draftError({ topic: 'celtic', question: '' })).toBeNull();
  });

  it('양자택일은 서로 다른 선택지 A·B 가 모두 있어야 하고, 각 20자까지', () => {
    expect(draftError({ topic: 'choice', question: '', optionA: '남기' })).toBe(t('tarot.question.errors.optionRequired'));
    expect(draftError({ topic: 'choice', question: '', optionA: '가'.repeat(21), optionB: '나' })).toBe(t('tarot.question.errors.optionTooLong', { max: 20 }));
    expect(draftError({ topic: 'choice', question: '', optionA: '이직 하기', optionB: '이직  하기 ' })).toMatch(/서로 다른/);
    expect(draftError({ topic: 'choice', question: '', optionA: '남기', optionB: '옮기기' })).toBeNull();
    expect(draftExtras({ topic: 'choice', question: '', optionA: ' 남기 ', optionB: '옮기기', partnerProfileId: 'x' })).toEqual({ optionA: '남기', optionB: '옮기기' });
  });

  it('궁합 타로는 상대를 골라야 하고, 상대 ID 만 함께 보낸다', () => {
    expect(draftError({ topic: 'compat', question: '' })).toBe(t('tarot.spreads.compat.partnerRequired'));
    expect(draftError({ topic: 'compat', question: '', profileId: 'me', partnerProfileId: 'you' })).toBeNull();
    expect(draftExtras({ topic: 'compat', question: '', profileId: 'me', partnerProfileId: 'you', optionA: 'a' })).toEqual({ partnerProfileId: 'you' });
    expect(draftExtras({ topic: 'celtic', question: '' })).toEqual({});
  });

  it('켈틱 크로스만 고민 분야를 함께 보내고, 고르지 않았거나 목록에 없는 값이면 보내지 않는다', () => {
    expect(draftExtras({ topic: 'celtic', question: '', focus: 'career' })).toEqual({ focus: 'career' });
    expect(draftExtras({ topic: 'celtic', question: '' })).toEqual({});
    expect(draftExtras({ topic: 'celtic', question: '', focus: 'health' as TarotFocus })).toEqual({});
    // 다른 펼침은 초안에 값이 남아 있어도 보내지 않는다
    expect(draftExtras({ topic: 'love', question: '', focus: 'career' })).toEqual({});
    expect(draftExtras({ topic: 'choice', question: '', optionA: '남기', optionB: '옮기기', focus: 'career' })).toEqual({ optionA: '남기', optionB: '옮기기' });
    expect(draftExtras({ topic: 'compat', question: '', partnerProfileId: 'you', focus: 'career' })).toEqual({ partnerProfileId: 'you' });
    expect(draftFocus({ topic: 'celtic', question: '', focus: 'self' })).toBe('self');
    expect(draftFocus({ topic: 'yesno', question: '될까요?', focus: 'self' })).toBeUndefined();
  });

  it('고민 분야 다섯 가지의 이름과 안내 문구 키가 있고, 견주는 쌍의 수는 켈틱 5쌍·양자택일 0쌍이다', () => {
    expect(TAROT_FOCUS_KEYS.map((k) => t(`tarot.topics.${k}.label`))).toEqual(['연애', '일·진로', '돈', '관계', '나']);
    for (const key of ['tarot.spreads.celtic.focusTitle', 'tarot.spreads.celtic.focusHint', 'tarot.result.focusLabel', 'tarot.paywall.factLabel', 'tarot.paywall.lockBodyChoice', 'tarot.paywall.toc.links', 'tarot.paywall.toc.adviceChoice', 'tarot.paywall.benefitDepthChoice', 'tarot.result.aiStory.retry.title', 'tarot.result.aiStory.retry.body', 'tarot.result.aiStory.retry.cta', 'tarot.result.aiStory.retry.loading', 'tarot.result.aiStory.failed.title', 'tarot.result.aiStory.failed.body', 'tarot.result.aiStory.failed.cta']) {
      expect(t(key), key).not.toBe(key);
    }
    expect(t('tarot.paywall.toc.position', { count: 10 })).toContain('10자리');
    expect(t('tarot.paywall.toc.links', { count: TAROT_LINK_PAIRS.celtic })).toContain('5쌍');
    expect(TAROT_LINK_PAIRS.choice).toBe(0);
  });

  it('AI 이야기를 다시 만들 수 있는 시각은 한국 시간으로 적고, 오늘이 아니면 날짜를 붙인다', () => {
    const now = Date.parse('2026-12-24T06:00:00.000Z'); // 한국 시간 12월 24일 오후 3시
    expect(retryTimeLabel(Date.parse('2026-12-24T06:20:00.000Z'), now)).toBe('오후 3시 20분');
    expect(retryTimeLabel(Date.parse('2026-12-24T07:00:00.000Z'), now)).toBe('오후 4시');
    expect(retryTimeLabel(Date.parse('2026-12-24T00:05:00.000Z'), now)).toBe('오전 9시 5분');
    expect(retryTimeLabel(Date.parse('2026-12-24T15:05:00.000Z'), now)).toBe('12월 25일 오전 12시 5분');
  });

  it('무료 펼침(오늘의 카드·예·아니오)과 깊은 풀이가 있는 펼침', () => {
    expect(isPaidSpread('daily')).toBe(false);
    expect(isPaidSpread('yesno')).toBe(false);
    for (const s of ['three', 'choice', 'compat', 'celtic'] as const) expect(isPaidSpread(s)).toBe(true);
  });

  it('새 펼침 방식의 문구 키가 모두 있다 (t 는 없는 키를 그대로 돌려준다)', () => {
    for (const k of TAROT_SPREAD_TOPICS) {
      for (const key of [`tarot.topics.${k}.label`, `tarot.topics.${k}.title`, `tarot.spreads.${k}.name`, `tarot.spreads.${k}.desc`]) expect(t(key), key).not.toBe(key);
    }
    expect(t('tarot.topics.compat.label')).toBe('궁합');
    expect(t('tarot.error.yesnoLimit.cta')).not.toMatch(/^tarot\./);
  });
});

describe('질문 화면의 고민 분야 선택', () => {
  const renderAsk = (topic: string) => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(h(QueryClientProvider, { client: qc }, h(MemoryRouter, { initialEntries: [`/tarot/ask?topic=${topic}`] }, h(TarotAskPage))));
  };
  const saved = () => storage.getJSON<TarotDraft>(TAROT_DRAFT_KEY);

  it('켈틱 크로스에서만 칩 다섯 개가 라디오 묶음으로 보이고, 고른 칩을 다시 누르면 풀린다', () => {
    renderAsk('celtic');
    const group = screen.getByRole('radiogroup', { name: new RegExp(t('tarot.spreads.celtic.focusTitle').replace('?', '\\?')) });
    expect(group).toHaveAccessibleDescription(t('tarot.spreads.celtic.focusHint'));
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((r) => r.textContent)).toEqual(['연애', '일·진로', '돈', '관계', '나']);
    for (const r of radios) expect(r).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(within(group).getByRole('radio', { name: '일·진로' }));
    expect(within(group).getByRole('radio', { name: '일·진로' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(within(group).getByRole('radio', { name: '돈' }));
    expect(within(group).getAllByRole('radio', { checked: true }).map((r) => r.textContent)).toEqual(['돈']);
    fireEvent.click(within(group).getByRole('radio', { name: '돈' }));
    expect(within(group).queryAllByRole('radio', { checked: true })).toHaveLength(0);
  });

  it('고른 분야는 초안에 담기고, 고르지 않아도 다음으로 갈 수 있다', () => {
    renderAsk('celtic');
    fireEvent.click(screen.getByRole('radio', { name: '일·진로' }));
    fireEvent.click(screen.getByRole('button', { name: t('tarot.question.submit') }));
    expect(saved()).toEqual({ topic: 'celtic', question: '', focus: 'career' });
    cleanup();
    storage.remove(TAROT_DRAFT_KEY);

    renderAsk('celtic');
    fireEvent.click(screen.getByRole('button', { name: t('tarot.question.skip') }));
    expect(saved()).toEqual({ topic: 'celtic', question: '' });
  });

  it('다른 펼침의 질문 화면에는 고민 분야 선택이 없다', () => {
    for (const topic of ['love', 'feelings', 'yesno', 'choice']) {
      renderAsk(topic);
      expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
      expect(screen.queryByText(t('tarot.spreads.celtic.focusTitle'))).not.toBeInTheDocument();
      cleanup();
    }
  });
});

const card = (i: number, key: string, label: string, extra: Partial<TarotPlacedCardDto> = {}): TarotPlacedCardDto => ({
  id: `card-${i}`,
  index: i,
  nameKo: `카드${i}`,
  nameEn: `Card ${i}`,
  arcana: 'minor',
  suit: 'cups',
  number: i,
  orientation: 'upright',
  image: `/tarot/cards/cups-${String(i).padStart(2, '0')}.webp`,
  imagery: '그림 설명',
  keywords: ['키워드1', '키워드2', '키워드3'],
  meaning: `카드${i}의 뜻`,
  element: 'water',
  yesNo: 'yes',
  position: { key, label, hint: '' },
  line: '한 줄',
  ...extra,
});

describe('펼침 방식 자리 배치', () => {
  it('켈틱 크로스 — 10자리, 2번은 1번 위에 가로로(90°) 놓이고 자리 이름은 번호 범례로', () => {
    const { container } = render(<TarotSpreadSlots spread="celtic" label="펼친 카드" renderCard={(i) => <span data-testid={`slot-${i}`}>{i + 1}번 카드</span>} />);
    for (let i = 0; i < 10; i++) expect(screen.getByTestId(`slot-${i}`)).toBeInTheDocument();
    const crossing = container.querySelector('[data-crossing]')!;
    expect(within(crossing as HTMLElement).getByTestId('slot-1')).toBeInTheDocument();
    expect(crossing.firstElementChild!.className).toContain('rotate-90');
    const legend = container.querySelectorAll('ol > li');
    expect(legend).toHaveLength(10);
    TAROT_SPREADS.celtic.positions.forEach((p, i) => expect(legend[i]).toHaveTextContent(`${i + 1}${p.label}`));
  });

  it('1장·3장·5장은 자리 이름을 카드 아래에', () => {
    for (const spread of ['yesno', 'choice', 'compat'] as const) {
      render(<TarotSpreadSlots spread={spread} label={spread} renderCard={() => <span>카드</span>} />);
      const list = screen.getByRole('list', { name: spread });
      expect(within(list).getAllByRole('listitem')).toHaveLength(TAROT_SPREADS[spread].cards);
      for (const p of TAROT_SPREADS[spread].positions) expect(within(list).getByText(p.label)).toBeInTheDocument();
      cleanup();
    }
  });
});

describe('예·아니오 기울기 막대', () => {
  it('세 칸 중 하나만 표시하고, 큰 YES/NO 대신 경향 문장', () => {
    const { container } = render(<TarotYesNoScale lean="maybe" />);
    expect(screen.getByRole('img', { name: `${t('tarot.result.yesno.scaleLabel')}: 조건부` })).toBeInTheDocument();
    expect(container.querySelectorAll('[data-active]')).toHaveLength(1);
    expect(screen.getByText(t('tarot.result.yesno.maybe'))).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/YES|NO/);
  });
});

describe('양자택일 비교', () => {
  it('A·B 를 같은 모양으로 나란히, 어느 쪽에도 정답·추천 표시가 없다', () => {
    const cards = [card(1, 'now', '지금의 나'), card(2, 'optionA', 'A를 고르면'), card(3, 'optionB', 'B를 고르면', { orientation: 'reversed', yesNo: 'no' })];
    render(<TarotChoiceCompare cards={cards} options={{ a: '지금 회사에 남기', b: '새 회사로 옮기기' }} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('A · 지금 회사에 남기 쪽');
    expect(items[0]).toHaveTextContent('카드2');
    expect(items[1]).toHaveTextContent('B · 새 회사로 옮기기 쪽');
    expect(items[1]).toHaveTextContent('카드3');
    expect(items[0]!.className).toBe(items[1]!.className);
    expect(document.body.textContent).not.toMatch(/정답이에요|추천|더 좋아요/);
  });
});
