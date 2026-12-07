/**
 * 결과 이미지 카드(1080×1920, 인스타 스토리 비율)에 들어갈 글 — 화면 DTO 에서 이미 보이는 값만 골라 담는 순수 함수.
 * 그리기는 lib/shareCardCanvas.ts 가 맡는다(공유 시트에서 '이미지 저장'을 누를 때 동적으로 불러온다).
 *
 * - 일간 유형 카드(사주 결과·내 사주): 일간 한자, 'X목(X木) 유형', 화면 머리글(headline), '한눈에 보는 나'의 성격 한 줄, 일주 이름.
 * - 궁합 카드: 화면에 보이는 두 사람의 이름, 궁합 점수·등급, 한 줄 결론.
 * - 이름(사주 카드)·생년월일·태어난 시각은 넣지 않는다. 궁합 카드의 이름은 사용자가 입력해 화면에 보이는 그대로다.
 * - 받은 사람이 들어올 주소는 '나도 해 보기' 화면이다: 사주는 첫 화면(/), 궁합은 /compatibility. ref 로 유입을 구분한다(analytics 의 캠페인 파라미터).
 */
import type { CompatibilityDto, ReadingDto } from '@saju/shared';
import { t } from './copy';
import { ELEMENT_META } from './format';

/** 카드 아래에 찍는 주소 — 앱·개발 서버에서도 서비스 주소를 쓴다 */
export const CARD_SITE_HOST = 'daldalsaju.com';

export type ShareCardKind = 'saju' | 'compat';

interface CardBase {
  kind: ShareCardKind;
  /** 카드 맨 아래 안내('나도 내 사주 보기 · daldalsaju.com') */
  footer: string;
  /** 저장할 PNG 파일 이름(개인정보 없이) */
  fileName: string;
  /** 받은 사람이 들어올 주소(절대 주소) */
  link: string;
  /** 파일 공유 때 함께 보내는 글 */
  shareText: string;
  /** 공유 시트의 이미지 미리보기 아래 안내 — 이미지에 무엇이 들어가는지 */
  privacyNote: string;
}

export interface SajuCardData extends CardBase {
  kind: 'saju';
  eyebrow: string;
  /** 일간 한자(예: 甲) */
  stemHanja: string;
  /** 예: 갑목(甲木) 유형 */
  typeLabel: string;
  /** 일간 뜻 한 줄(처음 보는 사람용 용어 설명) */
  termNote: string;
  /** 화면 머리글(ReadingDto.headline) */
  title: string;
  /** '한눈에 보는 나'의 성격 한 줄 — 없으면 빈 문자열 */
  summary: string;
  /** 예: 갑자일주 · 바위 위의 소나무 */
  ilju: string;
}

export interface CompatCardData extends CardBase {
  kind: 'compat';
  eyebrow: string;
  nameA: string;
  nameB: string;
  score: number;
  /** 점수 단위('점') */
  scoreUnit: string;
  grade: string;
  headline: string;
  /** 점수 기준 안내(화면의 설명과 같은 뜻) */
  note: string;
}

export type ShareCardData = SajuCardData | CompatCardData;

const clean = (s: string | undefined | null) => (s ?? '').replace(/\s+/g, ' ').trim();

/** 파일 이름용 로마자 — 한글 파일 이름을 깨뜨리는 공유 대상 앱이 있어 ASCII 로 쓴다(천간 인덱스 순) */
const STEM_ROMAN = ['gapmok', 'eulmok', 'byeonghwa', 'jeonghwa', 'muto', 'gito', 'gyeonggeum', 'singeum', 'imsu', 'gyesu'];

/** 받은 사람이 들어올 주소 — origin 은 보통 window.location.origin(앱에서는 lib/share 의 publicUrl 이 서비스 주소로 바꾼다) */
export function cardLinkOf(kind: ShareCardKind, origin: string): string {
  const base = origin.replace(/\/+$/, '');
  return kind === 'saju' ? `${base}/?ref=card_saju` : `${base}/compatibility?ref=card_compat`;
}

/** 사주 결과 → 일간 유형 카드 */
export function sajuCardOf(reading: ReadingDto, origin: string): SajuCardData {
  const dm = reading.chart.dayMaster;
  const el = ELEMENT_META[dm.element];
  const personality = reading.keyPoints?.find((k) => k.label === '성격') ?? reading.keyPoints?.[0];
  const alias = clean(reading.dayPillarTitle);
  const iljuName = reading.chart.pillars.day.ganzhi.hangul;
  return {
    kind: 'saju',
    eyebrow: t('share.image.sajuEyebrow'),
    stemHanja: dm.hanja,
    typeLabel: t('share.image.sajuType', { type: `${dm.hangul}${el.name}(${dm.hanja}${el.hanja})` }),
    termNote: t('share.image.sajuTermNote'),
    title: clean(reading.headline),
    summary: clean(personality?.text),
    ilju: alias ? t('result.iljuLabel', { ilju: iljuName, alias }) : `${iljuName}일주`,
    footer: t('share.image.footer', { host: CARD_SITE_HOST }),
    fileName: `daldalsaju-${STEM_ROMAN[dm.index] ?? 'saju'}.png`,
    link: cardLinkOf('saju', origin),
    shareText: t('share.image.sajuShareText'),
    privacyNote: t('share.image.sajuPrivacy'),
  };
}

/** 궁합 결과 → 궁합 카드 */
export function compatCardOf(dto: CompatibilityDto, origin: string): CompatCardData {
  const score = Math.max(0, Math.min(100, Math.round(dto.result.score)));
  return {
    kind: 'compat',
    eyebrow: t('share.image.compatEyebrow'),
    nameA: clean(dto.a.name) || t('common.me'),
    nameB: clean(dto.b.name) || t('common.me'),
    score,
    scoreUnit: t('share.image.scoreUnit'),
    grade: clean(dto.gradeLabel),
    headline: clean(dto.headline),
    note: t('share.image.compatNote'),
    footer: t('share.image.footer', { host: CARD_SITE_HOST }),
    fileName: `daldalsaju-compatibility-${score}.png`,
    link: cardLinkOf('compat', origin),
    shareText: t('share.image.compatShareText'),
    privacyNote: t('share.image.compatPrivacy'),
  };
}

// ---------------------------------------------------------------------------
// 줄바꿈 — 캔버스에는 자동 줄바꿈이 없어 직접 나눈다(measure 는 ctx.measureText 의 너비)
// ---------------------------------------------------------------------------

export type Measure = (text: string) => number;

const ELLIPSIS = '…';
/** 줄 첫머리에 오면 어색한 문장 부호 */
const NO_LINE_START = /^[.,!?)\]}…·、。'"’”]/;

/** 한 줄에 넣고 넘치면 끝을 '…'로 줄인다 */
export function fitLine(text: string, maxWidth: number, measure: Measure): string {
  const s = text.trim();
  if (measure(s) <= maxWidth) return s;
  const chars = Array.from(s);
  let lo = 0;
  let hi = chars.length;
  // 이분 탐색으로 '…'를 붙여 들어가는 가장 긴 앞부분을 찾는다
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(chars.slice(0, mid).join('').trimEnd() + ELLIPSIS) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return chars.slice(0, lo).join('').trimEnd() + ELLIPSIS;
}

/**
 * 띄어쓰기 단위로 줄을 나누고(한국어는 어절 단위로 끊는 것이 자연스럽다), 한 어절이 한 줄보다 길면 글자 단위로 나눈다.
 * maxLines 를 넘으면 마지막 줄을 '…'로 줄인다.
 */
export function wrapLines(text: string, maxWidth: number, measure: Measure, maxLines = Infinity): string[] {
  const words = clean(text).split(' ').filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  const push = (line: string) => lines.push(line);
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (measure(next) <= maxWidth) {
      cur = next;
      continue;
    }
    if (cur) push(cur);
    if (measure(word) <= maxWidth) {
      cur = word;
      continue;
    }
    // 한 줄보다 긴 어절 — 글자 단위로 나눈다(문장 부호가 줄 첫머리에 오지 않게 앞 줄에 붙인다)
    cur = '';
    for (const ch of Array.from(word)) {
      if (cur && measure(cur + ch) > maxWidth && !NO_LINE_START.test(ch)) {
        push(cur);
        cur = ch;
      } else cur += ch;
    }
  }
  if (cur) push(cur);
  if (lines.length <= maxLines) return lines;
  // 남은 줄을 이어 붙이면 한 줄보다 길므로 fitLine 이 끝을 '…'로 줄인다
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = fitLine(lines.slice(maxLines - 1).join(' '), maxWidth, measure);
  return kept;
}

/**
 * 줄 수는 wrapLines 와 같게 두고 줄 길이를 고르게 나눈다 — 가운데 정렬한 제목의 마지막 줄에 한 어절만 남지 않게.
 * 줄 수가 그대로인 가장 좁은 폭을 찾아 그 폭으로 다시 나눈다. 넘쳐서 '…'로 줄인 글은 그대로 둔다.
 */
export function balancedLines(text: string, maxWidth: number, measure: Measure, maxLines = Infinity): string[] {
  const lines = wrapLines(text, maxWidth, measure, maxLines);
  if (lines.length < 2 || lines[lines.length - 1]!.endsWith(ELLIPSIS)) return lines;
  const n = lines.length;
  let lo = Math.floor(maxWidth / n);
  let hi = Math.ceil(maxWidth);
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (wrapLines(text, mid, measure).length <= n) hi = mid;
    else lo = mid + 1;
  }
  return wrapLines(text, hi, measure);
}
