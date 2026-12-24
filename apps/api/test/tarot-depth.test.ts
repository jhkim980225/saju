/**
 * 유료 타로 펼침의 결과물 측정 — 무료 오늘의 카드와 얼마나 다른지, 되풀이·조립 흔적이 없는지, 잠긴 응답에 유료 글이 새지 않는지를 고정한다.
 * buildTarotReading 을 직접 부른다(서비스·AI·DB 를 거치지 않는다). 난수는 고정 씨앗(mulberry32)이라 결과가 언제나 같다.
 * 문장은 /(?<=[.!?])\s+/ 로 나누고, '같은 문장'은 글자 그대로 같은 문장이다. 비율은 글자 수 기준이다.
 *
 * 실측값(2026-12-24, 이 파일의 표본) → 기준값. 기준은 실측에 여유를 둔 값이며 설계안의 목표보다 느슨하지 않다.
 * - 켈틱 300건(분야별 50건, 역방향 35%), 자리 풀이가 오늘의 카드 문단(general·advice)과 같은 비율
 *   연애 1.46% · 일 1.63% · 돈 1.67% → 분야마다 3% 이하(설계 목표 5%. 옛 값 81.1%)
 *   관계 7.32% · 나 7.67% → 11% 이하, 분야 없음 9.64% → 13% 이하(설계 목표 25%)
 * - 켈틱 평균 글자 수: 분야 있음 5,571자(최소 5,246) → 평균 5,200자 이상(설계 목표 4,000자. 옛 값 2,805자),
 *   분야 없음 4,600자(최소 4,335) → 평균 4,300자 이상(설계 목표 3,400자), 한 건도 4,000자 밑으로 내려가지 않는다
 * - 행동·이야기 문장이 자리 풀이에 다시 나오는 횟수 0(옛 값은 행동 문장 100%), 한 리딩 안에서 두 번 나오는 문장 0 → 0(펼침 여섯 가지 모두)
 * - 다른 펼침 200건씩의 겹침: 3장 11.53% → 15% 이하, 재회 5.17% → 8% 이하, 속마음 0% · 궁합 0% → 0%,
 *   양자택일 44.74% → 48% 이하(둘째 문단이 general 문안인 설계상의 한계라, 더 나빠지지 않는지만 본다)
 * - 같은 열 장으로 분야만 바꾼 켈틱 60쌍의 자리 풀이 같은 문장 비율: 연애 대 일 44.26%(최대 48.00%) · 일 대 돈 44.84%(최대 48.47%) · 연애 대 돈 44.26%
 *   → 평균 47% 이하(설계 목표 50%. 표본 하나는 50%에 가까울 수 있어 평균으로 본다), 관계 대 나 56.76% → 평균 60% 이하(설계 목표 없음, 지금 값을 고정)
 *   3장 60쌍: 연애 대 일 43.82%(최대 49.95%) → 평균 47% 이하(설계 목표 50%. 켈틱과 같이 자리 풀이만 잰다 — 견주기·이야기까지 넣은 리딩 전체로는 64.24%), 관계 대 나는 전체 글이 언제나 다르다
 * - 같은 카드를 켈틱 열 자리에 차례로(카드 20장 × 정·역 × 분야 없음·연애): 첫 문단 10개가 모두 다르고, 자리 쌍의 같은 문장 비율 평균 2.78% → 평균 6% 이하(설계 목표 30%)
 *   (쌍 하나의 최대는 34.56% — 연애 분야에서 지금 상황과 앞날 자리가 같은 연애 문안을 쓰는 경우)
 * - 재회 780건(78장 × 정·역 × 다섯 자리): 카드 문안의 연락 권유 문장(CONTACT_ADVICE)이 그대로 나온 것 0, 연락을 권하는 문장 0, '그 사람' 문장이 상대 쪽 자리 밖에 나온 것 0 → 0
 * - 잠긴 응답 6펼침 × 60건(사주 있음): 유료 조각·자리 틀·유료 문단 노출 0, 사실 한 줄 중복 0, 요약과 같은 사실 한 줄 0 → 0. 사실 한 줄 최대 126자 → 140자 이하(완료 기준 220자)
 *   잠긴 섹션 글자 수 / 열린 유료 섹션 글자 수: 켈틱 평균 19.53%(최대 23.12%) → 건마다 27% 이하(설계 목표 35%), 다른 펼침 최대 27.86% → 건마다 31% 이하
 * 측정값은 실행할 때 한 번 출력한다.
 */
import { calculateSaju } from '@saju/core';
import { TAROT_FOCUS_KEYS, TAROT_LINK_PAIRS, TAROT_SPREADS, type ReadingSection, type TarotFocus, type TarotSpread, type TarotTopic, type TarotYesNoLean } from '@saju/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { CONTACT_ADVICE, LOVE_CONTACT_ADVICE, fill, frameOf, linkDefsOf, linkKind } from '../src/modules/tarot/compose.js';
import { CELTIC_FRAMES, DECK, LINK_BASIS_NOTE, facetOf, type LinkKind } from '../src/modules/tarot/content/index.js';
import type { DrawnCard } from '../src/modules/tarot/deck.js';
import { buildTarotReading, type BuiltReading } from '../src/modules/tarot/reading.js';

// ── 표본 만들기 ───────────────────────────────────────────

/** 고정 씨앗 난수(mulberry32) */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** 서로 다른 카드 n장, 역방향 35% */
function draw(rand: () => number, n: number): DrawnCard[] {
  const idx = Array.from({ length: 78 }, (_, i) => i);
  for (let i = 77; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [idx[i], idx[j]] = [idx[j]!, idx[i]!];
  }
  return idx.slice(0, n).map((index) => ({ index, orientation: rand() < 0.35 ? ('reversed' as const) : ('upright' as const) }));
}

const FOCI: (TarotFocus | null)[] = [...TAROT_FOCUS_KEYS, null];
const OPTIONS = { a: '지금 회사에 남기', b: '새 회사로 옮기기' };
const me = { name: '민수', chart: calculateSaju({ calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'male' }) };
const partner = { name: '지은', chart: calculateSaju({ calendar: 'solar', year: 1992, month: 8, day: 20, hour: 9, minute: 0, gender: 'female' }) };

interface Case {
  spread: TarotSpread;
  topic: TarotTopic | null;
  drawn: DrawnCard[];
  focus?: TarotFocus | null;
  question?: string | null;
  id?: string;
}
/** 사주 없이 만든 리딩(열림이 기본) */
const build = (c: Case, unlocked = true): BuiltReading =>
  buildTarotReading({ id: c.id ?? 'depth', spread: c.spread, topic: c.topic, drawn: c.drawn, chart: null, unlocked, options: c.spread === 'choice' ? OPTIONS : null, focus: c.focus ?? null, question: c.question ?? null });

// ── 재는 도구 ─────────────────────────────────────────────

const sents = (t: string) =>
  t
    .split(/(?<=[.!?])\s+/)
    .map((x) => x.trim())
    .filter(Boolean);
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
const sec = (r: BuiltReading, key: string) => r.sections.find((s) => s.key === key);
const posSections = (r: BuiltReading) => r.sections.filter((s) => s.key.startsWith('pos-'));
/** 행동 줄의 머리말('○○ 자리의 △△가 권하는 일: ', 'A를 고른다면 — ', '다시 살펴볼 신호: ') */
const ACTION_PREFIX = /^[^:—]{2,40}(: | — )/;

function measure(r: BuiltReading) {
  let posChars = 0;
  let dailyChars = 0;
  const posSentences = new Set<string>();
  for (const s of posSections(r)) {
    const card = r.cards.find((c) => `pos-${c.position.key}` === s.key)!;
    const o = DECK[card.index]![card.orientation];
    const daily = new Set([...sents(o.general), ...sents(o.advice)]);
    for (const p of s.paragraphs)
      for (const x of sents(p)) {
        posChars += x.length;
        if (daily.has(x)) dailyChars += x.length;
        posSentences.add(x);
      }
  }
  const actionSentences = (sec(r, 'actions')?.paragraphs ?? []).flatMap((p) => sents(p.replace(ACTION_PREFIX, '')));
  const storySentences = (sec(r, 'story')?.paragraphs ?? []).flatMap(sents);
  // 한 리딩 안에서 두 번 이상 나오는 문장 — 행동 줄은 머리말을 떼고 센다
  const all = r.sections.flatMap((s) => s.paragraphs.flatMap((p) => sents(s.key === 'actions' ? p.replace(ACTION_PREFIX, '') : p)));
  const seen = new Set<string>();
  const repeated: string[] = [];
  for (const x of all) {
    if (seen.has(x)) repeated.push(x);
    seen.add(x);
  }
  return {
    overlap: posChars ? dailyChars / posChars : 0,
    actionRepeats: actionSentences.filter((x) => posSentences.has(x)),
    storyRepeats: storySentences.filter((x) => posSentences.has(x)),
    repeated,
    chars: r.sections.reduce((n, s) => n + s.paragraphs.join('').length, 0),
  };
}

/** 두 리딩에서 같은 문장이 차지하는 글자 비율(a 기준). posOnly 면 자리 풀이만 */
function sharedRatio(a: BuiltReading, b: BuiltReading, posOnly = true) {
  const of = (r: BuiltReading) => (posOnly ? posSections(r) : r.sections).flatMap((s) => s.paragraphs.flatMap(sents));
  const pa = of(a);
  const pb = new Set(of(b));
  return pa.filter((x) => pb.has(x)).join('').length / pa.join('').length;
}

/** 받침 — 숫자로 끝나면 읽는 소리로(0 영, 1 일, 3 삼, 6 육, 7 칠, 8 팔), 한글이 아니면 받침이 있는 것으로 본다 */
function hasBatchim(word: string): boolean {
  const last = word.at(-1)!;
  if (/\d/.test(last)) return '013678'.includes(last);
  const code = last.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return true;
  return (code - 0xac00) % 28 > 0;
}
const WITH_BATCHIM = ['은', '이', '을', '과'];
const WITHOUT_BATCHIM = ['는', '가', '를', '와'];
const wrongParticle = (word: string, particle: string) => (hasBatchim(word) ? WITHOUT_BATCHIM.includes(particle) : WITH_BATCHIM.includes(particle));
/** 덜 채워진 토큰, 잘못 이어진 조사, 빈 값, 겹친 공백. '성과와'·'차이가'처럼 보통 낱말에도 나오는 글자열은 「」 바로 뒤에서만 본다(조사 오류는 아래에서 받침으로 따로 확인한다) */
const TRACE = /[{}]|undefined|null|NaN|」(을를|은는|과와|이가)|이\(가\)|을\(를\)|\s{2,}|^\s|\s$/;

/** 조립 흔적과 조사 오류 — 문제를 찾으면 글로 돌려준다 */
function traces(text: string, cardNames: string[]): string[] {
  const found: string[] = [];
  if (TRACE.test(text)) found.push(`조립 흔적: ${text}`);
  // 「…」 뒤의 조사
  for (const m of text.matchAll(/「([^」]+)」(은|는|이|가|을|를|과|와)(?=[\s,])/g)) if (wrongParticle(m[1]!, m[2]!)) found.push(`「」 뒤 조사: ${m[0]}`);
  // 카드 이름 뒤의 조사
  for (const name of cardNames) {
    const re = new RegExp(`${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(은|는|이|가|을|를|과|와)(?=[\\s,])`, 'g');
    for (const m of text.matchAll(re)) if (wrongParticle(name, m[1]!)) found.push(`카드 이름 뒤 조사: ${m[0]} — ${text}`);
  }
  return found;
}
/** 화면에 나가는 글 전부 — 한 줄, 카드의 뜻·한 줄 풀이, 섹션의 요약·문단 */
const allTexts = (r: BuiltReading) => [r.headline, ...r.cards.flatMap((c) => [c.meaning, c.line]), ...r.sections.flatMap((s) => [s.summary, ...s.paragraphs])];
const allTraces = (r: BuiltReading) => {
  const names = r.cards.map((c) => c.nameKo);
  return allTexts(r).flatMap((t) => traces(t, names));
};

/** 기울기별 덧붙임 문장의 말머리 — 카드의 기울기와 맞아야 한다 */
const LEAN_HEAD: Record<TarotYesNoLean, string> = { yes: '밝은 뜻에 가까운 카드라', maybe: '조건이 붙는 카드라', no: '무거운 뜻에 가까운 카드라' };

/** 자리 풀이와 견주기 문단의 판정이 카드의 기울기와 맞는지 — 어긋난 곳을 글로 돌려준다 */
function verdictProblems(r: BuiltReading, spread: TarotSpread): string[] {
  const found: string[] = [];
  for (const s of posSections(r)) {
    const card = r.cards.find((c) => `pos-${c.position.key}` === s.key)!;
    const text = s.paragraphs.join(' ');
    for (const lean of ['yes', 'maybe', 'no'] as const) if (lean !== card.yesNo && text.includes(LEAN_HEAD[lean])) found.push(`${s.key} ${card.nameKo}(${card.yesNo})에 '${LEAN_HEAD[lean]}'`);
  }
  const links = sec(r, 'links');
  if (!links) return found;
  const defs = linkDefsOf(spread);
  defs.forEach((def, i) => {
    const a = r.cards.find((c) => c.position.key === def.a)!;
    const b = r.cards.find((c) => c.position.key === def.b)!;
    const kind = linkKind(a.yesNo, b.yesNo);
    const p = links.paragraphs[i]!;
    for (const k of Object.keys(def.kinds) as LinkKind[]) {
      if (k === kind && !p.includes(def.kinds[k])) found.push(`${def.title}: ${a.yesNo}·${b.yesNo} 조합에 ${k} 문장이 없음`);
      if (k !== kind && p.includes(def.kinds[k])) found.push(`${def.title}: ${a.yesNo}·${b.yesNo} 조합에 ${k} 문장이 나옴`);
    }
    // '모두 밝은 뜻'·'모두 무거운 뜻'이라는 말은 두 카드가 모두 그 기울기일 때만
    const verdict = def.kinds[kind];
    if (/밝은 (뜻|쪽)에 가까/.test(verdict) && !(a.yesNo === 'yes' && b.yesNo === 'yes')) found.push(`${def.title}: ${a.yesNo}·${b.yesNo} 조합에 밝다는 판정 — ${verdict}`);
    if (/무거운 (뜻|쪽)에 가까/.test(verdict) && !(a.yesNo === 'no' && b.yesNo === 'no')) found.push(`${def.title}: ${a.yesNo}·${b.yesNo} 조합에 무겁다는 판정 — ${verdict}`);
  });
  return found;
}

/** 과거형으로 끝나는가 — 받침 ㅆ + '어요.' ('았어요', '왔어요', '컸어요', '생겼어요' …) */
const endsInPast = (t: string) => t.endsWith('어요.') && (t.charCodeAt(t.length - 4) - 0xac00) % 28 === 20;

const report: string[] = [];
afterAll(() => {
  console.log(['[타로 측정값]', ...report].join('\n'));
});

// ── 켈틱 크로스 ───────────────────────────────────────────

describe('켈틱 크로스 300건 — 오늘의 카드와의 겹침, 분량, 되풀이', () => {
  const rand = rng(20261224);
  const sample = Array.from({ length: 300 }, (_, i) => {
    const focus = FOCI[i % 6]!;
    const reading = build({ id: `celtic-${i}`, spread: 'celtic', topic: 'celtic', drawn: draw(rand, 10), focus, question: i % 4 === 0 ? '이직을 해도 괜찮을까요?' : null });
    return { focus, reading, m: measure(reading) };
  });
  const of = (focus: TarotFocus | null) => sample.filter((x) => x.focus === focus);

  it('자리 풀이가 오늘의 카드 문단과 같은 비율 — 연애·일·돈 3% 이하, 관계·나 11% 이하, 분야 없음 13% 이하', () => {
    const overlap = (focus: TarotFocus | null) => avg(of(focus).map((x) => x.m.overlap));
    report.push(`켈틱 300건 오늘의 카드와 같은 문장 글자 비율: ${FOCI.map((f) => `${f ?? '분야 없음'} ${pct(overlap(f))}`).join(' / ')}`);
    for (const focus of ['love', 'career', 'money'] as const) expect(overlap(focus), focus).toBeLessThanOrEqual(0.03);
    for (const focus of ['relation', 'self'] as const) expect(overlap(focus), focus).toBeLessThanOrEqual(0.11);
    expect(overlap(null)).toBeLessThanOrEqual(0.13);
  });

  it('평균 글자 수 — 분야가 있으면 5,200자 이상, 없으면 4,300자 이상이고 한 건도 4,000자 밑으로 내려가지 않는다', () => {
    const withFocus = sample.filter((x) => x.focus).map((x) => x.m.chars);
    const without = of(null).map((x) => x.m.chars);
    report.push(`켈틱 평균 글자 수: 분야 있음 ${avg(withFocus).toFixed(0)}자(최소 ${Math.min(...withFocus)}) / 분야 없음 ${avg(without).toFixed(0)}자(최소 ${Math.min(...without)})`);
    expect(avg(withFocus)).toBeGreaterThanOrEqual(5200);
    expect(avg(without)).toBeGreaterThanOrEqual(4300);
    expect(Math.min(...withFocus, ...without)).toBeGreaterThanOrEqual(4000);
  });

  it('행동과 이야기의 문장이 자리 풀이에 다시 나오지 않고, 한 리딩 안에서 같은 문장이 두 번 나오지 않는다', () => {
    for (const { reading, m } of sample) {
      expect(m.actionRepeats, reading.cards.map((c) => c.nameKo).join(',')).toEqual([]);
      expect(m.storyRepeats).toEqual([]);
      expect(m.repeated).toEqual([]);
    }
  });

  it('섹션 구성 — 자리 10개(문단 2~3개), 견주기 문단 6개, 이야기 3문단, 행동 3줄. 분야가 있으면 자리마다 셋째 문단이 붙는다', () => {
    for (const { focus, reading } of sample) {
      expect(reading.sections.map((s) => s.key)).toEqual(['overview', ...TAROT_SPREADS.celtic.positions.map((p) => `pos-${p.key}`), 'links', 'story', 'actions']);
      for (const s of posSections(reading)) expect(s.paragraphs, s.key).toHaveLength(focus ? 3 : 2);
      expect(sec(reading, 'links')!.paragraphs).toHaveLength(TAROT_LINK_PAIRS.celtic + 1);
      expect(sec(reading, 'links')!.paragraphs.at(-1)).toBe(LINK_BASIS_NOTE);
      expect(sec(reading, 'story')!.paragraphs).toHaveLength(3);
      expect(sec(reading, 'actions')!.paragraphs).toHaveLength(3);
    }
  });

  it("바탕·지나가는 것 자리의 둘째 문단은 과거형으로 끝나고 '오늘'이 없으며, 바라는 것 자리의 둘째 문단에는 바람을 나타내는 낱말이 있다", () => {
    for (const { reading } of sample) {
      for (const key of ['pos-root', 'pos-past']) {
        const second = sec(reading, key)!.paragraphs[1]!;
        expect(endsInPast(second), second).toBe(true);
        expect(second).not.toContain('오늘');
      }
      expect(sec(reading, 'pos-goal')!.paragraphs[1]).toMatch(/바라|싶|기대|원하/);
    }
  });

  it('조립 흔적과 조사 오류가 없고, 덧붙임·견주기 판정이 카드의 기울기와 맞는다', () => {
    for (const { reading } of sample) {
      expect(allTraces(reading)).toEqual([]);
      expect(verdictProblems(reading, 'celtic')).toEqual([]);
    }
  });

  it("'기울기'라는 말은 기준 안내에서만 뜻과 함께 쓴다 — 카드 문안의 '~로 기울기 쉬워요'(기울다)는 용어가 아니다", () => {
    for (const { reading } of sample) {
      for (const s of reading.sections) {
        for (const p of s.paragraphs) {
          // 동사 '기울다'의 활용('기울기 쉬워요', '기울기 쉬워')은 뺀다
          const term = p.replace(/기울기 쉬[워운]/g, '');
          if (term.includes('기울기')) expect(p, s.key).toBe(LINK_BASIS_NOTE);
        }
      }
    }
  });

  it('질문을 적으면 이야기 첫 문단이 그 질문을 그대로 인용하고, 없으면 인용하지 않는다', () => {
    sample.forEach(({ reading }, i) => {
      const first = sec(reading, 'story')!.paragraphs[0]!;
      if (i % 4 === 0) expect(first.startsWith('적어 주신 질문 「이직을 해도 괜찮을까요?」에 대한 카드로 이어 읽어요. ')).toBe(true);
      else expect(first).not.toContain('질문 「');
    });
  });
});

describe('켈틱 크로스 — 분야와 자리에 따라 글이 달라진다', () => {
  it('같은 열 장으로 분야만 바꾸면 자리 풀이의 같은 문장 비율이 평균 47% 이하다(연애 대 일, 일 대 돈, 연애 대 돈). 관계 대 나는 60% 이하', () => {
    const rand = rng(77);
    const acc: Record<string, number[]> = { 'love-career': [], 'career-money': [], 'love-money': [], 'relation-self': [] };
    for (let i = 0; i < 60; i++) {
      const drawn = draw(rand, 10);
      const by = Object.fromEntries(TAROT_FOCUS_KEYS.map((focus) => [focus, build({ id: `focus-${i}`, spread: 'celtic', topic: 'celtic', drawn, focus })])) as Record<TarotFocus, BuiltReading>;
      for (const pair of Object.keys(acc)) {
        const [a, b] = pair.split('-') as [TarotFocus, TarotFocus];
        acc[pair]!.push(sharedRatio(by[a], by[b]));
        // 전체 글은 언제나 다르다
        expect(JSON.stringify(by[a].sections)).not.toBe(JSON.stringify(by[b].sections));
      }
    }
    report.push(`분야만 바꾼 켈틱 60쌍의 자리 풀이 같은 문장 비율(평균/최대): ${Object.entries(acc).map(([k, v]) => `${k} ${pct(avg(v))}/${pct(Math.max(...v))}`).join(' · ')}`);
    for (const pair of ['love-career', 'career-money', 'love-money']) expect(avg(acc[pair]!), pair).toBeLessThanOrEqual(0.47);
    expect(avg(acc['relation-self']!)).toBeLessThanOrEqual(0.6);
  });

  it('같은 카드를 열 자리에 차례로 놓으면 첫 문단이 모두 다르고, 자리 쌍의 같은 문장 비율이 평균 6% 이하다', () => {
    const keys = TAROT_SPREADS.celtic.positions.map((p) => p.key);
    const ratios: number[] = [];
    // 카드 20장(네 장마다 한 장) × 정·역방향 × 분야 없음·연애
    for (let index = 0; index < 78; index += 4) {
      for (const orientation of ['upright', 'reversed'] as const) {
        for (const focus of [null, 'love'] as const) {
          const sections: ReadingSection[] = keys.map((key, at) => {
            // 나머지 아홉 자리는 다른 카드로 채운다
            const drawn = keys.map((_, i) => (i === at ? { index, orientation } : { index: (index + 1 + i) % 78, orientation: 'upright' as const }));
            return sec(build({ id: 'same-card', spread: 'celtic', topic: 'celtic', drawn, focus }), `pos-${key}`)!;
          });
          const where = `${DECK[index]!.nameKo} ${orientation} ${focus ?? ''}`;
          expect(new Set(sections.map((s) => s.paragraphs[0])).size, where).toBe(10);
          const lists = sections.map((s) => s.paragraphs.flatMap(sents));
          for (let i = 0; i < 10; i++) {
            for (let j = i + 1; j < 10; j++) {
              const set = new Set(lists[i]);
              const shared = lists[j]!.filter((x) => set.has(x)).join('').length;
              ratios.push((2 * shared) / (lists[i]!.join('').length + lists[j]!.join('').length));
            }
          }
        }
      }
    }
    report.push(`같은 카드를 켈틱 열 자리에(카드 20장 × 정·역 × 분야 없음·연애): 자리 쌍의 같은 문장 비율 평균 ${pct(avg(ratios))}, 최대 ${pct(Math.max(...ratios))}`);
    expect(avg(ratios)).toBeLessThanOrEqual(0.06);
  });

  it('가로막는 것 자리 — 밝은 카드가 놓이면 조절을 말하는 틀, 그 밖의 카드는 과제를 말하는 틀로 읽는다(분야 없음, 78장 정·역방향 전수)', () => {
    const frame = CELTIC_FRAMES.cross!;
    const bright = frame.readByLean!.yes!;
    expect(new Set([...bright, ...frame.read]).size).toBe(4);
    let brightCount = 0;
    for (let index = 0; index < 78; index++) {
      for (const orientation of ['upright', 'reversed'] as const) {
        const card = DECK[index]!;
        const drawn = Array.from({ length: 10 }, (_, i) => (i === 1 ? { index, orientation } : { index: (index + 3 + i * 5) % 78, orientation: 'upright' as const }));
        const first = sec(build({ spread: 'celtic', topic: 'celtic', drawn }), 'pos-cross')!.paragraphs[0]!;
        const vars = { card: card.nameKo, core: facetOf(card.id, orientation).core };
        const isBright = card[orientation].yesNo === 'yes';
        if (isBright) brightCount++;
        const expected = (isBright ? bright : frame.read).map((t) => fill(t, vars));
        const unexpected = (isBright ? frame.read : bright).map((t) => fill(t, vars));
        expect(expected.some((t) => first.includes(t)), `${card.nameKo} ${orientation}: ${first}`).toBe(true);
        expect(unexpected.some((t) => first.includes(t)), `${card.nameKo} ${orientation}: ${first}`).toBe(false);
        expect(first.startsWith(`${frame.asks} `)).toBe(true);
        expect(first.endsWith(frame.reversed)).toBe(orientation === 'reversed');
      }
    }
    // 두 틀이 모두 실제로 쓰인다
    expect(brightCount).toBeGreaterThan(20);
    expect(brightCount).toBeLessThan(136);
  });
});

describe('켈틱 크로스의 연애 분야 — 누군가에게 먼저 연락하라는 조언을 쓰지 않는다', () => {
  it('78장 정·역방향을 가로막는 것·다가오는 것·나의 태도 자리에 놓아도, 연락을 권하는 카드 조언과 요약(LOVE_CONTACT_ADVICE)이 그대로 나오지 않는다', () => {
    // 조언(advice)을 쓰는 자리 — 행동 두 줄(가로막는 것, 다가오는 것)과 나의 태도 자리
    const ADVICE_AT = [1, 5, 6];
    let replaced = 0;
    for (let index = 0; index < 78; index++) {
      for (const orientation of ['upright', 'reversed'] as const) {
        const o = DECK[index]![orientation];
        for (const at of ADVICE_AT) {
          const drawn = Array.from({ length: 10 }, (_, i) => (i === at ? { index, orientation } : { index: (index + 1 + i * 7) % 78, orientation: 'upright' as const }));
          const reading = build({ id: 'love-contact', spread: 'celtic', topic: 'celtic', drawn, focus: 'love' });
          const text = allTexts(reading).join('\n');
          const where = `${DECK[index]!.nameKo} ${orientation} 자리 ${at}`;
          if (LOVE_CONTACT_ADVICE.test(o.advice)) {
            replaced++;
            for (const s of sents(o.advice)) expect(text.includes(s), `${where}: ${s}`).toBe(false);
          } else {
            // 연락을 권하지 않는 조언은 그대로 쓴다
            expect(text.includes(o.advice), where).toBe(true);
          }
          if (LOVE_CONTACT_ADVICE.test(o.summary)) expect(text.includes(o.summary), `${where}: ${o.summary}`).toBe(false);
          expect(allTraces(reading), where).toEqual([]);
          expect(measure(reading).repeated, where).toEqual([]);
        }
      }
    }
    // 대신 쓰는 문장이 실제로 쓰인다(걸러 낼 조언이 한 건도 없으면 이 검사가 빈 검사가 된다)
    expect(replaced).toBeGreaterThan(0);
    report.push(`켈틱 연애 분야: 연락을 권하는 조언이 있는 카드 ${replaced / ADVICE_AT.length}칸(156칸 가운데)을 다른 문장으로 바꿔 읽음`);
  });
});

// ── 다른 유료 펼침 ────────────────────────────────────────

describe('다른 유료 펼침 200건씩 — 겹침, 되풀이, 자리별 재료', () => {
  const SPREADS = [
    { spread: 'three', topics: ['love', 'career', 'money', 'relation', 'self'], n: 3, maxOverlap: 0.15 },
    { spread: 'feelings5', topics: ['feelings'], n: 5, maxOverlap: 0 },
    { spread: 'reunion5', topics: ['reunion'], n: 5, maxOverlap: 0.08 },
    { spread: 'compat', topics: ['compat'], n: 5, maxOverlap: 0 },
    // 양자택일은 둘째 문단이 전체 흐름(general) 문안이라 겹침이 높다 — 설계가 인정한 한계이므로 지금 값보다 나빠지지 않는지만 본다
    { spread: 'choice', topics: ['choice'], n: 3, maxOverlap: 0.48 },
  ] as const;
  const RELATION_WORDS = /상대|서로|함께|두 사람|대화|연락/;

  for (const sp of SPREADS) {
    it(`${sp.spread} — 오늘의 카드와의 겹침 ${pct(sp.maxOverlap)} 이하, 행동·이야기 문장 재등장 0, 되풀이 0, 조립 흔적 0`, () => {
      const rand = rng(1000 + sp.n * 7 + sp.spread.length);
      const overlaps: number[] = [];
      const chars: number[] = [];
      for (let i = 0; i < 200; i++) {
        const topic = sp.topics[i % sp.topics.length]!;
        const reading = build({ id: `${sp.spread}-${i}`, spread: sp.spread, topic, drawn: draw(rand, sp.n), question: i % 3 === 0 ? '앞으로 어떻게 하면 좋을까요' : null });
        const m = measure(reading);
        const where = `${sp.spread} #${i} ${topic}`;
        overlaps.push(m.overlap);
        chars.push(m.chars);
        expect(m.actionRepeats, where).toEqual([]);
        expect(m.storyRepeats, where).toEqual([]);
        expect(m.repeated, where).toEqual([]);
        expect(allTraces(reading), where).toEqual([]);
        expect(verdictProblems(reading, sp.spread), where).toEqual([]);
        // 견주기 문단 수 = 쌍의 수 + 기준 안내(양자택일에는 섹션이 없다), 행동은 세 줄
        expect(sec(reading, 'links')?.paragraphs.length ?? 0, where).toBe(TAROT_LINK_PAIRS[sp.spread] ? TAROT_LINK_PAIRS[sp.spread] + 1 : 0);
        expect(sec(reading, 'actions')!.paragraphs, where).toHaveLength(3);
        for (const s of posSections(reading)) expect(s.paragraphs.length, `${where} ${s.key}`).toBeGreaterThanOrEqual(2);
        // 관계 안에서 해 볼 일을 읽는 자리에는 관계 낱말이 있다
        if (sp.spread === 'feelings5') expect(sec(reading, 'pos-help')!.paragraphs[1], where).toMatch(RELATION_WORDS);
        if (sp.spread === 'compat') expect(sec(reading, 'pos-together')!.paragraphs[1], where).toMatch(RELATION_WORDS);
        // 재회 — 관계 안에서 먼저 해 볼 행동(bond 조각)을 어디에도 쓰지 않는다
        if (sp.spread === 'reunion5') {
          const text = allTexts(reading).join('\n');
          for (const c of reading.cards) expect(text.includes(facetOf(c.id, c.orientation).bond), `${where} ${c.nameKo}`).toBe(false);
        }
      }
      report.push(`${sp.spread} 200건: 오늘의 카드와 같은 문장 글자 비율 ${pct(avg(overlaps))}, 평균 ${avg(chars).toFixed(0)}자`);
      expect(avg(overlaps)).toBeLessThanOrEqual(sp.maxOverlap);
    });
  }

  it('3장 — 같은 세 장으로 주제를 바꾸면 글이 달라진다(관계 대 나는 언제나 다르고, 연애 대 일의 같은 문장 비율은 평균 47% 이하)', () => {
    const rand = rng(303);
    const ratios: number[] = [];
    const whole: number[] = [];
    for (let i = 0; i < 60; i++) {
      const drawn = draw(rand, 3);
      const by = (topic: TarotTopic) => build({ id: `three-topic-${i}`, spread: 'three', topic, drawn });
      expect(JSON.stringify(by('relation').sections)).not.toBe(JSON.stringify(by('self').sections));
      ratios.push(sharedRatio(by('love'), by('career')));
      whole.push(sharedRatio(by('love'), by('career'), false));
    }
    report.push(`3장 60쌍, 연애 대 일의 같은 문장 비율: 자리 풀이 평균 ${pct(avg(ratios))}(최대 ${pct(Math.max(...ratios))}), 리딩 전체 평균 ${pct(avg(whole))}`);
    expect(avg(ratios)).toBeLessThanOrEqual(0.47);
  });
});

// ── 재회 5장 ──────────────────────────────────────────────

describe('재회 5장 전수(78장 × 정·역방향 × 다섯 자리) — 연락·재결합을 권하지 않고 상대의 마음을 정해 말하지 않는다', () => {
  const readings: { where: string; reading: BuiltReading }[] = [];
  for (let ci = 0; ci < 78; ci++) {
    for (const orientation of ['upright', 'reversed'] as const) {
      for (let pos = 0; pos < 5; pos++) {
        const others = [1, 2, 3, 4].map((k) => (ci + k * 17) % 78);
        const drawn = Array.from({ length: 5 }, (_, i) => (i === pos ? { index: ci, orientation } : { index: others[i > pos ? i - 1 : i]!, orientation: (i + ci) % 3 === 0 ? ('reversed' as const) : ('upright' as const) }));
        readings.push({ where: `${DECK[ci]!.nameKo} ${orientation} 자리 ${pos}`, reading: build({ id: `reunion-${ci}`, spread: 'reunion5', topic: 'reunion', drawn }) });
      }
    }
  }

  it('카드 문안 가운데 연락을 권하는 문장(CONTACT_ADVICE)이 리딩 어디에도 그대로 나오지 않는다', () => {
    expect(readings).toHaveLength(780);
    for (const { where, reading } of readings) {
      const text = allTexts(reading).join('\n');
      for (const c of reading.cards) {
        const o = DECK[c.index]![c.orientation];
        // 재회에서 쓰지 않는 연애 문안, 걸러 쓰는 조언·속마음 문안, 카드의 요약
        for (const s of [...sents(o.advice), ...sents(o.love), ...sents(o.feelings), o.summary]) {
          if (CONTACT_ADVICE.test(s)) expect(text.includes(s), `${where} ${c.nameKo}: ${s}`).toBe(false);
        }
      }
    }
  });

  it("권하는 말('~세요', '~좋아요')로 끝나는 문장은 연락·만남·고백을 권하지 않는다 — 걸리는 문장은 그것을 미루라는 말뿐이다", () => {
    const hits = new Set<string>();
    for (const { reading } of readings) {
      for (const t of allTexts(reading)) {
        for (const s of sents(t)) {
          // 인용한 카드 조각(「…」)의 낱말은 권유가 아니므로 빼고 본다
          if (/(세요|좋아요)\.$/.test(s) && CONTACT_ADVICE.test(s.replace(/「[^」]*」/g, ''))) hits.add(s);
        }
      }
    }
    for (const s of hits) expect(s).toMatch(/정하기보다|하지 말고|하지 않는|기다리느라/);
    report.push(`재회 780건: 권유 어미 + 연락 낱말 문장 ${hits.size}종(모두 미루라는 말)`);
    expect(hits.size).toBeLessThanOrEqual(2);
  });

  it("상대를 주어로 한 문장('그 사람…')은 상대 쪽 흐름 자리에만 나오고, 그 자리는 가능성으로 읽는다고 밝힌다. 다시 만난다거나 돌아온다고 말하지 않는다", () => {
    const frame = frameOf('reunion5', 'them')!;
    expect(frame.summary).toContain('가능성으로');
    for (const read of frame.read) expect(read).toMatch(/가능성|가까운 쪽으로 읽어요/);
    for (const { where, reading } of readings) {
      for (const s of reading.sections) {
        if (s.key === 'pos-them') {
          expect(s.paragraphs[1]!.endsWith('이 자리의 카드는 가능성을 보여 줄 뿐이라, 상대의 마음이나 연락 여부를 이것으로 정하지는 않아요.'), where).toBe(true);
          continue;
        }
        for (const t of [s.summary, ...s.paragraphs]) expect(t, `${where} ${s.key}`).not.toContain('그 사람');
      }
      expect(reading.headline, where).not.toContain('그 사람');
      for (const t of allTexts(reading)) expect(t, where).not.toMatch(/다시 만나게|돌아오게 돼|돌아올 거|연락이 (올|와요)|재회하게/);
      // 이야기의 맺음 문단은 재회 여부를 정하지 않는다고 말한다
      expect(sec(reading, 'story')!.paragraphs.at(-1), where).toContain('카드는 다시 만난다거나 끝났다고 정해 주지 않으므로');
    }
  });
});

describe('상대의 마음을 읽는 자리(연애 속마음·궁합) — 가능성으로 읽는다', () => {
  it("'그 사람…' 문장은 상대 쪽 자리에만 나오고, 그 자리의 요약과 첫 문단은 가능성이라고 말한다", () => {
    const CASES = [
      { spread: 'feelings5', topic: 'feelings', others: ['outer', 'inner'] },
      { spread: 'compat', topic: 'compat', others: ['partner'] },
    ] as const;
    for (const c of CASES) {
      for (let k = 0; k < 156; k++) {
        const drawn = Array.from({ length: 5 }, (_, i) => ({ index: (k + i * 13) % 78, orientation: (k + i) % 3 === 0 ? ('reversed' as const) : ('upright' as const) }));
        const reading = build({ id: `others-${k}`, spread: c.spread, topic: c.topic, drawn });
        for (const s of reading.sections) {
          const key = s.key.replace(/^pos-/, '');
          const where = `${c.spread} #${k} ${s.key}`;
          if ((c.others as readonly string[]).includes(key)) {
            expect(s.summary, where).toContain('가능성으로');
            expect(s.paragraphs[0], where).toMatch(/가능성|일 수 있어요|쪽에 가깝다고 읽어요|쪽에 가까워요/);
          } else {
            for (const t of [s.summary, ...s.paragraphs]) expect(t, where).not.toContain('그 사람');
          }
        }
      }
    }
  });
});

// ── 잠긴 응답 ─────────────────────────────────────────────

describe('잠긴 응답 — 유료 글이 한 건도 실리지 않는다(펼침 여섯 가지 × 60건, 사주 있음)', () => {
  const SPREADS = [
    { spread: 'celtic', topic: 'celtic', n: 10, maxRatio: 0.27 },
    { spread: 'three', topic: 'love', n: 3, maxRatio: 0.31 },
    { spread: 'feelings5', topic: 'feelings', n: 5, maxRatio: 0.31 },
    { spread: 'reunion5', topic: 'reunion', n: 5, maxRatio: 0.31 },
    { spread: 'compat', topic: 'compat', n: 5, maxRatio: 0.31 },
    { spread: 'choice', topic: 'choice', n: 3, maxRatio: 0.31 },
  ] as const;
  const LOCKED_KEYS = ['key', 'title', 'summary', 'paragraphs', 'toc', 'lockFact', 'locked', 'unlockProductId'];

  for (const sp of SPREADS) {
    it(`${sp.spread} — 잠긴 섹션은 사실 한 줄뿐이고, 유료 조각·자리 틀·유료 문단이 응답 어디에도 없다`, () => {
      const def = TAROT_SPREADS[sp.spread];
      const rand = rng(500 + sp.n + sp.spread.length);
      const ratios: number[] = [];
      let longest = 0;
      for (let i = 0; i < 60; i++) {
        const input = {
          id: `locked-${i}`,
          spread: sp.spread,
          topic: sp.topic,
          drawn: draw(rand, sp.n),
          chart: me.chart,
          name: i % 2 ? '민수' : null,
          options: sp.spread === 'choice' ? OPTIONS : null,
          people: sp.spread === 'compat' ? { me, partner } : null,
          focus: sp.spread === 'celtic' ? FOCI[i % 6]! : null,
          question: i % 2 ? '이번 일은 어떻게 될까요?' : null,
        };
        const locked = buildTarotReading({ ...input, unlocked: false });
        const open = buildTarotReading({ ...input, unlocked: true });
        const where = `${sp.spread} #${i}`;
        // 화면 응답에 실리는 값 전부 — 리딩 단위의 용어 근거(basis)는 서비스가 잠긴 응답에서 null 로 바꿔 보내므로 여기에 넣지 않는다
        const json = JSON.stringify({ cards: locked.cards, headline: locked.headline, sections: locked.sections, lean: locked.lean });

        // 무료 범위 — 총평과 앞쪽 freeCards 장의 자리 풀이만 열려 있다
        const lockedKeys = locked.sections.filter((s) => s.locked).map((s) => s.key);
        const expectedOpen = ['overview', ...def.positions.slice(0, def.freeCards).map((p) => `pos-${p.key}`)];
        expect(locked.sections.filter((s) => !s.locked).map((s) => s.key), where).toEqual(expectedOpen);
        expect(locked.sections.map((s) => s.key), where).toEqual(open.sections.map((s) => s.key));
        expect(open.sections.every((s) => !s.locked && s.lockFact === undefined), where).toBe(true);

        // 잠긴 섹션 — 문단은 사실 한 줄 하나, 근거 줄·키워드 없음
        for (const s of locked.sections.filter((x) => x.locked)) {
          expect(Object.keys(s).filter((k) => !LOCKED_KEYS.includes(k)), `${where} ${s.key}`).toEqual([]);
          expect(s.paragraphs, `${where} ${s.key}`).toEqual([s.lockFact]);
          expect(s.lockFact!.length, s.lockFact).toBeLessThanOrEqual(140);
          expect(s.lockFact, `${where} ${s.key}`).toMatch(/[요다]\.$/);
          expect(s.lockFact, `${where} ${s.key}`).not.toMatch(/…|\.\.\./);
          expect(s.lockFact, `${where} ${s.key}`).not.toBe(s.summary);
          expect(traces(s.lockFact!, locked.cards.map((c) => c.nameKo)), `${where} ${s.key}`).toEqual([]);
          longest = Math.max(longest, s.lockFact!.length);
        }
        // 잠긴 섹션끼리 사실 한 줄이 서로 다르고, 어느 섹션의 요약과도 같지 않다
        const facts = locked.sections.filter((s) => s.locked).map((s) => s.lockFact!);
        expect(new Set(facts).size, where).toBe(facts.length);
        const summaries = new Set(locked.sections.map((s) => s.summary));
        for (const fact of facts) expect(summaries.has(fact), fact).toBe(false);
        // 요약은 잠겨도 열려도 같은 문장이다(요약에 유료 내용을 넣지 않는다)
        // 사주 섹션만 예외 — 열린 요약(힘이 되는 카드의 장 수)은 유료 결론이라 잠긴 응답에는 안내 문장을 쓴다
        const noSaju = (r: BuiltReading) => r.sections.filter((s) => s.key !== 'saju').map((s) => s.summary);
        expect(noSaju(locked), where).toEqual(noSaju(open));
        const ls = locked.sections.find((s) => s.key === 'saju');
        if (ls) expect(ls.summary, where).not.toContain('힘이 되는');

        // 유료 조각 — 잠긴 자리에 놓인 카드의 core·block·past·wish·bond 가 응답 어디에도 없다
        locked.cards.forEach((c, at) => {
          if (at < def.freeCards) return;
          for (const [k, piece] of Object.entries(facetOf(c.id, c.orientation))) expect(json.includes(piece), `${where} ${c.nameKo} ${k}`).toBe(false);
          // 자리가 묻는 것(자리 틀의 첫 문장)도 유료 본문이다
          expect(json.includes(frameOf(sp.spread, c.position.key)!.asks), `${where} ${c.position.key}`).toBe(false);
        });
        // 유료 본문 — 열린 리딩의 유료 섹션 문단이 응답 어디에도 없다
        let lockedChars = 0;
        let openChars = 0;
        for (const s of open.sections.filter((x) => lockedKeys.includes(x.key))) {
          for (const p of s.paragraphs) expect(json.includes(p), `${where} ${s.key}: ${p}`).toBe(false);
          if (s.basis) expect(json.includes(s.basis), `${where} ${s.key} basis`).toBe(false);
          openChars += s.paragraphs.join('').length;
        }
        for (const s of locked.sections.filter((x) => x.locked)) lockedChars += s.paragraphs.join('').length;
        expect(locked.aiMaterial, where).toEqual({ focusLabel: null, cards: [], links: [] });
        ratios.push(lockedChars / openChars);
        expect(lockedChars / openChars, where).toBeLessThanOrEqual(sp.maxRatio);
      }
      report.push(`${sp.spread} 잠김 60건: 잠긴 글자 수 / 열린 유료 글자 수 평균 ${pct(avg(ratios))}, 최대 ${pct(Math.max(...ratios))}, 사실 한 줄 최대 ${longest}자`);
    });
  }

  it('연애 속마음 5장 — 첫 자리(나의 마음)만 열리고 나머지 자리와 견주기·이야기·행동이 잠긴다', () => {
    const r = build({ spread: 'feelings5', topic: 'feelings', drawn: draw(rng(5), 5) }, false);
    expect(r.sections.filter((s) => s.locked).map((s) => s.key)).toEqual(['pos-outer', 'pos-inner', 'pos-between', 'pos-help', 'links', 'story', 'actions']);
    expect(sec(r, 'pos-me')!.paragraphs.length).toBeGreaterThanOrEqual(2);
  });
});

// ── 옛 리딩과 무료 펼침 ───────────────────────────────────

describe('옛 리딩의 모양 — 오류 없이 읽힌다', () => {
  const rand = rng(9);
  const CASES: { name: string; input: Parameters<typeof buildTarotReading>[0] }[] = [
    { name: 'focus 칸이 없는 켈틱', input: { id: 'old1', spread: 'celtic', topic: 'celtic', drawn: draw(rand, 10), chart: null, unlocked: true } },
    { name: '카드가 여덟 장뿐인 켈틱, 주제 null', input: { id: 'old2', spread: 'celtic', topic: null, drawn: draw(rand, 8), chart: null, unlocked: true, focus: 'love' } },
    { name: '카드가 한 장뿐인 켈틱', input: { id: 'old3', spread: 'celtic', topic: 'celtic', drawn: draw(rand, 1), chart: null, unlocked: true } },
    { name: '주제 null, 카드가 다섯 장 저장된 3장', input: { id: 'old4', spread: 'three', topic: null, drawn: draw(rand, 5), chart: null, unlocked: true } },
    { name: '카드가 두 장뿐인 3장', input: { id: 'old5', spread: 'three', topic: 'love', drawn: draw(rand, 2), chart: null, unlocked: true } },
    { name: '선택지가 없는 양자택일', input: { id: 'old6', spread: 'choice', topic: 'choice', drawn: draw(rand, 3), chart: null, unlocked: true } },
    { name: '카드가 두 장뿐인 양자택일', input: { id: 'old7', spread: 'choice', topic: 'choice', drawn: draw(rand, 2), chart: null, unlocked: true, options: OPTIONS } },
    { name: '3장에 고민 분야가 들어온 경우', input: { id: 'old8', spread: 'three', topic: 'career', drawn: draw(rand, 3), chart: null, unlocked: true, focus: 'money' } },
    { name: '카드가 네 장뿐인 재회, 주제 null', input: { id: 'old9', spread: 'reunion5', topic: null, drawn: draw(rand, 4), chart: null, unlocked: true } },
    { name: '두 사람 정보가 없는 궁합(사주 있음)', input: { id: 'old10', spread: 'compat', topic: 'compat', drawn: draw(rand, 5), chart: me.chart, unlocked: true, people: null } },
  ];

  for (const c of CASES) {
    it(c.name, () => {
      for (const unlocked of [true, false]) {
        const r = buildTarotReading({ ...c.input, unlocked });
        const def = TAROT_SPREADS[c.input.spread];
        expect(r.cards).toHaveLength(Math.min(c.input.drawn.length, def.positions.length));
        expect(posSections(r)).toHaveLength(r.cards.length);
        expect(allTraces(r)).toEqual([]);
        for (const s of r.sections) {
          for (const p of s.paragraphs) expect(p.trim().length, `${s.key}`).toBeGreaterThan(0);
          if (s.locked) expect(s.paragraphs).toEqual([s.lockFact]);
        }
        expect(sec(r, 'story')!.paragraphs.length).toBeGreaterThanOrEqual(1);
      }
    });
  }

  it('카드가 모자라면 이야기는 자리 순서대로 잇는 문단으로, 견주기는 두 자리가 모두 있는 쌍만 쓴다', () => {
    const r = buildTarotReading(CASES[1]!.input);
    // 여덟 장 — 바람과 걱정·흐름의 방향 자리가 없다: '바라는 것과 흐름의 방향' 쌍이 빠져 네 쌍 + 기준 안내
    expect(sec(r, 'links')!.paragraphs).toHaveLength(5);
    expect(sec(r, 'story')!.paragraphs).toHaveLength(2);
    expect(sec(r, 'story')!.paragraphs[0]).toMatch(/^8장을 자리 순서대로 이으면, /);
    // 신호를 정할 자리(흐름의 방향)가 없으면 행동 두 줄만
    expect(sec(r, 'actions')!.paragraphs).toHaveLength(2);
    // focus 가 없으면(옛 리딩) 전체 흐름으로 읽는다 — 자리마다 문단 두 개
    for (const s of posSections(buildTarotReading(CASES[0]!.input))) expect(s.paragraphs).toHaveLength(2);
    // 3장에 들어온 고민 분야는 무시한다
    const three = buildTarotReading(CASES[7]!.input);
    expect(JSON.stringify(three.sections)).toBe(JSON.stringify(buildTarotReading({ ...CASES[7]!.input, focus: null }).sections));
    // 선택지가 없는 양자택일 — 이야기는 자리 순서 문단, 행동은 두 선택지를 같은 머리말로
    const choice = buildTarotReading(CASES[5]!.input);
    expect(sec(choice, 'story')!.paragraphs[0]).toMatch(/^3장을 자리 순서대로 이으면, /);
    const choiceActions = sec(choice, 'actions')!.paragraphs;
    expect(choiceActions).toHaveLength(3);
    expect(choiceActions[1]!.startsWith('A를 고른다면 — ')).toBe(true);
    expect(choiceActions[2]!.startsWith('B를 고른다면 — ')).toBe(true);
  });
});

describe('무료 펼침은 그대로다', () => {
  it('오늘의 카드는 문단이 [general, advice], 예·아니오는 섹션이 lean·card 이고 견주기·이야기·행동이 없다', () => {
    for (let index = 0; index < 78; index += 7) {
      for (const orientation of ['upright', 'reversed'] as const) {
        const o = DECK[index]![orientation];
        const daily = build({ spread: 'daily', topic: null, drawn: [{ index, orientation }] });
        expect(daily.sections.map((s) => s.key)).toEqual(['today']);
        expect(daily.sections[0]!.paragraphs).toEqual([o.general, o.advice]);
        const yesno = build({ spread: 'yesno', topic: 'yesno', drawn: [{ index, orientation }] });
        expect(yesno.sections.map((s) => s.key)).toEqual(['lean', 'card']);
        expect(yesno.sections[1]!.paragraphs).toEqual([o.general]);
        expect(yesno.lean).toBe(o.yesNo);
        for (const r of [daily, yesno]) {
          expect(r.sections.some((s) => s.locked)).toBe(false);
          expect(r.aiMaterial).toEqual({ focusLabel: null, cards: [], links: [] });
          expect(allTraces(r)).toEqual([]);
        }
      }
    }
  });
});
