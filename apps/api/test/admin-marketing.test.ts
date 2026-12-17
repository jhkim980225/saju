/**
 * 관리자 마케팅 집계(GET /admin/marketing) — docs/features/ads-analytics.md 「관리자 마케팅 화면」.
 *  - 관리자만 본다(403)
 *  - 신규 회원(7일·앞 7일·30일), 마케팅 동의, 푸시 받는 회원, 30일 신규 회원의 첫 결제 전환, 가입 경로를 SQL 집계로 낸다
 *  - 새 게스트는 게스트로 만들어진 행(지금 게스트·합쳐진 게스트·나중에 회원이 된 계정)이고, 바로 가입한 계정은 세지 않는다
 *  - 첫 결제는 회원마다 가장 이른 결제 시각(나중에 환불된 주문 포함)으로 센다
 *  - 궁합 초대(만듦·연결·공유 그만둠·만료), 푸시 하루 집계(기록 없는 날은 null), 출석(오늘·7일·30일 보상)
 *  - 응답에는 숫자만 있고 이메일·닉네임·사용자 ID 가 없다
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import type { Db } from '../src/db/client.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { attendance, compatInvites, opsCounters, orders, pushTokens, users } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { newId } from '../src/lib/ids.js';
import { createAdminMarketingService } from '../src/modules/adminMarketing/service.js';
import { kstDate, kstDayStart } from '../src/modules/ops/service.js';

const ADMIN = { 'x-admin-token': 'admin-secret-for-marketing' };
const DAY = 86_400_000;
const HOUR = 3_600_000;

let app: App;
let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '', SIGNUP_BONUS_CREDITS: '0', ADMIN_API_TOKEN: ADMIN['x-admin-token'] });
  ({ db, close } = createDb(':memory:'));
  await runMigrations(db);
  await seedProducts(db);
  app = await buildApp({ config, db });
});
afterAll(async () => {
  await app.close();
  await close();
});

const api = async (method: 'GET' | 'POST', url: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
  const res = await app.inject({
    method,
    url: `/api/v1${url}`,
    headers: { ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...(opts.headers ?? {}) },
    ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
  });
  return { status: res.statusCode, headers: res.headers, body: res.body ? (JSON.parse(res.body) as any) : null };
};

/** 응답 JSON 의 모든 키 */
const keysOf = (v: unknown, out = new Set<string>()): Set<string> => {
  if (Array.isArray(v)) v.forEach((x) => keysOf(x, out));
  else if (v && typeof v === 'object')
    for (const [k, x] of Object.entries(v)) {
      out.add(k);
      keysOf(x, out);
    }
  return out;
};

// 기준 시각 — 실제 오늘과 겹치지 않게 지난 날짜로 고정한다(KST 2025-03-10 12:00)
const T = Date.parse('2025-03-10T03:00:00Z');
const TODAY = '2025-03-10';
/** 오늘에서 daysAgo 일 전 KST 10시 */
const at = (daysAgo: number, hour = 10) => kstDayStart(kstDate(T - daysAgo * DAY)) + hour * HOUR;
const dateOf = (daysAgo: number) => kstDate(T - daysAgo * DAY);

describe('관리자 마케팅 집계 — 계산', () => {
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    const user = async (key: string, v: Partial<typeof users.$inferInsert> & { provider: string; createdAt: number }) => {
      ids[key] = newId();
      await db.insert(users).values({ id: ids[key]!, nickname: `mk-${key}`, ...v });
    };
    await user('u1', { provider: 'email', email: 'mk-u1@example.com', createdAt: at(0), registeredAt: at(0), marketingConsent: true });
    // 바로 가입 — created_at(초 단위)과 registered_at 이 1초 안쪽으로 다르다: 새 게스트가 아니다
    await user('u2', { provider: 'kakao', createdAt: at(3), registeredAt: at(3) + 500 });
    // 게스트로 시작해 하루 뒤 네이버로 회원이 됨: 이틀 전 새 게스트, 하루 전 신규 회원
    await user('u3', { provider: 'naver', createdAt: at(2), registeredAt: at(1) });
    await user('u4', { provider: 'email', email: 'mk-u4@example.com', createdAt: at(10), registeredAt: at(10) });
    await user('u5', { provider: 'google', createdAt: at(40), registeredAt: at(40) });
    // 지금도 게스트 — 푸시 토큰이 있다
    await user('u6', { provider: 'guest', createdAt: at(0) });
    // 로그인으로 합쳐진 게스트
    await user('u7', { provider: 'guest', createdAt: at(1), deletedAt: at(1, 11) });
    // 나흘 전 가입하고 이틀 전 탈퇴 — 신규 회원 수에는 들고 지금 회원·동의 수에는 빠진다
    await user('u8', { provider: 'email', createdAt: at(4), registeredAt: at(4), deletedAt: at(2), marketingConsent: true });
    await user('u9', { provider: 'apple', createdAt: at(20), registeredAt: at(20) });
    // 푸시 수신을 끈 회원 — 토큰이 있어도 세지 않는다
    await user('u11', { provider: 'email', email: 'mk-u11@example.com', createdAt: at(50), registeredAt: at(50), pushEnabled: false });

    await db.insert(pushTokens).values([
      { id: newId(), userId: ids.u1!, token: 'mk-token-1', platform: 'android' },
      { id: newId(), userId: ids.u1!, token: 'mk-token-1b', platform: 'ios' },
      { id: newId(), userId: ids.u6!, token: 'mk-token-6', platform: 'android' },
      { id: newId(), userId: ids.u11!, token: 'mk-token-11', platform: 'android' },
    ]);

    const order = (userId: string, paidAt: number | null, status = 'paid') => ({
      id: newId(),
      userId,
      productId: 'chat_pack_10',
      orderName: '질문권 10회',
      amount: 3900,
      status,
      provider: 'mock',
      paidAt,
      createdAt: paidAt ?? T,
    });
    await db.insert(orders).values([
      order(ids.u4!, at(10)), // u4 첫 결제(열흘 전)
      order(ids.u4!, at(5)), // 두 번째 결제는 첫 결제가 아니다
      order(ids.u5!, at(1)), // 40일 전 가입 회원의 첫 결제(어제)
      order(ids.u9!, at(20), 'refunded'), // 환불됐어도 결제를 마친 적이 있다
      order(ids.u2!, null, 'pending'), // 결제하지 않은 주문
    ]);

    const invite = (v: Partial<typeof compatInvites.$inferInsert> & { createdAt: number }) => ({
      id: newId(),
      tokenHash: newId(),
      inviterUserId: ids.u1!,
      inviterProfileId: 'mk-profile',
      expiresAt: v.createdAt + 14 * DAY,
      ...v,
    });
    await db.insert(compatInvites).values([
      invite({ createdAt: at(2), status: 'connected', connectedAt: at(1) }),
      invite({ createdAt: at(3), status: 'revoked', connectedAt: at(3, 12) }),
      invite({ createdAt: at(20), status: 'pending' }), // 기간이 지난 대기
      invite({ createdAt: at(0), status: 'pending' }),
      invite({ createdAt: at(40), status: 'connected', connectedAt: at(39) }), // 30일 밖
    ]);

    await db.insert(opsCounters).values([
      { key: `d:${TODAY}:push.users`, value: 3, updatedAt: T },
      { key: `d:${TODAY}:push.sent`, value: 4, updatedAt: T },
      { key: `d:${dateOf(2)}:push.skipped`, value: 2, updatedAt: T },
      { key: `d:${dateOf(1)}:server.error`, value: 1, updatedAt: T },
    ]);

    const att = (key: string, daysAgo: number, rewardCredits = 0) => ({ id: newId(), userId: ids[key]!, date: dateOf(daysAgo), streak: 1, rewardCredits });
    await db.insert(attendance).values([att('u1', 0), att('u2', 0), att('u1', 1), att('u1', 6, 1), att('u3', 7, 1), att('u4', 29, 1), att('u4', 35, 1)]);
  });

  it('요약·가입 경로·일별 추이·초대·푸시·출석을 집계한다', async () => {
    const svc = createAdminMarketingService(db, { push: () => false }, () => T);
    const o = await svc.overview();
    expect(o.today).toBe(TODAY);
    expect(o.members).toEqual({
      total: 7, // u1·u2·u3·u4·u5·u9·u11
      new7d: 4, // u1·u2·u3·u8
      prev7d: 1, // u4
      new30d: 6, // + u4·u9
      marketingConsent: 1, // u8 은 탈퇴
      pushReceivers: 1, // u1(토큰 둘이어도 한 명)
      pushReceiversWithGuests: 2, // + u6
      paidOf30d: 2, // u4·u9(환불됨)
    });
    expect(o.signupsByProvider).toEqual([
      { provider: 'email', count: 3 },
      { provider: 'kakao', count: 1 },
      { provider: 'naver', count: 1 },
      { provider: 'google', count: 0 },
      { provider: 'apple', count: 1 },
    ]);

    expect(o.daily).toHaveLength(14);
    expect(o.daily[0]!.date).toBe(TODAY);
    expect(o.daily[13]!.date).toBe(dateOf(13));
    const d = (daysAgo: number) => o.daily.find((x) => x.date === dateOf(daysAgo))!;
    expect(d(0)).toMatchObject({ newGuests: 1, signups: 1, firstPayers: 0, invitesCreated: 1, invitesConnected: 0 });
    expect(d(1)).toMatchObject({ newGuests: 1, signups: 1, firstPayers: 1, invitesCreated: 0, invitesConnected: 1 });
    expect(d(2)).toMatchObject({ newGuests: 1, signups: 0, invitesCreated: 1 });
    expect(d(3)).toMatchObject({ newGuests: 0, signups: 1, invitesCreated: 1, invitesConnected: 1 });
    expect(d(4)).toMatchObject({ signups: 1 });
    expect(d(5)).toMatchObject({ firstPayers: 0 });
    expect(d(10)).toMatchObject({ signups: 1, firstPayers: 1 });

    expect(o.invites).toEqual({ created: 4, connected: 2, revoked: 1, expired: 1 });

    expect(o.push.enabled).toBe(false);
    expect(o.push.days).toHaveLength(7);
    expect(o.push.days[0]).toEqual({ date: TODAY, recorded: true, users: 3, sent: 4, failed: 0, removed: 0, skipped: 0 });
    // 푸시가 아닌 집계만 있는 날은 기록 없음
    expect(o.push.days[1]).toEqual({ date: dateOf(1), recorded: false, users: null, sent: null, failed: null, removed: null, skipped: null });
    expect(o.push.days[2]).toMatchObject({ recorded: true, users: 0, skipped: 2 });

    expect(o.attendance).toEqual({ today: 2, last7d: 4, rewards30d: 3, retentionDays: 40 });
  });
});

describe('관리자 마케팅 집계 — API', () => {
  it('관리자가 아니면 볼 수 없다', async () => {
    expect((await api('GET', '/admin/marketing')).status).toBe(403);
    expect((await api('GET', '/admin/marketing', { headers: { 'x-admin-token': 'wrong' } })).status).toBe(403);
    const g = await api('POST', '/auth/guest', { body: { deviceId: 'marketing-guest-device-0001' } });
    expect((await api('GET', '/admin/marketing', { token: g.body.accessToken })).status).toBe(403);
    const m = await api('POST', '/auth/signup', { body: { email: 'marketing-plain@example.com', password: 'password123', marketingConsent: true } });
    expect((await api('GET', '/admin/marketing', { token: m.body.accessToken })).status).toBe(403);
  });

  it('관리자는 숫자만 받는다 — 오늘 바로 가입한 회원은 새 게스트로 세지 않는다', async () => {
    const res = await api('GET', '/admin/marketing', { headers: ADMIN });
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const o = res.body;
    // 앞 테스트의 게스트 하나와 바로 가입 하나(오늘)
    expect(o.daily[0].date).toBe(kstDate(Date.now()));
    expect(o.daily[0].newGuests).toBe(1);
    expect(o.daily[0].signups).toBe(1);
    expect(o.members.new7d).toBe(1);
    expect(o.signupsByProvider.find((p: { provider: string }) => p.provider === 'email').count).toBe(1);

    // 개인정보 키·값이 없다
    const keys = keysOf(o);
    for (const k of ['email', 'name', 'nickname', 'birth', 'birthDate', 'userId', 'id', 'inviterUserId', 'inviteeUserId', 'token']) expect(keys.has(k)).toBe(false);
    const text = JSON.stringify(o);
    expect(text).not.toMatch(/@example\.com/);
    expect(text).not.toMatch(/mk-|mk-token/);
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  });
});
