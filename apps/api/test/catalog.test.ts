/**
 * 상품 카탈로그 시드 — 카탈로그에서 뺀 상품(예: 플러스 구독·질문권 100회)은 지우지 않고 판매 중지한다.
 * 신년운세 상품 설명 — 설명이 약속하는 구성이 실제 리포트에 있는지 대조한다(설명을 바꾸면 아래의 대조표도 함께 고친다).
 */
import { calculateSaju } from '@saju/core';
import type { ReadingSection } from '@saju/shared';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createDb, runMigrations } from '../src/db/local.js';
import { products } from '../src/db/schema.js';
import { seedProducts } from '../src/db/seed.js';
import { CATALOG } from '../src/modules/commerce/catalog.js';
import { currentPrice } from '../src/modules/commerce/service.js';
import { AREA_HOLD, AREA_PUSH } from '../src/modules/interpretation/content/yearlyAreas.js';
import { buildYearlyFortune } from '../src/modules/interpretation/reading.js';
import { buildSajuAnalysis, buildYearlyReport } from '../src/modules/interpretation/report.js';

describe('seedProducts', () => {
  it('카탈로그에 없는 기존 상품은 active=false, 카탈로그 상품은 active=true', async () => {
    const { db } = createDb(':memory:');
    await runMigrations(db);
    await db.insert(products).values({ id: 'sub_plus_monthly', name: '플러스 월 구독', description: '', type: 'subscription', price: 6900, active: true, sortOrder: 99 });
    await seedProducts(db);
    expect((await db.select().from(products).where(eq(products.id, 'sub_plus_monthly')))[0]?.active).toBe(false);
    const active = (await db.select().from(products).where(eq(products.active, true))).map((p) => p.id).sort();
    expect(active).toEqual(CATALOG.map((c) => c.id).sort());
    expect(CATALOG.some((c) => c.type === 'subscription')).toBe(false);
  });

  it('가격은 고정 — 어떤 상품에도 정가 취소선·할인 배지·기한 있는 가격이 없다', () => {
    for (const p of CATALOG) {
      expect(p, p.id).not.toHaveProperty('listPrice');
      expect(p, p.id).not.toHaveProperty('saleEndsAt');
      expect(p.badge ?? '', p.id).not.toMatch(/할인|특가|얼리버드|%/);
    }
  });

  it('2027 신년운세는 기한 없이 5,900원 — 정가·할인 마감·얼리버드 표시가 없고 해가 바뀌어도 값이 같다', async () => {
    const item = CATALOG.find((c) => c.id === 'report_newyear_2027')!;
    expect(item).toMatchObject({ price: 5900 });
    expect(item.badge).toBeUndefined();
    const { db } = createDb(':memory:');
    await runMigrations(db);
    await seedProducts(db);
    const [row] = await db.select().from(products).where(eq(products.id, 'report_newyear_2027'));
    expect(row).toMatchObject({ price: 5900, badge: null });
    expect(currentPrice(row!, Date.parse('2027-01-01T00:00:00+09:00'))).toBe(5900);
  });
});

describe('신년운세 상품 설명 — 약속한 구성이 실제 리포트에 있다', () => {
  const NOW = new Date('2026-12-24T03:00:00Z');
  const single = CATALOG.find((c) => c.id === 'report_newyear_2027')!;
  const bundle = CATALOG.find((c) => c.id === 'bundle_newyear_2027')!;
  /** 시간을 아는 사주와 모르는 사주 */
  const known = calculateSaju({ calendar: 'solar', year: 1995, month: 3, day: 14, hour: 14, minute: 30, gender: 'female' });
  const unknown = calculateSaju({ calendar: 'solar', year: 1988, month: 11, day: 2, hour: null, minute: null, gender: 'male' });
  const charts = [known, unknown];
  const of = (secs: ReadingSection[], key: string) => secs.find((s) => s.key === key)!;
  const monthsOf = (secs: ReadingSection[]) => secs.filter((s) => /^month-\d+$/.test(s.key));
  const AREAS = ['wealth', 'love', 'career', 'health', 'study'] as const;

  it('가격·권한·스토어 상품 ID 는 그대로다', () => {
    expect(single).toMatchObject({ name: '2027 신년운세', type: 'one_time', price: 5900, grants: ['report:yearly:2027'], iosProductId: 'com.daldalsaju.report.newyear2027', androidProductId: 'report_newyear_2027' });
    expect(single.credits ?? 0).toBe(0);
    expect(bundle).toMatchObject({
      name: '2027 신년 패키지',
      type: 'one_time',
      price: 16900,
      credits: 10,
      grants: ['report:lifetime', 'report:yearly:2027', 'ticket:compatibility'],
      iosProductId: 'com.daldalsaju.bundle.newyear2027',
      androidProductId: 'bundle_newyear_2027',
    });
    expect(bundle.badge).toBeUndefined();
  });

  it('어느 상품 설명도 쪽수·글자 수 같은 분량을 약속하지 않는다', () => {
    for (const p of CATALOG) expect(p.description, p.id).not.toMatch(/A4|\d+\s*쪽|페이지|\d[\d,]*\s*자(?![가-힣])|\d+\s*장 분량/);
  });

  /**
   * 2027 신년운세의 설명이 말하는 구성 → 리포트에서 확인하는 것.
   * 설명을 고치면 이 표의 문구도 고쳐야 통과한다(결제창 설명과 함께 맞추는 항목이다).
   */
  const PROMISES: { phrase: string; holds: (secs: ReadingSection[]) => boolean }[] = [
    {
      phrase: '2027년의 글자가 내 사주의 자리와 맺는 관계',
      holds: (secs) => of(secs, 'yearNatal')?.title === '올해의 글자와 내 사주의 관계' && of(secs, 'yearNatal').paragraphs.length >= 3 && secs[0]!.paragraphs[0]!.startsWith('2027년은 정미년으로'),
    },
    { phrase: '분기별 흐름', holds: (secs) => of(secs, 'quarters')?.title === '분기별 흐름' && of(secs, 'quarters').keywords!.length === 4 && of(secs, 'quarters').paragraphs.length === 5 },
    {
      phrase: '재물·애정·일·건강·학업의 달별 점수',
      holds: (secs) => AREAS.every((k) => (of(secs, k)?.paragraphs.find((p) => /점수\(달달사주 기준\): /.test(p))?.match(/\d+점/g) ?? []).length === 12),
    },
    {
      phrase: '열두 달마다 해 볼 일과 미룰 일',
      holds: (secs) => monthsOf(secs).length === 12 && monthsOf(secs).every((m) => /^해 볼 일\(/.test(m.tips?.[0] ?? '') && /^미룰 일\(/.test(m.tips?.[1] ?? '')),
    },
    {
      phrase: '흐름이 좋은 날',
      holds: (secs) => monthsOf(secs).every((m) => (m.tips?.find((t) => t.startsWith('흐름이 좋은 날'))?.match(/\d+월 \d+일\([월화수목금토일]\)/g) ?? []).length === 3),
    },
  ];

  it('2027 신년운세 — 설명의 모든 구성이 리포트의 섹션에 있다', () => {
    // 설명은 "A, B, C를 담았어요." 꼴이다. 쉼표로 나눈 구성 하나하나가 대조표에 있어야 한다(대조표에 없는 약속이 설명에 생기면 실패한다)
    const body = single.description.replace(/[을를] 담았어요\.$/, '');
    expect(body, '설명의 끝맺음이 바뀌었다').not.toBe(single.description);
    const parts = body.split(', ');
    expect(parts).toEqual(PROMISES.map((p) => p.phrase));
    for (const c of charts) {
      const secs = buildYearlyReport(c, 2027, '서윤');
      for (const p of PROMISES) expect(p.holds(secs), `${p.phrase} (${c.pillars.hour ? '시간 앎' : '시간 모름'})`).toBe(true);
    }
  });

  // 태어난 시간을 모르면 자리가 셋이므로, 설명과 화면 문구(ko.json 의 yearly.overlapNotice·openReportBody)는 자리의 개수를 말하지 않는다(2026-12-24 에 '네 자리'를 뺌).
  // 리포트는 그 사실을 본문에서 밝힌다.
  it("설명의 '내 사주의 자리' — 시간을 아는 사주는 네 기둥을, 모르는 사주는 세 기둥을 보고 그 사실을 밝힌다", () => {
    const head = (c: typeof known) => of(buildYearlyReport(c, 2027, '서윤'), 'yearNatal').paragraphs[0]!;
    expect(head(known)).toContain('연주·월주·일주·시주로 이루어집니다');
    expect(head(known)).not.toContain('태어난 시간을 몰라');
    expect(head(unknown)).toContain('연주·월주·일주로 이루어집니다');
    expect(head(unknown)).toContain('태어난 시간을 몰라 시주는 빼고 봤어요.');
  });

  it('2027 신년 패키지 — 설명이 말하는 네 가지와 두 문서에 함께 나오는 범위', () => {
    const d = bundle.description;
    // 타고난 구조와 10년 흐름을 다루는 사주분석서
    expect(d).toContain('타고난 구조와 10년 흐름을 다루는 사주분석서');
    // 2027년의 시기 판단을 다루는 신년운세
    expect(d).toContain('2027년의 시기 판단을 다루는 신년운세');
    // 궁합 리포트 한 번, AI 상담 질문권 열 번 — 지급 권한과 같은 수
    expect(d).toContain('궁합 리포트 한 번');
    expect((bundle.grants ?? []).filter((g) => g === 'ticket:compatibility')).toHaveLength(1);
    expect(d).toContain('AI 상담 질문권 열 번');
    expect(bundle.credits).toBe(10);
    expect(d).toContain('열두 달의 점수와 달마다의 주제 한 줄은 두 문서에 함께 나와요.');
    for (const c of charts) {
      const analysis = buildSajuAnalysis(c, NOW, '서윤');
      const yearly = buildYearlyReport(c, 2027, '서윤');
      for (const k of ['chart', 'strength', 'elements', 'daeun', 'daeun-1']) expect(analysis.map((s) => s.key), k).toContain(k);
      for (const k of ['quarters', 'timing']) expect(yearly.map((s) => s.key), k).toContain(k);
      expect(of(yearly, 'timing').title).toBe('기회가 되는 달과 속도를 조절할 달');
      // 두 문서에 함께 나오는 것: 달의 점수와 한 줄 요약(등급이 붙은 제목 포함)
      const a = monthsOf(analysis);
      const y = monthsOf(yearly);
      expect(y.map((m) => [m.title, m.score, m.summary])).toEqual(a.map((m) => [m.title, m.score, m.summary]));
      // 달 풀이의 본문은 서로 다른 글이다. 그달에 든 신살을 알리는 문단('역마(…)가 들어와요. …')만 두 문서가 같은 문장을 쓴다
      const analysisParagraphs = new Set(a.flatMap((m) => m.paragraphs));
      const sharedParagraphs = y.flatMap((m) => m.paragraphs).filter((p) => analysisParagraphs.has(p));
      expect(sharedParagraphs.filter((p) => !/^[가-힣]+\([^)]*\)[이가] 들어와요\. /.test(p))).toEqual([]);
      y.forEach((m, i) => expect(m.paragraphs[0], m.key).not.toBe(a[i]!.paragraphs[0]));
    }
  });

  it('잠긴 신년운세 화면의 목차가 말하는 구성도 리포트에 있다', () => {
    for (const c of charts) {
      const screen = buildYearlyFortune(c, 2027, false, '서윤');
      const secs = buildYearlyReport(c, 2027, '서윤');
      const toc = new Set(screen.sections.flatMap((s) => s.toc ?? []));
      const label = { wealth: '재물', love: '애정', career: '일', health: '건강' } as const;
      const expected = new Set<string>();
      for (const key of ['wealth', 'love', 'career', 'health'] as const) {
        // 올해 그 분야의 흐름과 열두 달 점수
        expected.add(`올해 ${label[key]}의 흐름과 열두 달 점수`);
        expect(of(secs, key).paragraphs.some((p) => p.startsWith(`${label[key]} 점수(달달사주 기준): `)), key).toBe(true);
        // 점수가 높은 달과 낮은 달에 할 일
        expected.add(`${label[key]} 점수가 높은 달과 낮은 달에 할 일`);
        const text = of(secs, key).paragraphs.join(' ');
        expect(AREA_PUSH[key].some((x) => text.includes(x)), `${key} 높은 달에 할 일`).toBe(true);
        expect(AREA_HOLD[key].some((x) => text.includes(x)), `${key} 낮은 달에 할 일`).toBe(true);
      }
      for (const line of ['달마다 해 볼 일과 미룰 일', '올해의 글자와 내 사주의 관계, 분기별 흐름', '기회가 되는 달과 속도를 조절할 달', '달마다 흐름이 좋은 날과 여유를 둘 날']) expected.add(line);
      // 목차에 대조하지 않은 줄이 생기면 실패한다
      expect([...toc].sort()).toEqual([...expected].sort());
      expect(monthsOf(secs).every((m) => m.tips?.some((t) => t.startsWith('여유를 둘 날: ')))).toBe(true);
    }
  });
});
