/**
 * 상담사 — 진(사주)·연(궁합)·서(타로)·몽(꿈해몽). 이름과 'AI 상담사' 소개가 보이고, 사진은 장식(빈 alt)으로 얼굴 쪽을 잘라 쓴다.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CounselorAvatar, CounselorIntro } from '../Counselor';
import { COUNSELOR_IMAGES, type CounselorKey } from '../productCards';

afterEach(cleanup);

const NAMES: Record<CounselorKey, string> = { jin: '진', yeon: '연', seo: '서', mong: '몽' };

describe('상담사', () => {
  it('상담사 넷 모두 그림이 있다(진은 첫 화면 머리말 그림)', () => {
    for (const k of Object.keys(NAMES) as CounselorKey[]) expect(COUNSELOR_IMAGES[k], k).toBeTruthy();
  });

  it.each(Object.entries(NAMES) as [CounselorKey, string][])('%s: 이름과 AI 상담사라는 소개를 보여 준다', (key, name) => {
    const { container } = render(<CounselorIntro counselor={key} />);
    expect(screen.getByText(name, { exact: true })).toBeInTheDocument();
    expect(screen.getByText(/AI 상담사$/)).toBeInTheDocument();
    // 사진은 장식이라 보조기기에 읽히지 않는다
    const img = container.querySelector('img')!;
    expect(img.getAttribute('alt')).toBe('');
    expect(img.closest('[aria-hidden]')).not.toBeNull();
  });

  it('그림마다 얼굴 자리에 맞춰 다르게 잘라 낸다', () => {
    const { container } = render(
      <>
        <CounselorAvatar counselor="jin" />
        <CounselorAvatar counselor="seo" />
      </>,
    );
    const [jin, seo] = Array.from(container.querySelectorAll('img'));
    // 진은 예전과 같은 자리(가로 180%, 왼쪽 -44%, 위 -22%)
    expect(jin!.style.width).toBe('180%');
    expect(jin!.style.left).toBe('-44%');
    expect(jin!.style.top).toBe('-22%');
    expect(seo!.style.width).not.toBe(jin!.style.width);
  });
});
