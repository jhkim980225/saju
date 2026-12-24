import { Hono } from 'hono';
import { z } from 'zod';
import { calculateSaju } from '@saju/core';
import { birthInputSchema, fortuneMonthRequestSchema } from '@saju/shared';
import { unauthorized } from '../../lib/errors.js';
import { readJson, requireUser, type AppEnv, type RouteKit } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';
import { buildDailyFortune, buildYearlyFortune, targetFortuneYear } from '../interpretation/reading.js';
import { birthDtoToInput } from '../profiles/service.js';
import { dateQuery, parseDate, todayInSeoul } from '../saju/routes.js';
import { assertMonthInRange, buildFortuneMonth } from './service.js';

export function fortuneRoutes({ ctx, authenticate, optionalAuth }: RouteKit) {
  const { profiles, reports } = ctx.services;
  const app = new Hono<AppEnv>();

  /** 오늘의 운세 — 저장된 프로필 기준 (프로필 미지정 시 대표 프로필) */
  app.get('/daily', authenticate, async (c) => {
    const q = parse(z.object({ profileId: z.string().max(64).optional(), date: dateQuery.optional() }), c.req.query());
    const user = requireUser(c);
    const profile = q.profileId ? await profiles.getOwned(user.id, q.profileId) : await profiles.primary(user.id);
    if (!profile) return c.json({ needsProfile: true });
    return c.json(buildDailyFortune(profiles.chartOf(profile), q.date ? parseDate(q.date) : todayInSeoul(), profile.id, profile.name));
  });

  /** 오늘의 운세 — 비회원(생년월일 직접 입력). name 은 풀이에서 부를 이름(선택) */
  app.post('/daily', async (c) => {
    const body = parse(z.object({ birth: birthInputSchema, date: dateQuery.optional(), name: z.string().max(20).optional() }), await readJson(c));
    return c.json(buildDailyFortune(calculateSaju(birthDtoToInput(body.birth)), body.date ? parseDate(body.date) : todayInSeoul(), null, body.name ?? null));
  });

  /**
   * 이달의 흐름 — 한 달 치 날마다 총운 점수·등급·한 줄(오늘의 운세와 같은 계산, 전부 무료).
   * 저장한 사주(profileId, 로그인 필요) 또는 비회원 생년월일(birth). 지난달~다음 달만 받는다.
   */
  app.post('/month', optionalAuth, async (c) => {
    const body = parse(fortuneMonthRequestSchema, await readJson(c));
    assertMonthInRange(body.year, body.month, todayInSeoul());
    if (body.profileId) {
      const user = c.get('user');
      if (!user) throw unauthorized();
      const profile = await profiles.getOwned(user.id, body.profileId);
      return c.json(buildFortuneMonth(profiles.chartOf(profile), body.year, body.month, profile.id));
    }
    return c.json(buildFortuneMonth(calculateSaju(birthDtoToInput(body.birth!)), body.year, body.month, null));
  });

  /** 신년운세 — 미구매 시 총운과 첫 두 달만 열고, 분야 섹션은 점수·목차·사실 한 줄만 보낸다. ownsLifetime 은 결제 전 겹침 안내용(이 프로필의 평생 사주분석서 권한 보유 여부)이다 */
  app.get('/yearly', authenticate, async (c) => {
    const q = parse(z.object({ profileId: z.string().max(64), year: z.coerce.number().int().min(1900).max(2100).optional() }), c.req.query());
    const user = requireUser(c);
    const profile = await profiles.getOwned(user.id, q.profileId);
    const year = q.year ?? targetFortuneYear();
    const [unlocked, ownsLifetime] = await Promise.all([reports.yearlyUnlocked(user.id, profile.id, year), reports.lifetimeOwned(user.id, profile.id)]);
    return c.json({ ...buildYearlyFortune(profiles.chartOf(profile), year, unlocked, profile.name), ownsLifetime });
  });

  return app;
}
