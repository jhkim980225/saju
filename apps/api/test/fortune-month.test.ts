/**
 * 이달의 흐름(POST /fortune/month) — 한 달 일수, 날마다 /fortune/daily 와 같은 값, 볼 수 있는 달(지난달~다음 달), 비회원·회원 입력
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { seedProducts } from '../src/db/seed.js';

let app: App;
const BIRTH = { calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'male' } as const;
const OTHER = { calendar: 'solar', year: 1995, month: 3, day: 14, hour: 9, minute: 0, gender: 'female' } as const;

beforeAll(async () => {
  const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '', SIGNUP_BONUS_CREDITS: '0' });
  const { db } = createDb(':memory:');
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

const api = async (method: 'GET' | 'POST', url: string, opts: { token?: string; body?: unknown } = {}) => {
  const res = await app.inject({
    method,
    url: `/api/v1${url}`,
    headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {},
    ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
  });
  return { status: res.statusCode, body: res.body ? (JSON.parse(res.body) as any) : null };
};

/** 오늘(KST)을 고정한다 — Date 만 가짜로 바꾼다 */
const setNow = (utc: string) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(utc));
};
const month = (year: number, m: number, extra: Record<string, unknown> = { birth: BIRTH }) => api('POST', '/fortune/month', { body: { year, month: m, ...extra } });

describe('이달의 흐름 — 비회원 생년월일', () => {
  it('달의 일수만큼 날짜 칸을 돌려준다(30·31일)', async () => {
    setNow('2026-12-03T03:00:00Z'); // KST 2026-12-03
    const nov = await month(2026, 11);
    expect(nov.status).toBe(200);
    expect(nov.body).toMatchObject({ year: 2026, month: 11, profileId: null });
    expect(nov.body.days).toHaveLength(30);
    const dec = await month(2026, 12);
    expect(dec.body.days).toHaveLength(31);
    expect(dec.body.days[0].date).toBe('2026-12-01');
    expect(dec.body.days[30].date).toBe('2026-12-31');
    const jan = await month(2027, 1);
    expect(jan.status).toBe(200);
    expect(jan.body.days).toHaveLength(31);
  });

  it('2월은 28일, 윤년 2월은 29일', async () => {
    setNow('2027-02-10T03:00:00Z');
    expect((await month(2027, 2)).body.days).toHaveLength(28);
    setNow('2028-02-10T03:00:00Z');
    expect((await month(2028, 2)).body.days).toHaveLength(29);
  });

  it('날짜마다 POST /fortune/daily 와 같은 총운 점수·등급·한 줄이다', async () => {
    setNow('2026-12-03T03:00:00Z');
    const r = await month(2026, 12);
    expect(r.status).toBe(200);
    for (const day of r.body.days) {
      const d = await api('POST', '/fortune/daily', { body: { birth: BIRTH, date: day.date } });
      expect(d.status).toBe(200);
      expect(day).toEqual({ date: d.body.date, score: d.body.evaluation.scores.total, grade: d.body.evaluation.grade, gradeLabel: d.body.gradeLabel, headline: d.body.headline });
    }
    // 등급은 오늘의 운세 등급 체계 그대로
    for (const day of r.body.days) expect(['great', 'good', 'normal', 'caution', 'bad']).toContain(day.grade);
  });

  it('지난달보다 앞, 다음 달보다 뒤는 거절한다', async () => {
    setNow('2026-12-03T03:00:00Z');
    for (const [y, m] of [
      [2026, 10],
      [2027, 2],
      [2025, 12],
      [2027, 12],
    ] as const) {
      const r = await month(y, m);
      expect(r.status).toBe(400);
      expect(r.body.error.message).toBe('이달의 흐름은 지난달부터 다음 달까지 볼 수 있어요.');
    }
  });

  it('범위는 KST 기준 — 1월 1일 00:30 KST(전날 15:30 UTC)에는 2월까지 보이고 11월은 막힌다', async () => {
    setNow('2026-12-31T15:30:00Z');
    expect((await month(2027, 2)).status).toBe(200);
    expect((await month(2026, 12)).status).toBe(200);
    expect((await month(2026, 11)).status).toBe(400);
  });

  it('잘못된 입력은 400 — 사주 정보 없음, 13월, 문자열 연도', async () => {
    setNow('2026-12-03T03:00:00Z');
    const none = await month(2026, 12, {});
    expect(none.status).toBe(400);
    expect(none.body.error.message).toBe('사주 정보가 필요해요.');
    expect((await month(2026, 13)).status).toBe(400);
    expect((await api('POST', '/fortune/month', { body: { birth: BIRTH, year: '2026', month: 12 } })).status).toBe(400);
  });
});

describe('이달의 흐름 — 저장한 사주', () => {
  it('프로필 기준 값이 GET /fortune/daily 와 같고, 남의 프로필·로그인 없는 요청은 막는다', async () => {
    setNow('2026-12-03T03:00:00Z');
    const g = await api('POST', '/auth/guest', { body: { deviceId: 'device-month-0001' } });
    const token = g.body.accessToken as string;
    const p = await api('POST', '/profiles', { token, body: { name: '서윤', relation: 'self', birth: OTHER } });
    expect(p.status).toBe(201);
    const profileId = p.body.id as string;

    const r = await api('POST', '/fortune/month', { token, body: { profileId, year: 2027, month: 1 } });
    expect(r.status).toBe(200);
    expect(r.body.profileId).toBe(profileId);
    expect(r.body.days).toHaveLength(31);
    for (const day of r.body.days) {
      const d = await api('GET', `/fortune/daily?profileId=${profileId}&date=${day.date}`, { token });
      expect(day).toEqual({ date: d.body.date, score: d.body.evaluation.scores.total, grade: d.body.evaluation.grade, gradeLabel: d.body.gradeLabel, headline: d.body.headline });
    }

    // 로그인 없이 profileId 만 보내면 401
    expect((await api('POST', '/fortune/month', { body: { profileId, year: 2026, month: 12 } })).status).toBe(401);
    // 다른 사용자의 프로필은 볼 수 없다
    const other = await api('POST', '/auth/guest', { body: { deviceId: 'device-month-0002' } });
    const denied = await api('POST', '/fortune/month', { token: other.body.accessToken, body: { profileId, year: 2026, month: 12 } });
    expect(denied.status).toBe(404);
  });
});
