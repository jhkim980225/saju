/**
 * 사주 추가 화면의 관계 고르기 — 배우자·연인·부모·자녀·형제자매 등으로 나누고, '직접 입력'으로 이름을 적을 수 있다
 */
import { createProfileViaApi, expect, fillBirthForm, injectSession, signupViaApi, test } from './support/fixtures';

test('다른 사람 추가: 관계를 고르지 않으면 안내하고, 직접 입력한 관계 이름이 마이에 보인다', async ({ page, api }) => {
  const { tokens } = await signupViaApi(api, { nickname: '서윤' });
  await createProfileViaApi(api, tokens.accessToken, '서윤');
  await injectSession(page, tokens);

  await page.goto('/profiles/new?save=1&next=/my');
  for (const label of ['나', '배우자', '연인', '부모', '자녀', '형제자매', '친구', '동료', '상사', '최애·캐릭터', '직접 입력']) {
    await expect(page.getByRole('button', { name: label, exact: true })).toHaveAttribute('aria-pressed', 'false');
  }
  await fillBirthForm(page, { name: '민지', date: '19970105', time: '10:30', gender: 'female' });
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByText('관계를 골라 주세요.')).toBeVisible();

  await page.getByRole('button', { name: '직접 입력', exact: true }).click();
  await page.getByLabel('관계 직접 입력').fill('사촌');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '입력하신 내용이 맞나요?' });
  await expect(dialog.getByText('사촌')).toBeVisible();
  await dialog.getByRole('button', { name: '맞아요' }).click();
  await expect(page).toHaveURL(/\/my$/);
  await expect(page.getByText('사촌', { exact: true })).toBeVisible();
});
