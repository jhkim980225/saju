/**
 * 택일 이유·타로의 사주 결합 문장 — 처음 접하는 성인도 읽히는 글인지 회귀 검사(docs/PLAIN_KOREAN.md).
 * 화면에 그대로 보이는 글만 모은다. 정식 용어는 써도 되지만(처음 나올 때 뜻을 붙인다) 한자는 정의 자리의 괄호에만,
 * 글자별 근거는 basis·term('사주로 보면'·'옛 달력·사주 용어로 보면' 접힘)에 있어야 한다.
 */
import { calculateSaju, parseYmd, selectTaekilDays, taekilDateRange, ymdKey, type BirthInput, type TaekilPurpose } from '@saju/core';
import { describe, expect, it } from 'vitest';
import { CHAT_COUNSELORS, TAROT_FOCUS_KEYS, TAROT_LINK_PAIRS, type ChatCounselor, type TarotFocus, type TarotSpread, type TarotTopic } from '@saju/shared';
import { ruleBasedAnswer } from '../src/modules/chat/service.js';
import { buildSections, dayDtos, headlineOf, lockedSections, type TaekilTextContext } from '../src/modules/taekil/content.js';
import { buildTarotReading } from '../src/modules/tarot/reading.js';

/** 12가지 사주 — 일간·띠·용신이 골고루 섞이게 */
const births: BirthInput[] = Array.from({ length: 12 }, (_, i) => {
  const d = new Date(Date.UTC(1984 + i * 3, i, 3 + i * 2));
  return { calendar: 'solar', year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: i % 4 === 0 ? null : 6 + i, minute: i % 4 === 0 ? null : 10, gender: i % 2 ? 'male' : 'female' };
});

/** 낱말 첫머리에서만 — '상관없이' 같은 일상어는 걸리지 않게 */
const word = (j: string) => new RegExp(`(^|[^가-힣])${j}`);
// 2026-10-16 문체 기준 개정 — 정식 명리학·택일 용어는 본문에 써도 된다(처음 나올 때 뜻을 붙인다). 여기서는 '당신'만 막는다.
const SAJU_JARGON = ['당신'];
const TAEKIL_JARGON: string[] = [];

function expectPlain(lines: string[], where: string, extra: string[] = []) {
  for (const line of lines) {
    expect(line.replace(/\([一-鿿·]+\)/g, ''), where).not.toMatch(/[一-鿿]/); // 한자는 정의 자리의 괄호 한자만 허용
    for (const j of [...SAJU_JARGON, ...extra]) expect(word(j).test(line), `${where}: '${j}' — ${line}`).toBe(false);
    expect(line, where).not.toMatch(/undefined|null|NaN|\{|\}|\s{2,}|님님|이\(가\)|을\(를\)|은\(는\)/);
    expect(line.trim(), where).toBe(line);
  }
}

/** 문장 단위로 쪼개 같은 문장이 되풀이되지 않는지 */
function expectNoRepeat(lines: string[], where: string) {
  const seen = new Set<string>();
  for (const s of lines.flatMap((l) => l.split(/(?<=[.!?])\s+/)).map((x) => x.trim()).filter((x) => x.length > 14)) {
    expect(seen.has(s), `${where}: 반복 — ${s}`).toBe(false);
    seen.add(s);
  }
}

const PURPOSES: TaekilPurpose[] = ['move', 'contract', 'exam', 'wedding', 'opening', 'travel'];

describe('택일 — 날짜 이유와 풀이는 뜻을 붙인 용어로, 글자별 근거는 접힌 term·basis 에', () => {
  for (const purpose of PURPOSES) {
    it(`${purpose} — 8가지 사주 × 2달`, { timeout: 60_000 }, () => {
      const dates = taekilDateRange('2026-11-01', '2026-12-30').map(ymdKey);
      births.slice(0, 8).forEach((birth, bi) => {
        const chart = calculateSaju(birth);
        const partner = purpose === 'wedding' ? calculateSaju(births[(bi + 5) % births.length]!) : null;
        const sel = selectTaekilDays(chart, purpose, dates.map(parseYmd), { partner });
        const ctx: TaekilTextContext = { purpose, mode: 'range', profileName: '서윤', partnerName: partner ? '민준' : null, chart, sel };
        const where = `${purpose} ${birth.year}-${birth.month}-${birth.day}`;
        const days = dayDtos(ctx, false);
        const lines: string[] = [headlineOf(sel, purpose)];
        for (const d of days) {
          expect(d.gradeLabel).toMatch(/^(아주 좋은 날|좋은 날|평범한 날|조심할 날|피할 날)$/);
          lines.push(d.summary!, ...(d.dropReason ? [d.dropReason] : []), ...(d.goodHours ?? []));
          for (const r of d.reasons!) {
            lines.push(r.label, r.text);
            // 용어는 term 에만 — 비어 있지 않게
            expect(r.term, where).toBeTruthy();
            expect(r.text, `${where}: ${r.label}`).toMatch(/[요다]\.$/);
          }
          // 같은 날 안에서 같은 문장을 두 번 쓰지 않는다
          expectNoRepeat([d.summary!, ...d.reasons!.map((r) => r.text)], `${where} ${d.date}`);
          expect(d.basis, where).toMatch(/^일진 .+ · 건제12신 .+ · (황도|흑도) /);
          if (d.goodHours) for (const h of d.goodHours) expect(h).toMatch(/^(오전|오후|낮) \d+(시)?~((오전|오후|낮) )?\d+시$/);
        }
        const sections = buildSections(ctx);
        for (const s of sections) lines.push(s.title, s.summary, ...s.paragraphs);
        for (const s of lockedSections(ctx, 'report_taekil')) lines.push(s.summary, ...s.paragraphs);
        expectPlain(lines, where, TAEKIL_JARGON);
        // 섹션 본문은 섹션끼리도 같은 문장을 되풀이하지 않는다
        expectNoRepeat(sections.flatMap((s) => s.paragraphs), where);
        // 근거(basis)에는 용어가 남아 있다 — 궁금한 사람은 펼쳐 본다
        expect(sections[0]!.basis).toMatch(/일주 .+ · 일지 .+ · 일지 충/);
      });
    });
  }
});

describe('타로 — 사주로 본 카드는 일간·오행·용신을 뜻과 함께, 글자별 근거는 basis 에', () => {
  const SPREADS = [
    { spread: 'daily', topic: null, n: 1 },
    { spread: 'yesno', topic: 'yesno', n: 1 },
    { spread: 'three', topic: 'career', n: 3 },
    { spread: 'feelings5', topic: 'feelings', n: 5 },
    { spread: 'reunion5', topic: 'reunion', n: 5 },
    { spread: 'choice', topic: 'choice', n: 3 },
    { spread: 'celtic', topic: 'celtic', n: 10 },
  ] as const;

  for (const name of ['서윤', null]) {
    it(`펼침 7가지 × 12가지 사주 · 이름 ${name ? '있음' : '없음'}`, { timeout: 60_000 }, () => {
      births.forEach((birth, bi) => {
        const chart = calculateSaju(birth);
        for (const sp of SPREADS) {
          for (let k = 0; k < 4; k++) {
            const drawn = Array.from({ length: sp.n }, (_, i) => ({ index: (bi * 7 + k * 19 + i * 11) % 78, orientation: (i + k) % 3 === 0 ? ('reversed' as const) : ('upright' as const) }));
            const r = buildTarotReading({ id: `p${bi}${k}`, spread: sp.spread, topic: sp.topic, drawn, chart, unlocked: true, options: sp.spread === 'choice' ? { a: '지금 회사', b: '새 회사' } : null, name });
            const saju = r.sections.find((s) => s.key === 'saju')!;
            const where = `${sp.spread} ${birth.year}-${birth.month}-${birth.day} ${name ?? '(이름 없음)'}`;
            const visible = [saju.title, saju.summary, ...saju.paragraphs];
            expectPlain(visible, where);
            expectNoRepeat(saju.paragraphs, where);
            if (name) expect(visible.join(' '), where).toContain(`${name}님`);
            else expect(visible.join(' '), where).not.toContain('님');
            // 첫 문단은 결론이 아니라 '무엇을 견줬는지' — 요약(결론)과 같지 않게
            expect(saju.paragraphs[0]).not.toContain(saju.summary);
            expect(saju.basis, where).toMatch(/^일간 .+ · 용신 .+ · 카드 원소 .+달달사주 방식/);
            // 같은 카드를 주어로 두 문장 연달아 쓰지 않는다
            const subjects = saju.paragraphs.map((p) => p.match(/^(.+?)(은|는) /)?.[1] ?? '');
            subjects.forEach((s, i) => i > 0 && s && expect(s, `${where}: ${saju.paragraphs[i]}`).not.toBe(subjects[i - 1]));
            // 총평 — 메이저·마이너 아르카나는 정식 용어로 쓰되 처음 나올 때 뜻을 붙이고, 사주 용어(오행)는 섞지 않는다
            const overview = r.sections.find((s) => s.key === 'overview');
            if (overview) {
              expectPlain(overview.paragraphs, where, ['오행', '일간', '용신']);
              const text = overview.paragraphs.join(' ');
              if (text.includes('메이저 아르카나')) expect(text, where).toMatch(/아르카나\((78장 가운데 )?(인생|일상)/);
            }
          }
        }
      });
    });
  }

  it('궁합 타로 — 두 사람 모두 이름으로, 용어 없이', () => {
    births.slice(0, 6).forEach((birth, bi) => {
      const me = { name: '서윤', chart: calculateSaju(birth) };
      const partner = { name: '민준', chart: calculateSaju(births[bi + 6]!) };
      const drawn = [0, 1, 2, 3, 4].map((i) => ({ index: (bi * 13 + i * 17) % 78, orientation: 'upright' as const }));
      const r = buildTarotReading({ id: `c${bi}`, spread: 'compat', topic: 'compat', drawn, chart: me.chart, unlocked: true, people: { me, partner } });
      const saju = r.sections.find((s) => s.key === 'saju')!;
      const visible = [saju.summary, ...saju.paragraphs];
      expectPlain(visible, `compat ${bi}`);
      expectNoRepeat(saju.paragraphs, `compat ${bi}`);
      expect(visible.join(' ')).toContain('서윤님');
      expect(visible.join(' ')).toContain('민준님');
      expect(saju.basis).toMatch(/서윤 일간 .+·용신 .+ · 민준 일간/);
    });
  });

  it('유료 펼침의 자리 풀이·견주기·이야기·행동 — 조립 흔적과 반복 없이, 켈틱은 고민 분야 다섯 가지와 없음으로', { timeout: 60_000 }, () => {
    const CASES: { spread: TarotSpread; topic: TarotTopic; n: number; focus?: TarotFocus | null }[] = [
      ...(['love', 'career', 'money', 'relation', 'self'] as const).map((topic) => ({ spread: 'three' as const, topic, n: 3 })),
      { spread: 'feelings5', topic: 'feelings', n: 5 },
      { spread: 'reunion5', topic: 'reunion', n: 5 },
      { spread: 'compat', topic: 'compat', n: 5 },
      { spread: 'choice', topic: 'choice', n: 3 },
      ...[...TAROT_FOCUS_KEYS, null].map((focus) => ({ spread: 'celtic' as const, topic: 'celtic' as const, n: 10, focus })),
    ];
    /** 덜 채워진 토큰과 잘못 붙은 조사 */
    const TRACE = /을를|이가 가|은는|」과와|\{|\}|undefined/;
    for (const c of CASES) {
      // 78장이 정·역방향으로 모든 자리에 골고루 놓이게 덱을 돌려 가며 뽑는다
      for (let k = 0; k < 40; k++) {
        const drawn = Array.from({ length: c.n }, (_, i) => ({ index: (k * 7 + i * 11) % 78, orientation: (i + k) % 3 === 0 || k % 5 === 4 ? ('reversed' as const) : ('upright' as const) }));
        const where = `${c.spread} ${c.topic} ${c.focus ?? ''} #${k}`;
        const r = buildTarotReading({ id: `q${k}`, spread: c.spread, topic: c.topic, drawn, chart: null, unlocked: true, options: c.spread === 'choice' ? { a: '지금 회사', b: '새 회사' } : null, focus: c.focus ?? null, question: k % 2 ? '이번 일은 어떻게 될까요?' : null });
        const body = r.sections.filter((s) => s.key.startsWith('pos-') || ['links', 'story', 'actions'].includes(s.key));
        const paragraphs = body.flatMap((s) => s.paragraphs);
        expectPlain([...body.map((s) => s.summary), ...paragraphs], where);
        expectNoRepeat(paragraphs, where);
        for (const p of paragraphs) {
          expect(p, where).not.toMatch(TRACE);
          expect(p, where).toMatch(/[요다]\.$/);
        }
        // 견주기 문단 수 = 쌍의 수 + 기준 안내(양자택일에는 섹션이 없다)
        const links = r.sections.find((s) => s.key === 'links');
        expect(links?.paragraphs.length ?? 0, where).toBe(TAROT_LINK_PAIRS[c.spread] ? TAROT_LINK_PAIRS[c.spread] + 1 : 0);
        expect(r.sections.find((s) => s.key === 'actions')!.paragraphs, where).toHaveLength(3);
        // 행동 문장은 자리 풀이에 다시 나오지 않는다
        const positionText = r.sections.filter((s) => s.key.startsWith('pos-')).flatMap((s) => s.paragraphs).join(' ');
        for (const a of r.sections.find((s) => s.key === 'actions')!.paragraphs) expect(positionText.includes(a.replace(/^[^:—]+(: | — )/, '')), `${where}: ${a}`).toBe(false);
      }
    }
  });

  it('잠긴 사주 섹션은 사실 한 줄만, 용어 근거는 보내지 않는다', () => {
    const r = buildTarotReading({ id: 'L', spread: 'three', topic: 'love', drawn: [{ index: 3, orientation: 'upright' }, { index: 40, orientation: 'reversed' }, { index: 70, orientation: 'upright' }], chart: calculateSaju(births[1]!), unlocked: false, name: '서윤' });
    const saju = r.sections.find((s) => s.key === 'saju')!;
    expect(saju.locked).toBe(true);
    expect(saju.basis).toBeUndefined();
    expect(saju.paragraphs).toEqual([saju.lockFact]);
    expect(saju.lockFact).toMatch(/^서윤님의 일간\(태어난 날의 천간으로, 나 자신을 나타내는 글자\)은 . 기운이고, 달달사주 기준으로/);
    expectPlain([saju.summary, ...saju.paragraphs], 'locked');
  });
});

describe('AI 상담 규칙 기반 답변 — 상담사 말투로 시작·끝, 이름으로, 용어 없이', () => {
  const MESSAGES = ['올해 이직해도 될까요?', '제 성격은 어떤가요?', '연애운이 궁금해요', '요즘 어떻게 지내면 좋을까요?', '돈 관리는 어떻게 할까요?'];
  /** 마지막 문단(오늘 할 한 가지)의 높임 단계 — 진은 합쇼체, 재는 반말, 나머지는 해요체(test/counselors.test.ts) */
  const LAST: Record<ChatCounselor, RegExp> = { jin: /^정리하면, .+니다\.$/, jae: /[^요다]\.$/, mong: /…\s.+요\.$/, do: /요\.$/ };
  for (const name of ['서윤', '나']) {
    it(`12가지 사주 × 질문 5개 × 상담사 4 · 이름 '${name}'`, { timeout: 60_000 }, () => {
      for (const birth of births) {
        const chart = calculateSaju(birth);
        for (const m of MESSAGES) {
          for (const counselor of CHAT_COUNSELORS) {
            const text = ruleBasedAnswer(chart, m, 'none', name, undefined, counselor);
            const paras = text.split('\n\n');
            const where = `${birth.year}-${birth.month}-${birth.day} ${m} ${counselor}`;
            expectPlain(paras, where);
            expect(text).not.toMatch(/관점에서 말씀드릴게요|\.\./);
            expect(paras.at(-1), where).toMatch(LAST[counselor]);
            if (name === '나') expect(text).not.toContain('님');
          }
        }
      }
    });
  }
});
