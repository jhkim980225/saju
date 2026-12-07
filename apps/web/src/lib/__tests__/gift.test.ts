/**
 * 선물하기 웹 도우미 — 진입점 노출 조건(웹·결제 설정), 링크 토큰 보관, 방금 만든 링크 기억, 분석 도구로 토큰이 나가지 않음,
 * 약관 제5조 선물 조항, 보내는 사람 이름 기본값(이메일 앞부분 숨김).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSenderName } from '../../components/GiftSheet';
import { cacheGiftLink, cachedGiftLink, currentGiftToken, forgetGiftToken, giftDate, giftEntryAvailable, isGiftToken, rememberGiftToken } from '../gift';
import { BUSINESS, webRefund, webTerms } from '../legal';

const TOKEN = 'Ab3_-'.repeat(8) + 'xyz'; // 43자

afterEach(() => {
  forgetGiftToken();
  window.sessionStorage?.clear?.();
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
});

describe('진입점', () => {
  it('웹에서 서버 결제가 설정돼 있을 때만 보인다', () => {
    expect(giftEntryAvailable({ features: { gift: true } })).toBe(true);
    expect(giftEntryAvailable({ features: { gift: false } })).toBe(false);
    expect(giftEntryAvailable(undefined)).toBe(false);
  });

  it('앱(Capacitor)에서는 숨긴다 — 앱은 인앱결제만 쓴다', () => {
    (window as unknown as { Capacitor: unknown }).Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android' };
    expect(giftEntryAvailable({ features: { gift: true } })).toBe(false);
  });
});

describe('링크 토큰', () => {
  it('모양이 맞는 토큰만 보관하고, 받으면 지운다', () => {
    expect(isGiftToken(TOKEN)).toBe(true);
    expect(isGiftToken('short')).toBe(false);
    expect(isGiftToken(`${TOKEN}/../x`)).toBe(false);
    rememberGiftToken(TOKEN);
    expect(currentGiftToken()).toBe(TOKEN);
    forgetGiftToken();
    expect(currentGiftToken()).toBeNull();
  });

  it('방금 만든 링크는 이 탭(sessionStorage)에만 기억한다', () => {
    expect(cachedGiftLink('g1')).toBeNull();
    cacheGiftLink('g1', `https://daldalsaju.com/gift/${TOKEN}`);
    expect(cachedGiftLink('g1')).toBe(`https://daldalsaju.com/gift/${TOKEN}`);
    expect(window.localStorage?.getItem?.('yd.giftLinks') ?? null).toBeNull();
  });

  it('기한은 한국 날짜로 보인다', () => {
    expect(giftDate('2027-03-02T15:30:00.000Z')).toBe('2027년 3월 3일');
  });
});

describe('보내는 사람 이름 기본값', () => {
  it('이메일 앞부분과 같은 닉네임은 미리 넣지 않는다', () => {
    expect(defaultSenderName({ nickname: 'jimin92', email: 'jimin92@example.com', provider: 'email' })).toBe('');
    expect(defaultSenderName({ nickname: '지민', email: 'jimin92@example.com', provider: 'email' })).toBe('지민');
    expect(defaultSenderName({ nickname: '게스트1234', email: null, provider: 'guest' })).toBe('');
    expect(defaultSenderName(null)).toBe('');
  });
});

describe('약관 — 선물 조항', () => {
  it('제5조에 받기 전 환불 가능·받은 뒤 제한·90일 기한이 있고 환불 규정 화면에도 그대로 나온다', () => {
    const art5 = webTerms(BUSINESS).body.find((p) => p.startsWith('제5조'))!;
    expect(art5).toContain('선물하기');
    expect(art5).toContain('받기 전까지');
    expect(art5).toContain('청약 철회가 제한');
    expect(art5).toContain('90일');
    expect(webRefund(BUSINESS).body).toContain(art5);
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

  it('선물 링크 화면의 page_view 에는 토큰 대신 자리 표시를 보내고, 픽셀 PageView 는 보내지 않는다', async () => {
    window.history.replaceState({}, '', `/gift/${TOKEN}`);
    const a = await import('../analytics');
    a.initAnalytics();
    const gtag = vi.fn();
    const fbq = vi.fn();
    Object.assign(window, { gtag, fbq });
    a.track('page_view', { path: `/gift/${TOKEN}` });
    const sent = JSON.stringify(gtag.mock.calls);
    expect(sent).not.toContain(TOKEN);
    expect(gtag).toHaveBeenCalledWith('event', 'page_view', { page_location: `${window.location.origin}/gift/_` });
    expect(fbq).not.toHaveBeenCalled();
  });
});
