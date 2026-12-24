/**
 * 결제창 연결 판정 — 링크형 결제사(그로블)에서 결제창이 연결되지 않은 상품은 상품 목록의 webCheckout 이 false 이고,
 * 주문하면 손님용 문구의 501(details.reason 'CHECKOUT_NOT_LINKED')이다. 문구에는 환경 변수 이름이 들어가지 않는다.
 * 외부 호출 없음.
 */
import type { App } from '../src/app.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { seedProducts } from '../src/db/seed.js';
import { notConfigured } from '../src/lib/errors.js';

/** 궁합 리포트만 결제창을 연결한다 — 관계별 미니 궁합은 연결하지 않은 상태 */
const LINKS = 'report_compat=https://groble.im/payment/compat59|content-compat-59';
const BIRTH = { calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'female' } as const;
const OTHER = { calendar: 'solar', year: 1978, month: 11, day: 3, hour: 9, minute: 10, gender: 'male' } as const;

let groble: App;
let mock: App;

async function build(env: Record<string, string>) {
  const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', ANTHROPIC_API_KEY: '', SIGNUP_BONUS_CREDITS: '0', ...env });
  const { db } = createDb(':memory:');
  await runMigrations(db);
  await seedProducts(db);
  return buildApp({ config, db });
}

beforeAll(async () => {
  groble = await build({ PAYMENT_PROVIDER: 'groble', GROBLE_WEBHOOK_SECRET: 'checkout-link-test-secret', GROBLE_PRODUCT_LINKS: LINKS });
  mock = await build({ PAYMENT_PROVIDER: 'mock' });
});
afterAll(async () => {
  await groble.close();
  await mock.close();
});

const api = async (app: App, method: 'GET' | 'POST', url: string, opts: { token?: string; body?: unknown } = {}) => {
  const res = await app.inject({
    method,
    url: `/api/v1${url}`,
    headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {},
    ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
  });
  return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
};

describe('결제창 연결 판정', () => {
  it('결제창이 연결되지 않은 상품은 webCheckout 이 false 이고 purchasable 은 그대로다', async () => {
    const list = (await api(groble, 'GET', '/products')).body as any[];
    expect(list.find((p) => p.id === 'report_compat_mini')).toMatchObject({ webCheckout: false, purchasable: true });
    expect(list.find((p) => p.id === 'report_compat')).toMatchObject({ webCheckout: true, purchasable: true });
  });

  it('연결되지 않은 상품 주문은 손님용 문구의 501 이다', async () => {
    const signup = await api(groble, 'POST', '/auth/signup', { body: { email: 'checkout-link1@example.com', password: 'password123' } });
    const token = signup.body.accessToken as string;
    const add = async (name: string, relation: string, birth: object) => (await api(groble, 'POST', '/profiles', { token, body: { name, relation, birth } })).body.id as string;
    const me = await add('서윤', 'self', BIRTH);
    const boss = await add('김부장', 'boss', OTHER);

    const r = await api(groble, 'POST', '/orders', { token, body: { productId: 'report_compat_mini', profileId: me, partnerProfileId: boss } });
    expect(r.status).toBe(501);
    expect(r.body.error.code).toBe('NOT_CONFIGURED');
    expect(r.body.error.details.reason).toBe('CHECKOUT_NOT_LINKED');
    const message = r.body.error.message as string;
    expect(message).toContain('관계별 미니 궁합은 지금 결제할 수 없어요');
    // 환경 변수 이름이나 개발자용 설명이 손님에게 보이지 않는다
    expect(message).not.toMatch(/[A-Z][A-Z_]{5,}/);
    expect(message).not.toContain('환경변수');

    // 연결된 상품은 같은 설정에서 주문이 만들어진다
    const ok = await api(groble, 'POST', '/orders', { token, body: { productId: 'report_compat', profileId: me, partnerProfileId: boss } });
    expect(ok.status).toBe(201);
  });

  it('목업 결제에서는 모든 상품의 webCheckout 이 true 다', async () => {
    const list = (await api(mock, 'GET', '/products')).body as any[];
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((p) => p.webCheckout === true)).toBe(true);
  });
});

describe('설정되지 않은 기능의 오류 문구', () => {
  it('환경 변수 이름을 문구에 넣지 않고 details 에만 남긴다', () => {
    const err = notConfigured('결제', ['X_KEY']);
    expect(err.message).toBe('결제는 지금 이용할 수 없어요. 잠시 뒤에 다시 시도해 주세요.');
    expect(err.details).toEqual({ envKeys: ['X_KEY'] });
    expect(err.statusCode).toBe(501);
  });

  it('받침과 괄호에 맞춰 조사를 고른다', () => {
    expect(notConfigured('카카오 로그인', []).message).toMatch(/^카카오 로그인은 /);
    expect(notConfigured('푸시 알림(FCM)', []).message).toMatch(/^푸시 알림\(FCM\)은 /);
    expect(notConfigured('토스 광고 보상', []).message).toMatch(/^토스 광고 보상은 /);
    expect(notConfigured('App Store 인앱결제 검증', []).message).toMatch(/^App Store 인앱결제 검증은 /);
    expect(notConfigured('Google Play 결제', []).message).toMatch(/^Google Play 결제는 /);
  });
});
