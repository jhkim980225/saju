/**
 * 관계별 미니 궁합(report_compat_mini, 990원)과 사람마다 사는 사주 미니 리포트(2026-12-23 운영자 결정).
 * - 미니 궁합은 두 사람을 정해야만 살 수 있고, 산 조합의 '궁합 핵심' 섹션만 연다(상세 궁합 섹션은 그대로 잠김)
 * - 관계 유형은 상대 사주의 관계에서 정하고, 요청의 lens 로 바꿀 수 있다
 * - 같은 두 사람의 궁합 리포트를 가졌으면 궁합 핵심도 열리고, 미니 궁합을 다시 살 수 없다
 * - 사주 미니 리포트는 계정당 1회 제한 없이 저장한 사주마다 살 수 있다
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { seedProducts } from '../src/db/seed.js';

let app: App;
const BIRTH = { calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'male' } as const;
const OTHER = { calendar: 'solar', year: 1975, month: 11, day: 2, hour: 6, minute: 10, gender: 'female' } as const;
const THIRD = { calendar: 'solar', year: 1998, month: 2, day: 20, hour: 9, minute: 0, gender: 'female' } as const;

beforeAll(async () => {
  const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '', ADMIN_API_TOKEN: 'admin-secret' });
  const { db } = createDb(':memory:');
  await runMigrations(db);
  await seedProducts(db);
  app = await buildApp({ config, db });
});
afterAll(() => app.close());

const api = async (method: 'GET' | 'POST', url: string, opts: { token?: string; body?: unknown } = {}) => {
  const res = await app.inject({ method, url: `/api/v1${url}`, headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {}, ...(opts.body !== undefined ? { payload: opts.body as object } : {}) });
  return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
};

let n = 0;
async function member() {
  const r = await api('POST', '/auth/signup', { body: { email: `cm${++n}@example.com`, password: 'password123' } });
  const token = r.body.accessToken as string;
  const add = async (name: string, relation: string, birth: object) => (await api('POST', '/profiles', { token, body: { name, relation, birth } })).body.id as string;
  return { token, me: await add('서윤', 'self', BIRTH), boss: await add('김부장', 'boss', OTHER), fav: await add('루피', 'character', THIRD) };
}
const buy = async (token: string, body: Record<string, unknown>) => {
  const o = await api('POST', '/orders', { token, body });
  if (o.status !== 201) return o;
  return api('POST', '/payments/confirm', { token, body: { provider: 'mock', orderId: o.body.order.id, amount: o.body.order.amount } });
};
const compat = (token: string, a: string, b: string, lens?: string) => api('POST', '/compatibility', { token, body: { profileIdA: a, profileIdB: b, ...(lens ? { lens } : {}) } });
const section = (body: any, key: string) => body.sections.find((s: any) => s.key === key);

describe('관계별 미니 궁합', () => {
  it('상품은 990원이고 구매 한도·배지가 없다', async () => {
    const list = (await api('GET', '/products')).body as any[];
    expect(list.find((p) => p.id === 'report_compat_mini')).toMatchObject({ name: '관계별 미니 궁합', price: 990, perUserLimit: null, badge: null, requiresProfile: true, requiresPartner: true });
  });

  it('관계 유형은 상대 사주의 관계에서 정하고(상사·최애), lens 로 바꿔 볼 수 있다. 본인이 뒤쪽이어도 같다', async () => {
    const m = await member();
    const boss = await compat(m.token, m.me, m.boss);
    expect(boss.body.lens).toBe('boss');
    expect(section(boss.body, 'lens')).toMatchObject({ title: '상사 궁합 핵심', locked: true, unlockProductId: 'report_compat_mini' });
    expect(boss.body.sections.map((s: any) => s.key)).toEqual(['summary', 'lens', 'strengths', 'cautions', 'advice']);
    // 연인·부부가 아닌 관계에는 연애 풀이 제목을 쓰지 않는다
    expect(section(boss.body, 'strengths').title).toBe('잘 맞는 이유');
    expect((await compat(m.token, m.boss, m.me)).body.lens).toBe('boss');
    expect((await compat(m.token, m.me, m.fav)).body.lens).toBe('fan');
    const asFriend = await compat(m.token, m.me, m.boss, 'friend');
    expect(asFriend.body.lens).toBe('friend');
    expect(section(asFriend.body, 'lens').title).toBe('친구 궁합 핵심');
    expect(section((await compat(m.token, m.me, m.boss, 'romance')).body, 'strengths').title).toBe('서로 끌리는 이유');
    expect((await compat(m.token, m.me, m.boss, 'enemy')).status).toBe(400);
  });

  it('두 사람을 정하지 않으면 살 수 없다', async () => {
    const m = await member();
    expect((await api('POST', '/orders', { token: m.token, body: { productId: 'report_compat_mini', profileId: m.me } })).status).toBe(400);
    expect((await api('POST', '/orders', { token: m.token, body: { productId: 'report_compat_mini', profileId: m.me, partnerProfileId: m.me } })).status).toBe(400);
    expect((await api('POST', '/orders', { token: m.token, body: { productId: 'report_compat_mini' } })).status).toBe(400);
  });

  it('사면 그 조합의 궁합 핵심만 열리고(관계 유형을 바꿔도 열려 있다), 상세 궁합 섹션과 다른 조합은 잠긴 채다', async () => {
    const m = await member();
    expect((await buy(m.token, { productId: 'report_compat_mini', profileId: m.me, partnerProfileId: m.boss })).status).toBe(200);
    const r = await compat(m.token, m.me, m.boss);
    const lens = section(r.body, 'lens');
    expect(lens.locked).toBeUndefined();
    expect(lens.paragraphs).toHaveLength(4);
    expect(lens.paragraphs.join(' ')).toMatch(/서윤님/);
    expect(lens.paragraphs.join(' ')).toMatch(/김부장님/);
    expect(lens.paragraphs.join(' ')).not.toMatch(/[{}]/);
    expect(lens.tips).toHaveLength(3);
    expect(lens.basis).toMatch(/달달사주 기준/);
    expect(r.body.locked).toBe(true);
    for (const key of ['strengths', 'cautions', 'advice']) expect(section(r.body, key)).toMatchObject({ locked: true, unlockProductId: 'report_compat' });
    // 두 사람의 순서를 바꿔도, 관계 유형을 바꿔도 같은 조합이면 열려 있다
    expect(section((await compat(m.token, m.boss, m.me)).body, 'lens').locked).toBeUndefined();
    expect(section((await compat(m.token, m.me, m.boss, 'work')).body, 'lens').locked).toBeUndefined();
    // 다른 조합은 잠겨 있고 따로 살 수 있다. 같은 조합은 다시 살 수 없다
    expect(section((await compat(m.token, m.me, m.fav)).body, 'lens').locked).toBe(true);
    const again = await api('POST', '/orders', { token: m.token, body: { productId: 'report_compat_mini', profileId: m.boss, partnerProfileId: m.me } });
    expect(again.status).toBe(409);
    expect(again.body.error.details.reason).toBe('ALREADY_OWNED');
    expect((await buy(m.token, { productId: 'report_compat_mini', profileId: m.me, partnerProfileId: m.fav })).status).toBe(200);
    expect(section((await compat(m.token, m.me, m.fav)).body, 'lens')).toMatchObject({ title: '최애·캐릭터 궁합 핵심' });
    expect(section((await compat(m.token, m.me, m.fav)).body, 'lens').locked).toBeUndefined();
  });

  it('같은 두 사람의 궁합 리포트를 가졌으면 궁합 핵심도 열리고, 미니 궁합은 다시 살 수 없다', async () => {
    const m = await member();
    expect((await buy(m.token, { productId: 'report_compat', profileId: m.me, partnerProfileId: m.boss })).status).toBe(200);
    const r = await compat(m.token, m.me, m.boss);
    expect(r.body.locked).toBe(false);
    expect(r.body.sections.every((s: any) => !s.locked)).toBe(true);
    const mini = await api('POST', '/orders', { token: m.token, body: { productId: 'report_compat_mini', profileId: m.me, partnerProfileId: m.boss } });
    expect(mini.status).toBe(409);
  });

  it('남의 사주로는 살 수 없다', async () => {
    const a = await member();
    const b = await member();
    expect((await api('POST', '/orders', { token: a.token, body: { productId: 'report_compat_mini', profileId: a.me, partnerProfileId: b.boss } })).status).toBeGreaterThanOrEqual(400);
  });
});

describe('사주 미니 리포트 — 사람마다 990원', () => {
  it('저장한 사주마다 따로 살 수 있고, 같은 사주는 다시 살 수 없다', async () => {
    const m = await member();
    const list = (await api('GET', '/products', { token: m.token })).body as any[];
    expect(list.find((p) => p.id === 'report_saju_mini')).toMatchObject({ name: '사주 미니 리포트', price: 990, perUserLimit: null, badge: null, purchasable: true });
    expect((await buy(m.token, { productId: 'report_saju_mini', profileId: m.me })).status).toBe(200);
    expect((await buy(m.token, { productId: 'report_saju_mini', profileId: m.boss })).status).toBe(200);
    expect((await buy(m.token, { productId: 'report_saju_mini', profileId: m.fav })).status).toBe(200);
    const again = await api('POST', '/orders', { token: m.token, body: { productId: 'report_saju_mini', profileId: m.me } });
    expect(again.status).toBe(409);
    expect(again.body.error.details.reason).toBe('ALREADY_OWNED');
    // 세 번 산 뒤에도 상점에서는 계속 살 수 있는 상품으로 보인다(다른 사주를 더 저장하면 또 산다)
    expect(((await api('GET', '/products', { token: m.token })).body as any[]).find((p) => p.id === 'report_saju_mini').purchasable).toBe(true);
  });
});
