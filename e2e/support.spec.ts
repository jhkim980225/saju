/**
 * 문의하기(/support) — docs/features/support.md
 *  - 세션 없이 들어와도 유형 목록·빈 내역·이메일 문의처가 보이고, 남기면 게스트로 남는다. 관리자가 답하면 상세·목록에 답변이 보인다(실제 API)
 *  - 회원의 환불 요청은 결제를 고를 수 있고 상세에 관련 결제가 나온다(실제 API)
 *  - 관리자 화면의 문의 목록·상세·답변 저장(관리자 응답은 page.route 로 바꾼다 — 로컬 회원은 관리자가 아니다)
 */
import { E2E_ADMIN_TOKEN, API_BASE } from './support/env';
import { buyViaApi, expect, injectSession, signupViaApi, test } from './support/fixtures';

test('게스트가 오류 문의를 남기고, 관리자가 답하면 내 문의 내역에서 답변을 본다', async ({ page, api }) => {
  await page.goto('/support');
  await expect(page.getByRole('heading', { name: '문의 유형을 골라 주세요' })).toBeVisible();
  await expect(page.getByText('아직 남긴 문의가 없어요')).toBeVisible();
  await expect(page.getByText('help@daldalsaju.test')).toBeVisible();
  await expect(page.getByText(/이 기기에서만 볼 수 있어요/)).toBeVisible();

  await page.getByRole('link', { name: /오류 문의/ }).click();
  await expect(page).toHaveURL(/\/support\/write\?type=error$/);
  await page.getByLabel('문의 내용').fill('오늘의 운세 화면에서 불러오지 못했다는 안내가 계속 보여요.');
  await page.getByRole('button', { name: '문의 남기기' }).click();
  await expect(page).toHaveURL(/\/support\/[0-9a-f-]{36}$/);
  await expect(page.getByText('오늘의 운세 화면에서 불러오지 못했다는 안내가 계속 보여요.')).toBeVisible();
  await expect(page.getByText('답변 대기')).toBeVisible();
  await expect(page.getByText(/답변을 준비하고 있어요/)).toBeVisible();

  const id = page.url().split('/').pop()!;
  const res = await api.fetch(`${API_BASE}/admin/inquiries/${id}`, {
    method: 'PATCH',
    headers: { 'x-admin-token': E2E_ADMIN_TOKEN },
    data: { answer: '확인해 보니 일시적인 오류였어요. 지금은 정상으로 열려요.' },
  });
  expect(res.status()).toBe(200);

  await page.reload();
  await expect(page.getByText('확인해 보니 일시적인 오류였어요. 지금은 정상으로 열려요.')).toBeVisible();
  await expect(page.getByText('답변 완료')).toBeVisible();

  await page.goto('/support');
  const row = page.getByRole('link', { name: /오늘의 운세 화면에서/ });
  await expect(row).toBeVisible();
  await expect(row.getByText('답변 완료')).toBeVisible();
});

test('회원의 환불 요청은 결제를 고를 수 있고 상세에 관련 결제가 나온다', async ({ page, api }) => {
  const { tokens } = await signupViaApi(api);
  await buyViaApi(api, tokens.accessToken, 'chat_pack_10');
  await injectSession(page, tokens);
  await page.goto('/support/write?type=refund');
  await expect(page.getByRole('link', { name: '결제 내역' })).toHaveAttribute('href', '/my/payments');
  await expect(page.getByRole('link', { name: '환불 규정' })).toHaveAttribute('href', '/legal/refund');
  const select = page.getByLabel('관련 결제(선택)');
  await expect(select).toBeVisible();
  await select.selectOption({ index: 1 });
  await page.getByLabel('문의 내용').fill('질문권을 쓰지 않았는데 환불을 요청하고 싶어요.');
  await page.getByRole('button', { name: '문의 남기기' }).click();
  await expect(page).toHaveURL(/\/support\/[0-9a-f-]{36}$/);
  await expect(page.getByText(/관련 결제: .*질문권/)).toBeVisible();
  // 회원에게는 '이 기기에서만' 안내가 없다
  await expect(page.getByText(/이 기기에서만 볼 수 있어요/)).toHaveCount(0);
});

test('관리자는 문의 목록을 유형·상태로 거르고, 상세에서 답변을 저장한다', async ({ page, api }) => {
  const { tokens } = await signupViaApi(api);
  await injectSession(page, { ...tokens, user: { ...tokens.user, role: 'admin' } as typeof tokens.user });
  const now = Date.now();
  const row = {
    id: '01934a00-0000-7000-8000-0000000000aa',
    userId: '01934a00-0000-7000-8000-0000000000bb',
    userEmail: null,
    userNickname: '게스트',
    userProvider: 'guest',
    type: 'refund',
    status: 'open',
    preview: '실수로 두 번 결제했어요',
    hasOrder: false,
    createdAt: now,
    answeredAt: null,
    updatedAt: now,
  };
  const listQueries: string[] = [];
  await page.route('**/api/v1/admin/inquiries?*', async (route) => {
    listQueries.push(new URL(route.request().url()).search);
    await route.fulfill({ json: { items: [row], total: 1, page: 1, pageSize: 50, openCount: 1 } });
  });
  let patched: unknown = null;
  await page.route(`**/api/v1/admin/inquiries/${row.id}`, async (route) => {
    if (route.request().method() === 'PATCH') {
      patched = route.request().postDataJSON();
      await route.fulfill({ json: { ...row, status: 'answered', answeredAt: now, body: '실수로 두 번 결제했어요. 나중 건을 환불해 주세요.', answer: '환불해 드렸어요.', contactEmail: 'reply@example.com', order: null } });
      return;
    }
    await route.fulfill({ json: { ...row, body: '실수로 두 번 결제했어요. 나중 건을 환불해 주세요.', answer: null, contactEmail: 'reply@example.com', order: null } });
  });

  await page.goto('/admin/inquiries');
  await expect(page.getByRole('heading', { name: '문의' })).toBeVisible();
  await expect(page.getByText('답변 대기 1건')).toBeVisible();
  await page.getByRole('group', { name: '문의 유형' }).getByRole('button', { name: '환불 요청' }).click();
  await page.getByRole('group', { name: '처리 상태' }).getByRole('button', { name: '답변 대기' }).click();
  await expect.poll(() => listQueries.at(-1)).toMatch(/type=refund&status=open/);

  await page.getByRole('link', { name: /실수로 두 번 결제했어요/ }).click();
  await expect(page.getByText('실수로 두 번 결제했어요. 나중 건을 환불해 주세요.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'reply@example.com' })).toHaveAttribute('href', 'mailto:reply@example.com');
  await page.getByLabel('답변', { exact: true }).fill('환불해 드렸어요.');
  await page.getByRole('button', { name: '저장' }).click();
  await expect.poll(() => patched).toEqual({ answer: '환불해 드렸어요.', status: 'answered' });
  await expect(page.getByText('저장했어요')).toBeVisible();
});
