/**
 * 무료 사주 풀이의 다양성·분량·유료 경계 — 문안이나 조립을 고쳤을 때 품질이 다시 떨어지면 알려 주는 회귀 검사.
 * 낱말을 단정하지 않고 성질을 잰다: 가짓수, 같은 일간 두 사람의 글이 같은 비율, 분량의 상한, 잠긴 섹션에 남는 칸,
 * 잠긴 응답에 유료 본문의 문장이 있는지, 사실 한 줄과 무료 글의 겹침, 용어의 첫 뜻풀이, 조립 흔적.
 *
 * 표본: 고정 시드의 선형 합동 난수로 만든 1960~2007년생 1,200건(시간 모름 약 20%, 이름 없음, access 'none', now 고정)과
 *       60일주 표본(1990-01-01 부터 60일). 설계안의 표본은 2,000건이지만 다른 테스트와 함께 돌 때 이 파일이 20초를 넘겨
 *       설계안이 허용한 1,200건으로 줄였다(비율 기준은 그대로, 2,000건으로 잰 값은 아래에 함께 적는다).
 *       잠금 함수 자체는 lock-core, 잠긴 칸의 화면별 모양은 lock-boundary, 사실 한 줄의 가짓수·길이·금지 표현은 lock-facts-saju,
 *       문체는 plain-reading 이 본다(여기서는 겹치지 않는 성질만 잰다).
 *
 * 실측(2026-12-24, 1,200건. 괄호 안은 이 파일의 기준 / 설계안 free-personality 의 목표. '2,000건:'은 같은 시드로 2,000건을 잰 값)
 *   성격 섹션 본문 가짓수 942(78.5%) (65% 이상 / 45% 이상), 가장 흔한 값 0.50% (0.8% 이하 / 1.0% 이하). 2,000건: 1,404(70.2%), 0.45%
 *   개인 문단(둘째 문단) 가짓수 603(50.3%), 가장 흔한 값 1.08% (45% 이상, 1.5% 이하 / 목표 없음). 2,000건: 813, 0.80%
 *   같은 일간 두 사람의 성격 본문이 완전히 같은 비율 0.53%(앞 800건의 31,778쌍 가운데 170쌍) (1.0% 이하 / 1.5% 이하)
 *   같은 일간 두 사람의 화면 전체 문장 겹침 평균 40.4%(다른 일간은 23.5%) (45% 이하 / 목표 없음)
 *   머리글 60일주에서 60가지, 가장 긴 것 40자 (60가지, 40자 이하 / 같음)
 *   한눈에 보는 나 다섯 줄 조합 563가지, 가장 흔한 값 1.50% (480 이상, 2.2% 이하 / 2,000건에서 400 이상, 3% 이하). 2,000건: 742, 1.30%
 *   요약: 재물 9가지·30.0%·최대 54자 (8 이상, 35% 이하, 55자 이하 / 8 이상, 40% 이하, 55자 이하)
 *         연애 15가지·13.5%·최대 51자 (13 이상, 17% 이하, 55자 이하 / 12 이상, 20% 이하, 55자 이하)
 *         직업 40가지·6.33%·최대 70자 (36 이상, 8% 이하, 70자 이하 / 30 이상, 10% 이하, 70자 이하)
 *   사실 한 줄의 가장 흔한 값: 재물 0.58%, 연애 2.83%, 직업 0.92%, 건강 0.92%, 십성 3.17%, 대운 0.17%, 그해 0.25% (모두 4% 이하 / 목표 없음)
 *     가짓수: 재물 876, 연애 421, 직업 739, 건강 675, 십성 866, 대운 1,184, 그해 1,085 (가짓수의 하한은 lock-facts-saju 가 본다)
 *   분량(공백 제외): 성격 본문 평균 407.7자·최대 490자 (425자 이하, 510자 이하 / 440자 이하, 530자 이하)
 *     화면 전체(머리글 + 한눈에 보는 나 + 총평을 뺀 모든 섹션의 요약·본문·해 볼 일, 잠긴 섹션의 사실 한 줄 포함)
 *     평균 2,413자·최대 2,676자 (2,500자 이하, 2,800자 이하 / 잠정 2,600자 이하)
 *     섹션별 평균: 성격 432, 오행 294, 용신 535, 신살 282, 재물 137, 연애 144, 직업 122, 건강 86, 십성 85, 대운 126, 그해 65, 머리글과 한눈에 보는 나 104
 *     잠긴 일곱 섹션에서 보이는 글(요약 + 사실 한 줄) 평균 765자·최대 798자 (820자 이하)
 *   잠긴 섹션의 사실 한 줄 최대 189자 (220자 이하). 2,000건: 190자
 *   유료 경계: 열린 응답(access 'full')의 유료 섹션 문장 가운데 잠긴 응답(access 'none'·'mini')에 있는 것 0건(150건 표본의 23,209개.
 *     300건으로 재면 none 26,792개·mini 19,249개 가운데 0건). 일주 문단과 일간 둘째·셋째 문단의 문장 10,115개 가운데 무료 응답에 있는 것 0건.
 *   한 화면에서 12자를 넘는 같은 문장 0건, 용어의 첫 등장 가운데 뜻이 없는 것 0건(2,000건: 34,082건 가운데 0건), 조립 흔적·조사 오류 0건.
 *   세력 1·2위 무리가 글자 수로는 0개인 사주 11건(모두 세는 기준을 밝히는 문장이 붙는다).
 *
 * 참고(단정하지 않고 실행할 때 출력만 한다): 설계안이 예상한 '같은 일간 두 사람의 무료 화면 문장 겹침 50% 이하'는
 *   무료 네 섹션과 머리글·한눈에 보는 나만 세는 원래 방식으로 50.9%다(고치기 전 61.2%). 오행·용신·신살 섹션의 개념 설명 문장과
 *   성격 섹션의 일간 문단·보완할 점이 일간이 같으면 같기 때문이다(성격 섹션만 보면 문장의 80.9%가 같다).
 */
import { calculateSaju, type BirthInput, type SajuChart, type TenGodGroup } from '@saju/core';
import type { ReadingDto, ReadingSection } from '@saju/shared';
import { describe, expect, it } from 'vitest';
import { DAY_MASTERS, DAY_PILLARS } from '../src/modules/interpretation/content/index.js';
import { buildBasicReading, groupCount } from '../src/modules/interpretation/reading.js';
import { buildSajuAnalysis } from '../src/modules/interpretation/report.js';
import { rankTenGodGroups } from '../src/modules/interpretation/verdicts.js';

const NOW = new Date('2026-12-24T03:00:00Z');
const N = 1200;
/** 같은 일간 두 사람을 견주는 범위 — 앞 800건 안의 모든 쌍 */
const PAIR_N = 800;
/** 열린 응답과 잠긴 응답을 문장 단위로 견주는 표본 수 */
const BOUNDARY_N = 150;
const PAID = ['wealth', 'love', 'career', 'health', 'tenGods', 'daeun', 'year2027'];
const LOCKED_ALLOWED = ['key', 'title', 'summary', 'paragraphs', 'toc', 'lockFact', 'locked', 'unlockProductId'];

/** 선형 합동 난수(고정 시드) — 날짜, 시간 모름 여부, 시, 분, 성별 순서로 뽑는다 */
function makeBirths(n: number): BirthInput[] {
  let seed = 20261224;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const days = Math.round(48 * 365.25);
  return Array.from({ length: n }, () => {
    const d = new Date(Date.UTC(1960, 0, 1 + Math.floor(rnd() * days)));
    const unknown = rnd() < 0.2;
    const hour = Math.floor(rnd() * 24);
    const minute = Math.floor(rnd() * 60);
    const gender = rnd() < 0.5 ? 'male' : 'female';
    return { calendar: 'solar', year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: unknown ? null : hour, minute: unknown ? null : minute, gender } as BirthInput;
  });
}

/** 1990-01-01 부터 60일 — 일주 60개를 한 번씩(plain-reading.test.ts 와 같은 표본) */
const sixty: SajuChart[] = Array.from({ length: 60 }, (_, i) => {
  const d = new Date(Date.UTC(1990, 0, 1 + i));
  return calculateSaju({ calendar: 'solar', year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: i % 3 === 0 ? null : 9 + (i % 12), minute: i % 3 === 0 ? null : 0, gender: i % 2 ? 'male' : 'female' });
});

interface Row {
  where: string;
  chart: SajuChart;
  reading: ReadingDto;
  personality: ReadingSection;
  /** 성격 섹션 본문 */
  body: string;
  /** 화면에 그대로 보이는 글 — 머리글, 한눈에 보는 나, 총평을 뺀 모든 섹션의 요약·본문·해 볼 일(잠긴 섹션은 요약과 사실 한 줄) */
  lines: string[];
}

const rows: Row[] = makeBirths(N).map((b) => {
  const chart = calculateSaju(b);
  const reading = buildBasicReading(chart, { access: 'none', now: NOW, name: null });
  const personality = reading.sections.find((s) => s.key === 'personality')!;
  const lines = [
    reading.headline,
    ...reading.keyPoints!.map((k) => k.text),
    ...reading.sections.filter((s) => s.key !== 'overview').flatMap((s) => [s.summary, ...s.paragraphs, ...(s.tips ?? [])]),
  ].filter(Boolean);
  const where = `${b.year}-${b.month}-${b.day} ${b.hour === null ? '시간 모름' : `${b.hour}시 ${b.minute}분`} ${b.gender}`;
  return { where, chart, reading, personality, body: personality.paragraphs.join('\n'), lines };
});

const section = (r: Row, key: string) => r.reading.sections.find((s) => s.key === key)!;
/** 공백을 뺀 글자 수 */
const len = (text: string) => text.replace(/\s/g, '').length;
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const distinct = (xs: string[]) => new Set(xs).size;
/** 가장 흔한 값이 차지하는 비율 */
function topShare(xs: string[]): number {
  const count = new Map<string, number>();
  for (const x of xs) count.set(x, (count.get(x) ?? 0) + 1);
  return Math.max(...count.values()) / xs.length;
}
const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
/** 괄호와 그 안의 글을 지운다 — 용어 뜻이 붙는 자리가 화면마다 달라도 같은 문장인지 견줄 수 있게 */
function bare(text: string): string {
  let depth = 0;
  let out = '';
  for (const ch of text) {
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0) out += ch;
  }
  return out;
}
const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).map((x) => x.trim());
/** 견줄 만한 문장 — 12자를 넘는 것만 */
const longSentences = (text: string) => sentences(text).filter((x) => x.length > 12);
/** 실패 메시지에 넣을 앞 몇 건 */
const head = (xs: string[]) => xs.slice(0, 5);
const hasBatchim = (word: string) => (word.charCodeAt(word.length - 1) - 0xac00) % 28 !== 0;

/** 같은 일간인 두 사람(앞 PAIR_N 건 안의 모든 쌍)에 대해 f 를 부른다 */
function eachSameDayMasterPair(f: (a: number, b: number) => void): number {
  let pairs = 0;
  for (let a = 0; a < PAIR_N; a++) {
    for (let b = a + 1; b < PAIR_N; b++) {
      if (rows[a]!.chart.dayMaster.index !== rows[b]!.chart.dayMaster.index) continue;
      pairs += 1;
      f(a, b);
    }
  }
  return pairs;
}
/** 두 문장 집합이 서로에게 들어 있는 비율(양쪽 평균) */
function containment(a: Set<string>, b: Set<string>): number {
  let both = 0;
  for (const x of a) if (b.has(x)) both += 1;
  return (both / a.size + both / b.size) / 2;
}

describe('무료 사주 풀이 — 사람마다 다르게 나온다', () => {
  it('표본이 설계대로다: 1,200건, 시간 모름 약 20%, 일주 60가지, 1960~2007년생', () => {
    expect(rows.length).toBe(N);
    const unknown = rows.filter((r) => !r.chart.hourKnown).length / N;
    expect(unknown).toBeGreaterThan(0.15);
    expect(unknown).toBeLessThan(0.25);
    expect(distinct(rows.map((r) => r.chart.pillars.day.ganzhi.hangul))).toBe(60);
    const years = rows.map((r) => r.chart.input.year);
    expect(Math.min(...years)).toBeGreaterThanOrEqual(1960);
    expect(Math.max(...years)).toBeLessThanOrEqual(2008);
  });

  it('성격 섹션 본문: 가짓수가 표본의 65% 이상이고 가장 흔한 글이 0.8% 이하다', () => {
    const bodies = rows.map((r) => r.body);
    const personal = rows.map((r) => r.personality.paragraphs[1]!);
    console.log(`[reading-variety] 성격 본문 가짓수 ${distinct(bodies)}(${pct(distinct(bodies) / N)}) 최다 ${pct(topShare(bodies))} · 개인 문단 가짓수 ${distinct(personal)} 최다 ${pct(topShare(personal))}`);
    expect(distinct(bodies) / N).toBeGreaterThanOrEqual(0.65);
    expect(topShare(bodies)).toBeLessThanOrEqual(0.008);
    // 개인 문단(둘째 문단)만 보아도 충분히 갈린다
    expect(distinct(personal) / N).toBeGreaterThanOrEqual(0.45);
    expect(topShare(personal)).toBeLessThanOrEqual(0.015);
  });

  it('같은 일간인 두 사람: 성격 본문이 완전히 같은 쌍이 1.0% 이하이고, 화면 전체의 문장 겹침이 평균 45% 이하다', () => {
    const screen = rows.slice(0, PAIR_N).map((r) => new Set(r.lines.flatMap(longSentences)));
    // 설계안이 예상치로 삼은 원래 방식 — 무료 네 섹션과 머리글·일주 별칭·한눈에 보는 나만, 8자를 넘는 문장
    const FREE = ['personality', 'elements', 'yongsin', 'shinsal'];
    const freeOnly = rows.slice(0, PAIR_N).map(
      (r) =>
        new Set(
          [r.reading.headline, r.reading.dayPillarTitle ?? '', ...r.reading.keyPoints!.map((k) => k.text), ...FREE.flatMap((k) => [section(r, k).summary, ...section(r, k).paragraphs, ...(section(r, k).tips ?? [])])]
            .flatMap((l) => l.split(/(?<=[.!?…])\s+/))
            .map((x) => x.trim())
            .filter((x) => x.length > 8),
        ),
    );
    let same = 0;
    let overlap = 0;
    let freeOverlap = 0;
    const pairs = eachSameDayMasterPair((a, b) => {
      if (rows[a]!.body === rows[b]!.body) same += 1;
      overlap += containment(screen[a]!, screen[b]!);
      freeOverlap += containment(freeOnly[a]!, freeOnly[b]!);
    });
    console.log(
      `[reading-variety] 같은 일간 ${pairs}쌍: 성격 본문 같음 ${same}쌍(${pct(same / pairs)}) · 화면 전체 문장 겹침 ${pct(overlap / pairs)} · 무료 섹션만(설계안의 원래 방식, 예상치 50%) ${pct(freeOverlap / pairs)}`,
    );
    expect(pairs).toBeGreaterThan(20000);
    expect(same / pairs).toBeLessThanOrEqual(0.01);
    expect(overlap / pairs).toBeLessThanOrEqual(0.45);
  });

  it('머리글: 60일주에서 60가지이고 모두 40자 이하다', () => {
    const heads = sixty.map((chart) => buildBasicReading(chart, { access: 'none', now: NOW, name: null }).headline);
    expect(distinct(heads)).toBe(60);
    for (const h of heads) expect(h.length, h).toBeLessThanOrEqual(40);
    for (const h of heads) expect(h.trim().length, h).toBeGreaterThan(0);
  });

  it('한눈에 보는 나: 다섯 줄 조합이 480가지 이상이고 가장 흔한 조합이 2.2% 이하이며, 줄마다 근거가 있다', () => {
    const combos = rows.map((r) => r.reading.keyPoints!.map((k) => k.text).join('|'));
    console.log(`[reading-variety] 한눈에 보는 나 조합 ${distinct(combos)} 최다 ${pct(topShare(combos))}`);
    expect(distinct(combos)).toBeGreaterThanOrEqual(480);
    expect(topShare(combos)).toBeLessThanOrEqual(0.022);
    const problems: string[] = [];
    for (const r of rows) {
      const kp = r.reading.keyPoints!;
      if (kp.map((k) => k.label).join('|') !== '성격|잘하는 것|조심할 것|필요한 것|행운 포인트') problems.push(`${r.where}: 라벨 ${kp.map((k) => k.label).join('|')}`);
      for (const k of kp) if (!k.text.trim() || !k.basis?.trim()) problems.push(`${r.where}: ${k.label} 의 글이나 근거가 비어 있다`);
      // 근거는 그 줄을 고른 사주 사실이다 — 잘하는 것은 월지 십성, 조심할 것은 가장 큰 십성 무리
      if (!kp[1]!.basis!.includes(r.chart.pillars.month.branch.tenGod)) problems.push(`${r.where}: 잘하는 것의 근거 ${kp[1]!.basis}`);
      if (!kp[2]!.basis!.includes(rankTenGodGroups(r.chart)[0]!)) problems.push(`${r.where}: 조심할 것의 근거 ${kp[2]!.basis}`);
    }
    expect(head(problems)).toEqual([]);
  });

  it('잠긴 섹션의 요약: 재물 8가지·연애 13가지·직업 36가지 이상이고 한 문장에 쏠리지 않는다', () => {
    const LIMITS = { wealth: { min: 8, top: 0.35, chars: 55 }, love: { min: 13, top: 0.17, chars: 55 }, career: { min: 36, top: 0.08, chars: 70 } } as const;
    for (const [key, limit] of Object.entries(LIMITS)) {
      const xs = rows.map((r) => section(r, key).summary);
      const longest = Math.max(...xs.map((x) => x.length));
      console.log(`[reading-variety] ${key} 요약 가짓수 ${distinct(xs)} 최다 ${pct(topShare(xs))} 최대 ${longest}자`);
      expect(distinct(xs), key).toBeGreaterThanOrEqual(limit.min);
      expect(topShare(xs), key).toBeLessThanOrEqual(limit.top);
      expect(longest, `${key}: ${xs.find((x) => x.length === longest)}`).toBeLessThanOrEqual(limit.chars);
    }
  });

  it('잠긴 섹션의 사실 한 줄: 어느 섹션도 한 문장이 4%를 넘게 되풀이되지 않는다', () => {
    for (const key of PAID) {
      const xs = rows.map((r) => section(r, key).lockFact!);
      console.log(`[reading-variety] ${key} 사실 한 줄 가짓수 ${distinct(xs)} 최다 ${pct(topShare(xs))}`);
      expect(topShare(xs), key).toBeLessThanOrEqual(0.04);
    }
  });
});

describe('무료 사주 풀이 — 분량이 늘지 않는다', () => {
  it('성격 섹션 본문은 공백 제외 평균 425자, 최대 510자 이하다', () => {
    const xs = rows.map((r) => len(r.body));
    const longest = rows[xs.indexOf(Math.max(...xs))]!;
    console.log(`[reading-variety] 성격 본문 평균 ${avg(xs).toFixed(1)}자 최대 ${Math.max(...xs)}자 최소 ${Math.min(...xs)}자`);
    expect(avg(xs)).toBeLessThanOrEqual(425);
    expect(Math.max(...xs), longest.where).toBeLessThanOrEqual(510);
    // 문단은 일간 문단, 개인 문단, 보완할 점의 세 개다
    expect(head(rows.filter((r) => r.personality.paragraphs.length !== 3).map((r) => r.where))).toEqual([]);
  });

  it('화면 전체(머리글, 한눈에 보는 나, 총평을 뺀 모든 섹션, 잠긴 섹션의 사실 한 줄)는 평균 2,500자, 최대 2,800자 이하다', () => {
    const xs = rows.map((r) => len(r.lines.join('')));
    const longest = rows[xs.indexOf(Math.max(...xs))]!;
    const lockedOnly = rows.map((r) => r.reading.sections.filter((s) => s.locked).reduce((sum, s) => sum + len(s.summary + s.paragraphs.join('')), 0));
    const bySection = ['personality', 'elements', 'yongsin', 'shinsal', ...PAID].map((key) => {
      const sizes = rows.map((r) => len([section(r, key).summary, ...section(r, key).paragraphs, ...(section(r, key).tips ?? [])].join('')));
      return `${key} ${avg(sizes).toFixed(0)}`;
    });
    console.log(`[reading-variety] 화면 전체 평균 ${avg(xs).toFixed(0)}자 최대 ${Math.max(...xs)}자 · 잠긴 섹션에서 보이는 글 평균 ${avg(lockedOnly).toFixed(0)}자 최대 ${Math.max(...lockedOnly)}자 · 섹션별 평균 ${bySection.join(', ')}`);
    // 상한을 넘으면 숫자를 올리지 말고 위 출력의 섹션별 평균에서 어느 섹션이 길어졌는지 본다
    expect(avg(xs)).toBeLessThanOrEqual(2500);
    expect(Math.max(...xs), longest.where).toBeLessThanOrEqual(2800);
    expect(avg(lockedOnly)).toBeLessThanOrEqual(820);
  });
});

describe('무료 사주 풀이 — 유료 경계', () => {
  it('잠긴 일곱 섹션은 허용된 칸만 갖고, 본문은 220자 이하의 사실 한 줄 하나다', () => {
    const problems: string[] = [];
    let longest = 0;
    for (const r of rows) {
      const locked = r.reading.sections.filter((s) => s.locked);
      if (locked.map((s) => s.key).join(',') !== PAID.join(',')) problems.push(`${r.where}: 잠긴 섹션 ${locked.map((s) => s.key).join(',')}`);
      for (const s of locked) {
        const extra = Object.keys(s).filter((k) => !LOCKED_ALLOWED.includes(k));
        if (extra.length) problems.push(`${r.where} ${s.key}: 남은 칸 ${extra.join(',')}`);
        for (const gone of ['basis', 'score', 'keywords', 'tips', 'points'] as const) if (s[gone] !== undefined) problems.push(`${r.where} ${s.key}.${gone}`);
        if (typeof s.lockFact !== 'string' || s.paragraphs.length !== 1 || s.paragraphs[0] !== s.lockFact) problems.push(`${r.where} ${s.key}: 본문이 사실 한 줄과 다르다`);
        else {
          longest = Math.max(longest, s.lockFact.length);
          if (s.lockFact.length > 220) problems.push(`${r.where} ${s.key}: ${s.lockFact.length}자`);
        }
        if (!s.summary.trim()) problems.push(`${r.where} ${s.key}: 요약이 비어 있다`);
      }
    }
    console.log(`[reading-variety] 사실 한 줄 최대 ${longest}자`);
    expect(head(problems)).toEqual([]);
  });

  it('무료 응답에 사주분석서에만 두는 일주 문단과 일간 둘째·셋째 문단의 문장이 없다', () => {
    const problems: string[] = [];
    let checked = 0;
    for (const r of rows) {
      const all = bare(JSON.stringify(r.reading.sections));
      const dm = DAY_MASTERS[r.chart.dayMaster.index]!;
      // 일간 이름이 든 문장은 이름(또는 생략)으로 바뀌어 나가므로 견주지 않는다
      const dmName = dm.name.slice(0, 2);
      for (const paragraph of [dm.personality[1]!, dm.personality[2]!, DAY_PILLARS[r.chart.pillars.day.ganzhi.index]!.personality]) {
        const targets = longSentences(bare(paragraph)).filter((x) => !x.includes(dmName));
        if (targets.length === 0) problems.push(`${r.where}: 견줄 문장이 없는 문단 — ${paragraph.slice(0, 30)}`);
        for (const x of targets) {
          checked += 1;
          if (all.includes(x)) problems.push(`${r.where}: ${x}`);
        }
      }
    }
    console.log(`[reading-variety] 무료 응답과 견준 일주 문단·일간 둘째·셋째 문단의 문장 ${checked}개`);
    expect(checked).toBeGreaterThan(8000);
    expect(head(problems)).toEqual([]);
  });

  it("잠긴 응답(access 'none'·'mini')에 유료 섹션 본문과 해 볼 일의 문장이 한 건도 없다", () => {
    const problems: string[] = [];
    let checked = 0;
    for (const r of rows.slice(0, BOUNDARY_N)) {
      const full = buildBasicReading(r.chart, { access: 'full', now: NOW, name: null }).sections;
      if (full.some((s) => s.locked || s.lockFact !== undefined)) problems.push(`${r.where}: 열린 응답에 잠금 칸이 있다`);
      const mini = buildBasicReading(r.chart, { access: 'mini', now: NOW, name: null }).sections;
      const responses = [
        { access: 'none', text: bare(JSON.stringify(r.reading.sections)), keys: PAID },
        { access: 'mini', text: bare(JSON.stringify(mini)), keys: mini.filter((s) => s.locked).map((s) => s.key) },
      ];
      if (responses[1]!.keys.join(',') !== 'health,tenGods,daeun,year2027') problems.push(`${r.where}: mini 의 잠긴 섹션 ${responses[1]!.keys.join(',')}`);
      for (const { access, text, keys } of responses) {
        for (const s of full.filter((x) => keys.includes(x.key))) {
          for (const line of [...s.paragraphs, ...(s.tips ?? [])]) {
            for (const x of longSentences(bare(line))) {
              checked += 1;
              if (text.includes(x)) problems.push(`${r.where} ${access} ${s.key}: ${x}`);
            }
          }
        }
      }
    }
    console.log(`[reading-variety] 잠긴 응답과 견준 유료 문장 ${checked}개(${BOUNDARY_N}건, access none·mini)`);
    expect(checked).toBeGreaterThan(15000);
    expect(head(problems)).toEqual([]);
  });

  it('한 화면에서 사실 한 줄, 무료 섹션의 문장, 요약 가운데 12자를 넘는 같은 문장이 없다', () => {
    const problems: string[] = [];
    for (const r of rows) {
      const seen = new Set<string>();
      for (const x of r.lines.flatMap((l) => l.split(/(?<=[.!?…])\s+/)).map((s) => s.trim())) {
        if (x.length <= 12) continue;
        if (seen.has(x)) problems.push(`${r.where}: ${x}`);
        seen.add(x);
      }
      // 사실 한 줄은 그 섹션의 요약을 되풀이하지 않는다
      for (const s of r.reading.sections.filter((x) => x.locked)) if (bare(s.lockFact!).includes(bare(s.summary))) problems.push(`${r.where} ${s.key}: 사실 한 줄이 요약을 담고 있다`);
    }
    expect(head(problems)).toEqual([]);
  });

  it('사주분석서 성격 장에는 일간 세 문단과 일주 문단이 모두 있고, 일지의 십성은 일주 문단만 말한다(60일주)', () => {
    for (const chart of sixty) {
      const where = `${chart.pillars.day.ganzhi.hangul}일주`;
      const chapter = buildSajuAnalysis(chart, NOW, null).find((s) => s.key === 'personality')!;
      const text = bare(chapter.paragraphs.join('\n'));
      const dm = DAY_MASTERS[chart.dayMaster.index]!;
      const dmName = dm.name.slice(0, 2);
      expect(dm.personality, where).toHaveLength(3);
      for (const paragraph of [...dm.personality, DAY_PILLARS[chart.pillars.day.ganzhi.index]!.personality]) {
        const targets = longSentences(bare(paragraph)).filter((x) => !x.includes(dmName));
        expect(targets.length, `${where}: ${paragraph.slice(0, 30)}`).toBeGreaterThan(0);
        for (const x of targets) expect(text.includes(x), `${where}: ${x}`).toBe(true);
      }
      expect(chapter.paragraphs.join('\n'), where).not.toContain('일지에 놓인');
      const free = buildBasicReading(chart, { access: 'none', now: NOW, name: null }).sections.find((s) => s.key === 'personality')!;
      expect(chapter.paragraphs.length, where).toBeGreaterThan(free.paragraphs.length);
    }
  });
});

describe('무료 사주 풀이 — 글이 사주 사실과 맞고 조립 흔적이 없다', () => {
  it('성격 섹션: 개인 문단과 근거 줄이 일지·월지의 십성, 세력이 큰 두 무리, 강약을 담는다', () => {
    const problems: string[] = [];
    let hiddenGroup = 0;
    for (const r of rows) {
      const chart = r.chart;
      const dayTenGod = chart.pillars.day.branch.tenGod;
      const monthTenGod = chart.pillars.month.branch.tenGod;
      const [g1, g2] = rankTenGodGroups(chart) as [TenGodGroup, TenGodGroup];
      const personal = r.personality.paragraphs[1]!;
      if (!personal.includes(`${dayTenGod}(`) || !personal.includes(`${monthTenGod}(`)) problems.push(`${r.where}: 개인 문단에 일지·월지의 십성이 없다`);
      // 무리는 세력이 큰 순서대로, 짧은 뜻과 함께 나온다
      const at1 = personal.indexOf(`${g1}(`);
      const at2 = personal.indexOf(`${g2}(`);
      if (at1 < 0 || at2 < 0 || at1 > at2) problems.push(`${r.where}: 개인 문단의 무리 순서(${g1}, ${g2})`);
      if ((r.body.match(/달달사주 기준으로/g) ?? []).length !== 1) problems.push(`${r.where}: '달달사주 기준으로'가 한 번이 아니다`);
      // 세력 순위에 든 무리가 글자 수로는 0개일 때만 세는 기준(지장간)을 밝힌다
      const counts = groupCount(chart);
      const hidden = counts[g1] === 0 || counts[g2] === 0;
      if (hidden) hiddenGroup += 1;
      if (hidden !== personal.includes('지장간')) problems.push(`${r.where}: 글자가 없는 무리 안내(${hidden ? '있어야 함' : '없어야 함'})`);
      const basis = r.personality.basis ?? '';
      for (const part of [`일지 ${dayTenGod}`, `월지 ${monthTenGod}`, `가장 큰 십성 무리 ${g1}`, `그다음 ${g2}`, `강약 ${chart.strength.level}`, '달달사주 기준']) {
        if (!basis.includes(part)) problems.push(`${r.where}: 근거 줄에 '${part}'가 없다`);
      }
      if (!chart.hourKnown !== basis.includes('여섯 글자')) problems.push(`${r.where}: 시간 모름 안내`);
    }
    console.log(`[reading-variety] 세력 1·2위 무리가 글자 0개인 사주 ${hiddenGroup}건`);
    expect(head(problems)).toEqual([]);
  });

  it('화면의 모든 줄: 채워지지 않은 토큰·undefined·겹친 괄호·겹친 공백이 없고, 용어 뒤의 조사가 받침에 맞다', () => {
    const TEN_GODS = '비견|겁재|식신|상관|편재|정재|편관|정관|편인|정인';
    const TERMS = '비겁|식상|재성|관성|인성|일간|일지|월지|십성|용신|대운|신살|오행|배우자성';
    const particleRe = new RegExp(`(^|[^가-힣])(${TEN_GODS}|${TERMS})([은는이가을를과와])(?=[\\s,])`, 'g');
    const problems: string[] = [];
    for (const r of rows) {
      for (const line of r.lines) {
        if (/undefined|null|NaN|\{|\}| {2,}|\(\(|\)\)|\(\)|[가-힣]\( | \)|님/.test(line)) problems.push(`${r.where}: ${line.slice(0, 80)}`);
        if (/태도으로|모습로|모습가/.test(line)) problems.push(`${r.where}: 틀과 조각의 조사 — ${line.slice(0, 80)}`);
        // 괄호 속 뜻풀이를 지운 뒤, 용어 바로 뒤의 조사를 본다('정인(배움·도움)은' → '정인은')
        for (const m of bare(line).matchAll(particleRe)) {
          const ok = hasBatchim(m[2]!) ? '은이을과'.includes(m[3]!) : '는가를와'.includes(m[3]!);
          if (!ok) problems.push(`${r.where}: 조사 '${m[2]}${m[3]}' — ${line.slice(0, 80)}`);
        }
      }
    }
    expect(head(problems)).toEqual([]);
  });

  it('본문에서 명리학 용어가 처음 나오는 자리에는 뜻풀이 괄호가 붙는다', () => {
    const WORDS = ['일간', '일지', '월지', '천간', '지장간', '오행', '십성', '용신', '대운', '신살', '배우자성', '비겁', '식상', '재성', '관성', '인성'];
    const res = WORDS.map((w) => [w, new RegExp(`(^|[^가-힣])${w}(?=[(은는이가을를의에과와도로으만]|[^가-힣]|$)`)] as const);
    const problems: string[] = [];
    let firsts = 0;
    for (const r of rows) {
      const seen = new Set<string>();
      // 화면 순서대로(총평은 '한눈에 보는 나' 카드가 대신한다) 본문 문단만 — 요약은 직접 뜻을 적는다
      for (const s of r.reading.sections.filter((x) => x.key !== 'overview')) {
        for (const text of s.paragraphs) {
          // 괄호 안의 글은 지우고 괄호가 열리는 자리만 남긴다(뜻풀이 속 낱말은 세지 않는다)
          let depth = 0;
          let out = '';
          for (const ch of text) {
            if (ch === '(') {
              if (depth === 0) out += '(';
              depth += 1;
            } else if (ch === ')') depth = Math.max(0, depth - 1);
            else if (depth === 0) out += ch;
          }
          for (const [w, re] of res) {
            if (seen.has(w)) continue;
            const m = re.exec(out);
            if (!m) continue;
            seen.add(w);
            firsts += 1;
            const after = m.index + m[1]!.length + w.length;
            if (out[after] !== '(') problems.push(`${r.where} ${s.key}: '${w}'에 뜻이 없다 — ${out.slice(Math.max(0, after - 20), after + 20)}`);
          }
        }
      }
    }
    expect(firsts).toBeGreaterThan(N * 10);
    expect(head(problems)).toEqual([]);
  });
});
