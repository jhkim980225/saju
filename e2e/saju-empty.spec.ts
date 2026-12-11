/**
 * 저장한 사주가 없을 때 — 내 사주 탭과 보관함의 버튼이 빈 안내 화면을 거치지 않고 바로 사주 입력으로 간다.
 */
import { expect, test } from './support/fixtures';

test('사주가 없으면 내 사주 탭은 바로 사주 입력 화면으로 간다', async ({ page }) => {
  await page.goto('/today');
  await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('link', { name: '내 사주' }).click();
  await expect(page).toHaveURL(/\/profiles\/new\?save=1&relation=self&next=\/saju/);
  await expect(page.getByRole('heading', { name: '사주 추가하기' })).toBeVisible();
  // 뒤로 가면 내 사주(빈 화면)가 아니라 그 전 화면으로
  await page.getByRole('button', { name: '뒤로' }).first().click();
  await expect(page).toHaveURL(/\/today$/);
});

test('보관함이 비어 있고 사주도 없으면 버튼이 사주 입력으로 바로 간다', async ({ page }) => {
  await page.goto('/my/reports');
  await page.getByRole('button', { name: '내 사주 입력하기' }).click();
  await expect(page).toHaveURL(/\/profiles\/new\?save=1&relation=self&next=\/saju/);
});
