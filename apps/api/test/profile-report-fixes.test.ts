/**
 * 사주·프로필·리포트 알려진 이슈의 회귀 테스트 (2026-11-26 수정분, AI 키 없음 → 규칙 기반 최종본)
 * - 프로필: PATCH 의 관계 유지, 대표 넘기기, 50개 제한 동시 요청, 택일 구매 뒤 출생 정보 수정 차단
 * - 만세력: /saju/years 기본 범위의 KST 기준 연도
 * - 리포트: 궁합 A×B·B×A 재사용과 동시 생성, 상품 없는 연도, 낡은 저장본 갱신, 평생 권한이 있는 프로필의 미니 구매 차단,
 *   프로필 삭제 전 산 리포트 만들어 두기, 무료 궁합의 같은 프로필 두 번
 * - 신년운세(2026-12 구성 변경): yearNatal 섹션이 없는 옛 저장본은 열 때 한 번 새 본문으로 바뀐다(AI 가 켜져 있으면 다듬기도 한 번 다시 돈다),
 *   GET /fortune/yearly 의 ownsLifetime(이 프로필의 평생 사주분석서 권한이 있을 때만 true), 잠긴 응답에 리포트 본문이 실리지 않는다.
 *   Anthropic SDK 는 vi.mock 으로 바꿔 끼운다(네트워크 없음. AI 를 켠 앱은 그 묶음에서만 따로 만든다).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { calculateSaju } from '@saju/core';
import type { ReadingSection } from '@saju/shared';
import { eq } from 'drizzle-orm';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations, type Db } from '../src/db/local.js';
import { entitlements, orders, profiles, reports } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { newId } from '../src/lib/ids.js';
import { buildYearlyReport } from '../src/modules/interpretation/report.js';
import { RENAME_REBUILD_INTERVAL_MS } from '../src/modules/reports/service.js';

/** AI 다듬기 흉내 — 받은 초안의 문단마다 '[AI] '를 붙여 바로 돌려준다. calls 는 다듬기 요청(덩어리) 수 */
const ai = vi.hoisted(() => ({ calls: 0 }));
vi.mock('@anthropic-ai/sdk/helpers/zod', () => ({ zodOutputFormat: () => ({ type: 'json_schema' }) }));
vi.mock('@anthropic-ai/sdk', () => {
  class APIError extends Error {}
  class Anthropic {
    static APIError = APIError;
    static RateLimitError = class extends APIError {};
    static AuthenticationError = class extends APIError {};
    static BadRequestError = class extends APIError {};
    messages = {
      parse: async (req: { messages: { content: string }[] }) => {
        ai.calls++;
        const content = req.messages[0]!.content;
        const { draft } = JSON.parse(content.slice(content.indexOf('\n\n') + 2)) as { draft: { key: string; summary: string; paragraphs: string[] }[] };
        return { stop_reason: 'end_turn', usage: { output_tokens: 1000 }, parsed_output: { sections: draft.map((x) => ({ key: x.key, summary: x.summary, paragraphs: x.paragraphs.map((p) => `[AI] ${p}`) })) } };
      },
    };
    beta = { messages: { create: async () => ({ stop_reason: 'end_turn', content: [] }) } };
  }
  return { default: Anthropic };
});

let app: App;
let db: Db;
const BIRTH = { calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'male' } as const;
const OTHER = { calendar: 'solar', year: 1992, month: 8, day: 21, hour: 9, minute: 0, gender: 'female' } as const;

beforeAll(async () => {
  const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '', SIGNUP_BONUS_CREDITS: '0' });
  db = createDb(':memory:').db;
  await runMigrations(db);
  await seedProducts(db);
  app = await buildApp({ config, db });
});
afterAll(async () => {
  await app.close();
});
afterEach(() => {
  vi.useRealTimers();
});

const api = async (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, opts: { token?: string; body?: unknown; via?: App } = {}) => {
  const res = await (opts.via ?? app).inject({
    method,
    url: `/api/v1${url}`,
    headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {},
    ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
  });
  return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
};

let seq = 0;
const userIds = new Map<string, string>();
async function member() {
  const r = await api('POST', '/auth/signup', { body: { email: `fixes${++seq}@example.com`, password: 'password123', nickname: '테스트' } });
  userIds.set(r.body.accessToken, r.body.user.id);
  return r.body.accessToken as string;
}
async function profile(token: string, name = '민수', birth: object = BIRTH, relation = 'self') {
  const r = await api('POST', '/profiles', { token, body: { name, relation, birth } });
  expect(r.status).toBe(201);
  return r.body.id as string;
}
async function buy(token: string, productId: string, body: Record<string, unknown>) {
  const o = await api('POST', '/orders', { token, body: { productId, ...body } });
  expect(o.status).toBe(201);
  const c = await api('POST', '/payments/confirm', { token, body: { provider: 'mock', orderId: o.body.order.id, amount: o.body.order.amount } });
  expect(c.status).toBe(200);
}
const listProfiles = async (token: string) => (await api('GET', '/profiles', { token })).body as { id: string; name: string; relation: string; isPrimary: boolean }[];
const userIdOf = async (token: string) => userIds.get(token)!;

describe('프로필', () => {
  it('PATCH 에서 관계를 빼면 관계를 바꾸지 않는다(이름만 수정)', async () => {
    const token = await member();
    await profile(token, '나');
    const id = await profile(token, '지은', OTHER, 'partner');
    const r = await api('PATCH', `/profiles/${id}`, { token, body: { name: '지은이' } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ name: '지은이', relation: 'partner', isPrimary: false });
  });

  it('관계를 직접 입력(other)하면 적은 이름을 저장하고, 다른 관계로 바꾸면 비운다', async () => {
    const token = await member();
    await profile(token, '나');
    const c = await api('POST', '/profiles', { token, body: { name: '민지', relation: 'other', relationLabel: ' 사촌 ', birth: OTHER } });
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ relation: 'other', relationLabel: '사촌' });
    // 다른 관계에 이름을 보내도 저장하지 않는다
    const s = await api('POST', '/profiles', { token, body: { name: '수아', relation: 'sibling', relationLabel: '언니', birth: OTHER } });
    expect(s.body).toMatchObject({ relation: 'sibling', relationLabel: null });
    // 관계를 바꾸면 직접 입력한 이름을 비운다
    const u = await api('PATCH', `/profiles/${c.body.id}`, { token, body: { relation: 'friend' } });
    expect(u.body).toMatchObject({ relation: 'friend', relationLabel: null });
    // 너무 긴 이름은 받지 않는다
    expect((await api('POST', '/profiles', { token, body: { name: 'x', relation: 'other', relationLabel: '가'.repeat(11), birth: OTHER } })).status).toBe(400);
  });

  it('대표를 지우거나 대표를 끄면 다른 사주(본인 우선)를 대표로 올린다. 하나뿐이면 대표로 남긴다', async () => {
    const token = await member();
    const me = await profile(token, '나');
    const friend = await profile(token, '친구', OTHER, 'friend');
    const me2 = await profile(token, '나2', { ...BIRTH, year: 1991 }, 'self');
    // 본인 관계로 나중에 저장한 사주가 대표다
    expect((await listProfiles(token)).find((p) => p.isPrimary)?.id).toBe(me2);

    // 대표를 끄면 남은 사주 중 관계가 '본인'인 사주가 대표가 된다
    expect((await api('PATCH', `/profiles/${me2}`, { token, body: { isPrimary: false } })).body.isPrimary).toBe(false);
    expect((await listProfiles(token)).filter((p) => p.isPrimary).map((p) => p.id)).toEqual([me]);

    // 대표를 지우면 남은 사주가 대표가 된다
    expect((await api('DELETE', `/profiles/${me}`, { token })).status).toBe(204);
    expect((await listProfiles(token)).filter((p) => p.isPrimary).map((p) => p.id)).toEqual([me2]);
    expect((await api('DELETE', `/profiles/${me2}`, { token })).status).toBe(204);
    expect((await listProfiles(token)).filter((p) => p.isPrimary).map((p) => p.id)).toEqual([friend]);

    // 하나만 남았으면 대표를 끌 수 없다(대표가 비지 않게)
    expect((await api('PATCH', `/profiles/${friend}`, { token, body: { isPrimary: false } })).body.isPrimary).toBe(true);
  });

  it('50개 제한은 동시에 저장해도 넘지 않는다', async () => {
    const token = await member();
    const userId = await userIdOf(token);
    // 48개는 바로 넣어 둔다 — D1 은 한 문장에 변수 100개까지라 여섯 개씩 나눠 넣는다
    const rows = Array.from({ length: 48 }, (_, i) => ({ id: newId(), userId, name: `사람${i}`, relation: 'other', isPrimary: i === 0, gender: 'male', calendar: 'solar', birthYear: 1990, birthMonth: 1, birthDay: 1 + (i % 28) }));
    for (let i = 0; i < rows.length; i += 6) await db.insert(profiles).values(rows.slice(i, i + 6));
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => api('POST', '/profiles', { token, body: { name: `추가${i}`, relation: 'friend', birth: BIRTH } })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(2);
    expect(results.filter((r) => r.status !== 201).every((r) => r.status === 400 || r.status === 409)).toBe(true);
    expect(await listProfiles(token)).toHaveLength(50);
  });

  it('택일 상세를 산 사주(본인·상대)는 출생 정보를 바꿀 수 없다. 이름은 바꿀 수 있다', async () => {
    const token = await member();
    const userId = await userIdOf(token);
    const me = await profile(token, '나');
    const partner = await profile(token, '지은', OTHER, 'partner');
    const readingId = newId();
    await db.insert(reports).values({ id: readingId, userId, profileId: me, partnerProfileId: partner, type: 'taekil', year: null, title: '택일', content: [], generator: 'rule', model: null });
    // 상세를 열기 전(권한 없음)에는 막지 않는다
    expect((await api('PATCH', `/profiles/${partner}`, { token, body: { birth: { ...OTHER, day: 22 } } })).status).toBe(200);
    await db.insert(entitlements).values({ id: newId(), userId, key: `taekil:reading:${readingId}`, orderId: null });
    for (const id of [me, partner]) {
      expect((await api('PATCH', `/profiles/${id}`, { token, body: { birth: { ...BIRTH, day: 20 } } })).status).toBe(409);
      expect((await api('PATCH', `/profiles/${id}`, { token, body: { name: '새이름' } })).status).toBe(200);
    }
  });
});

describe('세운 목록 기본 범위', () => {
  it('기준 연도는 KST — 1월 1일 01:00 KST(전날 16:00 UTC)에는 새해가 기준이다', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T16:00:00Z'));
    const r = await api('POST', '/saju/years', { body: { birth: BIRTH } });
    expect(r.status).toBe(200);
    const years = (r.body as { year: number }[]).map((y) => y.year);
    expect(years[0]).toBe(2025);
    expect(years[years.length - 1]).toBe(2034);
  });
});

describe('궁합 리포트: 두 사람 순서', () => {
  it('A×B 로 산 뒤 B×A 로 열어도 같은 리포트를 쓴다', async () => {
    const token = await member();
    const me = await profile(token);
    const partner = await profile(token, '지은', OTHER, 'partner');
    await buy(token, 'report_compat', { profileId: me, partnerProfileId: partner });
    const ab = await api('POST', '/reports', { token, body: { type: 'compatibility', profileId: me, partnerProfileId: partner } });
    const ba = await api('POST', '/reports', { token, body: { type: 'compatibility', profileId: partner, partnerProfileId: me } });
    expect(ba.status).toBe(201);
    expect(ba.body.id).toBe(ab.body.id);
    expect((await api('GET', '/reports', { token })).body).toHaveLength(1);
  });

  it('A×B 와 B×A 를 동시에 처음 만들어도 하나만 남는다', async () => {
    const token = await member();
    const me = await profile(token);
    const partner = await profile(token, '지은', OTHER, 'partner');
    await buy(token, 'report_compat', { profileId: me, partnerProfileId: partner });
    // 결제 직후 미리 만든 것을 지워 '아직 없음'에서 시작한다
    await db.delete(reports).where(eq(reports.profileId, me));
    const [ab, ba] = await Promise.all([
      api('POST', '/reports', { token, body: { type: 'compatibility', profileId: me, partnerProfileId: partner } }),
      api('POST', '/reports', { token, body: { type: 'compatibility', profileId: partner, partnerProfileId: me } }),
    ]);
    expect(ab.status).toBe(201);
    expect(ba.status).toBe(201);
    expect(ba.body.id).toBe(ab.body.id);
    expect((await api('GET', '/reports', { token })).body).toHaveLength(1);
  });

  it('무료 궁합에 같은 프로필을 두 번 보내면 400', async () => {
    const token = await member();
    const me = await profile(token);
    expect((await api('POST', '/compatibility', { token, body: { profileIdA: me, profileIdB: me } })).status).toBe(400);
  });
});

describe('신년운세 리포트 — 상품이 없는 연도', () => {
  it('판매하는 해는 402 + 상품 ID, 상품이 없는 해는 없는 상품 ID 대신 400', async () => {
    const token = await member();
    const me = await profile(token);
    const sold = await api('POST', '/reports', { token, body: { type: 'yearly', profileId: me, year: 2027 } });
    expect(sold.status).toBe(402);
    expect(sold.body.error.details).toMatchObject({ productId: 'report_newyear_2027' });
    const none = await api('POST', '/reports', { token, body: { type: 'yearly', profileId: me, year: 2030 } });
    expect(none.status).toBe(400);
    expect(none.body.error.message).toBe('2030년 신년운세는 판매하지 않아요.');
    // 무료 미리보기는 어느 해든 열린다
    expect((await api('GET', `/fortune/yearly?profileId=${me}&year=2030`, { token })).status).toBe(200);
  });
});

describe('저장본 갱신', () => {
  it('프로필 이름을 바꾸면, 만든 지 하루가 지난 뒤 열람할 때 제목과 본문을 새 이름으로 다시 만든다(이름을 계속 바꿔 AI 다듬기를 반복시키지 못하게)', async () => {
    const token = await member();
    const me = await profile(token, '민수');
    await buy(token, 'report_saju_lifetime', { profileId: me });
    const [saved] = (await api('GET', '/reports', { token })).body;
    expect(saved.title).toBe('민수님의 사주분석서');
    await api('PATCH', `/profiles/${me}`, { token, body: { name: '민준' } });
    // 만든 지 하루가 안 됐으면 그대로 둔다
    const soon = await api('GET', `/reports/${saved.id}`, { token });
    expect(soon.body.title).toBe('민수님의 사주분석서');
    // 하루가 지나면 새 이름으로 다시 만든다(같은 날짜 기준 안에서 25시간 전으로 옮긴다)
    await db.update(reports).set({ createdAt: Date.now() - RENAME_REBUILD_INTERVAL_MS - 60 * 60_000 }).where(eq(reports.id, saved.id));
    const opened = await api('GET', `/reports/${saved.id}`, { token });
    expect(opened.body).toMatchObject({ id: saved.id, title: '민준님의 사주분석서', status: 'ready' });
    expect(JSON.stringify(opened.body.sections)).not.toContain('민수');
  });

  it('만든 해와 지금의 기준 연도가 다르면 같은 행을 지금 기준으로 다시 만든다(신년운세는 연도가 정해져 있어 그대로)', async () => {
    const token = await member();
    const me = await profile(token, '민수');
    await buy(token, 'bundle_newyear_2027', { profileId: me });
    const list = (await api('GET', '/reports', { token })).body as { id: string; type: string }[];
    const lifetime = list.find((r) => r.type === 'lifetime')!;
    const yearly = list.find((r) => r.type === 'yearly')!;
    const old = new Date('2025-11-01T00:00:00Z').getTime(); // 그때 기준은 '올해 2025, 대상 2026'
    await db.update(reports).set({ createdAt: old }).where(eq(reports.userId, await userIdOf(token)));

    const opened = await api('POST', '/reports', { token, body: { type: 'lifetime', profileId: me } });
    expect(opened.body.id).toBe(lifetime.id);
    expect(new Date(opened.body.createdAt).getTime()).toBeGreaterThan(old);
    const after = (await db.select().from(reports).where(eq(reports.id, lifetime.id)))[0]!;
    expect(after.createdAt).toBeGreaterThan(old);

    // 신년운세는 연도가 정해진 문서라 다시 만들지 않는다
    const y = await api('GET', `/reports/${yearly.id}`, { token });
    expect(new Date(y.body.createdAt).getTime()).toBe(old);
  });
});

describe('미니 리포트', () => {
  it('평생 사주분석서가 있는 프로필에는 미니 리포트를 살 수 없다(계정당 1회 기회를 지킨다)', async () => {
    const token = await member();
    const me = await profile(token);
    const other = await profile(token, '지은', OTHER, 'partner');
    await buy(token, 'report_saju_lifetime', { profileId: me });
    const r = await api('POST', '/orders', { token, body: { productId: 'report_saju_mini', profileId: me } });
    expect(r.status).toBe(409);
    expect(r.body.error.details).toMatchObject({ reason: 'ALREADY_OWNED' });
    // 다른 프로필에는 살 수 있다
    expect((await api('POST', '/orders', { token, body: { productId: 'report_saju_mini', profileId: other } })).status).toBe(201);
  });
});

describe('프로필 삭제', () => {
  it('지우기 전에 산 리포트 중 아직 없는 것을 만들어 보관함에 남긴다', async () => {
    const token = await member();
    const me = await profile(token, '나');
    const partner = await profile(token, '지은', OTHER, 'partner');
    await buy(token, 'report_saju_lifetime', { profileId: partner });
    await buy(token, 'report_compat', { profileId: me, partnerProfileId: partner });
    // 결제 직후 미리 만들기가 실패했다고 보고 저장본을 지운다
    await db.delete(reports).where(eq(reports.userId, await userIdOf(token)));
    expect((await api('DELETE', `/profiles/${partner}`, { token })).status).toBe(204);
    const list = (await api('GET', '/reports', { token })).body as { id: string; type: string; profileName: string }[];
    expect(list.map((r) => r.type).sort()).toEqual(['compatibility', 'lifetime']);
    const lifetime = list.find((r) => r.type === 'lifetime')!;
    expect(lifetime.profileName).toBe('삭제된 프로필');
    // 본문은 그대로 열린다(근거 표에 쓰는 원국은 프로필이 없어 다시 계산할 수 없다)
    expect((await api('GET', `/reports/${lifetime.id}`, { token })).status).toBe(200);
    expect((await api('POST', '/saju/chart', { token, body: { profileId: partner } })).status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// 신년운세 — 2026-12 구성 변경(시기 판단 문서, 섹션 23개)과 함께 더한 서버 연결
// ---------------------------------------------------------------------------
const YEARLY_KEYS = ['total', 'yearNatal', 'daeunContext', 'quarters', 'timing', 'wealth', 'love', 'career', 'health', 'study', 'months', ...Array.from({ length: 12 }, (_, i) => `month-${i + 1}`)];
/** 구성 변경 이전의 저장본 — yearNatal 섹션이 없다 */
const OLD_MARK = '옛 구성의 본문이에요.';
const oldYearly = (): ReadingSection[] => [
  { key: 'total', title: '2027년 총운', summary: '옛 구성의 요약이에요', paragraphs: [OLD_MARK] },
  { key: 'daeunContext', title: '올해가 속한 대운', summary: '옛 구성의 요약이에요', paragraphs: [OLD_MARK] },
  { key: 'wealth', title: '재물운', summary: '옛 구성의 요약이에요', paragraphs: [OLD_MARK] },
  { key: 'months', title: '2027년 열두 달의 흐름', summary: '옛 구성의 요약이에요', paragraphs: [OLD_MARK] },
  { key: 'month-1', title: '2월 · 좋음', summary: '옛 구성의 요약이에요', paragraphs: [OLD_MARK] },
];
const keysOf = (body: { sections: ReadingSection[] }) => body.sections.map((x) => x.key);
const rowOf = async (id: string, from: Db = db) => (await from.select().from(reports).where(eq(reports.id, id)))[0]!;
const yearlyIdOf = async (token: string, via?: App) => ((await api('GET', '/reports', { token, via })).body as { id: string; type: string }[]).find((r) => r.type === 'yearly')!.id;

describe('신년운세 저장본 — 구성 변경 이전 본문(yearNatal 섹션 없음)은 열 때 한 번 새 본문으로 바뀐다', () => {
  /** 신년운세를 사고, 저장본을 옛 구성으로 되돌려 둔다 */
  async function withOldYearly(extra: Partial<typeof reports.$inferInsert> = {}) {
    const token = await member();
    const me = await profile(token, '민수');
    await buy(token, 'report_newyear_2027', { profileId: me });
    const id = await yearlyIdOf(token);
    const made = Date.now() - 10 * 24 * 60 * 60_000;
    await db.update(reports).set({ content: oldYearly(), createdAt: made, ...extra }).where(eq(reports.id, id));
    return { token, me, id, made };
  }

  it('결제 직후 만든 저장본은 새 구성(섹션 23개)이다', async () => {
    const token = await member();
    const me = await profile(token, '민수');
    await buy(token, 'report_newyear_2027', { profileId: me });
    const row = await rowOf(await yearlyIdOf(token));
    expect((row.content as ReadingSection[]).map((x) => x.key)).toEqual(YEARLY_KEYS);
    expect(row).toMatchObject({ type: 'yearly', year: 2027, title: '민수님의 2027 신년운세', generator: 'rule' });
  });

  it('GET /reports/:id 로 열면 같은 행이 새 본문으로 바뀌고, 다시 열어도 한 번 더 만들지 않는다. 권한·주문은 그대로다', async () => {
    const { token, id, made } = await withOldYearly({ generator: 'ai', model: 'claude-test' });
    const userId = await userIdOf(token);
    const before = { ents: await db.select().from(entitlements).where(eq(entitlements.userId, userId)), orders: await db.select().from(orders).where(eq(orders.userId, userId)) };

    const opened = await api('GET', `/reports/${id}`, { token });
    expect(opened.status).toBe(200);
    expect(opened.body).toMatchObject({ id, type: 'yearly', year: 2027, title: '민수님의 2027 신년운세', status: 'ready', generator: 'rule', progress: null });
    expect(keysOf(opened.body)).toEqual(YEARLY_KEYS);
    expect(JSON.stringify(opened.body.sections)).not.toContain(OLD_MARK);
    const first = new Date(opened.body.createdAt).getTime();
    expect(first).toBeGreaterThan(made);
    // AI 가 꺼져 있으면 예전에 다듬은 본문이었더라도 규칙 기반 본문으로 남는다
    expect(await rowOf(id)).toMatchObject({ generator: 'rule', model: null, polishDone: 0, polishTotal: 0, polishLeaseUntil: null, createdAt: first });

    // 다시 열기(GET·POST 모두) — 새 구성이 됐으므로 그대로 둔다
    const again = await api('GET', `/reports/${id}`, { token });
    expect(new Date(again.body.createdAt).getTime()).toBe(first);
    expect(again.body.sections).toEqual(opened.body.sections);
    const viaPost = await api('POST', '/reports', { token, body: { type: 'yearly', profileId: opened.body.profileId, year: 2027 } });
    expect(viaPost.body.id).toBe(id);
    expect(new Date(viaPost.body.createdAt).getTime()).toBe(first);
    expect((await rowOf(id)).createdAt).toBe(first);

    // 권한·주문·보관함은 건드리지 않는다
    expect(await db.select().from(entitlements).where(eq(entitlements.userId, userId))).toEqual(before.ents);
    expect((await db.select().from(orders).where(eq(orders.userId, userId))).map((o) => [o.id, o.status])).toEqual(before.orders.map((o) => [o.id, o.status]));
    expect((await api('GET', '/reports', { token })).body).toHaveLength(1);
  });

  it('새 본문은 그 프로필의 사주로 만든 신년운세 리포트와 같다', async () => {
    const { token, id } = await withOldYearly();
    const opened = await api('GET', `/reports/${id}`, { token });
    expect(opened.body.sections).toEqual(JSON.parse(JSON.stringify(buildYearlyReport(calculateSaju(BIRTH), 2027, '민수'))));
  });

  it('POST /reports(화면이 리포트를 여는 요청)로 열어도 바뀐다', async () => {
    const { token, me, id, made } = await withOldYearly();
    const opened = await api('POST', '/reports', { token, body: { type: 'yearly', profileId: me, year: 2027 } });
    expect(opened.status).toBe(201);
    expect(opened.body.id).toBe(id);
    expect(keysOf(opened.body)).toEqual(YEARLY_KEYS);
    expect(new Date(opened.body.createdAt).getTime()).toBeGreaterThan(made);
  });

  it('두 요청이 함께 열어도 한 번만 바꾸고, 둘 다 새 본문을 받는다', async () => {
    const { token, id } = await withOldYearly();
    const [a, b] = await Promise.all([api('GET', `/reports/${id}`, { token }), api('GET', `/reports/${id}`, { token })]);
    expect(keysOf(a.body)).toEqual(YEARLY_KEYS);
    expect(keysOf(b.body)).toEqual(YEARLY_KEYS);
    expect(a.body.createdAt).toBe(b.body.createdAt);
    expect(new Date(a.body.createdAt).getTime()).toBe((await rowOf(id)).createdAt);
  });

  it('프로필 이름을 바꾼 지 하루가 안 됐어도 옛 구성이면 바로 바꾸고, 제목도 새 이름을 쓴다', async () => {
    const { token, me, id } = await withOldYearly({ createdAt: Date.now() - 60_000 });
    await api('PATCH', `/profiles/${me}`, { token, body: { name: '민준' } });
    const opened = await api('GET', `/reports/${id}`, { token });
    expect(opened.body.title).toBe('민준님의 2027 신년운세');
    expect(keysOf(opened.body)).toEqual(YEARLY_KEYS);
    expect(JSON.stringify(opened.body.sections)).not.toContain('민수');
  });

  it('새 구성의 저장본은 오래됐어도 다시 만들지 않는다(다듬은 문장이 그대로 남는다)', async () => {
    const token = await member();
    const me = await profile(token, '민수');
    await buy(token, 'report_newyear_2027', { profileId: me });
    const id = await yearlyIdOf(token);
    const row = await rowOf(id);
    const polished = (row.content as ReadingSection[]).map((x) => ({ ...x, paragraphs: x.paragraphs.map((p) => `[AI] ${p}`) }));
    const made = new Date('2026-12-01T00:00:00Z').getTime();
    await db.update(reports).set({ content: polished, generator: 'ai', model: 'claude-test', createdAt: made }).where(eq(reports.id, id));
    const opened = await api('GET', `/reports/${id}`, { token });
    expect(opened.body).toMatchObject({ generator: 'ai', status: 'ready' });
    expect(new Date(opened.body.createdAt).getTime()).toBe(made);
    expect(opened.body.sections).toEqual(JSON.parse(JSON.stringify(polished)));
    expect(await rowOf(id)).toMatchObject({ generator: 'ai', model: 'claude-test', createdAt: made });
  });

  it('평생 사주분석서 저장본은 이 규칙의 영향을 받지 않는다(yearNatal 섹션이 원래 없다)', async () => {
    const token = await member();
    const me = await profile(token, '민수');
    await buy(token, 'bundle_newyear_2027', { profileId: me });
    const list = (await api('GET', '/reports', { token })).body as { id: string; type: string }[];
    const lifetime = list.find((r) => r.type === 'lifetime')!;
    const before = await rowOf(lifetime.id);
    expect((before.content as ReadingSection[]).some((x) => x.key === 'yearNatal')).toBe(false);
    const marked = (before.content as ReadingSection[]).map((x, i) => (i === 0 ? { ...x, summary: '다듬은 요약이에요' } : x));
    await db.update(reports).set({ content: marked, generator: 'ai', model: 'claude-test' }).where(eq(reports.id, lifetime.id));
    for (const open of [() => api('GET', `/reports/${lifetime.id}`, { token }), () => api('POST', '/reports', { token, body: { type: 'lifetime', profileId: me } })]) {
      const r = await open();
      expect(r.body.id).toBe(lifetime.id);
      expect(r.body.sections[0].summary).toBe('다듬은 요약이에요');
      expect(r.body.generator).toBe('ai');
    }
    expect((await rowOf(lifetime.id)).createdAt).toBe(before.createdAt);
    // 같은 묶음으로 받은 신년운세는 새 구성이다
    expect(keysOf((await api('GET', `/reports/${list.find((r) => r.type === 'yearly')!.id}`, { token })).body)).toEqual(YEARLY_KEYS);
  });

  it('프로필을 지우면 지우기 직전에 옛 저장본을 새 구성으로 바꿔 둔다(지운 뒤에는 출생 정보가 없어 다시 만들 수 없다)', async () => {
    const token = await member();
    await profile(token, '나');
    const other = await profile(token, '지은', OTHER, 'partner');
    await buy(token, 'report_newyear_2027', { profileId: other });
    const id = await yearlyIdOf(token);
    await db.update(reports).set({ content: oldYearly() }).where(eq(reports.id, id));
    // 지우기 전의 '산 리포트 만들어 두기'(materializeForProfile)가 저장본을 열면서 갱신한다
    expect((await api('DELETE', `/profiles/${other}`, { token })).status).toBe(204);
    const saved = await rowOf(id);
    expect((saved.content as ReadingSection[]).map((x) => x.key)).toEqual(YEARLY_KEYS);
    // 지운 뒤에도 열리고, 더는 다시 만들지 않는다
    const opened = await api('GET', `/reports/${id}`, { token });
    expect(opened.status).toBe(200);
    expect(keysOf(opened.body)).toEqual(YEARLY_KEYS);
    expect(new Date(opened.body.createdAt).getTime()).toBe(saved.createdAt);
  });

  it('프로필이 이미 지워진 옛 저장본은 그대로 열린다', async () => {
    const token = await member();
    await profile(token, '나');
    const other = await profile(token, '지은', OTHER, 'partner');
    await buy(token, 'report_newyear_2027', { profileId: other });
    const id = await yearlyIdOf(token);
    expect((await api('DELETE', `/profiles/${other}`, { token })).status).toBe(204);
    await db.update(reports).set({ content: oldYearly() }).where(eq(reports.id, id));
    const opened = await api('GET', `/reports/${id}`, { token });
    expect(opened.status).toBe(200);
    expect(JSON.stringify(opened.body.sections)).toContain(OLD_MARK);
    expect(keysOf(opened.body)).not.toContain('yearNatal');
  });
});

describe('신년운세 저장본 갱신 — AI 다듬기가 켜져 있을 때', () => {
  let aiApp: App;
  let aiDb: Db;
  beforeAll(async () => {
    const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: 'test-key', SIGNUP_BONUS_CREDITS: '0' });
    aiDb = createDb(':memory:').db;
    await runMigrations(aiDb);
    await seedProducts(aiDb);
    aiApp = await buildApp({ config, db: aiDb });
  });
  afterAll(async () => {
    await aiApp.close();
  });

  it('AI 가 다듬은 옛 저장본은 새 규칙 기반 본문으로 바뀐 뒤 다듬기가 한 번 다시 돌고, 그 뒤에는 다시 돌지 않는다', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const via = aiApp;
    const signup = await api('POST', '/auth/signup', { via, body: { email: `fixes-ai${++seq}@example.com`, password: 'password123', nickname: '테스트' } });
    const token = signup.body.accessToken as string;
    const me = (await api('POST', '/profiles', { via, token, body: { name: '민수', relation: 'self', birth: BIRTH } })).body.id as string;
    const o = await api('POST', '/orders', { via, token, body: { productId: 'report_newyear_2027', profileId: me } });
    expect((await api('POST', '/payments/confirm', { via, token, body: { provider: 'mock', orderId: o.body.order.id, amount: o.body.order.amount } })).status).toBe(200);
    const id = await yearlyIdOf(token, via);
    const ready = async () => expect((await api('GET', `/reports/${id}/progress`, { via, token })).body.status).toBe('ready');
    // 결제 직후 미리 만들기 — 다듬기가 끝날 때까지 기다린다
    await vi.waitFor(ready, { timeout: 10_000 });
    const firstPolish = ai.calls;
    expect(firstPolish).toBeGreaterThan(0);
    expect(await rowOf(id, aiDb)).toMatchObject({ generator: 'ai' });

    // 구성 변경 이전에 AI 가 다듬어 둔 저장본으로 되돌린다
    const made = Date.now() - 10 * 24 * 60 * 60_000;
    await aiDb.update(reports).set({ content: oldYearly().map((x) => ({ ...x, paragraphs: x.paragraphs.map((p) => `[AI] ${p}`) })), generator: 'ai', createdAt: made }).where(eq(reports.id, id));

    // 열면 기다리지 않고 새 규칙 기반 본문을 받는다(다듬는 중)
    const opened = await api('GET', `/reports/${id}`, { via, token });
    expect(opened.status).toBe(200);
    expect(keysOf(opened.body)).toEqual(YEARLY_KEYS);
    expect(JSON.stringify(opened.body.sections)).not.toContain(OLD_MARK);
    expect(new Date(opened.body.createdAt).getTime()).toBeGreaterThan(made);
    await vi.waitFor(ready, { timeout: 10_000 });
    const secondPolish = ai.calls - firstPolish;
    // 다듬기 요청 수는 처음 만들 때와 같다(본문이 같으므로) — 건당 한 번 더 든다
    expect(secondPolish).toBe(firstPolish);

    const done = await api('GET', `/reports/${id}`, { via, token });
    expect(done.body).toMatchObject({ status: 'ready', generator: 'ai' });
    expect(keysOf(done.body)).toEqual(YEARLY_KEYS);
    expect(done.body.sections.some((x: ReadingSection) => x.paragraphs.some((p) => p.startsWith('[AI] ')))).toBe(true);
    // 다듬기가 끝난 본문에도 표식(yearNatal)이 남아 있어 다시 열어도 만들지 않는다
    await api('GET', `/reports/${id}`, { via, token });
    await api('POST', '/reports', { via, token, body: { type: 'yearly', profileId: me, year: 2027 } });
    expect(ai.calls - firstPolish).toBe(secondPolish);
    expect((await rowOf(id, aiDb)).createdAt).toBe(new Date(done.body.createdAt).getTime());
  });
});

describe('GET /fortune/yearly — 분석서 보유 여부와 잠긴 응답', () => {
  const yearly = (token: string | undefined, profileId: string) => api('GET', `/fortune/yearly?profileId=${profileId}&year=2027`, { token });
  const sentencesOf = (lines: string[]) => lines.flatMap((l) => l.split(/(?<=[.!?…])\s+/)).map((x) => x.trim()).filter((x) => x.length > 12);

  it('ownsLifetime 은 이 프로필의 평생 사주분석서 권한이 있을 때만 true 다(다른 프로필의 분석서·미니 리포트·신년운세로는 false)', async () => {
    const token = await member();
    const me = await profile(token, '민수');
    const other = await profile(token, '지은', OTHER, 'partner');
    expect((await yearly(token, me)).body).toMatchObject({ ownsLifetime: false, locked: true });

    await buy(token, 'report_saju_mini', { profileId: me });
    await buy(token, 'report_saju_lifetime', { profileId: other });
    expect((await yearly(token, me)).body.ownsLifetime).toBe(false);
    expect((await yearly(token, other)).body).toMatchObject({ ownsLifetime: true, locked: true });

    // 신년운세만 사면 화면은 열리지만 분석서를 가진 것은 아니다
    await buy(token, 'report_newyear_2027', { profileId: me });
    expect((await yearly(token, me)).body).toMatchObject({ ownsLifetime: false, locked: false });

    await buy(token, 'report_saju_lifetime', { profileId: me });
    expect((await yearly(token, me)).body).toMatchObject({ ownsLifetime: true, locked: false });
    // 상품이 없는 해의 미리보기에도 값이 실린다(프로필 기준이라 해와 무관하다)
    expect((await api('GET', `/fortune/yearly?profileId=${me}&year=2030`, { token })).body).toMatchObject({ ownsLifetime: true, locked: true });
  });

  it('신년 패키지로 받은 분석서도 보유로 본다', async () => {
    const token = await member();
    const me = await profile(token, '민수');
    await buy(token, 'bundle_newyear_2027', { profileId: me });
    expect((await yearly(token, me)).body).toMatchObject({ ownsLifetime: true, locked: false });
  });

  it('분석서 권한이 사라지면(환불로 회수) 다시 false 다', async () => {
    const token = await member();
    const me = await profile(token, '민수');
    await buy(token, 'report_saju_lifetime', { profileId: me });
    expect((await yearly(token, me)).body.ownsLifetime).toBe(true);
    await db.delete(entitlements).where(eq(entitlements.key, `report:lifetime:${me}`));
    expect((await yearly(token, me)).body.ownsLifetime).toBe(false);
  });

  it('게스트(가입 전)는 false 이고, 로그인하지 않으면 401, 남의 프로필은 볼 수 없다', async () => {
    const guest = await api('POST', '/auth/guest', { body: { deviceId: 'device-yearly-0001' } });
    const token = guest.body.accessToken as string;
    const me = await profile(token, '서윤');
    const r = await yearly(token, me);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ownsLifetime: false, locked: true, year: 2027 });
    expect((await yearly(undefined, me)).status).toBe(401);
    expect((await yearly(await member(), me)).status).toBe(404);
  });

  it('잠긴 응답 — 3월부터의 달은 점수와 요약이 비고, 분야 섹션은 점수와 사실 한 줄만 남는다', async () => {
    const token = await member();
    const me = await profile(token, '민수');
    const { body } = await yearly(token, me);
    expect(body.locked).toBe(true);
    expect(body.months).toHaveLength(12);
    body.months.forEach((m: { locked: boolean; score: number; summary: string }, i: number) => {
      if (i < 2) {
        expect(m.locked).toBe(false);
        expect(m.score).toBeGreaterThan(0);
        expect(m.summary.length).toBeGreaterThan(5);
      } else expect(m).toMatchObject({ locked: true, score: 0, summary: '' });
    });
    const sections = body.sections as (ReadingSection & { lockFact?: string })[];
    expect(sections.map((x) => x.key)).toEqual(['total', 'wealth', 'love', 'career', 'health']);
    expect(sections[0]!.locked).toBeFalsy();
    expect(sections[0]!.paragraphs.length).toBeGreaterThan(0);
    for (const x of sections.slice(1)) {
      expect(Object.keys(x).sort(), x.key).toEqual(['key', 'lockFact', 'locked', 'paragraphs', 'score', 'summary', 'title', 'toc', 'unlockProductId']);
      expect(x, x.key).toMatchObject({ locked: true, unlockProductId: 'report_newyear_2027' });
      expect(typeof x.score, x.key).toBe('number');
      expect(x.lockFact!.length, x.key).toBeGreaterThan(10);
      expect(x.lockFact, x.key).not.toMatch(/…|\.\.\./);
      expect(x.paragraphs, x.key).toEqual([x.lockFact]);
      expect(x.toc, x.key).toHaveLength(3);
    }
  });

  it('잠긴 응답에 유료 리포트의 본문 문장이 실리지 않는다', async () => {
    const token = await member();
    const me = await profile(token, '민수');
    const { body } = await yearly(token, me);
    const report = buildYearlyReport(calculateSaju(BIRTH), 2027, '민수');
    const whole = JSON.stringify(body);
    const lockedPart = JSON.stringify({ sections: body.sections.filter((x: ReadingSection) => x.locked), months: body.months.filter((m: { locked: boolean }) => m.locked) });
    const leaked: string[] = [];
    for (const x of report) {
      for (const sentence of sentencesOf([...x.paragraphs, ...(x.tips ?? [])])) {
        // 총운(한눈에 보기)은 무료 화면에도 같은 풀이가 일부 실린다. 그 밖의 섹션의 문장은 응답 어디에도 없어야 한다
        if (x.key === 'total' ? lockedPart.includes(sentence) : whole.includes(sentence)) leaked.push(`${x.key}: ${sentence}`);
      }
    }
    expect(leaked).toEqual([]);
    // 잠긴 달의 한 줄 요약(리포트의 달 섹션 요약)도 실리지 않는다
    for (const m of report.filter((x) => /^month-([3-9]|1[0-2])$/.test(x.key))) expect(lockedPart, m.key).not.toContain(m.summary);

    // 구매하면 같은 화면이 열리고 잠금 표시가 없다
    await buy(token, 'report_newyear_2027', { profileId: me });
    const opened = (await yearly(token, me)).body;
    expect(opened.locked).toBe(false);
    expect(opened.sections.some((x: ReadingSection) => x.locked)).toBe(false);
    expect(opened.months.every((m: { locked: boolean; score: number; summary: string }) => !m.locked && m.score > 0 && m.summary.length > 5)).toBe(true);
  });
});
