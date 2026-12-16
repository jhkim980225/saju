import { Hono } from 'hono';
import { adminGuard } from '../../lib/admin.js';
import type { AppEnv, RouteKit } from '../../lib/http.js';

/** 관리자 콘텐츠 점검 — 웹 /admin/content 가 쓴다. 상품·결제창 연결 여부와 마감이 있는 일 */
export function adminContentRoutes({ ctx, optionalAuth, adminLimit }: RouteKit) {
  const app = new Hono<AppEnv>();
  const requireAdmin = adminGuard(ctx);

  app.get('/admin/content', adminLimit, optionalAuth, (c) => {
    requireAdmin(c);
    c.header('Cache-Control', 'no-store');
    return c.json(ctx.services.adminContent.overview());
  });

  return app;
}
