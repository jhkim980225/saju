/**
 * 출석 체크 — 오늘의 운세를 열면 자동으로 출석(버튼 없음), 같은 날 다시 열어도 한 번, 마이 화면의 출석 보상 안내.
 * 7일째 지급·월 상한·동시 요청·KST 자정 경계는 시계를 바꿀 수 있는 API 테스트(apps/api/test/attendance.test.ts)가 맡는다.
 */
import { apiCall, createProfileViaApi, expect, guestViaApi, injectSession, signupViaApi, test } from './support/fixtures';

test('오늘 화면을 열면 출석 카드가 1일째로 보이고, 다시 열어도 같은 출석이다(회원)', async ({ page, request }) => {
  const { tokens } = await signupViaApi(request, { nickname: '출석' });
  await createProfileViaApi(request, tokens.accessToken, '서윤');
  await injectSession(page, tokens);

  await page.goto('/today');
  const card = page.getByRole('heading', { name: '출석 체크' }).locator('xpath=ancestor::section[1]');
  await expect(card).toBeVisible();
  await expect(card.getByText('1일째 출석 중')).toBeVisible();
  await expect(card.locator('li[data-stamp]')).toHaveCount(7);
  await expect(card.locator('li[data-stamp="done"]')).toHaveCount(1);
  await expect(card.locator('li[aria-current="date"]')).toContainText('1일째 출석함, 오늘');
  await expect(card.getByText('6일 더 이어서 출석하면 AI 상담 질문권 1회를 받아요.')).toBeVisible();
  // 출석 버튼은 없다(자동)
  await expect(card.getByRole('button')).toHaveCount(0);
  // 회원에게는 게스트 안내가 없다
  await expect(card.getByText(/로그인하면 출석과/)).toHaveCount(0);

  await page.reload();
  await expect(page.getByText('1일째 출석 중')).toBeVisible();
  const again = await apiCall<{ streak: number; firstCheckToday: boolean }>(request, 'POST', '/attendance/check', { token: tokens.accessToken });
  expect(again).toMatchObject({ streak: 1, firstCheckToday: false });

  // 마이 화면 질문권 영역의 출석 보상 안내
  await page.goto('/my');
  await expect(page.getByRole('link', { name: '오늘의 운세를 7일 연속으로 보면 질문권 1회를 무료로 받아요.' })).toBeVisible();
  // 그 위에는 매일 저녁 질문권 안내(매일 20:00 KST 에 무상 질문권 1회, 무상 잔액 2회까지) — 물어보기로 간다
  await expect(page.getByRole('link', { name: '매일 저녁 8시에 질문권 1회를 드려요. 무료로 받은 질문권은 2회까지 모여요.' })).toHaveAttribute('href', '/ask');
});

test('게스트도 출석이 쌓이고, 로그인 안내 한 줄이 보인다', async ({ page, request }) => {
  const guest = await guestViaApi(request);
  await createProfileViaApi(request, guest.accessToken, '지훈');
  await injectSession(page, guest);
  await page.goto('/today');
  await expect(page.getByText('1일째 출석 중')).toBeVisible();
  await expect(page.getByText('로그인하면 출석과 받은 질문권이 계정에 함께 보관돼요.')).toBeVisible();
});

test.describe('모바일', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('출석 카드는 운세 카드 아래, 이번 주 흐름 위에 한 번만 보인다', async ({ page, request }) => {
    const { tokens } = await signupViaApi(request);
    await createProfileViaApi(request, tokens.accessToken, '서윤');
    await injectSession(page, tokens);
    await page.goto('/today');
    await expect(page.getByRole('heading', { name: '출석 체크' })).toHaveCount(1);
    const attendanceTop = (await page.getByRole('heading', { name: '출석 체크' }).boundingBox())!.y;
    const headlineTop = (await page.getByText('오늘의 한 줄').boundingBox())!.y;
    const weekTop = (await page.getByRole('heading', { name: '이번 주 흐름' }).boundingBox())!.y;
    expect(attendanceTop).toBeGreaterThan(headlineTop);
    expect(attendanceTop).toBeLessThan(weekTop);
  });
});
