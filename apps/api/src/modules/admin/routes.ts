import { Hono } from 'hono';
import { z } from 'zod';
import { adminOrderListQuery, adminUserListQuery } from '@saju/shared';
import { adminGuard } from '../../lib/admin.js';
import type { AppEnv, RouteKit } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';

/** 관리자 회원·주문 조회 — 웹 /admin/users, /admin/orders 화면이 쓴다. 환불·질문권 지급은 commerce/routes.ts */
export function adminRoutes({ ctx, optionalAuth, adminLimit }: RouteKit) {
  const app = new Hono<AppEnv>();
  const requireAdmin = adminGuard(ctx);
  const idParam = z.object({ id: z.string().min(1).max(64) });

  app.get('/admin/users', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    c.header('Cache-Control', 'no-store');
    return c.json(await ctx.services.admin.listUsers(parse(adminUserListQuery, c.req.query())));
  });

  app.get('/admin/users/:id', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    const { id } = parse(idParam, c.req.param());
    c.header('Cache-Control', 'no-store');
    return c.json(await ctx.services.admin.userDetail(id));
  });

  app.get('/admin/orders', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    c.header('Cache-Control', 'no-store');
    return c.json(await ctx.services.admin.listOrders(parse(adminOrderListQuery, c.req.query())));
  });

  return app;
}
