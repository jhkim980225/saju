/**
 * 유료 타로 펼침 문안의 형식 검사 — 카드 조각 780개(78장 × 정·역방향 × core·block·past·wish·bond), 자리 틀 31개,
 * 견주기 12쌍, 주제 문장(켈틱·3장), 행동 계획. 뜻이 맞는지는 보지 못하고 형식·중복·토큰만 본다(뜻은 사람이 표본으로 읽는다).
 * 조립된 글의 측정은 tarot-depth.test.ts, 문체는 plain-tone.test.ts 가 본다.
 *
 * 실측값(2026-12-24) → 기준값
 * - 조각 길이: core 15~26자, block 41~60자, past 36~52자, wish 35~51자, bond 45~66자
 *   → 설계 범위 그대로(core 12~26, block 40~85, past 35~80, wish 35~80, bond 40~85)
 * - 끝말·필수 낱말·한 문장·금지 글자 위반 0, 같은 조각 0, 기존 카드 문안과 같거나 서로 들어 있는 조각 0 → 0
 * - 조각끼리 글자 겹침(띄어쓰기를 뺀 두 글자 묶음의 Dice 계수. 같은 문장이면 1)
 *   서로 다른 카드의 같은 칸: core 최대 0.462, block 0.478, past 0.45 미만, wish 0.508, bond 0.500 → 0.56 미만
 *   780개 전체(같은 카드의 다른 칸 포함): 최대 0.576(바보 정방향의 past 와 wish) → 0.62 미만
 * - 자리 틀의 asks 길이 30~50자(설계 30~48자. 켈틱 바탕 자리가 보완 때 50자가 되어 50자까지 받는다)
 * - 틀 문장·견주기 lead·분야 문장을 78장 정·역방향의 이름과 core 로 모두 채웠을 때 덜 채워진 토큰과 조사 오류 0 → 0
 */
import { TAROT_FOCUS_KEYS, TAROT_LINK_PAIRS, TAROT_SPREADS, type TarotSpread, type TarotYesNoLean } from '@saju/shared';
import { describe, expect, it } from 'vitest';
import { CONTACT_ADVICE, actionPlanOf, fill, frameOf, linkDefsOf, linkKind } from '../src/modules/tarot/compose.js';
import {
  CELTIC_ACTIONS,
  CELTIC_FRAMES,
  CELTIC_LENS,
  CELTIC_LENS_READ,
  CELTIC_LINKS,
  CELTIC_LINK_LENS,
  CELTIC_SIGNAL_LENS,
  CELTIC_STORY_LENS,
  DECK,
  FACETS,
  LINK_BASIS_NOTE,
  LINK_BOTH_MAJOR,
  LINK_BOTH_REVERSED,
  LINK_SAME_SUIT,
  SPREAD_ACTIONS,
  SPREAD_FRAMES,
  SPREAD_LINKS,
  THREE_LENS,
  type ActionPlan,
  type LinkDef,
  type LinkKind,
  type PositionFrame,
  type TarotFacet,
} from '../src/modules/tarot/content/index.js';

// ── 도구 ─────────────────────────────────────────────────

const ORIENTATIONS = ['upright', 'reversed'] as const;
const SLOTS = ['core', 'block', 'past', 'wish', 'bond'] as const;
type Slot = (typeof SLOTS)[number];
const PAID_SPREADS = ['celtic', 'three', 'feelings5', 'reunion5', 'choice', 'compat'] as const satisfies readonly TarotSpread[];

const sents = (t: string) =>
  t
    .split(/(?<=[.!?])\s+/)
    .map((x) => x.trim())
    .filter(Boolean);

/** 조각 780개 */
const PIECES = DECK.flatMap((c) => ORIENTATIONS.flatMap((o) => SLOTS.map((slot) => ({ id: c.id, name: c.nameKo, orientation: o, slot, text: FACETS[c.id]![o][slot] }))));
const where = (p: (typeof PIECES)[number]) => `${p.name}(${p.id}) ${p.orientation} ${p.slot}: ${p.text}`;
/** 78장 × 정·역방향의 카드 이름과 core — 틀 문장을 채워 보는 데 쓴다 */
const CARDS = DECK.flatMap((c) => ORIENTATIONS.map((o) => ({ card: c.nameKo, core: FACETS[c.id]![o].core })));

/** 받침 — 숫자로 끝나면 읽는 소리로(0 영, 1 일, 3 삼, 6 육, 7 칠, 8 팔) */
function hasBatchim(word: string): boolean {
  const last = word.at(-1)!;
  if (/\d/.test(last)) return '013678'.includes(last);
  const code = last.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return true;
  return (code - 0xac00) % 28 > 0;
}
const wrongParticle = (word: string, particle: string) => (hasBatchim(word) ? ['는', '가', '를', '와'].includes(particle) : ['은', '이', '을', '과'].includes(particle));
/** 채운 문장의 조립 흔적과 조사 오류 — 이름은 조사를 확인할 카드 이름 */
function traces(text: string, names: string[]): string[] {
  const found: string[] = [];
  if (/[{}]|undefined|null|NaN|」(을를|은는|과와|이가)|\s{2,}|^\s|\s$/.test(text)) found.push(`조립 흔적: ${text}`);
  for (const m of text.matchAll(/「([^」]+)」(은|는|이|가|을|를|과|와)(?=[\s,])/g)) if (wrongParticle(m[1]!, m[2]!)) found.push(`「」 뒤 조사: ${m[0]} — ${text}`);
  for (const name of names) {
    const re = new RegExp(`${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(은|는|이|가|을|를|과|와)(?=[\\s,])`, 'g');
    for (const m of text.matchAll(re)) if (wrongParticle(name, m[1]!)) found.push(`카드 이름 뒤 조사: ${m[0]} — ${text}`);
  }
  return found;
}

/** 틀 문장에 든 토큰 — { name, josa } */
const tokensOf = (template: string) => [...template.matchAll(/\{([^{}:]*)(?::([^{}]*))?\}/g)].map((m) => ({ name: m[1]!, josa: m[2] }));
const JOSA = ['은', '는', '이', '가', '을', '를', '과', '와'];
/** 허용한 변수와 조사 네 쌍만 쓰고, 값 토큰({name})은 변수마다 정확히 한 번 쓴다 */
function expectTokens(template: string, vars: string[], label: string) {
  expect(template.replace(/\{[^{}]*\}/g, ''), label).not.toMatch(/[{}]/);
  const tokens = tokensOf(template);
  for (const t of tokens) {
    expect(vars, `${label}: {${t.name}}`).toContain(t.name);
    if (t.josa !== undefined) expect(JOSA, `${label}: {${t.name}:${t.josa}}`).toContain(t.josa);
  }
  for (const v of vars) expect(tokens.filter((t) => t.name === v && t.josa === undefined), `${label}: {${v}}`).toHaveLength(1);
}

/** 화면에 쓰지 않는 글자 — 한자, '당신', 느낌표, 줄표, 말줄임표, 물결표 */
const FORBIDDEN = /[㐀-䶿一-鿿]|당신|!|—|–|…|\.\.\.|~/;

/** 띄어쓰기를 뺀 두 글자 묶음의 Dice 계수 — 같은 문장이면 1 */
function bigrams(text: string): Map<string, number> {
  const s = text.replace(/\s+/g, '');
  const m = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) ?? 0) + 1);
  return m;
}
function dice(a: Map<string, number>, b: Map<string, number>): number {
  let inter = 0;
  let total = 0;
  for (const v of a.values()) total += v;
  for (const v of b.values()) total += v;
  for (const [g, v] of a) inter += Math.min(v, b.get(g) ?? 0);
  return (2 * inter) / total;
}

/** 유료 펼침의 자리 틀 전부 */
const FRAMES: { spread: (typeof PAID_SPREADS)[number]; key: string; label: string; frame: PositionFrame }[] = PAID_SPREADS.flatMap((spread) =>
  TAROT_SPREADS[spread].positions.map((p) => ({ spread, key: p.key, label: p.label, frame: frameOf(spread, p.key)! })),
);
/** 견주기 쌍 전부 */
const LINKS: { spread: TarotSpread; def: LinkDef }[] = PAID_SPREADS.flatMap((spread) => linkDefsOf(spread).map((def) => ({ spread, def })));
/** 카드를 끼워 읽는 문장 전부 — 기본 두 가지와 기울기별 문장 */
const readsOf = (frame: PositionFrame): string[] => [...frame.read, ...Object.values(frame.readByLean ?? {}).flatMap((x) => x ?? [])];
const LEAN_HEAD: Record<TarotYesNoLean, string> = { yes: '밝은 뜻에 가까운 카드라', maybe: '조건이 붙는 카드라', no: '무거운 뜻에 가까운 카드라' };

// ── 카드 조각 ─────────────────────────────────────────────

describe('카드 조각 780개 — 78장 × 정·역방향 × 다섯 칸', () => {
  it('카드 id 78개와 정·역방향, 다섯 칸이 빠짐없이 있고 다른 칸이 없다', () => {
    expect(Object.keys(FACETS).sort()).toEqual(DECK.map((c) => c.id).sort());
    expect(DECK).toHaveLength(78);
    for (const c of DECK) {
      expect(Object.keys(FACETS[c.id]!).sort(), c.id).toEqual(['reversed', 'upright']);
      for (const o of ORIENTATIONS) {
        const facet: TarotFacet = FACETS[c.id]![o];
        expect(Object.keys(facet).sort(), `${c.id} ${o}`).toEqual([...SLOTS].sort());
        for (const slot of SLOTS) expect(typeof facet[slot] === 'string' && facet[slot].trim() === facet[slot] && facet[slot].length > 0, `${c.id} ${o} ${slot}`).toBe(true);
      }
    }
    expect(PIECES).toHaveLength(780);
  });

  it('길이 — core 12~26자, block 40~85자, past 35~80자, wish 35~80자, bond 40~85자', () => {
    const RANGE: Record<Slot, [number, number]> = { core: [12, 26], block: [40, 85], past: [35, 80], wish: [35, 80], bond: [40, 85] };
    for (const p of PIECES) {
      expect(p.text.length, where(p)).toBeGreaterThanOrEqual(RANGE[p.slot][0]);
      expect(p.text.length, where(p)).toBeLessThanOrEqual(RANGE[p.slot][1]);
    }
  });

  it('core 는 문장 부호와 따옴표가 없는 명사구다', () => {
    for (const p of PIECES.filter((x) => x.slot === 'core')) {
      expect(p.text, where(p)).not.toMatch(/[.!?,「」'"()]/);
      // 서술어로 끝나지 않는다 — 「…」 안에 끼워 조사를 붙이는 말이다
      expect(p.text, where(p)).not.toMatch(/[요다]$/);
    }
  });

  it("끝말과 필수 낱말 — block '~기 쉬워요/~수 있어요', past 과거형, wish 바람을 나타내는 낱말, bond '~세요'와 관계 낱말", () => {
    for (const p of PIECES) {
      if (p.slot === 'block') expect(p.text, where(p)).toMatch(/(기 쉬워요|수 있어요)\.$/);
      if (p.slot === 'past') {
        // 과거형 전체 — 받침 ㅆ + '어요.' ('았어요', '었어요', '였어요', '했어요', '왔어요', '컸어요', '생겼어요' …)
        expect(p.text.endsWith('어요.') && (p.text.charCodeAt(p.text.length - 4) - 0xac00) % 28 === 20, where(p)).toBe(true);
      }
      if (p.slot === 'wish') {
        expect(p.text, where(p)).toMatch(/바라|싶|기대|원하/);
        expect(p.text, where(p)).toMatch(/요\.$/);
      }
      if (p.slot === 'bond') {
        expect(p.text, where(p)).toMatch(/세요\.$/);
        expect(p.text, where(p)).toMatch(/상대|서로|함께|두 사람|대화|연락/);
      }
    }
  });

  it("문장 칸은 한 문장이고 '오늘'을 쓰지 않으며, 모든 칸에 한자·'당신'·느낌표·줄표·물음표·영문·토큰이 없다", () => {
    for (const p of PIECES) {
      expect(p.text, where(p)).not.toMatch(FORBIDDEN);
      expect(p.text, where(p)).not.toMatch(/[{}?;:A-Za-z]|\s{2,}/);
      // 오늘의 카드 문안(오늘 해 볼 일)과 달리 자리에 끼워 읽는 조각이라 '오늘'을 말하지 않는다
      expect(p.text, where(p)).not.toContain('오늘');
      if (p.slot !== 'core') {
        expect(p.text.endsWith('.'), where(p)).toBe(true);
        expect(p.text.slice(0, -1), where(p)).not.toMatch(/[.!?]/);
      }
    }
  });

  it('같은 조각이 없고, 기존 카드 문안(요약·전체 흐름·연애·속마음·일·돈·조언)의 문장과 같거나 서로 들어 있지 않다', () => {
    expect(new Set(PIECES.map((p) => p.text)).size).toBe(780);
    const existing = DECK.flatMap((c) => ORIENTATIONS.flatMap((o) => (['summary', 'general', 'love', 'feelings', 'career', 'money', 'advice'] as const).flatMap((f) => sents(c[o][f]))));
    const existingSet = new Set(existing.map((s) => s.replace(/\.$/, '')));
    const existingText = existing.join('\n');
    for (const p of PIECES) {
      const bare = p.text.replace(/\.$/, '');
      expect(existingSet.has(bare), where(p)).toBe(false);
      expect(existingText.includes(bare), where(p)).toBe(false);
    }
  });

  it('거의 같은 문장이 없다 — 서로 다른 카드의 같은 칸은 글자 겹침 0.56 미만, 780개 전체는 0.62 미만', () => {
    const grams = PIECES.map((p) => bigrams(p.text));
    let maxSameSlot = 0;
    let maxAny = 0;
    for (let i = 0; i < PIECES.length; i++) {
      for (let j = i + 1; j < PIECES.length; j++) {
        const [a, b] = [PIECES[i]!, PIECES[j]!];
        const d = dice(grams[i]!, grams[j]!);
        if (d > maxAny) maxAny = d;
        if (a.slot === b.slot && a.id !== b.id && d > maxSameSlot) maxSameSlot = d;
        if (d >= 0.62 || (a.slot === b.slot && a.id !== b.id && d >= 0.56)) expect.fail(`거의 같은 조각(${d.toFixed(3)}):\n  ${where(a)}\n  ${where(b)}`);
      }
    }
    console.log(`[타로 조각] 글자 겹침 최대 — 서로 다른 카드의 같은 칸 ${maxSameSlot.toFixed(3)}, 780개 전체 ${maxAny.toFixed(3)}`);
  });
});

// ── 자리 틀 ───────────────────────────────────────────────

describe('자리 틀 문장 — 유료 펼침 여섯 가지의 31자리', () => {
  it('자리 key 가 TAROT_SPREADS 와 같고, 무료 펼침(오늘의 카드, 예·아니오)에는 틀이 없다', () => {
    expect(Object.keys(CELTIC_FRAMES)).toEqual(TAROT_SPREADS.celtic.positions.map((p) => p.key));
    expect(Object.keys(SPREAD_FRAMES).sort()).toEqual(['choice', 'compat', 'feelings5', 'reunion5', 'three']);
    for (const [spread, table] of Object.entries(SPREAD_FRAMES)) expect(Object.keys(table), spread).toEqual(TAROT_SPREADS[spread as keyof typeof SPREAD_FRAMES].positions.map((p) => p.key));
    expect(FRAMES).toHaveLength(31);
    for (const f of FRAMES) expect(f.frame, `${f.spread}/${f.key}`).toBeTruthy();
    for (const spread of ['daily', 'yesno'] as const) for (const p of TAROT_SPREADS[spread].positions) expect(frameOf(spread, p.key)).toBeNull();
  });

  it('asks·summary·read·reversed 의 형식과 토큰', () => {
    for (const { spread, key, label, frame } of FRAMES) {
      const at = `${spread}/${key}`;
      // 자리가 묻는 것 — 자리 이름으로 시작해 '~봅니다.'로 끝나는 한 문장
      expect(frame.asks.startsWith(`${label} 자리는 `), `${at} asks: ${frame.asks}`).toBe(true);
      expect(frame.asks, at).toMatch(/봅니다\.$/);
      expect(frame.asks.length, `${at} asks`).toBeGreaterThanOrEqual(30);
      expect(frame.asks.length, `${at} asks`).toBeLessThanOrEqual(50);
      expect(sents(frame.asks), at).toHaveLength(1);
      expectTokens(frame.asks, [], `${at} asks`);
      // 요약 — 잠긴 응답에도 나가므로 카드 이름만 끼우고 마침표 없이 끝낸다
      expect(frame.summary.startsWith('{card} 카드로 '), `${at} summary`).toBe(true);
      expect(frame.summary, `${at} summary`).toMatch(/요$/);
      expectTokens(frame.summary, ['card'], `${at} summary`);
      // 카드를 끼워 읽는 문장 두 가지 — 카드 이름과 core 를 한 번씩
      const reads = readsOf(frame);
      expect(new Set(reads).size, `${at} read`).toBe(reads.length);
      expect(frame.read, at).toHaveLength(2);
      for (const read of reads) {
        expectTokens(read, ['card', 'core'], `${at} read`);
        expect(read, `${at} read`).toContain('「{core}」');
        expect(read, `${at} read`).toMatch(/요\.$/);
        expect(sents(read), `${at} read`).toHaveLength(1);
      }
      expect(frame.reversed.startsWith('역방향이라 '), `${at} reversed`).toBe(true);
      expect(frame.reversed, `${at} reversed`).toMatch(/요\.$/);
      expectTokens(frame.reversed, [], `${at} reversed`);
      // 키워드 틀은 주변 자리(around)에만
      expect(!!frame.kw, `${at} kw`).toBe(frame.role === 'around');
      if (frame.kw) expectTokens(frame.kw, ['kw'], `${at} kw`);
      for (const text of [frame.asks, frame.summary, frame.reversed, frame.kw ?? '', ...reads, ...Object.values(frame.lean ?? {})]) {
        expect(text, at).not.toMatch(FORBIDDEN);
        expect(text, at).not.toContain('기울기');
      }
    }
  });

  it("기울기별 덧붙임 — 세 가지가 모두 있고 말머리가 기울기와 맞으며('밝은 뜻에 가까운 카드라' 등) 양자택일에는 없다", () => {
    for (const { spread, key, frame } of FRAMES) {
      const at = `${spread}/${key}`;
      if (spread === 'choice') {
        expect(frame.lean, at).toBeUndefined();
        expect(frame.readByLean, at).toBeUndefined();
        continue;
      }
      if (!frame.lean) continue;
      expect(Object.keys(frame.lean).sort(), at).toEqual(['maybe', 'no', 'yes']);
      for (const lean of ['yes', 'maybe', 'no'] as const) {
        const text = frame.lean[lean];
        expect(text.startsWith(LEAN_HEAD[lean]), `${at} ${lean}: ${text}`).toBe(true);
        expect(text, at).toMatch(/요\.$/);
        expect(sents(text), at).toHaveLength(1);
        expectTokens(text, [], `${at} lean`);
      }
    }
    // 켈틱의 바람과 걱정 자리 — 무거운 카드의 덧붙임은 뒤에 걸림돌 조각이 이어지는 말로 끝난다
    expect(CELTIC_FRAMES.hopes!.lean!.no).toMatch(/그 내용은 다음과 같아요\.$/);
  });

  it('가로막는 것 자리에는 밝은 카드용 틀이 따로 있고, 상대의 마음을 읽는 자리의 요약은 가능성이라고 말한다', () => {
    const cross = CELTIC_FRAMES.cross!;
    expect(cross.readByLean?.yes).toHaveLength(2);
    for (const read of cross.readByLean!.yes!) expect(read).toMatch(/지나치거나|조절/);
    for (const read of cross.read) expect(read).not.toMatch(/지나치거나|조절/);
    const others = FRAMES.filter((f) => f.frame.role === 'others');
    expect(others.map((f) => `${f.spread}/${f.key}`)).toEqual(['feelings5/outer', 'feelings5/inner', 'reunion5/them', 'compat/partner']);
    for (const f of others) expect(f.frame.summary, `${f.spread}/${f.key}`).toContain('가능성으로');
  });

  it("양자택일의 두 선택지 틀은 'A'와 'B' 글자만 다르다", () => {
    const [a, b] = [SPREAD_FRAMES.choice.optionA!, SPREAD_FRAMES.choice.optionB!];
    const swap = (t: string) => t.replaceAll('A', 'B');
    expect(swap(JSON.stringify(a))).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });

  it('틀 문장을 78장 정·역방향의 이름과 core 로 채우면 토큰이 남지 않고 조사가 받침에 맞다', () => {
    const problems: string[] = [];
    let filled = 0;
    for (const { frame } of FRAMES) {
      const templates = [...readsOf(frame), frame.summary];
      for (const template of templates) {
        for (const vars of CARDS) {
          const text = fill(template, vars);
          filled++;
          problems.push(...traces(text, [vars.card]));
          if (!text.includes(vars.card)) problems.push(`카드 이름 없음: ${text}`);
          if (template.includes('{core}') && !text.includes(`「${vars.core}」`)) problems.push(`core 없음: ${text}`);
        }
      }
      // 키워드 틀 — 키워드 두 개를 쉼표로 이은 말이 들어간다
      if (frame.kw) for (const c of DECK) for (const o of ORIENTATIONS) problems.push(...traces(fill(frame.kw, { kw: c[o].keywords.slice(0, 2).join(', ') }), []));
    }
    expect(filled).toBeGreaterThanOrEqual(31 * 3 * 156);
    expect(problems).toEqual([]);
  });
});

// ── 행동 계획 ─────────────────────────────────────────────

describe('행동 계획 — 행동 두 줄의 자리와 머리말, 다시 살펴볼 신호', () => {
  const PLANS: { spread: (typeof PAID_SPREADS)[number]; plan: ActionPlan }[] = [{ spread: 'celtic', plan: CELTIC_ACTIONS }, ...(['three', 'feelings5', 'reunion5', 'compat'] as const).map((spread) => ({ spread, plan: SPREAD_ACTIONS[spread] }))];

  it("자리 key 가 그 펼침의 자리이고, 머리말은 '○○ 자리의 {card}가 권하는 일: ', 신호는 '다시 살펴볼 신호: '로 시작한다", () => {
    expect(actionPlanOf('choice')).toBeNull();
    for (const { spread, plan } of PLANS) {
      expect(actionPlanOf(spread)).toBe(plan);
      const positions = TAROT_SPREADS[spread].positions;
      const keys = positions.map((p) => p.key as string);
      expect(plan.sources).toHaveLength(2);
      expect(plan.sources[0].pos).not.toBe(plan.sources[1].pos);
      for (const source of plan.sources) {
        expect(keys, `${spread} ${source.pos}`).toContain(source.pos);
        const label = positions.find((p) => p.key === source.pos)!.label;
        expect(source.prefix, spread).toBe(`${label} 자리의 {card}{card:이} 권하는 일: `);
        for (const c of DECK) expect(traces(fill(source.prefix, { card: c.nameKo }).trimEnd(), [c.nameKo]), spread).toEqual([]);
        // 조언을 쓸 수 없을 때(재회, 켈틱의 연애 분야에서 조언이 연락을 권하는 내용일 때)의 대신 문장 — 재회에는 반드시 있고, 그 문장도 연락을 권하지 않는다
        if (spread === 'reunion5') expect(source.fallback, `${spread} ${source.pos} fallback`).toBeTruthy();
        if (source.fallback) {
          expectTokens(source.fallback, ['core'], `${spread} fallback`);
          expect(source.fallback.replace(/\{[^{}]*\}/g, ''), spread).not.toMatch(CONTACT_ADVICE);
          expect(source.fallback, spread).toMatch(/세요\.$/);
          for (const vars of CARDS) expect(traces(fill(source.fallback, vars), []), spread).toEqual([]);
        }
      }
      expect(keys, `${spread} signalFrom`).toContain(plan.signalFrom);
      const signals = Object.values(plan.signal);
      expect(Object.keys(plan.signal).sort(), spread).toEqual(['maybe', 'no', 'yes']);
      expect(new Set(signals).size, spread).toBe(3);
      for (const signal of signals) {
        expect(signal.startsWith('다시 살펴볼 신호: '), signal).toBe(true);
        expect(signal, spread).toMatch(/세요\.$/);
        expect(signal, spread).not.toMatch(FORBIDDEN);
        expectTokens(signal, [], `${spread} signal`);
        // 날짜나 기간을 약속하지 않는다
        expect(signal, spread).not.toMatch(/\d+\s*(일|주|개월|달) (안|뒤|후)|다음 달|이번 달/);
      }
      // 재회의 신호는 연락이나 만남을 조건으로 삼지 않는다
      if (spread === 'reunion5') for (const signal of signals) expect(signal).not.toMatch(CONTACT_ADVICE);
    }
  });
});

// ── 자리끼리 견주어 읽기 ──────────────────────────────────

describe('견주기 문단 — 열두 쌍의 소개 문장과 판정 문장', () => {
  it('쌍의 수가 TAROT_LINK_PAIRS 와 같고, 두 자리가 그 펼침의 자리이며 제목은 두 자리 이름을 이은 말이다', () => {
    expect(CELTIC_LINKS).toHaveLength(5);
    expect(Object.keys(SPREAD_LINKS).sort()).toEqual(['compat', 'feelings5', 'reunion5', 'three']);
    for (const spread of Object.keys(TAROT_SPREADS) as TarotSpread[]) expect(linkDefsOf(spread).length, spread).toBe(TAROT_LINK_PAIRS[spread]);
    expect(LINKS).toHaveLength(12);
    for (const { spread, def } of LINKS) {
      const positions = TAROT_SPREADS[spread].positions as readonly { key: string; label: string }[];
      const [a, b] = [positions.find((p) => p.key === def.a), positions.find((p) => p.key === def.b)];
      expect(a && b && a !== b, `${spread} ${def.title}`).toBeTruthy();
      expect(def.title, spread).toBe(`${a!.label}${hasBatchim(a!.label) ? '과' : '와'} ${b!.label}`);
    }
    // 한 펼침 안에서 같은 쌍을 두 번 견주지 않는다
    for (const spread of PAID_SPREADS) expect(new Set(linkDefsOf(spread).map((l) => `${l.a}-${l.b}`)).size, spread).toBe(linkDefsOf(spread).length);
  });

  it('소개 문장은 두 카드의 이름과 core 를 한 번씩 쓰고, 어떤 카드 조합으로 채워도 토큰이 남지 않고 조사가 맞다', () => {
    const problems: string[] = [];
    for (const { spread, def } of LINKS) {
      expectTokens(def.lead, ['a', 'b', 'aCore', 'bCore'], `${spread} ${def.title} lead`);
      expect(def.lead, def.title).toMatch(/요\.$/);
      expect(sents(def.lead), def.title).toHaveLength(1);
      // a 는 156가지 모두, b 는 받침·숫자가 고르게 섞이도록 건너뛰며 고른다(그리고 그 반대)
      CARDS.forEach((x, i) => {
        const y = CARDS[(i * 7 + 3) % CARDS.length]!;
        for (const [a, b] of [
          [x, y],
          [y, x],
        ] as const) {
          const text = fill(def.lead, { a: a.card, b: b.card, aCore: a.core, bCore: b.core });
          problems.push(...traces(text, [a.card, b.card]));
        }
      });
    }
    expect(problems).toEqual([]);
  });

  it("판정 문장 — 다섯 가지가 모두 있고 두 문장이며 서로 다르고, '기울기'라는 말을 쓰지 않는다", () => {
    const all: string[] = [];
    for (const { spread, def } of LINKS) {
      expect(Object.keys(def.kinds).sort(), def.title).toEqual(['bothHeavy', 'bothOpen', 'easing', 'tightening', 'unsettled']);
      for (const [kind, text] of Object.entries(def.kinds)) {
        const at = `${spread} ${def.title} ${kind}: ${text}`;
        expect(sents(text), at).toHaveLength(2);
        expect(text, at).toMatch(/요\.$/);
        expect(text, at).not.toContain('기울기');
        expect(text, at).not.toMatch(FORBIDDEN);
        expectTokens(text, [], at);
        all.push(text);
      }
    }
    expect(new Set(all).size).toBe(60);
  });

  it('판정 문장은 그 판정이 받는 기울기 조합 전체에서 참인 말만 쓴다', () => {
    // 판정은 두 카드의 기울기(예 1, 조건부 0, 아니오 -1)를 견줘 나눈다
    const table: Record<string, LinkKind> = {
      'yes-yes': 'bothOpen',
      'no-no': 'bothHeavy',
      'maybe-maybe': 'unsettled',
      'no-maybe': 'easing',
      'no-yes': 'easing',
      'maybe-yes': 'easing',
      'yes-maybe': 'tightening',
      'yes-no': 'tightening',
      'maybe-no': 'tightening',
    };
    for (const [pair, kind] of Object.entries(table)) {
      const [a, b] = pair.split('-') as [TarotYesNoLean, TarotYesNoLean];
      expect(linkKind(a, b), pair).toBe(kind);
    }
    /** 한쪽이나 양쪽 카드가 밝다·무겁다고 잘라 말하는 표현 */
    const BRIGHT = /밝은 (뜻|쪽|조합)|더 밝|모두 열려|같은 쪽으로 열려|무겁지 않은/;
    const HEAVY = /무거운 (뜻|쪽|조합)|더 무거운 (쪽|조합|카드)/;
    for (const { def } of LINKS) {
      const at = (kind: LinkKind) => `${def.title} ${kind}: ${def.kinds[kind]}`;
      // easing·tightening 은 조건부 카드가 낀 조합(아니오와 조건부, 조건부와 예 등)도 받는다 — 어느 카드가 밝다·무겁다고 말하지 않고 '~보다'로 견주기만 한다
      for (const kind of ['easing', 'tightening'] as const) {
        expect(def.kinds[kind], at(kind)).not.toMatch(BRIGHT);
        expect(def.kinds[kind], at(kind)).not.toMatch(HEAVY);
        expect(def.kinds[kind], at(kind)).toContain('보다');
      }
      // unsettled 는 두 카드 모두 조건부 — 밝다·무겁다고 말하지 않고 정해지지 않았다고 말한다
      expect(def.kinds.unsettled, at('unsettled')).not.toMatch(BRIGHT);
      expect(def.kinds.unsettled, at('unsettled')).not.toMatch(HEAVY);
      expect(def.kinds.unsettled, at('unsettled')).toMatch(/조건|정해지지 않|상황에 따라/);
      // bothOpen 은 무겁다는 말을, bothHeavy 는 밝다는 말을 쓰지 않는다
      expect(def.kinds.bothOpen, at('bothOpen')).not.toMatch(HEAVY);
      expect(def.kinds.bothOpen, at('bothOpen')).not.toMatch(/부담이 (남아|섞여|있는|더)|조건이 붙/);
      expect(def.kinds.bothHeavy, at('bothHeavy')).not.toMatch(BRIGHT);
      expect(def.kinds.bothHeavy, at('bothHeavy')).not.toMatch(/조건이 붙/);
    }
  });

  it("덧붙임과 기준 안내 — 토큰이 없고, '기울기'는 기준 안내에서만 뜻과 함께 쓴다", () => {
    expect(Object.keys(LINK_SAME_SUIT).sort()).toEqual(['cups', 'pentacles', 'swords', 'wands']);
    const extras = [...Object.values(LINK_SAME_SUIT), LINK_BOTH_MAJOR, LINK_BOTH_REVERSED];
    expect(new Set(extras).size).toBe(6);
    for (const text of extras) {
      expect(text.startsWith('두 카드 모두 '), text).toBe(true);
      expect(text).toMatch(/요\.$/);
      expect(text).not.toContain('기울기');
      expectTokens(text, [], text);
    }
    expect(LINK_BASIS_NOTE).toContain('예·아니오 기울기(카드마다 긍정, 조건부, 부정 가운데 어느 쪽에 가까운지 나눈 값)');
    expect(LINK_BASIS_NOTE).toContain('달달사주가 정한 기준');
    expectTokens(LINK_BASIS_NOTE, [], 'LINK_BASIS_NOTE');
  });
});

// ── 주제 문장 ─────────────────────────────────────────────

describe('주제 문장 — 켈틱 크로스의 고민 분야와 3장 펼침의 주제', () => {
  const celticKeys = TAROT_SPREADS.celtic.positions.map((p) => p.key as string);
  const threeKeys = TAROT_SPREADS.three.positions.map((p) => p.key as string);
  const pairKeys = CELTIC_LINKS.map((l) => `${l.a}-${l.b}`);

  it('분야 다섯 가지 × 자리(켈틱 10, 3장 3, 견주기 5쌍)가 모두 있고 다른 키가 없다', () => {
    for (const table of [CELTIC_LENS, THREE_LENS, CELTIC_LENS_READ, CELTIC_LINK_LENS, CELTIC_STORY_LENS, CELTIC_SIGNAL_LENS]) expect(Object.keys(table).sort()).toEqual([...TAROT_FOCUS_KEYS].sort());
    for (const focus of TAROT_FOCUS_KEYS) {
      expect(Object.keys(CELTIC_LENS[focus]).sort(), focus).toEqual([...celticKeys].sort());
      expect(Object.keys(CELTIC_LENS_READ[focus]).sort(), focus).toEqual([...celticKeys].sort());
      expect(Object.keys(THREE_LENS[focus]).sort(), focus).toEqual([...threeKeys].sort());
      expect(Object.keys(CELTIC_LINK_LENS[focus]).sort(), focus).toEqual([...pairKeys].sort());
    }
  });

  it('고정 문장 100개(자리 65, 견주기 25, 이야기 5, 신호 5)는 서로 다르고 토큰 없이 한 문장으로 끝난다', () => {
    const position = TAROT_FOCUS_KEYS.flatMap((f) => [...Object.values(CELTIC_LENS[f]), ...Object.values(THREE_LENS[f])]);
    expect(position).toHaveLength(65);
    expect(new Set(position).size).toBe(65);
    const fixed = [...position, ...TAROT_FOCUS_KEYS.flatMap((f) => [...Object.values(CELTIC_LINK_LENS[f]), CELTIC_STORY_LENS[f], CELTIC_SIGNAL_LENS[f]])];
    expect(fixed).toHaveLength(100);
    expect(new Set(fixed).size).toBe(100);
    // 틀·판정 문장과 같은 문장을 다시 쓰지 않는다
    const others = new Set([...FRAMES.flatMap((f) => [f.frame.asks, f.frame.reversed, ...Object.values(f.frame.lean ?? {})]), ...LINKS.flatMap((l) => Object.values(l.def.kinds).flatMap(sents))]);
    for (const text of fixed) {
      expect(text, text).toMatch(/[요다]\.$/);
      expect(sents(text), text).toHaveLength(1);
      expect(text, text).not.toMatch(FORBIDDEN);
      expect(text, text).not.toContain('기울기');
      expectTokens(text, [], text);
      expect(others.has(text), text).toBe(false);
    }
  });

  it('분야별로 카드를 끼워 읽는 문장 50개 — 카드 이름과 core 를 한 번씩 쓰고, 78장 정·역방향으로 채워도 조사가 맞다', () => {
    const reads = TAROT_FOCUS_KEYS.flatMap((f) => celticKeys.map((key) => ({ at: `${f}/${key}`, text: CELTIC_LENS_READ[f][key]! })));
    expect(new Set(reads.map((r) => r.text)).size).toBe(50);
    const base = new Set(FRAMES.flatMap((f) => readsOf(f.frame)));
    const problems: string[] = [];
    for (const { at, text } of reads) {
      expectTokens(text, ['card', 'core'], at);
      expect(text, at).toContain('「{core}」');
      expect(text, at).toMatch(/요\.$/);
      expect(sents(text), at).toHaveLength(1);
      expect(text, at).not.toMatch(FORBIDDEN);
      expect(text, at).not.toContain('기울기');
      // 분야가 없을 때 쓰는 기본 틀과 다른 문장이다(분야를 고르면 첫 문단부터 달라진다)
      expect(base.has(text), at).toBe(false);
      for (const vars of CARDS) problems.push(...traces(fill(text, vars), [vars.card]));
    }
    expect(problems).toEqual([]);
  });
});
