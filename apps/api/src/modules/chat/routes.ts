import { Hono } from 'hono';
import { z } from 'zod';
import { CHAT_COUNSELORS, chatSendSchema } from '@saju/shared';
import { noContent, readJson, requireUser, type AppEnv, type RouteKit } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';

export function chatRoutes({ ctx, authenticate }: RouteKit) {
  const { chat } = ctx.services;
  const app = new Hono<AppEnv>();
  app.use('*', authenticate);

  /** 대화방 조회 — counselor 가 없으면 진의 방(상담사를 고르기 전의 옛 화면과 같은 대화) */
  const roomQuery = z.object({ profileId: z.string().max(64), counselor: z.enum(CHAT_COUNSELORS).optional() });

  app.get('/', async (c) => {
    const q = parse(roomQuery, c.req.query());
    return c.json(await chat.history(requireUser(c).id, q.profileId, q.counselor));
  });

  /** 상담사별 대화방 목록 — 다섯 상담사 순서대로 마지막 메시지(앞 80자)와 시각 */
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
