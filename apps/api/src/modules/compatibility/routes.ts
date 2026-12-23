import { Hono } from 'hono';
import { calculateCompatibility, calculateSaju, type SajuChart } from '@saju/core';
import { compatLensOf, compatibilityRequestSchema, type CompatibilityDto } from '@saju/shared';
import { badRequest, unauthorized } from '../../lib/errors.js';
import { readJson, type AppEnv, type RouteKit } from '../../lib/http.js';
import { parse } from '../../lib/validate.js';
import { buildCompatibilitySections } from '../interpretation/reading.js';
import { birthDtoToInput } from '../profiles/service.js';

export function compatibilityRoutes({ ctx, optionalAuth }: RouteKit) {
  const { profiles, reports } = ctx.services;
  const app = new Hono<AppEnv>();

  /** 궁합 — 점수·요약은 무료, 상세는 구매 시 공개 */
  app.post('/', optionalAuth, async (c) => {
    const body = parse(compatibilityRequestSchema, await readJson(c));
    if (body.profileIdA && body.profileIdA === body.profileIdB) throw badRequest('서로 다른 두 사람을 선택해 주세요.');
    const user = c.get('user');
    const side = async (profileId: string | undefined, birth: typeof body.birthA, name: string | undefined, fallback: string): Promise<{ chart: SajuChart; name: string; id: string | null; relation: string | null }> => {
      if (profileId) {
        if (!user) throw unauthorized();
        const p = await profiles.getOwned(user.id, profileId);
        return { chart: profiles.chartOf(p), name: p.name, id: p.id, relation: p.relation };
      }
      return { chart: calculateSaju(birthDtoToInput(birth!)), name: name ?? fallback, id: null, relation: null };
    };
    const a = await side(body.profileIdA, body.birthA, body.nameA, '나');
    const b = await side(body.profileIdB, body.birthB, body.nameB, '상대');
    const result = calculateCompatibility(a.chart, b.chart);
    const unlocked = Boolean(user && a.id && b.id && (await reports.compatUnlocked(user.id, a.id, b.id)));
    const lensUnlocked = unlocked || Boolean(user && a.id && b.id && (await reports.compatMiniUnlocked(user.id, a.id, b.id)));
    // 관계 유형 — 고른 값이 없으면 상대 사주의 관계에서 정한다. 본인이 뒤쪽(b)이면 앞쪽(a)이 그 관계의 상대다
    const swap = b.relation === 'self' && a.relation !== 'self' && a.relation !== null;
    const lens = body.lens ?? compatLensOf(swap ? a.relation : b.relation) ?? 'romance';
    const built = buildCompatibilitySections(a.chart, b.chart, result, { a: a.name, b: b.name }, { unlocked, lensUnlocked, lens, swap });
    const pack = (x: typeof a) => ({ name: x.name, dayPillar: x.chart.pillars.day.ganzhi.hanja, zodiac: x.chart.zodiac.animal, chart: x.chart });
    // 잠겨 있으면 근거(factors)는 무료 요약에 쓰인 긍정 요인 2개까지만 — 유료 섹션 본문과 같은 내용이 새지 않게
    const visible = unlocked ? result : { ...result, factors: result.factors.filter((f) => f.tone === 'positive').slice(0, 2) };
    const dto: CompatibilityDto = { a: pack(a), b: pack(b), result: visible, gradeLabel: built.gradeLabel, headline: built.headline, sections: built.sections, locked: !unlocked, lens };
    return c.json(dto);
  });

  return app;
}
