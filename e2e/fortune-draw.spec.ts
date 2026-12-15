/**
 * 첫 화면 '오늘의 운세 뽑기' — 사주가 있으면 점수·행운 세 칸 카드와 운세 더보기, 새로고침해도 같은 결과(하루 한 번),
 * 사주가 없으면 사주 입력 팝업이 열리고 넣으면 그 자리에서 결과, 움직임 줄이기
 */
import { BIRTH_ME, createProfileViaApi, expect, guestViaApi, injectSession, test } from './support/fixtures';

test('사주 없이 — 안내가 보이고, 누르면 사주 입력 팝업이 열리며, 넣으면 그 자리에서 오늘의 운세가 펼쳐진다', async ({ page }) => {
  await page.goto('/');
  const section = page.getByRole('region', { name: '오늘의 운세 뽑기' });
  await expect(section).toContainText('생년월일을 넣으면 내 사주로 본 오늘의 운세를 뽑을 수 있어요');
  const button = section.getByRole('button', { name: '점통을 흔들어 오늘의 운세 뽑기' });
  await expect(button).toBeVisible();
  await button.click();
  const dialog = page.getByRole('dialog', { name: '내 사주 입력하기' });
  await expect(dialog).toBeVisible();
  await expect(section.getByRole('article')).toHaveCount(0);
  await dialog.getByLabel('이름').fill('하준');
  await dialog.getByRole('radio', { name: '남성' }).click();
  await dialog.locator('#draw-birthDate').fill('19900501');
  await dialog.getByRole('button', { name: '시간을 몰라요' }).click();
  await dialog.getByRole('button', { name: '오늘의 운세 보기' }).click();
  await expect(dialog).toHaveCount(0);
  // 화면을 옮기지 않고 첫 화면에서 결과를 보여 준다
  await expect(page).toHaveURL(/\/$/);
  const card = section.getByRole('article');
  await expect(card).toContainText('하준님의 오늘', { timeout: 10_000 });
  await expect(card.getByTestId('draw-score')).toHaveText(/^\d{1,3}\s*\/ 100$/);
  await expect(card.getByRole('link', { name: '운세 더보기' })).toBeVisible();

  // 아래 '무료로 내 사주 보기' 카드는 다시 입력받지 않고 바로 풀이로 보낸다
  const entry = page.getByRole('region', { name: '무료로 내 사주 보기' });
  await expect(entry.getByRole('button', { name: '내 사주 입력하기' })).toHaveCount(0);
  await expect(entry.getByRole('button', { name: '다른 생년월일로 보기' })).toBeVisible();
  await entry.getByRole('link', { name: '내 사주 풀이 보기' }).click();
  await expect(page).toHaveURL(/\/result$/);
  await expect(page.getByRole('heading', { name: '하준님의 사주' })).toBeVisible();
});

test('저장한 사주가 있으면 점수·등급·행운 세 칸, 새로고침해도 같은 결과, 운세 더보기', async ({ page, request }) => {
  const tokens = await guestViaApi(request);
  await createProfileViaApi(request, tokens.accessToken, '서윤', BIRTH_ME);
  await injectSession(page, tokens);
  await page.goto('/');
  const section = page.getByRole('region', { name: '오늘의 운세 뽑기' });
  await expect(section.getByText(/생년월일을 넣으면/)).toHaveCount(0);
  await section.getByRole('button', { name: '점통을 흔들어 오늘의 운세 뽑기' }).click();
  const card = section.getByRole('article');
  await expect(card).toContainText('서윤님의 오늘', { timeout: 10_000 });
  await expect(card).toContainText(/오늘의 일진 [가-힣]{2}\([一-鿿]{2}\)일/);
  await expect(card.getByTestId('draw-score')).toHaveText(/^\d{1,3}\s*\/ 100$/);
  for (const label of ['행운의 숫자', '행운의 색', '행운의 물건']) await expect(card.getByText(label)).toBeVisible();
  await expect(card.getByRole('button', { name: '공유하기' })).toBeVisible();
  const text = await card.innerText();
  const headline = (await card.locator('p.font-serif.text-\\[18px\\]').innerText()).trim();

  await page.reload();
  await expect(section.getByRole('article')).toBeVisible();
  expect(await section.getByRole('article').innerText()).toBe(text);
  await expect(section.getByRole('button', { name: '점통을 흔들어 오늘 뽑은 운세 다시 보기' })).toBeVisible();

  await section.getByRole('link', { name: '운세 더보기' }).click();
  await expect(page).toHaveURL(/\/today$/);
  // 오늘의 운세 화면과 같은 응답 — 새 사주 사실을 만들지 않는다
  await expect(page.getByText(headline).first()).toBeVisible();
});

test.describe('움직임 줄이기', () => {
  test.use({ reducedMotion: 'reduce' });
  test('애니메이션 없이 바로 결과', async ({ page, request }) => {
    const tokens = await guestViaApi(request);
    await createProfileViaApi(request, tokens.accessToken, '서윤', BIRTH_ME);
    await injectSession(page, tokens);
    await page.goto('/');
    const section = page.getByRole('region', { name: '오늘의 운세 뽑기' });
    await section.getByRole('button', { name: '점통을 흔들어 오늘의 운세 뽑기' }).click();
    await expect(section.getByRole('article')).toBeVisible({ timeout: 3_000 });
    await expect(section.locator('[data-phase="open"]')).toHaveCount(1);
    expect(await section.locator('.animate-draw-shake, .animate-draw-rise').count()).toBe(0);
    await expect(section.locator('[aria-live="polite"]')).toContainText('오늘의 점수');
  });
});
