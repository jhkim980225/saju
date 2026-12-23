import { Hono } from 'hono';
import type { AdminStatsDays } from '@saju/shared';
import { adminGuard, adminStatsDaysQuery } from '../../lib/admin.js';
import type { AppEnv, RouteKit } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';

/** 관리자 통계 — 웹 /admin 화면이 쓴다 */
export function opsRoutes({ ctx, optionalAuth, adminLimit }: RouteKit) {
  const app = new Hono<AppEnv>();
  const requireAdmin = adminGuard(ctx);

  app.get('/admin/stats', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    const { days } = parse(adminStatsDaysQuery, c.req.query());
    c.header('Cache-Control', 'no-store');
    return c.json(await ctx.services.ops.stats(days as AdminStatsDays));
  });

  return app;
}
