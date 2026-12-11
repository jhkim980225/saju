import { Hono } from 'hono';
import { z } from 'zod';
import { ADMIN_STATS_DAYS, type AdminStatsDays } from '@saju/shared';
import { adminGuard } from '../../lib/admin.js';
import type { AppEnv, RouteKit } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';

/** 관리자 통계 — 웹 /admin 화면이 쓴다 */
export function opsRoutes({ ctx, optionalAuth, adminLimit }: RouteKit) {
  const app = new Hono<AppEnv>();
  const requireAdmin = adminGuard(ctx);
  const query = z.object({
    days: z.coerce
      .number()
      .int()
      .refine((d): d is AdminStatsDays => (ADMIN_STATS_DAYS as readonly number[]).includes(d), '기간은 7·14·30일 중에서 골라 주세요.')
      .default(7),
  });

  app.get('/admin/stats', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    const { days } = parse(query, c.req.query());
    c.header('Cache-Control', 'no-store');
    return c.json(await ctx.services.ops.stats(days as AdminStatsDays));
  });

  return app;
}
