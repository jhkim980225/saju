/**
 * 관리자 콘텐츠 점검의 그림 목록 비교(contentArt.ts)
 *  - compareArt: 기대 목록과 들어온 그림(키 → URL)을 비교해 빠진 그림을 고른다
 *  - 기대 목록은 문서(docs/COUNSELOR_ART.md, docs/FREE_CARD_ART.md)와 화면 코드의 목록과 같다
 *  - 묶음별 결과는 assets/cards 폴더의 실제 파일과 맞는다
 */
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COUNSELOR_ART, FREE_CARD_ART, GUIDE_BANNER_ART, PRODUCT_CARD_ART, artGroups, compareArt } from '../contentArt';

describe('compareArt', () => {
  const items = [
    { key: 'a', label: '가', file: 'a.webp' },
    { key: 'b', label: '나', file: 'b.webp' },
    { key: 'c', label: '다', file: 'c.webp' },
  ];

  it('값이 있는 키는 들어온 그림, 없거나 빈 값은 빠진 그림이다', () => {
    const r = compareArt(items, { a: '/assets/a-123.webp', b: undefined, c: '' });
    expect(r.total).toBe(3);
    expect(r.present.map((i) => i.key)).toEqual(['a']);
    expect(r.missing.map((i) => i.file)).toEqual(['b.webp', 'c.webp']);
  });

  it('기대 목록에 없는 그림은 세지 않는다', () => {
    const r = compareArt(items, { a: '/a', b: '/b', c: '/c', extra: '/x' });
    expect(r).toMatchObject({ total: 3, missing: [] });
    expect(r.present).toHaveLength(3);
  });

  it('그림이 하나도 없으면 모두 빠진 그림이다', () => {
    expect(compareArt(items, {}).missing).toHaveLength(3);
  });
});

describe('기대하는 그림 목록', () => {
  it('상담사: 물어보기 넷(진·재·몽·도)과 궁합의 연, 타로의 서 — 진은 첫 화면 머리말 그림을 같이 쓴다', () => {
    expect(COUNSELOR_ART.map((i) => i.file)).toEqual(['hero.webp', 'counselor-jae.webp', 'counselor-mong.webp', 'counselor-do.webp', 'counselor-yeon.webp', 'counselor-seo.webp']);
  });

  it('무료 카드 9장과 안내 배너 2장', () => {
    expect(FREE_CARD_ART.map((i) => i.file)).toEqual(['free-today.webp', 'free-yearly.webp', 'free-compat.webp', 'free-tarot.webp', 'free-tojeong.webp', 'free-dream.webp', 'free-zodiac.webp', 'free-taekil.webp', 'free-manse.webp']);
    expect(GUIDE_BANNER_ART.map((i) => i.file)).toEqual(['guide-basics.webp', 'guide-accuracy.webp']);
  });

  it('상품 카드 8장', () => {
    expect(PRODUCT_CARD_ART.map((i) => i.file)).toEqual(['mini.webp', 'yearly.webp', 'love.webp', 'compat.webp', 'wealth.webp', 'lifetime.webp', 'tarot.webp', 'taekil.webp']);
  });
});

describe('묶음별 그림 준비 상태', () => {
  // 화면이 쓰는 glob 은 webp·png·jpg 를 같은 키로 잡는다
  const dir = resolve(__dirname, '../../../assets/cards');
  const onDisk = new Set(readdirSync(dir).filter((f) => /\.(webp|png|jpg)$/.test(f)).map((f) => f.replace(/\.[a-z]+$/, '')));

  it('들어온 그림과 빠진 그림이 assets/cards 의 실제 파일과 맞는다', () => {
    const groups = artGroups();
    expect(groups.map((g) => [g.id, g.total])).toEqual([
      ['counselors', 6],
      ['freeCards', 9],
      ['guideBanners', 2],
      ['productCards', 8],
    ]);
    for (const g of groups) {
      expect(g.present.length + g.missing.length).toBe(g.total);
      for (const m of g.missing) expect(onDisk.has(m.file.replace(/\.webp$/, '')), `${m.file} 은 폴더에 없어야 한다`).toBe(false);
      for (const p of g.present) expect(onDisk.has(p.file.replace(/\.webp$/, '')), `${p.file} 은 폴더에 있어야 한다`).toBe(true);
    }
  });

  it('한 장이라도 빠진 무료 카드·안내 배너 묶음은 그림으로 보이지 않는다', () => {
    for (const g of artGroups().filter((x) => x.fallback === 'all')) expect(g.shownAsArt).toBe(g.missing.length === 0);
  });
});
