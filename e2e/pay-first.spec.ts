/**
 * 사주 없이 먼저 결제하기(2026-12-15) — 저장한 사주가 없는 회원은 상점에서 사람 고르기 없이 바로 결제하고,
 * 결제한 뒤 사주를 저장하면 그 사주로 리포트가 열린다. 사주를 저장하기 전에는 마이·보관함·상점에 안내가 나온다.
 */
import { apiCall, buyViaApi, expect, fillBirthForm, injectSession, signupViaApi, test } from './support/fixtures';

test('사주가 없는 회원: 상점에서 바로 결제 → 완료 화면에서 사주 입력 → 저장하면 보관함에 리포트가 열린다', async ({ page, api }) => {
  const { tokens } = await signupViaApi(api);
  await injectSession(page, tokens);
  await page.goto('/store');

  const list = page.getByRole('region', { name: '상품', exact: true });
  await list.getByRole('radio', { name: /^재물·직업운 리포트/ }).click();
  await list.getByRole('button', { name: '재물·직업운 리포트 결제하기' }).click();
  // 사람을 고르는 창 없이 결제로 넘어간다
  await expect(page.getByRole('heading', { name: '결제가 완료됐어요' })).toBeVisible();
  await expect(page.getByText('이제 사주를 저장하면 리포트가 바로 열려요.', { exact: false })).toBeVisible();
  const before = await apiCall<{ productId: string; status: string; needsProfile?: boolean }[]>(api, 'GET', '/orders', { token: tokens.accessToken });
  expect(before).toEqual([expect.objectContaining({ productId: 'report_career_wealth', status: 'paid', needsProfile: true })]);

  await page.getByRole('button', { name: '내 사주 입력하기' }).click();
  await expect(page).toHaveURL(/\/profiles\/new\?save=1&relation=self&next=\/my\/reports$/);
  // 지금 저장하는 사주로 리포트가 열린다는 안내
  await expect(page.getByRole('note').filter({ hasText: '결제한 리포트가 이 사주로 열려요' })).toContainText('재물·직업운 리포트');
  await fillBirthForm(page, { name: '도윤', date: '19900501', time: '14:30', gender: 'male' });
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await page.getByRole('dialog', { name: '입력하신 내용이 맞나요?' }).getByRole('button', { name: '맞아요' }).click();

  // 보관함으로 돌아오고, 방금 저장한 사주로 리포트가 열려 있다
  // 사주 입력 화면의 주소도 'next=/my/reports' 로 끝나므로 경로로 확인한다
  await page.waitForURL((url) => url.pathname === '/my/reports');
  const after = await apiCall<{ productId: string; needsProfile?: boolean }[]>(api, 'GET', '/orders', { token: tokens.accessToken });
  expect(after).toEqual([expect.objectContaining({ productId: 'report_career_wealth', needsProfile: false })]);
  const profiles = await apiCall<{ id: string }[]>(api, 'GET', '/profiles', { token: tokens.accessToken });
  const keys = (await apiCall<{ entitlements: { key: string }[] }>(api, 'GET', '/wallet', { token: tokens.accessToken })).entitlements.map((e) => e.key);
  expect(keys).toEqual([`report:career_wealth:${profiles[0]!.id}`]);
  // 보관함에 리포트가 있고(안내 문구가 아닌 목록의 리포트), 사주를 정하라는 안내는 사라졌다
  await expect(page.getByRole('main').getByText('도윤', { exact: false }).first()).toBeVisible();
  await expect(page.getByRole('region', { name: '결제한 리포트를 열 사주를 정해 주세요' })).toHaveCount(0);
});

test('먼저 결제하고 사주를 아직 저장하지 않았으면 마이·보관함·상점에 사주 입력 안내가 나온다', async ({ page, api }) => {
  const { tokens } = await signupViaApi(api);
  await buyViaApi(api, tokens.accessToken, 'report_love');
  await injectSession(page, tokens);

  for (const path of ['/my', '/my/reports', '/store']) {
    await page.goto(path);
    const notice = page.getByRole('region', { name: '결제한 리포트를 열 사주를 정해 주세요' });
    await expect(notice).toContainText('연애·결혼운 리포트 결제가 끝났어요.');
    await expect(notice.getByRole('link', { name: '내 사주 입력하기' })).toHaveAttribute('href', '/profiles/new?save=1&relation=self&next=/my/reports');
  }
  // 같은 상품을 대상 없이 다시 결제하려 하면 안내하고 결제하지 않는다
  const list = page.getByRole('region', { name: '상품', exact: true });
  await list.getByRole('radio', { name: /^연애·결혼운 리포트/ }).click();
  await list.getByRole('button', { name: '연애·결혼운 리포트 결제하기' }).click();
  await expect(page.getByText('이미 결제한 리포트가 있어요. 사주를 저장하면 바로 열려요.')).toBeVisible();
  const orders = await apiCall<{ status: string }[]>(api, 'GET', '/orders', { token: tokens.accessToken });
  expect(orders.filter((o) => o.status === 'paid')).toHaveLength(1);
});
