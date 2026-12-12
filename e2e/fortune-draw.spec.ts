/**
 * 첫 화면 '오늘의 점괘 뽑기' — 점통을 누르면 점괘 카드가 펼쳐지고, 새로고침해도 같은 점괘(하루 한 번), 움직임 줄이기
 */
import { BIRTH_ME, createProfileViaApi, expect, guestViaApi, injectSession, test } from './support/fixtures';

test('사주 없이 — 누르기 → 일진 점괘 → 새로고침 후 같은 결과 → 입력 폼으로', async ({ page }, info) => {
  await page.goto('/');
  const section = page.getByRole('region', { name: '오늘의 점괘 뽑기' });
  const button = section.getByRole('button', { name: '점통을 흔들어 오늘의 점괘 뽑기' });
  await expect(button).toBeVisible();
  await button.click();

  const card = section.getByRole('article');
  await expect(card).toBeVisible({ timeout: 10_000 });
  await expect(card).toContainText(/오늘의 일진 [가-힣]{2}\([一-鿿]{2}\)일/);
  await expect(card).toContainText('달달사주 기준 문장이에요');
  const text = await card.innerText();
  if (info.project.name === 'mobile-chromium') await section.screenshot({ path: 'test-results/fortune-draw-general.png', animations: 'disabled' });

  await page.reload();
  await expect(section.getByRole('article')).toBeVisible();
  expect(await section.getByRole('article').innerText()).toBe(text);
  await expect(section.getByRole('button', { name: '점통을 흔들어 오늘 뽑은 점괘 다시 보기' })).toBeVisible();

  await section.getByRole('link', { name: /생년월일을 넣으면 내 사주에 맞춘 점괘를 볼 수 있어요/ }).click();
  await expect(page).toHaveURL(/#saju-form$/);
  await expect(page.getByRole('heading', { name: '무료로 내 사주 보기' })).toBeInViewport();
});

test('저장한 사주가 있으면 오늘의 운세 한 줄과 자세히 보기', async ({ page, request }, info) => {
  const tokens = await guestViaApi(request);
  await createProfileViaApi(request, tokens.accessToken, '서윤', BIRTH_ME);
  await injectSession(page, tokens);
  await page.goto('/');
  const section = page.getByRole('region', { name: '오늘의 점괘 뽑기' });
  await section.getByRole('button', { name: '점통을 흔들어 오늘의 점괘 뽑기' }).click();
  const card = section.getByRole('article');
  await expect(card).toContainText('서윤님의 오늘의 한 줄', { timeout: 10_000 });
  if (info.project.name === 'mobile-chromium') await section.screenshot({ path: 'test-results/fortune-draw-personal.png', animations: 'disabled' });
  const headline = (await card.locator('p.font-serif').innerText()).trim();

  await card.getByRole('link', { name: /오늘의 운세 자세히 보기/ }).click();
  await expect(page).toHaveURL(/\/today$/);
  // 오늘의 운세 화면의 한 줄과 같다 — 새 사주 사실을 만들지 않는다
  await expect(page.getByRole('heading', { level: 2, name: headline })).toBeVisible();
});

test.describe('움직임 줄이기', () => {
  test.use({ reducedMotion: 'reduce' });
  test('애니메이션 없이 바로 결과', async ({ page }) => {
    await page.goto('/');
    const section = page.getByRole('region', { name: '오늘의 점괘 뽑기' });
    await section.getByRole('button', { name: '점통을 흔들어 오늘의 점괘 뽑기' }).click();
    await expect(section.getByRole('article')).toBeVisible({ timeout: 1_500 });
    await expect(section.locator('[data-phase="open"]')).toHaveCount(1);
    expect(await section.locator('.animate-draw-shake, .animate-draw-rise').count()).toBe(0);
    await expect(section.locator('[aria-live="polite"]')).toContainText('오늘의 점괘');
  });
});
