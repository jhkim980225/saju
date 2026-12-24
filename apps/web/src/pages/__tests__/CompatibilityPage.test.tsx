/**
 * 궁합 화면 — 관계별 미니 궁합(990원)은 살 수 있을 때만 권한다. 웹에서 결제창이 연결되지 않았으면(webCheckout false)
 * 궁합 핵심 잠금 카드와 결제 시트가 사주 궁합 리포트로 안내한다. 결제 시트의 제목·소제목·혜택은 고른 상품에 맞추고,
 * 미니 궁합 시트의 소제목은 모든 관계 유형에서 서버 목차를 따른다. 살 수 없는 상태에서는 큰 잠금 카드를 한 장만 둔다. 궁합 1회권이 있으면 어느 잠금 카드에서나 1회권 확인 시트가 먼저 열린다.
 * 유료 범위는 서버가 자른다 — 이 테스트는 서버가 내려 준 섹션을 그대로 그리는지만 본다. API 는 vi.mock 으로 바꾼다.
 */
import type { CompatibilityDto, CompatLens, ProductDto, ProfileDto, ReadingSection, WalletDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '../../lib/copy';
import { useSession } from '../../lib/session';
import { CompatibilityPage } from '../CompatibilityPage';

const m = vi.hoisted(() => ({
  profiles: vi.fn(),
  products: vi.fn(),
  wallet: vi.fn(),
  compatibility: vi.fn(),
  compatInvites: vi.fn(),
  createReport: vi.fn(),
}));
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, api: { ...actual.api, ...m } };
});
vi.mock('../../lib/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/session')>();
  return { ...actual, ensureSession: vi.fn(async () => undefined) };
});

const profile = (id: string, name: string, isPrimary: boolean): ProfileDto => ({
  id,
  name,
  relation: isPrimary ? 'self' : 'lover',
  relationLabel: null,
  birth: { calendar: 'solar', year: 1993, month: 11, day: 27, gender: 'female', isLeapMonth: false, hour: 7, minute: 45, timeZone: 'Asia/Seoul', longitude: 126.978, timeCorrection: 'lmt', ziHourRule: 'nextDay' },
  cityName: null,
  isPrimary,
  dayPillar: '甲子',
  zodiac: '닭',
  createdAt: '2026-12-01T00:00:00.000Z',
});
const product = (id: string, name: string, price: number, over: Partial<ProductDto> = {}): ProductDto => ({
  id,
  name,
  description: `${name} 설명`,
  type: 'one_time',
  price,
  credits: 0,
  grants: [],
  requiresProfile: true,
  requiresPartner: true,
  requiresReading: false,
  periodDays: null,
  perUserLimit: null,
  purchasable: true,
  badge: null,
  comingSoon: false,
  iosProductId: null,
  androidProductId: null,
  ...over,
});
const MINI = product('report_compat_mini', '관계별 미니 궁합', 990);
const COMPAT = product('report_compat', '사주 궁합 리포트', 5900);

const TOC: Record<'boss' | 'fan', string[]> = {
  boss: ['서로에게 어떤 사람인가', '말하고 듣는 방식', '보고와 일정', '다른 의견을 낼 때', '두 사람의 사주에서 고른 해 볼 일 세 가지'],
  fan: ['나에게 어떤 사람으로 읽히는가', '말과 표현을 받아들이는 방식', '좋아하는 마음의 속도', '기대와 다를 때', '두 사람의 사주에서 고른 해 볼 일 세 가지'],
};
const LENS_FACT = '지훈님은 서윤님에게 편관(나를 강하게 이끄는 자리)에 해당해요.';
const FULL_FACT = '두 사람의 사주에서 잘 맞는 요인은 3가지예요.';
const summary: ReadingSection = { key: 'summary', title: '한눈에 보는 궁합', summary: '', paragraphs: ['두 사람의 일간이 서로 합을 이루는 사이예요.'] };
const lockedLens = (lens: 'boss' | 'fan'): ReadingSection => ({ key: 'lens', title: '궁합 핵심', summary: '관계에서 서로에게 어떤 사람인지 풀어요', paragraphs: [LENS_FACT], lockFact: LENS_FACT, toc: TOC[lens], locked: true, unlockProductId: 'report_compat_mini' });
const FULL_TOC: Record<string, string[]> = { strengths: ['두 사람이 잘 맞는 이유', '함께 있으면 좋은 점'], cautions: ['자주 부딪히는 지점', '부딪힐 때 푸는 방법'], advice: ['두 사람에게 맞는 관계 조언'] };
const lockedFull = (key: string, title: string): ReadingSection => ({ key, title, summary: '', paragraphs: [FULL_FACT], lockFact: FULL_FACT, toc: FULL_TOC[key], locked: true, unlockProductId: 'report_compat' });
const openSection = (key: string, title: string): ReadingSection => ({ key, title, summary: '', paragraphs: [`${title} 본문이에요.`] });

const compat = (lens: CompatLens, sections: ReadingSection[], locked = true): CompatibilityDto =>
  ({
    a: { name: '서윤', dayPillar: '甲子', zodiac: '닭' },
    b: { name: '지훈', dayPillar: '乙丑', zodiac: '개' },
    result: { score: 82, grade: 'good', categories: { personality: 70, romance: 80, stability: 75, complement: 66 } },
    gradeLabel: '잘 맞는 편',
    headline: '서로를 편하게 해 주는 사이예요',
    sections,
    locked,
    lens,
  }) as unknown as CompatibilityDto;
const allLocked = (lens: 'boss' | 'fan') => compat(lens, [summary, lockedLens(lens), lockedFull('strengths', '잘 맞는 점'), lockedFull('cautions', '함께 조심할 점')]);
const wallet = (keys: string[] = []): WalletDto => ({ credits: 0, paidCredits: 0, freeCredits: 0, ledger: [], entitlements: keys.map((key) => ({ key, expiresAt: null, createdAt: '2026-12-01T00:00:00.000Z' })) });

function renderPage(url = '/compatibility?a=p1&b=p2') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(h(QueryClientProvider, { client: qc }, h(MemoryRouter, { initialEntries: [url] }, h(Routes, null, h(Route, { path: '/compatibility', element: h(CompatibilityPage) })))));
}
/** 잠긴 섹션 카드(제목으로 찾는다) */
const sectionOf = async (title: string) => (await screen.findByRole('heading', { level: 2, name: new RegExp(title) })).closest('section') as HTMLElement;
const MINI_CTA = t('paywall.ctaProduct', { product: MINI.name, price: '990원' });
const COMPAT_CTA = t('paywall.ctaProduct', { product: COMPAT.name, price: '5,900원' });
const sheet = () => screen.findByRole('dialog');

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  m.profiles.mockResolvedValue([profile('p1', '서윤', true), profile('p2', '지훈', false)]);
  m.products.mockResolvedValue([MINI, COMPAT]);
  m.wallet.mockResolvedValue(wallet());
  m.compatInvites.mockResolvedValue({ sent: [], received: [] });
  m.compatibility.mockResolvedValue(allLocked('boss'));
  useSession.setState({ accessToken: 't', user: null });
});
afterEach(() => {
  cleanup();
  useSession.setState({ accessToken: null, user: null });
});

describe('궁합 화면 — 관계별 미니 궁합을 살 수 있을 때', () => {
  it('궁합 핵심 잠금 카드가 서버의 사실 한 줄과 목차를 보여 주고 미니 궁합 990원을 권한다', async () => {
    renderPage();
    const lens = await sectionOf('궁합 핵심');
    // 사실 한 줄 상자 — 라벨은 궁합용, 문장은 서버가 내려 준 그대로
    expect(within(within(lens).getByRole('group', { name: t('paywall.factLabelCompat') })).getByText(LENS_FACT)).toBeInTheDocument();
    expect(within(lens).getByText(t('compatibility.mini.lockBody', { lens: '상사' }))).toBeInTheDocument();
    TOC.boss.forEach((x) => expect(within(lens).getByText(`· ${x}`)).toBeInTheDocument());
    expect(within(lens).getByRole('button', { name: MINI_CTA })).toBeInTheDocument();
    // 상세 궁합 잠금 카드는 지금처럼 사주 궁합 리포트 가격을 보여 준다
    const full = await sectionOf('잘 맞는 점');
    expect(within(full).getByRole('group', { name: t('paywall.factLabelCompat') })).toBeInTheDocument();
    expect(within(full).getByRole('button', { name: t('paywall.cta', { price: '5,900원' }) })).toBeInTheDocument();
  });

  it('궁합 핵심 잠금 카드를 누르면 미니 궁합이 기본 선택인 결제 시트가 열리고, 시트 설명이 고른 상품에 맞춰 바뀐다', async () => {
    renderPage();
    await userEvent.click(within(await sectionOf('궁합 핵심')).getByRole('button', { name: MINI_CTA }));
    const dialog = await sheet();
    expect(dialog).toHaveAccessibleName(t('compatibility.mini.sheetTitle'));
    // 소제목은 서버가 내려 준 이 관계 유형(상사)의 섹션 제목 네 개다 — 고정 문구가 아니다
    expect(within(dialog).getByText(TOC.boss.slice(0, 4).join(' · '))).toBeInTheDocument();
    expect(within(dialog).queryByText(t('compatibility.mini.sheetSubtitle'))).toBeNull();
    expect(within(dialog).getByText(t('compatibility.mini.benefitHere'))).toBeInTheDocument();
    expect(within(dialog).queryByText(t('paywall.benefitRevisit'))).toBeNull();
    expect(within(dialog).getByRole('button', { name: t('paywall.payButton', { price: '990원' }) })).toBeInTheDocument();
    // 사주 궁합 리포트로 바꿔 고르면 그 상품의 설명으로 바뀐다
    await userEvent.click(within(dialog).getByRole('radio', { name: /사주 궁합 리포트/ }));
    expect(within(dialog).getByText(t('compatibility.sheetSubtitleFull'))).toBeInTheDocument();
    expect(within(dialog).queryByText(t('compatibility.mini.benefitHere'))).toBeNull();
    expect(within(dialog).getByText(t('paywall.benefitRevisit'))).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: t('paywall.payButton', { price: '5,900원' }) })).toBeInTheDocument();
  });

  it('상세 궁합 잠금 카드를 누르면 지금처럼 사주 궁합 리포트가 기본 선택이고 미니 궁합은 목록에 없다', async () => {
    renderPage();
    await userEvent.click(within(await sectionOf('잘 맞는 점')).getByRole('button', { name: t('paywall.cta', { price: '5,900원' }) }));
    const dialog = await sheet();
    expect(within(dialog).getByText(t('compatibility.sheetSubtitleFull'))).toBeInTheDocument();
    expect(within(dialog).queryByText(MINI.name)).toBeNull();
    expect(within(dialog).getByRole('button', { name: t('paywall.payButton', { price: '5,900원' }) })).toBeInTheDocument();
  });

  it('최애·캐릭터 유형은 결제 시트의 소제목이 서버 목차의 섹션 제목과 같다', async () => {
    m.compatibility.mockResolvedValue(allLocked('fan'));
    renderPage('/compatibility?a=p1&b=p2&lens=fan');
    const lens = await sectionOf('궁합 핵심');
    expect(within(lens).getByText(t('compatibility.mini.lockBody', { lens: '최애·캐릭터' }))).toBeInTheDocument();
    await userEvent.click(within(lens).getByRole('button', { name: MINI_CTA }));
    const dialog = await sheet();
    expect(within(dialog).getByText(TOC.fan.slice(0, 4).join(' · '))).toBeInTheDocument();
    expect(within(dialog).queryByText(t('compatibility.mini.sheetSubtitle'))).toBeNull();
    // 서버 목차를 쓰지 못할 때의 문구도 서버 목차와 같은 말이다
    expect(t('compatibility.mini.sheetSubtitleFan')).toBe(TOC.fan.slice(0, 4).join(' · '));
  });

  it('목차가 다섯 줄 미만인 옛 응답에서는 결제 시트의 소제목을 고정 문구로 대신한다', async () => {
    m.compatibility.mockResolvedValue(compat('boss', [summary, { ...lockedLens('boss'), toc: undefined }, lockedFull('strengths', '잘 맞는 점')]));
    renderPage();
    await userEvent.click(within(await sectionOf('궁합 핵심')).getByRole('button', { name: MINI_CTA }));
    expect(within(await sheet()).getByText(t('compatibility.mini.sheetSubtitle'))).toBeInTheDocument();
  });

  it('살 수 있을 때는 큰 잠금 카드가 상품마다 한 장씩 두 장이고, 한 줄 잠금 카드에는 목차를 붙이지 않는다', async () => {
    renderPage();
    await sectionOf('궁합 핵심');
    expect(screen.getAllByText(t('paywall.lockTitle'))).toHaveLength(2);
    const cautions = await sectionOf('함께 조심할 점');
    expect(within(cautions).queryByText(t('paywall.lockTitle'))).toBeNull();
    expect(within(cautions).queryByText(`· ${FULL_TOC.cautions![0]}`)).toBeNull();
  });

  it('궁합 1회권이 있으면 궁합 핵심 잠금 카드를 눌러도 결제 시트가 아니라 1회권 확인 시트가 열린다', async () => {
    m.wallet.mockResolvedValue(wallet(['ticket:compatibility:o1']));
    renderPage();
    await userEvent.click(within(await sectionOf('궁합 핵심')).getByRole('button', { name: MINI_CTA }));
    const dialog = await sheet();
    expect(within(dialog).getByRole('button', { name: '1회권 1장 쓰기' })).toBeInTheDocument();
    // 문구는 ko.json 에서 오고, 가진 장수와 두 사람의 이름이 채워진다
    expect(dialog).toHaveAccessibleName(t('compatibility.ticket.title'));
    expect(within(dialog).getByText(/궁합 1회권 1장을 가지고 있어요\. 서윤 × 지훈 궁합에 1장을 쓰면/)).toBeInTheDocument();
    expect(dialog).not.toHaveAccessibleName(t('compatibility.mini.sheetTitle'));
    expect(screen.queryByRole('button', { name: /결제하기/ })).toBeNull();
  });
});

describe('궁합 화면 — 웹 결제창이 연결되지 않아 미니 궁합을 살 수 없을 때', () => {
  beforeEach(() => {
    m.products.mockResolvedValue([{ ...MINI, webCheckout: false }, { ...COMPAT, webCheckout: true }]);
  });

  it('미니 궁합을 권하는 버튼·문구·가격이 없고, 궁합 핵심 잠금 카드는 사주 궁합 리포트 5,900원으로 안내한다', async () => {
    renderPage();
    const lens = await sectionOf('궁합 핵심');
    expect(await within(lens).findByRole('button', { name: COMPAT_CTA })).toBeInTheDocument();
    expect(within(lens).getByText(t('compatibility.mini.lockBodyFull'))).toBeInTheDocument();
    // 사실 한 줄과 목차는 그대로 보인다(빈 자리가 생기지 않는다)
    expect(within(lens).getByRole('group', { name: t('paywall.factLabelCompat') })).toBeInTheDocument();
    TOC.boss.forEach((x) => expect(within(lens).getByText(`· ${x}`)).toBeInTheDocument());
    expect(screen.queryByText(/관계별 미니 궁합/)).toBeNull();
    expect(screen.queryByText(/990원/)).toBeNull();
    expect(screen.queryByText(t('compatibility.mini.lockBody', { lens: '상사' }))).toBeNull();
  });

  it('같은 상품을 권하는 큰 잠금 카드는 궁합 핵심 한 장뿐이고, 나머지 잠긴 섹션은 사실 한 줄과 목차를 남긴 한 줄 잠금 카드다', async () => {
    m.compatibility.mockResolvedValue(compat('boss', [summary, lockedLens('boss'), lockedFull('strengths', '잘 맞는 점'), lockedFull('cautions', '함께 조심할 점'), lockedFull('advice', '관계 조언')]));
    renderPage();
    const lens = await sectionOf('궁합 핵심');
    expect(await within(lens).findByRole('button', { name: COMPAT_CTA })).toBeInTheDocument();
    expect(screen.getAllByText(t('paywall.lockTitle'))).toHaveLength(1);
    // 풀이 섹션 안에서 가격이 적힌 버튼은 궁합 핵심의 한 개뿐이다(PC 오른쪽의 리포트 안내 카드는 섹션 밖이다)
    expect([...document.querySelectorAll('section[id^="sec-"] button')].filter((b) => /5,900원/.test(b.textContent ?? ''))).toHaveLength(1);
    for (const [title, key] of [['잘 맞는 점', 'strengths'], ['함께 조심할 점', 'cautions'], ['관계 조언', 'advice']] as const) {
      const card = await sectionOf(title);
      expect(within(card).queryByText(t('paywall.lockTitle'))).toBeNull();
      expect(within(card).getByRole('group', { name: t('paywall.factLabelCompat') })).toBeInTheDocument();
      FULL_TOC[key]!.forEach((x) => expect(within(card).getByText(`· ${x}`)).toBeInTheDocument());
      // 한 줄 잠금 카드의 버튼도 같은 결제 흐름을 연다
      expect(within(card).getByRole('button', { name: t('paywall.ctaNoPrice') })).toBeInTheDocument();
    }
    await userEvent.click(within(await sectionOf('잘 맞는 점')).getByRole('button', { name: t('paywall.ctaNoPrice') }));
    expect(within(await sheet()).getByRole('button', { name: t('paywall.payButton', { price: '5,900원' }) })).toBeInTheDocument();
  });

  it('궁합 핵심 잠금 카드를 누르면 사주 궁합 리포트가 기본 선택인 결제 시트가 열리고 미니 궁합은 어디에도 없다', async () => {
    renderPage();
    await userEvent.click(await within(await sectionOf('궁합 핵심')).findByRole('button', { name: COMPAT_CTA }));
    const dialog = await sheet();
    expect(within(dialog).getByText(t('compatibility.sheetSubtitleFull'))).toBeInTheDocument();
    expect(within(dialog).getByText(t('paywall.benefitRevisit'))).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: t('paywall.payButton', { price: '5,900원' }) })).toBeInTheDocument();
    expect(within(dialog).queryByText(/관계별 미니 궁합/)).toBeNull();
    expect(within(dialog).queryByText(t('compatibility.mini.sheetSubtitle'))).toBeNull();
    expect(within(dialog).queryByText(t('compatibility.mini.benefitHere'))).toBeNull();
    expect(within(dialog).queryByText(/990원/)).toBeNull();
  });

  it('궁합 1회권이 있으면 1회권 확인 시트가 열린다', async () => {
    m.wallet.mockResolvedValue(wallet(['ticket:compatibility:o1']));
    renderPage();
    await userEvent.click(await within(await sectionOf('궁합 핵심')).findByRole('button', { name: COMPAT_CTA }));
    expect(within(await sheet()).getByRole('button', { name: '1회권 1장 쓰기' })).toBeInTheDocument();
  });
});

describe('궁합 화면 — 이미 가진 사용자', () => {
  it('미니 궁합만 가진 사용자는 궁합 핵심이 열려 있고, 상세 궁합 잠금 카드는 사주 궁합 리포트만 권한다', async () => {
    m.products.mockResolvedValue([{ ...MINI, webCheckout: false }, COMPAT]);
    m.compatibility.mockResolvedValue(compat('boss', [summary, openSection('lens', '상사 궁합 핵심'), openSection('lensTalk', '말하고 듣는 방식'), lockedFull('strengths', '잘 맞는 점')]));
    renderPage();
    expect(await screen.findByText('상사 궁합 핵심 본문이에요.')).toBeInTheDocument();
    expect(screen.getByText('말하고 듣는 방식 본문이에요.')).toBeInTheDocument();
    expect(within(await sectionOf('잘 맞는 점')).getByRole('button', { name: t('paywall.cta', { price: '5,900원' }) })).toBeInTheDocument();
    expect(screen.queryByText(/990원/)).toBeNull();
    expect(screen.queryByText(t('compatibility.mini.lockBodyFull'))).toBeNull();
  });

  it('사주 궁합 리포트를 가진 사용자는 잠금 카드·결제 버튼 없이 모든 섹션과 리포트 열기 카드가 보인다', async () => {
    m.products.mockResolvedValue([MINI, { ...COMPAT, purchasable: false }]);
    m.compatibility.mockResolvedValue(compat('boss', [summary, openSection('lens', '상사 궁합 핵심'), openSection('strengths', '잘 맞는 점'), openSection('cautions', '함께 조심할 점')], false));
    renderPage();
    expect(await screen.findByText('잘 맞는 점 본문이에요.')).toBeInTheDocument();
    expect(screen.getByText('궁합 리포트 전체')).toBeInTheDocument();
    expect(screen.queryByLabelText(t('a11y.lockedSection'))).toBeNull();
    expect(screen.queryByText(t('paywall.lockTitle'))).toBeNull();
    expect(screen.queryByText(/990원|5,900원/)).toBeNull();
    expect(screen.queryByRole('group', { name: t('paywall.factLabelCompat') })).toBeNull();
  });
});
