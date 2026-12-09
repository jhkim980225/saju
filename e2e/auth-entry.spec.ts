/**
 * 가입·로그인 화면 — 소셜 로그인이 켜져 있으면 소셜 버튼을 먼저 보여 주고 이메일 칸은 접어 둔다.
 * 로컬 E2E 서버에는 소셜 키가 없으므로 /config 응답만 바꿔 네이버가 켜진 운영 상태를 흉내 낸다(버튼은 누르지 않는다).
 */
import { expect, test } from './support/fixtures';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/config', async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    await route.fulfill({ response: res, json: { ...body, socialLogin: { kakao: false, naver: true, google: false, apple: false } } });
  });
});

test('가입 화면: 네이버 버튼과 동의 안내가 먼저 보이고, 이메일 가입은 버튼을 눌러야 열린다', async ({ page }) => {
  await page.goto('/signup');
  await expect(page.getByRole('button', { name: '네이버로 계속하기' })).toBeVisible();
  await expect(page.getByText('소셜 계정으로 처음 계속하면 바로 가입되며,')).toBeVisible();
  // 키가 없는 제공자 버튼은 그리지 않는다
  await expect(page.getByRole('button', { name: '카카오로 계속하기' })).toHaveCount(0);
  await expect(page.getByLabel('이메일')).toHaveCount(0);

  await page.getByRole('button', { name: '이메일로 가입하기' }).click();
  await expect(page.getByLabel('이메일')).toBeFocused();
  await expect(page.getByLabel('비밀번호 확인')).toBeVisible();
  await expect(page.getByRole('button', { name: '가입하고 계속하기' })).toBeDisabled();
  await expect(page.getByRole('button', { name: '이메일로 가입하기' })).toHaveCount(0);
});

test('로그인 화면: 이메일로 로그인 버튼을 누르면 이메일·비밀번호 칸이 열린다', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: '네이버로 계속하기' })).toBeVisible();
  await page.getByRole('button', { name: '이메일로 로그인' }).click();
  await expect(page.getByLabel('이메일')).toBeFocused();
  await expect(page.getByLabel('비밀번호', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '비밀번호를 잊으셨나요?' })).toBeVisible();
});
