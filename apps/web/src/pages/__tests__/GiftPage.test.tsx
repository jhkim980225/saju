/**
 * 선물 받기 화면 — /gift/:token 은 토큰을 저장소로 옮기고 /gift 로 바꾼다. 받기 전 선물은 사주를 골라 받고,
 * 받은·환불·만료·없는 선물은 받을 수 없다는 안내를 보인다. 사용자가 쓴 메시지는 글자 그대로(HTML 해석 없이) 보인다. API 는 vi.mock 으로 바꾼다.
 */
import type { GiftPublicDto, ProfileDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/api';
import { currentGiftToken, forgetGiftToken, rememberGiftToken } from '../../lib/gift';
import { useSession } from '../../lib/session';
import { GiftPage, GiftTokenPage, pickDefaultProfile } from '../GiftPage';

const m = vi.hoisted(() => ({
  giftLookup: vi.fn(),
  giftRedeem: vi.fn(),
  profiles: vi.fn(),
  config: vi.fn(),
}));
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, api: { ...actual.api, giftLookup: m.giftLookup, giftRedeem: m.giftRedeem, profiles: m.profiles, config: m.config } };
});
vi.mock('../../lib/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/session')>();
  return { ...actual, ensureSession: vi.fn(async () => undefined) };
});

const TOKEN = 'Q'.repeat(43);
const gift = (over: Partial<GiftPublicDto> = {}): GiftPublicDto => ({
  productId: 'report_newyear_2027',
  productName: '2027 신년운세',
  year: 2027,
  senderLabel: '막내딸',
  recipientLabel: '엄마',
  message: '<b>새해 복</b> 많이 받으세요',
  status: 'pending',
  expiresAt: '2027-03-03T00:00:00.000Z',
  redeemedProfileId: null,
  mine: false,
  ...over,
});
const profile = (id: string, createdAt: string): ProfileDto => ({
  id,
  name: id === 'p1' ? '엄마' : '나',
  relation: 'self',
  birth: { calendar: 'lunar', year: 1962, month: 3, day: 8, gender: 'female', isLeapMonth: false, hour: null, minute: null, timeZone: 'Asia/Seoul', longitude: 126.978, timeCorrection: 'lmt', ziHourRule: 'nextDay' },
  cityName: null,
  isPrimary: false,
  dayPillar: '甲子',
  zodiac: '범',
  createdAt,
});

function renderAt(url: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    h(
      QueryClientProvider,
      { client: qc },
      h(
        MemoryRouter,
        { initialEntries: [url] },
        h(
          Routes,
          null,
          h(Route, { path: '/gift/:token', element: h(GiftTokenPage) }),
          h(Route, { path: '/gift', element: h(GiftPage) }),
          h(Route, { path: '/yearly/:pid', element: h('p', null, '신년운세 화면') }),
          h(Route, { path: '/profiles/new', element: h('p', null, '사주 입력 화면') }),
        ),
      ),
    ),
  );
}

beforeEach(() => {
  m.giftLookup.mockReset();
  m.giftRedeem.mockReset();
  m.profiles.mockReset().mockResolvedValue([]);
  m.config.mockReset().mockResolvedValue({ supportEmail: 'help@example.com', features: {} });
  useSession.setState({ accessToken: null, user: null });
});
afterEach(() => {
  cleanup();
  forgetGiftToken();
});

describe('선물 받기 화면', () => {
  it('/gift/:token 은 토큰을 저장소로 옮기고 주소에서 뺀다, 메시지는 글자 그대로 보인다', async () => {
    m.giftLookup.mockResolvedValue(gift());
    renderAt(`/gift/${TOKEN}`);
    expect(await screen.findByRole('heading', { name: /2027 신년운세 선물이 도착했어요/ })).toBeInTheDocument();
    expect(currentGiftToken()).toBe(TOKEN);
    expect(m.giftLookup).toHaveBeenCalledWith(TOKEN);
    expect(screen.getByText('막내딸 님이 보냈어요')).toBeInTheDocument();
    expect(screen.getByText('<b>새해 복</b> 많이 받으세요')).toBeInTheDocument();
    expect(document.querySelector('b')).toBeNull();
    // 저장한 사주가 없으면 생년월일 입력으로 보낸다(돌아오면 방금 만든 사주를 고른다)
    await userEvent.click(screen.getByRole('button', { name: '내 생년월일 입력하기' }));
    expect(await screen.findByText('사주 입력 화면')).toBeInTheDocument();
  });

  it('사주를 골라 받으면(게스트) 가입 안내와 신년운세 보기 버튼을 보이고 토큰을 지운다', async () => {
    rememberGiftToken(TOKEN);
    useSession.setState({ accessToken: 'guest-token', user: { id: 'g1', email: null, nickname: '게스트', provider: 'guest', role: 'user', credits: 0, marketingConsent: false, isPremium: false, premiumUntil: null, createdAt: '' } });
    m.giftLookup.mockResolvedValue(gift());
    m.profiles.mockResolvedValue([profile('p1', '2026-12-01T00:00:00.000Z')]);
    m.giftRedeem.mockResolvedValue({ giftId: 'x', profileId: 'p1', year: 2027, entitlements: ['report:yearly:p1:2027'] });
    renderAt('/gift');
    const button = await screen.findByRole('button', { name: '선물 받기' });
    expect(screen.getByRole('radio', { name: /엄마/ })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(button);
    expect(m.giftRedeem).toHaveBeenCalledWith({ token: TOKEN, profileId: 'p1' });
    expect(await screen.findByRole('heading', { name: '선물을 받았어요' })).toBeInTheDocument();
    expect(screen.getByText(/가입하지 않고 받았어요/)).toBeInTheDocument();
    expect(currentGiftToken()).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '2027 신년운세 보기' }));
    expect(await screen.findByText('신년운세 화면')).toBeInTheDocument();
  });

  it('이미 그 사주로 받은 신년운세가 있으면 서버 안내를 보인다', async () => {
    rememberGiftToken(TOKEN);
    useSession.setState({ accessToken: 't', user: null });
    m.giftLookup.mockResolvedValue(gift());
    m.profiles.mockResolvedValue([profile('p1', '2026-12-01T00:00:00.000Z')]);
    m.giftRedeem.mockRejectedValue(new ApiError(409, 'CONFLICT', '이 사주로는 이미 받은 신년운세가 있어요. 다른 사주를 골라 주세요.', { reason: 'ALREADY_OWNED' }));
    renderAt('/gift');
    await userEvent.click(await screen.findByRole('button', { name: '선물 받기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('이미 받은 신년운세가 있어요');
  });

  it('기간이 지난 선물은 받을 수 없고 환불 문의처를 안내한다', async () => {
    rememberGiftToken(TOKEN);
    m.giftLookup.mockResolvedValue(gift({ status: 'expired', message: null }));
    renderAt('/gift');
    expect(await screen.findByRole('heading', { name: '받을 수 있는 기간이 지난 선물이에요.' })).toBeInTheDocument();
    expect(await screen.findByText(/help@example\.com/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '선물 받기' })).toBeNull();
  });

  it('다른 분이 받은 선물·환불된 선물', async () => {
    rememberGiftToken(TOKEN);
    m.giftLookup.mockResolvedValue(gift({ status: 'redeemed', message: null }));
    renderAt('/gift');
    expect(await screen.findByRole('heading', { name: '이미 받은 선물이에요.' })).toBeInTheDocument();
    cleanup();
    m.giftLookup.mockResolvedValue(gift({ status: 'refunded', message: null }));
    renderAt('/gift');
    expect(await screen.findByRole('heading', { name: '환불되어 받을 수 없는 선물이에요.' })).toBeInTheDocument();
  });

  it('없는 링크(404)·토큰 없음은 찾을 수 없다는 안내', async () => {
    rememberGiftToken(TOKEN);
    m.giftLookup.mockRejectedValue(new ApiError(404, 'NOT_FOUND', '선물을 찾을 수 없어요.'));
    renderAt('/gift');
    expect(await screen.findByText('선물을 찾을 수 없어요')).toBeInTheDocument();
    cleanup();
    forgetGiftToken();
    renderAt('/gift/잘린링크');
    expect(await screen.findByText('선물을 찾을 수 없어요')).toBeInTheDocument();
    expect(m.giftLookup).toHaveBeenCalledTimes(1);
  });

  it('사주를 입력하고 돌아오면(?picked=new) 가장 최근 사주를 고른다', () => {
    const list = [profile('p1', '2026-12-01T00:00:00.000Z'), profile('p2', '2026-12-03T00:00:00.000Z')];
    expect(pickDefaultProfile(list, true)).toBe('p2');
    expect(pickDefaultProfile(list, false)).toBeNull();
    expect(pickDefaultProfile([list[0]!], false)).toBe('p1');
  });
});
