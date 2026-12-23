/**
 * 리포트 다듬기의 덩어리 나누기·동시 실행·합치기.
 * 초안을 REPORT_CHUNK_CHARS 글자씩 나눠 동시에 다듬고, 섹션 key 로 다시 합친다. AI 호출 자체는 service.ts 의 enhanceChunk 가 맡는다.
 */
import { z } from 'zod';
import type { ReadingSection } from '@saju/shared';
import { introducesFigurative, introducesJargon } from '../interpretation/plainGuard.js';

export const EnhancedSchema = z.object({
  sections: z.array(
    z.object({
      key: z.string(),
      summary: z.string(),
      paragraphs: z.array(z.string()),
    }),
  ),
});

/** 리포트 다듬기 한 번에 보낼 초안 분량(글자) — 2만 자 분석서는 여러 덩어리로 나눠 동시에 다듬는다 */
const REPORT_CHUNK_CHARS = 3_500;
/**
 * 리포트 하나의 동시 호출 수 — 사주분석서(공백 포함 약 2만 3천 자)가 7덩어리 안팎이라 한 번에 모두 보낸다.
 * 전에는 4개씩이라 4 → 4 → 1 세 차례를 차례로 기다려 첫 생성이 1분 가까이 걸렸다.
 */
const REPORT_CONCURRENCY = 10;
/**
 * 서버 전체(AI 서비스 하나) 동시 호출 상한 — 여러 리포트가 한꺼번에 다듬어져도(신년 패키지는 분석서+신년운세) 분당 출력 토큰 한도를 넘지 않게.
 * 16개 × 초당 약 200토큰 ≈ 분당 19만 토큰으로 Start 등급 Haiku 출력 한도(분당 40만)의 절반 이하. 넘치면 차례를 기다린다.
 */
export const REPORT_GLOBAL_CONCURRENCY = 16;

/** 리포트 다듬기를 몇 덩어리로 나눠 보내는가 — 진행률 총량 */
export const polishChunkCount = (draft: ReadingSection[]) => chunkSections(draft).length;

function chunkSections(draft: ReadingSection[]): ReadingSection[][] {
  const chunks: ReadingSection[][] = [];
  let cur: ReadingSection[] = [];
  let size = 0;
  for (const s of draft) {
    const len = s.paragraphs.join('').length + s.summary.length;
    if (cur.length && size + len > REPORT_CHUNK_CHARS) {
      chunks.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(s);
    size += len;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

/** 동시 실행 개수를 제한한 map */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** 동시 실행 상한 — 끝난 자리를 기다리던 작업에 바로 넘겨 순간적으로도 max 를 넘지 않는다 */
export function createLimiter(max: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (active >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    else active++;
    try {
      return await fn();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}

type PolishedSection = z.infer<typeof EnhancedSchema>['sections'][number];

/**
 * 추측을 두 겹으로 겹친 표현 — '~기 쉽다고 봐요', '~수 있다고 봐요', '~경향이 있다고 봐요', '~편으로 봐요'(docs/PLAIN_KOREAN.md 2장 3번).
 * 다듬은 글이 초안보다 이런 표현을 더 많이 쓰면 그 섹션은 초안을 쓴다.
 */
const STACKED_HEDGE_RE = /(?:기 쉽다고|수 있다고|경향이 있다고|편으로) (?:봐요|봅니다|해석해요|해석합니다)/g;
export const stackedHedgeCount = (texts: string[]) => texts.reduce((n, t) => n + (t.match(STACKED_HEDGE_RE)?.length ?? 0), 0);
const addsStackedHedges = (draft: Pick<ReadingSection, 'summary' | 'paragraphs'>, polished: Pick<ReadingSection, 'summary' | 'paragraphs'>) =>
  stackedHedgeCount([polished.summary, ...polished.paragraphs]) > stackedHedgeCount([draft.summary, ...draft.paragraphs]);

/**
 * 초안을 덩어리로 나눠 동시에 다듬고 key 로 다시 합친다. AI 호출은 enhanceChunk 가 맡는다.
 * 실패한 덩어리(null)와 문단이 빈 섹션은 규칙 기반 초안을 그대로 둔다.
 */
export async function polishSections(
  draft: ReadingSection[],
  enhanceChunk: (part: ReadingSection[]) => Promise<PolishedSection[] | null>,
  slots: ReturnType<typeof createLimiter>,
  onProgress?: (done: number, total: number) => void,
): Promise<{ sections: ReadingSection[]; chunks: number; polishedChunks: number }> {
  const chunks = chunkSections(draft);
  let done = 0;
  onProgress?.(0, chunks.length);
  const results = await mapLimit(chunks, REPORT_CONCURRENCY, async (part) => {
    const r = await slots(() => enhanceChunk(part));
    onProgress?.(++done, chunks.length);
    return r;
  });
  const byKey = new Map(results.flatMap((r) => r ?? []).map((s) => [s.key, s]));
  const sections = draft.map((s) => {
    const e = byKey.get(s.key);
    // 다듬다가 초안에 없던 사주 용어·한자·"당신"이나 비유·관용구, 두 겹 추측('~기 쉽다고 봐요')을 들였으면 그 섹션은 초안을 쓴다
    const polished = { summary: e?.summary || s.summary, paragraphs: e?.paragraphs ?? [] };
    if (!e || e.paragraphs.length === 0 || introducesJargon(s, polished) || introducesFigurative(s, polished) || addsStackedHedges(s, polished)) return s;
    return { ...s, summary: e.summary || s.summary, paragraphs: e.paragraphs };
  });
  return { sections, chunks: chunks.length, polishedChunks: results.filter((r) => r && r.length > 0).length };
}
