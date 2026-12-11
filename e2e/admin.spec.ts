/**
 * 운영 통계(/admin) — 관리자 계정만 통계를 본다. 일반 회원에게는 로그인 안내만 보인다.
 * 로컬 E2E 서버의 회원은 role 이 user 라서, 관리자 화면은 세션의 role 과 /admin/stats 응답만 바꿔 본다.
 * 서버 쪽 규칙(관리자 확인, 날짜별 집계, 이메일 미포함)은 apps/api/test/admin-stats.test.ts 가 검증한다.
 */
import { expect, injectSession, signupViaApi, test } from './support/fixtures';

const kst = (offsetDays: number) => new Date(Date.now() + 9 * 3_600_000 - offsetDays * 86_400_000).toISOString().slice(0, 10);
const day = (i: number, over: Record<string, number> = {}) => ({
  date: kst(6 - i),
  newUsers: 10 + i,
  signups: i,
  withdrawals: 0,
  paidCount: i % 3,
  revenue: (i % 3) * 3900,
  refundCount: 0,
  refundAmount: 0,
  tarot: 5,
  chatAnswers: 8,
  dreams: 1,
  reports: 1,
  aiCalls: 12,
  aiCostKrw: 40,
  serverErrors: 0,
  ...over,
});
const STATS = {
  generatedAt: Date.now(),
  days: 7,
  totals: { members: 42, guests: 300, paidOrders: 9, revenue: 35100, refundedOrders: 1 },
  daily: Array.from({ length: 7 }, (_, i) => day(i, i === 6 ? { revenue: 9900, paidCount: 1, signups: 3 } : {})),
  products: [{ productId: 'chat_pack_10', name: 'AI 상담 질문권 10회', count: 4, revenue: 15600 }],
  signupsByProvider: [{ provider: 'kakao', label: '카카오', count: 5 }],
  recentOrders: [{ id: 'order-1', name: '평생 사주분석서', amount: 9900, status: 'paid', provider: 'groble', providerLabel: '웹(그로블)', createdAt: Date.now(), paidAt: Date.now() }],
};

test('일반 회원은 운영 통계를 볼 수 없다', async ({ page, api }) => {
  const { tokens } = await signupViaApi(api);
  await injectSession(page, tokens);
  await page.goto('/admin');
  await expect(page.getByText('관리자만 볼 수 있어요')).toBeVisible();
  await expect(page.getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/login?next=/admin');
});

test('관리자는 오늘·기간 합계·누적·상품별 판매·최근 주문을 본다', async ({ page, api }) => {
  const { tokens } = await signupViaApi(api);
  await injectSession(page, { ...tokens, user: { ...tokens.user, role: 'admin' } });
  const asked: string[] = [];
  await page.route('**/api/v1/admin/stats*', async (route) => {
    const days = Number(new URL(route.request().url()).searchParams.get('days'));
    asked.push(String(days));
    await route.fulfill({ json: { ...STATS, days, daily: days === 7 ? STATS.daily : Array.from({ length: days }, (_, i) => ({ ...day(0), date: kst(days - 1 - i) })) } });
  });

  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: /오늘/ })).toBeVisible();
  const today = page.getByRole('region', { name: '오늘' });
  await expect(today.getByText('9,900원')).toBeVisible();
  await expect(today.getByText('3명')).toBeVisible();
  await expect(page.getByRole('region', { name: '누적' }).getByText('42명')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'AI 상담 질문권 10회' })).toBeVisible();
  await expect(page.getByRole('cell', { name: '평생 사주분석서' })).toBeVisible();
  await expect(page.getByRole('img', { name: /9,900원/ }).first()).toBeAttached();
  await page.screenshot({ path: 'test-results/admin-7d.png', fullPage: true });

  await page.getByText('30일', { exact: true }).click();
  await expect(page.getByRole('heading', { name: '최근 30일 합계' })).toBeVisible();
  expect(asked).toEqual(['7', '30']);
});
