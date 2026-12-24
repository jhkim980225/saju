/**
 * 오늘의 운세 · 신년운세 · 궁합 — 사주를 모르는 사람이 읽어도 막히지 않는 말인지 회귀 검사 (docs/PLAIN_KOREAN.md).
 * 화면에 그대로 보이는 글만 모은다. 근거(basis)는 '사주로 보면'에 접어 두므로 검사에서 뺀다.
 * - 오늘: 60일주 × 날짜 36개 × 이름 있음/없음
 * - 신년: 60일주 × 3년 × 잠김/풀림 × 이름 있음/없음
 * - 궁합: 60쌍 × 잠김/풀림 × 이름 있음/없음('나'·'상대'). 풀리면 섹션이 여덟 개(궁합 핵심 네 섹션 포함), 잠기면 다섯 개다
 */
import { calculateCompatibility, calculateSaju, type BirthInput, type SajuChart } from '@saju/core';
import { COMPAT_LENSES, TEN_GOD_PLAIN_LABEL, type DailyFortuneDto, type ReadingSection, type YearlyFortuneDto } from '@saju/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createDb, runMigrations } from '../src/db/local.js';
import { seedProducts } from '../src/db/seed.js';
import { TEN_GOD_CONTENT } from '../src/modules/interpretation/content/tenGods.js';
import { buildCompatibilitySections, buildDailyFortune, buildYearlyFortune, yearList } from '../src/modules/interpretation/reading.js';

/** 1990-01-01 부터 60일 — 일주 60개를 한 번씩, 시간 모름·성별도 섞는다 */
const births: BirthInput[] = Array.from({ length: 60 }, (_, i) => {
  const d = new Date(Date.UTC(1990, 0, 1 + i));
  return { calendar: 'solar', year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: i % 3 === 0 ? null : 9 + (i % 12), minute: i % 3 === 0 ? null : 0, gender: i % 2 ? 'male' : 'female' };
});
const charts: SajuChart[] = births.map((b) => calculateSaju(b));

/** 2026-10-01 부터 11일 간격 36개 — 일진 60개를 고루 지나가게 */
const dates = Array.from({ length: 36 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 9, 1 + i * 11));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
});

/** 낱말 첫머리에서만 — '상관없이' 같은 일상어는 걸리지 않게 */
// 2026-10-16 문체 기준 개정 — 정식 명리학 용어는 본문에 써도 된다(처음 나올 때 뜻을 붙인다). 여기서는 '당신'만 막는다.
const JARGON = ['당신'].map((j) => [j, new RegExp(`(^|[^가-힣])${j}`)] as const);

/** 받침 있는 글자 */
const hasBatchim = (ch: string) => {
  const c = ch.charCodeAt(0);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0;
};

/** 화면 글에서 문제를 모은다 — 항목마다 expect 를 부르면 수백만 번이라 느려서, 문제 문자열만 모아 한 번에 본다 */
function problemsIn(lines: string[], where: string, opts: { named: boolean }): string[] {
  const out: string[] = [];
  for (const line of lines) {
    if (/[一-鿿]/.test(line.replace(/\([一-鿿·]+\)/g, ''))) out.push(`${where}: 한자 — ${line}`);
    for (const [j, re] of JARGON) if (re.test(line)) out.push(`${where}: 용어 '${j}' — ${line}`);
    if (/undefined|null|NaN|\{|\}|\s{2,}|님님|나님|상대님|\(이\)|\(가\)|\(을\)|\(를\)|\(은\)|\(는\)/.test(line)) out.push(`${where}: 이음새 — ${line}`);
    if (line.trim() !== line) out.push(`${where}: 앞뒤 공백 — '${line}'`);
    // 이어 붙인 티 — '날예요'(받침 뒤 예요)·'해이에요'(받침 없는데 이에요)
    for (const m of line.matchAll(/([가-힣])예요/g)) if (hasBatchim(m[1]!)) out.push(`${where}: '${m[0]}' — ${line}`);
    for (const m of line.matchAll(/([가-힣])이에요/g)) if (!hasBatchim(m[1]!)) out.push(`${where}: '${m[0]}' — ${line}`);
    if (!opts.named && line.includes('님')) out.push(`${where}: 이름이 없는데 '님' — ${line}`);
  }
  // 한 화면에 같은 문장이 두 번 나오지 않는다
  const seen = new Set<string>();
  for (const sentence of lines.flatMap((l) => l.split(/(?<=[.!?…])\s+/)).map((x) => x.trim()).filter((x) => x.length > 12)) {
    if (seen.has(sentence)) out.push(`${where}: 반복 — ${sentence}`);
    seen.add(sentence);
  }
  return out;
}

/** 오늘 화면에 보이는 글 — 한 줄·등급·본문·한눈에 보는 오늘·분야별·행운·오늘이 이런 이유·공유 문구 */
const dailyLines = (d: DailyFortuneDto) => [
  d.headline,
  d.gradeLabel,
  d.message,
  ...(d.keyPoints ?? []).flatMap((k) => [k.label, k.text]),
  ...d.categories.flatMap((c) => [c.label, c.message]),
  d.lucky.color,
  d.lucky.direction,
  d.lucky.item,
  d.lucky.time,
  ...(d.why ?? []),
  d.shareText,
  // 덧붙임 칸 — 오늘 들어오는 기운·실천·식사·장소·도움 되는 사람·마지막 한마디
  d.energy?.headline ?? '',
  ...(d.energy?.groups ?? []).map((g) => g.label),
  ...(d.tips ?? []).flatMap((t) => [t.label, t.text]),
  ...(d.meals ?? []).flatMap((m) => [m.label, m.menu, m.reason]),
  d.spot?.place ?? '',
  d.spot?.reason ?? '',
  d.helper?.who ?? '',
  d.helper?.reason ?? '',
  d.closing ?? '',
];

/** 섹션에서 보이는 글 — 잠긴 섹션은 요약·미리보기 문단·목차 */
const sectionLines = (s: ReadingSection) => [s.title, s.summary, ...s.paragraphs, ...(s.tips ?? []), ...(s.locked ? (s.toc ?? []) : [])].filter(Boolean);

const yearlyLines = (y: YearlyFortuneDto) => [
  y.yearName ?? '',
  y.gradeLabel ?? '',
  y.headline,
  ...(y.keyPoints ?? []).flatMap((k) => [k.label, k.text]),
  ...y.sections.flatMap(sectionLines),
  ...y.months.flatMap((m) => [m.label, m.summary].filter(Boolean)),
];

describe('오늘의 운세 — 사람이 말하듯 쉬운 말', () => {
  for (const name of ['서윤', '']) {
    it(`60일주 × 36일 · 이름 ${name ? '있음' : '없음'} — 용어·한자·'당신'·반복 문장·어색한 이음새 없음`, () => {
      const problems: string[] = [];
      for (const [ci, chart] of charts.entries()) {
        for (const date of dates) {
          const d = buildDailyFortune(chart, date, null, name);
          const where = `${births[ci]!.year}-${births[ci]!.month}-${births[ci]!.day} @ ${d.date} ${name || '(이름 없음)'}`;
          expect(d.keyPoints?.map((k) => k.label), where).toEqual(['잘 풀리는 일', '조심할 일', '오늘 해 볼 일']);
          expect(['아주 좋은 날', '좋은 날', '무난한 날', '조심할 날', '쉬어 가는 날'], where).toContain(d.gradeLabel);
          expect(d.categories.map((c) => c.label), where).toEqual(['돈', '연애', '일', '건강', '공부']);
          expect(d.why?.length, where).toBeGreaterThan(0);
          expect(d.basis, where).toMatch(/^오늘 일진 .+\(.+\) · 천간 /); // 용어는 근거에만
          // "오늘은 …" 이 화면에 일곱 번씩 나오지 않게 — 분야별 줄은 '오늘은'으로 시작하지 않는다
          for (const c of d.categories) expect(c.message, where).not.toMatch(/^오늘/);
          expect(d.keyPoints![2]!.text, where).not.toMatch(/^오늘/);
          if (name) expect(d.message, where).toMatch(/^서윤님, 오늘/);
          problems.push(...problemsIn(dailyLines(d), where, { named: Boolean(name) }));
        }
      }
      expect(problems.slice(0, 20)).toEqual([]);
    }, 120_000);
  }

  it("이름이 '나'·'본인'이면 이름 없이 부른다", () => {
    for (const n of ['나', '본인', '  ']) {
      const d = buildDailyFortune(charts[0]!, dates[0]!, null, n);
      expect(problemsIn(dailyLines(d), `이름 '${n}'`, { named: false })).toEqual([]);
    }
  });
});

/** 십성 열 가지의 '운이 좋을 때' 분야별 문장(content/tenGods.ts 의 inLuck) — 점수가 낮은 분야의 본문에 나오면 안 된다 */
const IN_LUCK_LINES = Object.fromEntries(
  (['wealth', 'love', 'career', 'health'] as const).map((key) => [key, Object.values(TEN_GOD_CONTENT).flatMap((c) => c.inLuck[key].split(/(?<=[.!?])\s+/)).filter((x) => x.length > 12)]),
) as Record<'wealth' | 'love' | 'career' | 'health', string[]>;

describe('신년운세 — 사람이 말하듯 쉬운 말', () => {
  for (const name of ['서윤', '']) {
    it(`60일주 × 3년 × 잠김/풀림 · 이름 ${name ? '있음' : '없음'}`, () => {
      const problems: string[] = [];
      let lowAreas = 0;
      for (const [ci, chart] of charts.entries()) {
        for (const year of [2026, 2027, 2028]) {
          for (const unlocked of [false, true]) {
            const y = buildYearlyFortune(chart, year, unlocked, name);
            const where = `${births[ci]!.year}-${births[ci]!.month}-${births[ci]!.day} · ${year} ${unlocked ? '풀림' : '잠김'} ${name || '(이름 없음)'}`;
            expect(y.yearName, where).toMatch(/^(푸른|붉은|누런|흰|검은) [가-힣]+의 해$/);
            expect(['아주 좋은 해', '좋은 해', '무난한 해', '조심할 해', '쉬어 가는 해'], where).toContain(y.gradeLabel);
            expect(y.keyPoints?.map((k) => k.label), where).toEqual(['올해의 기운', '잘 풀리는 일', '조심할 것', '해 볼 일']);
            expect(y.months, where).toHaveLength(12);
            expect(y.months.filter((m) => m.locked), where).toHaveLength(unlocked ? 0 : 10);
            // 잠긴 달은 같은 안내문을 열 번 늘어놓지 않는다(화면은 자물쇠만, 안내는 목록 아래 한 줄)
            for (const m of y.months.filter((x) => x.locked)) expect(m.summary, where).toBe('');
            // 한 해 이야기에 '오늘'이 섞이지 않는다(예전에는 분야별 요약에 오늘의 운세 문구를 썼다)
            for (const s of y.sections) expect(s.summary, where).not.toMatch(/오늘/);
            // 머리말(한 줄 평)이 총운 요약으로 또 나오지 않는다
            expect(y.sections.map((s) => s.summary), where).not.toContain(y.headline);
            expect(y.sections[0]!.basis, where).toMatch(/천간 .+ · 지지 /);
            if (name) expect(y.sections[0]!.paragraphs[0], where).toMatch(new RegExp(`^${year}년은 (서윤님에게 )?`));
            expect(y.sections.map((s) => s.key), where).toEqual(['total', 'wealth', 'love', 'career', 'health']);
            for (const s of y.sections.slice(1)) {
              const key = s.key as 'wealth' | 'love' | 'career' | 'health';
              expect(s.locked ?? false, `${where} ${key}`).toBe(!unlocked);
              // 잠긴 분야의 문단은 사실 한 줄 하나뿐이다(본문 미리보기가 아니다)
              if (!unlocked) expect(s.paragraphs, `${where} ${key}`).toEqual([s.lockFact]);
              // 점수가 50 미만인 분야의 본문은 운이 좋을 때의 문장(inLuck)을 쓰지 않는다
              if (unlocked && (y.evaluation.scores as Record<string, number>)[key]! < 50) {
                lowAreas++;
                const text = s.paragraphs.join(' ');
                for (const line of IN_LUCK_LINES[key]) if (text.includes(line)) problems.push(`${where}: 점수 50 미만인 ${key} 에 운이 좋을 때의 문장 — ${line}`);
                expect(s.paragraphs, `${where} ${key}`).toHaveLength(1);
              }
            }
            problems.push(...problemsIn(yearlyLines(y), where, { named: Boolean(name) }));
          }
        }
      }
      expect(problems.slice(0, 20)).toEqual([]);
      // 50점 미만인 분야가 표본에 충분히 있어야 위 단정이 뜻이 있다
      expect(lowAreas).toBeGreaterThan(20);
    }, 60_000);
  }

  it('세운 목록에 쉬운 이름이 함께 온다', () => {
    const list = yearList(charts[0]!, 2026, 2030);
    expect(list).toHaveLength(5);
    for (const y of list) {
      expect(y.yearName).toMatch(/^(푸른|붉은|누런|흰|검은) [가-힣]+의 해$/);
      expect(['아주 좋은 해', '좋은 해', '무난한 해', '조심할 해', '쉬어 가는 해']).toContain(y.gradeLabel);
      // 화면 표의 십성 라벨과 같은 이름(packages/shared TEN_GOD_PLAIN_LABEL) — 한 기운을 여러 이름으로 부르지 않는다
      expect(y.theme).toBe(TEN_GOD_PLAIN_LABEL[y.tenGod]);
    }
    expect(list.find((y) => y.year === 2026)!.yearName).toBe('붉은 말의 해');
    expect(list.find((y) => y.year === 2027)!.yearName).toBe('붉은 양의 해');
  });
});

describe('궁합 — 사람이 말하듯 쉬운 말', () => {
  const pairs = charts.map((c, i) => [c, charts[(i * 7 + 3) % 60]!] as const);
  for (const [na, nb] of [['서윤', '지훈'], ['나', '상대']] as const) {
    it(`60쌍 × 잠김/풀림 · 이름 ${na === '나' ? '없음(나·상대)' : '있음'}`, () => {
      const problems: string[] = [];
      for (const [pi, [a, b]] of pairs.entries()) {
        for (const unlocked of [false, true]) {
          const r = calculateCompatibility(a, b);
          // 관계 유형 여섯 가지를 쌍마다 돌아가며 본다(본인이 뒤쪽인 경우도 섞는다)
          const lens = COMPAT_LENSES[pi % COMPAT_LENSES.length]!;
          const built = buildCompatibilitySections(a, b, r, { a: na, b: nb }, { unlocked, lensUnlocked: unlocked, lens, swap: pi % 4 === 3 });
          const where = `쌍 ${pi} ${unlocked ? '풀림' : '잠김'} ${na}×${nb} ${lens}`;
          // 열리면 궁합 핵심이 네 섹션으로 나오고, 잠기면 lens 한 섹션에 사실 한 줄만 남는다
          const LENS_KEYS = ['lens', 'lensTalk', 'lensPace', 'lensClash'];
          expect(built.sections.map((s) => s.key), where).toEqual(unlocked ? ['summary', ...LENS_KEYS, 'strengths', 'cautions', 'advice'] : ['summary', 'lens', 'strengths', 'cautions', 'advice']);
          expect(built.sections[1]!.key, where).toBe('lens');
          expect(built.sections[1]!.unlockProductId, where).toBe(unlocked ? undefined : 'report_compat_mini');
          if (unlocked) {
            for (const s of built.sections.filter((x) => LENS_KEYS.includes(x.key))) {
              expect(s.paragraphs.length, `${where} ${s.key}`).toBeGreaterThanOrEqual(2);
              expect([s.title, s.summary, ...s.paragraphs, ...(s.tips ?? []), s.basis ?? ''].join(' '), `${where} ${s.key}`).not.toMatch(/[{}]/);
            }
          } else {
            // 잠긴 섹션의 문단은 사실 한 줄 하나뿐이다
            for (const s of built.sections.slice(1)) expect(s.paragraphs, `${where} ${s.key}`).toEqual([s.lockFact]);
          }
          const summary = built.sections[0]!;
          expect(summary.locked, where).toBeUndefined();
          expect(summary.basis, where).toMatch(/일간 /);
          expect(summary.paragraphs[0], where).toMatch(na === '나' ? /^(나는 |두 사람 모두 )/ : /^(서윤님은 |두 사람 모두 )/);
          // 점수 카드의 한 줄 평·등급이 섹션 요약으로 또 나오지 않는다
          for (const s of built.sections) expect([built.headline, built.gradeLabel], where).not.toContain(s.summary);
          for (const s of built.sections.slice(1)) expect(s.locked ?? false, where).toBe(!unlocked);
          const lines = [built.headline, built.gradeLabel, ...built.sections.flatMap(sectionLines)];
          problems.push(...problemsIn(lines, where, { named: na !== '나' }));
        }
      }
      expect(problems.slice(0, 20)).toEqual([]);
    }, 60_000);
  }
});

describe('이름이 API 까지 이어진다', () => {
  let app: App;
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
  const BIRTH = { calendar: 'solar', year: 1995, month: 3, day: 14, hour: 14, minute: 30, gender: 'female' } as const;
  const call = async (method: 'GET' | 'POST', url: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await app.inject({ method, url: `/api/v1${url}`, headers: opts.token ? { authorization: `Bearer ${opts.token}` } : {}, ...(opts.body !== undefined ? { payload: opts.body as object } : {}) });
    return JSON.parse(res.body) as any;
  };

  it('비회원 오늘의 운세 — 입력한 이름으로 부른다', async () => {
    const named = await call('POST', '/fortune/daily', { body: { birth: BIRTH, date: '2026-10-15', name: '서윤' } });
    expect(named.message).toMatch(/^서윤님, 오늘/);
    expect(named.keyPoints).toHaveLength(3);
    const anon = await call('POST', '/fortune/daily', { body: { birth: BIRTH, date: '2026-10-15' } });
    expect(anon.message).toMatch(/^오늘/);
  });

  it('프로필로 보는 오늘·신년운세 — 프로필 이름으로 부른다', async () => {
    const guest = await call('POST', '/auth/guest', { body: { deviceId: 'plain-fortune-test-device' } });
    const token = guest.tokens?.accessToken ?? guest.accessToken;
    const profile = await call('POST', '/profiles', { token, body: { name: '서윤', relation: 'self', birth: BIRTH } });
    const daily = await call('GET', `/fortune/daily?profileId=${profile.id}&date=2026-10-15`, { token });
    expect(daily.message).toMatch(/^서윤님, 오늘/);
    const yearly = await call('GET', `/fortune/yearly?profileId=${profile.id}&year=2027`, { token });
    expect(yearly.yearName).toBe('붉은 양의 해');
    expect(yearly.sections[0].paragraphs[0]).toMatch(/^2027년은 /);
    expect(JSON.stringify(yearly.sections.map((s: ReadingSection) => s.paragraphs))).toContain('서윤님');
  });
});

describe('신년운세 잘 풀리는 일 — 점수 구간과 같은 말', () => {
  it('70점 이상만 순조롭다고 하고, 보통 구간은 무난하다, 50점 아래면 앞서는 분야가 없다고 한다', () => {
    const plainToKey: Record<string, 'wealth' | 'love' | 'career' | 'health'> = { '돈 모으기와 거래': 'wealth', '연애와 대인 관계': 'love', '일과 직장': 'career', '몸 컨디션': 'health' };
    const seen = new Set<string>();
    for (const chart of charts) {
      for (const year of [2026, 2027, 2028]) {
        const y = buildYearlyFortune(chart, year, true, null);
        const text = y.keyPoints!.find((k) => k.label === '잘 풀리는 일')!.text;
        const scores = y.evaluation.scores as Record<string, number>;
        const best = Math.max(...(['wealth', 'love', 'career', 'health'] as const).map((k) => scores[k]!));
        const key = Object.entries(plainToKey).find(([p]) => text.startsWith(p))?.[1];
        if (text.includes('순조로운')) {
          expect(best).toBeGreaterThanOrEqual(70);
          seen.add('good');
        } else if (text.includes('무난한')) {
          expect(best).toBeGreaterThanOrEqual(50);
          expect(best).toBeLessThan(70);
          seen.add('even');
        } else {
          expect(text).toBe('두드러지게 앞서는 분야는 없어요');
          seen.add('none');
        }
        if (key) expect(scores[key]).toBe(best);
      }
    }
    expect(seen.has('good') || seen.has('even')).toBe(true);
  });
});
