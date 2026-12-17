import { Hono } from 'hono';
import { adminGuard } from '../../lib/admin.js';
import type { AppEnv, RouteKit } from '../../lib/http.js';

/** 관리자 마케팅 집계 — 웹 /admin/marketing 화면이 쓴다. 숫자만 돌려준다(회원 목록·내보내기 없음) */
export function adminMarketingRoutes({ ctx, optionalAuth, adminLimit }: RouteKit) {
  const app = new Hono<AppEnv>();
  const requireAdmin = adminGuard(ctx);

  app.get('/admin/marketing', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    c.header('Cache-Control', 'no-store');
    return c.json(await ctx.services.adminMarketing.overview());
  });

  return app;
}
