import { Hono } from 'hono';
import type { AdminStatsDays } from '@saju/shared';
import { adminGuard, adminStatsDaysQuery } from '../../lib/admin.js';
import type { AppEnv, RouteKit } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';

/** 관리자 운영 상태(/admin/ops)와 대시보드 '확인할 일' — 웹 /admin/ops, /admin 화면이 쓴다 */
export function adminOpsRoutes({ ctx, optionalAuth, adminLimit }: RouteKit) {
  const app = new Hono<AppEnv>();
  const requireAdmin = adminGuard(ctx);

  app.get('/admin/ops', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    const { days } = parse(adminStatsDaysQuery, c.req.query());
    c.header('Cache-Control', 'no-store');
    return c.json(await ctx.services.adminOps.overview(days as AdminStatsDays));
  });

  app.get('/admin/todo', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    c.header('Cache-Control', 'no-store');
    return c.json(await ctx.services.adminOps.todo());
  });

  return app;
}
