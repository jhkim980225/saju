/**
 * 시나리오 4 — 오늘의 운세: 프로필 저장 후 오늘 탭, 주간 흐름 7개, 프로필 전환
 */
import { BIRTH_ME, createProfileViaApi, expect, fillBirthForm, guestViaApi, injectSession, test } from './support/fixtures';

const WEEKDAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];

/** 브라우저와 같은 기준(KST)의 오늘 제목 "10월 12일 월요일" */
function todayTitle() {
  const now = new Date(Date.now() + 9 * 3_600_000);
  return `${now.getUTCMonth() + 1}월 ${now.getUTCDate()}일 ${WEEKDAYS[now.getUTCDay()]}`;
}

/** KST 기준 이번 달 — 연·월·일수·오늘 날짜 */
function kstMonth() {
  const now = new Date(Date.now() + 9 * 3_600_000);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  return { year, month, day: now.getUTCDate(), days: new Date(Date.UTC(year, month, 0)).getUTCDate() };
}

test('오늘의 운세: 사주 저장 → 오늘 탭 → 주간 흐름 7일 → 다른 사람으로 전환', async ({ page }) => {
  // 사주가 없으면 안내
  await page.goto('/today');
  await expect(page.getByText('오늘의 운세를 보려면 사주가 필요해요')).toBeVisible();
  await page.getByRole('button', { name: '내 사주 입력하기' }).click();

  // 프로필 저장 (게스트 세션으로 저장)
  await expect(page).toHaveURL(/\/profiles\/new\?save=1&relation=self&next=\/today/);
  await expect(page.getByRole('heading', { name: '사주 추가하기' })).toBeVisible();
  await expect(page.getByRole('button', { name: '나', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await fillBirthForm(page, { name: '서윤', date: '19950314', time: '14:30', gender: 'female' });
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await page.getByRole('dialog', { name: '입력하신 내용이 맞나요?' }).getByRole('button', { name: '맞아요' }).click();

  // 오늘 탭
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(todayTitle());
  await expect(page.getByText('오늘의 한 줄')).toBeVisible();
  await expect(page.getByText(/^총운 \d+점$/)).toBeVisible();
  await expect(page.getByRole('button', { name: '서윤 ▾' })).toBeVisible();
  // 처음 보는 사람 기준: 이름으로 부르고, 맨 위 요약 카드, 용어는 본문 아래 '사주로 보면' 상자에 둔다
  await expect(page.getByText(/^서윤님, 오늘/)).toBeVisible();
  await expect(page.getByRole('heading', { name: '한눈에 보는 오늘' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '오늘 운세의 근거' })).toBeVisible();
  await expect(page.getByText('사주로 보면')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).not.toContainText(/[一-鿿]/);
  // 운세 → 상담: 상담사 넷을 말투 유형과 함께 보여 주고 고른 상담사 방으로 잇는다(질문은 보내지 않는다)
  const consult = page.getByRole('region', { name: '이 운세로 상담하기' });
  await expect(consult.getByRole('link')).toHaveCount(4);
  await expect(consult.getByRole('link', { name: '진에게 물어보기, 정리형' })).toHaveAttribute('href', '/ask/jin?from=today');
  await expect(consult.getByRole('link', { name: '재에게 물어보기, 팩폭형' })).toHaveAttribute('href', '/ask/jae?from=today');
  await expect(consult.getByRole('link', { name: '몽에게 물어보기, 감성형' })).toHaveAttribute('href', '/ask/mong?from=today');
  await expect(consult.getByRole('link', { name: '도에게 물어보기, 분석형' })).toHaveAttribute('href', '/ask/do?from=today');

  // 이번 주 흐름: 월~일 7칸, 모두 점수 로드
  const week = page.getByRole('heading', { name: '이번 주 흐름' }).locator('..').getByRole('listitem');
  await expect(week).toHaveCount(7);
  const dayButtons = page.getByRole('button', { name: /^[월화수목금토일]요일 \d+점$/ });
  await expect(dayButtons).toHaveCount(7);
  for (const [i, d] of ['월', '화', '수', '목', '금', '토', '일'].entries()) {
    await expect(dayButtons.nth(i)).toHaveAccessibleName(new RegExp(`^${d}요일 [1-9]\\d*점$`));
  }
  // 다른 요일을 누르면 그 날짜의 운세로 바뀐다
  const todayIdx = (new Date(Date.now() + 9 * 3_600_000).getUTCDay() + 6) % 7;
  const otherIdx = todayIdx === 0 ? 1 : 0;
  await dayButtons.nth(otherIdx).click();
  await expect(page.getByRole('heading', { level: 1 })).not.toContainText(todayTitle());
  await dayButtons.nth(todayIdx).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(todayTitle());

  // 이달의 흐름: 이번 달 날마다 등급·점수, 오늘 표시, 날짜를 누르면 그날 운세로, 지난달~다음 달까지만 이동
  const cur = kstMonth();
  const monthGrid = page.getByRole('grid', { name: `${cur.year}년 ${cur.month}월` });
  await expect(page.getByRole('heading', { name: '이달의 흐름' })).toBeVisible();
  await expect(monthGrid.getByRole('button', { name: /, .+ \d+점$/ })).toHaveCount(cur.days);
  const todayCell = monthGrid.getByRole('button', { name: new RegExp(`^${cur.year}년 ${cur.month}월 ${cur.day}일 .요일 오늘, `) });
  await expect(todayCell).toHaveAttribute('aria-pressed', 'true');
  const pickDay = cur.day === 15 ? 16 : 15;
  await monthGrid.getByRole('button', { name: new RegExp(`^${cur.year}년 ${cur.month}월 ${pickDay}일 `) }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(`${cur.month}월 ${pickDay}일`);
  await todayCell.click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(todayTitle());
  await page.getByRole('button', { name: '다음 달 보기' }).click();
  await expect(page.getByRole('button', { name: '다음 달 보기' })).toBeDisabled();
  await page.getByRole('button', { name: '지난달 보기' }).click();
  await page.getByRole('button', { name: '지난달 보기' }).click();
  await expect(page.getByRole('button', { name: '지난달 보기' })).toBeDisabled();
  await page.getByRole('button', { name: '다음 달 보기' }).click();
  await expect(monthGrid).toBeVisible();

  // 다른 사람 추가 → 전환
  await page.getByRole('button', { name: '서윤 ▾' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('다른 사람 보기')).toBeVisible();
  await sheet.getByRole('button', { name: '사주 추가하기' }).click();
  await expect(page).toHaveURL(/\/profiles\/new\?save=1&next=\/today/);
  await fillBirthForm(page, { name: '지훈', date: '19920820', time: '09:15', gender: 'male' });
  await page.getByRole('button', { name: '친구', exact: true }).click(); // 다른 사람 추가는 관계를 직접 고른다
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await page.getByRole('dialog', { name: '입력하신 내용이 맞나요?' }).getByRole('button', { name: '맞아요' }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole('button', { name: '서윤 ▾' })).toBeVisible(); // 대표 프로필 유지

  await page.getByRole('button', { name: '서윤 ▾' }).click();
  await expect(page.getByRole('dialog').getByRole('button')).toContainText([/서윤.*돼지띠 · 1995년생/, /지훈.*원숭이띠 · 1992년생/, '사주 추가하기']);
  const dailyForJihun = page.waitForResponse((r) => r.url().includes('/fortune/daily?profileId=') && r.status() === 200);
  await page.getByRole('dialog').getByRole('button', { name: /지훈/ }).click();
  await dailyForJihun;
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: '지훈 ▾' })).toBeVisible();
  await expect(page.getByText(/^지훈님, 오늘/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^[월화수목금토일]요일 \d+점$/ })).toHaveCount(7);

  // 선택한 사람은 새로고침 후에도 유지
  await page.reload();
  await expect(page.getByRole('button', { name: '지훈 ▾' })).toBeVisible();
});

test.describe('해외(음수 UTC 오프셋) 시간대 사용자', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });

  // BUG-04: 오늘 화면 제목의 요일이 하루 밀린다(예: KST 2026-10-12 월요일 → "10월 12일 일요일").
  // 원인: TodayPage 의 `new Date(date).getDay()` — 'YYYY-MM-DD' 를 UTC 자정으로 해석한 뒤 브라우저 현지 시간으로 요일을 구함.
  // lib/format.ts 의 weekdayOf(iso) 를 쓰면 된다. (서울 등 UTC+ 시간대에서는 드러나지 않음)
  test('오늘 제목의 요일이 날짜와 맞는다', async ({ page, api }) => {
    const guest = await guestViaApi(api);
    await createProfileViaApi(api, guest.accessToken, '서윤');
    await injectSession(page, guest);
    await page.goto('/today');
    await expect(page.getByText('오늘의 한 줄')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(todayTitle());
  });
});

test('이달의 흐름: 비회원 입력(생년월일)만 있어도 한 달 달력과 이번 주 흐름이 나온다', async ({ page }) => {
  const draft = { form: { name: '지훈' }, dto: BIRTH_ME };
  await page.addInitScript((v) => window.localStorage.setItem('yd.birthDraft', v), JSON.stringify(draft));
  const monthReq = page.waitForResponse((r) => r.url().includes('/fortune/month') && r.request().method() === 'POST' && r.status() === 200);
  await page.goto('/today');
  await monthReq;
  await expect(page.getByText('입력한 생년월일로 보고 있어요.')).toBeVisible();
  const cur = kstMonth();
  await expect(page.getByRole('grid', { name: `${cur.year}년 ${cur.month}월` }).getByRole('button', { name: /, .+ \d+점$/ })).toHaveCount(cur.days);
  await expect(page.getByRole('button', { name: /^[월화수목금토일]요일 [1-9]\d*점$/ })).toHaveCount(7);
});

test('메뉴의 신년운세: 저장한 사주가 없으면 먼저 저장하고 바로 신년운세로, 있으면 곧장 간다', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /신년운세$/ }).click();
  await expect(page).toHaveURL(/\/profiles\/new\?save=1&relation=self&next=\/yearly$/);
  await expect(page.getByText(/사주를 저장하면 바로 \d{4} 신년운세를 보여 드려요/)).toBeVisible();
  await fillBirthForm(page, { name: '서윤', date: '19950314', time: '14:30', gender: 'female' });
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await page.getByRole('dialog', { name: '입력하신 내용이 맞나요?' }).getByRole('button', { name: '맞아요' }).click();
  await expect(page).toHaveURL(/\/yearly\/[\w-]+$/);
  await expect(page.getByRole('heading', { name: /\d{4} 신년운세/ })).toBeVisible();

  // 이미 저장한 사주가 있으면 입력 없이 바로
  await page.goto('/today');
  await page.getByRole('link', { name: /신년운세$/ }).last().click();
  await expect(page).toHaveURL(/\/yearly\/[\w-]+$/);
});
