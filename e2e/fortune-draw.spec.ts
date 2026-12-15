/**
 * 첫 화면 '오늘의 운세 뽑기' — 사주가 있으면 점수·행운 세 칸 카드와 운세 더보기, 새로고침해도 같은 결과(하루 한 번),
 * 사주가 없으면 사주 입력 팝업이 열리고 넣으면 그 자리에서 결과, 움직임 줄이기
 */
import { BIRTH_ME, createProfileViaApi, expect, guestViaApi, injectSession, signupViaApi, test } from './support/fixtures';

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

// 마이에는 '저장한 사주 0'인데 기기에 남은 입력값으로 운세가 나오면 누구의 사주인지 알 수 없다 — 회원은 저장한 사주만 쓴다
test('로그인한 회원 — 기기에 입력값이 남아 있어도 저장한 사주가 없으면 팝업을 열고, 넣으면 내 사주로 저장된다', async ({ page, api }) => {
  const { tokens } = await signupViaApi(api, { nickname: '서윤' });
  await injectSession(page, tokens);
  // 가입 전에 이 기기에서 다른 생년월일을 넣어 둔 상태
  await page.addInitScript((birth) => {
    if (window.sessionStorage.getItem('e2e.draftInjected')) return;
    window.localStorage.setItem('yd.birthDraft', JSON.stringify({ form: { name: '하준' }, dto: { ...birth, year: 1990, month: 5, day: 1, gender: 'male' } }));
    window.sessionStorage.setItem('e2e.draftInjected', '1');
  }, BIRTH_ME);

  // 마이: 저장한 사주 0, 나(본인) 자리가 보인다
  await page.goto('/my');
  await expect(page.getByRole('heading', { name: '저장한 사주 (0)' })).toBeVisible();
  await expect(page.getByText('나(본인)')).toBeVisible();
  await expect(page.getByRole('link', { name: '등록하기' })).toHaveAttribute('href', /\/profiles\/new\?save=1&relation=self/);

  // 오늘의 운세: 기기 입력값으로 보여 주지 않는다
  await page.goto('/today');
  await expect(page.getByText('입력한 생년월일로 보고 있어요.')).toHaveCount(0);

  // 첫 화면: 카드가 '내 사주 풀이 보기'가 아니라 '내 사주 입력하기', 점통은 팝업
  await page.goto('/');
  const entry = page.getByRole('region', { name: '무료로 내 사주 보기' });
  await expect(entry.getByRole('link', { name: '내 사주 입력하기' })).toHaveAttribute('href', /\/profiles\/new/);
  const section = page.getByRole('region', { name: '오늘의 운세 뽑기' });
  await section.getByRole('button', { name: '점통을 흔들어 오늘의 운세 뽑기' }).click();
  const dialog = page.getByRole('dialog', { name: '내 사주 입력하기' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('이름').fill('서윤');
  await dialog.getByRole('radio', { name: '여성' }).click();
  await dialog.locator('#draw-birthDate').fill('19950314');
  await dialog.locator('#draw-birthTime').fill('14:30');
  await dialog.getByRole('button', { name: '오늘의 운세 보기' }).click();
  await expect(section.getByRole('article')).toContainText('서윤님의 오늘', { timeout: 15_000 });
  await expect(entry.getByRole('link', { name: '내 사주 풀이 보기' })).toHaveAttribute('href', '/saju');

  // 방금 넣은 사주가 계정에 저장됐다
  await page.goto('/my');
  await expect(page.getByRole('heading', { name: '저장한 사주 (1)' })).toBeVisible();
  await expect(page.getByText('나(본인)', { exact: true })).toHaveCount(0);
});

// 결과를 먼저 보고 로그인한 사람이 같은 생년월일을 다시 넣지 않게 — 저장한 사주가 없는 계정이면 로그인할 때 내 사주로 저장한다
test('로그인 전 이 기기에서 넣은 생년월일은 로그인할 때 내 사주로 저장되고, 로그아웃하면 기기에서 지워진다', async ({ page, api }) => {
  const { email, password } = await signupViaApi(api, { nickname: '하준' });
  await page.goto('/');
  const section = page.getByRole('region', { name: '오늘의 운세 뽑기' });
  await section.getByRole('button', { name: '점통을 흔들어 오늘의 운세 뽑기' }).click();
  const dialog = page.getByRole('dialog', { name: '내 사주 입력하기' });
  await dialog.getByLabel('이름').fill('하준');
  await dialog.getByRole('radio', { name: '남성' }).click();
  await dialog.locator('#draw-birthDate').fill('19900501');
  await dialog.getByRole('button', { name: '시간을 몰라요' }).click();
  await dialog.getByRole('button', { name: '오늘의 운세 보기' }).click();
  await expect(section.getByRole('article')).toContainText('하준님의 오늘', { timeout: 15_000 });

  await page.goto('/login');
  const emailButton = page.getByRole('button', { name: '이메일로 로그인' });
  if (await emailButton.isVisible().catch(() => false)) await emailButton.click();
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호', { exact: true }).fill(password);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);

  await page.goto('/my');
  await expect(page.getByRole('heading', { name: '저장한 사주 (1)' })).toBeVisible();
  await expect(page.getByRole('link', { name: /하준/ }).first()).toBeVisible();

  // 로그아웃하면 이 기기의 입력값과 오늘 뽑은 운세가 지워져 다음 사람에게 보이지 않는다
  await page.getByRole('navigation', { name: '내 활동' }).getByRole('link', { name: '설정' }).click();
  await page.getByRole('button', { name: '로그아웃' }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(() => [window.localStorage.getItem('yd.birthDraft'), window.localStorage.getItem('yd.fortuneDraw')])).toEqual([null, null]);
  await expect(section.getByRole('article')).toHaveCount(0);
  await expect(section).toContainText('생년월일을 넣으면 내 사주로 본 오늘의 운세를 뽑을 수 있어요');
});
