import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { ADMIN_STATS_DAYS, type AdminStatsDays } from '@saju/shared';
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

/** 관리자 통계·운영 상태의 기간 쿼리 — 7·14·30일(ADMIN_STATS_DAYS) 가운데 하나, 없으면 7일 */
export const adminStatsDaysQuery = z.object({
  days: z.coerce
    .number()
    .int()
    .refine((d): d is AdminStatsDays => (ADMIN_STATS_DAYS as readonly number[]).includes(d), '기간은 7·14·30일 중에서 골라 주세요.')
    .default(7),
});
