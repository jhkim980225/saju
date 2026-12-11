/**
 * 계정 연결(마이 > 설정 > 로그인 방법)·같은 이메일 안내·최근 로그인 표시.
 * 로컬 E2E 서버에는 소셜 키가 없으므로 /config 와 카카오 쪽 응답(인가 주소·연결 결과)만 바꿔 흐름을 본다.
 * 서버 쪽 규칙(같은 계정이 열리는지, 다른 회원의 소셜 계정은 막는지)은 apps/api/test/account-link.test.ts 가 검증한다.
 */
import { expect, injectSession, signupViaApi, test } from './support/fixtures';

const SOCIAL_ON = { kakao: true, naver: true, google: true, apple: false };

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/config', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), socialLogin: SOCIAL_ON } });
  });
});

test('마이 > 설정 > 로그인 방법: 가입한 방법이 보이고, 카카오를 연결하면 연결됨으로 바뀐다', async ({ page, api }) => {
  const { tokens } = await signupViaApi(api);
  await injectSession(page, tokens);
  // 카카오 동의 화면 대신 곧바로 우리 콜백으로 돌아오게 하고, 연결 결과는 서버 대신 돌려준다
  await page.route('**/api/v1/auth/oauth/kakao/authorize*', async (route) => {
    const state = new URL(route.request().url()).searchParams.get('state');
    await route.fulfill({ json: { url: `/auth/callback/kakao?code=fake-code&state=${state}` } });
  });
  let linkBody: Record<string, unknown> | null = null;
  await page.route('**/api/v1/auth/oauth/kakao/link', async (route) => {
    linkBody = route.request().postDataJSON();
    await route.fulfill({ json: { methods: [{ provider: 'email', primary: true, linkedAt: null }, { provider: 'kakao', primary: false, linkedAt: new Date().toISOString() }] } });
  });
  await page.route('**/api/v1/auth/identities', async (route) => {
    const linked = linkBody !== null;
    await route.fulfill({ json: { methods: [{ provider: 'email', primary: true, linkedAt: null }, ...(linked ? [{ provider: 'kakao', primary: false, linkedAt: new Date().toISOString() }] : [])] } });
  });

  await page.goto('/my/settings');
  await expect(page.getByText('로그인 방법', { exact: true })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: '이메일' }).getByText('가입한 방법')).toBeVisible();
  await expect(page.getByRole('button', { name: '연결하기' })).toHaveCount(3);
  const kakao = page.getByRole('listitem').filter({ hasText: '카카오' });

  await kakao.getByRole('button', { name: '연결하기' }).click();
  await expect(page).toHaveURL(/\/my\/settings$/);
  await expect(page.getByText('카카오 로그인을 연결했어요')).toBeVisible();
  expect(linkBody).toMatchObject({ code: 'fake-code' });
  await expect(kakao.getByText('연결됨')).toBeVisible();
  await expect(kakao.getByRole('button', { name: '해제' })).toBeVisible();
});

test('같은 이메일로 다른 방법에 가입돼 있으면 새 계정을 만들지 않고 그 방법으로 로그인하라고 안내한다', async ({ page }) => {
  await page.route('**/api/v1/auth/oauth/naver/authorize*', async (route) => {
    const state = new URL(route.request().url()).searchParams.get('state');
    await route.fulfill({ json: { url: `/auth/callback/naver?code=fake-code&state=${state}` } });
  });
  await page.route('**/api/v1/auth/oauth/naver/callback', (route) =>
    route.fulfill({
      status: 409,
      json: { error: { code: 'CONFLICT', message: '이 이메일은 이미 카카오로 가입돼 있어요. 카카오로 로그인한 뒤 마이 > 설정 > 로그인 방법에서 네이버 연결을 눌러 주세요.', details: { reason: 'EMAIL_REGISTERED', provider: 'kakao' } } },
    }),
  );
  await page.goto('/login');
  await page.getByRole('button', { name: '네이버로 계속하기' }).click();
  await expect(page.getByText('이미 가입한 계정이 있어요')).toBeVisible();
  await expect(page.getByText(/카카오로 로그인한 뒤 마이 > 설정 > 로그인 방법에서 네이버 연결/)).toBeVisible();
  await page.getByRole('button', { name: '로그인 화면으로' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('이메일로 로그인했던 기기는 로그인 화면의 이메일 버튼에 최근 로그인 표시가 붙는다', async ({ page, api }) => {
  const { email, password } = await signupViaApi(api);
  await page.goto('/login');
  await expect(page.getByText('최근 로그인')).toHaveCount(0);
  await page.getByRole('button', { name: '이메일로 로그인' }).click();
  await page.getByLabel('이메일').fill(email);
  await page.getByLabel('비밀번호', { exact: true }).fill(password);
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await page.evaluate(() => localStorage.removeItem('yd.session'));
  await page.goto('/login');
  await expect(page.getByRole('button', { name: /이메일로 로그인/ }).getByText('최근 로그인')).toBeVisible();
  await expect(page.getByRole('button', { name: /카카오로 계속하기/ }).getByText('최근 로그인')).toHaveCount(0);
});
