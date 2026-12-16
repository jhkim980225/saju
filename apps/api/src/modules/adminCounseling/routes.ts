import { Hono } from 'hono';
import { adminCounselingQuery, type AdminStatsDays } from '@saju/shared';
import { adminGuard } from '../../lib/admin.js';
import type { AppEnv, RouteKit } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';

/** 관리자 상담 이용 현황 — 웹 /admin/counseling 화면이 쓴다. 개수만 돌려준다(대화 내용·이메일·이름 없음) */
export function adminCounselingRoutes({ ctx, optionalAuth, adminLimit }: RouteKit) {
  const app = new Hono<AppEnv>();
  const requireAdmin = adminGuard(ctx);

  app.get('/admin/counseling', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    const { days } = parse(adminCounselingQuery, c.req.query());
    c.header('Cache-Control', 'no-store');
    return c.json(await ctx.services.adminCounseling.summary(days as AdminStatsDays));
  });

  return app;
}
