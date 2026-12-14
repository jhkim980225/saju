/**
 * 운영(또는 지정한) 사이트 화면을 게스트 상태로 찍는다 — 디자인 아티팩트 갱신용.
 *
 * 사용법(저장소 루트에서):
 *   node .claude/skills/daldal-screens-sync/scripts/capture.cjs <출력 폴더> <이름=경로[:옵션]> ...
 *
 * 이름 앞글자로 화면 크기를 정한다: m-(390×844 휴대폰) · d-(1280×800 데스크톱) · pc-(1440×900 PC)
 * 경로 자리에 RESULT 를 쓰면 예시 사주(서윤, 1995-03-14 14:30 양력 여성)를 입력해 /result 까지 간다.
 * 옵션(쉼표로 여러 개): full(끝까지 스크롤해 긴 화면, 최대 2400px) · h=<높이>(창 높이) · max=<최대 높이>
 *
 * 예: node .../capture.cjs C:/tmp/shots m-landing=:full m-store=store:full d-store=store pc-result=RESULT
 *
 * 경로 앞의 '/' 는 빼고 쓴다(빈 값은 첫 화면). Git Bash 는 '=/store' 같은 인자를 윈도우 경로로 바꿔 버리기 때문이다.
 * '/' 를 꼭 쓰려면 MSYS_NO_PATHCONV=1 을 앞에 붙인다.
 *
 * 환경 변수 BASE 로 대상 주소를 바꾼다(기본 https://daldalsaju.com).
 * 사진은 deviceScaleFactor 2 로 찍으므로 CSS 높이는 사진 높이의 절반이다.
 */
const path = require('node:path');
const { chromium } = require(path.resolve(__dirname, '../../../../node_modules/playwright'));

const BASE = process.env.BASE || 'https://daldalsaju.com';
const SIZES = { m: [390, 844], d: [1280, 800], pc: [1440, 900] };

function parseArg(arg) {
  const eq = arg.indexOf('=');
  if (eq < 0) throw new Error(`형식 오류: ${arg} (이름=경로[:옵션])`);
  const name = arg.slice(0, eq);
  let rest = arg.slice(eq + 1);
  let opts = '';
  const colon = rest.lastIndexOf(':');
  if (colon >= 0) { opts = rest.slice(colon + 1); rest = rest.slice(0, colon); }
  const prefix = name.split('-')[0];
  if (!SIZES[prefix]) throw new Error(`이름은 m-·d-·pc- 로 시작해야 해요: ${name}`);
  const o = { full: false, h: SIZES[prefix][1], max: 2400 };
  for (const part of opts.split(',').filter(Boolean)) {
    if (part === 'full') o.full = true;
    else if (part.startsWith('h=')) o.h = Number(part.slice(2));
    else if (part.startsWith('max=')) o.max = Number(part.slice(4));
  }
  if (rest !== 'RESULT' && !rest.startsWith('/')) rest = '/' + rest;
  if (/^\/[A-Za-z]:/.test(rest) || rest.includes('Program Files')) throw new Error(`경로가 윈도우 경로로 바뀌었어요: ${rest} (앞의 / 를 빼거나 MSYS_NO_PATHCONV=1)`);
  return { name, url: rest, w: SIZES[prefix][0], ...o };
}

async function toResult(p) {
  await p.goto(BASE + '/input');
  await p.waitForTimeout(1000);
  await p.locator('#name').fill('서윤');
  await p.getByRole('radio', { name: '양력', exact: true }).click();
  await p.getByPlaceholder('예) 19950314').fill('19950314');
  await p.getByPlaceholder('예) 14:30').fill('14:30');
  await p.getByRole('radio', { name: '여성', exact: true }).click();
  await p.getByRole('button', { name: '다음', exact: true }).click();
  await p.waitForURL(/\/confirm$/);
  await p.getByRole('button', { name: '사주 풀이 보기' }).click();
  await p.waitForURL(/\/result$/);
  await p.getByText(/일주 · /).first().waitFor({ timeout: 20000 });
}

async function prep(p, full) {
  await p.waitForTimeout(800);
  // 공지 배너·안내 시트 닫기
  const close = p.locator('button[aria-label*="닫기"]').first();
  if (await close.count()) { await close.click().catch(() => {}); await p.waitForTimeout(300); }
  if (full) {
    // 끝까지 스크롤해 늦게 불러오는 그림을 불러온 뒤, 하단 탭 같은 고정 요소를 숨긴다(긴 사진 중간에 겹치지 않게)
    for (let y = 0; y < 6000; y += 400) { await p.evaluate((v) => window.scrollTo(0, v), y); await p.waitForTimeout(120); }
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.evaluate(() => { for (const el of document.querySelectorAll('body *')) if (getComputedStyle(el).position === 'fixed') el.style.display = 'none'; });
  }
  await p.waitForLoadState('networkidle').catch(() => {});
  await p.waitForTimeout(800);
}

(async () => {
  const [out, ...args] = process.argv.slice(2);
  if (!out || !args.length) { console.log('사용법: capture.cjs <출력 폴더> <이름=경로[:옵션]> ...'); process.exit(1); }
  const shots = args.map(parseArg);
  const b = await chromium.launch();
  let failed = 0;
  for (const s of shots) {
    const ctx = await b.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 2, locale: 'ko-KR', reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    try {
      if (s.url === 'RESULT') await toResult(p); else await p.goto(BASE + s.url, { waitUntil: 'networkidle' });
      await prep(p, s.full);
      let clip;
      if (s.full) {
        const H = await p.evaluate(() => document.documentElement.scrollHeight);
        clip = { x: 0, y: 0, width: s.w, height: Math.min(H, s.max) };
      }
      const file = path.join(out, `${s.name}.jpg`);
      await p.screenshot({ path: file, type: 'jpeg', quality: 82, fullPage: s.full, clip });
      const cssH = clip ? clip.height : s.h;
      console.log(`${s.name}\t${s.w}x${cssH} (CSS px)\t${file}`);
    } catch (e) {
      failed++;
      console.log(`FAIL\t${s.name}\t${e.message.split('\n')[0]}`);
    }
    await ctx.close();
  }
  await b.close();
  process.exit(failed ? 1 : 0);
})();
