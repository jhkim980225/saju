/**
 * 상담 사주 요약 보강과 가입 보너스 공개 설정.
 * - chartSummary: 십성 무리의 세력·개수, 올해 세운, 다음 대운, 시간 모름 안내가 엔진 계산값 그대로 들어가고, 운의 등급 낱말과 점수는 없다
 * - GET /config: SIGNUP_BONUS_CREDITS 를 signupBonusCredits 로 내려 준다(기본 0)
 * - 가입 보너스가 1 이면 가입 직후 잔액 1, 원장에 '가입 축하 크레딧' 한 줄. 0 이면 잔액 0, 원장 없음
 * 외부 키 없이 돈다(AI 호출 없음).
 */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { calculateSaju, evaluateFortune, yearPillarOf } from '@saju/core';
import { GRADE_PLAIN_LABEL } from '@saju/shared';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { creditLedger } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { ganzhiInSummary } from '../src/modules/ai/personaChecks.js';
import { chartSummary } from '../src/modules/chat/service.js';
import { groupCount } from '../src/modules/interpretation/topicReportKit.js';
import { groupShare, rankTenGodGroups } from '../src/modules/interpretation/verdicts.js';

const BIRTH = { calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'male' } as const;
const NO_HOUR = { calendar: 'solar', year: 1995, month: 3, day: 14, gender: 'female' } as const;
const TODAY = { year: 2026, month: 12, day: 24 };
const line = (text: string, head: string) => text.split('\n').find((l) => l.startsWith(head));

describe('상담 사주 요약 — 시기 자료 보강', () => {
  const chart = calculateSaju(BIRTH);
  const text = chartSummary(chart, TODAY);

  it('십성 무리의 세력 1·2위와 개수가 엔진 계산값 그대로 들어간다', () => {
    const [first, second] = rankTenGodGroups(chart);
    const share = groupShare(chart);
    expect(text).toContain(`십성 무리 세력(달달사주 기준): 1위 ${first} ${share[first!]}%, 2위 ${second} ${share[second!]}%`);
    const count = groupCount(chart);
    expect(line(text, '십성 무리 개수')).toBe(`십성 무리 개수(일간 제외, 지지는 본기): 비겁 ${count.비겁} 식상 ${count.식상} 재성 ${count.재성} 관성 ${count.관성} 인성 ${count.인성}`);
    // 일간을 뺀 일곱 글자(시간을 알 때)
    expect(Object.values(count).reduce((a, b) => a + b, 0)).toBe(7);
  });

  it('올해 세운은 오늘 연도의 연주와 그 십성만 적고, 등급 낱말과 점수는 없다', () => {
    const ev = evaluateFortune(chart, yearPillarOf(2026), 'year-2026');
    const seun = line(text, '올해 세운');
    expect(seun).toBe(`올해 세운: 丙午(천간 ${ev.pillar.stemTenGod}/지지 ${ev.pillar.branchTenGod})`);
    expect(seun).not.toMatch(/\d/);
    // 새로 더한 줄 어디에도 운의 등급 낱말(달달사주 기준)이 없다
    const added = [line(text, '십성 무리 세력'), line(text, '십성 무리 개수'), seun, line(text, '대운')!.split(', 다음 대운')[1]].join('\n');
    for (const word of Object.values(GRADE_PLAIN_LABEL)) expect(added).not.toContain(word);
    expect(added).not.toMatch(/점|등급/);
    // 연도를 넘기면 그해 세운으로 바뀐다
    expect(chartSummary(chart, { year: 2027, month: 1, day: 1 })).toContain('올해 세운: 丁未(');
  });

  it('현재 대운 줄 끝에 다음 대운의 간지와 시작 연도가 붙는다 — 기존 형식은 그대로', () => {
    const cur = chart.daeun.periods.find((d) => 2026 >= d.startYear && 2026 <= d.endYear)!;
    const next = chart.daeun.periods.find((d) => d.startYear > 2026)!;
    expect(line(text, '대운')).toBe(
      `대운: 만 ${chart.daeun.startAge}세 시작, 현재 대운 ${cur.ganzhi.hanja}(${cur.startYear}~${cur.endYear}, ${cur.stemTenGod}), 다음 대운 ${next.ganzhi.hanja}(${next.startYear}~)`,
    );
    expect(next.startYear).toBe(cur.endYear + 1);
    // 대운이 시작되기 전에는 첫 대운이 다음 대운이고, 마지막 대운 뒤에는 붙지 않는다
    const first = chart.daeun.periods[0]!;
    expect(line(chartSummary(chart, { year: first.startYear - 1, month: 6, day: 1 }), '대운')).toContain(`현재 대운 미시작, 다음 대운 ${first.ganzhi.hanja}(${first.startYear}~)`);
    const last = chart.daeun.periods.at(-1)!;
    expect(line(chartSummary(chart, { year: last.endYear, month: 6, day: 1 }), '대운')).not.toContain('다음 대운');
  });

  it('기존 줄과 순서는 그대로이고, 새 간지(세운·다음 대운)도 답에서 말해도 되는 간지로 읽힌다', () => {
    const heads = text.split('\n').map((l) => l.split(':')[0]);
    expect(heads).toEqual(['성별', '사주(년/월/일/시)', '일간', '일주', '오행 개수', '신강약', '십성 무리 세력(달달사주 기준)', '십성 무리 개수(일간 제외, 지지는 본기)', '신살', '대운', '올해 세운', '오늘 날짜']);
    expect(text).not.toContain('태어난 시각 모름');
    const allowed = ganzhiInSummary(text);
    expect(allowed.has('병오')).toBe(true);
    const next = chart.daeun.periods.find((d) => d.startYear > 2026)!;
    expect(allowed.has(next.ganzhi.hangul)).toBe(true);
    // 요약에는 이름·이메일이 없다(상담 대상 이름은 지시문이 따로 붙인다)
    expect(text).not.toMatch(/@|이름/);
  });

  it('시간을 모르는 사주 — 시주 없이 계산했다는 안내 줄이 나오고, 무리 개수는 다섯 글자다', () => {
    const noHour = calculateSaju(NO_HOUR);
    const t = chartSummary(noHour, TODAY);
    expect(noHour.pillars.hour).toBeNull();
    expect(t.split('\n')[2]).toBe('태어난 시각 모름: 시주 없이 여섯 글자로 계산');
    expect(line(t, '사주(년/월/일/시)')).toContain('시주 모름');
    expect(Object.values(groupCount(noHour)).reduce((a, b) => a + b, 0)).toBe(5);
    expect(line(t, '올해 세운')).toMatch(/^올해 세운: 丙午\(천간 [가-힣]{2}\/지지 [가-힣]{2}\)$/);
  });
});

describe('가입 보너스 — 공개 설정과 지급', () => {
  const apps: Array<{ app: App; close: () => Promise<void> }> = [];
  async function boot(bonus?: string) {
    const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '', ...(bonus === undefined ? {} : { SIGNUP_BONUS_CREDITS: bonus }) });
    const { db, close } = createDb(':memory:');
    await runMigrations(db);
    await seedProducts(db);
    const app = await buildApp({ config, db });
    apps.push({ app, close });
    const api = async (method: 'GET' | 'POST', url: string, opts: { token?: string; body?: unknown } = {}) => {
      const res = await app.inject({
        method,
        url: `/api/v1${url}`,
        headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {},
        ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
      });
      return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
    };
    return { db, api };
  }
  let on: Awaited<ReturnType<typeof boot>>;
  let off: Awaited<ReturnType<typeof boot>>;
  let unset: Awaited<ReturnType<typeof boot>>;

  beforeAll(async () => {
    on = await boot('1');
    off = await boot('0');
    unset = await boot();
  });
  afterAll(async () => {
    for (const { app, close } of apps) {
      await app.close();
      await close();
    }
  });

  it('GET /config 가 설정값을 그대로 내려 준다 — 1 이면 1, 0 이거나 설정이 없으면 0', async () => {
    expect((await on.api('GET', '/config')).body.signupBonusCredits).toBe(1);
    expect((await off.api('GET', '/config')).body.signupBonusCredits).toBe(0);
    expect((await unset.api('GET', '/config')).body.signupBonusCredits).toBe(0);
  });

  it('보너스 1 — 가입 직후 잔액이 1 이고 원장에 가입 축하 크레딧 한 줄이 있다', async () => {
    const r = await on.api('POST', '/auth/signup', { body: { email: 'bonus-on@example.com', password: 'password1234' } });
    expect(r.status).toBe(201);
    const wallet = await on.api('GET', '/wallet', { token: r.body.accessToken });
    expect(wallet.body.credits).toBe(1);
    expect(wallet.body.freeCredits).toBe(1);
    expect(wallet.body.paidCredits).toBe(0);
    const rows = await on.db.select().from(creditLedger).where(eq(creditLedger.userId, r.body.user.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ delta: 1, reason: 'bonus', memo: '가입 축하 크레딧', balanceAfter: 1 });
  });

  it('보너스 1 — 게스트에서 가입해도 한 번만 받는다', async () => {
    const g = await on.api('POST', '/auth/guest', { body: { deviceId: 'chat-summary-guest-device-1' } });
    const r = await on.api('POST', '/auth/signup', { token: g.body.accessToken, body: { email: 'bonus-guest@example.com', password: 'password1234' } });
    expect(r.status).toBe(201);
    expect((await on.api('GET', '/wallet', { token: r.body.accessToken })).body.credits).toBe(1);
    const rows = await on.db.select().from(creditLedger).where(eq(creditLedger.userId, r.body.user.id));
    expect(rows.filter((x) => x.memo === '가입 축하 크레딧')).toHaveLength(1);
  });

  it('보너스 0 — 가입해도 잔액 0, 원장 없음(지금과 같다)', async () => {
    const r = await off.api('POST', '/auth/signup', { body: { email: 'bonus-off@example.com', password: 'password1234' } });
    expect(r.status).toBe(201);
    expect((await off.api('GET', '/wallet', { token: r.body.accessToken })).body.credits).toBe(0);
    expect(await off.db.select().from(creditLedger).where(eq(creditLedger.userId, r.body.user.id))).toHaveLength(0);
  });
});
