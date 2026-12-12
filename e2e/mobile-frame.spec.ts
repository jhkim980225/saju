/**
 * 모바일 화면 틀 — PC 에서도 서비스 화면은 가운데 480px 틀 안의 모바일 배치이고, 화면에 고정한 하단 탭·시트도 틀 안에 그린다.
 * 관리자 화면만 틀을 푼다(admin.spec.ts). docs/decisions/2026-12-mobile-frame.md
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './support/fixtures';

const FRAME_W = 480;

async function frameBox(page: Page) {
  const box = (await page.locator('#root').boundingBox())!;
  const vw = page.viewportSize()!.width;
  // 틀 폭은 화면 폭과 480px 가운데 작은 쪽이고, 가운데에 놓인다
  expect(Math.round(box.width)).toBe(Math.min(vw, FRAME_W));
  expect(Math.abs(box.x - (vw - box.width) / 2)).toBeLessThanOrEqual(1);
  return box;
}

async function expectInsideFrame(page: Page, el: Locator) {
  const frame = await frameBox(page);
  const box = (await el.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(frame.x - 1);
  expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width + 1);
}

test('오늘 화면은 틀 안에 그리고, 하단 탭도 틀 폭 안에 고정한다', async ({ page }) => {
  await page.goto('/today');
  await expect(page.locator('html')).not.toHaveAttribute('data-layout');
  const nav = page.getByRole('navigation', { name: '주요 메뉴' });
  await expect(nav).toBeVisible();
  await expectInsideFrame(page, nav);
  // 화면이 가로로 넘치지 않는다
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test('사주 입력의 하단 버튼 막대와 바텀시트는 틀 폭 안에 그린다', async ({ page }) => {
  await page.goto('/tojeong');
  await page.getByRole('textbox', { name: '생년월일' }).fill('19900515');
  await page.getByRole('button', { name: '토정비결 보기' }).click();
  await expect(page.getByText('163괘', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '공유', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: /링크 복사/ })).toBeVisible();
  await expectInsideFrame(page, sheet);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await page.goto('/input');
  const submit = page.locator('button[form="birth-form"]');
  await expect(submit).toBeVisible();
  const bar = page.locator('.fixed').filter({ has: submit });
  await expectInsideFrame(page, bar);
  await expectInsideFrame(page, submit);
});
