/**
 * 신년운세 선물하기(docs/features/gift.md)
 * - 결제 확정 → 산 사람에게 지급하지 않고 선물 생성, 호칭·메시지는 주문 metadata 에서 지움
 * - 링크(32바이트 난수, DB 에는 해시만) · 다시 만들면 전 링크는 열리지 않음 · 공개 정보에 이메일 없음
 * - 받기(게스트 가능) 한 번만(동시 요청) · 이미 가진 사주 거절 · 만료 · 환불 전/후 · 그로블 환불 웹훅 회수
 * - 앱 출처·게스트·선물할 수 없는 상품의 선물 주문 거절, 게스트로 받은 선물의 가입 병합, 탈퇴 때 메시지 삭제
 * - 로그에 메시지·호칭이 남지 않음, 조회·받기 요청 수 제한
 * 진짜 D1 로도 돈다: TEST_D1=1 npm test -w @saju/api
 */
import { createHash, createHmac } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations, type Db } from '../src/db/local.js';
import { entitlements, gifts, orders } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';

const BIRTH = { calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'male' } as const;
const MOM = { calendar: 'lunar', year: 1962, month: 3, day: 8, hour: null, minute: null, gender: 'female' } as const;
const ADMIN = { 'x-admin-token': 'admin-secret-for-gift-tests' };
const MESSAGE = '엄마 새해 복 많이 받으세요 비밀문구7731';
const LABEL = '우리엄마7731';

type Res = { status: number; body: any };
const mkApi =
  (get: () => App) =>
  async (method: 'GET' | 'POST' | 'DELETE', url: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<Res> => {
    const res = await get().inject({
      method,
      url: `/api/v1${url}`,
      headers: { ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...(opts.headers ?? {}) },
      ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
    });
    return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
  };

let seq = 0;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

describe('선물하기 — mock 결제', () => {
  let app: App;
  let db: Db;
  let close: () => Promise<void>;
  const api = mkApi(() => app);

  beforeAll(async () => {
    const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '', SIGNUP_BONUS_CREDITS: '0', ADMIN_API_TOKEN: ADMIN['x-admin-token'], PUBLIC_WEB_URL: 'https://daldalsaju.test' });
    ({ db, close } = createDb(':memory:'));
    await runMigrations(db);
    await seedProducts(db);
    app = buildApp({ config, db });
  });
  afterAll(async () => {
    await app.close();
    await close();
  });
  afterEach(() => vi.restoreAllMocks());

  async function member(nickname?: string) {
    const email = `gift${++seq}@example.com`;
    const r = await api('POST', '/auth/signup', { body: { email, password: 'password123', ...(nickname ? { nickname } : {}) } });
    expect(r.status).toBe(201);
    return { token: r.body.accessToken as string, email };
  }
  async function guest() {
    const r = await api('POST', '/auth/guest', { body: { deviceId: `gift-device-${++seq}-xxxx` } });
    expect(r.status).toBe(200);
    return r.body.accessToken as string;
  }
  const profile = async (token: string, birth: object = MOM, name = '엄마') => (await api('POST', '/profiles', { token, body: { name, relation: 'self', birth } })).body.id as string;
  /** 선물 주문 → mock 승인 → 선물 */
  async function buyGift(token: string, gift: Record<string, string> = { recipientLabel: LABEL, message: MESSAGE }) {
    const o = await api('POST', '/orders', { token, body: { productId: 'report_newyear_2027', gift } });
    expect(o.status).toBe(201);
    const c = await api('POST', '/payments/confirm', { token, body: { provider: 'mock', orderId: o.body.order.id, amount: o.body.order.amount } });
    expect(c.status).toBe(200);
    const list = (await api('GET', '/gifts', { token })).body as any[];
    const g = list.find((x) => x.orderId === o.body.order.id);
    expect(g).toBeTruthy();
    return { orderId: o.body.order.id as string, gift: g, confirm: c.body };
  }
  const link = async (token: string, giftId: string) => {
    const r = await api('POST', `/gifts/${giftId}/link`, { token });
    expect(r.status).toBe(201);
    return r.body as { token: string; url: string; giftId: string };
  };
  const keys = async (token: string) => ((await api('GET', '/wallet', { token })).body.entitlements as { key: string }[]).map((e) => e.key);
  const refund = (orderId: string) => api('POST', `/admin/orders/${orderId}/refund`, { headers: ADMIN, body: { reason: '테스트 환불' } });

  describe('주문과 결제 확정', () => {
    it('선물 주문은 프로필 없이 만들고, 결제가 확정되면 산 사람에게 지급하지 않고 대기 중인 선물을 만든다', async () => {
      const buyer = await member();
      const before = await keys(buyer.token);
      const { orderId, gift, confirm } = await buyGift(buyer.token);
      expect(confirm.granted.entitlements).toEqual([]);
      expect(await keys(buyer.token)).toEqual(before);
      expect(gift).toMatchObject({ productId: 'report_newyear_2027', productName: '2027 신년운세', year: 2027, status: 'pending', recipientLabel: LABEL, message: MESSAGE, linkIssued: false });
      // 받을 수 있는 기간은 결제 확정부터 90일
      const days = (Date.parse(gift.expiresAt) - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(89.9);
      expect(days).toBeLessThanOrEqual(90);
      // 결제 내역에 선물 표시, 금액은 같은 상품과 같다
      const o = (await api('GET', `/orders/${orderId}`, { token: buyer.token })).body;
      expect(o).toMatchObject({ gift: true, amount: 5900, status: 'paid', productId: 'report_newyear_2027' });
      // 호칭·메시지는 선물로 옮기고 주문 metadata 에서는 지운다
      const [row] = await db.select().from(orders).where(eq(orders.id, orderId));
      expect(JSON.stringify(row!.metadata)).not.toContain(MESSAGE);
      expect(JSON.stringify(row!.metadata)).not.toContain(LABEL);
      expect(row!.metadata).toMatchObject({ gift: true });
    });

    it('선물 주문은 대상 프로필이 없어도 되고, 보내도 저장하지 않는다', async () => {
      const buyer = await member();
      const pid = await profile(buyer.token, BIRTH, '본인');
      const o = await api('POST', '/orders', { token: buyer.token, body: { productId: 'report_newyear_2027', profileId: pid, gift: {} } });
      expect(o.status).toBe(201);
      const [row] = await db.select().from(orders).where(eq(orders.id, o.body.order.id));
      expect((row!.metadata as Record<string, unknown>).profileId).toBeUndefined();
    });

    it('이미 내 신년운세를 가진 사람도 선물은 살 수 있다(ALREADY_OWNED 아님)', async () => {
      const buyer = await member();
      const pid = await profile(buyer.token, BIRTH, '본인');
      const own = await api('POST', '/orders', { token: buyer.token, body: { productId: 'report_newyear_2027', profileId: pid } });
      await api('POST', '/payments/confirm', { token: buyer.token, body: { provider: 'mock', orderId: own.body.order.id, amount: 5900 } });
      await buyGift(buyer.token);
    });

    it('선물할 수 없는 상품·게스트·앱 출처는 거절한다', async () => {
      const buyer = await member();
      expect((await api('POST', '/orders', { token: buyer.token, body: { productId: 'report_saju_lifetime', gift: {} } })).status).toBe(400);
      expect((await api('POST', '/orders', { token: buyer.token, body: { productId: 'chat_pack_10', gift: {} } })).status).toBe(400);
      const g = await guest();
      const r = await api('POST', '/orders', { token: g, body: { productId: 'report_newyear_2027', gift: {} } });
      expect(r.status).toBe(403);
      expect(r.body.error.details.reason).toBe('LOGIN_REQUIRED');
      for (const origin of ['capacitor://localhost', 'https://localhost', 'http://localhost']) {
        const app403 = await api('POST', '/orders', { token: buyer.token, headers: { origin }, body: { productId: 'report_newyear_2027', gift: {} } });
        expect(app403.status).toBe(403);
        expect(app403.body.error.details.reason).toBe('GIFT_WEB_ONLY');
        expect(app403.body.error.message).not.toMatch(/웹|daldalsaju/);
      }
      // 앱 인앱결제 경로에는 선물 옵션이 없다 — 보내도 무시되고 선물이 생기지 않는다
      const before = ((await api('GET', '/gifts', { token: buyer.token })).body as unknown[]).length;
      await api('POST', '/payments/iap/check', { token: buyer.token, body: { platform: 'ios', productId: 'com.daldalsaju.report.newyear2027', gift: { message: 'x' } } });
      expect(((await api('GET', '/gifts', { token: buyer.token })).body as unknown[]).length).toBe(before);
    });

    it('호칭 20자·메시지 100자를 넘으면 400, 줄바꿈·제어 문자는 빈칸으로 바꾼다', async () => {
      const buyer = await member();
      expect((await api('POST', '/orders', { token: buyer.token, body: { productId: 'report_newyear_2027', gift: { recipientLabel: '가'.repeat(21) } } })).status).toBe(400);
      expect((await api('POST', '/orders', { token: buyer.token, body: { productId: 'report_newyear_2027', gift: { message: '가'.repeat(101) } } })).status).toBe(400);
      expect((await api('POST', '/orders', { token: buyer.token, body: { productId: 'report_newyear_2027', gift: { senderLabel: '가'.repeat(21) } } })).status).toBe(400);
      const { gift } = await buyGift(buyer.token, { message: '첫 줄\n\n둘째 줄\u0007', recipientLabel: '  아빠  ' });
      expect(gift.message).toBe('첫 줄 둘째 줄');
      expect(gift.recipientLabel).toBe('아빠');
    });
  });

  describe('링크와 공개 정보', () => {
    it('링크 토큰은 32바이트 난수(base64url 43자)이고 DB 에는 해시만 남는다', async () => {
      const buyer = await member();
      const { gift } = await buyGift(buyer.token);
      const l = await link(buyer.token, gift.id);
      expect(l.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(l.url).toBe(`https://daldalsaju.test/gift/${l.token}`);
      const [row] = await db.select().from(gifts).where(eq(gifts.id, gift.id));
      expect(row!.tokenHash).toBe(sha256(l.token));
      expect(JSON.stringify(row)).not.toContain(l.token);
      expect(((await api('GET', '/gifts', { token: buyer.token })).body as any[]).find((x) => x.id === gift.id).linkIssued).toBe(true);
    });

    it('공개 정보에는 상품·보내는 사람 이름·호칭·메시지·상태·기한만 있고 이메일은 없다', async () => {
      const buyer = await member();
      const { gift } = await buyGift(buyer.token);
      const l = await link(buyer.token, gift.id);
      const r = await api('POST', '/gifts/lookup', { body: { token: l.token } });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ productId: 'report_newyear_2027', productName: '2027 신년운세', year: 2027, recipientLabel: LABEL, message: MESSAGE, status: 'pending', redeemedProfileId: null, mine: false });
      // 이메일 가입의 기본 닉네임은 이메일 앞부분 — 그대로 보이면 이메일 일부가 드러나므로 이름 없이 둔다
      expect(r.body.senderLabel).toBeNull();
      const text = JSON.stringify(r.body);
      expect(text).not.toContain(buyer.email);
      expect(text).not.toContain(buyer.email.split('@')[0]);
      expect(Object.keys(r.body).sort()).toEqual(['expiresAt', 'message', 'mine', 'productId', 'productName', 'recipientLabel', 'redeemedProfileId', 'senderLabel', 'status', 'year']);
      // 산 사람이 열면 mine
      expect((await api('POST', '/gifts/lookup', { token: buyer.token, body: { token: l.token } })).body.mine).toBe(true);
    });

    it('닉네임을 따로 정했거나 보내는 사람 이름을 적으면 그 이름이 보인다', async () => {
      const a = await member('달달이');
      const ga = await buyGift(a.token);
      expect((await api('POST', '/gifts/lookup', { body: { token: (await link(a.token, ga.gift.id)).token } })).body.senderLabel).toBe('달달이');
      const b = await member();
      const gb = await buyGift(b.token, { senderLabel: '막내딸' });
      expect((await api('POST', '/gifts/lookup', { body: { token: (await link(b.token, gb.gift.id)).token } })).body.senderLabel).toBe('막내딸');
    });

    it('링크를 다시 만들면 전 링크는 열리지 않는다(404). 모르는 토큰·형식이 틀린 토큰도 404·400', async () => {
      const buyer = await member();
      const { gift } = await buyGift(buyer.token);
      const first = await link(buyer.token, gift.id);
      const second = await link(buyer.token, gift.id);
      expect(second.token).not.toBe(first.token);
      expect((await api('POST', '/gifts/lookup', { body: { token: first.token } })).status).toBe(404);
      expect((await api('POST', '/gifts/lookup', { body: { token: second.token } })).status).toBe(200);
      expect((await api('POST', '/gifts/lookup', { body: { token: 'A'.repeat(43) } })).status).toBe(404);
      expect((await api('POST', '/gifts/lookup', { body: { token: 'short' } })).status).toBe(400);
      expect((await api('POST', '/gifts/lookup', { body: { token: `${'A'.repeat(40)}/..` } })).status).toBe(400);
    });

    it('다른 사람의 선물 링크는 만들 수 없다', async () => {
      const buyer = await member();
      const other = await member();
      const { gift } = await buyGift(buyer.token);
      expect((await api('POST', `/gifts/${gift.id}/link`, { token: other.token })).status).toBe(404);
      expect((await api('GET', '/gifts', { token: other.token })).body).toEqual([]);
    });
  });

  describe('받기', () => {
    it('게스트가 자기 사주로 받으면 그 사주의 2027 신년운세가 열리고, 다시 받을 수 없다', async () => {
      const buyer = await member();
      const { gift, orderId } = await buyGift(buyer.token);
      const l = await link(buyer.token, gift.id);
      const g = await guest();
      const pid = await profile(g);
      const r = await api('POST', '/gifts/redeem', { token: g, body: { token: l.token, profileId: pid } });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ giftId: gift.id, profileId: pid, year: 2027, entitlements: [`report:yearly:${pid}:2027`] });
      expect(await keys(g)).toContain(`report:yearly:${pid}:2027`);
      // 권한은 선물 주문이 준 것으로 기록된다(환불 때 회수)
      const [ent] = await db.select().from(entitlements).where(eq(entitlements.key, `report:yearly:${pid}:2027`));
      expect(ent!.orderId).toBe(orderId);
      // 신년운세 리포트가 열린다(결제 확정 때처럼 미리 만들어 둔다)
      expect((await api('POST', '/reports', { token: g, body: { type: 'yearly', profileId: pid, year: 2027 } })).status).toBe(201);
      // 받은 본인이 다시 열면 받은 사주로 이어 가고, 다시 받아도 같은 결과
      const again = await api('POST', '/gifts/lookup', { token: g, body: { token: l.token } });
      expect(again.body).toMatchObject({ status: 'redeemed', redeemedProfileId: pid, message: MESSAGE });
      expect((await api('POST', '/gifts/redeem', { token: g, body: { token: l.token, profileId: pid } })).status).toBe(200);
      // 다른 사람은 받을 수 없고 메시지도 보이지 않는다
      const stranger = await guest();
      const sp = await profile(stranger);
      const other = await api('POST', '/gifts/redeem', { token: stranger, body: { token: l.token, profileId: sp } });
      expect(other.status).toBe(409);
      expect(other.body.error.details.reason).toBe('GIFT_ALREADY_REDEEMED');
      expect((await api('POST', '/gifts/lookup', { token: stranger, body: { token: l.token } })).body).toMatchObject({ status: 'redeemed', message: null, redeemedProfileId: null });
      // 받은 선물은 링크를 다시 만들 수 없다, 산 사람 목록에는 받음
      expect((await api('POST', `/gifts/${gift.id}/link`, { token: buyer.token })).status).toBe(409);
      expect(((await api('GET', '/gifts', { token: buyer.token })).body as any[]).find((x) => x.id === gift.id).status).toBe('redeemed');
      // 산 사람에게는 여전히 권한이 없다
      expect((await keys(buyer.token)).some((k) => k.startsWith('report:yearly:') && k.includes(pid))).toBe(false);
    });

    it('로그인하지 않으면 받을 수 없고(401), 남의 사주로는 받을 수 없다(400)', async () => {
      const buyer = await member();
      const { gift } = await buyGift(buyer.token);
      const l = await link(buyer.token, gift.id);
      const g = await guest();
      const other = await guest();
      const otherPid = await profile(other);
      expect((await api('POST', '/gifts/redeem', { body: { token: l.token, profileId: otherPid } })).status).toBe(401);
      expect((await api('POST', '/gifts/redeem', { token: g, body: { token: l.token, profileId: otherPid } })).status).toBe(400);
      expect(((await api('GET', '/gifts', { token: buyer.token })).body as any[]).find((x) => x.id === gift.id).status).toBe('pending');
    });

    it('동시에 여러 사람이 받아도 한 사람만 받는다', async () => {
      const buyer = await member();
      const { gift } = await buyGift(buyer.token);
      const l = await link(buyer.token, gift.id);
      const people = await Promise.all([0, 1, 2, 3].map(async () => {
        const t = await guest();
        return { t, pid: await profile(t) };
      }));
      const rs = await Promise.all(people.map((p) => api('POST', '/gifts/redeem', { token: p.t, body: { token: l.token, profileId: p.pid } })));
      expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
      expect(rs.filter((r) => r.status === 409)).toHaveLength(3);
      const granted = await db.select().from(entitlements).where(eq(entitlements.orderId, (await db.select().from(gifts).where(eq(gifts.id, gift.id)))[0]!.orderId));
      expect(granted).toHaveLength(1);
    });

    it('같은 사람이 같은 선물을 두 사주로 동시에 받아도 한 사주만 받는다', async () => {
      const buyer = await member();
      const { gift } = await buyGift(buyer.token);
      const l = await link(buyer.token, gift.id);
      const g = await guest();
      const [a, b] = [await profile(g, MOM, '엄마'), await profile(g, BIRTH, '아빠')];
      const rs = await Promise.all([a, b].map((pid) => api('POST', '/gifts/redeem', { token: g, body: { token: l.token, profileId: pid } })));
      expect(rs.every((r) => r.status === 200)).toBe(true);
      expect(rs[0]!.body.profileId).toBe(rs[1]!.body.profileId);
      expect((await keys(g)).filter((k) => k.startsWith('report:yearly:'))).toHaveLength(1);
    });

    it('이미 그 사주의 2027 신년운세를 가졌으면 받지 않고(409) 선물은 그대로 남는다', async () => {
      const buyer = await member();
      const pid = await profile(buyer.token, BIRTH, '본인');
      const own = await api('POST', '/orders', { token: buyer.token, body: { productId: 'report_newyear_2027', profileId: pid } });
      await api('POST', '/payments/confirm', { token: buyer.token, body: { provider: 'mock', orderId: own.body.order.id, amount: 5900 } });
      const { gift } = await buyGift(buyer.token);
      const l = await link(buyer.token, gift.id);
      const r = await api('POST', '/gifts/redeem', { token: buyer.token, body: { token: l.token, profileId: pid } });
      expect(r.status).toBe(409);
      expect(r.body.error.details.reason).toBe('ALREADY_OWNED');
      // 산 사람이 자기 다른 사주로 받는 것은 막지 않는다
      const pid2 = await profile(buyer.token, MOM, '엄마');
      expect((await api('POST', '/gifts/redeem', { token: buyer.token, body: { token: l.token, profileId: pid2 } })).status).toBe(200);
      expect(await keys(buyer.token)).toContain(`report:yearly:${pid2}:2027`);
    });

    it('받을 수 있는 기간이 지나면 expired — 받기·링크 만들기 409', async () => {
      const buyer = await member();
      const { gift } = await buyGift(buyer.token);
      const l = await link(buyer.token, gift.id);
      await db.update(gifts).set({ expiresAt: Date.now() - 1000 }).where(eq(gifts.id, gift.id));
      expect((await api('POST', '/gifts/lookup', { body: { token: l.token } })).body.status).toBe('expired');
      const g = await guest();
      const r = await api('POST', '/gifts/redeem', { token: g, body: { token: l.token, profileId: await profile(g) } });
      expect(r.status).toBe(409);
      expect(r.body.error.details.reason).toBe('GIFT_EXPIRED');
      expect((await api('POST', `/gifts/${gift.id}/link`, { token: buyer.token })).body.error.details.reason).toBe('GIFT_EXPIRED');
      expect(((await api('GET', '/gifts', { token: buyer.token })).body as any[]).find((x) => x.id === gift.id).status).toBe('expired');
    });
  });

  describe('환불', () => {
    it('받기 전에 환불하면 선물이 무효가 되어 받을 수 없다', async () => {
      const buyer = await member();
      const { gift, orderId } = await buyGift(buyer.token);
      const l = await link(buyer.token, gift.id);
      expect((await refund(orderId)).status).toBe(200);
      expect((await api('POST', '/gifts/lookup', { body: { token: l.token } })).body.status).toBe('refunded');
      const g = await guest();
      const r = await api('POST', '/gifts/redeem', { token: g, body: { token: l.token, profileId: await profile(g) } });
      expect(r.status).toBe(409);
      expect(r.body.error.details.reason).toBe('GIFT_REFUNDED');
      expect((await api('POST', `/gifts/${gift.id}/link`, { token: buyer.token })).status).toBe(409);
    });

    it('받은 뒤에는 관리자 환불을 거절한다(열람 뒤 환불 불가)', async () => {
      const buyer = await member();
      const { gift, orderId } = await buyGift(buyer.token);
      const l = await link(buyer.token, gift.id);
      const g = await guest();
      const pid = await profile(g);
      await api('POST', '/gifts/redeem', { token: g, body: { token: l.token, profileId: pid } });
      const r = await refund(orderId);
      expect(r.status).toBe(409);
      expect(r.body.error.details.reason).toBe('GIFT_REDEEMED');
      expect(await keys(g)).toContain(`report:yearly:${pid}:2027`);
      expect((await api('GET', `/orders/${orderId}`, { token: buyer.token })).body.status).toBe('paid');
    });

    it('받기와 환불이 동시에 겹쳐도 "받았는데 환불됨"으로 권한이 남는 일은 없다', async () => {
      for (let i = 0; i < 3; i++) {
        const buyer = await member();
        const { gift, orderId } = await buyGift(buyer.token);
        const l = await link(buyer.token, gift.id);
        const g = await guest();
        const pid = await profile(g);
        const [redeem, ref] = await Promise.all([api('POST', '/gifts/redeem', { token: g, body: { token: l.token, profileId: pid } }), refund(orderId)]);
        const [row] = await db.select().from(gifts).where(eq(gifts.id, gift.id));
        const hasKey = (await keys(g)).includes(`report:yearly:${pid}:2027`);
        if (ref.status === 200) {
          expect(row!.status).toBe('refunded');
          expect(hasKey).toBe(false);
        } else {
          expect(redeem.status).toBe(200);
          expect(row!.status).toBe('redeemed');
          expect(hasKey).toBe(true);
        }
      }
    });
  });

  describe('계정', () => {
    it('게스트로 받은 뒤 기존 회원으로 로그인하면 받은 신년운세가 회원 계정으로 이어진다', async () => {
      const buyer = await member();
      const { gift } = await buyGift(buyer.token);
      const l = await link(buyer.token, gift.id);
      const g = await guest();
      const pid = await profile(g);
      await api('POST', '/gifts/redeem', { token: g, body: { token: l.token, profileId: pid } });
      const existing = await member();
      const login = await api('POST', '/auth/login', { token: g, body: { email: existing.email, password: 'password123' } });
      expect(login.status).toBe(200);
      const mt = login.body.accessToken as string;
      expect(await keys(mt)).toContain(`report:yearly:${pid}:2027`);
      expect((await api('POST', '/gifts/lookup', { token: mt, body: { token: l.token } })).body.redeemedProfileId).toBe(pid);
      expect((await api('POST', '/reports', { token: mt, body: { type: 'yearly', profileId: pid, year: 2027 } })).status).toBe(201);
    });

    it('산 사람이 탈퇴하면 호칭·메시지를 지우고, 받기 전 선물은 그대로 받을 수 있다', async () => {
      const buyer = await member('보내는사람');
      const { gift } = await buyGift(buyer.token);
      const l = await link(buyer.token, gift.id);
      expect((await api('DELETE', '/auth/me', { token: buyer.token })).status).toBe(204);
      const [row] = await db.select().from(gifts).where(eq(gifts.id, gift.id));
      expect(row).toMatchObject({ message: null, recipientLabel: null, senderLabel: null, status: 'pending' });
      const g = await guest();
      expect((await api('POST', '/gifts/redeem', { token: g, body: { token: l.token, profileId: await profile(g) } })).status).toBe(200);
    });
  });

  it('로그(console)에 메시지·호칭·토큰이 남지 않는다', async () => {
    const lines: string[] = [];
    for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void lines.push(a.map(String).join(' ')));
    const buyer = await member();
    const { gift, orderId } = await buyGift(buyer.token);
    const l = await link(buyer.token, gift.id);
    const g = await guest();
    await api('POST', '/gifts/lookup', { body: { token: l.token } });
    await api('POST', '/gifts/redeem', { token: g, body: { token: l.token, profileId: await profile(g) } });
    await refund(orderId);
    const all = lines.join('\n');
    expect(all).not.toContain(MESSAGE);
    expect(all).not.toContain(LABEL);
    expect(all).not.toContain(l.token);
  });

  it('GET /config 의 features.gift 는 결제가 설정돼 있을 때 켜진다', async () => {
    expect((await api('GET', '/config')).body.features.gift).toBe(true);
    const p = ((await api('GET', '/products')).body as any[]).find((x) => x.id === 'report_newyear_2027');
    expect(p.giftable).toBe(true);
    expect(((await api('GET', '/products')).body as any[]).find((x) => x.id === 'report_saju_lifetime').giftable).toBe(false);
  });
});

describe('선물하기 — 그로블 웹훅(운영 결제 경로)', () => {
  const SECRET = 'groble-gift-secret';
  let app: App;
  let db: Db;
  let close: () => Promise<void>;
  const api = mkApi(() => app);

  beforeAll(async () => {
    const config = loadConfig({
      __SKIP_ENV_FILE: '1',
      NODE_ENV: 'test',
      PAYMENT_PROVIDER: 'groble',
      GROBLE_WEBHOOK_SECRET: SECRET,
      // 선물도 같은 상품의 같은 결제창 링크를 쓴다
      GROBLE_PRODUCT_LINKS: 'report_newyear_2027=https://groble.im/payment/newyear27',
      ANTHROPIC_API_KEY: '',
      SIGNUP_BONUS_CREDITS: '0',
      ADMIN_API_TOKEN: ADMIN['x-admin-token'],
    });
    ({ db, close } = createDb(':memory:'));
    await runMigrations(db);
    await seedProducts(db);
    app = buildApp({ config, db });
  });
  afterAll(async () => {
    await app.close();
    await close();
  });

  const send = async (body: object) => {
    const raw = JSON.stringify(body);
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = createHmac('sha256', SECRET).update(`${ts}.${raw}`).digest('hex');
    const res = await app.inject({ method: 'POST', url: '/api/v1/payments/webhooks/groble', headers: { 'content-type': 'application/json', 'x-groble-timestamp': ts, 'x-groble-signature': sig }, payload: raw });
    return res.statusCode;
  };
  const object = (merchantUid: string, ref?: string) => ({
    merchantUid,
    ...(ref ? { sellerReference: ref } : {}),
    buyer: { type: 'GUEST', displayName: '홍길동', email: 'buyer@example.com' },
    content: { id: 'newyear27', title: '2027 신년운세', type: 'DOCUMENT', paymentType: 'ONE_TIME', inputMode: 'PAYMENT_WINDOW' },
    options: [],
    pricing: { currency: 'KRW', originalAmount: 5900, optionDiscountAmount: 0, finalAmount: 5900, couponDiscountAmount: 0 },
    payment: { purchasedAt: '2026-12-03T10:00:00+09:00' },
  });
  const completed = (ref: string, mu: string) => ({ id: `evt_${++seq}`, type: 'payment.completed', version: '2026-04-30', occurredAt: '2026-12-03T10:00:00+09:00', data: { object: object(mu, ref) } });
  const refunded = (mu: string) => ({
    id: `evt_${++seq}`,
    type: 'payment.refunded',
    version: '2026-04-30',
    occurredAt: '2026-12-04T10:00:00+09:00',
    data: { object: { ...object(mu), refund: { amount: 5900, currency: 'KRW', partialRefund: false, cancelledBy: 'SELLER', refundedAt: '2026-12-04T10:00:00+09:00' } } },
  });

  async function member() {
    const r = await api('POST', '/auth/signup', { body: { email: `groblegift${++seq}@example.com`, password: 'password123' } });
    return r.body.accessToken as string;
  }

  it('같은 결제창 링크로 결제하면 웹훅이 선물을 만들고, 받은 뒤 그로블에서 환불하면 받은 사람의 권한도 회수한다', async () => {
    const buyer = await member();
    const o = await api('POST', '/orders', { token: buyer, body: { productId: 'report_newyear_2027', gift: { message: '새해 선물' } } });
    expect(o.status).toBe(201);
    expect(o.body.checkout.redirectUrl).toBe(`https://groble.im/payment/newyear27?ref=${o.body.order.id}`);
    expect(await send(completed(o.body.order.id, 'mu-gift-1'))).toBe(200);
    const [gift] = (await api('GET', '/gifts', { token: buyer })).body as any[];
    expect(gift).toMatchObject({ status: 'pending', message: '새해 선물' });
    const l = (await api('POST', `/gifts/${gift.id}/link`, { token: buyer })).body.token as string;
    const g = (await api('POST', '/auth/guest', { body: { deviceId: `groble-gift-${++seq}-xxxx` } })).body.accessToken as string;
    const pid = (await api('POST', '/profiles', { token: g, body: { name: '친구', relation: 'self', birth: MOM } })).body.id as string;
    expect((await api('POST', '/gifts/redeem', { token: g, body: { token: l, profileId: pid } })).status).toBe(200);
    const has = async () => ((await api('GET', '/wallet', { token: g })).body.entitlements as { key: string }[]).some((e) => e.key === `report:yearly:${pid}:2027`);
    expect(await has()).toBe(true);
    // 그로블 판매자 화면에서 환불(장애 등 예외) → 웹훅으로 회수
    expect(await send(refunded('mu-gift-1'))).toBe(200);
    expect(await has()).toBe(false);
    const [row] = await db.select().from(gifts).where(eq(gifts.id, gift.id));
    expect(row!.status).toBe('refunded');
  });

  it('받기 전 그로블 환불 → 선물 무효', async () => {
    const buyer = await member();
    const o = await api('POST', '/orders', { token: buyer, body: { productId: 'report_newyear_2027', gift: {} } });
    await send(completed(o.body.order.id, 'mu-gift-2'));
    const [gift] = (await api('GET', '/gifts', { token: buyer })).body as any[];
    const l = (await api('POST', `/gifts/${gift.id}/link`, { token: buyer })).body.token as string;
    await send(refunded('mu-gift-2'));
    expect((await api('POST', '/gifts/lookup', { body: { token: l } })).body.status).toBe('refunded');
  });

  it('같은 선물(같은 호칭·메시지)을 결제 중이면 PAYMENT_IN_PROGRESS, 다른 선물이나 내 것은 새 주문', async () => {
    const buyer = await member();
    const gift = { recipientLabel: '엄마', message: '새해 복' };
    const a = await api('POST', '/orders', { token: buyer, body: { productId: 'report_newyear_2027', gift } });
    expect(a.status).toBe(201);
    const again = await api('POST', '/orders', { token: buyer, body: { productId: 'report_newyear_2027', gift } });
    expect(again.status).toBe(409);
    expect(again.body.error.details).toMatchObject({ reason: 'PAYMENT_IN_PROGRESS', orderId: a.body.order.id });
    // 같은 주문으로 결제창 다시 열기
    expect((await api('POST', '/orders', { token: buyer, body: { productId: 'report_newyear_2027', gift, resumeOrderId: a.body.order.id } })).status).toBe(201);
    expect((await api('POST', '/orders', { token: buyer, body: { productId: 'report_newyear_2027', gift: { recipientLabel: '아빠', message: '새해 복' } } })).status).toBe(201);
    const pid = (await api('POST', '/profiles', { token: buyer, body: { name: '본인', relation: 'self', birth: BIRTH } })).body.id as string;
    expect((await api('POST', '/orders', { token: buyer, body: { productId: 'report_newyear_2027', profileId: pid } })).status).toBe(201);
  });
});

describe('선물하기 — 요청 수 제한', () => {
  it('선물 조회·받기는 접속 IP 마다 gift 키로 센다', async () => {
    const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '' });
    const { db, close } = createDb(':memory:');
    await runMigrations(db);
    await seedProducts(db);
    const seen: string[] = [];
    const app = buildApp({ config, db, rateLimiters: { auth: { limit: async ({ key }) => (seen.push(key), { success: !key.startsWith('gift:') || seen.filter((k) => k.startsWith('gift:')).length <= 2 }) } } });
    const call = () => app.inject({ method: 'POST', url: '/api/v1/gifts/lookup', headers: { 'cf-connecting-ip': '203.0.113.9' }, payload: { token: 'B'.repeat(43) } });
    expect((await call()).statusCode).toBe(404);
    expect((await call()).statusCode).toBe(404);
    expect((await call()).statusCode).toBe(429);
    expect(seen).toContain('gift:203.0.113.9');
    await app.close();
    await close();
  });
});
