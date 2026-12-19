/**
 * 관리자 마케팅 화면(/admin/marketing) — 요약 숫자(신규 회원 비교·동의 비율·첫 결제 전환), 가입 경로, 일별 추이(새 게스트 설명),
 * 궁합 초대, 오늘의 운세 푸시(기록 없는 날), 출석(보관 기간), 외부 도구 켜짐·꺼짐(키 값은 보이지 않음)
 */
import type { AdminMarketingDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminMarketingPage } from '../MarketingPage';

const mocks = vi.hoisted(() => ({ adminMarketing: vi.fn(), config: vi.fn() }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return { ...real, api: { ...real.api, adminMarketing: mocks.adminMarketing, config: mocks.config } };
});

const days = ['2026-12-17', '2026-12-16', '2026-12-15', '2026-12-14', '2026-12-13', '2026-12-12', '2026-12-11', '2026-12-10', '2026-12-09', '2026-12-08', '2026-12-07', '2026-12-06', '2026-12-05', '2026-12-04'];
const data: AdminMarketingDto = {
  generatedAt: Date.parse('2026-12-17T03:00:00Z'),
  today: '2026-12-17',
  members: { total: 200, new7d: 12, prev7d: 9, new30d: 40, marketingConsent: 50, pushReceivers: 30, pushReceiversWithGuests: 45, paidOf30d: 6 },
  signupsByProvider: [
    { provider: 'email', count: 10 },
    { provider: 'kakao', count: 20 },
    { provider: 'naver', count: 6 },
    { provider: 'google', count: 4 },
    { provider: 'apple', count: 0 },
  ],
  daily: days.map((date, i) => ({ date, newGuests: i === 0 ? 77 : 1, signups: 2, firstPayers: i === 0 ? 3 : 0, invitesCreated: 1, invitesConnected: 0 })),
  invites: { created: 8, connected: 2, revoked: 1, expired: 3 },
  push: {
    enabled: true,
    days: days.slice(0, 7).map((date, i) =>
      i === 1
        ? { date, recorded: false, users: null, sent: null, failed: null, removed: null, skipped: null }
        : { date, recorded: true, users: 25, sent: 31, failed: 2, removed: 1, skipped: 4 },
    ),
  },
  attendance: { today: 14, last7d: 70, rewards30d: 5, retentionDays: 40 },
};

const renderPage = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(createElement(QueryClientProvider, { client: qc }, createElement(AdminMarketingPage)));
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe('AdminMarketingPage', () => {
  it('요약·가입 경로·일별 추이·초대·푸시·출석을 보여 준다', async () => {
    mocks.adminMarketing.mockResolvedValue(data);
    mocks.config.mockResolvedValue({ ads: { enabled: false, provider: 'none' } });
    renderPage();
    expect(await screen.findByText('가입 경로')).toBeTruthy();

    // 요약
    expect(screen.getByText('그 앞 7일 9명보다 3명 많음')).toBeTruthy();
    expect(screen.getByText('회원 200명 중 25%')).toBeTruthy();
    expect(screen.getByText('게스트 포함 45명')).toBeTruthy();
    expect(screen.getByText('30일 신규 회원 40명 중 15%')).toBeTruthy();

    // 가입 경로 — 비율은 30일 신규 회원 합 기준
    const kakao = screen.getByText('카카오').closest('tr')!;
    expect(within(kakao).getAllByRole('cell').map((c) => c.textContent)).toEqual(['카카오', '20명', '50%']);

    // 일별 추이 — 최신이 위, 새 게스트는 정확한 방문 수가 아니라는 설명
    const daily = within(screen.getByText('일별 추이').closest('div')!.parentElement!);
    expect(daily.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['날짜', '새 게스트', '신규 회원', '첫 결제 회원', '궁합 초대 만듦', '초대 연결']);
    expect(daily.getAllByRole('row')[1]!.textContent).toContain('2026-12-17');
    expect(within(daily.getAllByRole('row')[1]!).getAllByRole('cell').map((c) => c.textContent)).toEqual(['2026-12-17', '77', '2', '3', '1', '0']);
    expect(daily.getByText(/정확한 방문 수가 아니에요/)).toBeTruthy();

    // 궁합 초대
    expect(screen.getByText('연결률 25%')).toBeTruthy();

    // 푸시 — 기록 없는 날
    const push = within(screen.getByText('오늘의 운세 푸시').closest('div')!.parentElement!);
    expect(push.getByText('발송 켜짐 · 매일 08:00 KST')).toBeTruthy();
    expect(push.getByText('기록 없음')).toBeTruthy();
    expect(within(push.getByText('2026-12-17').closest('tr')!).getAllByRole('cell').map((c) => c.textContent)).toEqual(['2026-12-17', '25명', '31', '2', '1', '4명']);

    // 출석 — 일평균과 보관 기간
    expect(screen.getByText('최근 7일 일평균').parentElement!.textContent).toContain('10명');
    expect(screen.getByText(/출석 기록은 40일 동안 보관/)).toBeTruthy();
  });

  it('외부 도구는 키가 있는지만 켜짐·꺼짐으로 보이고 키 값은 보이지 않는다', async () => {
    vi.stubEnv('VITE_GA4_MEASUREMENT_ID', 'G-SECRETVALUE1');
    vi.stubEnv('VITE_META_PIXEL_ID', '');
    vi.stubEnv('VITE_KAKAO_PIXEL_ID', '');
    vi.stubEnv('VITE_KAKAO_JS_KEY', '');
    vi.stubEnv('VITE_CF_BEACON_TOKEN', 'cf-secret-token');
    mocks.adminMarketing.mockResolvedValue(data);
    mocks.config.mockResolvedValue({ ads: { enabled: false, provider: 'none' } });
    const { container } = renderPage();
    const tools = within((await screen.findByText('외부 도구 연결 상태')).closest('div')!.parentElement!);
    const state = (label: string) => tools.getByText(label).closest('li')!.lastElementChild!.textContent;
    expect(state('GA4')).toBe('켜짐');
    expect(state('메타 픽셀')).toBe('꺼짐');
    expect(state('카카오 픽셀')).toBe('꺼짐');
    expect(state('카카오톡 공유')).toBe('꺼짐');
    expect(state('Cloudflare 방문 통계')).toBe('켜짐');
    expect(state('웹 광고')).toBe('꺼짐');
    expect(tools.getByText(/docs\/ADS_ANALYTICS\.md/)).toBeTruthy();
    expect(container.textContent).not.toContain('G-SECRETVALUE1');
    expect(container.textContent).not.toContain('cf-secret-token');
  });

  it('불러오지 못하면 다시 시도 안내를 보인다', async () => {
    mocks.adminMarketing.mockRejectedValue(new Error('관리자만 사용할 수 있어요.'));
    mocks.config.mockResolvedValue({ ads: { enabled: false, provider: 'none' } });
    renderPage();
    expect(await screen.findByText('마케팅 집계를 불러오지 못했어요')).toBeTruthy();
  });
});
