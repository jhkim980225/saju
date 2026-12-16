/**
 * 상담사 — 물어보기의 넷(진·재·몽·도), 궁합 화면의 연, 타로의 서. 이름과 'AI 상담사' 소개가 보이고, 사진은 장식(빈 alt)으로 얼굴 쪽을 잘라 쓴다.
 * 재·도는 아직 그림이 없어 달 아이콘으로 나온다.
 * 오늘의 운세 → 상담 카드(FortuneCounselorCard)는 상담사 넷을 말투 유형과 함께 보여 주고, 고른 상담사 방으로 보낸다(2026-12-16 분야 배정 없앰).
 */
import { COUNSELOR_ORDER, COUNSELOR_PERSONAS, type DailyFortuneDto } from '@saju/shared';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { topCategory } from '../../lib/askChat';
import { CounselorAvatar, CounselorIntro, FortuneCounselorCard } from '../Counselor';
import { COUNSELOR_IMAGES, type CounselorKey } from '../productCards';

afterEach(cleanup);

const NAMES: Record<CounselorKey, string> = { jin: '진', yeon: '연', jae: '재', mong: '몽', do: '도', seo: '서' };
/** 그림이 들어와 있는 상담사 */
const WITH_ART: CounselorKey[] = ['jin', 'yeon', 'seo', 'mong'];

const LABEL: Record<string, string> = { total: '총운', wealth: '재물운', love: '애정운', career: '직장·사업운', health: '건강운', study: '학업운' };
const daily = (scores: Record<string, number>) => ({ categories: Object.entries(scores).map(([key, score]) => ({ key, label: LABEL[key]!, score, message: '' })) }) as unknown as DailyFortuneDto;

describe('상담사', () => {
  it('진·연·서·몽은 그림이 있다(진은 첫 화면 머리말 그림)', () => {
    for (const k of WITH_ART) expect(COUNSELOR_IMAGES[k], k).toBeTruthy();
  });

  it.each(WITH_ART.map((k) => [k, NAMES[k]] as const))('%s: 이름과 AI 상담사라는 소개를 보여 준다', (key, name) => {
    const { container } = render(<CounselorIntro counselor={key} />);
    expect(screen.getByText(name, { exact: true })).toBeInTheDocument();
    expect(screen.getByText(/AI 상담사$/)).toBeInTheDocument();
    // 사진은 장식이라 보조기기에 읽히지 않는다
    const img = container.querySelector('img')!;
    expect(img.getAttribute('alt')).toBe('');
    expect(img.closest('[aria-hidden]')).not.toBeNull();
  });

  it.each([
    ['jae', '재'],
    ['do', '도'],
  ] as const)('%s: 그림이 없으면 달 아이콘으로 나오고, 이름과 AI 상담사 소개는 보인다', (key, name) => {
    const { container } = render(<CounselorIntro counselor={key} />);
    expect(screen.getByText(name, { exact: true })).toBeInTheDocument();
    expect(screen.getByText(/AI 상담사$/)).toBeInTheDocument();
    const avatar = container.querySelector(`[data-counselor="${key}"]`)!;
    expect(avatar).toHaveAttribute('aria-hidden');
    if (!COUNSELOR_IMAGES[key]) expect(avatar.querySelector('svg')).not.toBeNull();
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

describe('오늘의 운세 → 상담', () => {
  it('총운을 뺀 분야 가운데 점수가 가장 높은 분야를 고른다(같은 점수면 앞의 분야, 분야가 없으면 null)', () => {
    expect(topCategory(daily({ total: 99, wealth: 60, love: 55, career: 88, health: 70, study: 40 }))).toBe('career');
    expect(topCategory(daily({ wealth: 50, love: 80, career: 50, health: 70, study: 40 }))).toBe('love');
    expect(topCategory(daily({ wealth: 70, love: 70, career: 50, health: 50, study: 50 }))).toBe('wealth');
    expect(topCategory(daily({ total: 80 }))).toBeNull();
    expect(topCategory(null)).toBeNull();
  });

  it('카드 — 상담사 넷을 말투 유형과 그 말투의 한 줄로 보여 주고, 고른 상담사 방으로 간다(분야와 상관없이 넷 모두)', () => {
    const { container } = render(
      <MemoryRouter>
        <FortuneCounselorCard daily={daily({ total: 70, wealth: 50, love: 82, career: 60, health: 55, study: 40 })} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: '이 운세로 상담하기' })).toBeInTheDocument();
    expect(screen.getByText('오늘은 애정운이 가장 높아요. 말투가 맞는 상담사를 골라 이 운세를 이어서 물어보세요.')).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual(COUNSELOR_ORDER.map((c) => `/ask/${c}?from=today`));
    for (const c of COUNSELOR_ORDER) expect(container.querySelector(`[data-counselor="${c}"]`)).not.toBeNull();
    expect(screen.getByRole('link', { name: '진에게 물어보기, 정리형' })).toHaveAttribute('href', '/ask/jin?from=today');
    expect(screen.getByRole('link', { name: '재에게 물어보기, 팩폭형' })).toHaveAttribute('href', '/ask/jae?from=today');
    expect(screen.getByRole('link', { name: '몽에게 물어보기, 감성형' })).toHaveAttribute('href', '/ask/mong?from=today');
    expect(screen.getByRole('link', { name: '도에게 물어보기, 분석형' })).toHaveAttribute('href', '/ask/do?from=today');
    // 상담사마다 자기 말투의 한 줄 — 진은 합쇼체, 재는 반말
    expect(screen.getByText('결론부터 말씀드리겠습니다. 오늘 흐름을 짧게 정리해 드리겠습니다.')).toBeInTheDocument();
    expect(screen.getByText('돌려 말하지 않을게. 오늘 운세에서 고칠 점부터 짚어 줄게.')).toBeInTheDocument();
    expect(screen.getByText(`AI 상담사 · ${COUNSELOR_PERSONAS.jae.style}`)).toBeInTheDocument();
    expect(container.querySelector('[data-counselor="yeon"]')).toBeNull();
    expect(screen.getByText(/질문을 보낼 때 1회를 써요/)).toBeInTheDocument();
  });

  it('카드 — 분야 점수가 없으면 분야 없이 안내한다', () => {
    render(
      <MemoryRouter>
        <FortuneCounselorCard daily={daily({ total: 80 })} />
      </MemoryRouter>,
    );
    expect(screen.getByText('말투가 맞는 상담사를 골라 오늘의 운세를 이어서 물어보세요.')).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(4);
  });
});
