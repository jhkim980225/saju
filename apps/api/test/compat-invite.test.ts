/**
 * 궁합 초대 링크(docs/features/compatibility.md 「궁합 초대 링크」)
 * - 만들기(게스트 가능, 내 사주만) · 링크(32바이트 난수, DB 에는 해시만) · 공개 조회 · 링크 다시 만들기
 * - 받기: 동의 없으면 거절 · 한 번만(동시 요청) · 내 초대는 못 받음 · 만료
 * - 결과: 두 사람 모두 보되 상대의 생년월일·시각·원국(일주·띠·차트)·근거·프로필 ID 가 응답에 없음
 * - 공유 그만두기·초대 지우기 뒤 접근 불가, 사주 삭제·탈퇴 정리, 게스트 병합, 연결된 사주의 출생 정보 변경 차단
 * - 대기 초대 수 한도, 로그에 호칭·토큰이 남지 않음, 조회·받기 요청 수 제한
 * 진짜 D1 로도 돈다: TEST_D1=1 npm test -w @saju/api
 */
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations, type Db } from '../src/db/local.js';
import { compatInvites } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';

/** 초대한 사람 */
const ME = { calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'male' } as const;
/** 받은 사람 — 다른 응답에서 찾기 쉬운 값 */
const PARTNER = { calendar: 'solar', year: 1993, month: 11, day: 27, hour: 7, minute: 45, gender: 'female' } as const;
const INVITER_LABEL = '초대자7731';
const INVITEE_LABEL = '받는이7731';
const PARTNER_PROFILE_NAME = '비밀이름4242';

type Res = { status: number; body: any };
let seq = 0;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** 응답 안의 모든 키(깊이 우선) */
function allKeys(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) for (const x of v) allKeys(x, out);
  else if (v && typeof v === 'object')
    for (const [k, x] of Object.entries(v)) {
      out.add(k);
      allKeys(x, out);
    }
  return out;
}

describe('궁합 초대 링크', () => {
  let app: App;
  let db: Db;
  let close: () => Promise<void>;

  const api = async (method: 'GET' | 'POST' | 'DELETE' | 'PATCH', url: string, opts: { token?: string; body?: unknown } = {}): Promise<Res> => {
    const res = await app.inject({
      method,
      url: `/api/v1${url}`,
      headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {},
      ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
    });
    return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
  };

  beforeAll(async () => {
    const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '', SIGNUP_BONUS_CREDITS: '0', PUBLIC_WEB_URL: 'https://daldalsaju.test' });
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

  async function member() {
    const email = `invite${++seq}@example.com`;
    const r = await api('POST', '/auth/signup', { body: { email, password: 'password123' } });
    expect(r.status).toBe(201);
    return { token: r.body.accessToken as string, email };
  }
  async function guest() {
    const r = await api('POST', '/auth/guest', { body: { deviceId: `invite-device-${++seq}-xxxx` } });
    expect(r.status).toBe(200);
    return r.body.accessToken as string;
  }
  const profile = async (token: string, birth: object = ME, name = '나') => {
    const r = await api('POST', '/profiles', { token, body: { name, relation: 'self', birth } });
    expect(r.status).toBe(201);
    return r.body as { id: string; dayPillar: string; zodiac: string };
  };
  const invite = async (token: string, profileId: string, inviterLabel: string | null = INVITER_LABEL) => {
    const r = await api('POST', '/compat-invites', { token, body: { profileId, ...(inviterLabel ? { inviterLabel } : {}) } });
    expect(r.status).toBe(201);
    return r.body as { invite: { id: string }; token: string; url: string };
  };
  const accept = (token: string, linkToken: string, profileId: string, extra: Record<string, unknown> = {}) =>
    api('POST', '/compat-invites/accept', { token, body: { token: linkToken, profileId, inviteeLabel: INVITEE_LABEL, consent: true, ...extra } });

  /** 초대한 사람(게스트)·받은 사람(게스트)이 연결된 상태 */
  async function connected() {
    const a = await guest();
    const pa = await profile(a);
    const l = await invite(a, pa.id);
    const b = await guest();
    const pb = await profile(b, PARTNER, PARTNER_PROFILE_NAME);
    const r = await accept(b, l.token, pb.id);
    expect(r.status).toBe(200);
    expect(r.body.inviteId).toBe(l.invite.id);
    return { a, pa, b, pb, l, id: l.invite.id };
  }

  describe('만들기와 링크', () => {
    it('게스트도 내 사주로 초대를 만들고, 링크 토큰은 DB 에 해시로만 남는다', async () => {
      const g = await guest();
      const p = await profile(g);
      const l = await invite(g, p.id);
      expect(l.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(l.url).toBe(`https://daldalsaju.test/invite/${l.token}`);
      expect(l.invite).toMatchObject({ role: 'inviter', status: 'pending', myProfileName: '나', myLabel: INVITER_LABEL, partnerLabel: null, connectedAt: null });
      const days = (Date.parse((l.invite as any).expiresAt) - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(13.9);
      expect(days).toBeLessThanOrEqual(14);
      const [row] = await db.select().from(compatInvites).where(eq(compatInvites.id, l.invite.id));
      expect(row!.tokenHash).toBe(sha256(l.token));
      expect(JSON.stringify(row)).not.toContain(l.token);
      const list = (await api('GET', '/compat-invites', { token: g })).body;
      expect(list.sent.map((x: any) => x.id)).toEqual([l.invite.id]);
      expect(list.received).toEqual([]);
    });

    it('남의 사주나 없는 사주로는 만들 수 없고, 로그인(게스트 포함)이 필요하다', async () => {
      const a = await guest();
      const pa = await profile(a);
      const b = await guest();
      expect((await api('POST', '/compat-invites', { token: b, body: { profileId: pa.id } })).status).toBe(404);
      expect((await api('POST', '/compat-invites', { token: b, body: { profileId: 'nope' } })).status).toBe(404);
      expect((await api('POST', '/compat-invites', { body: { profileId: pa.id } })).status).toBe(401);
    });

    it('호칭은 한 줄로 다듬고 20자를 넘으면 거절한다', async () => {
      const g = await guest();
      const p = await profile(g);
      const ok = await api('POST', '/compat-invites', { token: g, body: { profileId: p.id, inviterLabel: '  지\n민  ' } });
      expect(ok.body.invite.myLabel).toBe('지 민');
      expect((await api('POST', '/compat-invites', { token: g, body: { profileId: p.id, inviterLabel: '가'.repeat(21) } })).status).toBe(400);
    });

    it('공개 조회는 로그인 없이 초대한 사람 이름·상태·기한만 준다', async () => {
      const m = await member();
      const p = await profile(m.token);
      const l = await invite(m.token, p.id);
      const r = await api('POST', '/compat-invites/lookup', { body: { token: l.token } });
      expect(r.status).toBe(200);
      expect(Object.keys(r.body).sort()).toEqual(['acceptedInviteId', 'expiresAt', 'inviterLabel', 'mine', 'status']);
      expect(r.body).toMatchObject({ inviterLabel: INVITER_LABEL, status: 'pending', mine: false, acceptedInviteId: null });
      expect(JSON.stringify(r.body)).not.toContain(m.email.split('@')[0]);
      expect((await api('POST', '/compat-invites/lookup', { token: m.token, body: { token: l.token } })).body.mine).toBe(true);
      expect((await api('POST', '/compat-invites/lookup', { body: { token: 'A'.repeat(43) } })).status).toBe(404);
      expect((await api('POST', '/compat-invites/lookup', { body: { token: 'short' } })).status).toBe(400);
    });

    it('링크를 다시 만들면 전 링크는 열리지 않는다(연결 전에만)', async () => {
      const g = await guest();
      const p = await profile(g);
      const l = await invite(g, p.id);
      const again = await api('POST', `/compat-invites/${l.invite.id}/link`, { token: g });
      expect(again.status).toBe(201);
      expect(again.body.token).not.toBe(l.token);
      expect((await api('POST', '/compat-invites/lookup', { body: { token: l.token } })).status).toBe(404);
      expect((await api('POST', '/compat-invites/lookup', { body: { token: again.body.token } })).status).toBe(200);
      // 남의 초대는 다시 만들 수 없다
      expect((await api('POST', `/compat-invites/${l.invite.id}/link`, { token: await guest() })).status).toBe(404);
      // 연결된 뒤에는 다시 만들 수 없다
      const c = await connected();
      expect((await api('POST', `/compat-invites/${c.id}/link`, { token: c.a })).status).toBe(409);
    });

    it('연결되지 않은 초대는 한 사람이 20개까지(동시에 만들어도 넘지 않는다)', async () => {
      const g = await guest();
      const p = await profile(g);
      for (let i = 0; i < 17; i++) await invite(g, p.id);
      const rs = await Promise.all([0, 1, 2, 3, 4].map(() => api('POST', '/compat-invites', { token: g, body: { profileId: p.id } })));
      expect(rs.filter((r) => r.status === 201)).toHaveLength(3);
      expect(rs.filter((r) => r.status === 409).every((r) => r.body.error.details.reason === 'INVITE_LIMIT')).toBe(true);
      expect((await db.select().from(compatInvites).where(eq(compatInvites.status, 'pending'))).filter((r) => r.inviterProfileId === p.id)).toHaveLength(20);
    });
  });

  describe('받기', () => {
    it('결과 공유에 동의하지 않으면 거절하고 초대는 그대로 대기한다', async () => {
      const a = await guest();
      const l = await invite(a, (await profile(a)).id);
      const b = await guest();
      const pb = await profile(b, PARTNER);
      for (const consent of [undefined, false, 'true'] as const) {
        const r = await api('POST', '/compat-invites/accept', { token: b, body: { token: l.token, profileId: pb.id, ...(consent === undefined ? {} : { consent }) } });
        expect(r.status).toBe(400);
      }
      expect((await api('POST', '/compat-invites/accept', { token: b, body: { token: l.token, profileId: pb.id } })).body.error.message).toBe('궁합 결과를 함께 보는 것에 동의해 주세요.');
      const [row] = await db.select().from(compatInvites).where(eq(compatInvites.id, l.invite.id));
      expect(row).toMatchObject({ status: 'pending', inviteeUserId: null, consentedAt: null });
    });

    it('받으면 연결되고 동의 시각이 남는다. 같은 사람이 다시 받아도 같은 결과', async () => {
      const c = await connected();
      const [row] = await db.select().from(compatInvites).where(eq(compatInvites.id, c.id));
      expect(row).toMatchObject({ status: 'connected', inviteeProfileId: c.pb.id, inviteeLabel: INVITEE_LABEL });
      expect(row!.consentedAt).toBeGreaterThan(0);
      expect(row!.connectedAt).toBeGreaterThan(0);
      const again = await accept(c.b, c.l.token, c.pb.id);
      expect(again.status).toBe(200);
      expect(again.body.inviteId).toBe(c.id);
      const look = await api('POST', '/compat-invites/lookup', { token: c.b, body: { token: c.l.token } });
      expect(look.body).toMatchObject({ status: 'connected', acceptedInviteId: c.id, inviterLabel: INVITER_LABEL });
      // 연결된 뒤 제3자에게는 초대한 사람 이름도 보이지 않는다
      const other = await api('POST', '/compat-invites/lookup', { body: { token: c.l.token } });
      expect(other.body).toMatchObject({ status: 'connected', inviterLabel: null, acceptedInviteId: null });
      expect((await accept(await guest(), c.l.token, 'x')).body.error.details.reason).toBe('INVITE_ALREADY_ACCEPTED');
    });

    it('동시에 여러 사람이 받아도 한 사람만 연결된다', async () => {
      const a = await guest();
      const l = await invite(a, (await profile(a)).id);
      const people = await Promise.all(
        [0, 1, 2, 3].map(async () => {
          const t = await guest();
          return { t, pid: (await profile(t, PARTNER)).id };
        }),
      );
      const rs = await Promise.all(people.map((p) => accept(p.t, l.token, p.pid)));
      expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
      expect(rs.filter((r) => r.status === 409)).toHaveLength(3);
      const winner = people[rs.findIndex((r) => r.status === 200)]!;
      const [row] = await db.select().from(compatInvites).where(eq(compatInvites.id, l.invite.id));
      expect(row!.inviteeProfileId).toBe(winner.pid);
    });

    it('내가 보낸 초대는 받을 수 없고, 남의 사주로도 받을 수 없다', async () => {
      const a = await guest();
      const pa = await profile(a);
      const l = await invite(a, pa.id);
      const own = await accept(a, l.token, (await profile(a, PARTNER, '다른사주')).id);
      expect(own.status).toBe(409);
      expect(own.body.error.details.reason).toBe('INVITE_OWN');
      const b = await guest();
      expect((await accept(b, l.token, pa.id)).status).toBe(404);
      expect((await api('POST', '/compat-invites/accept', { body: { token: l.token, profileId: pa.id, consent: true } })).status).toBe(401);
    });

    it('기간(14일)이 지난 초대는 받을 수 없다', async () => {
      const a = await guest();
      const l = await invite(a, (await profile(a)).id);
      await db.update(compatInvites).set({ expiresAt: Date.now() - 1000 }).where(eq(compatInvites.id, l.invite.id));
      expect((await api('POST', '/compat-invites/lookup', { body: { token: l.token } })).body.status).toBe('expired');
      const b = await guest();
      const r = await accept(b, l.token, (await profile(b, PARTNER)).id);
      expect(r.status).toBe(409);
      expect(r.body.error.details.reason).toBe('INVITE_EXPIRED');
      expect((await api('POST', `/compat-invites/${l.invite.id}/link`, { token: a })).status).toBe(409);
      expect((await api('GET', '/compat-invites', { token: a })).body.sent[0].status).toBe('expired');
    });
  });

  describe('결과', () => {
    it('두 사람 모두 결과를 보고, 상대의 생년월일·시각·원국·근거·프로필 ID 는 응답에 없다', async () => {
      const c = await connected();
      const forInviter = await api('GET', `/compat-invites/${c.id}/result`, { token: c.a });
      const forInvitee = await api('GET', `/compat-invites/${c.id}/result`, { token: c.b });
      expect(forInviter.status).toBe(200);
      expect(forInvitee.status).toBe(200);
      // 같은 두 사람이므로 점수·등급·한 줄 평은 같다
      expect(forInviter.body.result.score).toBe(forInvitee.body.result.score);
      expect(forInviter.body.headline).toBe(forInvitee.body.headline);
      expect(forInviter.body).toMatchObject({ role: 'inviter', a: { name: '나' }, b: { name: INVITEE_LABEL } });
      expect(forInvitee.body).toMatchObject({ role: 'invitee', a: { name: PARTNER_PROFILE_NAME }, b: { name: INVITER_LABEL } });
      for (const [res, partner] of [
        [forInviter, c.pb],
        [forInvitee, c.pa],
      ] as const) {
        const keys = allKeys(res.body);
        for (const k of ['chart', 'birth', 'pillars', 'dayPillar', 'zodiac', 'factors', 'basis', 'year', 'month', 'day', 'hour', 'minute', 'profileId', 'inviteeProfileId', 'inviterProfileId', 'unlockProductId']) expect(keys.has(k)).toBe(false);
        const text = JSON.stringify(res.body);
        expect(text).not.toContain(partner.id);
        expect(text).not.toContain(partner.dayPillar);
        expect(res.body.sections.length).toBeGreaterThan(0);
        expect(res.body.sections.every((s: any) => !s.locked)).toBe(true);
      }
      expect(JSON.stringify(forInviter.body)).not.toContain(PARTNER_PROFILE_NAME);
      expect(JSON.stringify(forInviter.body)).not.toContain('1993');
      expect(JSON.stringify(forInvitee.body)).not.toContain('1990');
      // 목록에도 상대의 사주 이름·프로필 ID 가 없다
      const listA = JSON.stringify((await api('GET', '/compat-invites', { token: c.a })).body);
      expect(listA).not.toContain(PARTNER_PROFILE_NAME);
      expect(listA).not.toContain(c.pb.id);
      expect(listA).toContain(INVITEE_LABEL);
      const listB = (await api('GET', '/compat-invites', { token: c.b })).body;
      expect(listB.received).toHaveLength(1);
      expect(listB.received[0]).toMatchObject({ role: 'invitee', status: 'connected', myProfileName: PARTNER_PROFILE_NAME, partnerLabel: INVITER_LABEL });
      expect(JSON.stringify(listB)).not.toContain(c.pa.id);
      // 초대한 사람이 받은 사람의 사주 ID 로 일반 궁합을 부를 수 없다
      expect((await api('POST', '/compatibility', { token: c.a, body: { profileIdA: c.pa.id, profileIdB: c.pb.id } })).status).toBe(404);
    });

    it('상대 이름을 적지 않았으면 "상대"로 보인다', async () => {
      const a = await guest();
      const l = await invite(a, (await profile(a)).id, null);
      const b = await guest();
      const pb = await profile(b, PARTNER, PARTNER_PROFILE_NAME);
      const r = await api('POST', '/compat-invites/accept', { token: b, body: { token: l.token, profileId: pb.id, consent: true } });
      expect(r.status).toBe(200);
      expect((await api('GET', `/compat-invites/${l.invite.id}/result`, { token: a })).body.b.name).toBe('상대');
      expect((await api('GET', `/compat-invites/${l.invite.id}/result`, { token: b })).body.b.name).toBe('상대');
    });

    it('두 사람이 아니면 결과를 볼 수 없고, 연결 전에도 볼 수 없다', async () => {
      const c = await connected();
      expect((await api('GET', `/compat-invites/${c.id}/result`, { token: await guest() })).status).toBe(404);
      expect((await api('GET', `/compat-invites/${c.id}/result`)).status).toBe(401);
      const a = await guest();
      const l = await invite(a, (await profile(a)).id);
      expect((await api('GET', `/compat-invites/${l.invite.id}/result`, { token: a })).status).toBe(404);
    });
  });

  describe('공유 그만두기·지우기', () => {
    it('받은 사람이 공유를 그만두면 두 사람 모두 결과를 볼 수 없고 받은 사람 쪽 값이 지워진다', async () => {
      const c = await connected();
      expect((await api('POST', `/compat-invites/${c.id}/revoke`, { token: c.a })).status).toBe(404);
      expect((await api('POST', `/compat-invites/${c.id}/revoke`, { token: c.b })).status).toBe(204);
      expect((await api('GET', `/compat-invites/${c.id}/result`, { token: c.a })).status).toBe(404);
      expect((await api('GET', `/compat-invites/${c.id}/result`, { token: c.b })).status).toBe(404);
      const [row] = await db.select().from(compatInvites).where(eq(compatInvites.id, c.id));
      expect(row).toMatchObject({ status: 'revoked', inviteeUserId: null, inviteeProfileId: null, inviteeLabel: null, consentedAt: null });
      const sent = (await api('GET', '/compat-invites', { token: c.a })).body.sent;
      expect(sent[0]).toMatchObject({ id: c.id, status: 'revoked', partnerLabel: null });
      expect((await api('GET', '/compat-invites', { token: c.b })).body.received).toEqual([]);
      // 같은 링크로 다시 받을 수 없다
      expect((await accept(c.b, c.l.token, c.pb.id)).body.error.details.reason).toBe('INVITE_REVOKED');
    });

    it('초대한 사람이 지우면 받은 사람 쪽에서도 결과가 사라진다', async () => {
      const c = await connected();
      expect((await api('DELETE', `/compat-invites/${c.id}`, { token: c.b })).status).toBe(404);
      expect((await api('DELETE', `/compat-invites/${c.id}`, { token: c.a })).status).toBe(204);
      expect((await api('GET', `/compat-invites/${c.id}/result`, { token: c.b })).status).toBe(404);
      expect((await api('GET', '/compat-invites', { token: c.b })).body.received).toEqual([]);
      expect((await api('POST', '/compat-invites/lookup', { body: { token: c.l.token } })).status).toBe(404);
    });

    it('사주를 지우면 — 받은 쪽은 공유를 그만둔 것으로, 초대한 쪽은 초대가 지워진다', async () => {
      const c1 = await connected();
      expect((await api('DELETE', `/profiles/${c1.pb.id}`, { token: c1.b })).status).toBe(204);
      const [r1] = await db.select().from(compatInvites).where(eq(compatInvites.id, c1.id));
      expect(r1).toMatchObject({ status: 'revoked', inviteeProfileId: null });
      const c2 = await connected();
      expect((await api('DELETE', `/profiles/${c2.pa.id}`, { token: c2.a })).status).toBe(204);
      expect(await db.select().from(compatInvites).where(eq(compatInvites.id, c2.id))).toEqual([]);
    });

    it('연결된 초대에 쓴 내 사주는 출생 정보를 바꿀 수 없다(이름은 바꿀 수 있다)', async () => {
      const c = await connected();
      const birth = { ...ME, day: 16 };
      const r = await api('PATCH', `/profiles/${c.pa.id}`, { token: c.a, body: { birth } });
      expect(r.status).toBe(409);
      expect((await api('PATCH', `/profiles/${c.pa.id}`, { token: c.a, body: { name: '새이름' } })).status).toBe(200);
      // 받은 사람은 자기 사주를 고칠 수 있다(공유에 동의한 본인 정보)
      expect((await api('PATCH', `/profiles/${c.pb.id}`, { token: c.b, body: { birth: { ...PARTNER, day: 26 } } })).status).toBe(200);
    });
  });

  describe('계정', () => {
    it('초대한 사람이 탈퇴하면 초대가 지워지고, 받은 사람이 탈퇴하면 공유를 그만둔 것이 된다', async () => {
      const inviter = await member();
      const pa = await profile(inviter.token);
      const l = await invite(inviter.token, pa.id);
      const b = await guest();
      const pb = await profile(b, PARTNER);
      expect((await accept(b, l.token, pb.id)).status).toBe(200);
      expect((await api('DELETE', '/auth/me', { token: inviter.token })).status).toBe(204);
      expect(await db.select().from(compatInvites).where(eq(compatInvites.id, l.invite.id))).toEqual([]);
      expect((await api('GET', `/compat-invites/${l.invite.id}/result`, { token: b })).status).toBe(404);

      const a2 = await guest();
      const l2 = await invite(a2, (await profile(a2)).id);
      const invitee = await member();
      expect((await accept(invitee.token, l2.token, (await profile(invitee.token, PARTNER)).id)).status).toBe(200);
      expect((await api('DELETE', '/auth/me', { token: invitee.token })).status).toBe(204);
      const [row] = await db.select().from(compatInvites).where(eq(compatInvites.id, l2.invite.id));
      expect(row).toMatchObject({ status: 'revoked', inviteeUserId: null, inviteeProfileId: null, inviteeLabel: null });
    });

    it('게스트로 보낸·받은 초대는 기존 회원으로 로그인하면 회원 계정으로 이어진다', async () => {
      const c = await connected();
      const m1 = await member();
      const m2 = await member();
      const login1 = await api('POST', '/auth/login', { token: c.a, body: { email: m1.email, password: 'password123' } });
      const login2 = await api('POST', '/auth/login', { token: c.b, body: { email: m2.email, password: 'password123' } });
      expect(login1.status).toBe(200);
      expect(login2.status).toBe(200);
      const t1 = login1.body.accessToken as string;
      const t2 = login2.body.accessToken as string;
      expect((await api('GET', '/compat-invites', { token: t1 })).body.sent.map((x: any) => x.id)).toEqual([c.id]);
      expect((await api('GET', '/compat-invites', { token: t2 })).body.received.map((x: any) => x.id)).toEqual([c.id]);
      expect((await api('GET', `/compat-invites/${c.id}/result`, { token: t1 })).status).toBe(200);
      expect((await api('GET', `/compat-invites/${c.id}/result`, { token: t2 })).status).toBe(200);
      expect((await api('POST', `/compat-invites/${c.id}/revoke`, { token: t2 })).status).toBe(204);
    });
  });

  it('로그(console)에 호칭·토큰이 남지 않는다', async () => {
    const lines: string[] = [];
    for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void lines.push(a.map(String).join(' ')));
    const c = await connected();
    await api('POST', '/compat-invites/lookup', { body: { token: c.l.token } });
    await api('GET', `/compat-invites/${c.id}/result`, { token: c.a });
    await api('POST', `/compat-invites/${c.id}/revoke`, { token: c.b });
    const all = lines.join('\n');
    expect(all).not.toContain(INVITER_LABEL);
    expect(all).not.toContain(INVITEE_LABEL);
    expect(all).not.toContain(c.l.token);
  });
});

describe('궁합 초대 링크 — 요청 수 제한', () => {
  it('초대 조회·받기는 접속 IP 마다 invite 키로 센다', async () => {
    const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '' });
    const { db, close } = createDb(':memory:');
    await runMigrations(db);
    await seedProducts(db);
    const seen: string[] = [];
    const app = buildApp({ config, db, rateLimiters: { auth: { limit: async ({ key }) => (seen.push(key), { success: !key.startsWith('invite:') || seen.filter((k) => k.startsWith('invite:')).length <= 2 }) } } });
    const call = (url: string) => app.inject({ method: 'POST', url: `/api/v1/compat-invites/${url}`, headers: { 'cf-connecting-ip': '203.0.113.7' }, payload: { token: 'B'.repeat(43) } });
    expect((await call('lookup')).statusCode).toBe(404);
    expect((await call('lookup')).statusCode).toBe(404);
    expect((await call('accept')).statusCode).toBe(429);
    expect(seen).toContain('invite:203.0.113.7');
    await app.close();
    await close();
  });
});
