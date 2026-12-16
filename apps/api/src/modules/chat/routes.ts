import { Hono } from 'hono';
import { z } from 'zod';
import { CHAT_COUNSELORS, chatSendSchema, type ChatCounselorsDto } from '@saju/shared';
import { noContent, readJson, requireUser, type AppEnv, type RouteKit } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';

export function chatRoutes({ ctx, authenticate }: RouteKit) {
  const { chat } = ctx.services;
  const app = new Hono<AppEnv>();

  /**
   * 목록에 보이는 상담사(공개, 로그인 불필요) — 관리자가 숨긴 상담사는 빠진다. 아래 authenticate 보다 먼저 붙여 인증을 거치지 않는다.
   * 관리자가 바꾼 뒤 1분 안에 반영되게 짧게 캐시한다
   */
  app.get('/counselors', async (c) => {
    c.header('Cache-Control', 'public, max-age=60');
    return c.json({ counselors: await ctx.services.counselorSettings.visibleList() } satisfies ChatCounselorsDto);
  });

  app.use('*', authenticate);

  /** 대화방 조회 — counselor 가 없으면 진의 방(상담사를 고르기 전의 옛 화면과 같은 대화) */
  const roomQuery = z.object({ profileId: z.string().max(64), counselor: z.enum(CHAT_COUNSELORS).optional() });

  app.get('/', async (c) => {
    const q = parse(roomQuery, c.req.query());
    return c.json(await chat.history(requireUser(c).id, q.profileId, q.counselor));
  });

  /** 상담사별 대화방 목록 — 네 상담사 순서대로 마지막 메시지(앞 80자)와 시각 */
  app.get('/rooms', async (c) => {
    const q = parse(z.object({ profileId: z.string().max(64) }), c.req.query());
    return c.json(await chat.rooms(requireUser(c).id, q.profileId));
  });

  app.post('/', async (c) => {
    const body = parse(chatSendSchema, await readJson(c));
    return c.json(await chat.send(requireUser(c).id, body));
  });

  /** 대화 지우기 — 그 상담사의 방만 지운다(counselor 가 없으면 진의 방) */
  app.delete('/', async (c) => {
    const q = parse(roomQuery, c.req.query());
    await chat.clear(requireUser(c).id, q.profileId, q.counselor);
    return noContent(c);
  });

  return app;
}
