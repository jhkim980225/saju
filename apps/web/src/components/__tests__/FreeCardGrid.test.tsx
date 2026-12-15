import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { FREE_CARDS, FreeCardGrid, freeCardArtReady, GuideBanners, guideBannerArtReady } from '../ProductCardGrid';
import { FREE_CARD_KEYS, type FreeCardKey } from '../productCards';

describe('전체 운세의 무료 카드', () => {
  it('아홉 장을 그리고, 카드마다 무료 표시와 그 화면으로 가는 링크가 있다', () => {
    render(
      <MemoryRouter>
        <FreeCardGrid />
      </MemoryRouter>,
    );
    const list = screen.getByRole('list', { name: '무료 운세' });
    const links = within(list).getAllByRole('link');
    expect(links).toHaveLength(9);
    for (const link of links) expect(within(link).getByText('무료')).toBeInTheDocument();
    expect(within(list).getByRole('link', { name: /오늘의 타로/ })).toHaveAttribute('href', '/tarot');
    expect(within(list).getByRole('link', { name: /궁합 점수/ })).toHaveAttribute('href', '/compatibility');
    expect(within(list).getByRole('link', { name: /만세력/ })).toHaveAttribute('href', '/manse');
    // 가격은 적지 않는다 — 유료 범위는 각 화면의 결제 안내가 맡는다
    expect(list.textContent).not.toMatch(/\d원/);
  });

  it('카드 목록과 그림 키가 같다', () => {
    expect(FREE_CARDS.map((c) => c.key)).toEqual(FREE_CARD_KEYS);
  });

  it('그림이 한 장이라도 없으면 준비되지 않은 것으로 본다(전체 운세는 예전 버튼 묶음을 쓴다)', () => {
    const all = Object.fromEntries(FREE_CARD_KEYS.map((k) => [k, `/img/free-${k}.webp`])) as Record<FreeCardKey, string>;
    expect(freeCardArtReady(all)).toBe(true);
    expect(freeCardArtReady({ ...all, manse: undefined })).toBe(false);
    expect(freeCardArtReady({})).toBe(false);
  });

  it('안내 배너: 사주 기초와 계산 방법 두 개를 그리고, 그림이 둘 다 있어야 준비된 것으로 본다', () => {
    render(
      <MemoryRouter>
        <GuideBanners />
      </MemoryRouter>,
    );
    const list = screen.getByRole('list', { name: '안내' });
    expect(within(list).getByRole('link', { name: /사주 기초/ })).toHaveAttribute('href', '/basics');
    expect(within(list).getByRole('link', { name: /계산 방법과 검증/ })).toHaveAttribute('href', '/accuracy');
    expect(guideBannerArtReady({ basics: '/a.webp', accuracy: '/b.webp' })).toBe(true);
    expect(guideBannerArtReady({ basics: '/a.webp' })).toBe(false);
  });
});
