import { Hono } from 'hono';
import { z } from 'zod';
import { giftLookupSchema, giftRedeemSchema, idString } from '@saju/shared';
import { readJson, requireUser, type AppEnv, type RouteKit } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';

/**
 * 선물하기 — docs/features/gift.md.
 * 토큰은 주소(경로·쿼리)가 아니라 본문으로 받는다 — 요청 로그에 남지 않게. 조회·받기는 접속 IP 당 60초 10회(giftLimit)
 */
export function giftRoutes({ ctx, authenticate, optionalAuth, giftLimit }: RouteKit) {
  const { gifts } = ctx.services;
  const app = new Hono<AppEnv>();

  /** 산 사람의 선물 목록 */
  app.get('/', authenticate, async (c) => c.json(await gifts.listMine(requireUser(c).id)));

  /** 선물 링크 만들기(다시 만들면 전 링크는 열리지 않는다) */
  app.post('/:id/link', authenticate, async (c) => {
    const { id } = parse(z.object({ id: idString }), c.req.param());
    return c.json(await gifts.issueLink(requireUser(c).id, id), 201);
  });

  /** 선물 링크로 공개 정보 보기 — 로그인 없이도 된다 */
  app.post('/lookup', giftLimit, optionalAuth, async (c) => {
    const { token } = parse(giftLookupSchema, await readJson(c));
    return c.json(await gifts.lookup(token, c.get('user')?.id));
  });

  /** 선물 받기 — 게스트 토큰도 된다(가입하면 게스트 데이터와 함께 이어진다) */
  app.post('/redeem', giftLimit, authenticate, async (c) => {
    const body = parse(giftRedeemSchema, await readJson(c));
    return c.json(await gifts.redeem(requireUser(c).id, body.token, body.profileId));
  });

  return app;
}
