/**
 * 결과 이미지 카드 그리기 — Canvas 2D 로 1080×1920(인스타 스토리 비율) PNG 를 만든다. 외부 패키지를 쓰지 않는다.
 * 공유 시트에서 '이미지 저장'을 누를 때만 동적으로 불러온다(첫 화면 번들에 넣지 않는다).
 *
 * - 색은 index.css 의 밤하늘 테마 토큰과 같은 값이다(캔버스는 CSS 변수를 읽지 못해 값으로 둔다).
 * - 글꼴은 명조(마루 부리)·본문(Pretendard)을 document.fonts 로 다 받은 뒤 그린다. 받지 못하면(오프라인 등) 대체 글꼴로 그린다.
 * - 글이 길면 lib/shareCard.ts 의 balancedLines·fitLine 으로 줄을 고르게 나누고 넘치는 끝은 '…'로 줄인다.
 */
import type { CompatCardData, Measure, SajuCardData, ShareCardData } from './shareCard';
import { balancedLines, fitLine, wrapLines } from './shareCard';

export const CARD_W = 1080;
export const CARD_H = 1920;

/** index.css 토큰과 같은 값 — 밤하늘(--canvas·--surface)·브랜드 남색(#0e1538)·금빛(--gold)·달빛 글자(--text-1~3) */
const C = {
  navy: '#0e1538',
  deep: '#060b24',
  surface: '#0c1434',
  border: '#2a3870',
  gold: '#e8c47c',
  goldSoft: 'rgba(232, 196, 124, 0.45)',
  ink1: '#f4ecd9',
  ink2: '#c9c1ae',
  ink3: '#a29eab',
};

const SERIF = "'MaruBuri', 'Noto Serif KR', 'Nanum Myeongjo', serif";
const SANS = "'Pretendard Variable', Pretendard, -apple-system, BlinkMacSystemFont, system-ui, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";

const PAD_X = 110;
const TEXT_W = CARD_W - PAD_X * 2;
const CX = CARD_W / 2;

// ---------------------------------------------------------------------------
// 준비 — 글꼴·로고
// ---------------------------------------------------------------------------

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))]);

/** 카드에 쓰는 글자로 글꼴을 받아 둔다 — Pretendard 는 글자 범위별로 나뉜 파일이라 실제 글자를 넘겨야 그 조각을 받는다 */
async function loadFonts(card: ShareCardData): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const all = Object.values(card)
    .filter((v): v is string => typeof v === 'string')
    .join('') + '0123456789…·×';
  const specs = [`700 100px ${SERIF}`, `600 100px ${SERIF}`, `400 100px ${SANS}`, `500 100px ${SANS}`, `600 100px ${SANS}`, `700 100px ${SANS}`];
  await withTimeout(Promise.all(specs.map((f) => document.fonts.load(f, all))), 4000);
  await withTimeout(document.fonts.ready, 2000);
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return withTimeout(
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    }),
    4000,
  );
}

// ---------------------------------------------------------------------------
// 그리기 도구
// ---------------------------------------------------------------------------

type Ctx = CanvasRenderingContext2D;

const font = (ctx: Ctx, weight: number, size: number, family: string) => {
  ctx.font = `${weight} ${size}px ${family}`;
};
const measurer = (ctx: Ctx): Measure => (s) => ctx.measureText(s).width;

function centerText(ctx: Ctx, text: string, y: number, color: string) {
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.fillText(text, CX, y);
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 정해진 씨앗으로 만드는 난수 — 같은 카드는 늘 같은 별 배치 */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function sparkle(ctx: Ctx, x: number, y: number, r: number, alpha: number) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = C.gold;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
  ctx.restore();
}

function drawBackground(ctx: Ctx, glowY: number) {
  const bg = ctx.createLinearGradient(0, 0, 0, CARD_H);
  bg.addColorStop(0, C.navy);
  bg.addColorStop(1, C.deep);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // 가운데 비치는 달빛
  const glow = ctx.createRadialGradient(CX, glowY, 0, CX, glowY, 720);
  glow.addColorStop(0, 'rgba(232, 196, 124, 0.08)');
  glow.addColorStop(1, 'rgba(232, 196, 124, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // 별 — 작고 옅게, 글이 놓이는 가운데 폭에서는 더 옅게
  const rand = seeded(20261203);
  for (let i = 0; i < 110; i++) {
    const x = rand() * CARD_W;
    const y = rand() * CARD_H;
    const r = 0.8 + rand() * 1.8;
    const inText = x > PAD_X - 20 && x < CARD_W - PAD_X + 20 && y > 300 && y < CARD_H - 280;
    ctx.globalAlpha = (0.15 + rand() * 0.45) * (inText ? 0.45 : 1);
    ctx.fillStyle = rand() > 0.7 ? C.gold : C.ink1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // 반짝이는 별은 글 폭 바깥 여백에만
  for (const [x, y, r] of [
    [84, 380, 14],
    [992, 560, 20],
    [996, 1180, 13],
    [80, 1360, 18],
    [990, 1600, 11],
  ] as const)
    sparkle(ctx, x, y, r, 0.55);

  // 안쪽 테두리
  ctx.strokeStyle = 'rgba(232, 196, 124, 0.3)';
  ctx.lineWidth = 2;
  roundRect(ctx, 44, 44, CARD_W - 88, CARD_H - 88, 44);
  ctx.stroke();
}

/** 맨 위 로고(엠블럼 + 글자) — 그림을 못 받으면 글자로 대신한다 */
function drawLogo(ctx: Ctx, emblem: HTMLImageElement | null, word: HTMLImageElement | null) {
  const y = 150;
  if (emblem && word) {
    const eh = 130;
    const ew = (emblem.naturalWidth / emblem.naturalHeight) * eh;
    const wh = 78;
    const ww = (word.naturalWidth / word.naturalHeight) * wh;
    const gap = 14;
    const x0 = CX - (ew + gap + ww) / 2;
    ctx.drawImage(emblem, x0, y, ew, eh);
    ctx.drawImage(word, x0 + ew + gap, y + (eh - wh) / 2, ww, wh);
    return;
  }
  font(ctx, 700, 64, SERIF);
  ctx.textBaseline = 'middle';
  centerText(ctx, '달달사주', y + 65, C.gold);
  ctx.textBaseline = 'alphabetic';
}

/** 아래 안내 — 금빛 알약 위에 '나도 내 사주 보기 · daldalsaju.com' */
function drawFooter(ctx: Ctx, text: string) {
  font(ctx, 600, 40, SANS);
  const label = fitLine(text, TEXT_W - 80, measurer(ctx));
  const w = ctx.measureText(label).width + 104;
  const h = 100;
  const y = FOOTER_TOP;
  ctx.fillStyle = C.gold;
  roundRect(ctx, CX - w / 2, y, w, h, h / 2);
  ctx.fill();
  ctx.textBaseline = 'middle';
  centerText(ctx, label, y + h / 2 + 2, C.deep);
  ctx.textBaseline = 'alphabetic';
}

/** 안내 알약 위치 — 인스타 스토리 아래쪽 입력창(약 200px)에 가리지 않게 올려 둔다 */
const FOOTER_TOP = CARD_H - 200 - 100;
/** 가운데 내용 영역 — 로고 아래부터 안내 알약 위까지 */
const CONTENT_TOP = 330;
const CONTENT_BOTTOM = FOOTER_TOP - 56;
const CONTENT_H = CONTENT_BOTTOM - CONTENT_TOP;

/** 높이를 먼저 재고 영역 가운데에 놓는 블록 */
interface Block {
  h: number;
  /** 다음 블록과의 간격 */
  gap?: number;
  draw: (top: number) => void;
}

const gapOf = (blocks: Block[], i: number) => (i < blocks.length - 1 ? (blocks[i]!.gap ?? 0) : 0);
const heightOf = (blocks: Block[]) => blocks.reduce((s, b) => s + b.h, 0);
const gapsOf = (blocks: Block[]) => blocks.reduce((s, _, i) => s + gapOf(blocks, i), 0);

/** 블록을 영역 가운데에 쌓는다 — 넘치면 간격을 줄인다(글은 줄 수 상한으로, 원은 반지름으로 먼저 맞춘다) */
function layout(blocks: Block[]) {
  const hs = heightOf(blocks);
  const gs = gapsOf(blocks);
  const k = hs + gs > CONTENT_H && gs > 0 ? Math.max(0.3, (CONTENT_H - hs) / gs) : 1;
  const total = hs + gs * k;
  let top = CONTENT_TOP + Math.max(0, (CONTENT_H - total) / 2);
  blocks.forEach((b, i) => {
    b.draw(top);
    top += b.h + gapOf(blocks, i) * k;
  });
}

/** 큰 글자를 담는 원 블록 — 다른 블록을 놓고 남은 높이에 맞춰 반지름을 정한다 */
function ringBlock(others: Block[], gap: number, maxR: number, draw: (cy: number, r: number) => void): Block {
  const room = CONTENT_H - heightOf(others) - gapsOf(others) - gap - 44;
  const r = Math.max(140, Math.min(maxR, Math.floor(room / 2)));
  return { h: r * 2 + 44, gap, draw: (top) => draw(top + 22 + r, r) };
}

/** 여러 줄 글 블록 — 줄 높이 lh, 첫 줄 기준선은 top + size */
function textBlock(ctx: Ctx, opts: { text: string; weight: number; size: number; family: string; color: string; lh: number; maxLines: number; gap?: number; width?: number }): Block | null {
  if (!opts.text) return null;
  font(ctx, opts.weight, opts.size, opts.family);
  const lines = balancedLines(opts.text, opts.width ?? TEXT_W, measurer(ctx), opts.maxLines);
  return {
    h: opts.size + (lines.length - 1) * opts.lh + Math.round(opts.size * 0.25),
    gap: opts.gap,
    draw: (top) => {
      font(ctx, opts.weight, opts.size, opts.family);
      lines.forEach((line, i) => centerText(ctx, line, top + opts.size + i * opts.lh, opts.color));
    },
  };
}

function eyebrowBlock(ctx: Ctx, text: string, gap: number): Block {
  return {
    h: 44,
    gap,
    draw: (top) => {
      font(ctx, 600, 38, SANS);
      ctx.save();
      // 글자 사이를 조금 띄운 금빛 머리말 — letterSpacing 을 모르는 브라우저는 그냥 그린다
      (ctx as Ctx & { letterSpacing?: string }).letterSpacing = '4px';
      centerText(ctx, fitLine(text, TEXT_W, measurer(ctx)), top + 38, C.gold);
      ctx.restore();
    },
  };
}

/** 금빛 원 — 큰 글자(일간 한자·궁합 점수)를 담는다 */
function ring(ctx: Ctx, cy: number, r: number) {
  const fill = ctx.createRadialGradient(CX, cy, 0, CX, cy, r);
  fill.addColorStop(0, 'rgba(232, 196, 124, 0.14)');
  fill.addColorStop(1, 'rgba(232, 196, 124, 0.02)');
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(CX, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = C.goldSoft;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(232, 196, 124, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(CX, cy, r + 22, 0, Math.PI * 2);
  ctx.stroke();
}

function divider(gap: number, ctx: Ctx): Block {
  return {
    h: 4,
    gap,
    draw: (top) => {
      ctx.fillStyle = C.goldSoft;
      ctx.fillRect(CX - 40, top, 80, 3);
    },
  };
}

/** 금빛 테두리 알약(일주 이름·궁합 등급) */
function pillBlock(ctx: Ctx, text: string, filled: boolean, gap?: number): Block | null {
  if (!text) return null;
  const size = 36;
  const h = 78;
  return {
    h,
    gap,
    draw: (top) => {
      font(ctx, 600, size, SANS);
      const label = fitLine(text, TEXT_W - 80, measurer(ctx));
      const w = ctx.measureText(label).width + 80;
      roundRect(ctx, CX - w / 2, top, w, h, h / 2);
      if (filled) {
        ctx.fillStyle = 'rgba(232, 196, 124, 0.16)';
        ctx.fill();
      }
      ctx.strokeStyle = C.goldSoft;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textBaseline = 'middle';
      centerText(ctx, label, top + h / 2 + 2, C.gold);
      ctx.textBaseline = 'alphabetic';
    },
  };
}

// ---------------------------------------------------------------------------
// 카드 2종
// ---------------------------------------------------------------------------

/** 원 안의 큰 글자를 실제 글자 상자 기준으로 가운데에 놓는다(한자·숫자는 글꼴마다 위아래 여백이 다르다) */
function centerGlyphBaseline(ctx: Ctx, text: string, cy: number): number {
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText(text);
  const asc = m.actualBoundingBoxAscent;
  const desc = m.actualBoundingBoxDescent;
  // actualBoundingBox 를 모르는 브라우저는 글자 크기의 대략 비율로 맞춘다
  if (!Number.isFinite(asc) || !Number.isFinite(desc) || asc + desc <= 0) return cy + parseFloat(ctx.font.split(' ')[1] ?? '0') * 0.35;
  return cy + (asc - desc) / 2;
}

function drawSaju(ctx: Ctx, card: SajuCardData) {
  const eyebrow = eyebrowBlock(ctx, card.eyebrow, 48);
  // 머리글은 일주 기준 문장이라 40자까지 온다. 58px 두 줄에 들어가지 않으면 '…'로 잘리므로 48px 세 줄로 그린다
  font(ctx, 600, 58, SERIF);
  const titleFits = wrapLines(card.title, TEXT_W, measurer(ctx)).length <= 2;
  const titleSize = titleFits ? { size: 58, lh: 80, maxLines: 2 } : { size: 48, lh: 68, maxLines: 3 };
  const rest = [
    textBlock(ctx, { text: card.typeLabel, weight: 700, size: 76, family: SERIF, color: C.ink1, lh: 92, maxLines: 1, gap: 18 }),
    textBlock(ctx, { text: card.termNote, weight: 400, size: 30, family: SANS, color: C.ink3, lh: 42, maxLines: 2, gap: 48 }),
    divider(48, ctx),
    textBlock(ctx, { text: card.title, weight: 600, family: SERIF, color: C.ink1, gap: 26, ...titleSize }),
    textBlock(ctx, { text: card.summary, weight: 400, size: 40, family: SANS, color: C.ink2, lh: 58, maxLines: 2, gap: 48 }),
    pillBlock(ctx, card.ilju, false),
  ].filter((b): b is Block => b !== null);
  const stem = ringBlock([eyebrow, ...rest], 56, 210, (cy, r) => {
    ring(ctx, cy, r);
    font(ctx, 700, Math.round(r * 1.25), SERIF);
    centerText(ctx, card.stemHanja, centerGlyphBaseline(ctx, card.stemHanja, cy), C.gold);
  });
  layout([eyebrow, stem, ...rest]);
}

function drawCompat(ctx: Ctx, card: CompatCardData) {
  // 두 이름 — 한 줄에 들어가면 'A × B', 아니면 세 줄(A / × / B)
  font(ctx, 600, 68, SERIF);
  const m = measurer(ctx);
  const oneLine = `${card.nameA}  ×  ${card.nameB}`;
  const names: Block =
    m(oneLine) <= TEXT_W
      ? {
          h: 86,
          gap: 44,
          draw: (top) => {
            font(ctx, 600, 68, SERIF);
            // '×'만 금빛으로 — 세 조각을 이어서 가운데 정렬
            const parts = [card.nameA, '  ×  ', card.nameB];
            const widths = parts.map((p) => ctx.measureText(p).width);
            let x = CX - widths.reduce((a, b) => a + b, 0) / 2;
            ctx.textAlign = 'left';
            parts.forEach((p, i) => {
              ctx.fillStyle = i === 1 ? C.gold : C.ink1;
              ctx.fillText(p, x, top + 68);
              x += widths[i]!;
            });
          },
        }
      : {
          h: 68 * 3 + 20 * 2 + 16,
          gap: 44,
          draw: (top) => {
            font(ctx, 600, 68, SERIF);
            centerText(ctx, fitLine(card.nameA, TEXT_W, measurer(ctx)), top + 68, C.ink1);
            centerText(ctx, '×', top + 68 * 2 + 20, C.gold);
            centerText(ctx, fitLine(card.nameB, TEXT_W, measurer(ctx)), top + 68 * 3 + 40, C.ink1);
          },
        };

  const eyebrow = eyebrowBlock(ctx, card.eyebrow, 36);
  const rest = [
    pillBlock(ctx, card.grade, true, 48),
    textBlock(ctx, { text: card.headline, weight: 600, size: 56, family: SERIF, color: C.ink1, lh: 78, maxLines: 3, gap: 30 }),
    textBlock(ctx, { text: card.note, weight: 400, size: 30, family: SANS, color: C.ink3, lh: 42, maxLines: 2 }),
  ].filter((b): b is Block => b !== null);
  const score = ringBlock([eyebrow, names, ...rest], 44, 210, (cy, r) => {
    ring(ctx, cy, r);
    const num = String(card.score);
    const numSize = Math.round(r * (num.length > 2 ? 0.82 : 0.95));
    const unitSize = Math.round(numSize * 0.27);
    font(ctx, 700, numSize, SERIF);
    const nw = ctx.measureText(num).width;
    const base = centerGlyphBaseline(ctx, num, cy);
    font(ctx, 600, unitSize, SANS);
    const uw = ctx.measureText(card.scoreUnit).width;
    const gap = Math.round(unitSize * 0.2);
    const x0 = CX - (nw + gap + uw) / 2;
    ctx.textAlign = 'left';
    font(ctx, 700, numSize, SERIF);
    ctx.fillStyle = C.gold;
    ctx.fillText(num, x0, base);
    font(ctx, 600, unitSize, SANS);
    ctx.fillStyle = C.ink1;
    ctx.fillText(card.scoreUnit, x0 + nw + gap, base);
  });
  layout([eyebrow, names, score, ...rest]);
}

/** 카드를 그려 PNG Blob 으로 돌려준다 — 실패하면 예외(공유 시트가 '~요' 안내를 띄운다) */
export async function renderShareCard(card: ShareCardData): Promise<Blob> {
  const [, emblem, word] = await Promise.all([loadFonts(card), loadImage('/brand/emblem.webp'), loadImage('/brand/word.webp')]);
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d 를 쓸 수 없어요');
  ctx.textBaseline = 'alphabetic';
  drawBackground(ctx, card.kind === 'saju' ? 780 : 900);
  drawLogo(ctx, emblem, word);
  if (card.kind === 'saju') drawSaju(ctx, card);
  else drawCompat(ctx, card);
  drawFooter(ctx, card.footer);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG 를 만들지 못했어요'))), 'image/png');
  });
}
