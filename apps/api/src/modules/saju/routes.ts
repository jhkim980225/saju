import { Hono } from 'hono';
import { z } from 'zod';
import { calculateSaju, computePillars, dayPillarOf, ganzhiHanja, isValidSolarDate, solarTermsOfYear, solarToLunar, utcToZoned, yearPillarOf, type SajuChart } from '@saju/core';
import { chartRequestSchema, type ManseDto, type SampleReportDto } from '@saju/shared';
import { unauthorized } from '../../lib/errors.js';
import { readJson, type AppContext, type AppEnv, type AuthUser, type RouteKit } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';
import { buildBasicReading, yearList, type ReadingAccess } from '../interpretation/reading.js';
import { buildSajuAnalysis } from '../interpretation/report.js';
import { birthDtoToInput } from '../profiles/service.js';

/** birth 또는 profileId 로 원국 계산. profileId 는 로그인 필요 */
export async function resolveChart(
  ctx: AppContext,
  user: AuthUser | null,
  body: z.output<typeof chartRequestSchema>,
): Promise<{ chart: SajuChart; profileId: string | null; name: string | null }> {
  if (body.profileId) {
    if (!user) throw unauthorized();
    const p = await ctx.services.profiles.getOwned(user.id, body.profileId);
    return { chart: ctx.services.profiles.chartOf(p), profileId: p.id, name: p.name };
  }
  return { chart: calculateSaju(birthDtoToInput(body.birth!)), profileId: null, name: body.name ?? null };
}

export function todayInSeoul(): { year: number; month: number; day: number } {
  const t = utcToZoned(Date.now(), 'Asia/Seoul');
  return { year: t.year, month: t.month, day: t.day };
}

export const parseDate = (s: string) => {
  const [year, month, day] = s.split('-').map(Number) as [number, number, number];
  return { year, month, day };
};
export const dateQuery = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, '날짜는 YYYY-MM-DD 형식이어야 해요.')
  .refine((s) => {
    const d = parseDate(s);
    return d.year >= 1900 && d.year <= 2100 && isValidSolarDate(d.year, d.month, d.day);
  }, '존재하지 않는 날짜예요.');

/** 견본 리포트의 예시 사주 — 실제 사용자와 상관없는 임의의 날짜다 */
const SAMPLE_BIRTH = { calendar: 'solar', year: 1994, month: 5, day: 17, isLeapMonth: false, hour: 9, minute: 30, gender: 'female' } as const;
const SAMPLE_SUBJECT = '1994년 5월 17일(양력) 오전 9시 30분에 태어난 여성의 예시 사주';

export function sajuRoutes({ ctx, optionalAuth }: RouteKit) {
  const app = new Hono<AppEnv>();

  /** 만세력 원국 계산 (무료, 비회원 가능) */
  app.post('/chart', optionalAuth, async (c) => {
    const body = parse(chartRequestSchema, await readJson(c));
    return c.json((await resolveChart(ctx, c.get('user'), body)).chart);
  });

  /** 기본 풀이 — 구매 여부에 따라 유료 섹션 잠금 */
  app.post('/reading', optionalAuth, async (c) => {
    const body = parse(chartRequestSchema, await readJson(c));
    const user = c.get('user');
    const { chart, profileId, name } = await resolveChart(ctx, user, body);
    const access: ReadingAccess = user && profileId ? await ctx.services.reports.access(user.id, profileId) : 'none';
    // 잠금 섹션을 열어 보여 주는 순간 — 그 권한을 준 주문을 '열어 봄'으로 표시한다(환불 요청 판정). 평생 권한은 미니 섹션도 함께 연다
    if (user && profileId && access !== 'none') {
      await ctx.services.commerce.markOpened(user.id, access === 'full' ? [`report:lifetime:${profileId}`, `report:mini:${profileId}`] : [`report:mini:${profileId}`]);
    }
    return c.json(buildBasicReading(chart, { access, name }));
  });

  /**
   * 평생 사주분석서 견본 — 예시 사주(고정)로 실제 리포트와 같은 규칙 기반 본문을 만든다. 로그인·결제 없이 누구나 본다.
   * 예시 사람의 사주라 사는 사람의 풀이를 미리 내주는 것이 아니다. AI 다듬기는 하지 않는다(비용이 들지 않게).
   */
  app.get('/sample-report', (c) => {
    const chart = calculateSaju(birthDtoToInput(SAMPLE_BIRTH));
    const body: SampleReportDto = {
      title: '평생 사주분석서 견본',
      subject: SAMPLE_SUBJECT,
      sections: buildSajuAnalysis(chart, new Date(), null),
      chart,
    };
    c.header('Cache-Control', 'public, max-age=3600');
    return c.json(body);
  });

  /** 세운 목록 (연도별 점수) */
  app.post('/years', optionalAuth, async (c) => {
    const body = parse(chartRequestSchema, await readJson(c));
    const q = parse(
      z.object({ from: z.coerce.number().int().min(1900).max(2100).optional(), to: z.coerce.number().int().min(1900).max(2100).optional() }),
      c.req.query(),
    );
    const { chart } = await resolveChart(ctx, c.get('user'), body);
    // 기본 범위의 기준 연도는 KST — Worker 의 시계(UTC)로 정하면 1월 1일 0~9시(KST)에 전년도가 기준이 된다
    const now = todayInSeoul().year;
    const from = q.from ?? now - 2;
    const to = Math.min(q.to ?? now + 7, from + 30);
    return c.json(yearList(chart, from, to));
  });

  /** 만세력 — 특정 날짜의 년·월·일 간지와 그 해 절기 */
  app.get('/manse', (c) => {
    const q = parse(z.object({ date: dateQuery.optional() }), c.req.query());
    const d = q.date ? parseDate(q.date) : todayInSeoul();
    const raw = computePillars({ calendar: 'solar', ...d, hour: 12, minute: 0, gender: 'male', timeCorrection: 'clock' });
    const dp = dayPillarOf(d);
    const yp = yearPillarOf(raw.sajuYear);
    const dto: ManseDto = {
      date: `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`,
      lunar: solarToLunar(d),
      yearPillar: ganzhiHanja(yp.stem, yp.branch),
      monthPillar: ganzhiHanja(raw.month.stem, raw.month.branch),
      dayPillar: ganzhiHanja(dp.stem, dp.branch),
      solarTerms: solarTermsOfYear(d.year).map((t) => ({ name: t.name, at: new Date(t.utcMs).toISOString() })),
    };
    return c.json(dto);
  });

  return app;
}
