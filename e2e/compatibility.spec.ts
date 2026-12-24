/**
 * 시나리오 5 — 궁합: 두 번째 사람 추가 → 점수·잠금 → 번들(신년 패키지) 결제 → 궁합 1회권 사용으로 잠금 해제
 */
import { apiCall, createProfileViaApi, expect, fillBirthForm, injectSession, lockedSections, signupViaApi, test } from './support/fixtures';

test('궁합: 상대 추가 → 점수와 잠금 → 번들 결제 → 1회권으로 잠금 해제', async ({ page, api }) => {
  const { tokens } = await signupViaApi(api, { nickname: '서윤' });
  await createProfileViaApi(api, tokens.accessToken, '서윤');
  await injectSession(page, tokens);

  await page.goto('/compatibility');
  await expect(page.getByRole('heading', { name: '누구와의 궁합이 궁금하세요?' })).toBeVisible();
  // 궁합 상담사 연
  await expect(page.locator('[data-counselor-intro="yeon"]')).toContainText('연');
  await expect(page.getByText('두 사람의 사주로 궁합을 풀어 드리는 AI 상담사')).toBeVisible();
  await expect(page.getByRole('button', { name: '서윤', exact: true })).toBeVisible();
  await expect(page.getByText('두 사람이 얼마나 잘 맞는지 볼까요?')).toBeVisible();

  // 상대 추가
  await page.getByRole('button', { name: '사람 고르기', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '사람 추가하기' }).click();
  await expect(page).toHaveURL(/\/profiles\/new\?save=1&relation=lover&next=%2Fcompatibility/);
  await expect(page.getByRole('button', { name: '연인', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await fillBirthForm(page, { name: '지훈', date: '19920820', time: '09:15', gender: 'male' });
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await page.getByRole('dialog', { name: '입력하신 내용이 맞나요?' }).getByRole('button', { name: '맞아요' }).click();
  await expect(page).toHaveURL(/\/compatibility$/);

  // 상대 고르기 → 점수·근거
  await page.getByRole('button', { name: '+ 사람 고르기' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /지훈.*원숭이띠/ }).click();
  await expect(page).toHaveURL(/\/compatibility\?a=[\w-]+&b=[\w-]+/);
  await expect(page.getByText('서윤 × 지훈', { exact: true })).toBeVisible();
  // 무료 요약은 두 사람을 이름으로, 쉬운 말로
  await expect(page.getByText(/^서윤님은 .+ 사람이고, 지훈님은 .+ 사람이에요\.$/)).toBeVisible();
  const score = page.locator('p.tabular.font-serif');
  await expect(score).toHaveText(/^\d{1,3}$/);
  for (const label of ['성격', '끌림·애정', '안정·생활', '상호 보완'])await expect(page.getByLabel(new RegExp(`^${label} \\d+점$`))).toBeVisible();
  // 잠긴 카드는 네 장이다: 궁합 핵심(미니 궁합)과 상세 궁합 세 섹션. 궁합 핵심의 나머지 세 섹션은 잠긴 화면에 없다
  await expect(lockedSections(page)).toHaveCount(4);
  const lockedCount = await lockedSections(page).count();
  await expect(page.getByRole('heading', { name: '연인·부부 궁합 핵심' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '말하고 듣는 방식' })).toHaveCount(0);
  // 잠긴 카드마다 본문 미리보기 대신 두 사람의 사주에서 계산한 사실 한 줄이 상자로 보인다
  const facts = page.getByRole('group', { name: '두 사람의 사주에서 확인한 사실' });
  await expect(facts).toHaveCount(4);
  await expect(facts.first()).toContainText(/지훈님은 서윤님에게 .+, 서윤님은 지훈님에게 .+에 해당해요\./);

  // 관계 유형 — 상대 사주의 관계(연인)에서 '연인·부부'가 골라져 있고, 첫 잠금 카드는 990원 미니 궁합이다
  await expect(page.getByRole('radio', { name: '연인·부부' })).toHaveAttribute('aria-checked', 'true');
  await expect(lockedSections(page).first().getByRole('button', { name: '관계별 미니 궁합 열기 · 990원' })).toBeVisible();

  // 상세 궁합 잠금 해제 시도 → 권한 없음(402) → 결제 시트 → 번들 선택 → 목업 결제
  await page.getByRole('button', { name: /전체 풀이 열기/ }).first().click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('잘 맞는 점 · 부딪히는 점 · 함께 지내는 법')).toBeVisible();
  await expect(sheet.getByRole('radio')).toHaveCount(2);
  await sheet.getByRole('radio', { name: /2027 신년 패키지/ }).click();
  await sheet.getByRole('button', { name: '16,900원 결제하기' }).click();

  await expect(page).toHaveURL(/\/payments\/success\?/);
  await expect(page.getByRole('heading', { name: '결제가 완료됐어요' })).toBeVisible();
  await expect(page.getByText('AI 상담 질문권 10회가 지급됐어요.')).toBeVisible();
  const wallet = await apiCall<{ entitlements: { key: string }[] }>(api, 'GET', '/wallet', { token: tokens.accessToken });
  expect(wallet.entitlements.map((e) => e.key)).toEqual(expect.arrayContaining([expect.stringMatching(/^ticket:compatibility:/)]));

  // 원래 궁합 화면으로 복귀 — 아직 1회권은 쓰지 않은 상태
  await page.getByRole('button', { name: '이어서 읽기' }).click();
  await expect(page).toHaveURL(/\/compatibility\?a=[\w-]+&b=[\w-]+/);
  await expect(page.getByText('서윤 × 지훈', { exact: true })).toBeVisible();
  await expect(lockedSections(page)).toHaveCount(lockedCount);

  // 잠금 해제 → 어느 두 사람에게 쓸지 먼저 묻는다 → 1회권 사용
  await page.getByRole('button', { name: /전체 풀이 열기/ }).first().click();
  const ask = page.getByRole('dialog');
  await expect(ask.getByText(/궁합 1회권 1장을 가지고 있어요\. 서윤 × 지훈 궁합에/)).toBeVisible();
  await ask.getByRole('button', { name: '1회권 1장 쓰기' }).click();
  await expect(page.getByText('궁합 1회권을 사용했어요')).toBeVisible();
  await expect(lockedSections(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /전체 풀이 열기/ })).toHaveCount(0);
  // 궁합 1회권은 궁합 핵심도 함께 연다 — 미니 궁합 잠금 카드와 사실 상자가 사라지고 궁합 핵심 네 섹션이 보인다
  await expect(page.getByRole('button', { name: /관계별 미니 궁합 열기/ })).toHaveCount(0);
  await expect(page.getByRole('group', { name: '두 사람의 사주에서 확인한 사실' })).toHaveCount(0);
  for (const title of ['연인·부부 궁합 핵심', '말하고 듣는 방식', '함께 보내는 일상', '다투었을 때', '서로 끌리는 이유', '함께 조심할 점']) await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();

  const after = await apiCall<{ entitlements: { key: string }[] }>(api, 'GET', '/wallet', { token: tokens.accessToken });
  const keys = after.entitlements.map((e) => e.key);
  expect(keys.some((k) => k.startsWith('ticket:compatibility:'))).toBe(false);
  expect(keys.some((k) => k.startsWith('report:compatibility:'))).toBe(true);
});
