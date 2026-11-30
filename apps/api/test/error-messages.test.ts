/**
 * 오류 응답 문구 — 화면에 그대로 보일 수 있으므로 한국어 안내만 주고, 영어 기본 문구·요청 경로·스택을 담지 않는다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { seedProducts } from '../src/db/seed.js';
import { GENERIC_INPUT_MESSAGE } from '../src/lib/validate.js';

let app: App;

beforeAll(async () => {
  const config = loadConfig({ __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', ANTHROPIC_API_KEY: '' });
  const { db } = createDb(':memory:');
  await runMigrations(db);
  await seedProducts(db);
  app = await buildApp({ config, db });
});
afterAll(() => app.close());

const call = async (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: unknown, headers: Record<string, string> = {}) => {
  const res = await app.inject({ method, url: `/api/v1${url}`, headers, ...(payload !== undefined ? { payload: payload as object } : {}) });
  return { status: res.statusCode, raw: res.body, body: res.body ? (JSON.parse(res.body) as { error: { code: string; message: string; details?: { message: string }[] } }) : null };
};

const HANGUL = /[가-힣]/;
const LEAK = /Invalid input|expected |received |at \w+ \(|\.ts:\d+|node_modules|Error:/;

describe('오류 응답 문구', () => {
  it('본문이 없거나 타입이 틀리면 zod 영어 기본 문구 대신 한국어 안내를 준다', async () => {
    const empty = await call('POST', '/auth/login');
    expect(empty.status).toBe(400);
    expect(empty.body!.error.message).toBe(GENERIC_INPUT_MESSAGE);
    expect(empty.raw).not.toMatch(LEAK);

    const wrong = await call('POST', '/auth/login', { email: 'a@example.com', password: [1] });
    expect(wrong.status).toBe(400);
    for (const d of wrong.body!.error.details ?? []) expect(d.message).toMatch(HANGUL);
    expect(wrong.raw).not.toMatch(LEAK);
  });

  it('스키마에 적어 둔 한국어 문구는 그대로 쓴다', async () => {
    const r = await call('POST', '/auth/login', { email: 123, password: 'x' });
    expect(r.body!.error.message).toBe('올바른 이메일 주소를 입력해 주세요.');
  });

  it('없는 경로는 요청 경로를 되풀이하지 않는 안내를 준다', async () => {
    const r = await call('GET', '/no-such-path-<script>');
    expect(r.status).toBe(404);
    expect(r.body!.error.message).toBe('요청한 기능을 찾을 수 없어요.');
    expect(r.raw).not.toContain('no-such-path');
  });

  it('JSON 이 아닌 본문도 한국어 안내다', async () => {
    const r = await call('POST', '/auth/login', '{bad', { 'content-type': 'application/json' });
    expect(r.status).toBe(400);
    expect(r.body!.error.message).toMatch(HANGUL);
    expect(r.raw).not.toMatch(LEAK);
  });
});
