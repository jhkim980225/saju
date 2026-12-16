/**
 * 관리자 콘텐츠 점검(GET /admin/content) — 웹 /admin/content 화면이 쓴다(docs/features/payments.md 「관리자 API」).
 *  - 관리자(role admin 또는 x-admin-token)만 볼 수 있다
 *  - 판매 중인 상품마다 그로블 결제창 연결 여부를 주고, 링크가 없는 상품은 '결제창 없음'이다
 *  - 결제창 링크 주소·결제창 ID 는 응답에 넣지 않는다
 *  - 마감이 있는 일: 2028 신년운세 상품이 catalog 에 생기면 완료, 기한이 지나면 기한 지남
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { seedProducts } from '../src/db/seed.js';
import { createAdminContentService, daysBetween, listDeadlines } from '../src/modules/adminContent/service.js';
import { CATALOG } from '../src/modules/commerce/catalog.js';

const ADMIN = { 'x-admin-token': 'admin-secret-for-content' };
const LINKS = 'chat_pack_10=https://groble.im/payment/chat10secret,report_saju_lifetime=life99secret';

let app: App;

beforeAll(async () => {
  const config = loadConfig({
    __SKIP_ENV_FILE: '1',
    NODE_ENV: 'test',
    PAYMENT_PROVIDER: 'groble',
    GROBLE_WEBHOOK_SECRET: 'whsec-content-test',
    GROBLE_PRODUCT_LINKS: LINKS,
    ANTHROPIC_API_KEY: '',
    SIGNUP_BONUS_CREDITS: '0',
    ADMIN_API_TOKEN: ADMIN['x-admin-token'],
  });
  const { db } = createDb(':memory:');
  await runMigrations(db);
  await seedProducts(db);
  app = await buildApp({ config, db });
});
afterAll(() => app.close());

const get = async (url: string, headers: Record<string, string> = {}) => {
  const res = await app.inject({ method: 'GET', url: `/api/v1${url}`, headers });
  return { status: res.statusCode, text: res.body, body: res.body ? (JSON.parse(res.body) as any) : null, headers: res.headers };
};

const baseConfig = (env: Record<string, string>) => loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', ANTHROPIC_API_KEY: '', ...env });

describe('관리자 콘텐츠 점검', () => {
  it('관리자가 아니면 볼 수 없다', async () => {
    expect((await get('/admin/content')).status).toBe(403);
    expect((await get('/admin/content', { 'x-admin-token': 'wrong' })).status).toBe(403);
    const signup = await app.inject({ method: 'POST', url: '/api/v1/auth/signup', payload: { email: 'content-plain@example.com', password: 'password123' } });
    const token = (JSON.parse(signup.body) as { accessToken: string }).accessToken;
    expect((await get('/admin/content', { authorization: `Bearer ${token}` })).status).toBe(403);
  });

  it('판매 중인 상품마다 결제창 연결 여부를 주고, 링크가 없는 상품은 결제창 없음이다', async () => {
    const res = await get('/admin/content', ADMIN);
    expect(res.status).toBe(200);
    expect(String(res.headers['cache-control'])).toContain('no-store');
    const { products, payments } = res.body;
    expect(products.map((p: { productId: string }) => p.productId)).toEqual(CATALOG.filter((p) => !p.comingSoon).map((p) => p.id));
    expect(payments).toEqual({ provider: 'groble', grobleActive: true, grobleConfigured: true, linkedCount: 2, linksInvalid: false });

    const byId = Object.fromEntries(products.map((p: { productId: string }) => [p.productId, p]));
    expect(byId.chat_pack_10).toMatchObject({ name: 'AI 상담 질문권 10회', price: 3900, grobleLinked: true, status: 'ok', iosProductId: 'com.daldalsaju.chat.10', androidProductId: 'chat_pack_10' });
    expect(byId.report_saju_lifetime).toMatchObject({ grobleLinked: true, status: 'ok' });
    expect(byId.report_saju_mini).toMatchObject({ price: 990, grobleLinked: false, status: 'no_checkout' });
    expect(byId.report_taekil).toMatchObject({ grobleLinked: false, status: 'no_checkout' });
  });

  it('결제창 링크 주소와 결제창 ID 는 응답에 넣지 않는다', async () => {
    const res = await get('/admin/content', ADMIN);
    expect(res.text).not.toContain('groble.im');
    expect(res.text).not.toContain('chat10secret');
    expect(res.text).not.toContain('life99secret');
    for (const p of res.body.products) expect(Object.keys(p).sort()).toEqual(['androidProductId', 'grobleLinked', 'iosProductId', 'name', 'price', 'productId', 'status', 'type']);
  });

  it('2028 신년운세 마감과 남은 날 수를 주고, 날짜 없는 일은 기한 글(출시 전)로 준다', async () => {
    const res = await get('/admin/content', ADMIN);
    expect(res.body.deadlines.map((x: { id: string }) => x.id)).toEqual(['newyear_2028', 'mail_order_report', 'ai_notice_legal']);
    const d = res.body.deadlines.find((x: { id: string }) => x.id === 'newyear_2028');
    const left = daysBetween(res.body.today, '2027-09-30');
    expect(d).toMatchObject({ dueDate: '2027-09-30', dueLabel: '2027-09-30', status: CATALOG.some((p) => p.id === 'report_newyear_2028') ? 'done' : left < 0 ? 'overdue' : left <= 30 ? 'soon' : 'upcoming' });
    expect(d.daysLeft).toBe(left);
    const legal = res.body.deadlines.find((x: { id: string }) => x.id === 'ai_notice_legal');
    expect(legal).toMatchObject({ title: 'AI 생성 그림·풀이 고지 문구 법무 확인', dueDate: null, dueLabel: '출시 전', daysLeft: null, status: 'open' });
  });
});

describe('콘텐츠 점검 서비스', () => {
  const groble = baseConfig({ PAYMENT_PROVIDER: 'groble', GROBLE_WEBHOOK_SECRET: 'x', GROBLE_PRODUCT_LINKS: LINKS });

  it('남은 날 수는 KST 날짜로 센다', () => {
    // 2026-12-16 15:30 UTC = 2026-12-17 00:30 KST
    const svc = createAdminContentService(groble, { now: () => Date.parse('2026-12-16T15:30:00Z') });
    const out = svc.overview();
    expect(out.today).toBe('2026-12-17');
    expect(out.deadlines.find((d) => d.id === 'newyear_2028')!.daysLeft).toBe(daysBetween('2026-12-17', '2027-09-30'));
    expect(daysBetween('2027-09-30', '2027-09-30')).toBe(0);
    expect(daysBetween('2026-12-16', '2026-12-17')).toBe(1);
  });

  it('2028 상품이 catalog 에 있으면 완료, 없고 기한이 지나면 기한 지남', () => {
    const with2028 = [...CATALOG.filter((p) => p.id !== 'report_newyear_2028'), { ...CATALOG.find((p) => p.id === 'report_newyear_2027')!, id: 'report_newyear_2028', name: '2028 신년운세' }];
    const without2028 = CATALOG.filter((p) => p.id !== 'report_newyear_2028');
    const after = () => Date.parse('2027-10-01T03:00:00Z');
    expect(createAdminContentService(groble, { catalog: with2028, now: after }).overview().deadlines.find((d) => d.id === 'newyear_2028')!.status).toBe('done');
    const late = createAdminContentService(groble, { catalog: without2028, now: after }).overview().deadlines.find((d) => d.id === 'newyear_2028')!;
    expect(late.status).toBe('overdue');
    expect(late.daysLeft).toBe(-1);
  });

  it('기한이 30일보다 더 남으면 예정, 30일 이내면 곧 마감', () => {
    const at = (iso: string) => listDeadlines(iso, CATALOG.filter((p) => p.id !== 'report_newyear_2028'));
    expect(at('2027-08-31').find((d) => d.id === 'newyear_2028')).toMatchObject({ daysLeft: 30, status: 'soon' });
    expect(at('2027-08-30').find((d) => d.id === 'newyear_2028')).toMatchObject({ daysLeft: 31, status: 'upcoming' });
    expect(at('2027-09-30').find((d) => d.id === 'newyear_2028')).toMatchObject({ daysLeft: 0, status: 'soon' });
    // 날짜 없는 일은 날짜가 지나도 '남음'
    expect(at('2030-01-01').find((d) => d.id === 'ai_notice_legal')).toMatchObject({ status: 'open', daysLeft: null });
  });

  it('출시 예정 상품은 빼고, 그로블이 꺼진 환경은 그 사실을 알린다', () => {
    const catalog = [...CATALOG, { id: 'test_soon', name: '출시 예정', description: '', type: 'one_time' as const, price: 1000, comingSoon: true }];
    const out = createAdminContentService(baseConfig({ PAYMENT_PROVIDER: 'mock' }), { catalog }).overview();
    expect(out.products.some((p) => p.productId === 'test_soon')).toBe(false);
    expect(out.payments).toEqual({ provider: 'mock', grobleActive: false, grobleConfigured: false, linkedCount: 0, linksInvalid: false });
    expect(out.products.every((p) => p.status === 'no_checkout')).toBe(true);
  });

  it('결제창 링크 형식이 틀리면 연결 없음으로 보고 그 사실만 알린다', () => {
    const out = createAdminContentService(baseConfig({ PAYMENT_PROVIDER: 'mock', GROBLE_WEBHOOK_SECRET: 'x', GROBLE_PRODUCT_LINKS: 'chat_pack_10=https://example.com/pay/abc' })).overview();
    expect(out.payments).toMatchObject({ linksInvalid: true, grobleConfigured: false, linkedCount: 0 });
    expect(JSON.stringify(out)).not.toContain('example.com');
  });
});
