/**
 * 관계별 미니 궁합(궁합 핵심 네 섹션: lens, lensTalk, lensPace, lensClash)의 분량·다양성·유료 경계 측정.
 * 문안(content/compatLens*.ts)이나 조립(interpretation/compatLens.ts, reading.ts 의 궁합 부분)을 고쳤을 때
 * 분량이 줄거나, 유형마다 같은 글이 나오거나, 잠긴 응답에 유료 글이 새면 이 파일이 실패한다.
 *
 * 표본: 고정 시드(20261224) 선형 합동 난수로 만든 1960~2009년생 400쌍(태어난 시각 모름 약 20%), 이름 '서윤'·'지훈',
 *       쌍 번호가 홀수이면 swap(본인이 뒤쪽). 관계 유형 여섯 가지를 모두 돌린다. 외부 키·네트워크·현재 시각을 쓰지 않는다.
 *       미니 궁합 상태는 400쌍 × 6유형을 모두 만들고, 잠김·궁합 리포트 보유·이름 없음 상태는 유형마다 약 187쌍을 만든다(lensesOf).
 *
 * 실측값(2026-12-24, 이 표본) → 기준값. 기준값은 실측값에 여유를 둔 값이고 설계안의 목표보다 느슨하지 않다.
 * | 성질 | 실측 | 기준 | 설계안 목표 |
 * |---|---|---|---|
 * | 네 섹션 문단+해 볼 일 글자 수, 유형별 평균 | 1,312(친구)~1,436자(최애·캐릭터) | 유형마다 1,250자 이상 | 1,100자 이상 |
 * | 같은 값, 유형별 최소 | 1,202(친구)~1,332자(최애·캐릭터) | 유형마다 1,150자 이상 | 900자 이상 |
 * | 이름을 지운 본문 가짓수(400쌍) | 유형마다 374 | 유형마다 330 이상 | 150 이상 |
 * | 같은 두 사람의 유형 간 문장 겹침(15개 유형 쌍 평균) | 34.6% | 38% 이하 | 50% 이하 |
 * | 유형 쌍 하나의 겹침 평균 가운데 최대 | 46.7%(최애·캐릭터를 뺀 유형끼리. 사실 문장을 함께 쓴다) · 최애·캐릭터와는 11.2% | 50% 이하 | (없음) |
 * | 장면·대처 문장이 유형 사이에 같은 것 | 0건 | 0건 | 0건 |
 * | 잠긴 lens 의 사실 한 줄 가짓수(400쌍) | 20(십성 10가지 × 이름 순서 2가지, 이름이 없어도 20) | 16 이상 | 8 이상 |
 * | 사실 한 줄의 최대 길이 | lens 65자, 상세 세 섹션 142자 | lens 90자 이하, 나머지 220자 이하 | 220자 이하 |
 * | 역할과 강약이 반대인 쌍 | 400쌍 가운데 31쌍 | 25쌍 이상(이음 문장은 그 쌍에만) | (없음) |
 * | 태어난 시각 모름이 낀 쌍 | 139쌍 | 100쌍 이상 | (없음) |
 * 섹션별 평균(연인·부부): 역할 379자, 말하고 듣는 방식 343자, 생활 장면 268자, 의견이 갈릴 때(해 볼 일 포함) 340자.
 * 표를 다시 재려면 COMPAT_VARIETY_REPORT=1 npx vitest run test/compat-lens-variety.test.ts 로 실행한다(측정값을 한 번 출력).
 * 기준에 못 미치면 기준을 낮추지 말고 짧은 문안 묶음이나 겹치는 문장을 찾아 문안을 고친다.
 */
import { ELEMENTS, calculateCompatibility, calculateSaju, type BirthInput, type SajuChart } from '@saju/core';
import { COMPAT_LENSES, COMPAT_LENS_LABEL, type CompatLens, type ReadingSection } from '@saju/shared';
import { describe, expect, it } from 'vitest';
import { lensFacts } from '../src/modules/interpretation/compatLens.js';
import { LENS_POLARITY, LENS_ROLE, LENS_TIP_ROLE, TEN_GOD_LINE, TEN_GOD_MEET, TEN_GOD_SHORT } from '../src/modules/interpretation/content/compatLens.js';
import { CLASH_SCENE, CLASH_TITLE, LENS_TIP_CLASH, POWER_FACT } from '../src/modules/interpretation/content/compatLensClash.js';
import { LENS_TIP_PACE, PACE_FACT, PACE_SCENE, PACE_TITLE } from '../src/modules/interpretation/content/compatLensPace.js';
import { TALK_PAIR, TALK_STYLE, TALK_STYLE_BOTH } from '../src/modules/interpretation/content/compatLensTalk.js';
import { buildCompatibilitySections } from '../src/modules/interpretation/reading.js';

const PAIRS = 400;
const LENS_KEYS = ['lens', 'lensTalk', 'lensPace', 'lensClash'] as const;
const DETAIL_KEYS = ['strengths', 'cautions', 'advice'] as const;
const TEN_GODS = ['비견', '겁재', '식신', '상관', '편재', '정재', '편관', '정관', '편인', '정인'];

// 고정 시드 선형 합동 난수 — 실행할 때마다 같은 400쌍이 나온다
let seed = 20261224;
const rnd = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const person = (): SajuChart => {
  const year = 1960 + Math.floor(rnd() * 50);
  const month = 1 + Math.floor(rnd() * 12);
  const day = 1 + Math.floor(rnd() * 28);
  const unknownHour = rnd() < 0.2;
  const hour = Math.floor(rnd() * 24);
  const gender = rnd() < 0.5 ? 'male' : 'female';
  const birth: BirthInput = { calendar: 'solar', year, month, day, hour: unknownHour ? null : hour, minute: unknownHour ? null : 0, gender };
  return calculateSaju(birth);
};

type Built = ReturnType<typeof buildCompatibilitySections>;
interface Sample {
  me: SajuChart;
  other: SajuChart;
  swap: boolean;
  /** 미니 궁합만 가진 상태(이름 있음) — 여섯 유형 모두 */
  mini: Record<CompatLens, Built>;
  /** 미니 궁합만 가진 상태(이름 없음: '나'·'상대') — 아래 lensesOf 의 유형만 */
  bare: Partial<Record<CompatLens, Built>>;
  /** 아무것도 사지 않은 상태 — lensesOf 의 유형만 */
  locked: Partial<Record<CompatLens, Built>>;
  /** 궁합 리포트를 가진 상태 — lensesOf 의 유형만 */
  full: Partial<Record<CompatLens, Built>>;
}

/**
 * 미니 궁합 상태(분량·가짓수·겹침의 대상)는 400쌍 모두 여섯 유형을 만든다.
 * 나머지 세 상태는 실행 시간을 줄이려고 앞 80쌍만 여섯 유형을 모두 만들고, 그 뒤로는 쌍마다 돌아가며 두 유형씩 만든다
 * (유형마다 80 + 320 × 2 ÷ 6 ≈ 187쌍. 쌍 번호의 홀짝이 swap 이므로 유형마다 두 방향이 고루 섞이게 3으로 나눈 몫으로 돌린다).
 */
const lensesOf = (i: number): readonly CompatLens[] => (i < 80 ? COMPAT_LENSES : [COMPAT_LENSES[Math.floor(i / 3) % 6]!, COMPAT_LENSES[(Math.floor(i / 3) + 3) % 6]!]);
/** 한 표본에서 그 상태를 만든 유형과 결과 */
const each = (state: Partial<Record<CompatLens, Built>>) => Object.entries(state) as [CompatLens, Built][];

const NAMED = { a: '서윤', b: '지훈' };
const BARE = { a: '나', b: '상대' };
const perLens = (lenses: readonly CompatLens[], f: (lens: CompatLens) => Built) => Object.fromEntries(lenses.map((lens) => [lens, f(lens)])) as Record<CompatLens, Built>;

let cache: Sample[] | null = null;
/** 400쌍 × 여섯 유형 × 네 상태를 한 번만 만든다 */
function samples(): Sample[] {
  if (cache) return cache;
  cache = Array.from({ length: PAIRS }, (_, i) => {
    const a = person();
    const b = person();
    const swap = i % 2 === 1;
    const r = calculateCompatibility(a, b);
    const build = (lenses: readonly CompatLens[], names: { a: string; b: string }, unlocked: boolean, lensUnlocked: boolean) =>
      perLens(lenses, (lens) => buildCompatibilitySections(a, b, r, names, { unlocked, lensUnlocked, lens, swap }));
    const some = lensesOf(i);
    return { me: swap ? b : a, other: swap ? a : b, swap, mini: build(COMPAT_LENSES, NAMED, false, true), bare: build(some, BARE, false, true), locked: build(some, NAMED, false, false), full: build(some, NAMED, true, true) };
  });
  return cache;
}

const sec = (built: Built, key: string) => built.sections.find((s) => s.key === key)!;
const lensSections = (built: Built) => LENS_KEYS.map((key) => sec(built, key));
const sentencesOf = (paragraphs: string[]) => paragraphs.flatMap((p) => p.split(/(?<=[.!?…])\s+/)).map((x) => x.trim()).filter(Boolean);
/** 견주는 문장 — 13자 이상만(짧은 맺음말은 우연히 같을 수 있다) */
const longSentences = (paragraphs: string[]) => sentencesOf(paragraphs).filter((x) => x.length >= 13);
/** 섹션에서 화면에 보이는 모든 글 */
const visible = (s: ReadingSection) => [s.title, s.summary, ...s.paragraphs, ...(s.tips ?? []), s.basis ?? '', ...(s.toc ?? []), s.lockFact ?? ''].filter(Boolean);
const lensLength = (built: Built) => lensSections(built).reduce((n, s) => n + s.paragraphs.join('').length + (s.tips ?? []).join('').length, 0);
/** 용어 뜻풀이 괄호를 지운 글 */
const noGloss = (text: string) => text.replace(/\([^()]*\)/g, '');
const avg = (xs: number[]) => xs.reduce((x, y) => x + y, 0) / xs.length;
const flat = (o: unknown): string[] => (typeof o === 'string' ? [o] : Array.isArray(o) ? o.flatMap(flat) : Object.values(o as object).flatMap(flat));

/** 유형별 분량과 본문 가짓수 */
function volume() {
  return Object.fromEntries(
    COMPAT_LENSES.map((lens) => {
      const lengths = samples().map((s) => lensLength(s.mini[lens]));
      const bodies = new Set(samples().map((s) => lensSections(s.mini[lens]).flatMap((x) => x.paragraphs).join('\n').replaceAll('서윤님', '').replaceAll('지훈님', '')));
      return [lens, { avg: avg(lengths), min: Math.min(...lengths), max: Math.max(...lengths), bodies: bodies.size }];
    }),
  ) as Record<CompatLens, { avg: number; min: number; max: number; bodies: number }>;
}

/** 같은 두 사람의 결과를 유형끼리 견준 문장 겹침 — 같은 문장 수 ÷ 한쪽 문장 수 */
function overlap() {
  const byPair = new Map<string, number[]>();
  const all: number[] = [];
  for (const s of samples()) {
    const sets = COMPAT_LENSES.map((lens) => new Set(longSentences(lensSections(s.mini[lens]).flatMap((x) => x.paragraphs))));
    let sum = 0;
    let n = 0;
    for (let i = 0; i < sets.length; i++) {
      for (let j = i + 1; j < sets.length; j++) {
        const ratio = [...sets[i]!].filter((x) => sets[j]!.has(x)).length / sets[i]!.size;
        sum += ratio;
        n++;
        const key = `${COMPAT_LENSES[i]}/${COMPAT_LENSES[j]}`;
        byPair.set(key, [...(byPair.get(key) ?? []), ratio]);
      }
    }
    all.push(sum / n);
  }
  const pairs = [...byPair].map(([key, xs]) => [key, avg(xs)] as const).sort((x, y) => y[1] - x[1]);
  return { avg: avg(all), pairs };
}

/**
 * 역할과 강약이 반대 방향인 쌍 — 조립기(lensFacts)와 따로 사주 값에서 직접 판정한다.
 * 보는 쪽 일간이 상대 일간을 극하는데(오행 색인 차이 2) 상대의 강약 점수가 12점 이상 높거나,
 * 상대 일간이 보는 쪽을 극하는데(차이 3) 보는 쪽이 12점 이상 높은 경우다. 둘 다 신강(59점 이상)이거나 둘 다 신약(42점 미만)이면 해당하지 않는다.
 */
function bridgeOf(me: SajuChart, other: SajuChart): 'meLeads' | 'otherLeads' | null {
  const rel = (ELEMENTS.indexOf(other.dayMaster.element) - ELEMENTS.indexOf(me.dayMaster.element) + 5) % 5;
  const a = me.strength.score;
  const b = other.strength.score;
  if ((a >= 59 && b >= 59) || (a < 42 && b < 42)) return null;
  if (rel === 2 && b - a >= 12) return 'meLeads';
  if (rel === 3 && a - b >= 12) return 'otherLeads';
  return null;
}
const BRIDGE_MARK = '두 가지가 다르게 나타날 수 있어요';

/** 최애·캐릭터 유형에 나오면 안 되는 표현 — 만난 적 없는 상대와 실제로 말을 주고받거나 함께 지내는 것을 전제하는 말 */
const FAN_TALKING = /서로에게|서로의 말|말하고 듣는|의견이 갈리면|의견이 갈려도|대화를 나누|이야기를 나누|한발 늦게|상대의 반응|다투|함께 지내|같이 지내|약속을 잡|연락하/;

describe('미니 궁합 — 분량과 다양성(400쌍 × 여섯 유형)', () => {
  it('측정값을 한 번 출력한다(COMPAT_VARIETY_REPORT=1 일 때만)', () => {
    if (!process.env.COMPAT_VARIETY_REPORT) return;
    const v = volume();
    const o = overlap();
    const facts = samples().map((s) => sec(each(s.locked)[0]![1], 'lens').lockFact!);
    const bareFacts = samples().map((s) => sec(each(s.bare)[0]![1], 'lens').summary);
    const sectionAvg = COMPAT_LENSES.map((lens) => `${lens} ${LENS_KEYS.map((k) => Math.round(avg(samples().map((s) => sec(s.mini[lens], k).paragraphs.join('').length + (sec(s.mini[lens], k).tips ?? []).join('').length)))).join('/')}`);
    console.info(
      [
        ...COMPAT_LENSES.map((lens) => `${lens}: 평균 ${Math.round(v[lens].avg)} 최소 ${v[lens].min} 최대 ${v[lens].max} 본문 가짓수 ${v[lens].bodies}`),
        `섹션별 평균: ${sectionAvg.join(' | ')}`,
        `유형 간 겹침 평균 ${(o.avg * 100).toFixed(1)}% · 유형 쌍별 ${o.pairs.map(([k, x]) => `${k} ${(x * 100).toFixed(1)}%`).join(', ')}`,
        `사실 한 줄 가짓수: 이름 있음 ${new Set(facts).size}, 이름 없음 ${new Set(bareFacts).size} · 최대 길이 ${Math.max(...facts.map((f) => f.length))}`,
        `잠긴 상세 세 섹션의 사실 한 줄 최대 길이: ${Math.max(...samples().flatMap((s) => each(s.locked).flatMap(([, b]) => DETAIL_KEYS.map((k) => sec(b, k).lockFact!.length))))}`,
        `역할과 강약이 반대인 쌍: ${samples().filter((s) => bridgeOf(s.me, s.other)).length} / ${PAIRS}`,
        `시각 모름이 낀 쌍: ${samples().filter((s) => !s.me.hourKnown || !s.other.hourKnown).length}`,
        `유형별 표본 수(잠김·전체·이름 없음): ${COMPAT_LENSES.map((lens) => samples().filter((s) => s.locked[lens]).length).join(', ')}`,
      ].join('\n'),
    );
  });

  it('유형 여섯 가지 모두 네 섹션의 문단과 해 볼 일 글자 수가 평균 1,250자 이상, 최소 1,150자 이상이다', () => {
    const v = volume();
    for (const lens of COMPAT_LENSES) {
      expect(v[lens].avg, `${lens} 평균`).toBeGreaterThanOrEqual(1250);
      expect(v[lens].min, `${lens} 최소`).toBeGreaterThanOrEqual(1150);
    }
  });

  it('네 섹션은 저마다 문단이 2개 이상이고 문단마다 40자 이상이다', () => {
    const problems: string[] = [];
    for (const [i, s] of samples().entries()) {
      for (const lens of COMPAT_LENSES) {
        for (const x of lensSections(s.mini[lens])) {
          if (x.paragraphs.length < 2) problems.push(`쌍 ${i} ${lens} ${x.key}: 문단 ${x.paragraphs.length}개`);
          for (const p of x.paragraphs) if (p.length < 40) problems.push(`쌍 ${i} ${lens} ${x.key}: ${p}`);
        }
        // 첫 섹션은 역할, 십성, 권하는 태도의 세 문단이다
        if (sec(s.mini[lens], 'lens').paragraphs.length !== 3) problems.push(`쌍 ${i} ${lens} lens: 문단 ${sec(s.mini[lens], 'lens').paragraphs.length}개`);
      }
    }
    expect(problems.slice(0, 10)).toEqual([]);
  });

  it('유형마다 이름을 지운 본문이 400쌍에서 330가지 이상이다', () => {
    const v = volume();
    for (const lens of COMPAT_LENSES) expect(v[lens].bodies, lens).toBeGreaterThanOrEqual(330);
  });

  it('같은 두 사람을 다른 유형으로 보면 문장 겹침이 평균 38% 이하이고, 유형 쌍 하나로 보아도 50% 이하다', () => {
    const o = overlap();
    expect(o.avg, o.pairs.map(([k, x]) => `${k} ${(x * 100).toFixed(1)}%`).join(', ')).toBeLessThanOrEqual(0.38);
    for (const [key, x] of o.pairs) expect(x, key).toBeLessThanOrEqual(0.5);
  });

  it('생활 장면과 의견이 갈릴 때의 장면·대처 문장은 유형 사이에 같은 것이 없고, 두 섹션의 제목도 유형마다 다르다', () => {
    const same: string[] = [];
    for (const [i, s] of samples().entries()) {
      const scenes = COMPAT_LENSES.map((lens) => new Set(longSentences([...sec(s.mini[lens], 'lensPace').paragraphs.slice(1), ...sec(s.mini[lens], 'lensClash').paragraphs.slice(1)])));
      for (let x = 0; x < scenes.length; x++) for (let y = x + 1; y < scenes.length; y++) for (const line of scenes[x]!) if (scenes[y]!.has(line)) same.push(`쌍 ${i} ${COMPAT_LENSES[x]}/${COMPAT_LENSES[y]}: ${line}`);
    }
    expect(same.slice(0, 10)).toEqual([]);
    const first = samples()[0]!;
    for (const key of ['lensTalk', 'lensPace', 'lensClash'] as const) {
      const titles = COMPAT_LENSES.map((lens) => sec(first.mini[lens], key).title);
      // 말하고 듣는 방식은 최애·캐릭터만 제목이 다르고, 뒤의 두 섹션은 여섯 유형이 모두 다르다
      expect(new Set(titles).size, key).toBe(key === 'lensTalk' ? 2 : 6);
    }
    expect(new Set(Object.values(PACE_TITLE)).size).toBe(6);
    expect(new Set(Object.values(CLASH_TITLE)).size).toBe(6);
    for (const lens of COMPAT_LENSES) expect(sec(first.mini[lens], 'lens').title).toBe(`${COMPAT_LENS_LABEL[lens]} 궁합 핵심`);
  });

  it('궁합 핵심의 문장은 같은 응답의 다른 섹션에 다시 나오지 않고, 네 섹션 안에서도 되풀이되지 않는다', () => {
    const problems: string[] = [];
    for (const [i, s] of samples().entries()) {
      for (const [lens, built] of each(s.full)) {
        const mine = longSentences(lensSections(built).flatMap((x) => [...x.paragraphs, ...(x.tips ?? [])]));
        const seen = new Set<string>();
        for (const line of mine) {
          if (seen.has(line)) problems.push(`쌍 ${i} ${lens} 반복: ${line}`);
          seen.add(line);
        }
        const others = new Set(longSentences([sec(built, 'summary'), ...DETAIL_KEYS.map((k) => sec(built, k))].flatMap((x) => [x.summary, ...x.paragraphs, ...(x.tips ?? [])])));
        for (const line of mine) if (others.has(line)) problems.push(`쌍 ${i} ${lens} 다른 섹션과 같음: ${line}`);
        // 열린 lens 의 한 줄 요약(십성 한 줄)을 본문이 다시 말하지 않는다
        if (/에게 (비견|겁재|식신|상관|편재|정재|편관|정관|편인|정인)\([^)]*\)에 해당해요/.test(lensSections(built).flatMap((x) => x.paragraphs).join(' '))) problems.push(`쌍 ${i} ${lens} 본문이 요약을 되풀이`);
      }
    }
    expect(problems.slice(0, 10)).toEqual([]);
  });

  it('한 응답에서 일간 뜻풀이는 많아야 한 번, 일지 뜻풀이는 많아야 두 번 나온다', () => {
    const problems: string[] = [];
    for (const [i, s] of samples().entries()) {
      for (const [lens, built] of [...each(s.full), ...each(s.mini)]) {
        const all = built.sections.flatMap((x) => x.paragraphs).join(' ');
        if ((all.match(/\(태어난 날의 천간/g) ?? []).length > 1) problems.push(`쌍 ${i} ${lens} 일간 뜻풀이가 두 번 이상`);
        if ((all.match(/\(태어난 날의 지지/g) ?? []).length > 2) problems.push(`쌍 ${i} ${lens} 일지 뜻풀이가 세 번 이상`);
      }
    }
    expect(problems.slice(0, 10)).toEqual([]);
  });

  it("어떤 출력에도 '{', '}', 'undefined' 가 없고, 궁합 핵심 본문은 점수와 막대를 말하지 않으며, 해 볼 일 세 줄이 서로 다르다", () => {
    const problems: string[] = [];
    for (const [i, s] of samples().entries()) {
      for (const [state, group] of [['미니', s.mini], ['이름 없음', s.bare], ['잠김', s.locked], ['전체', s.full]] as const) {
        for (const [lens, built] of each(group)) {
          for (const line of [built.headline, built.gradeLabel, ...built.sections.flatMap(visible)]) if (/[{}]|undefined|null|NaN|\s{2,}/.test(line)) problems.push(`쌍 ${i} ${lens} ${state}: ${line}`);
        }
      }
      for (const lens of COMPAT_LENSES) {
        for (const x of lensSections(s.mini[lens])) for (const p of x.paragraphs) if (/점수|막대/.test(p)) problems.push(`쌍 ${i} ${lens} 점수·막대: ${p}`);
        const tips = sec(s.mini[lens], 'lensClash').tips ?? [];
        if (tips.length !== 3 || new Set(tips).size !== 3) problems.push(`쌍 ${i} ${lens} 해 볼 일: ${tips.join(' | ')}`);
        for (const key of ['lens', 'lensTalk', 'lensPace'] as const) if (sec(s.mini[lens], key).tips) problems.push(`쌍 ${i} ${lens} ${key} 에 해 볼 일이 있음`);
        // 근거 줄은 전통 명리학의 관계와 달달사주 기준을 구분해 밝힌다
        for (const x of lensSections(s.mini[lens])) if (!/달달사주 기준/.test(x.basis ?? '')) problems.push(`쌍 ${i} ${lens} ${x.key} 근거 줄: ${x.basis}`);
        if (sec(s.mini[lens], 'lens').toc?.length !== 5) problems.push(`쌍 ${i} ${lens} 열린 lens 의 목차`);
      }
    }
    expect(problems.slice(0, 10)).toEqual([]);
  });
});

describe('미니 궁합 — 관계 유형과 사주 사실에 맞는 글', () => {
  it('최애·캐릭터 유형에는 실제로 말을 주고받거나 함께 지내는 것을 전제하는 표현이 없다', () => {
    const hits = new Set<string>();
    let seen = 0;
    for (const s of samples()) {
      for (const built of [s.mini.fan, s.bare.fan, s.locked.fan]) {
        if (!built) continue;
        seen++;
        for (const x of built.sections.filter((y) => (LENS_KEYS as readonly string[]).includes(y.key))) for (const line of visible(x)) if (FAN_TALKING.test(line)) hits.add(line);
      }
    }
    expect(seen).toBeGreaterThan(700);
    expect([...hits].slice(0, 10)).toEqual([]);
    // 같은 검사가 다른 유형에서는 걸린다(검사가 헛돌지 않는지 확인) — 다른 유형은 실제 대화를 전제로 쓴다
    expect(samples().some((s) => lensSections(s.mini.romance).some((x) => visible(x).some((line) => FAN_TALKING.test(line))))).toBe(true);
    // 둘째 섹션의 제목과 목차도 '말하고 듣는 방식'이 아니다
    const fan = samples()[0]!.mini.fan;
    expect(sec(fan, 'lensTalk').title).toBe('말과 표현을 받아들이는 방식');
    expect(sec(fan, 'lens').toc![0]).toBe('나에게 어떤 사람으로 읽히는가');
    expect(sec(samples()[0]!.mini.romance, 'lensTalk').title).toBe('말하고 듣는 방식');
    expect(sec(samples()[0]!.mini.romance, 'lens').toc![0]).toBe('서로에게 어떤 사람인가');
    // 입력한 생년월일이 실제와 다를 수 있다는 안내는 최애·캐릭터에만 붙는다
    for (const lens of COMPAT_LENSES) expect(/입력한 생년월일이 실제와 다르면/.test(sec(samples()[0]!.mini[lens], 'lensClash').basis ?? ''), lens).toBe(lens === 'fan');
  });

  it('역할과 강약이 반대 방향인 쌍에만 넷째 섹션 첫 문단에 이음 문장이 붙는다', () => {
    const problems: string[] = [];
    let bridges = 0;
    for (const [i, s] of samples().entries()) {
      const expected = bridgeOf(s.me, s.other);
      if (lensFacts(s.me, s.other).bridge !== expected) problems.push(`쌍 ${i}: 조립기의 판정이 ${lensFacts(s.me, s.other).bridge}, 사주 값으로는 ${expected}`);
      if (expected) bridges++;
      for (const [lens, built] of [...each(s.mini), ...each(s.bare)]) {
        const [first, ...rest] = sec(built, 'lensClash').paragraphs;
        if (first!.includes(BRIDGE_MARK) !== Boolean(expected)) problems.push(`쌍 ${i} ${lens}: 이음 문장 ${expected ? '없음' : '잘못 붙음'}`);
        if (expected && sentencesOf([first!]).length < 4) problems.push(`쌍 ${i} ${lens}: 이음 문장이 사실 문장 뒤에 붙지 않음 — ${first}`);
        // 이음 문장은 뒤 문단과 다른 세 섹션에 나오지 않는다
        if ([...rest, ...(['lens', 'lensTalk', 'lensPace'] as const).flatMap((key) => sec(built, key).paragraphs)].some((p) => p.includes(BRIDGE_MARK))) problems.push(`쌍 ${i} ${lens}: 이음 문장이 다른 자리에 있음`);
      }
    }
    expect(problems.slice(0, 10)).toEqual([]);
    // 표본에 그런 쌍이 충분히 있어야 위 단정이 뜻이 있다
    expect(bridges).toBeGreaterThanOrEqual(25);
  });

  it('태어난 시각을 모르는 사주가 끼면 넷째 섹션의 근거 줄에 시주를 뺐다고 밝힌다', () => {
    let unknown = 0;
    for (const [i, s] of samples().entries()) {
      const both = s.me.hourKnown && s.other.hourKnown;
      if (!both) unknown++;
      expect(/시주를 빼고 계산했어요/.test(sec(s.mini.work, 'lensClash').basis ?? ''), `쌍 ${i}`).toBe(!both);
    }
    expect(unknown).toBeGreaterThanOrEqual(100);
  });

  it("이름이 없으면 '나'·'상대'로 부르고 어색한 꼴이 없다", () => {
    const problems = new Set<string>();
    for (const s of samples()) {
      for (const [lens, built] of each(s.bare)) {
        for (const line of lensSections(built).flatMap(visible)) {
          // '손님'은 이름 뒤의 '님'이 아니다
          if (line.replace(/손님/g, '').includes('님')) problems.add(`${lens} 이름이 없는데 '님': ${line}`);
          // 조사 — '나가'·'나이'가 아니라 '내가', 받침 없는 '나'·'상대' 뒤에 받침용 조사가 오지 않는다
          if (/(^|[\s(,])나(가|이|은|을|과) /.test(line)) problems.add(`${lens} '나' 조사: ${line}`);
          if (/상대(이|은|을|과) /.test(line)) problems.add(`${lens} '상대' 조사: ${line}`);
          if (/서윤|지훈/.test(line)) problems.add(`${lens} 다른 이름: ${line}`);
          for (const sentence of noGloss(line).split(/(?<=[.!?])\s+/)) {
            // '나는 … 하세요' 처럼 자기에게 시키는 꼴, '내가 자기 의견을 …' 처럼 자신을 남처럼 가리키는 꼴
            if (/^나는 .*세요\.?$/.test(sentence)) problems.add(`${lens} 나는+세요: ${sentence}`);
            if (/(^|[\s,])(나는|내가|나의|나도|나와)[^.]*(자기|자신)/.test(sentence) && !/모두/.test(sentence)) problems.add(`${lens} 나+자기: ${sentence}`);
          }
        }
        // 사실 한 줄도 '나'와 '상대'로 쓴다
        const fact = sec(built, 'lens').summary;
        if (!/^(상대는 나에게 .+, 나는 상대에게|나는 상대에게 .+, 상대는 나에게) .+에 해당해요$/.test(fact)) problems.add(`${lens} 사실 한 줄: ${fact}`);
      }
    }
    expect([...problems].slice(0, 10)).toEqual([]);
  });

  it('이름이 있으면 궁합 핵심에 두 사람의 이름이 모두 나오고 이름 뒤 조사가 받침에 맞다', () => {
    const problems = new Set<string>();
    for (const [i, s] of samples().entries()) {
      for (const lens of COMPAT_LENSES) {
        const text = lensSections(s.mini[lens]).flatMap((x) => x.paragraphs).join(' ');
        if (!text.includes('서윤님') || !text.includes('지훈님')) problems.add(`쌍 ${i} ${lens}: 이름이 빠짐`);
        // 첫 섹션(역할)은 누가 누구에게 어떤 사람인지를 말하므로 늘 두 이름으로 쓴다
        const role = sec(s.mini[lens], 'lens');
        if (![role.summary, ...role.paragraphs].join(' ').includes('서윤님') || ![role.summary, ...role.paragraphs].join(' ').includes('지훈님')) problems.add(`쌍 ${i} ${lens}: 첫 섹션에 이름이 빠짐`);
        // 이름 뒤 조사 — 받침 있는 '서윤님'·'지훈님' 뒤에 받침 없는 쪽 조사가 오지 않는다
        if (/(서윤님|지훈님)(는|가|를|와)[\s,]/.test(text)) problems.add(`쌍 ${i} ${lens}: 이름 뒤 조사`);
      }
    }
    expect([...problems].slice(0, 10)).toEqual([]);
  });
});

describe('미니 궁합 — 유료 경계', () => {
  it('잠긴 응답: lens 는 사실 한 줄만 갖고, 나머지 세 섹션은 응답에 없으며, 궁합 핵심 본문의 문장이 한 건도 없다', () => {
    const problems: string[] = [];
    let seen = 0;
    for (const [i, s] of samples().entries()) {
      for (const [lens, built] of each(s.locked)) {
        seen++;
        const where = `쌍 ${i} ${lens}`;
        const bad = (what: string) => problems.push(`${where}: ${what}`);
        if (built.sections.map((x) => x.key).join() !== 'summary,lens,strengths,cautions,advice') bad(`섹션 ${built.sections.map((x) => x.key).join()}`);
        const json = JSON.stringify(built);
        for (const key of ['lensTalk', 'lensPace', 'lensClash']) if (json.includes(key)) bad(`응답에 ${key} 가 있음`);
        const lensSec = sec(built, 'lens');
        const fact = lensSec.lockFact ?? '';
        if (lensSec.locked !== true || lensSec.unlockProductId !== 'report_compat_mini') bad('lens 잠금 표시');
        for (const gone of ['tips', 'basis', 'points', 'score', 'keywords'] as const) if (lensSec[gone] !== undefined) bad(`lens.${gone} 가 남음`);
        if (lensSec.paragraphs.length !== 1 || lensSec.paragraphs[0] !== fact) bad('lens 문단이 사실 한 줄과 다름');
        if (lensSec.toc?.length !== 5) bad('lens 목차가 다섯 줄이 아님');
        if (lensSec.summary === fact || lensSec.summary !== (lens === 'fan' ? `${COMPAT_LENS_LABEL[lens]}의 사주가 나에게 어떤 사람으로 읽히는지 풀어요` : `${COMPAT_LENS_LABEL[lens]} 관계에서 서로에게 어떤 사람인지 풀어요`)) bad(`lens 요약 ${lensSec.summary}`);
        // 사실 한 줄 — 두 사람 일간의 십성 이름과 뜻. 해석이나 권하는 말, 말줄임표는 없다
        if (!/에 해당해요\.$/.test(fact) || !TEN_GODS.some((t) => fact.includes(t)) || fact.length > 90 || /…|세요|좋아요|편이에요/.test(fact)) bad(`사실 한 줄 ${fact}`);
        // 열면 같은 사실이 lens 의 한 줄 요약으로 나온다(마침표만 뺀 문장)
        if (`${sec(s.mini[lens], 'lens').summary}.` !== fact) bad('열린 lens 의 요약과 사실 한 줄이 다름');
        // 궁합 핵심 네 섹션의 문단·해 볼 일·근거 줄·요약이 잠긴 응답에 없다(사실 한 줄과 목차·제목은 빼고)
        for (const x of lensSections(s.mini[lens])) {
          for (const line of [...longSentences([...x.paragraphs, ...(x.tips ?? [])]), x.basis ?? '', ...(x.key === 'lens' ? [] : [x.summary])]) {
            if (line && json.includes(line)) bad(`${x.key} 의 글이 잠긴 응답에 있음 — ${line}`);
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(1000);
    expect(problems.slice(0, 10)).toEqual([]);
  });

  it('잠긴 lens 의 사실 한 줄은 400쌍에서 16가지 이상이고, 잠긴 네 장의 카드에 같은 문장이 되풀이되지 않는다', () => {
    const problems: string[] = [];
    const facts = new Set<string>();
    for (const [i, s] of samples().entries()) {
      const perLensFact = new Set<string>();
      for (const [lens, built] of each(s.locked)) {
        const locked = built.sections.filter((x) => x.locked);
        perLensFact.add(locked[0]!.lockFact!);
        if (locked.map((x) => x.key).join() !== 'lens,strengths,cautions,advice') problems.push(`쌍 ${i} ${lens}: 잠긴 섹션 ${locked.map((x) => x.key).join()}`);
        if (new Set(locked.map((x) => x.lockFact)).size !== 4) problems.push(`쌍 ${i} ${lens}: 잠긴 카드에 같은 사실 한 줄`);
        for (const x of locked) {
          if (x.paragraphs.length !== 1 || x.paragraphs[0] !== x.lockFact) problems.push(`쌍 ${i} ${lens} ${x.key}: 문단이 사실 한 줄과 다름`);
          if (!x.lockFact || x.lockFact.length > 220 || x.lockFact.includes('…')) problems.push(`쌍 ${i} ${lens} ${x.key}: ${x.lockFact}`);
          if (x.basis !== undefined || x.tips !== undefined) problems.push(`쌍 ${i} ${lens} ${x.key}: 근거 줄이나 해 볼 일이 남음`);
          if (x.key !== 'lens' && x.unlockProductId !== 'report_compat') problems.push(`쌍 ${i} ${lens} ${x.key}: 잠금 상품 ${x.unlockProductId}`);
        }
      }
      // 사실 한 줄은 두 사람의 사주에서만 나오므로 관계 유형을 바꿔도 같다
      if (perLensFact.size !== 1) problems.push(`쌍 ${i}: 유형에 따라 사실 한 줄이 다름`);
      for (const f of perLensFact) facts.add(f);
    }
    expect(problems.slice(0, 10)).toEqual([]);
    expect(facts.size).toBeGreaterThanOrEqual(16);
  });

  it('미니 궁합만 가진 상태: 궁합 핵심 네 섹션은 궁합 리포트를 가진 상태와 글자까지 같고, 상세 세 섹션은 잠긴 채 본문이 없다', () => {
    const problems: string[] = [];
    const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
    for (const [i, s] of samples().entries()) {
      for (const [lens, full] of each(s.full)) {
        const where = `쌍 ${i} ${lens}`;
        const bad = (what: string) => problems.push(`${where}: ${what}`);
        const mini = s.mini[lens];
        const locked = s.locked[lens]!;
        const keys = ['summary', ...LENS_KEYS, ...DETAIL_KEYS].join();
        if (mini.sections.map((x) => x.key).join() !== keys || full.sections.map((x) => x.key).join() !== keys) bad('섹션 순서');
        for (const key of LENS_KEYS) {
          const m = sec(mini, key);
          if (m.locked !== undefined || m.lockFact !== undefined || m.unlockProductId !== undefined) bad(`${key} 에 잠금 흔적`);
          if (!same(m, sec(full, key))) bad(`${key} 가 궁합 리포트를 가진 상태와 다름`);
        }
        // 무료 요약 섹션은 세 상태에서 같다
        if (!same(sec(mini, 'summary'), sec(full, 'summary')) || !same(sec(locked, 'summary'), sec(full, 'summary'))) bad('무료 요약 섹션이 상태에 따라 다름');
        const json = JSON.stringify(mini);
        const free = new Set(longSentences(sec(full, 'summary').paragraphs));
        for (const key of DETAIL_KEYS) {
          const m = sec(mini, key);
          if (m.locked !== true || m.unlockProductId !== 'report_compat') bad(`${key} 잠금 표시`);
          if (m.paragraphs.length !== 1 || m.paragraphs[0] !== m.lockFact) bad(`${key} 문단이 사실 한 줄과 다름`);
          if (m.basis !== undefined || m.tips !== undefined) bad(`${key} 에 근거 줄이나 해 볼 일이 남음`);
          // 미니 궁합만 가진 상태의 잠긴 카드는 아무것도 사지 않은 상태와 같다(용어 뜻풀이 괄호는 처음 나오는 자리에 붙으므로 빼고 견준다)
          if (noGloss(JSON.stringify(m)) !== noGloss(JSON.stringify(sec(locked, key)))) bad(`${key} 잠긴 카드가 아무것도 사지 않은 상태와 다름`);
          // 궁합 리포트의 본문 문장이 미니 궁합 응답에 없다(무료 요약 섹션에 이미 보이는 문장은 빼고)
          for (const line of longSentences(sec(full, key).paragraphs)) if (!free.has(line) && json.includes(line)) bad(`${key} 의 본문이 미니 궁합 응답에 있음 — ${line}`);
        }
        // 궁합 리포트를 가진 상태에는 잠금 흔적이 없다
        if (full.sections.some((x) => x.locked || x.lockFact !== undefined || x.unlockProductId !== undefined)) bad('궁합 리포트를 가진 상태에 잠금 흔적');
      }
    }
    expect(problems.slice(0, 10)).toEqual([]);
  });
});

describe('미니 궁합 — 문안 묶음의 개수와 중복', () => {
  it('문안 묶음의 문자열 개수가 설계와 같고 빈 문자열이 없다', () => {
    const tables = { LENS_ROLE, LENS_POLARITY, LENS_TIP_ROLE, TEN_GOD_SHORT, TEN_GOD_LINE, TEN_GOD_MEET, TALK_STYLE, TALK_STYLE_BOTH, TALK_PAIR, PACE_FACT, PACE_SCENE, LENS_TIP_PACE, POWER_FACT, CLASH_SCENE, LENS_TIP_CLASH };
    const counts = Object.fromEntries(Object.entries(tables).map(([name, table]) => [name, flat(table).length]));
    expect(counts).toEqual({ LENS_ROLE: 60, LENS_POLARITY: 24, LENS_TIP_ROLE: 30, TEN_GOD_SHORT: 10, TEN_GOD_LINE: 5, TEN_GOD_MEET: 10, TALK_STYLE: 5, TALK_STYLE_BOTH: 5, TALK_PAIR: 36, PACE_FACT: 9, PACE_SCENE: 60, LENS_TIP_PACE: 30, POWER_FACT: 5, CLASH_SCENE: 60, LENS_TIP_CLASH: 30 });
    for (const text of flat(tables)) expect(text.trim().length).toBeGreaterThan(0);
  });

  it('한 유형 안에서 같은 문자열이나 같은 문장(13자 이상)이 두 번 쓰이지 않는다', () => {
    const problems: string[] = [];
    for (const lens of COMPAT_LENSES) {
      const all = [...flat(LENS_ROLE[lens]), ...flat(LENS_POLARITY[lens]), ...flat(LENS_TIP_ROLE[lens]), ...flat(TALK_PAIR[lens]), ...flat(PACE_SCENE[lens]), ...flat(LENS_TIP_PACE[lens]), ...flat(CLASH_SCENE[lens]), ...flat(LENS_TIP_CLASH[lens])];
      const seen = new Set<string>();
      for (const text of all) {
        if (seen.has(text)) problems.push(`${lens} 같은 문자열: ${text}`);
        seen.add(text);
      }
      const count = new Map<string, number>();
      for (const sentence of longSentences(all)) count.set(sentence, (count.get(sentence) ?? 0) + 1);
      for (const [sentence, n] of count) if (n > 1) problems.push(`${lens} 같은 문장 ×${n}: ${sentence}`);
    }
    expect(problems.slice(0, 10)).toEqual([]);
  });
});
