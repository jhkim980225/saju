import { Hono } from 'hono';
import { requireUser, type AppEnv, type RouteKit } from '../../lib/http.js';

export function attendanceRoutes({ ctx, authenticate }: RouteKit) {
  const { attendance } = ctx.services;
  const app = new Hono<AppEnv>();

  /**
   * 오늘(KST) 출석 — 오늘의 운세 화면을 열 때 웹이 자동으로 부른다(버튼 없음). 같은 날 여러 번 불러도 출석·지급은 한 번이다.
   * 로그인한 회원만 출석한다 — 게스트 토큰은 서비스가 403 으로 거절한다(docs/decisions/2026-12-attendance-members-only.md)
   */
  app.post('/check', authenticate, async (c) => c.json(await attendance.check(requireUser(c).id)));

  return app;
}
