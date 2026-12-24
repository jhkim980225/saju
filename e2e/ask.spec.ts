/**
 * 시나리오 6 — 물어보기: 상담사 목록(네 줄) → 진의 대화방 → 먼저 건네는 인사·맞춤 질문 카드 → 추천 질문 → 규칙 기반 답변(AI 키 없음) + 질문권 미차감,
 * 상담사별 대화방(다른 상담사 방은 비어 있고, 목록에 마지막 메시지가 보인다), 잘못된 상담사 주소는 목록으로.
 */
import { buyViaApi, createProfileViaApi, expect, injectSession, signupViaApi, test, walletViaApi } from './support/fixtures';

test('물어보기: 추천 질문 → 규칙 기반 답변, 질문권은 차감되지 않는다', async ({ page, api }) => {
  const { tokens } = await signupViaApi(api);
  await createProfileViaApi(api, tokens.accessToken, '서윤');
  await buyViaApi(api, tokens.accessToken, 'chat_pack_10');
  expect((await walletViaApi(api, tokens.accessToken)).credits).toBe(10);
  await injectSession(page, tokens);

  // 상담사 목록 — 네 줄, 대화가 없으면 한 줄 소개
  await page.goto('/ask');
  await expect(page.getByRole('heading', { name: '물어보기' })).toBeVisible();
  const counselors = page.getByRole('list', { name: '상담사 목록' }).getByRole('link');
  await expect(counselors).toHaveCount(4);
  await expect(counselors.nth(0)).toHaveAttribute('href', '/ask/jin');
  await expect(counselors.nth(1)).toHaveAttribute('href', '/ask/jae');
  await expect(counselors.nth(0)).toContainText('결론부터 말하고 근거를 짧게 붙이는 상담사');
  // 상담사는 분야가 아니라 말투 유형으로 나뉜다(2026-12-16)
  await expect(counselors.nth(0)).toContainText('정리형');
  await expect(counselors.nth(1)).toContainText('팩폭형');
  await expect(counselors.nth(2)).toContainText('감성형');
  await expect(counselors.nth(3)).toContainText('분석형');
  await expect(page.getByText(/AI 상담을 준비 중이어서.*질문권은 차감되지 않아요/)).toBeVisible();

  await counselors.nth(0).click();
  await expect(page).toHaveURL(/\/ask\/jin$/);
  await expect(page.getByRole('heading', { name: '진', exact: true })).toBeVisible();
  // 오늘의 운세에서 가장 좋은 분야로 진의 말투로 먼저 인사한다(서버에 저장하지 않는다)
  await expect(page.locator('li[data-greeting]')).toContainText(/서윤님, 결론부터 말씀드리겠습니다\. 오늘의 운세에서는 .+운이 가장 좋습니다\./);
  // 맞춤 질문 카드(처음 한 번) — 세 가지를 답하면 사라지고 이 기기에 저장된다
  await page.getByRole('region', { name: '맞춤 질문 1/3' }).getByRole('button', { name: '지금은 혼자예요' }).click();
  await page.getByRole('region', { name: '맞춤 질문 2/3' }).getByRole('button', { name: '회사에 다녀요' }).click();
  await page.getByRole('region', { name: '맞춤 질문 3/3' }).getByRole('button', { name: '일·진로' }).click();
  await expect(page.getByRole('region', { name: /맞춤 질문/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '상담 대상 바꾸기, 지금 나 · 서윤' })).toBeVisible();
  await expect(page.getByText('진은 AI 상담사예요. 중요한 결정은 한 번 더 확인해 주세요.')).toBeVisible();
  await expect(page.getByText(/AI 상담을 준비 중이어서.*질문권은 차감되지 않아요/)).toBeVisible();
  // AI 미설정이면 질문권 배지(결제 유도)는 숨긴다
  await expect(page.getByRole('button', { name: /^질문권 \d+/ })).toHaveCount(0);

  const sent = page.waitForResponse((r) => r.url().endsWith('/api/v1/chat') && r.request().method() === 'POST');
  await page.getByRole('group', { name: '이런 걸 물어볼 수 있어요' }).getByRole('button', { name: '지금 이직해도 괜찮은 시기일까요?' }).click();
  const res = await sent;
  expect(res.status()).toBe(200);
  // 맞춤 정보와 상담사를 함께 보낸다
  expect(res.request().postDataJSON().context).toEqual({ love: 'single', work: 'employee', focus: 'work' });
  expect(res.request().postDataJSON().counselor).toBe('jin');
  const body = (await res.json()) as { generator: string; creditsLeft: number };
  expect(body.generator).toBe('rule');
  expect(body.creditsLeft).toBe(10);

  const bubbles = page.locator('ol[aria-live="polite"] > li[data-msg]');
  await expect(bubbles).toHaveCount(2);
  await expect(bubbles.nth(0).locator('[data-bubble]')).toHaveText('지금 이직해도 괜찮은 시기일까요?');
  await expect(bubbles.nth(1).getByRole('button', { name: '복사' })).toBeVisible();
  // 직업운은 유료(잠금) 주제 → 잠금 안내 후 무료인 성격 풀이로 답한다. 잠금 안내와 끝 문장은 진의 말투(하십시오체)다
  await expect(bubbles.nth(1)).toContainText('전체 풀이를 열면 볼 수 있습니다');
  await expect(bubbles.nth(1)).toContainText('정리하면, 오늘 할 일은 한 가지입니다.');
  await expect(bubbles.nth(1)).not.toContainText('당신');

  // 직접 입력해서 한 번 더
  await page.getByRole('textbox', { name: '어떤 고민이든 편하게 적어 주세요' }).fill('올해 돈 관리는 어떻게 할까요?');
  await page.getByRole('button', { name: '보내기' }).click();
  await expect(bubbles).toHaveCount(4);
  await expect(bubbles.nth(3)).toContainText('정리하면, 오늘 할 일은 한 가지입니다.');

  // 질문권 미차감 — 서버 지갑과 마이 화면 모두 10회
  expect((await walletViaApi(api, tokens.accessToken)).credits).toBe(10);
  await page.getByRole('link', { name: '마이' }).click();
  await expect(page.getByRole('link', { name: /AI 상담 질문권\s*10회/ })).toBeVisible();

  // 새로고침해도 상담 기록 유지
  await page.goto('/ask/jin');
  await expect(bubbles).toHaveCount(4);

  // 대화는 상담사마다 따로 — 재의 방은 비어 있고, 반말로 인사한다. 맞춤 질문 카드는 다시 묻지 않는다(상담사들이 함께 쓴다)
  await page.goto('/ask/jae');
  await expect(page.getByRole('heading', { name: '재', exact: true })).toBeVisible();
  await expect(page.locator('li[data-greeting]')).toContainText(/서윤님, 오늘은 .+운이 제일 좋/);
  await expect(page.locator('ol[aria-live="polite"] > li[data-msg]')).toHaveCount(0);
  await expect(page.getByRole('region', { name: /맞춤 질문/ })).toHaveCount(0);
  await expect(page.getByText('재는 AI 상담사예요. 중요한 결정은 한 번 더 확인해 주세요.')).toBeVisible();

  // 목록에는 진과 나눈 마지막 메시지가, 재에게는 한 줄 소개가 보인다
  await page.getByRole('button', { name: '상담사 목록으로' }).click();
  await expect(page).toHaveURL(/\/ask$/);
  await expect(counselors.nth(0)).not.toContainText('결론부터 말하고 근거를 짧게 붙이는 상담사');
  await expect(counselors.nth(1)).toContainText('듣기 좋은 말 대신 사실을 짚고 해결책을 주는 상담사');

  // 모르는 상담사 주소는 목록으로
  await page.goto('/ask/unknown');
  await expect(page).toHaveURL(/\/ask$/);

  await page.goto('/ask/jin');
  await expect(bubbles).toHaveCount(4);

  // 위기 신호가 담긴 질문에는 전문 상담 안내를 함께 보여 준다 (Enter 로 전송)
  const input = page.getByRole('textbox', { name: '어떤 고민이든 편하게 적어 주세요' });
  await input.fill('요즘 너무 힘들어서 죽고 싶어요');
  await input.press('Enter');
  await expect(bubbles).toHaveCount(6);
  // 규칙 기반 답변 맨 앞에도 같은 안내가 들어가므로, 화면 아래 안내 문단을 따로 본다
  await expect(page.locator('p', { hasText: /자살예방상담전화 109는 24시간 열려 있어요/ })).toBeVisible();
  expect((await walletViaApi(api, tokens.accessToken)).credits).toBe(10);
});
