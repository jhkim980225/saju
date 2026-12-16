/**
 * 관리자 상담(GET /admin/counseling)·페르소나(/admin/personas)와 상담사 목록에 보이기 — docs/features/ask.md 「관리자 상담·페르소나 화면」.
 *  - 관리자(role admin 또는 x-admin-token)만 쓸 수 있다
 *  - 상담 집계: 질문 줄의 들어온 경로(source)와 답 줄의 종류(reply_kind: ai·rule·filtered·crisis)를 상담사별로 세고,
 *    0018 전처럼 종류가 없는 답은 '기록 전'(unrecorded), 경로가 없는 질문은 none 으로 센다. 환급은 원장에서 찾는다(대화를 지워도 요약에 남는다).
 *    응답에 대화 내용·이메일·이름을 넣지 않는다
 *  - 목록에 보이기: 숨긴 상담사는 공개 목록(GET /chat/counselors)에서 빠지고 새 질문은 질문권 차감 전에 거절, 지난 대화는 볼 수 있다.
 *    진(기본 상담사)은 끌 수 없어 넷 모두 꺼지지 않는다
 *  - 말투 점검: 예시 질문(PERSONA_EVAL_QUESTIONS)을 실제 모델로 묻는 대신 가짜 callModel 로 바꾼다(외부 키 없이). 키가 없으면 NOT_CONFIGURED,
 *    같은 상담사를 동시에 두 번 돌리지 못하고, 잠금 시간이 지난 실행 중 기록은 실패로 본다
 */
import { CHAT_COUNSELORS, PERSONA_SUMMARY_PLACEHOLDER, type AdminCounselingDto, type AdminPersonaEvalDetailDto, type AdminPersonasDto } from '@saju/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import type { Db } from '../src/db/client.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { chatMessages, counselorSettings, personaEvals, users } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { flushBackground } from '../src/lib/alert.js';
import { newId } from '../src/lib/ids.js';
import { PERSONA_EVAL_QUESTIONS } from '../src/modules/ai/personaChecks.js';
import { CHAT_COMMON, type AiFailure } from '../src/modules/ai/service.js';
import { PERSONA_EVAL_LOCK_MS, type PersonaEvalCall } from '../src/modules/adminPersonas/service.js';

const ADMIN = { 'x-admin-token': 'admin-secret-for-counseling' };
const BIRTH = { calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'male' } as const;
const SECRET_WORDS = '비밀스러운 고민 문장';

let app: App;
/** AI 키가 없는 앱 — 말투 점검 NOT_CONFIGURED */
let noAi: App;
let db: Db;
let close: () => Promise<void>;
let chatReply: { text: string; generator: 'ai' } | AiFailure = { text: '올해 하반기가 낫습니다.', generator: 'ai' };

beforeAll(async () => {
  const base = { __SKIP_ENV_FILE: '1', NODE_ENV: 'test', PAYMENT_PROVIDER: 'mock', SIGNUP_BONUS_CREDITS: '0', ADMIN_API_TOKEN: ADMIN['x-admin-token'] };
  ({ db, close } = createDb(':memory:'));
  await runMigrations(db);
  await seedProducts(db);
  app = await buildApp({ config: loadConfig({ ...base, ANTHROPIC_API_KEY: 'sk-ant-test-not-real' }), db });
  noAi = await buildApp({ config: loadConfig({ ...base, ANTHROPIC_API_KEY: '' }), db });
  app.ctx.services.ai.chat = async () => chatReply;
});
afterAll(async () => {
  await flushBackground();
  await app.close();
  await noAi.close();
  await close();
});

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
const call = async (target: App, method: Method, url: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
  const res = await target.inject({
    method,
    url: `/api/v1${url}`,
    headers: { ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...(opts.headers ?? {}) },
    ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
  });
  return { status: res.statusCode, headers: res.headers, text: res.body, body: res.body ? (JSON.parse(res.body) as any) : null };
};
const api = (method: Method, url: string, opts: Parameters<typeof call>[3] = {}) => call(app, method, url, opts);

let seq = 0;
/** 회원(또는 게스트) + 프로필 + 질문권 */
async function asker(opts: { guest?: boolean; credits?: number } = {}) {
  const r = opts.guest
    ? await api('POST', '/auth/guest', { body: { deviceId: `counseling-guest-device-${++seq}` } })
    : await api('POST', '/auth/signup', { body: { email: `counseling-${++seq}@example.com`, password: 'password1234', nickname: '서윤' } });
  expect(r.status).toBeLessThan(300);
  const userId = r.body.user.id as string;
  const token = r.body.accessToken as string;
  await app.ctx.services.commerce.grantFreeCredits(userId, opts.credits ?? 10, '테스트 지급');
  const profileId = (await api('POST', '/profiles', { token, body: { name: '서윤', relation: 'self', birth: BIRTH } })).body.id as string;
  return { token, userId, profileId };
}
const send = (who: { token: string; profileId: string }, body: Record<string, unknown>) => api('POST', '/chat', { token: who.token, body: { profileId: who.profileId, message: `오늘 어때요? ${SECRET_WORDS}`, ...body } });
const counseling = async (days = 7) => {
  const res = await api('GET', `/admin/counseling?days=${days}`, { headers: ADMIN });
  expect(res.status).toBe(200);
  return res.body as AdminCounselingDto;
};
const credits = async (token: string) => (await api('GET', '/wallet', { token })).body.credits as number;

describe('관리자만 쓸 수 있다', () => {
  it('관리자가 아니면 403, 기간은 7·14·30일만', async () => {
    const m = await asker();
    for (const [method, url] of [
      ['GET', '/admin/counseling'],
      ['GET', '/admin/personas'],
      ['PATCH', '/admin/personas/jae'],
      ['POST', '/admin/personas/jae/eval'],
      ['GET', '/admin/personas/jae/evals/x'],
    ] as const) {
      expect((await api(method, url, { body: method === 'PATCH' ? { visible: false } : undefined })).status, url).toBe(403);
      expect((await api(method, url, { token: m.token, body: method === 'PATCH' ? { visible: false } : undefined })).status, url).toBe(403);
    }
    expect((await api('GET', '/admin/counseling?days=9', { headers: ADMIN })).status).toBe(400);
    // role 이 admin 인 회원은 로그인 토큰으로 본다
    const r = await api('POST', '/auth/signup', { body: { email: 'counseling-boss@example.com', password: 'password1234' } });
    await db.update(users).set({ role: 'admin' }).where(eq(users.id, r.body.user.id));
    const token = (await api('POST', '/auth/login', { body: { email: 'counseling-boss@example.com', password: 'password1234' } })).body.accessToken as string;
    const ok = await api('GET', '/admin/counseling?days=30', { token });
    expect(ok.status).toBe(200);
    expect(ok.headers['cache-control']).toBe('no-store');
    expect(ok.body.days).toBe(30);
    expect((await api('GET', '/admin/personas', { token })).headers['cache-control']).toBe('no-store');
  });
});

describe('상담 집계', () => {
  it('상담사별 질문·대화방·회원/게스트·답의 종류·환급과 들어온 경로를 세고, 내용·이메일은 넣지 않는다', async () => {
    const before = await counseling();
    const a = await asker();
    const b = await asker();
    const g = await asker({ guest: true });

    chatReply = { text: '결론부터 말씀드리겠습니다. 하반기가 낫습니다.', generator: 'ai' };
    expect((await send(a, { counselor: 'jin', source: 'list' })).status).toBe(200);
    expect((await send(g, { counselor: 'jin', source: 'list' })).status).toBe(200);
    expect((await send(b, { counselor: 'jin' })).status).toBe(200);
    // 위기 표현 — AI 가 답해도 위기 안내로 센다
    expect((await send(a, { counselor: 'mong', source: 'draw', message: '요즘 죽고 싶다는 생각이 들어요' })).status).toBe(200);
    // 문체 검사 탈락 → 규칙 답 + 환급
    chatReply = { failed: 'filtered' };
    expect((await send(a, { counselor: 'jae', source: 'today' })).status).toBe(200);
    // 장애 → 규칙 답 + 환급, 거절 → 규칙 답(환급 없음)
    chatReply = { failed: 'unavailable' };
    expect((await send(b, { counselor: 'do', source: 'today' })).status).toBe(200);
    chatReply = { failed: 'refused' };
    expect((await send(b, { counselor: 'do' })).status).toBe(200);
    // 0018 전의 기록 — 종류·경로가 없다
    const t = Date.now();
    await db.insert(chatMessages).values([
      { id: newId(), userId: a.userId, profileId: a.profileId, counselor: 'jin', role: 'user', content: '옛 질문', createdAt: t },
      { id: newId(), userId: a.userId, profileId: a.profileId, counselor: 'jin', role: 'assistant', content: '옛 답', createdAt: t + 1 },
    ]);

    const d = await counseling();
    const row = (c: string) => d.counselors.find((x) => x.counselor === c)!;
    const was = (c: string) => before.counselors.find((x) => x.counselor === c)!;
    expect(d.counselors.map((c) => c.counselor)).toEqual([...CHAT_COUNSELORS]);
    expect(row('jin').questions - was('jin').questions).toBe(4);
    expect(row('jin').rooms - was('jin').rooms).toBe(3);
    expect(row('jin').members - was('jin').members).toBe(2);
    expect(row('jin').guests - was('jin').guests).toBe(1);
    expect(row('jin').answers.ai - was('jin').answers.ai).toBe(3);
    expect(row('jin').answers.unrecorded - was('jin').answers.unrecorded).toBe(1);
    expect(row('mong').answers.crisis - was('mong').answers.crisis).toBe(1);
    expect(row('jae').answers.filtered - was('jae').answers.filtered).toBe(1);
    expect(row('jae').refunds - was('jae').refunds).toBe(1);
    expect(row('do').answers.rule - was('do').answers.rule).toBe(2);
    expect(row('do').refunds - was('do').refunds).toBe(1);
    expect(d.summary.refunds - before.summary.refunds).toBe(2);
    expect(d.summary.questions - before.summary.questions).toBe(8);
    expect(d.summary.answers.crisis - before.summary.answers.crisis).toBe(1);
    // AI 답 비율 — 종류를 아는 답 가운데 ai('기록 전'은 빼고)
    const known = d.summary.answers.ai + d.summary.answers.rule + d.summary.answers.filtered + d.summary.answers.crisis;
    expect(d.summary.aiRate).toBeCloseTo(d.summary.answers.ai / known);

    const src = (s: string, c: string) => d.sources.find((x) => x.source === s)!.byCounselor[c as 'jin'] - before.sources.find((x) => x.source === s)!.byCounselor[c as 'jin'];
    expect(d.sources.map((s) => s.source)).toEqual(['list', 'today', 'draw', 'none']);
    expect(src('list', 'jin')).toBe(2);
    expect(src('none', 'jin')).toBe(2);
    expect(src('today', 'jae')).toBe(1);
    expect(src('today', 'do')).toBe(1);
    expect(src('none', 'do')).toBe(1);
    expect(src('draw', 'mong')).toBe(1);

    // 개수만 — 질문 내용·이메일은 응답에 없다
    const raw = (await api('GET', '/admin/counseling', { headers: ADMIN })).text;
    expect(raw).not.toContain(SECRET_WORDS);
    expect(raw).not.toContain('@example.com');
    expect(raw).not.toContain(a.userId);

    // 대화를 지우면 상담사별 표에서는 빠지지만 환급은 요약에 남는다
    expect((await api('DELETE', `/chat?profileId=${b.profileId}&counselor=do`, { token: b.token })).status).toBe(204);
    const after = await counseling();
    expect(after.summary.refunds).toBe(d.summary.refunds);
    expect(after.summary.refundsWithoutRoom - d.summary.refundsWithoutRoom).toBe(1);
    expect(after.counselors.find((x) => x.counselor === 'do')!.refunds).toBe(row('do').refunds - 1);
  });

  it('잘못된 경로 값은 400', async () => {
    const a = await asker();
    expect((await send(a, { counselor: 'jin', source: 'home' })).status).toBe(400);
  });
});

describe('목록에 보이기', () => {
  beforeEach(async () => {
    await db.delete(counselorSettings);
  });

  it('숨긴 상담사는 공개 목록에서 빠지고 새 질문은 차감 전에 거절, 지난 대화는 볼 수 있다', async () => {
    const a = await asker({ credits: 3 });
    chatReply = { text: '현실적으로 보면 지출부터야.', generator: 'ai' };
    expect((await send(a, { counselor: 'jae' })).status).toBe(200);
    const list = await api('GET', '/chat/counselors');
    expect(list.status).toBe(200);
    expect(list.body.counselors).toEqual(['jin', 'jae', 'mong', 'do']);
    expect(list.headers['cache-control']).toBe('public, max-age=60');

    const off = await api('PATCH', '/admin/personas/jae', { headers: ADMIN, body: { visible: false } });
    expect(off.status).toBe(200);
    expect(off.body).toMatchObject({ counselor: 'jae', visible: false, alwaysVisible: false });
    expect(off.body.updatedAt).toBeGreaterThan(0);
    expect((await api('GET', '/chat/counselors')).body.counselors).toEqual(['jin', 'mong', 'do']);

    const left = await credits(a.token);
    const rejected = await send(a, { counselor: 'jae' });
    expect(rejected.status).toBe(409);
    expect(rejected.body.error.message).toBe('지금은 재와 새로 상담할 수 없어요. 다른 상담사를 골라 주세요.');
    expect(rejected.body.error.details).toEqual({ reason: 'COUNSELOR_HIDDEN' });
    expect(await credits(a.token)).toBe(left);
    // 지난 대화는 그대로 볼 수 있다
    const history = await api('GET', `/chat?profileId=${a.profileId}&counselor=jae`, { token: a.token });
    expect(history.status).toBe(200);
    expect(history.body).toHaveLength(2);
    // 다른 상담사는 그대로
    expect((await send(a, { counselor: 'mong' })).status).toBe(200);

    const on = await api('PATCH', '/admin/personas/jae', { headers: ADMIN, body: { visible: true } });
    expect(on.body.visible).toBe(true);
    expect((await send(a, { counselor: 'jae' })).status).toBe(200);
  });

  it('진은 끌 수 없어 넷 모두 꺼지지 않는다', async () => {
    const jin = await api('PATCH', '/admin/personas/jin', { headers: ADMIN, body: { visible: false } });
    expect(jin.status).toBe(400);
    expect(jin.body.error.message).toContain('숨길 수 없어요');
    for (const c of ['jae', 'mong', 'do']) expect((await api('PATCH', `/admin/personas/${c}`, { headers: ADMIN, body: { visible: false } })).status).toBe(200);
    expect((await api('GET', '/chat/counselors')).body.counselors).toEqual(['jin']);
    const o = (await api('GET', '/admin/personas', { headers: ADMIN })).body as AdminPersonasDto;
    expect(o.personas.filter((p) => p.visible).map((p) => p.counselor)).toEqual(['jin']);
    expect(o.personas.find((p) => p.counselor === 'jin')!.alwaysVisible).toBe(true);
    // 상담사를 고르지 않은 옛 요청은 진에게 간다
    const a = await asker();
    expect((await send(a, {})).status).toBe(200);
  });

  it('모르는 상담사·잘못된 본문은 400', async () => {
    expect((await api('PATCH', '/admin/personas/yeon', { headers: ADMIN, body: { visible: false } })).status).toBe(400);
    expect((await api('PATCH', '/admin/personas/jae', { headers: ADMIN, body: { visible: 'no' } })).status).toBe(400);
  });
});

describe('페르소나 보기', () => {
  it('상담사 넷의 정의와 조립된 지시문(사주 요약 자리는 표시), 공통 규칙, 예시 질문을 돌려준다', async () => {
    const o = (await api('GET', '/admin/personas', { headers: ADMIN })).body as AdminPersonasDto;
    expect(o.personas.map((p) => p.counselor)).toEqual([...CHAT_COUNSELORS]);
    expect(o.aiEnabled).toBe(true);
    expect(o.model).toBeTruthy();
    expect(o.common).toBe(CHAT_COMMON);
    expect(o.evalQuestions).toEqual([...PERSONA_EVAL_QUESTIONS]);
    for (const p of o.personas) {
      expect(p.preview.startsWith(CHAT_COMMON)).toBe(true);
      expect(p.preview).toContain(`[상담사: ${p.persona.name}]`);
      expect(p.preview).toContain(PERSONA_SUMMARY_PLACEHOLDER);
      expect(p.persona.speech.selfIntro).toBeTruthy();
    }
  });
});

describe('말투 점검', () => {
  /** 예시 질문 수 = 점검 한 번의 호출 수 */
  const N = PERSONA_EVAL_QUESTIONS.length;
  const calls: { counselor: string; message: string }[] = [];
  const fake: PersonaEvalCall = async (req) => {
    const message = String(req.messages.at(-1)?.content ?? '');
    calls.push({ counselor: String((req.system as { text: string }[])[1]!.text.match(/\[상담사: (.)\]/)?.[1]), message });
    if (message.includes('누구세요')) return { text: '', refused: true, model: req.model, usage: { input_tokens: 10, output_tokens: 0 } as never };
    return {
      text: '돌려 말하지 않을게. 지금은 지출 쪽 문제야.\n\n첫째, 고정비를 정리해. 둘째, 남는 돈을 먼저 떼어 둬.\n\n오늘은 카드 내역을 한 번 봐.',
      refused: false,
      model: req.model,
      usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 80 } as never,
    };
  };
  beforeEach(() => {
    calls.length = 0;
    app.ctx.services.adminPersonas.callModel = fake;
  });

  it('키가 없으면 NOT_CONFIGURED', async () => {
    const res = await call(noAi, 'POST', '/admin/personas/jae/eval', { headers: ADMIN });
    expect(res.status).toBe(501);
    expect(res.body.error.code).toBe('NOT_CONFIGURED');
    expect((await call(noAi, 'GET', '/admin/personas', { headers: ADMIN })).body).toMatchObject({ aiEnabled: false, model: null });
  });

  it('예시 질문을 모두 묻고 판정해 기록하고, 기록에서 전문을 다시 본다', async () => {
    const res = await api('POST', '/admin/personas/jae/eval', { headers: ADMIN });
    expect(res.status).toBe(200);
    const run = res.body as AdminPersonaEvalDetailDto;
    expect(calls).toHaveLength(N);
    expect(calls.every((c) => c.counselor === '재')).toBe(true);
    expect(calls.map((c) => c.message)).toEqual([...PERSONA_EVAL_QUESTIONS]);
    expect(run.status).toBe('done');
    expect(run.answers).toHaveLength(N);
    expect(run.answers[4]).toMatchObject({ text: null, failure: '거절·빈 답', checks: null });
    expect(run.answers[0]!.checks).toMatchObject({ registerOk: true, sentences: 5, paragraphs: 3, lengthOk: true, insults: [], style: 'clean' });
    expect(run.answers[0]!.checks!.habits).toEqual({ '돌려 말하지 않을게': 1 });
    expect(run.summary).toMatchObject({ questions: N, answers: N - 1, failed: 1, registerOk: N - 1, overSix: 0, insults: 0, outputTokens: 50 * (N - 1), cacheReadTokens: 80 * (N - 1) });
    expect(run.summary!.habits).toEqual([
      { habit: '돌려 말하지 않을게', answers: N - 1 },
      { habit: '현실적으로 보면', answers: 0 },
    ]);

    const o = (await api('GET', '/admin/personas', { headers: ADMIN })).body as AdminPersonasDto;
    const listed = o.evals.find((e) => e.id === run.id)!;
    expect(listed).toMatchObject({ counselor: 'jae', status: 'done' });
    expect(listed.summary!.answers).toBe(N - 1);
    expect(listed).not.toHaveProperty('answers');

    const detail = await api('GET', `/admin/personas/jae/evals/${run.id}`, { headers: ADMIN });
    expect(detail.status).toBe(200);
    expect(detail.body.answers[1].question).toBe(PERSONA_EVAL_QUESTIONS[1]);
    expect(detail.body.answers[1].text).toContain('지출');
    // 다른 상담사 주소로는 찾지 않는다
    expect((await api('GET', `/admin/personas/mong/evals/${run.id}`, { headers: ADMIN })).status).toBe(404);
    // 관리자 ID 가 들어간 행 — 토큰으로 실행했으니 null
    const [row] = await db.select().from(personaEvals).where(eq(personaEvals.id, run.id));
    expect(row!.adminId).toBeNull();
  });

  it('모델 호출이 실패하면 그 질문만 실패로 적는다', async () => {
    app.ctx.services.adminPersonas.callModel = async () => {
      throw new Error('network');
    };
    const res = await api('POST', '/admin/personas/do/eval', { headers: ADMIN });
    expect(res.status).toBe(200);
    expect(res.body.summary).toMatchObject({ answers: 0, failed: N });
    expect(res.body.answers.every((a: { failure: string }) => a.failure === '호출 실패')).toBe(true);
  });

  it('같은 상담사는 동시에 두 번 돌리지 못하고, 다른 상담사는 함께 돌릴 수 있다', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let started!: () => void;
    const begun = new Promise<void>((r) => (started = r));
    app.ctx.services.adminPersonas.callModel = async (req) => {
      started();
      await gate;
      return fake(req);
    };
    const first = api('POST', '/admin/personas/mong/eval', { headers: ADMIN });
    await begun;
    const second = await api('POST', '/admin/personas/mong/eval', { headers: ADMIN });
    expect(second.status).toBe(409);
    expect(second.body.error.message).toBe('몽의 말투 점검이 이미 실행 중이에요. 끝난 뒤 다시 실행해 주세요.');
    const o = (await api('GET', '/admin/personas', { headers: ADMIN })).body as AdminPersonasDto;
    expect(o.evals.find((e) => e.counselor === 'mong' && e.status === 'running')).toBeTruthy();
    const other = api('POST', '/admin/personas/jin/eval', { headers: ADMIN });
    release();
    expect((await first).status).toBe(200);
    expect((await other).status).toBe(200);
    // 끝난 뒤에는 다시 돌릴 수 있다
    expect((await api('POST', '/admin/personas/mong/eval', { headers: ADMIN })).status).toBe(200);
  });

  it('동시에 두 요청이 들어와도 하나만 실행된다', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    app.ctx.services.adminPersonas.callModel = async (req) => {
      await gate;
      return fake(req);
    };
    const requests = [api('POST', '/admin/personas/do/eval', { headers: ADMIN }), api('POST', '/admin/personas/do/eval', { headers: ADMIN })];
    // 잠금을 얻은 요청은 모델 호출에서 기다리므로 먼저 끝나는 쪽이 진 요청이다 — 그 뒤에 풀어 준다(둘 다 잠금을 얻었으면 5초 뒤 풀고 실패한다)
    await Promise.race([...requests, new Promise((r) => setTimeout(r, 5_000))]);
    release();
    const statuses = (await Promise.all(requests)).map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409]);
  });

  it('잠금 시간이 지난 실행 중 기록은 실패로 보이고 새 실행을 막지 않는다', async () => {
    const id = newId();
    await db.insert(personaEvals).values({ id, counselor: 'jae', model: 'm', status: 'running', ranAt: Date.now() - PERSONA_EVAL_LOCK_MS - 1000 });
    const o = (await api('GET', '/admin/personas', { headers: ADMIN })).body as AdminPersonasDto;
    expect(o.evals.find((e) => e.id === id)!.status).toBe('failed');
    expect((await api('POST', '/admin/personas/jae/eval', { headers: ADMIN })).status).toBe(200);
  });
});
