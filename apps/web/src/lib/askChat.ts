/**
 * AI 상담(/ask 상담사 목록, /ask/:counselor 대화방)의 순수 도우미 — 날짜·시각 표시(KST), 맞춤 정보 저장,
 * 오늘의 운세에서 가장 좋은 분야와 그 분야의 상담사 고르기, 상담사 이름 뒤 조사.
 */
import { CHAT_CONTEXT_OPTIONS, CHAT_COUNSELORS, COUNSELOR_PERSONAS, counselorForField, type ChatContextDto, type ChatCounselor, type DailyFortuneDto } from '@saju/shared';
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

/** 상담사 목록의 마지막 메시지 시각 — 오늘이면 '오후 3:35', 아니면 '12월 13일' */
export function roomTimeLabel(iso: string, todayKey: string): string {
  const key = kstDateKey(iso);
  if (key === todayKey) return timeLabel(iso);
  const [, m, d] = key.split('-').map(Number) as [number, number, number];
  return `${m}월 ${d}일`;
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

/** 오늘의 운세에서 가장 좋은 분야와 그 분야를 맡는 상담사(분야가 없으면 진) — 오늘의 운세·운세 뽑기의 '이 운세로 상담하기' */
export function fortuneCounselor(daily: Pick<DailyFortuneDto, 'categories'> | undefined | null): { field: GreetingCategory | null; counselor: ChatCounselor } {
  const field = topCategory(daily);
  return { field, counselor: counselorForField(field) };
}

/** 주소의 상담사 키가 맞는지 */
export function isChatCounselor(key: string | undefined): key is ChatCounselor {
  return Boolean(key) && (CHAT_COUNSELORS as readonly string[]).includes(key!);
}

/** 대화방 주소 — from=today 면 첫 추천 질문을 오늘의 운세를 더 묻는 질문으로 둔다 */
export function counselorPath(counselor: ChatCounselor, opts: { fromToday?: boolean } = {}): string {
  return `/ask/${counselor}${opts.fromToday ? '?from=today' : ''}`;
}

/** 마지막 글자에 받침이 있는가(한글이 아니면 없음으로 본다) */
export function hasBatchim(word: string): boolean {
  const c = word.charCodeAt(word.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0;
}

/** 상담사 이름과 받침에 맞춘 조사 — 문구의 {{counselor}}{{eun}}·{{ga}}·{{wa}} 에 넣는다(진은·재는, 진이·재가, 진과·재와) */
export function counselorVars(counselor: ChatCounselor): { counselor: string; eun: string; ga: string; wa: string } {
  const name = COUNSELOR_PERSONAS[counselor].name;
  const b = hasBatchim(name);
  return { counselor: name, eun: b ? '은' : '는', ga: b ? '이' : '가', wa: b ? '과' : '와' };
}
