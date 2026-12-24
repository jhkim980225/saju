/**
 * 잠금 경계 — 사주 풀이·신년운세·궁합의 잠긴 응답에 유료 값(본문·근거 줄·점수·키워드·해 볼 일)이 남지 않고,
 * 본문 자리에는 '사실 한 줄'(lockFact)만 실리는지 화면별로 본다. 잠금 함수 자체는 lock-core.test.ts, 타로는 tarot.test.ts 가 본다.
 * 유료 범위는 서버가 자른다 — 웹이 가리는 방식이 아니므로 응답 JSON 을 그대로 검사한다.
 */
import { calculateCompatibility, calculateSaju, type BirthInput } from '@saju/core';
import type { CompatLens, ReadingSection } from '@saju/shared';
import { describe, expect, it } from 'vitest';
import { buildBasicReading, buildCompatibilitySections, buildYearlyFortune } from '../src/modules/interpretation/reading.js';

const NOW = new Date('2026-10-15T03:00:00Z');
/** 잠긴 섹션에 실릴 수 있는 칸 — 신년운세 분야만 score 를 더 갖는다 */
const ALLOWED = ['key', 'title', 'summary', 'paragraphs', 'toc', 'lockFact', 'locked', 'unlockProductId'];
const FACT_MAX = 220;
const GROUPS = ['비겁', '식상', '재성', '관성', '인성'] as const;

/** 1990-01-01 부터 60일 — 일주 60개를 한 번씩(plain-reading.test.ts 와 같은 표본) */
const births: BirthInput[] = Array.from({ length: 60 }, (_, i) => {
  const d = new Date(Date.UTC(1990, 0, 1 + i));
  return { calendar: 'solar', year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: i % 3 === 0 ? null : 9 + (i % 12), minute: i % 3 === 0 ? null : 0, gender: i % 2 ? 'male' : 'female' };
});

/** 잠긴 섹션 하나가 허용 목록의 칸만 갖고, 문단이 사실 한 줄 하나인지 */
function expectLocked(s: ReadingSection, where: string, allowed = ALLOWED) {
  for (const key of Object.keys(s)) expect(allowed, `${where} ${s.key}.${key}`).toContain(key);
  expect(s.locked, where).toBe(true);
  expect(typeof s.unlockProductId, where).toBe('string');
  expect(typeof s.lockFact, `${where} ${s.key}`).toBe('string');
  const fact = s.lockFact!;
  expect(fact.trim().length, where).toBeGreaterThan(0);
  expect(s.paragraphs, `${where} ${s.key}`).toEqual([fact]);
  expect(fact, where).not.toMatch(/…|\.\.\./);
  expect(fact, where).not.toMatch(/undefined|null|NaN|\{|\}| {2,}/);
  expect(fact, where).toMatch(/요\.$/);
  expect(fact.length, `${where} ${s.key}: ${fact}`).toBeLessThanOrEqual(FACT_MAX);
}

/** 괄호 안의 글을 지운다 — 뜻풀이 속 낱말은 '화면에 나온 용어'로 치지 않는다(괄호가 열리는 자리는 남긴다) */
function outsideParens(text: string): string {
  let depth = 0;
  let out = '';
  for (const ch of text) {
    if (ch === '(') {
      if (depth === 0) out += '(';
      depth += 1;
    } else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0) out += ch;
  }
  return out;
}

/** 괄호와 그 안의 글을 모두 지운다 — 용어 뜻이 붙는 자리가 화면마다 달라도 같은 문장인지 견줄 수 있게 */
const bare = (text: string) => outsideParens(text).replace(/\(/g, '');
/** 유료 문단이 잠긴 응답에 남았는지 견줄 때 쓰는 앞머리(괄호를 지운 24자) */
const lead = (paragraph: string) => bare(paragraph).slice(0, 24);

describe('사주 풀이 — 잠긴 섹션은 사실 한 줄만', () => {
  for (const access of ['none', 'mini'] as const) {
    for (const name of ['서윤', '']) {
      it(`60일주 · access ${access} · 이름 ${name ? '있음' : '없음'}`, () => {
        for (const birth of births) {
          const chart = calculateSaju(birth);
          const where = `${birth.year}-${birth.month}-${birth.day} ${access}`;
          const sections = buildBasicReading(chart, { access, now: NOW, name }).sections;
          const locked = sections.filter((s) => s.locked);
          expect(locked.map((s) => s.key)).toEqual(access === 'none' ? ['wealth', 'love', 'career', 'health', 'tenGods', 'daeun', 'year2027'] : ['health', 'tenGods', 'daeun', 'year2027']);
          for (const s of locked) {
            expectLocked(s, where);
            expect(s.toc!.length, `${where} ${s.key}`).toBeGreaterThanOrEqual(2);
            expect(s.toc!.length, `${where} ${s.key}`).toBeLessThanOrEqual(4);
            if (!name) expect(s.lockFact, where).not.toContain('님');
          }
          // 대운의 사실 한 줄은 유료 본문의 첫 문장(용어 설명)을 잘라 쓴 것이 아니다
          expect(sections.find((s) => s.key === 'daeun')!.lockFact).not.toMatch(/^대운은 태어난 달의 기둥에서/);
          // 열린 섹션에는 잠금 칸이 없다
          for (const s of sections.filter((x) => !x.locked)) expect(s.lockFact, `${where} ${s.key}`).toBeUndefined();

          // 십성 무리 이름이 사실 한 줄에 처음 나올 때는 뜻이 붙는다(앞의 본문이나 요약에서 이미 나왔으면 이름만)
          let before = '';
          for (const s of sections.filter((x) => x.key !== 'overview')) {
            if (s.locked) {
              const fact = outsideParens(s.lockFact!);
              const prior = outsideParens(`${before} ${s.summary}`);
              for (const g of GROUPS) {
                const at = fact.indexOf(g);
                if (at < 0 || prior.includes(g)) continue;
                expect(fact[at + g.length], `${where} ${s.key}: '${g}'에 뜻이 없다 — ${s.lockFact}`).toBe('(');
              }
            }
            before += ` ${s.summary} ${s.paragraphs.join(' ')}`;
          }
        }
      });
    }
  }

  it("access 'full' 에는 잠긴 섹션과 사실 한 줄이 없고, 근거 줄과 점수가 그대로 있다", () => {
    for (const birth of births) {
      const sections = buildBasicReading(calculateSaju(birth), { access: 'full', now: NOW, name: '서윤' }).sections;
      expect(sections.some((s) => s.locked)).toBe(false);
      expect(sections.some((s) => s.lockFact !== undefined)).toBe(false);
      const wealth = sections.find((s) => s.key === 'wealth')!;
      expect(typeof wealth.basis).toBe('string');
      expect(typeof wealth.score).toBe('number');
    }
  });

  it("access 'mini' 에서 열린 재물·연애·직업의 본문은 'full' 과 같다", () => {
    for (const birth of births) {
      const chart = calculateSaju(birth);
      const mini = buildBasicReading(chart, { access: 'mini', now: NOW, name: '서윤' }).sections;
      const full = buildBasicReading(chart, { access: 'full', now: NOW, name: '서윤' }).sections;
      for (const key of ['wealth', 'love', 'career']) {
        expect(mini.find((s) => s.key === key), key).toEqual(full.find((s) => s.key === key));
      }
    }
  });

  it('잠긴 응답에 유료 본문의 문장이 남지 않는다', () => {
    for (const birth of births.slice(0, 20)) {
      const chart = calculateSaju(birth);
      const none = bare(JSON.stringify(buildBasicReading(chart, { access: 'none', now: NOW, name: '서윤' }).sections));
      const full = buildBasicReading(chart, { access: 'full', now: NOW, name: '서윤' }).sections;
      for (const s of full.filter((x) => ['wealth', 'love', 'career', 'health', 'tenGods', 'daeun', 'year2027'].includes(x.key))) {
        for (const p of s.paragraphs) expect(none.includes(lead(p)), `${s.key}: ${lead(p)}`).toBe(false);
        if (s.basis) expect(none.includes(bare(s.basis)), `${s.key} basis`).toBe(false);
      }
    }
  });

  it('일간이 같아도 원국이 다르면 재물과 대운의 사실 한 줄이 다르다', () => {
    const charts = births.map((b) => calculateSaju(b));
    const pair = charts.flatMap((a, i) => charts.slice(i + 1).map((b) => [a, b] as const)).find(([a, b]) => a.dayMaster.index === b.dayMaster.index)!;
    expect(pair).toBeTruthy();
    const facts = pair.map((chart) => {
      const sections = buildBasicReading(chart, { access: 'none', now: NOW, name: '' }).sections;
      return { wealth: sections.find((s) => s.key === 'wealth')!.lockFact, daeun: sections.find((s) => s.key === 'daeun')!.lockFact };
    });
    expect(facts[0]!.wealth).not.toBe(facts[1]!.wealth);
    expect(facts[0]!.daeun).not.toBe(facts[1]!.daeun);
  });
});

describe('신년운세 — 잠긴 분야는 점수와 사실 한 줄만', () => {
  const AREAS = ['wealth', 'love', 'career', 'health'];

  it('60일주 × 2027·2028년: 분야 4개가 허용 목록 + score 의 칸만 갖고 사실 한 줄이 서로 다르다', () => {
    for (const year of [2027, 2028]) {
      for (const birth of births) {
        const where = `${birth.year}-${birth.month}-${birth.day} ${year}`;
        const r = buildYearlyFortune(calculateSaju(birth), year, false, birth.day % 2 ? '서윤' : null);
        expect(r.locked).toBe(true);
        const locked = r.sections.filter((s) => s.locked);
        expect(locked.map((s) => s.key)).toEqual(AREAS);
        for (const s of locked) {
          expectLocked(s, where, [...ALLOWED, 'score']);
          expect(typeof s.score, where).toBe('number');
          expect(s.unlockProductId).toBe(`report_newyear_${year}`);
          expect(s.toc, where).toHaveLength(3);
          for (const gone of ['basis', 'tips', 'keywords', 'points'] as const) expect(s[gone], `${where} ${s.key}.${gone}`).toBeUndefined();
        }
        expect(new Set(locked.map((s) => s.lockFact)).size, where).toBe(4);
        // 네 장의 카드에 12자를 넘는 같은 문장이 되풀이되지 않는다
        const sentences = locked.flatMap((s) => s.lockFact!.split(/(?<=[.!?])\s+/)).filter((x) => x.length > 12);
        expect(new Set(sentences).size, `${where}: ${sentences.join(' / ')}`).toBe(sentences.length);
        // 무료 총운은 잠기지 않는다
        expect(r.sections[0]!.key).toBe('total');
        expect(r.sections[0]!.locked).toBeUndefined();
      }
    }
  });

  it('잠긴 응답에 열린 분야 본문의 문장이 없다', () => {
    for (const birth of births.slice(0, 20)) {
      const chart = calculateSaju(birth);
      const locked = bare(JSON.stringify(buildYearlyFortune(chart, 2027, false, '서윤').sections));
      const open = buildYearlyFortune(chart, 2027, true, '서윤').sections.filter((s) => AREAS.includes(s.key));
      expect(open.some((s) => s.locked || s.lockFact !== undefined)).toBe(false);
      for (const s of open) for (const p of s.paragraphs) expect(locked.includes(lead(p)), `${s.key}: ${lead(p)}`).toBe(false);
    }
  });

  it('열린 분야: 점수가 50 미만이면 문단이 하나이고 지지 문장(한편 …)을 붙이지 않는다', () => {
    let low = 0;
    for (const birth of births) {
      const r = buildYearlyFortune(calculateSaju(birth), 2027, true, null);
      for (const s of r.sections.filter((x) => AREAS.includes(x.key))) {
        if (s.score! >= 50) continue;
        low += 1;
        expect(s.paragraphs, s.key).toHaveLength(1);
        expect(s.paragraphs[0]).not.toMatch(/^한편 /);
      }
    }
    expect(low).toBeGreaterThan(20);
  });
});

describe('궁합 — 잠긴 섹션은 사실 한 줄만', () => {
  const charts = births.map((b) => calculateSaju(b));
  const pairs = Array.from({ length: 30 }, (_, i) => [charts[i]!, charts[59 - i]!] as const);
  const LENSES: CompatLens[] = ['romance', 'work', 'boss', 'fan'];

  it('모두 잠김: lens·strengths·cautions·advice 가 허용 목록의 칸만 갖고, 궁합 핵심의 나머지 세 섹션은 응답에 없다', () => {
    pairs.forEach(([a, b], i) => {
      for (const lens of LENSES) {
        const names = i % 2 ? { a: '서윤', b: '지후' } : { a: '나', b: '상대' };
        const built = buildCompatibilitySections(a, b, calculateCompatibility(a, b), names, { unlocked: false, lensUnlocked: false, lens, swap: i % 3 === 0 });
        const where = `쌍 ${i} ${lens}`;
        expect(built.sections.map((s) => s.key), where).toEqual(['summary', 'lens', 'strengths', 'cautions', 'advice']);
        const locked = built.sections.filter((s) => s.locked);
        expect(locked.map((s) => s.key)).toEqual(['lens', 'strengths', 'cautions', 'advice']);
        for (const s of locked) {
          expectLocked(s, where);
          for (const gone of ['basis', 'tips', 'score', 'keywords', 'points'] as const) expect(s[gone], `${where} ${s.key}.${gone}`).toBeUndefined();
          expect(s.unlockProductId).toBe(s.key === 'lens' ? 'report_compat_mini' : 'report_compat');
        }
        const lensSec = locked[0]!;
        expect(lensSec.lockFact, where).toMatch(/에 해당해요/);
        expect(lensSec.lockFact).not.toBe(lensSec.summary);
        expect(lensSec.toc, where).toHaveLength(5);
        const json = JSON.stringify(built);
        for (const key of ['lensTalk', 'lensPace', 'lensClash']) expect(json.includes(key), `${where} ${key}`).toBe(false);
        // 사실 한 줄은 화면 위 점수 카드에 이미 보이는 등급 이름을 되풀이하지 않는다
        for (const s of locked) expect(s.lockFact!.includes(built.gradeLabel), `${where} ${s.key}`).toBe(false);
        // 잠긴 네 장의 카드에 같은 문장이 되풀이되지 않는다
        expect(new Set(locked.map((s) => s.lockFact)).size, where).toBe(4);
      }
    });
  });

  it('미니 궁합만 열림: 궁합 핵심 네 섹션이 전체 열림과 같고, 나머지 세 섹션은 잠겨 있다', () => {
    pairs.forEach(([a, b], i) => {
      for (const lens of LENSES) {
        const r = calculateCompatibility(a, b);
        const names = { a: '서윤', b: '지후' };
        const mini = buildCompatibilitySections(a, b, r, names, { unlocked: false, lensUnlocked: true, lens }).sections;
        const full = buildCompatibilitySections(a, b, r, names, { unlocked: true, lensUnlocked: true, lens }).sections;
        expect(mini.map((s) => s.key), `쌍 ${i} ${lens}`).toEqual(['summary', 'lens', 'lensTalk', 'lensPace', 'lensClash', 'strengths', 'cautions', 'advice']);
        for (const key of ['lens', 'lensTalk', 'lensPace', 'lensClash']) {
          const m = mini.find((s) => s.key === key)!;
          expect(m.locked).toBeUndefined();
          expect(m.lockFact).toBeUndefined();
          expect(m.paragraphs, `쌍 ${i} ${lens} ${key}`).toEqual(full.find((s) => s.key === key)!.paragraphs);
        }
        expect(mini.find((s) => s.key === 'lensClash')!.tips).toHaveLength(3);
        expect(mini.filter((s) => s.locked).map((s) => s.key)).toEqual(['strengths', 'cautions', 'advice']);
        expect(full.some((s) => s.locked || s.lockFact !== undefined)).toBe(false);
      }
    });
  });

  it('잠긴 응답에 유료 섹션 본문의 문장이 없다', () => {
    pairs.forEach(([a, b]) => {
      const r = calculateCompatibility(a, b);
      const names = { a: '서윤', b: '지후' };
      const locked = bare(JSON.stringify(buildCompatibilitySections(a, b, r, names, { unlocked: false, lensUnlocked: false, lens: 'romance' }).sections));
      const full = buildCompatibilitySections(a, b, r, names, { unlocked: true, lensUnlocked: true, lens: 'romance' }).sections;
      for (const s of full.filter((x) => x.key !== 'summary')) {
        for (const p of [...s.paragraphs, ...(s.tips ?? [])]) expect(locked.includes(lead(p)), `${s.key}: ${lead(p)}`).toBe(false);
      }
    });
  });
});
