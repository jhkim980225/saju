/**
 * 시나리오 7 — 콘텐츠 화면: 신년운세(2027 丁未), 만세력(24절기), 상점 상품 목록
 */
import { createProfileViaApi, expect, guestViaApi, injectSession, lockFacts, lockedSections, test } from './support/fixtures';

test('신년운세: 2027 丁未년 — 미구매 시 총운·첫 두 달만 공개', async ({ page, api }) => {
  const guest = await guestViaApi(api);
  const profile = await createProfileViaApi(api, guest.accessToken, '서윤');
  await injectSession(page, guest);

  // 내 사주 화면의 바로가기에서 진입
  await page.goto(`/saju/${profile.id}`);
  await page.getByRole('link', { name: '2027 신년운세' }).click();
  await expect(page).toHaveURL(new RegExp(`/yearly/${profile.id}$`));

  await expect(page.getByRole('heading', { level: 1, name: '2027 신년운세' })).toBeVisible();
  // 그해 이름은 한자 대신 '붉은 양의 해', 맨 위에 요약 카드
  await expect(page.getByText('서윤님의 2027년 · 붉은 양의 해(정미년)')).toBeVisible();
  await expect(page.getByText(/^총운 \d+점$/)).toBeVisible();
  await expect(page.getByRole('heading', { name: '한눈에 보는 2027년' })).toBeVisible();
  // 잠긴 분야 넷(재물·애정·직장·건강)은 본문 대신 이 사주에서 계산한 사실 한 줄을 보여 준다
  await expect(lockedSections(page)).toHaveCount(4);
  await expect(lockFacts(page)).toHaveCount(4);
  // 큰 잠금 카드는 첫 분야 한 장뿐이고(가격이 적힌 버튼), 나머지 셋은 한 줄 잠금 카드다
  await expect(page.getByRole('button', { name: '전체 풀이 열기 · 5,900원' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: '전체 풀이 열기', exact: true })).toHaveCount(3);

  const months = page.getByRole('heading', { name: '열두 달의 흐름' }).locator('..').getByRole('listitem');
  await expect(months).toHaveCount(12);
  // 앞의 두 달은 점수 막대, 나머지는 잠금 표시
  await expect(months.filter({ has: page.locator('svg.lucide-lock') })).toHaveCount(10);
  await expect(page.getByRole('button', { name: '2027 신년운세 전체 보기 · 5,900원' })).toHaveCount(1);
  // 평생 사주분석서가 없는 사람에게는 겹침 안내(role="note")가 나오지 않는다
  await expect(page.getByRole('note')).toHaveCount(0);

  // 결제 시트: 신년운세 단품 + 신년 패키지, 소제목은 새 리포트의 구성
  await page.getByRole('button', { name: '2027 신년운세 전체 보기 · 5,900원' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('올해와 내 사주의 관계 · 분기별 흐름 · 다섯 분야 · 열두 달의 할 일과 좋은 날')).toBeVisible();
  await expect(sheet.getByRole('radio')).toHaveText([/2027 신년운세/, /2027 신년 패키지/]);
  await expect(sheet.getByRole('note')).toHaveCount(0);
});

test('만세력: 날짜별 간지와 그 해의 24절기', async ({ page }) => {
  await page.goto('/manse');
  await expect(page.getByRole('heading', { name: '만세력' })).toBeVisible();
  const date = page.getByLabel('날짜 선택');
  await date.fill('2000-01-01');
  await expect(page.getByText('양력 2000.1.1 · 음력 1999.11.25')).toBeVisible();
  // 고른 날을 먼저 문장으로, 한자 아래에는 읽는 법 — 입춘 전이라 아직 지난해(己卯)로 센다는 안내
  await expect(page.getByText('간지로는 기묘년(누런 토끼의 해) 병자월 무오일이에요.')).toBeVisible();
  await expect(page.getByText(/입춘\(2월 4일 무렵\)을 한 해의 시작으로/)).toBeVisible();
  const pillar = (k: string) => page.getByText(k, { exact: true }).locator('..');
  await expect(pillar('연주')).toContainText('己卯기묘');
  await expect(pillar('월주')).toContainText('丙子병자');
  await expect(pillar('일주')).toContainText('戊午무오');

  await expect(page.getByRole('heading', { name: '2000년 24절기' })).toBeVisible();
  const terms = page.getByRole('heading', { name: '2000년 24절기' }).locator('..').getByRole('listitem');
  await expect(terms).toHaveCount(24);
  await expect(terms.filter({ hasText: '입춘' })).toContainText('2. 4. 21:40'); // KASI 2000-02-04 21:40 KST
  await expect(terms.filter({ hasText: '동지' })).toHaveCount(1);

  // 다른 해로 바꾸면 그 해 절기로 갱신
  await date.fill('2024-06-01');
  await expect(page.getByRole('heading', { name: '2024년 24절기' })).toBeVisible();
  await expect(page.getByText(/입춘\(2월 4일 무렵\)을 한 해의 시작으로/)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '2024년 24절기' }).locator('..').getByRole('listitem')).toHaveCount(24);
  await expect(page.getByRole('heading', { name: '2024년 24절기' }).locator('..').getByRole('listitem').filter({ hasText: '입춘' })).toContainText('2. 4. 17:27');
});

test('상점: 판매 상품·가격 (일회성 판매만, 출시 예정 없음)', async ({ page }) => {
  await page.goto('/store');
  await expect(page.getByRole('heading', { name: '이용권 · 리포트' })).toBeVisible();
  // 묶음 제목 없이 한 목록에 진열한다(2026-12-15)
  for (const g of ['사주 리포트', '주제별 리포트', 'AI 상담 질문권']) await expect(page.getByRole('heading', { level: 2, name: g })).toHaveCount(0);
  await expect(page.getByRole('radiogroup')).toHaveCount(1);
  // 플러스 구독·질문권 100회는 팔지 않는다(2026-10-15 결정)
  await expect(page.getByRole('heading', { level: 2, name: '플러스 구독' })).toHaveCount(0);

  // 상품마다 라디오 한 줄씩 — 이름으로 시작하는 줄을 찾는다('2027 신년 패키지' 설명에도 '2027 신년운세'가 들어 있어 부분 일치로는 두 줄이 잡힌다)
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const card = (name: string) => page.getByRole('radio', { name: new RegExp(`^${escape(name)}`) });
  const onSale: [string, string][] = [
    ['사주 미니 리포트', '990원'],
    ['평생 사주분석서', '9,900원'],
    ['2027 신년운세', '5,900원'],
    ['사주 궁합 리포트', '5,900원'],
    ['연애·결혼운 리포트', '4,900원'],
    ['재물·직업운 리포트', '4,900원'],
    ['2027 신년 패키지', '16,900원'],
    ['AI 상담 질문권 10회', '3,900원'],
    ['AI 상담 질문권 30회', '9,900원'],
  ];
  for (const [name, price] of onSale) {
    await expect(card(name)).toContainText(price);
    await expect(card(name)).toBeEnabled();
  }
  // 상품마다 구매 버튼을 두지 않고, 고른 상품으로 결제하는 버튼 하나만 둔다
  await expect(page.getByRole('button', { name: '구매하기' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /결제하기$/ })).toHaveCount(1);
  await expect(page.getByText('준비 중')).toHaveCount(0);
  for (const name of ['AI 상담 질문권 100회', '플러스 월 구독', '플러스 연 구독']) await expect(card(name)).toHaveCount(0);
  // 가격은 판매가 하나만 보인다 — 정가 취소선·할인 배지 없음(2026-11-26 결정)
  for (const [name] of onSale) await expect(card(name)).not.toContainText('할인');
  await expect(page.locator('.line-through')).toHaveCount(0);
  // 신년운세는 기한 없이 5,900원이다(2026-11-26 결정) — 할인 마감 표시가 없다
  await expect(card('2027 신년운세')).not.toContainText('할인 마감');

  // 비회원이 사지 않아도 되는 상품(질문권)을 골라 결제하면 로그인으로 보낸다
  await card('AI 상담 질문권 10회').click();
  await page.getByRole('button', { name: 'AI 상담 질문권 10회 결제하기' }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fmy%2Fpayments&reason=purchase/);
});

// BUG-05: 웹은 신년운세 연도를 항상 `올해 + 1` 로 정한다(YearlyPage 기본값, 내 사주·오늘 화면의 "신년운세" 바로가기).
// 2027-01-01 부터는 2028 신년운세로 연결되는데 report_newyear_2028 상품이 없어 결제 시트가 "지금 구매할 수 있는 상품이 없어요"가 되고,
// 판매 중인 2027 신년운세로 가는 길이 사라진다. (서버 reading.ts 는 10월부터 다음 해로 넘기는 규칙을 써서 서로 다르다)
test('1월에는 신년운세 바로가기가 그해(2027) 신년운세로 연결되고 구매할 수 있다', async ({ page, api }) => {
  await page.clock.setFixedTime(new Date('2027-01-15T10:00:00+09:00'));
  const guest = await guestViaApi(api);
  const profile = await createProfileViaApi(api, guest.accessToken, '서윤');
  await injectSession(page, guest);
  await page.goto(`/saju/${profile.id}`);
  await expect(page.getByRole('link', { name: '2027 신년운세' })).toBeVisible();
  await page.goto(`/yearly/${profile.id}`);
  await expect(page.getByRole('heading', { level: 1, name: '2027 신년운세' })).toBeVisible();
  await expect(page.getByRole('button', { name: /2027 신년운세 전체 보기 · [\d,]+원/ })).toBeVisible();
});
