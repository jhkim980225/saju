/**
 * '서로 끌리는 상대' 카드 — 그림 파일이 있는 조합만 그리고, 없으면 아무것도 그리지 않는다.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { IdealMatchCard, idealMatchImage } from '../../components/IdealMatchCard';

afterEach(cleanup);

const match = { stemIndex: 5, name: '기토(己土)', title: '사람을 품어 주는 사람', summary: '주변을 편하게 해 주는 사람이에요.', gender: 'female' as const };
const images = { '../assets/match/gi-female.webp': '/assets/gi-female-abc.webp' };

describe('IdealMatchCard', () => {
  it('천간 인덱스와 성별로 파일을 찾는다', () => {
    expect(idealMatchImage(5, 'female', images)).toBe('/assets/gi-female-abc.webp');
    expect(idealMatchImage(5, 'male', images)).toBeUndefined();
    expect(idealMatchImage(10, 'female', images)).toBeUndefined();
  });

  it('그림이 있으면 제목·그림·설명을 보여 준다', () => {
    render(h(IdealMatchCard, { match, images }));
    expect(screen.getByText('서로 끌리는 상대')).toBeTruthy();
    expect(screen.getByRole('img').getAttribute('alt')).toBe('기토(己土)의 성향을 그린 여성 인물 그림');
    expect(screen.getByText(/배우자성/)).toBeTruthy();
  });

  it('그림이 없으면 카드를 그리지 않는다', () => {
    const { container } = render(h(IdealMatchCard, { match: { ...match, gender: 'male' }, images }));
    expect(container.innerHTML).toBe('');
  });
});
