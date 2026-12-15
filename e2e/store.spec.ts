/**
 * 상점 — 묶음 없이 한 목록에 진열한 상품에서 하나를 골라, 목록 아래 결제 버튼 하나('<고른 상품> 결제하기')로 결제한다.
 *  - 고르면 테두리·라디오가 바뀌고 설명이 펼쳐지며 버튼 문구가 고른 상품 이름으로 바뀐다 → 목업 결제 완료
 *  - 키보드: 고른 줄 하나에만 Tab 이 들어오고, 화살표·Home·End 로 옮기며 고른다 → Tab 으로 결제 버튼 → Enter 로 사람 고르기 창
 */
import { apiCall, createProfileViaApi, expect, injectSession, signupViaApi, test, walletViaApi } from './support/fixtures';

test('/store#credits 로 오면 첫 질문권이 골라져 있고, 30회를 고르면 버튼 문구가 바뀌며 그 상품으로 결제된다', async ({ page, api }) => {
  const { tokens } = await signupViaApi(api);
  const before = (await walletViaApi(api, tokens.accessToken)).credits;
  await injectSession(page, tokens);
  await page.goto('/store#credits');

  // 묶음 제목이 없고 목록과 결제 버튼이 하나씩이다
  const chat = page.getByRole('region', { name: '상품', exact: true });
  const group = chat.getByRole('radiogroup', { name: '상품 선택' });
  await expect(page.getByRole('radiogroup')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /결제하기$/ })).toHaveCount(1);
  for (const title of ['사주 리포트', '주제별 리포트', 'AI 상담 질문권']) await expect(page.getByRole('heading', { name: title, exact: true })).toHaveCount(0);
  const ten = group.getByRole('radio', { name: /^AI 상담 질문권 10회/ });
  const thirty = group.getByRole('radio', { name: /^AI 상담 질문권 30회/ });
  // 주소의 #credits 로 온 첫 질문권이 골라져 있고, 판매 근거가 없는 '인기' 배지는 보이지 않는다
  await expect(ten).toHaveAttribute('aria-checked', 'true');
  await expect(thirty).toHaveAttribute('aria-checked', 'false');
  await expect(thirty).not.toContainText('인기');
  await expect(chat.getByRole('button', { name: 'AI 상담 질문권 10회 결제하기' })).toBeVisible();
  // 고른 줄만 설명을 펼친다
  await expect(ten).toContainText('기한 없이 쓸 수 있어요');
  await expect(thirty).not.toContainText('기한 없이 쓸 수 있어요');

  await thirty.click();
  await expect(thirty).toHaveAttribute('aria-checked', 'true');
  await expect(ten).toHaveAttribute('aria-checked', 'false');
  await expect(thirty).toContainText('기한 없이 쓸 수 있어요');
  await expect(chat.getByRole('button', { name: 'AI 상담 질문권 10회 결제하기' })).toHaveCount(0);
  // 결제 전 약관 동의 문구가 버튼 바로 아래에 있다
  await expect(chat.getByRole('link', { name: /이용약관/ })).toBeVisible();
  await chat.getByRole('button', { name: 'AI 상담 질문권 30회 결제하기' }).click();

  await expect(page.getByRole('heading', { name: '결제가 완료됐어요' })).toBeVisible();
  const orders = await apiCall<{ productId: string; status: string }[]>(api, 'GET', '/orders', { token: tokens.accessToken });
  expect(orders).toEqual([expect.objectContaining({ productId: 'chat_pack_30', status: 'paid' })]);
  expect((await walletViaApi(api, tokens.accessToken)).credits).toBe(before + 30);
});

test('키보드로 고르기: 화살표·Home·End 로 옮기며 고르고, Tab 으로 결제 버튼에 가서 Enter 로 결제를 시작한다', async ({ page, api }) => {
  const { tokens } = await signupViaApi(api);
  await createProfileViaApi(api, tokens.accessToken, '서윤');
  await injectSession(page, tokens);
  await page.goto('/store');

  const saju = page.getByRole('region', { name: '상품', exact: true });
  const radio = (name: string) => saju.getByRole('radio', { name: new RegExp(`^${name}`) });
  const pay = (name: string) => saju.getByRole('button', { name: `${name} 결제하기` });
  await expect(radio('첫 사주 미니 리포트')).toHaveAttribute('aria-checked', 'true');
  // Tab 으로 들어올 줄은 고른 줄 하나뿐이다
  await expect(saju.getByRole('radio').and(page.locator('[tabindex="0"]'))).toHaveCount(1);

  await radio('첫 사주 미니 리포트').focus();
  await page.keyboard.press('ArrowDown');
  await expect(radio('평생 사주분석서')).toBeFocused();
  await expect(radio('평생 사주분석서')).toHaveAttribute('aria-checked', 'true');
  await expect(radio('첫 사주 미니 리포트')).toHaveAttribute('aria-checked', 'false');
  await expect(pay('평생 사주분석서')).toBeVisible();

  await page.keyboard.press('End');
  await expect(radio('AI 상담 질문권 30회')).toBeFocused();
  await expect(pay('AI 상담 질문권 30회')).toBeVisible();
  // 끝에서 아래로 가면 처음으로 돈다
  await page.keyboard.press('ArrowDown');
  await expect(radio('첫 사주 미니 리포트')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(radio('AI 상담 질문권 30회')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(radio('첫 사주 미니 리포트')).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(radio('평생 사주분석서')).toHaveAttribute('aria-checked', 'true');

  // 다음 Tab 은 목록의 다른 줄이 아니라 결제 버튼
  await page.keyboard.press('Tab');
  await expect(pay('평생 사주분석서')).toBeFocused();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: '누구의 사주로 볼까요?' });
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('평생 사주분석서');
  await expect(sheet).toContainText('9,900원');
  await expect(sheet.getByRole('button', { name: /서윤/ })).toBeVisible();
});
