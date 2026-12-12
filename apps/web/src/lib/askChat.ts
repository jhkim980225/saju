/**
 * AI 상담 대화방(/ask)의 순수 도우미 — 날짜·시각 표시(KST), 맞춤 정보 저장, 오늘의 운세에서 가장 좋은 분야 고르기.
 */
import { CHAT_CONTEXT_OPTIONS, type ChatContextDto, type DailyFortuneDto } from '@saju/shared';
import { STORAGE_KEYS, storage } from './storage';

const WEEKDAY_FULL = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
const pad = (n: number) => String(n).padStart(2, '0');

/** ISO 시각을 KST 로 옮긴 값 */
function kst(iso: string) {
  const d = new Date(Date.parse(iso) + 9 * 3_600_000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: d.getUTCDay(), hour: d.getUTCHours(), minute: d.getUTCMinutes() };
}

/** 날짜 구분선을 나눌 열쇠(KST 'YYYY-MM-DD') */
export function kstDateKey(iso: string): string {
  const k = kst(iso);
  return `${k.year}-${pad(k.month)}-${pad(k.day)}`;
}

/** 날짜 구분선 글 — 'YYYY-MM-DD' → '12월 13일 일요일' */
export function dateDividerLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number];
  return `${m}월 ${d}일 ${WEEKDAY_FULL[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}`;
}

/** 말풍선 아래 시각 — '오전 3:35' */
export function timeLabel(iso: string): string {
  const { hour, minute } = kst(iso);
  return `${hour < 12 ? '오전' : '오후'} ${hour % 12 || 12}:${pad(minute)}`;
}

export type ChatContextField = keyof typeof CHAT_CONTEXT_OPTIONS;
export const CHAT_CONTEXT_FIELDS: ChatContextField[] = ['love', 'work', 'focus'];

/** 이 기기에 저장한 맞춤 정보 — done 은 세 가지를 끝까지 답했는지(답하면 처음 카드를 다시 띄우지 않는다) */
export type StoredChatContext = ChatContextDto & { done?: boolean };

export function readChatContexts(): Record<string, StoredChatContext> {
  return storage.getJSON<Record<string, StoredChatContext>>(STORAGE_KEYS.chatContext) ?? {};
}

export function writeChatContext(profileId: string, value: StoredChatContext): Record<string, StoredChatContext> {
  const all = { ...readChatContexts(), [profileId]: value };
  storage.setJSON(STORAGE_KEYS.chatContext, all);
  return all;
}

/** 서버에 보낼 맞춤 정보 — 답한 칸만, 허용된 값만 */
export function contextForSend(value: StoredChatContext | undefined): ChatContextDto | undefined {
  if (!value) return undefined;
  const out: Record<string, string> = {};
  for (const f of CHAT_CONTEXT_FIELDS) {
    const v = value[f];
    if (v && (CHAT_CONTEXT_OPTIONS[f] as readonly string[]).includes(v)) out[f] = v;
  }
  return Object.keys(out).length > 0 ? (out as ChatContextDto) : undefined;
}

export type GreetingCategory = 'wealth' | 'love' | 'career' | 'health' | 'study';
const GREETING_CATEGORIES: readonly string[] = ['wealth', 'love', 'career', 'health', 'study'];

/** 오늘의 운세 분야 가운데 점수가 가장 높은 것(같으면 앞의 것). 분야 점수가 없으면 null */
export function topCategory(daily: Pick<DailyFortuneDto, 'categories'> | undefined | null): GreetingCategory | null {
  let best: { key: GreetingCategory; score: number } | null = null;
  for (const c of daily?.categories ?? []) {
    if (!GREETING_CATEGORIES.includes(c.key)) continue;
    if (!best || c.score > best.score) best = { key: c.key as GreetingCategory, score: c.score };
  }
  return best?.key ?? null;
}
