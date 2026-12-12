import { Hono } from 'hono';
import { z } from 'zod';
import { adminInquiryListQuery, adminInquiryUpdateSchema, idString, inquiryCreateSchema } from '@saju/shared';
import { adminGuard } from '../../lib/admin.js';
import { readJson, requireUser, type AppEnv, type RouteKit } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';

/**
 * 문의하기 — docs/features/support.md.
 * 사용자: /support/inquiries(게스트 토큰도 된다). 문의 남기기는 접속 IP 당 60초 10회(supportLimit)에 계정당 1시간 5건·24시간 10건(서비스).
 * 관리자: /admin/inquiries(관리자만, adminLimit). 응답은 Cache-Control: no-store
 */
export function supportRoutes({ ctx, authenticate, optionalAuth, adminLimit, supportLimit }: RouteKit) {
  const { support } = ctx.services;
  const app = new Hono<AppEnv>();
  const requireAdmin = adminGuard(ctx);
  const idParam = z.object({ id: idString });

  /** 문의 남기기 */
  app.post('/support/inquiries', supportLimit, authenticate, async (c) => {
    const body = parse(inquiryCreateSchema, await readJson(c));
    return c.json(await support.create(requireUser(c).id, body), 201);
  });

  /** 내 문의 내역(최근 100건) */
  app.get('/support/inquiries', authenticate, async (c) => c.json(await support.listMine(requireUser(c).id)));

  /** 내 문의 하나(본문·답변) */
  app.get('/support/inquiries/:id', authenticate, async (c) => {
    const { id } = parse(idParam, c.req.param());
    return c.json(await support.getMine(requireUser(c).id, id));
  });

  // ── 관리자 ─────────────────────────────────────────────
  app.get('/admin/inquiries', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    c.header('Cache-Control', 'no-store');
    return c.json(await support.adminList(parse(adminInquiryListQuery, c.req.query())));
  });

  app.get('/admin/inquiries/:id', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    const { id } = parse(idParam, c.req.param());
    c.header('Cache-Control', 'no-store');
    return c.json(await support.adminDetail(id));
  });

  /** 답변 쓰기·상태 바꾸기 */
  app.patch('/admin/inquiries/:id', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    const { id } = parse(idParam, c.req.param());
    const body = parse(adminInquiryUpdateSchema, await readJson(c));
    c.header('Cache-Control', 'no-store');
    return c.json(await support.adminUpdate(id, body));
  });

  return app;
}
