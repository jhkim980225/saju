import type { ChatCounselor } from '@saju/shared';
import ko from '@/i18n/ko.json';

/** 분야별 추천 질문 분야(맞춤 정보의 '가장 궁금한 것'과 같은 열쇠) */
export const POPULAR = Object.fromEntries(Object.entries(ko.ask.popular).map(([k, v]) => [k, Object.values(v)])) as Record<keyof typeof ko.ask.popular, string[]>;
export const POPULAR_GROUPS = Object.keys(POPULAR) as (keyof typeof POPULAR)[];

/**
 * 입력창 위 추천 질문 — 앞에서부터
 * 1) 오늘의 운세에서 들어왔으면 오늘의 운세를 더 묻는 질문,
 * 2) 맞춤 정보의 '가장 궁금한 것' 분야의 질문(상담사는 말투 유형으로 나뉘고 모두 모든 분야를 받는다),
 * 3) 이 상담사의 말투가 드러나는 질문(ask.counselorQuestions).
 */
export function suggestionList(counselor: ChatCounselor, focus: string | undefined, first?: string | null): string[] {
  const mine = focus && focus in POPULAR ? POPULAR[focus as keyof typeof POPULAR] : [];
  const own = Object.values(ko.ask.counselorQuestions[counselor]);
  return [...new Set([...(first ? [first] : []), ...mine, ...own])];
}
