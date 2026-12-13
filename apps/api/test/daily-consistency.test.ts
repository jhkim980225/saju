/**
 * 오늘의 운세 — 같은 사람·같은 날의 '한눈에 보는 오늘'(잘 풀리는 일·조심할 일)·분야별 점수·본문이 서로 어긋나지 않는지.
 * 예전에는 잘 풀리는 일을 점수 1등 분야로만 골라, 본문이 "재물 기운이 기신이라 빠듯하다"고 한 날에도
 * "돈 관리나 거래가 순조로운 편"이 나왔다(1990-01-01, 2026-12-13). 여러 생년월일 × 날짜를 돌려 확인한다.
 * - 표 기준: 본문 문장이 말하는 분야(plainFortune.ts 의 DAILY_*_DOMAINS)와 맞춘 결과가 규칙대로인지
 * - 표와 무관한 낱말 기준: 본문에 분야별 조심 문구가 있으면 그 분야를 잘 풀리는 일로 내세우지 않는지
 */
import { calculateSaju, type BirthInput } from '@saju/core';
import type { DailyFortuneDto } from '@saju/shared';
import { describe, expect, it } from 'vitest';
import { FORTUNE_TEMPLATES } from '../src/modules/interpretation/content/fortuneTemplates.js';
import { CATEGORY_PLAIN, DAILY_BEST_TEXT, DAILY_GRADE_TEXT_DOMAIN, DAILY_HIGHLIGHT_DOMAINS, DAILY_LEAD_DOMAINS } from '../src/modules/interpretation/content/plainFortune.js';
import type { DailyCategory } from '../src/modules/interpretation/content/types.js';
import { band, buildDailyFortune, josa } from '../src/modules/interpretation/reading.js';

const CATS: DailyCategory[] = ['wealth', 'love', 'career', 'health', 'study'];
const HIGHLIGHT_KEYS = Object.keys(FORTUNE_TEMPLATES.highlights) as (keyof typeof FORTUNE_TEMPLATES.highlights)[];
/** 용어 풀이 괄호를 지운 문장 — defineTerms 가 붙인 '(…)'와 상관없이 하이라이트 문장을 알아본다 */
const bare = (s: string) => s.replace(/\([^()]*\)/g, '').replace(/\s+/g, ' ').trim();

/** 본문(why)에서 보여 준 하이라이트 */
function shownHighlights(d: DailyFortuneDto) {
  return (d.why ?? []).slice(1).map((p) => {
    const key = HIGHLIGHT_KEYS.find((k) => bare(FORTUNE_TEMPLATES.highlights[k]) === bare(p));
    if (!key) throw new Error(`하이라이트 문장을 찾지 못했어요: ${p}`);
    return key;
  });
}

/** 본문이 분야마다 무엇을 말했는지 — 조심하라는 말이 있으면 조심 쪽 */
function bodySignals(d: DailyFortuneDto) {
  const ev = d.evaluation;
  const lowDay = ev.grade === 'caution' || ev.grade === 'bad';
  const lead = DAILY_LEAD_DOMAINS[ev.pillar.stemTenGod];
  const leadWarn = lowDay || ev.fit.stem === 'gisin';
  const signals = [{ tone: leadWarn ? -1 : 1, domains: [...lead.theme, ...(lowDay ? lead.low : lead.line)] }, ...shownHighlights(d).map((h) => DAILY_HIGHLIGHT_DOMAINS[h])];
  const warned = new Set<DailyCategory>();
  const praised = new Set<DailyCategory>();
  for (const s of signals) for (const k of s.domains) (s.tone < 0 ? warned : praised).add(k);
  for (const k of warned) praised.delete(k);
  return { warned, praised, anyWarning: signals.some((s) => s.tone < 0) };
}

/** 잘 풀리는 일 문장 → 분야(분야를 내세우지 않는 문장이면 null) */
function bestOf(d: DailyFortuneDto): DailyCategory | null {
  const text = d.keyPoints![0]!.text;
  if (text === DAILY_BEST_TEXT.none) return null;
  const k = CATS.find((c) => CATEGORY_PLAIN[c].good === text || DAILY_BEST_TEXT.mid(josa(CATEGORY_PLAIN[c].label, '은', '는')) === text);
  if (!k) throw new Error(`잘 풀리는 일 문장을 알아보지 못했어요: ${text}`);
  return k;
}

/** 조심할 일 문장 → 분야(분야가 없는 문장이면 null) */
const watchOf = (d: DailyFortuneDto): DailyCategory | null => CATS.find((c) => CATEGORY_PLAIN[c].watch === d.keyPoints![1]!.text) ?? null;

/** 표와 무관하게, 본문의 낱말로 본 분야별 조심 문구(TEN_GOD_PLAIN.lineLow·하이라이트 문장에서 뽑음) */
const WARN_WORDS: Record<DailyCategory, RegExp> = {
  wealth: /빠듯|지출이 늘|몫을 나누는|돈과 체력/,
  love: /날카롭게 들리|서운함|의견이 갈리면/,
  career: /할 일을 미루기|부담이 한꺼번에|책임감 때문에|직장이나 주변 환경에 변화|실행이 늦어지기/,
  health: /기본 컨디션|예민해지기|돈과 체력/,
  study: /생각이 많아지고/,
};

// 생년월일 — 해·달·날·시를 고르게 흩고, 시간을 모르는 사람과 남녀를 섞는다
const BIRTHS: BirthInput[] = Array.from({ length: 48 }, (_, i) => ({
  calendar: 'solar' as const,
  year: 1950 + ((i * 7) % 60),
  month: 1 + ((i * 5) % 12),
  day: 1 + ((i * 11) % 28),
  hour: i % 4 === 3 ? null : (i * 5) % 24,
  minute: i % 4 === 3 ? null : (i * 13) % 60,
  gender: i % 2 ? ('male' as const) : ('female' as const),
}));
// 날짜 — 2026-12-13 부터 사흘 간격으로 약 1년(일진 60갑자를 여러 번 돈다)
const DATES = Array.from({ length: 120 }, (_, i) => {
  const dt = new Date(Date.UTC(2026, 11, 13 + i * 3));
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
});

describe('오늘의 운세 — 잘 풀리는 일·조심할 일·분야 점수·본문이 어긋나지 않는다', () => {
  it('신고된 사례: 1990-01-01, 2026-12-13 — 본문이 재물 기운을 기신·빠듯하다고 하면 돈을 잘 풀리는 일로 내세우지 않는다', () => {
    for (const gender of ['female', 'male'] as const) {
      const chart = calculateSaju({ calendar: 'solar', year: 1990, month: 1, day: 1, hour: null, minute: null, gender });
      const d = buildDailyFortune(chart, { year: 2026, month: 12, day: 13 }, null);
      expect(d.why?.[0]).toMatch(/빠듯/);
      expect(d.why?.[0]).toMatch(/기신/);
      expect(d.keyPoints![0]!.text).not.toMatch(/돈|거래/);
      expect(bestOf(d)).not.toBe('wealth');
      // 기신인 재성은 재물 점수를 올리지 않는다 — 돈이 분야 1등이 아니다
      const wealth = d.categories.find((c) => c.key === 'wealth')!;
      expect(wealth.score).toBeLessThan(50);
      expect(Math.max(...d.categories.map((c) => c.score))).toBeGreaterThan(wealth.score);
    }
  });

  it(`생년월일 ${BIRTHS.length}명 × 날짜 ${DATES.length}일`, () => {
    const problems: string[] = [];
    const counts = { best: 0, none: 0, watch: 0, noWorry: 0, warned: 0 };
    for (const birth of BIRTHS) {
      const chart = calculateSaju(birth);
      for (const date of DATES) {
        const d = buildDailyFortune(chart, date, null);
        const at = `${birth.year}-${birth.month}-${birth.day} ${birth.hour ?? '시간 모름'} ${birth.gender} / ${date.year}-${date.month}-${date.day}`;
        const fail = (msg: string) => problems.push(`${at}: ${msg}`);
        const score = Object.fromEntries(d.categories.map((c) => [c.key, c.score])) as Record<DailyCategory, number>;
        const { warned, praised, anyWarning } = bodySignals(d);
        if (warned.size) counts.warned++;
        const best = bestOf(d);
        const watch = watchOf(d);
        const watchText = d.keyPoints![1]!.text;
        const max = Math.max(...CATS.map((k) => score[k]));
        const min = Math.min(...CATS.map((k) => score[k]));

        // 분야 줄과 점수, 평가 점수가 서로 같다
        for (const c of d.categories) {
          if (!FORTUNE_TEMPLATES.dailyCategory[c.key as DailyCategory][band(c.score)].includes(c.message)) fail(`${c.key} ${c.score}점에 다른 구간 문장`);
          if (d.evaluation.scores[c.key] !== c.score) fail(`${c.key} 평가 점수 ${d.evaluation.scores[c.key]} ≠ 화면 ${c.score}`);
        }
        // 본문이 조심하라고 한 분야는 높음 구간이 아니고, 좋다고 한 분야는 낮음 구간이 아니다
        for (const k of warned) if (score[k] >= 70) fail(`본문이 조심하라고 한 ${k} 가 ${score[k]}점`);
        for (const k of praised) if (score[k] < 50) fail(`본문이 좋다고 한 ${k} 가 ${score[k]}점`);

        // 잘 풀리는 일
        if (best) {
          counts.best++;
          if (warned.has(best)) fail(`본문이 조심하라고 한 ${best} 를 잘 풀리는 일로 냄`);
          if (score[best] < 50) fail(`낮음 구간 ${best} ${score[best]}점을 잘 풀리는 일로 냄`);
          if (d.keyPoints![0]!.text === CATEGORY_PLAIN[best].good && score[best] < 70) fail(`'${CATEGORY_PLAIN[best].good}' 인데 ${score[best]}점`);
          if (d.keyPoints![0]!.text !== CATEGORY_PLAIN[best].good && score[best] >= 70) fail(`높음 구간 ${best} 를 보통 문장으로 냄`);
          if (score[best] !== max) fail(`잘 풀리는 일 ${best} ${score[best]}점이 분야 최고점 ${max} 가 아님`);
          for (const k of warned) if (score[k] >= score[best]) fail(`조심하라고 한 ${k} ${score[k]}점이 잘 풀리는 일 ${best} 보다 높거나 같음`);
          for (const [k, re] of Object.entries(WARN_WORDS) as [DailyCategory, RegExp][]) if (k === best && (d.why ?? []).some((p) => re.test(p))) fail(`본문이 ${k} 를 조심하라고 했는데 잘 풀리는 일로 냄`);
        } else {
          counts.none++;
          if (!CATS.every((k) => warned.has(k) || score[k] < 50)) fail('앞서는 분야가 있는데 내세우지 않음');
        }

        // 조심할 일
        if (watch) {
          counts.watch++;
          if (watch === best) fail(`${watch} 가 잘 풀리는 일이면서 조심할 일`);
          if (praised.has(watch)) fail(`본문이 좋다고 한 ${watch} 를 조심할 일로 냄`);
          if (score[watch] >= 70) fail(`높음 구간 ${watch} ${score[watch]}점을 조심할 일로 냄`);
          if (score[watch] !== min) fail(`조심할 일 ${watch} ${score[watch]}점이 분야 최저점 ${min} 이 아님`);
        } else if (watchText === '크게 조심할 일은 없어요') {
          counts.noWorry++;
          if (anyWarning) fail("본문에 조심하라는 말이 있는데 '크게 조심할 일은 없어요'");
          if (d.evaluation.grade === 'caution' || d.evaluation.grade === 'bad') fail("조심할 날인데 '크게 조심할 일은 없어요'");
          if (min < 70) fail(`${min}점 분야가 있는데 '크게 조심할 일은 없어요'`);
        }

        // 등급별 한 줄·본문이 분야를 말하면 그 분야의 점수·잘 풀리는 일·조심할 일과 같은 방향이다
        const tone = d.evaluation.grade === 'great' || d.evaluation.grade === 'good' ? 1 : d.evaluation.grade === 'caution' || d.evaluation.grade === 'bad' ? -1 : 0;
        for (const text of [d.headline, d.message]) {
          for (const k of CATS) {
            if (!tone || !DAILY_GRADE_TEXT_DOMAIN[k].test(text)) continue;
            if (tone < 0 && (k === best || score[k] >= 70 || praised.has(k))) fail(`조심하라는 '${text}' 가 ${k}(${score[k]}점) 와 어긋남`);
            if (tone > 0 && (k === watch || score[k] < 50 || warned.has(k))) fail(`좋다는 '${text}' 가 ${k}(${score[k]}점) 와 어긋남`);
          }
        }
      }
    }
    expect(problems.slice(0, 20)).toEqual([]);
    // 여러 갈래를 실제로 지나갔는지
    expect(counts.best).toBeGreaterThan(0);
    expect(counts.none).toBeGreaterThan(0);
    expect(counts.watch).toBeGreaterThan(0);
    expect(counts.warned).toBeGreaterThan(0);
  });

  it('같은 사람·같은 날이면 맞춘 결과도 늘 같다', () => {
    const chart = calculateSaju(BIRTHS[5]!);
    const a = buildDailyFortune(chart, DATES[7]!, null);
    const b = buildDailyFortune(chart, DATES[7]!, null);
    expect(b.keyPoints).toEqual(a.keyPoints);
    expect(b.categories).toEqual(a.categories);
    expect(b.headline).toBe(a.headline);
    expect(b.message).toBe(a.message);
  });
});
