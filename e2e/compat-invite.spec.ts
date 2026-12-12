/**
 * 궁합 초대 링크(docs/features/compatibility.md 「궁합 초대 링크」)
 * 초대한 사람: 궁합 화면 → '초대 링크 만들기' → 링크. 받은 사람(다른 브라우저, 로그인 없음): 링크 열기 → 주소에서 토큰이 빠짐 →
 * 생년월일 입력 → 결과 공유 동의 → 궁합 결과. 초대한 사람의 '초대로 본 궁합'에서 같은 결과(상대 생년월일 없음).
 * 같은 링크를 다른 사람이 열면 '이미 다른 분이 연결한 초대'. 받은 사람이 공유를 그만두면 초대한 사람 쪽에서 결과가 사라진다.
 */
import { createProfileViaApi, expect, fillBirthForm, injectSession, signupViaApi, test } from './support/fixtures';

test('궁합 초대: 링크 → 게스트가 자기 생년월일로 동의하고 보기 → 두 사람 모두 결과 → 공유 그만두기', async ({ page, api, browser }) => {
  const { tokens } = await signupViaApi(api, { nickname: '지훈' });
  await createProfileViaApi(api, tokens.accessToken, '나');
  await injectSession(page, tokens);

  // 초대한 사람 — 궁합 화면에서 링크 만들기
  await page.goto('/compatibility');
  await page.getByRole('button', { name: '초대 링크 만들기' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('궁합 초대 링크 보내기')).toBeVisible();
  await expect(sheet.getByLabel('상대 화면에 보일 내 이름(선택)')).toHaveValue('지훈');
  await sheet.getByRole('button', { name: '링크 만들기' }).click();
  const linkBox = sheet.getByLabel('초대 링크', { exact: true });
  await expect(linkBox).toHaveValue(/\/invite\/[A-Za-z0-9_-]{43}$/);
  const link = await linkBox.inputValue();
  await sheet.getByRole('button', { name: '확인' }).click();
  const list = page.locator('section', { has: page.getByRole('heading', { name: '초대로 본 궁합' }) });
  await expect(list.getByText('연결 전', { exact: true })).toBeVisible();

  // 받은 사람 — 로그인하지 않은 다른 브라우저
  const ctx = await browser.newContext();
  const friend = await ctx.newPage();
  await friend.goto(new URL(link).pathname);
  await expect(friend).toHaveURL(/\/invite$/);
  await expect(friend.getByText('지훈 님이 궁합을 보자고 초대했어요')).toBeVisible();
  await friend.getByRole('button', { name: '내 생년월일 입력하기' }).click();
  await expect(friend).toHaveURL(/\/profiles\/new\?/);
  await fillBirthForm(friend, { name: '서윤', calendar: 'solar', date: '19931127', time: '07:45', gender: 'female' });
  await friend.getByRole('button', { name: '저장', exact: true }).click();
  await friend.getByRole('dialog', { name: '입력하신 내용이 맞나요?' }).getByRole('button', { name: '맞아요' }).click();
  await expect(friend).toHaveURL(/\/invite\?picked=new$/);
  await expect(friend.getByRole('radio', { name: /서윤/ })).toHaveAttribute('aria-checked', 'true');
  await expect(friend.getByRole('button', { name: '궁합 보기' })).toBeDisabled();
  await expect(friend.getByText('입력한 생년월일로 계산한 궁합 결과(점수·풀이)가 초대한 사람에게도 보여요. 생년월일과 사주 원국은 보이지 않아요.')).toBeVisible();
  await friend.getByLabel('초대한 분 화면에 보일 내 이름(선택)').fill('서윤');
  await friend.getByRole('checkbox', { name: '(필수) 위 내용에 동의해요' }).check();
  await friend.getByRole('button', { name: '궁합 보기' }).click();
  await expect(friend).toHaveURL(/\/compatibility\/invites\/[\w-]+$/);
  await expect(friend.getByText('서윤 × 지훈').first()).toBeVisible();
  await expect(friend.getByRole('heading', { name: '한눈에 보는 궁합' })).toBeVisible();
  await expect(friend.getByText(/원 결제/)).toHaveCount(0);
  const friendScore = await friend.locator('.tabular').first().textContent();

  // 같은 링크를 또 다른 사람이 열면 연결할 수 없다
  const ctx2 = await browser.newContext();
  const stranger = await ctx2.newPage();
  await stranger.goto(new URL(link).pathname);
  await expect(stranger.getByRole('heading', { name: '이미 다른 분이 연결한 초대예요.' })).toBeVisible();
  await ctx2.close();

  // 초대한 사람 — 초대로 본 궁합에서 같은 점수, 상대의 생년월일은 보이지 않는다
  await page.reload();
  await expect(list.getByText('연결됨', { exact: true })).toBeVisible();
  await list.getByRole('link', { name: '결과 보기' }).click();
  await expect(page.getByText('나 × 서윤').first()).toBeVisible();
  await expect(page.locator('.tabular').first()).toHaveText(friendScore ?? '');
  await expect(page.getByText(/1993/)).toHaveCount(0);

  // 받은 사람이 공유를 그만두면 초대한 사람 쪽에서 결과가 사라진다
  friend.once('dialog', (d) => void d.accept());
  await friend.getByRole('button', { name: '공유 그만두기' }).click();
  await expect(friend).toHaveURL(/\/compatibility$/);
  await ctx.close();
  await page.reload();
  await expect(page.getByText('볼 수 있는 궁합 결과가 없어요')).toBeVisible();
  await page.goto('/compatibility');
  await expect(list.getByText('공유 끝남', { exact: true })).toBeVisible();
});
