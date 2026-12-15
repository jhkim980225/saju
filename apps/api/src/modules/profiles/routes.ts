import { Hono } from 'hono';
import { z } from 'zod';
import { profileCreateSchema, profileUpdateSchema } from '@saju/shared';
import { noContent, readJson, requireUser, type AppEnv, type RouteKit } from '../../lib/http.js';
import { safeErrorText } from '../../lib/log.js';
import { parse } from '../../lib/validate.js';

const idParam = z.object({ id: z.string().min(1).max(64) });

export function profileRoutes({ ctx, authenticate }: RouteKit) {
  const { profiles, commerce } = ctx.services;
  const app = new Hono<AppEnv>();
  app.use('*', authenticate);

  app.get('/', async (c) => c.json((await profiles.list(requireUser(c).id)).map((p) => profiles.toDto(p))));

  app.post('/', async (c) => {
    const body = parse(profileCreateSchema, await readJson(c));
    const userId = requireUser(c).id;
    const created = await profiles.create(userId, body);
    // 사주 없이 먼저 결제해 둔 리포트가 있으면 처음 저장한 이 사주로 연다(commerce.assignPendingToFirstProfile).
    // DB 의 일시 오류에 대비해 한 번 더 해 보고, 그래도 실패하면 사주 저장은 끝낸다 — 남은 주문은 마이·보관함·상점의 안내에서 사주를 골라 다시 정할 수 있다
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await commerce.assignPendingToFirstProfile(userId, created.id);
        break;
      } catch (e) {
        console.error(`[profiles] 먼저 결제한 리포트의 대상 지정 실패(${attempt}번째)`, safeErrorText(e));
      }
    }
    return c.json(profiles.toDto(created), 201);
  });

  app.get('/:id', async (c) => {
    const { id } = parse(idParam, c.req.param());
    return c.json(profiles.toDto(await profiles.getOwned(requireUser(c).id, id)));
  });

  app.patch('/:id', async (c) => {
    const { id } = parse(idParam, c.req.param());
    const body = parse(profileUpdateSchema, await readJson(c));
    return c.json(profiles.toDto(await profiles.update(requireUser(c).id, id, body)));
  });

  app.delete('/:id', async (c) => {
    const { id } = parse(idParam, c.req.param());
    const userId = requireUser(c).id;
    await profiles.getOwned(userId, id);
    // 지우면 출생 정보가 사라져 산 리포트를 다시 만들 수 없다 — 아직 만들지 않은 리포트를 먼저 만들어 보관함에 남긴다
    await ctx.services.reports.materializeForProfile(userId, id);
    await profiles.remove(userId, id);
    return noContent(c);
  });

  return app;
}
