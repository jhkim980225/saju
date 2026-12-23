/** AI 상담 — 요청 ID, 상담 맞춤 정보, 매일 저녁 질문권, 질문 요청과 대화방·메시지(상담사 정의는 counselors.ts) */
import { z } from 'zod';
import { idString } from './common.js';
import { CHAT_COUNSELORS, type ChatCounselor } from './counselors.js';

/**
 * 요청 ID — 앱이 보낼 때마다 새로 만든다(crypto.randomUUID). 같은 요청이 두 번 도착해도(응답 유실 뒤 재시도·두 번 누름)
 * 서버가 질문권을 한 번만 차감하도록 알아보는 표시다
 */
export const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
export const requestIdSchema = z.string().regex(REQUEST_ID_PATTERN, '요청 ID 형식이 올바르지 않아요.');

/**
 * 상담 맞춤 정보 — 대화방 안의 짧은 질문(요즘 곁에 있는 사람·하는 일·가장 궁금한 것)으로 받는다.
 * 서버에 따로 저장하지 않고, 화면이 이 기기에 프로필마다 저장해 두었다가 질문할 때 함께 보낸다. 'private' 은 '말하고 싶지 않아요'.
 */
export const CHAT_CONTEXT_OPTIONS = {
  love: ['married', 'dating', 'crush', 'single', 'private'],
  work: ['employee', 'business', 'student', 'jobseeking', 'resting', 'private'],
  focus: ['love', 'work', 'money', 'health', 'relationship', 'private'],
} as const;
export const CHAT_CONTEXT_LABEL = {
  love: { married: '배우자가 있어요', dating: '만나는 사람이 있어요', crush: '마음 가는 사람이 있어요', single: '지금은 혼자예요', private: '말하고 싶지 않아요' },
  work: { employee: '회사에 다녀요', business: '내 일을 하고 있어요', student: '공부하고 있어요', jobseeking: '일을 찾고 있어요', resting: '잠시 쉬고 있어요', private: '말하고 싶지 않아요' },
  focus: { love: '연애·결혼', work: '일·진로', money: '돈·재물', health: '건강·컨디션', relationship: '사람 관계', private: '말하고 싶지 않아요' },
} as const;
export const chatContextSchema = z.object({
  love: z.enum(CHAT_CONTEXT_OPTIONS.love).optional(),
  work: z.enum(CHAT_CONTEXT_OPTIONS.work).optional(),
  focus: z.enum(CHAT_CONTEXT_OPTIONS.focus).optional(),
});
export type ChatContextDto = z.infer<typeof chatContextSchema>;

/**
 * 매일 저녁 질문권(docs/features/ask.md 「매일 저녁 질문권」) — 매일 20:00 KST 에 회원에게 주는 무상 질문권 수.
 * 예전의 '오늘의 무료 질문'(회원이 하루 1번 질문권 없이 묻기)을 2026-12-15 에 이것으로 바꿨다
 */
export const DAILY_TICKET_CREDITS = 1;
/** 매일 저녁 질문권을 받을 수 있는 무상 질문권 잔액 상한 — 무상 잔액이 이 수보다 적은 회원에게만 준다(유상 잔액은 세지 않는다) */
export const DAILY_TICKET_FREE_CAP = 2;

/**
 * 대화방에 들어온 경로(관리자 상담 화면이 센다, docs/features/ask.md) — list 상담사 목록, today 오늘의 운세 카드, draw 첫 화면 운세 뽑기 결과.
 * 화면이 알 때만 보내고, 모르면(주소로 바로 들어옴·다른 화면에서 돌아옴) 보내지 않는다
 */
export const CHAT_SOURCES = ['list', 'today', 'draw'] as const;
export type ChatSource = (typeof CHAT_SOURCES)[number];

export const chatSendSchema = z.object({
  profileId: idString,
  /** 답할 상담사(선택, 없으면 진) — packages/shared/src/counselors.ts */
  counselor: z.enum(CHAT_COUNSELORS).optional(),
  message: z.string().trim().min(1).max(500),
  requestId: requestIdSchema.optional(),
  /** 상담 맞춤 정보(선택) — AI 와 규칙 기반 답변이 참고한다 */
  context: chatContextSchema.optional(),
  /** 들어온 경로(선택) — 질문 기록에만 남기고 답에는 쓰지 않는다 */
  source: z.enum(CHAT_SOURCES).optional(),
});
export interface ChatMessageDto {
  id: string;
  role: 'user' | 'assistant';
  /** 이 메시지가 속한 대화방의 상담사 */
  counselor: ChatCounselor;
  content: string;
  createdAt: string;
}
/** 상담사별 대화방 목록 한 줄 — GET /chat/rooms?profileId */
export interface ChatRoomDto {
  counselor: ChatCounselor;
  /** 마지막 메시지(앞 80자), 대화가 없으면 null */
  lastMessage: string | null;
  lastAt: string | null;
}

export interface ChatReplyDto {
  reply: ChatMessageDto;
  creditsLeft: number;
  generator: 'rule' | 'ai';
}
