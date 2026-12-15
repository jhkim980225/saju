/**
 * 첫 화면·전체 운세의 그림 상품 카드와 무료 배너
 * - 카드 8장이 보이고, 각 카드가 그 상품을 사거나 볼 수 있는 기존 화면으로 간다
 * - 가격은 서버 상품 목록에서 읽어 흰 알약으로 보여 준다(할인 표시 없음)
 * - 무료 배너는 오늘의 운세·AI 상담으로 간다
 * - 자주 묻는 질문은 접고 펼 수 있다
 */
import { expect, test } from './support/fixtures';

/** 카드 이름 → 연결 주소 */
const CARDS: [RegExp, string][] = [
  [/^첫 사주 미니 리포트/, '/saju'],
  [/^(NEW )?\d{4} 신년운세/, '/yearly'],
  [/^연애·결혼운/, '/saju#topic-reports'],
  [/^사주 궁합/, '/compatibility'],
  [/^재물·직업운/, '/saju#topic-reports'],
  [/^평생 사주분석서/, '/saju'],
  [/^질문 타로/, '/tarot'],
  [/^택일/, '/taekil'],
];

for (const path of ['/', '/menu']) {
  test(`${path} — 상품 카드 8장과 연결 주소, 서버 가격`, async ({ page }) => {
    await page.goto(path);
    const grid = page.getByRole('list', { name: '유료 풀이 상품' });
    await expect(grid.getByRole('link')).toHaveCount(8);
    for (const [name, href] of CARDS) await expect(grid.getByRole('link', { name })).toHaveAttribute('href', href);
    // 가격은 catalog.ts 값 — 정가 취소선·할인 표시는 없다
    await expect(grid.getByRole('link', { name: /^첫 사주 미니 리포트/ })).toContainText('990원');
    await expect(grid.getByRole('link', { name: /^평생 사주분석서/ })).toContainText('9,900원');
    await expect(grid.locator('s, del')).toHaveCount(0);
    await expect(grid).not.toContainText('할인');
  });
}

test('카드를 누르면 그 상품 화면으로 간다 — 사주가 필요한 상품은 사주 입력부터', async ({ page }) => {
  await page.goto('/');
  const grid = page.getByRole('list', { name: '유료 풀이 상품' });
  await grid.getByRole('link', { name: /^사주 궁합/ }).click();
  await expect(page).toHaveURL(/\/compatibility$/);

  await page.goto('/');
  await grid.getByRole('link', { name: /^질문 타로/ }).click();
  await expect(page).toHaveURL(/\/tarot$/);

  await page.goto('/');
  await grid.getByRole('link', { name: /^택일/ }).click();
  await expect(page).toHaveURL(/\/taekil$/);

  // 저장한 사주가 없으면 내 사주(/saju)가 사주 입력으로 보낸다
  await page.goto('/');
  await grid.getByRole('link', { name: /^평생 사주분석서/ }).click();
  await expect(page).toHaveURL(/\/profiles\/new\?save=1&relation=self&next=\/saju$/);
});

test('무료 배너 — 오늘의 운세와 AI 상담', async ({ page }) => {
  await page.goto('/');
  const today = page.getByRole('link', { name: /^무료\s*오늘의 운세/ });
  const ask = page.getByRole('link', { name: /^무료 질문권\s*AI 상담/ });
  await expect(today).toHaveAttribute('href', '/today');
  await expect(ask).toHaveAttribute('href', '/ask');
  // 회원에게 매일 20:00 KST 에 무상 질문권 1회를 준다는 안내(docs/features/ask.md 「매일 저녁 질문권」)
  await expect(ask).toContainText('회원은 매일 저녁 8시에 질문권 1회를 무료로 받아요.');
  await today.click();
  await expect(page).toHaveURL(/\/today$/);
});

test('첫 화면 자주 묻는 질문은 접고 펼친다', async ({ page }) => {
  await page.goto('/');
  const faq = page.getByRole('region', { name: '자주 묻는 질문' });
  const answer = faq.getByText(/7일 안에 아직 열어 보지 않은 유료 콘텐츠/);
  await expect(answer).toBeHidden();
  await faq.getByText('결제한 상품을 환불할 수 있나요?').click();
  await expect(answer).toBeVisible();
  await expect(faq.getByRole('link', { name: '청약 철회·환불 규정 보기' })).toHaveAttribute('href', '/legal/refund');
});
