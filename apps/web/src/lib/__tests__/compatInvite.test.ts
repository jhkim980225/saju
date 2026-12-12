/**
 * 궁합 초대 링크 웹 도우미 — 링크 토큰 보관, 방금 만든 링크 기억, 받을 사주 기본값, 초대한 사람 이름 기본값, 분석 도구로 토큰이 나가지 않음,
 * 색인 제외(noindex·robots), 처리방침의 초대 공유 문구.
 */
import type { ProfileDto } from '@saju/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cacheInviteLink,
  cachedInviteLink,
  currentInviteToken,
  defaultInviterLabel,
  forgetInviteToken,
  inviteDate,
  invitePartnerName,
  inviteResultPath,
  isInviteToken,
  pickInviteProfile,
  rememberInviteToken,
} from '../compatInvite';
import { BUSINESS, webPrivacy } from '../legal';
import { NOINDEX_PREFIXES } from '../pageMeta';

const TOKEN = 'Zx9_-'.repeat(8) + 'abc'; // 43자

afterEach(() => {
  forgetInviteToken();
  window.sessionStorage?.clear?.();
});

const profile = (id: string, createdAt: string): ProfileDto => ({
  id,
  name: id,
  relation: 'self',
  relationLabel: null,
  birth: { calendar: 'solar', year: 1993, month: 11, day: 27, gender: 'female', isLeapMonth: false, hour: null, minute: null, timeZone: 'Asia/Seoul', longitude: 126.978, timeCorrection: 'lmt', ziHourRule: 'nextDay' },
  cityName: null,
  isPrimary: false,
  dayPillar: '甲子',
  zodiac: '닭',
  createdAt,
});

describe('링크 토큰', () => {
  it('모양이 맞는 토큰만 보관하고, 받으면 지운다', () => {
    expect(isInviteToken(TOKEN)).toBe(true);
    expect(isInviteToken('short')).toBe(false);
    expect(isInviteToken(`${TOKEN}/../x`)).toBe(false);
    rememberInviteToken(TOKEN);
    expect(currentInviteToken()).toBe(TOKEN);
    forgetInviteToken();
    expect(currentInviteToken()).toBeNull();
  });

  it('방금 만든 링크는 이 탭(sessionStorage)에만 기억한다', () => {
    expect(cachedInviteLink('i1')).toBeNull();
    cacheInviteLink('i1', `https://daldalsaju.com/invite/${TOKEN}`);
    expect(cachedInviteLink('i1')).toBe(`https://daldalsaju.com/invite/${TOKEN}`);
    expect(window.localStorage?.getItem?.('yd.inviteLinks') ?? null).toBeNull();
  });

  it('기한은 한국 날짜, 상대 이름이 없으면 "상대", 결과 주소', () => {
    expect(inviteDate('2026-12-16T15:30:00.000Z')).toBe('2026년 12월 17일');
    expect(invitePartnerName({ partnerLabel: null })).toBe('상대');
    expect(invitePartnerName({ partnerLabel: '지민' })).toBe('지민');
    expect(inviteResultPath('a/b')).toBe('/compatibility/invites/a%2Fb');
  });
});

describe('받을 사주 기본값', () => {
  it('사주를 입력하고 돌아오면(?picked=new) 가장 최근 사주, 하나뿐이면 그 사주', () => {
    const list = [profile('p1', '2026-12-01T00:00:00.000Z'), profile('p2', '2026-12-03T00:00:00.000Z')];
    expect(pickInviteProfile(list, true)).toBe('p2');
    expect(pickInviteProfile(list, false)).toBeNull();
    expect(pickInviteProfile([list[0]!], false)).toBe('p1');
    expect(pickInviteProfile([], true)).toBeNull();
  });
});

describe('초대한 사람 이름 기본값', () => {
  it('이메일 앞부분과 같은 닉네임은 미리 넣지 않는다', () => {
    expect(defaultInviterLabel({ nickname: 'jimin92', email: 'jimin92@example.com', provider: 'email' })).toBe('');
    expect(defaultInviterLabel({ nickname: '지민', email: 'jimin92@example.com', provider: 'email' })).toBe('지민');
    expect(defaultInviterLabel({ nickname: '게스트1234', email: null, provider: 'guest' })).toBe('');
    expect(defaultInviterLabel(null)).toBe('');
  });
});

describe('색인과 처리방침', () => {
  it('초대 받기·초대 결과 화면은 색인하지 않는다(robots Disallow 와 같은 목록)', () => {
    expect(NOINDEX_PREFIXES).toContain('/invite');
    expect(NOINDEX_PREFIXES).toContain('/compatibility/invites/');
    // 궁합 화면 자체는 공개 화면이라 그대로 색인한다
    expect(NOINDEX_PREFIXES).not.toContain('/compatibility');
  });

  it('처리방침 4번에 초대로 상대에게 보이는 정보(결과만, 생년월일·원국 제외)를 적는다', () => {
    const item = webPrivacy(BUSINESS).body.find((p) => p.startsWith('4. '))!;
    expect(item).toContain('궁합 초대 링크');
    expect(item).toContain('궁합 결과(점수·풀이)');
    expect(item).toContain('생년월일·태어난 시각·사주 원국은 상대에게 보이지 않');
    expect(item).toContain('공유를 그만둘 수 있');
  });
});

describe('분석 도구', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_GA4_MEASUREMENT_ID', 'G-TEST123');
    vi.stubEnv('VITE_META_PIXEL_ID', '1234567890');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    window.history.replaceState({}, '', '/');
    for (const k of ['gtag', 'dataLayer', 'fbq', '_fbq']) delete (window as unknown as Record<string, unknown>)[k];
  });

  it('초대 링크 화면의 page_view 에는 토큰 대신 자리 표시를 보내고, 픽셀 PageView 는 보내지 않는다', async () => {
    window.history.replaceState({}, '', `/invite/${TOKEN}`);
    const a = await import('../analytics');
    a.initAnalytics();
    const gtag = vi.fn();
    const fbq = vi.fn();
    Object.assign(window, { gtag, fbq });
    a.track('page_view', { path: `/invite/${TOKEN}` });
    expect(JSON.stringify(gtag.mock.calls)).not.toContain(TOKEN);
    expect(gtag).toHaveBeenCalledWith('event', 'page_view', { page_location: `${window.location.origin}/invite/_` });
    expect(fbq).not.toHaveBeenCalled();
  });
});
