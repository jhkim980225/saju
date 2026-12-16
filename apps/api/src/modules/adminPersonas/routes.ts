import { Hono } from 'hono';
import { z } from 'zod';
import { CHAT_COUNSELORS, adminPersonaVisibilitySchema } from '@saju/shared';
import { adminGuard } from '../../lib/admin.js';
import { readJson, type AppEnv, type Ctx, type RouteKit } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';

/**
 * 관리자 페르소나(/admin/personas) — 정의·지시문 보기, 목록에 보이기, 말투 점검(예시 질문 수만큼 실제 모델 호출).
 * 모두 관리자만, 관리자 요청 수 제한(adminLimit), 응답은 저장하지 않는다(no-store)
 */
export function adminPersonasRoutes({ ctx, optionalAuth, adminLimit }: RouteKit) {
  const app = new Hono<AppEnv>();
  const requireAdmin = adminGuard(ctx);
  const counselorParam = z.object({ counselor: z.enum(CHAT_COUNSELORS, { message: '상담사를 찾을 수 없어요.' }) });
  const evalParam = counselorParam.extend({ id: z.string().min(1).max(64) });
  /** 바꾼·실행한 관리자 — 관리자 토큰(x-admin-token)으로 부르면 사용자가 없어 null */
  const adminIdOf = (c: Ctx) => c.get('user')?.id ?? null;

  app.get('/admin/personas', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    c.header('Cache-Control', 'no-store');
    return c.json(await ctx.services.adminPersonas.overview());
  });

  app.patch('/admin/personas/:counselor', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    const { counselor } = parse(counselorParam, c.req.param());
    const { visible } = parse(adminPersonaVisibilitySchema, await readJson(c));
    c.header('Cache-Control', 'no-store');
    return c.json(await ctx.services.adminPersonas.setVisible(counselor, visible, adminIdOf(c)));
  });

  app.post('/admin/personas/:counselor/eval', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    const { counselor } = parse(counselorParam, c.req.param());
    c.header('Cache-Control', 'no-store');
    return c.json(await ctx.services.adminPersonas.runEval(counselor, adminIdOf(c)));
  });

  app.get('/admin/personas/:counselor/evals/:id', adminLimit, optionalAuth, async (c) => {
    requireAdmin(c);
    const { counselor, id } = parse(evalParam, c.req.param());
    c.header('Cache-Control', 'no-store');
    return c.json(await ctx.services.adminPersonas.evalDetail(counselor, id));
  });

  return app;
}
