import { createHash, timingSafeEqual } from 'node:crypto';
import { forbidden } from './errors.js';
import type { Ctx, RouteKit } from './http.js';

/**
 * 관리자 확인 — x-admin-token 헤더가 ADMIN_API_TOKEN 과 같거나, 로그인한 회원의 role 이 admin 이면 통과한다.
 * 라우트에 optionalAuth 를 먼저 걸어 c.get('user') 가 채워져 있어야 한다
 */
export function adminGuard(ctx: RouteKit['ctx']) {
  return (c: Ctx) => {
    const token = c.req.header('x-admin-token');
    const expected = ctx.config.ADMIN_API_TOKEN;
    const digest = (v: string) => createHash('sha256').update(v).digest();
    const byToken = Boolean(expected) && typeof token === 'string' && timingSafeEqual(digest(token), digest(expected!));
    if (!byToken && c.get('user')?.role !== 'admin') throw forbidden('관리자만 사용할 수 있어요.');
  };
}
