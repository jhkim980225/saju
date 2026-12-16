/**
 * 첫 화면 '오늘의 운세 뽑기' — 뽑은 결과 저장(docs/features/fortune.md 「오늘의 운세 뽑기」).
 *
 * - 저장한 사주(프로필)나 이 기기에 입력해 둔 생년월일로 오늘의 운세(/fortune/daily)를 받아 결과 카드에 필요한 값만 남긴다.
 *   새 사주 사실이나 숫자를 만들지 않는다.
 * - 같은 날(KST) 다시 누르면 저장해 둔 결과를 그대로 보여 준다(`yd.fortuneDraw`). 예전 형식(일반 점괘)은 무시한다.
 */
import type { DailyFortuneDto } from '@saju/shared';
import { topCategory, type GreetingCategory } from './askChat';
import { storage } from './storage';

/** 오늘 뽑은 운세 — 하루에 하나 */
export const FORTUNE_DRAW_KEY = 'yd.fortuneDraw';
/** 저장 형식 — 바꾸면 올려서 예전 값을 무시하게 한다(1: 일진 일반 점괘가 있던 형식) */
const DRAW_VERSION = 2;

/**
 * 뽑은 오늘의 운세. owner 는 누구의 운세인지 가린다 — 저장한 사주는 '사용자 ID:프로필 ID', 입력해 둔 생년월일은 입력값 요약.
 * 다른 사람이 로그인한 기기에서 남의 운세가 보이지 않게 한다.
 */
export interface DrawRecord {
  v: typeof DRAW_VERSION;
  date: string;
  kind: 'profile' | 'draft';
  owner: string;
  /** 저장한 사주·입력의 이름(없으면 빈 값) */
  name: string;
  ganzhi: { hanja: string; hangul: string };
  /** 오늘의 총운 점수(evaluation.scores.total)와 등급 이름 */
  score: number;
  gradeLabel: string;
  headline: string;
  lucky: { number: number; color: string; item: string };
  shareText: string;
  /** 총운을 뺀 분야 가운데 점수가 가장 높은 분야 — '이 운세로 상담하기' 안내 문장에 쓴다. 예전에 저장한 결과에는 없다(그때는 분야 없는 안내) */
  field?: GreetingCategory | null;
}

/** 오늘의 운세 응답 → 결과 카드에 필요한 값 */
export function drawFromDaily(d: DailyFortuneDto, at: { date: string; kind: DrawRecord['kind']; owner: string; name: string }): DrawRecord {
  return {
    v: DRAW_VERSION,
    ...at,
    ganzhi: d.dayPillar,
    score: d.evaluation.scores.total,
    gradeLabel: d.gradeLabel,
    headline: d.headline,
    lucky: { number: d.lucky.number, color: d.lucky.color, item: d.lucky.item },
    shareText: d.shareText,
    field: topCategory(d),
  };
}

/** 입력해 둔 생년월일을 짧은 문자열로 — 입력이 바뀌면 다른 운세로 본다 */
export function draftOwner(dto: unknown): string {
  const s = JSON.stringify(dto ?? null);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return `draft:${(h >>> 0).toString(36)}`;
}

export function readDraw(): DrawRecord | null {
  const r = storage.getJSON<DrawRecord>(FORTUNE_DRAW_KEY);
  return r && r.v === DRAW_VERSION && typeof r.date === 'string' && typeof r.headline === 'string' && typeof r.score === 'number' && r.ganzhi && r.lucky ? r : null;
}

export function saveDraw(record: DrawRecord) {
  storage.setJSON(FORTUNE_DRAW_KEY, record);
}

/** 오늘 다시 보여 줄 운세 — 날짜가 오늘이고, 지금 이 기기의 사람과 같은 사람의 것일 때만 */
export function todaysDraw(today: string, owner: { userId: string | null; draft: string | null }): DrawRecord | null {
  const r = readDraw();
  if (!r || r.date !== today) return null;
  if (r.kind === 'profile') return owner.userId && r.owner.startsWith(`${owner.userId}:`) ? r : null;
  return owner.draft && r.owner === owner.draft ? r : null;
}
