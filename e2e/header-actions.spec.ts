/**
 * 머리말 오른쪽 버튼 묶음과 마이페이지 패널 — [질문권 알약] [? 문의하기] [☰ 마이페이지 열기].
 * - 첫 화면과 하단 탭 첫 화면들(오늘·내 사주·궁합·물어보기·타로·마이·전체 운세)에 같은 버튼이 있고, 관리자 화면에는 없다.
 * - 질문권 알약은 회원에게만 보이고 누르면 이용권 화면의 첫 질문권 상품(/store#credits)으로 간다.
 * - ☰ 로 여는 패널은 모바일 틀 안 오른쪽에 그리고, Esc·배경 누르기로 닫힌다. 게스트는 로그인·회원가입, 회원은 로그인 방법·이메일·로그아웃·회원탈퇴를 본다.
 * docs/features/saju.md 「마이페이지 패널」, docs/features/auth.md 「로그인 진입점」
 */
import type { Page } from '@playwright/test';
import { createProfileViaApi, expect, injectSession, signupViaApi, test, walletViaApi } from './support/fixtures';

const FRAME_W = 480;

const actions = (page: Page) => page.getByRole('banner').getByRole('group', { name: '빠른 메뉴' });

test('게스트 첫 화면: 머리말에 문의하기·마이페이지 버튼만 있고, 패널에서 로그인·회원가입으로 간다', async ({ page }) => {
  await page.goto('/');
  const group = actions(page);
  await expect(group.getByRole('link', { name: '문의하기' })).toHaveAttribute('href', '/support');
  await expect(group.getByRole('link', { name: /질문권/ })).toHaveCount(0);
  // 로그인·회원가입 버튼은 머리말이 아니라 패널 안에 있다
  await expect(page.getByRole('banner').getByRole('link', { name: '회원가입' })).toHaveCount(0);

  const menu = group.getByRole('button', { name: '마이페이지 열기' });
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await menu.click();
  const drawer = page.getByRole('dialog', { name: '마이페이지' });
  await expect(drawer).toBeVisible();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(drawer.getByText('로그인하면 저장한 사주와 구매 내역을 안전하게 보관해요')).toBeVisible();
  await expect(drawer.getByText('생년월일을 등록하면 오늘의 운세와 궁합을 바로 볼 수 있어요.')).toBeVisible();
  await expect(drawer.getByRole('navigation', { name: '마이페이지 메뉴' }).getByRole('link', { name: '문의하기' })).toHaveAttribute('href', '/support');
  await expect(drawer.getByRole('button', { name: '로그아웃' })).toHaveCount(0);
  // 열린 동안 본문은 스크롤되지 않는다
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');

  // Esc 로 닫으면 ☰ 버튼으로 포커스가 돌아온다
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(menu).toBeFocused();

  // 다시 열어 회원가입으로 — 경로가 바뀌면 패널이 닫힌다
  await menu.click();
  await drawer.getByRole('link', { name: '회원가입', exact: true }).click();
  await expect(page).toHaveURL(/\/signup\?next=%2F$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('패널은 모바일 틀 안 오른쪽에 붙어 나오고, 배경을 누르면 닫힌다', async ({ page }) => {
  await page.goto('/compatibility');
  await actions(page).getByRole('button', { name: '마이페이지 열기' }).click();
  const drawer = page.getByRole('dialog', { name: '마이페이지' });
  await expect(drawer.getByRole('heading', { name: '마이페이지' })).toBeVisible();
  const root = (await page.locator('#root').boundingBox())!;
  const vw = page.viewportSize()!.width;
  expect(Math.round(root.width)).toBe(Math.min(vw, FRAME_W));
  // 패널(제목이 든 상자)의 오른쪽 끝이 틀의 오른쪽 끝과 맞고, 왼쪽은 틀 안이다
  const panelEl = drawer.locator('[tabindex="-1"]').last();
  // 밀려 나오는 움직임(280ms)이 끝난 뒤에 잰다
  await panelEl.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const panel = (await panelEl.boundingBox())!;
  expect(Math.abs(panel.x + panel.width - (root.x + root.width))).toBeLessThanOrEqual(1.5);
  expect(panel.x).toBeGreaterThan(root.x);

  // 패널 왼쪽의 어두운 배경을 누른다
  await page.mouse.click(root.x + 10, root.y + 300);
  await expect(drawer).toBeHidden();
});

test('회원: 탭 첫 화면마다 같은 버튼 묶음이 있고, 질문권 알약은 지갑 잔액을 보여 주며 질문권 묶음으로 간다', async ({ page, api }) => {
  const { email, tokens } = await signupViaApi(api, { nickname: '머리말' });
  await createProfileViaApi(api, tokens.accessToken, '서윤');
  await injectSession(page, tokens);
  const { credits } = await walletViaApi(api, tokens.accessToken);

  for (const path of ['/', '/today', '/saju', '/compatibility', '/tarot', '/my', '/menu']) {
    await page.goto(path);
    const group = actions(page);
    await expect(group.getByRole('button', { name: '마이페이지 열기' }), path).toBeVisible();
    await expect(group.getByRole('link', { name: '문의하기' }), path).toHaveAttribute('href', '/support');
    await expect(group.getByRole('link', { name: `질문권 ${credits}회, 질문권 사러 가기` }), path).toBeVisible();
  }
  // 물어보기는 화면의 질문권 버튼(그 자리에서 사는 창)을 쓰므로 머리말 알약을 겹쳐 그리지 않는다
  await page.goto('/ask');
  await expect(actions(page).getByRole('button', { name: '마이페이지 열기' })).toBeVisible();
  await expect(actions(page).getByRole('link', { name: /질문권/ })).toHaveCount(0);

  // 패널: 로그인 방법·이메일, 대표 사주, 질문권 잔액
  await page.goto('/today');
  await actions(page).getByRole('button', { name: '마이페이지 열기' }).click();
  const drawer = page.getByRole('dialog', { name: '마이페이지' });
  await expect(drawer.getByText('이메일 로그인')).toBeVisible();
  await expect(drawer.getByText(email)).toBeVisible();
  await expect(drawer.getByRole('link', { name: /서윤님의 사주/ })).toBeVisible();
  await expect(drawer.getByRole('region', { name: 'AI 상담 질문권' })).toContainText(`${credits}회`);
  await expect(drawer.getByRole('link', { name: '로그인', exact: true })).toHaveCount(0);
  await expect(drawer.getByRole('button', { name: '로그아웃' })).toBeVisible();
  await page.keyboard.press('Escape');

  // 알약 → 이용권 화면의 첫 질문권 상품(골라진 채로 보인다)
  await actions(page).getByRole('link', { name: /질문권 \d+회/ }).click();
  await expect(page).toHaveURL(/\/store#credits$/);
  const pack = page.getByRole('radio', { name: /^AI 상담 질문권 10회/ });
  await expect(pack).toHaveAttribute('aria-checked', 'true');
  await expect(pack).toBeInViewport();
});

test('회원: 패널의 회원탈퇴는 설정의 탈퇴 확인 창을 바로 연다', async ({ page, api }) => {
  const { tokens } = await signupViaApi(api, { nickname: '탈퇴안내' });
  await injectSession(page, tokens);
  await page.goto('/my');
  await actions(page).getByRole('button', { name: '마이페이지 열기' }).click();
  await page.getByRole('dialog', { name: '마이페이지' }).getByRole('link', { name: '회원탈퇴' }).click();
  await expect(page).toHaveURL(/\/my\/settings$/);
  const sheet = page.getByRole('dialog', { name: '탈퇴할까요?' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: '취소' }).click();
  await expect(sheet).toBeHidden();
  // 새로고침해도 확인 창이 다시 열리지 않는다
  await page.reload();
  await expect(page.getByRole('radiogroup', { name: '글자 크기' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('관리자 화면에는 머리말 버튼 묶음이 없다', async ({ page }) => {
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: '관리자 로그인' })).toBeVisible();
  await expect(page.getByRole('button', { name: '마이페이지 열기' })).toHaveCount(0);
});
