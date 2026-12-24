/** 타로 — 주제·펼침 방식 정의, 섞기·뽑기 요청, 카드·리딩·기록 */
import { z } from 'zod';
import { idString } from './common.js';
import type { ReadingSection } from './saju.js';

/** 주제 — 홈 타일 순서. spread 는 이 주제로 뽑을 때 쓰는 펼침 방식 */
export const TAROT_TOPICS = {
  love: { label: '연애', title: '우리 관계, 지금 어디쯤일까요?', spread: 'three' },
  feelings: { label: '속마음', title: '그 사람은 어떤 마음일까요?', spread: 'feelings5' },
  reunion: { label: '재회', title: '지난 관계, 다시 이어질 수 있을까요?', spread: 'reunion5' },
  career: { label: '일·진로', title: '이 길로 가도 괜찮을까요?', spread: 'three' },
  money: { label: '돈', title: '돈의 흐름, 어떻게 챙길까요?', spread: 'three' },
  relation: { label: '관계', title: '사람 사이, 어떻게 풀어 볼까요?', spread: 'three' },
  self: { label: '나', title: '요즘 내 마음은 어디에 있을까요?', spread: 'three' },
  // ── 2차: 펼침 방식이 곧 주제 (타로 홈의 '펼침 방식으로 고르기') ──
  yesno: { label: '예·아니오', title: '할까, 말까 고민될 때', spread: 'yesno' },
  choice: { label: '양자택일', title: '둘 중 무엇을 고를까요?', spread: 'choice' },
  compat: { label: '궁합', title: '두 사람, 어떻게 어울릴까요?', spread: 'compat' },
  celtic: { label: '켈틱 크로스', title: '한 가지 고민을 깊고 넓게', spread: 'celtic' },
} as const;
export type TarotTopic = keyof typeof TAROT_TOPICS;
export const TAROT_TOPIC_KEYS = Object.keys(TAROT_TOPICS) as TarotTopic[];

export interface TarotPositionDef {
  key: string;
  label: string;
  hint: string;
}

/** 펼침 방식 — freeCards: 무료로 자리별 풀이까지 보여 주는 앞쪽 카드 수 */
export const TAROT_SPREADS = {
  daily: {
    name: '오늘의 카드',
    cards: 1,
    freeCards: 1,
    productId: null,
    positions: [{ key: 'today', label: '오늘의 메시지', hint: '오늘 마음에 두면 좋은 한 가지' }],
  },
  three: {
    name: '질문 리딩 3장',
    cards: 3,
    freeCards: 0,
    productId: 'tarot_question_3',
    positions: [
      { key: 'situation', label: '지금 상황', hint: '지금 가장 크게 작용하는 것' },
      { key: 'flow', label: '흐름', hint: '이대로 갈 때 이어지기 쉬운 방향' },
      { key: 'advice', label: '조언', hint: '지금 해 볼 수 있는 한 가지' },
    ],
  },
  feelings5: {
    name: '연애 속마음 5장',
    cards: 5,
    freeCards: 1,
    productId: 'tarot_love_5',
    positions: [
      { key: 'me', label: '나의 마음', hint: '이 관계에서 내가 느끼는 것' },
      { key: 'outer', label: '겉으로 보이는 마음', hint: '말과 행동으로 드러나는 것' },
      { key: 'inner', label: '안에 있는 마음', hint: '쉽게 드러내지 않는 생각' },
      { key: 'between', label: '둘 사이의 흐름', hint: '두 사람 사이의 분위기' },
      { key: 'help', label: '도움이 되는 것', hint: '관계를 위해 해 볼 수 있는 일' },
    ],
  },
  reunion5: {
    name: '재회 5장',
    cards: 5,
    freeCards: 1,
    productId: 'tarot_love_5',
    positions: [
      { key: 'why', label: '멀어진 이유', hint: '관계가 어긋난 흐름' },
      { key: 'me', label: '지금 나의 마음', hint: '아직 남아 있는 감정' },
      { key: 'them', label: '상대 쪽 흐름', hint: '상대에게서 보이는 신호' },
      { key: 'ahead', label: '앞으로의 흐름', hint: '지금 그대로 갈 때 이어지기 쉬운 방향' },
      { key: 'need', label: '나에게 필요한 것', hint: '다시 다가가든 놓아주든, 먼저 챙길 것' },
    ],
  },
  // ── 2차 펼침 방식 (docs/research/06-tarot-ux-copy.md §8.2·§8.4) ──
  /** 예·아니오 — 무료(하루 TAROT_YESNO_DAILY_FREE 회). 기울기는 카드·방향별 표(content yesNo)로 정한다 */
  yesno: {
    name: '예·아니오 한 장',
    cards: 1,
    freeCards: 1,
    productId: null,
    positions: [{ key: 'lean', label: '기울기', hint: '지금 흐름이 향하는 쪽' }],
  },
  /** 양자택일 — 선택지 A·B 를 나란히 비교한다. 어느 한쪽을 정답으로 표시하지 않는다 */
  choice: {
    name: '양자택일 3장',
    cards: 3,
    freeCards: 1,
    productId: 'tarot_choice_3',
    positions: [
      { key: 'now', label: '지금의 나', hint: '고민하는 나의 상태' },
      { key: 'optionA', label: 'A를 고르면', hint: 'A 쪽의 흐름' },
      { key: 'optionB', label: 'B를 고르면', hint: 'B 쪽의 흐름' },
    ],
  },
  /** 궁합 타로 — 저장된 두 사람의 원국으로 사주 근거를 함께 읽는다 */
  compat: {
    name: '궁합 타로 5장',
    cards: 5,
    freeCards: 1,
    productId: 'tarot_compat_5',
    positions: [
      { key: 'me', label: '나의 마음', hint: '이 관계에서 내가 느끼는 것' },
      { key: 'partner', label: '상대의 마음', hint: '상대가 이 관계에서 느끼는 것' },
      { key: 'bond', label: '서로 끌리는 점', hint: '두 사람을 이어 주는 것' },
      { key: 'friction', label: '조율할 점', hint: '부딪히기 쉬운 지점' },
      { key: 'together', label: '함께 챙길 것', hint: '관계를 위해 둘이 해 볼 수 있는 일' },
    ],
  },
  /** 켈틱 크로스 — 고전 10자리. 2번(가로막는 것)은 1번 위에 90° 돌려 놓는다 */
  celtic: {
    name: '켈틱 크로스 10장',
    cards: 10,
    freeCards: 0,
    productId: 'tarot_celtic_10',
    positions: [
      { key: 'present', label: '지금 상황', hint: '고민의 중심' },
      { key: 'cross', label: '가로막는 것', hint: '중심을 가로지르는 힘' },
      { key: 'root', label: '바탕', hint: '상황의 바탕이 된 일' },
      { key: 'past', label: '지나가는 것', hint: '가까운 과거' },
      { key: 'goal', label: '바라는 것', hint: '의식하고 있는 목표' },
      { key: 'near', label: '다가오는 것', hint: '가까운 앞날의 흐름' },
      { key: 'attitude', label: '나의 태도', hint: '내가 상황을 대하는 방식' },
      { key: 'surroundings', label: '주변', hint: '주변 사람과 환경' },
      { key: 'hopes', label: '바람과 걱정', hint: '마음속 기대와 두려움' },
      { key: 'outcome', label: '흐름의 방향', hint: '이대로 갈 때 이어지기 쉬운 결과' },
    ],
  },
} as const satisfies Record<string, { name: string; cards: number; freeCards: number; productId: string | null; positions: readonly TarotPositionDef[] }>;
export type TarotSpread = keyof typeof TAROT_SPREADS;
/** 사용자가 직접 뽑는 펼침 방식 (오늘의 카드 제외) */
export const TAROT_DRAW_SPREADS = ['three', 'feelings5', 'reunion5', 'yesno', 'choice', 'compat', 'celtic'] as const;
export type TarotDrawSpread = (typeof TAROT_DRAW_SPREADS)[number];
/** 펼침 방식이 곧 주제인 2차 스프레드 — 타로 홈에서 주제 타일과 따로 보여 준다 */
export const TAROT_SPREAD_TOPICS = ['yesno', 'choice', 'compat', 'celtic'] as const satisfies readonly TarotTopic[];
export const TAROT_DECK_SIZE = 78;
export const TAROT_QUESTION_MAX = 80;
/** 양자택일 선택지 글자 수 */
export const TAROT_OPTION_MAX = 20;
/** 예·아니오 무료 횟수 (KST 하루 기준, 같은 질문 다시 열기는 횟수에 넣지 않는다) */
export const TAROT_YESNO_DAILY_FREE = 1;
/** 켈틱 크로스의 고민 분야 — 고르지 않으면 전체 흐름으로 읽는다 */
export const TAROT_FOCUS_KEYS = ['love', 'career', 'money', 'relation', 'self'] as const;
export type TarotFocus = (typeof TAROT_FOCUS_KEYS)[number];
/** '자리끼리 견주어 읽기' 섹션에서 견주는 쌍의 수. 잠긴 화면의 목차가 쓴다 */
export const TAROT_LINK_PAIRS: Record<TarotSpread, number> = { daily: 0, yesno: 0, choice: 0, three: 1, feelings5: 2, reunion5: 2, compat: 2, celtic: 5 };

const tarotQuestion = z.string().trim().max(TAROT_QUESTION_MAX).optional();
const tarotOption = z.string().trim().min(1).max(TAROT_OPTION_MAX).optional();

export const tarotShuffleSchema = z.object({
  spread: z.enum(TAROT_DRAW_SPREADS),
  topic: z.enum(TAROT_TOPIC_KEYS as [TarotTopic, ...TarotTopic[]]),
  question: tarotQuestion,
  /** 양자택일 선택지 A·B (choice 에서 필수) */
  optionA: tarotOption,
  optionB: tarotOption,
  /** 궁합 타로에서 함께 볼 상대 프로필 (compat 에서 필수) */
  partnerProfileId: idString.optional(),
  /** 켈틱 크로스의 고민 분야. 다른 펼침에서는 서버가 무시한다 */
  focus: z.enum(TAROT_FOCUS_KEYS).optional(),
});
export type TarotShuffleDto = z.input<typeof tarotShuffleSchema>;

export const tarotDrawSchema = tarotShuffleSchema.extend({
  deckToken: z.string().min(10).max(200),
  /** 뒤집힌 78장 중 고른 자리(0~77), 펼침 순서대로 */
  picks: z.array(z.number().int().min(0).max(TAROT_DECK_SIZE - 1)).min(1).max(10),
  /** 사주 결합 해석에 쓸 프로필 */
  profileId: idString.optional(),
});
export type TarotDrawDto = z.input<typeof tarotDrawSchema>;

export interface TarotShuffleResultDto {
  deckToken: string;
  deckSize: number;
  expiresAt: string;
  /** 오늘 같은 질문으로 이미 뽑은 리딩 — 있으면 다시 뽑지 않고 그 결과로 안내 */
  existingReadingId: string | null;
}

export interface TarotCardDto {
  id: string;
  /** 덱 인덱스 0~77 */
  index: number;
  nameKo: string;
  nameEn: string;
  arcana: 'major' | 'minor';
  suit: 'wands' | 'cups' | 'swords' | 'pentacles' | null;
  number: number;
  orientation: 'upright' | 'reversed';
  /** 카드 그림 경로 (웹 public 기준) */
  image: string;
  /** 그림 설명 — 대체 텍스트 */
  imagery: string;
  keywords: string[];
  /** 전통적인 카드 뜻 한 줄 */
  meaning: string;
  /** 달달사주 방식의 오행 연결 */
  element: 'wood' | 'fire' | 'earth' | 'metal' | 'water';
  yesNo: 'yes' | 'no' | 'maybe';
}

export interface TarotPlacedCardDto extends TarotCardDto {
  position: TarotPositionDef;
  /** 이 자리와 주제에 맞춘 한 줄 */
  line: string;
}

export interface TarotReadingDto {
  id: string;
  spread: TarotSpread;
  spreadName: string;
  topic: TarotTopic | null;
  question: string | null;
  /** 리딩 날짜(KST, YYYY-MM-DD) */
  date: string;
  createdAt: string;
  cards: TarotPlacedCardDto[];
  /** 카드가 건네는 한 줄 */
  headline: string;
  /** 무료·유료 공통 섹션 — 잠긴 섹션은 요약·목차·사실 한 줄(lockFact)만 */
  sections: ReadingSection[];
  locked: boolean;
  productId: string | null;
  /** 사주 결합에 쓴 프로필 이름 */
  profileName: string | null;
  /** 해석 근거 한 줄 (일간·용신·카드 원소) */
  basis: string | null;
  generator: 'rule' | 'ai';
  disclaimer: string;
  /** 예·아니오 — 카드·방향별 표로 정한 기울기 (다른 펼침 방식은 null) */
  lean?: TarotYesNoLean | null;
  /** 양자택일 선택지 */
  options?: { a: string; b: string } | null;
  /** 궁합 타로 — 함께 본 상대 이름 */
  partnerName?: string | null;
  /** 켈틱 크로스의 고민 분야 (고르지 않았거나 다른 펼침 방식이면 null) */
  focus?: TarotFocus | null;
  /** AI 이야기(카드끼리 이어지는 이야기)의 상태 */
  aiStory?: TarotAiStoryState;
}

/**
 * AI 이야기의 상태.
 * - ready: AI 이야기가 있음
 * - retry: 아직 만들지 못했고 retryAt 뒤에 다시 만들 수 있음(다른 요청이 만드는 중일 때도 이 상태)
 * - failed: 정해진 횟수를 모두 써서 더 만들지 않음
 * - off: AI 기능이 꺼져 있음
 * - none: 무료 펼침이거나 잠긴 리딩
 */
export interface TarotAiStoryState {
  status: 'ready' | 'retry' | 'failed' | 'off' | 'none';
  /** 다시 만들 수 있는 시각(ISO 시각) */
  retryAt: string | null;
}

/** 예·아니오 기울기 — maybe 는 '조건부(아직 열려 있음)' */
export type TarotYesNoLean = 'yes' | 'no' | 'maybe';

export interface TarotHistoryItemDto {
  id: string;
  spread: TarotSpread;
  spreadName: string;
  topic: TarotTopic | null;
  question: string | null;
  date: string;
  cards: { id: string; nameKo: string; orientation: 'upright' | 'reversed'; image: string }[];
  locked: boolean;
}
