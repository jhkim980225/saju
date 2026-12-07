import { Hono } from 'hono';
import { z } from 'zod';
import { compatInviteAcceptSchema, compatInviteCreateSchema, compatInviteLookupSchema, idString } from '@saju/shared';
import { readJson, requireUser, type AppEnv, type RouteKit } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';

/**
 * 궁합 초대 링크 — docs/features/compatibility.md 「궁합 초대 링크」.
 * 토큰은 주소(경로·쿼리)가 아니라 본문으로 받는다 — 요청 로그에 남지 않게. 조회·받기는 접속 IP 당 60초 10회(inviteLimit)
 */
export function compatInviteRoutes({ ctx, authenticate, optionalAuth, inviteLimit }: RouteKit) {
  const { compatInvites } = ctx.services;
  const app = new Hono<AppEnv>();
  const idParam = z.object({ id: idString });

  /** 내 초대 목록(보낸 초대·받아서 연결한 초대) */
  app.get('/', authenticate, async (c) => c.json(await compatInvites.listMine(requireUser(c).id)));

  /** 초대 만들기 — 게스트도 된다(내 사주가 있어야 한다) */
  app.post('/', authenticate, async (c) => {
    const body = parse(compatInviteCreateSchema, await readJson(c));
    return c.json(await compatInvites.create(requireUser(c).id, body.profileId, body.inviterLabel), 201);
  });

  /** 초대 링크로 공개 정보 보기 — 로그인 없이도 된다 */
  app.post('/lookup', inviteLimit, optionalAuth, async (c) => {
    const { token } = parse(compatInviteLookupSchema, await readJson(c));
    return c.json(await compatInvites.lookup(token, c.get('user')?.id));
  });

  /** 초대 받기 — 결과 공유 동의 필수. 게스트 토큰도 된다 */
  app.post('/accept', inviteLimit, authenticate, async (c) => {
    const body = parse(compatInviteAcceptSchema, await readJson(c));
    return c.json(await compatInvites.accept(requireUser(c).id, body.token, body.profileId, body.inviteeLabel));
  });

  /** 링크 다시 만들기(초대한 사람, 연결 전) — 전 링크는 열리지 않는다 */
  app.post('/:id/link', authenticate, async (c) => {
    const { id } = parse(idParam, c.req.param());
    return c.json(await compatInvites.reissueLink(requireUser(c).id, id), 201);
  });

  /** 초대로 본 궁합 결과(초대한 사람·받은 사람) */
  app.get('/:id/result', authenticate, async (c) => {
    const { id } = parse(idParam, c.req.param());
    return c.json(await compatInvites.result(requireUser(c).id, id));
  });

  /** 공유 그만두기(받은 사람) */
  app.post('/:id/revoke', authenticate, async (c) => {
    const { id } = parse(idParam, c.req.param());
    await compatInvites.revoke(requireUser(c).id, id);
    return c.body(null, 204);
  });

  /** 초대 지우기(초대한 사람) */
  app.delete('/:id', authenticate, async (c) => {
    const { id } = parse(idParam, c.req.param());
    await compatInvites.remove(requireUser(c).id, id);
    return c.body(null, 204);
  });

  return app;
}
