/**
 * 생년월일 달력 — 숫자 입력 칸 옆 달력 버튼으로 연도·월을 고르고 날짜를 누르면 칸에 들어간다.
 */
import { expect, test } from './support/fixtures';

test('달력에서 연도·월을 고르고 날짜를 누르면 생년월일 칸에 들어간다', async ({ page }) => {
  await page.goto('/input');
  await page.getByRole('button', { name: '달력에서 생년월일 고르기' }).first().click();
  const sheet = page.getByRole('dialog', { name: '생년월일 고르기 (양력)' });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel('태어난 해').selectOption('1998');
  await sheet.getByLabel('태어난 달').selectOption('2');
  // 1998년 2월은 28일까지
  await expect(sheet.getByRole('button', { name: '1998년 2월 28일' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: '1998년 2월 29일' })).toHaveCount(0);
  await page.screenshot({ path: `test-results/birth-picker-${test.info().project.name}.png` });
  await sheet.getByRole('button', { name: '1998년 2월 25일' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('#birthDate')).toHaveValue('1998.02.25');

  // 다시 열면 고른 달이 보이고, 음력은 1~30일만
  await page.getByRole('radiogroup', { name: '양력·음력' }).or(page.getByRole('radiogroup').filter({ hasText: '음력' })).first().getByRole('radio', { name: '음력' }).click();
  await page.getByRole('button', { name: '달력에서 생년월일 고르기' }).first().click();
  const lunar = page.getByRole('dialog', { name: '생년월일 고르기 (음력)' });
  await expect(lunar.getByLabel('태어난 해')).toHaveValue('1998');
  await expect(lunar.getByRole('button', { name: '1998년 2월 30일' })).toBeVisible();
  await expect(lunar.getByRole('button', { name: '1998년 2월 25일' })).toHaveAttribute('aria-pressed', 'true');
});
