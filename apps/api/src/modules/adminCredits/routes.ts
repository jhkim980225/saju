import { Hono } from 'hono';
import { adminCreditsQuery, type AdminStatsDays } from '@saju/shared';
import { adminGuard } from '../../lib/admin.js';
import type { AppEnv, RouteKit } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';

/** 관리자 질문권 집계 — 웹 /admin/credits 화면이 쓴다 */
export function adminCreditsRoutes({ ctx, optionalAuth, adminLimit }: RouteKit) {
  const app = new Hono<AppEnv>();
  const requireAdmin = adminGuard(ctx);

  app.get('/admin/credits', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    const { days } = parse(adminCreditsQuery, c.req.query());
    c.header('Cache-Control', 'no-store');
    return c.json(await ctx.services.adminCredits.summary(days as AdminStatsDays));
  });

  return app;
}
