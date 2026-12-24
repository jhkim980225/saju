/**
 * 신년운세(YearlyPage) — 평생 사주분석서를 가진 프로필(서버의 ownsLifetime)에게 결제 전에 겹치는 범위를 알리고 결제 시트 후보에서 패키지를 뺀다.
 * 값이 false 이거나 없는 응답(옛 서버)에서는 안내가 없고 후보가 신년운세·패키지 두 개 그대로다. 잠긴 분야 카드는 서버의 사실 한 줄을 보여 준다.
 */
import type { ProductDto, ProfileDto, YearlyFortuneDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '../../lib/copy';
import { useSession } from '../../lib/session';
import { YearlyPage } from '../YearlyPage';

const m = vi.hoisted(() => ({
  products: vi.fn<() => Promise<ProductDto[]>>(),
  profiles: vi.fn<() => Promise<ProfileDto[]>>(),
  yearly: vi.fn<(profileId: string, year: number) => Promise<YearlyFortuneDto>>(),
  purchase: vi.fn<(input: { product: ProductDto; profileId?: string; returnTo: string }) => Promise<void>>(),
}));

vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, api: { ...actual.api, products: m.products, profiles: m.profiles, yearly: m.yearly } };
});
vi.mock('../../hooks/usePurchase', () => ({ usePurchase: () => m.purchase }));

const product = (id: string, name: string, price: number, over: Partial<ProductDto> = {}): ProductDto => ({
  id,
  name,
  description: `${name} 설명`,
  type: 'one_time',
  price,
  credits: 0,
  grants: [],
  requiresProfile: true,
  requiresPartner: false,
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

const YEARLY = product('report_newyear_2027', '2027 신년운세', 5900, { grants: ['report:newyear:2027'] });
const BUNDLE = product('bundle_newyear_2027', '2027 신년 패키지', 12900, { grants: ['report:lifetime', 'report:newyear:2027'] });
const PROFILE = { id: 'p1', name: '민수', relation: 'self', isPrimary: true, zodiac: '용', birth: { year: 1988, month: 5, day: 3 } } as unknown as ProfileDto;
const LOCK_FACT = '2027년의 지지 미는 내 사주의 재성 자리와 같은 오행이에요.';
const NOTICE = t('yearly.overlapNotice', { year: 2027 });
const BUY = '2027 신년운세 전체 보기 · 5,900원';

/** 구매 전 응답 — 총운은 열려 있고 재물 분야와 3월 이후는 서버가 잠가서 내려 준다 */
const dto = (over: Partial<YearlyFortuneDto> = {}): YearlyFortuneDto =>
  ({
    year: 2027,
    yearPillar: { hanja: '丁未', hangul: '정미' },
    evaluation: { scores: { total: 72 } },
    headline: '배운 것을 성과로 옮기는 해',
    yearName: '붉은 양의 해',
    gradeLabel: '좋은 해',
    sections: [
      { key: 'total', title: '2027년 총운', summary: '한 해의 큰 흐름이에요.', paragraphs: ['총운 본문이에요.'] },
      { key: 'wealth', title: '재물운', summary: '', paragraphs: [LOCK_FACT], lockFact: LOCK_FACT, toc: ['재물 흐름이 좋은 달'], locked: true, unlockProductId: 'report_newyear_2027' },
    ],
    months: Array.from({ length: 12 }, (_, i) => ({ order: i + 1, label: `${((i + 1) % 12) + 1}월 임인`, ganzhi: '壬寅', score: i < 2 ? 70 : 0, summary: i < 2 ? '차분히 준비하는 달' : '', locked: i >= 2 })),
    locked: true,
    ...over,
  }) as unknown as YearlyFortuneDto;

function renderYearly() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(h(QueryClientProvider, { client: qc }, h(MemoryRouter, { initialEntries: ['/yearly/p1?year=2027'] }, h(Routes, null, h(Route, { path: '/yearly/:profileId', element: h(YearlyPage) })))));
}
/** '전체 보기' 버튼으로 결제 시트를 연다 */
async function openSheet() {
  await userEvent.setup().click(await screen.findByRole('button', { name: BUY }));
  return screen.findByRole('dialog');
}

beforeEach(() => {
  m.products.mockReset().mockResolvedValue([YEARLY, BUNDLE]);
  m.profiles.mockReset().mockResolvedValue([PROFILE]);
  m.yearly.mockReset().mockResolvedValue(dto());
  m.purchase.mockReset().mockResolvedValue(undefined);
  useSession.setState({ accessToken: 'token', refreshToken: 'refresh', user: null });
});
afterEach(() => {
  cleanup();
  useSession.setState({ accessToken: null, refreshToken: null, user: null });
});

describe('신년운세 — 평생 사주분석서를 가진 사람의 결제 전 안내', () => {
  it('ownsLifetime 이 true 이면 버튼 위와 결제 시트에 겹침 안내가 보이고 선택지는 신년운세 하나다', async () => {
    m.yearly.mockResolvedValue(dto({ ownsLifetime: true }));
    renderYearly();
    const button = await screen.findByRole('button', { name: BUY });
    // 잠긴 화면: 안내가 '전체 보기' 버튼 바로 앞에 있다
    const pageNote = screen.getByRole('note');
    expect(pageNote).toHaveTextContent(NOTICE);
    expect(pageNote.nextElementSibling).toBe(button);

    const sheet = await openSheet();
    expect(within(sheet).getByRole('note')).toHaveTextContent(NOTICE);
    const radios = await within(sheet).findAllByRole('radio');
    expect(radios).toHaveLength(1);
    expect(radios[0]).toHaveTextContent('2027 신년운세');
    expect(within(sheet).queryByRole('radio', { name: /신년 패키지/ })).not.toBeInTheDocument();
    // 구매를 막지 않는다 — 서버 가격 그대로 결제할 수 있다
    await userEvent.setup().click(within(sheet).getByRole('button', { name: '5,900원 결제하기' }));
    expect(m.purchase).toHaveBeenCalledTimes(1);
    expect(m.purchase.mock.calls[0]![0].product.id).toBe('report_newyear_2027');
    expect(m.purchase.mock.calls[0]![0].profileId).toBe('p1');
  });

  it.each([
    ['false 이면', { ownsLifetime: false }],
    ['칸이 없으면(옛 서버 응답)', {}],
  ])('ownsLifetime 이 %s 안내가 없고 신년운세·패키지 두 개가 지금 순서로 보인다', async (_label, over) => {
    m.yearly.mockResolvedValue(dto(over));
    renderYearly();
    await screen.findByRole('button', { name: BUY });
    expect(screen.queryByRole('note')).not.toBeInTheDocument();

    const sheet = await openSheet();
    expect(within(sheet).queryByRole('note')).not.toBeInTheDocument();
    const radios = await within(sheet).findAllByRole('radio');
    expect(radios).toHaveLength(2);
    expect(radios[0]).toHaveTextContent('2027 신년운세');
    expect(radios[1]).toHaveTextContent('2027 신년 패키지');
    expect(radios[0]).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByText(/평생 사주분석서를 가지고 계세요/)).not.toBeInTheDocument();
  });

  it('결제 시트 소제목은 새 구성 목록이고, 잠긴 분야 카드는 서버의 사실 한 줄을 보여 준다', async () => {
    renderYearly();
    await screen.findByRole('button', { name: BUY });
    const fact = screen.getByRole('group', { name: t('paywall.factLabel') });
    expect(fact).toHaveTextContent(LOCK_FACT);
    // 서버가 비운 값(잠긴 달의 점수·요약)을 화면이 채워 넣지 않는다
    expect(screen.getAllByLabelText('잠김')).toHaveLength(10);

    const sheet = await openSheet();
    expect(within(sheet).getByText(t('yearly.paywallSubtitle'))).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('A4 10쪽');
  });

  it('신년운세를 이미 연 사람에게는 결제 버튼과 겹침 안내가 없고 리포트 카드의 설명에 쪽수 표기가 없다', async () => {
    m.yearly.mockResolvedValue(
      dto({
        ownsLifetime: true,
        locked: false,
        sections: [{ key: 'total', title: '2027년 총운', summary: '', paragraphs: ['총운 본문이에요.'] }],
        months: Array.from({ length: 12 }, (_, i) => ({ order: i + 1, label: `${((i + 1) % 12) + 1}월 임인`, ganzhi: '壬寅', score: 70, summary: '차분히 준비하는 달', locked: false })),
      }),
    );
    renderYearly();
    expect(await screen.findByText(t('yearly.openReportBody'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /전체 보기/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('A4 10쪽');
  });
});

describe('신년운세 — 살 수 있는 후보가 없을 때', () => {
  it('분석서 보유자인데 신년운세 결제창이 연결되지 않았으면 빈 결제 시트 대신 안내 문구를 보여 준다', async () => {
    m.yearly.mockResolvedValue(dto({ ownsLifetime: true }));
    m.products.mockResolvedValue([{ ...YEARLY, webCheckout: false }, BUNDLE]);
    renderYearly();
    expect(await screen.findByText(t('store.payNone'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /전체 보기/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    // 잠긴 분야 카드의 버튼을 눌러도 빈 시트가 열리지 않는다
    await userEvent.setup().click(screen.getByRole('button', { name: t('paywall.ctaNoPrice') }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('신년운세 결제창만 연결되지 않았고 분석서가 없으면 가격 없는 버튼으로 시트를 열어 패키지를 살 수 있다', async () => {
    m.products.mockResolvedValue([{ ...YEARLY, webCheckout: false }, BUNDLE]);
    renderYearly();
    await userEvent.setup().click(await screen.findByRole('button', { name: '전체 보기' }));
    const sheet = await screen.findByRole('dialog');
    const radios = await within(sheet).findAllByRole('radio');
    expect(radios).toHaveLength(1);
    expect(radios[0]).toHaveTextContent('2027 신년 패키지');
    expect(within(sheet).getByRole('button', { name: '12,900원 결제하기' })).toBeEnabled();
  });
});
