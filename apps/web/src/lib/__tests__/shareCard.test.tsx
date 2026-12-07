/**
 * 결과 이미지 카드 — 카드에 들어갈 글(DTO → 카드 데이터), 줄바꿈, 공유 시트의 '이미지 저장' 흐름.
 * 캔버스 그리기(shareCardCanvas)는 jsdom 에 캔버스가 없어 가짜로 바꾸고, 실제 그림은 미리보기 서버에서 따로 확인한다.
 */
import type { CompatibilityDto, ReadingDto } from '@saju/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShareSheet } from '../../components/ShareSheet';
import { useToast } from '../../components/Toast';
import { balancedLines, cardLinkOf, compatCardOf, fitLine, sajuCardOf, wrapLines } from '../shareCard';
import { imageCardAvailable, publicUrl } from '../shareImage';

const { renderShareCard } = vi.hoisted(() => ({ renderShareCard: vi.fn<(card: unknown) => Promise<Blob>>() }));
vi.mock('@/lib/shareCardCanvas', () => ({ renderShareCard }));

const ORIGIN = 'https://daldalsaju.com';

const reading = {
  chart: {
    dayMaster: { index: 0, hanja: '甲', hangul: '갑', element: 'wood', yinYang: 'yang', tenGod: '일간' },
    pillars: { day: { ganzhi: { hangul: '갑자', hanja: '甲子' } } },
    input: { year: 1990, month: 5, day: 17, hour: 8, minute: 30, calendar: 'solar', gender: 'female' },
  },
  headline: '목표를 정하면 끝까지 밀고 나가는 사람',
  dayPillarTitle: '바위 위의 소나무',
  keyPoints: [
    { label: '성격', text: '원칙이 분명하고 솔직한 리더형이에요' },
    { label: '잘하는 것', text: '새 일을 앞장서 시작해요' },
  ],
  sections: [],
  generator: 'rule',
  disclaimer: '',
} as unknown as ReadingDto;

const compat = {
  a: { name: '서윤', dayPillar: '갑자', zodiac: '말', chart: { input: { year: 1990 } } },
  b: { name: '도윤', dayPillar: '을축', zodiac: '양', chart: { input: { year: 1991 } } },
  result: { score: 82.4, categories: { personality: 80, romance: 85, stability: 70, complement: 90 } },
  gradeLabel: '잘 맞아요',
  headline: '서로의 빈자리를 채워 주는 관계예요',
  sections: [],
  locked: true,
} as unknown as CompatibilityDto;

/** 글자 하나를 10px 로 재는 가짜 측정기 */
const m = (s: string) => Array.from(s).length * 10;

describe('카드 데이터', () => {
  it('사주 카드는 일간·유형·머리글·성격 한 줄·일주 이름만 담는다', () => {
    const card = sajuCardOf(reading, ORIGIN);
    expect(card.stemHanja).toBe('甲');
    expect(card.typeLabel).toBe('갑목(甲木) 유형');
    expect(card.title).toBe('목표를 정하면 끝까지 밀고 나가는 사람');
    expect(card.summary).toBe('원칙이 분명하고 솔직한 리더형이에요');
    expect(card.ilju).toBe('갑자일주 · 바위 위의 소나무');
    expect(card.footer).toBe('나도 내 사주 보기 · daldalsaju.com');
    expect(card.link).toBe('https://daldalsaju.com/?ref=card_saju');
    expect(card.fileName).toBe('daldalsaju-gapmok.png');
    // 생년월일·시각은 어디에도 들어가지 않는다
    const all = Object.values(card).join(' ');
    expect(all).not.toMatch(/1990|05|17|08:30/);
  });

  it('성격 줄이 없으면 첫 요약 줄, 요약이 없으면 빈 칸', () => {
    expect(sajuCardOf({ ...reading, keyPoints: [{ label: '잘하는 것', text: '앞장서요' }] }, ORIGIN).summary).toBe('앞장서요');
    expect(sajuCardOf({ ...reading, keyPoints: undefined }, ORIGIN).summary).toBe('');
    expect(sajuCardOf({ ...reading, dayPillarTitle: '' }, ORIGIN).ilju).toBe('갑자일주');
  });

  it('궁합 카드는 화면의 두 이름·점수·등급·한 줄 결론을 담는다', () => {
    const card = compatCardOf(compat, ORIGIN);
    expect([card.nameA, card.nameB]).toEqual(['서윤', '도윤']);
    expect(card.score).toBe(82);
    expect(card.grade).toBe('잘 맞아요');
    expect(card.headline).toBe('서로의 빈자리를 채워 주는 관계예요');
    expect(card.link).toBe('https://daldalsaju.com/compatibility?ref=card_compat');
    expect(card.fileName).toBe('daldalsaju-compatibility-82.png');
    expect(Object.values(card).join(' ')).not.toMatch(/1990|1991/);
  });

  it('점수는 0~100 정수로 자르고, 빈 이름은 "나"로 쓴다', () => {
    const card = compatCardOf({ ...compat, a: { ...compat.a, name: '  ' }, result: { ...compat.result, score: 140 } }, ORIGIN);
    expect(card.score).toBe(100);
    expect(card.nameA).toBe('나');
  });

  it('받은 사람이 들어올 주소', () => {
    expect(cardLinkOf('saju', 'http://localhost:5180/')).toBe('http://localhost:5180/?ref=card_saju');
    expect(cardLinkOf('compat', ORIGIN)).toBe(`${ORIGIN}/compatibility?ref=card_compat`);
  });
});

describe('줄바꿈', () => {
  it('어절 단위로 나눈다', () => {
    expect(wrapLines('목표를 정하면 끝까지 밀고 나가는 사람', 80, m)).toEqual(['목표를 정하면', '끝까지 밀고', '나가는 사람']);
  });

  it('한 줄보다 긴 어절은 글자 단위로 나누고, 문장 부호는 줄 첫머리에 두지 않는다', () => {
    expect(wrapLines('가나다라마바사아', 30, m)).toEqual(['가나다', '라마바', '사아']);
    expect(wrapLines('가나다.라', 30, m)).toEqual(['가나다.', '라']);
  });

  it('줄 수를 넘으면 마지막 줄 끝을 …로 줄인다', () => {
    const lines = wrapLines('하나 둘 셋 넷 다섯 여섯 일곱 여덟', 50, m, 2);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe('하나 둘');
    expect(lines[1]).toBe('셋 넷…');
    expect(lines[1]!.endsWith('…')).toBe(true);
    expect(m(lines[1]!)).toBeLessThanOrEqual(50);
  });

  it('여러 칸 띄어쓰기·앞뒤 공백을 정리한다', () => {
    expect(wrapLines('  가나   다라 ', 100, m)).toEqual(['가나 다라']);
    expect(wrapLines('', 100, m)).toEqual([]);
  });

  it('balancedLines 는 줄 수를 지키며 줄 길이를 고르게 나눈다', () => {
    const text = '목표를 정하면 끝까지 밀고 나가는 사람';
    expect(wrapLines(text, 160, m)).toEqual(['목표를 정하면 끝까지 밀고', '나가는 사람']);
    expect(balancedLines(text, 160, m)).toEqual(['목표를 정하면 끝까지', '밀고 나가는 사람']);
    // 한 줄이면 그대로, 넘쳐서 줄인 글도 그대로
    expect(balancedLines('짧은 글', 160, m)).toEqual(['짧은 글']);
    expect(balancedLines('하나 둘 셋 넷 다섯 여섯 일곱 여덟', 50, m, 2)).toEqual(wrapLines('하나 둘 셋 넷 다섯 여섯 일곱 여덟', 50, m, 2));
  });

  it('fitLine 은 넘칠 때만 …로 줄인다', () => {
    expect(fitLine('가나다', 30, m)).toBe('가나다');
    expect(fitLine('가나다라마', 30, m)).toBe('가나…');
  });
});

describe('공유 시트의 이미지 저장', () => {
  const payload = { title: '제목', text: '글', url: `${ORIGIN}/input` };

  beforeEach(() => {
    renderShareCard.mockReset();
    useToast.setState({ message: null });
    URL.createObjectURL = vi.fn(() => 'blob:card');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(cleanup);

  it('카드를 넘긴 화면에만 선택지가 보인다', () => {
    const { rerender } = render(h(ShareSheet, { open: true, onClose: () => {}, payload }));
    expect(screen.queryByRole('button', { name: '이미지 저장' })).toBeNull();
    rerender(h(ShareSheet, { open: true, onClose: () => {}, payload, card: sajuCardOf(reading, ORIGIN) }));
    expect(screen.getByRole('button', { name: '이미지 저장' })).toBeTruthy();
  });

  it('누르면 카드를 만들어 미리보기와 저장 버튼을 보여 준다', async () => {
    renderShareCard.mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
    render(h(ShareSheet, { open: true, onClose: () => {}, payload, card: sajuCardOf(reading, ORIGIN) }));
    fireEvent.click(screen.getByRole('button', { name: '이미지 저장' }));
    expect(await screen.findByAltText('공유할 결과 이미지 미리보기')).toBeTruthy();
    expect(screen.getByRole('button', { name: '기기에 저장' })).toBeTruthy();
    expect(screen.getByText(/이름과 생년월일, 태어난 시간이 들어가지 않아요/)).toBeTruthy();
    expect(renderShareCard).toHaveBeenCalledWith(expect.objectContaining({ kind: 'saju', typeLabel: '갑목(甲木) 유형' }));
  });

  it('만들지 못하면 안내 토스트를 띄운다', async () => {
    renderShareCard.mockRejectedValue(new Error('x'));
    render(h(ShareSheet, { open: true, onClose: () => {}, payload, card: compatCardOf(compat, ORIGIN) }));
    fireEvent.click(screen.getByRole('button', { name: '이미지 저장' }));
    await waitFor(() => expect(useToast.getState().message).toBe('이미지를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.'));
    expect(screen.queryByAltText('공유할 결과 이미지 미리보기')).toBeNull();
  });
});

describe('앱(Capacitor)에서', () => {
  afterEach(() => {
    delete (window as { Capacitor?: unknown }).Capacitor;
    delete (navigator as { canShare?: unknown }).canShare;
    vi.unstubAllEnvs();
  });
  const asApp = () => {
    (window as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android' };
  };

  it('웹뷰 주소(origin)로 만든 공유 주소를 서비스 주소로 바꾼다', () => {
    const here = `${window.location.origin}/?ref=card_saju`;
    expect(publicUrl(here)).toBe(here);
    asApp();
    vi.stubEnv('VITE_PUBLIC_WEB_URL', 'https://daldalsaju.com/');
    expect(publicUrl(here)).toBe('https://daldalsaju.com/?ref=card_saju');
    expect(publicUrl('https://example.com/x')).toBe('https://example.com/x');
  });

  it('이미지 저장은 웹에서는 늘, 앱에서는 파일 공유를 지원할 때만 보인다', () => {
    expect(imageCardAvailable()).toBe(true);
    asApp();
    expect(imageCardAvailable()).toBe(false);
    (navigator as { canShare?: unknown }).canShare = () => true;
    expect(imageCardAvailable()).toBe(true);
  });
});
