/**
 * 타로 화면 공용 규칙 — 질문 초안(질문 화면 → 섞기 화면), 섞기 전 입력 확인, 무료/유료 펼침 구분.
 * 서버가 같은 규칙을 다시 확인한다(apps/api/src/modules/tarot/service.ts) — 여기서는 버튼을 막고 안내만 한다.
 */
import { TAROT_FOCUS_KEYS, TAROT_OPTION_MAX, TAROT_QUESTION_MAX, TAROT_SPREADS, TAROT_TOPICS, type TarotFocus, type TarotSpread, type TarotTopic } from '@saju/shared';
import { t } from './copy';

export const TAROT_DRAFT_KEY = 'yd.tarotDraft';
export interface TarotDraft {
  topic: TarotTopic;
  question: string;
  /** 양자택일 선택지 */
  optionA?: string;
  optionB?: string;
  /** 궁합 타로 — 나(사주 결합)와 상대 */
  profileId?: string;
  partnerProfileId?: string;
  /** 켈틱 크로스의 고민 분야 — 고르지 않으면 전체 흐름으로 읽는다 */
  focus?: TarotFocus;
}

/** 상품이 없는 펼침(오늘의 카드·예·아니오)은 깊은 풀이 없이 전부 무료 */
export const isPaidSpread = (spread: TarotSpread) => Boolean(TAROT_SPREADS[spread].productId);

const same = (a: string, b: string) => a.toLowerCase().replace(/\s+/g, ' ').trim() === b.toLowerCase().replace(/\s+/g, ' ').trim();

/** 섞기 전에 막을 입력 오류 — 없으면 null */
export function draftError(d: TarotDraft): string | null {
  const spread = TAROT_TOPICS[d.topic].spread;
  const q = d.question.trim();
  if (q.length > TAROT_QUESTION_MAX) return t('tarot.question.errors.tooLong', { max: TAROT_QUESTION_MAX });
  if (spread === 'yesno' && !q) return t('tarot.spreads.yesno.questionRequired');
  if (spread === 'choice') {
    const a = d.optionA?.trim() ?? '';
    const b = d.optionB?.trim() ?? '';
    if (!a || !b) return t('tarot.question.errors.optionRequired');
    if (a.length > TAROT_OPTION_MAX || b.length > TAROT_OPTION_MAX) return t('tarot.question.errors.optionTooLong', { max: TAROT_OPTION_MAX });
    if (same(a, b)) return '서로 다른 두 선택지를 적어 주세요.';
  }
  if (spread === 'compat' && !d.partnerProfileId) return t('tarot.spreads.compat.partnerRequired');
  return null;
}

/** 섞기·뽑기 API 에 함께 보낼 펼침 방식별 입력 */
export function draftExtras(d: TarotDraft): { optionA?: string; optionB?: string; partnerProfileId?: string; focus?: TarotFocus } {
  const spread = TAROT_TOPICS[d.topic].spread;
  if (spread === 'choice') return { optionA: d.optionA?.trim(), optionB: d.optionB?.trim() };
  if (spread === 'compat') return { partnerProfileId: d.partnerProfileId };
  // 켈틱 크로스만 고민 분야를 보낸다. 섞기와 뽑기 요청이 같은 값을 보내야 같은 질문으로 판정된다
  const focus = draftFocus(d);
  return focus ? { focus } : {};
}

/** 초안에 담긴 고민 분야 — 켈틱 크로스가 아니거나 목록에 없는 값(저장해 둔 옛 초안)이면 undefined */
export function draftFocus(d: TarotDraft): TarotFocus | undefined {
  if (TAROT_TOPICS[d.topic].spread !== 'celtic') return undefined;
  return TAROT_FOCUS_KEYS.find((k) => k === d.focus);
}

const KST_OFFSET = 9 * 60 * 60_000;

/** 한국 시간 '오후 3시 20분'. 오늘이 아니면 '12월 25일 오전 12시 5분'처럼 날짜를 붙인다 */
export function retryTimeLabel(ms: number, now: number): string {
  const k = new Date(ms + KST_OFFSET);
  const n = new Date(now + KST_OFFSET);
  const h = k.getUTCHours();
  const m = k.getUTCMinutes();
  const time = `${h < 12 ? '오전' : '오후'} ${h % 12 === 0 ? 12 : h % 12}시${m ? ` ${m}분` : ''}`;
  const sameDay = k.getUTCFullYear() === n.getUTCFullYear() && k.getUTCMonth() === n.getUTCMonth() && k.getUTCDate() === n.getUTCDate();
  return sameDay ? time : `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 ${time}`;
}
