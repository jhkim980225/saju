/**
 * 신년운세 선물하기(docs/features/gift.md) — 산 사람: 신년운세 화면 → 선물하기 시트 → 목업 결제 → 결제 완료 화면의 선물 링크.
 * 받는 사람(다른 브라우저, 로그인 없음): 링크 열기 → 주소에서 토큰이 빠짐 → 생년월일 입력 → 선물 받기 → 가입 안내 → 신년운세 전체.
 * 같은 링크를 다른 사람이 열면 '이미 받은 선물', 산 사람의 마이에는 '받음'.
 */
import { createProfileViaApi, expect, fillBirthForm, injectSession, signupViaApi, test } from './support/fixtures';

test('신년운세 선물: 결제 → 링크 → 게스트가 자기 사주로 받기 → 한 번만', async ({ page, api, browser }) => {
  const { tokens } = await signupViaApi(api, { nickname: '막내딸' });
  const me = await createProfileViaApi(api, tokens.accessToken, '나');
  await injectSession(page, tokens);

  // 산 사람 — 신년운세 화면의 선물하기
  await page.goto(`/yearly/${me.id}`);
  await page.getByRole('button', { name: /^선물하기 · 5,900원$/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('2027 신년운세 선물하기')).toBeVisible();
  await sheet.getByLabel('받는 분 호칭(선택)').fill('엄마');
  await sheet.getByLabel('메시지(선택)').fill('새해 복 많이 받으세요');
  await expect(sheet.getByLabel('보내는 사람 이름(선택)')).toHaveValue('막내딸');
  await sheet.getByRole('button', { name: '5,900원 결제하고 선물하기' }).click();

  // 결제 완료 — 산 사람에게는 지급하지 않고 선물 링크를 보여 준다
  await expect(page).toHaveURL(/\/payments\/success\?/);
  await expect(page.getByRole('heading', { name: '선물 결제가 끝났어요' })).toBeVisible();
  const linkBox = page.getByLabel('선물 링크');
  await expect(linkBox).toHaveValue(/\/gift\/[A-Za-z0-9_-]{43}$/);
  const link = await linkBox.inputValue();
  await page.getByRole('button', { name: '확인' }).click();
  await expect(page).toHaveURL(new RegExp(`/yearly/${me.id}\\?year=2027$`));
  // 산 사람의 신년운세는 여전히 잠겨 있다
  await expect(page.getByRole('button', { name: /2027 신년운세 전체 보기/ })).toBeVisible();

  // 받는 사람 — 로그인하지 않은 다른 브라우저
  const ctx = await browser.newContext();
  const friend = await ctx.newPage();
  await friend.goto(new URL(link).pathname);
  await expect(friend).toHaveURL(/\/gift$/);
  await expect(friend.getByRole('heading', { name: /2027 신년운세 선물이 도착했어요/ })).toBeVisible();
  await expect(friend.getByText('막내딸 님이 보냈어요')).toBeVisible();
  await expect(friend.getByText('새해 복 많이 받으세요')).toBeVisible();
  await friend.getByRole('button', { name: '내 생년월일 입력하기' }).click();
  await expect(friend).toHaveURL(/\/profiles\/new\?/);
  await fillBirthForm(friend, { name: '엄마', calendar: 'lunar', date: '19620308', time: null, gender: 'female' });
  await friend.getByRole('button', { name: '저장', exact: true }).click();
  await expect(friend).toHaveURL(/\/gift\?picked=new$/);
  await expect(friend.getByRole('radio', { name: /엄마/ })).toHaveAttribute('aria-checked', 'true');
  await friend.getByRole('button', { name: '선물 받기' }).click();
  await expect(friend.getByRole('heading', { name: '선물을 받았어요' })).toBeVisible();
  await expect(friend.getByText(/가입하지 않고 받았어요/)).toBeVisible();
  await friend.getByRole('button', { name: '2027 신년운세 보기' }).click();
  await expect(friend).toHaveURL(/\/yearly\/[\w-]+\?year=2027$/);
  await expect(friend.getByText('2027 신년운세 리포트')).toBeVisible();
  await ctx.close();

  // 같은 링크를 또 다른 사람이 열면 받을 수 없다
  const ctx2 = await browser.newContext();
  const stranger = await ctx2.newPage();
  await stranger.goto(new URL(link).pathname);
  await expect(stranger.getByRole('heading', { name: '이미 받은 선물이에요.' })).toBeVisible();
  await expect(stranger.getByText('새해 복 많이 받으세요')).toHaveCount(0);
  await ctx2.close();

  // 산 사람의 마이 — 보낸 선물 '받음'
  await page.goto('/my');
  const sent = page.locator('section', { has: page.getByRole('heading', { name: '보낸 선물' }) });
  await expect(sent).toBeVisible();
  await expect(sent.getByText('2027 신년운세 · 엄마께')).toBeVisible();
  await expect(sent.getByText('받음', { exact: true })).toBeVisible();
});

test('상점의 신년운세에도 선물하기가 있고, 로그인하지 않았으면 로그인으로 보낸 뒤 시트를 다시 연다', async ({ page }) => {
  await page.goto('/store');
  await page.getByRole('button', { name: '선물하기' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: '5,900원 결제하고 선물하기' }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fstore%3Fgift%3Dreport_newyear_2027&reason=purchase/);
});
