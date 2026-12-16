/**
 * 상담·꿈풀이·타로 이야기 AI 출력의 문체 검사(docs/PLAIN_KOREAN.md).
 *
 * 리포트 다듬기는 초안과 비교해 새로 들어온 용어·비유가 있으면 그 섹션을 초안으로 되돌린다(ai/service.ts polishSections).
 * 상담·꿈풀이·타로 이야기에는 비교할 초안이 없으므로, 지시문(PLAIN_VOICE)이 금지한 것만 문장 단위로 걸러 낸다.
 * - 한자(甲·庚金 같은 글자): 괄호 안의 한자 표기('경금(庚金)')는 괄호째 지우고, 그 밖의 한자가 든 문장은 뺀다
 * - 읽는 사람을 '당신'·'그대'·'귀하'로 부른 문장
 * - 비유·관용구·유아적인 표현(plainGuard 의 FIGURATIVE·CHILDISH)이 든 문장
 * 사용자가 직접 쓴 말(질문·꿈 이야기)이나 근거 자료(사전 해석·카드 뜻)에 이미 있는 표현은 허용한다 — 꿈에 나온 '보물'처럼.
 * 명리학 용어(일간·용신 등)는 처음 나올 때 뜻을 붙여 쓸 수 있으므로 막지 않는다.
 * 빼야 할 문장이 많으면(3분의 1 초과) 답 전체를 쓰지 않는다(null) — 호출부가 규칙 기반 결과로 대신한다.
 *
 * 상담(물어보기)은 상담사마다 말투가 다르다(docs/decisions/2026-12-persona-counselors.md) — chatAllowance 로 허용 범위를 넓힌다.
 * - 이 검사에는 원래 어미·높임 단계·감탄·말줄임표를 보는 항목이 없다. 그래서 반말(재), 감탄("아,"·"음,"), 말줄임표(몽)는 그대로 통과한다.
 * - 상담사 말버릇·말투 예시(counselors.ts)에 들어 있는 표현은 허용한다(지금 정의에는 걸리는 표현이 없지만, 정의를 고쳐도 답이 버려지지 않게).
 * - CHILDISH 가운데 그 상담사 말투에서 성인 일상어로 쓰이는 낱말만 따로 허용한다(COUNSELOR_TONE_WORDS). FIGURATIVE(비유·관용구)는 풀지 않는다.
 * - 한자와 '당신'·'그대'·'귀하'는 모든 상담사에게 계속 막고, 상담에서는 반말 호칭 '너'도 막는다(재도 '서윤님'처럼 부른다).
 *
 * 상담 답에만 문장을 빼기 전에 두 가지를 고친다(2026-12-16 실제 모델 점검: 20개 중 4개 답이 사주 요약의 한자를 옮겨 적어 문장이 빠졌고, 하나는 **굵게**를 썼다).
 * 리포트·꿈풀이·타로 검사에는 적용하지 않는다(chatAllowance 만 켠다).
 * 1. 마크다운 기호 지우기(stripMarkdown) — 채팅 화면은 글자 그대로 보여 준다. '**'·'__', 줄머리의 '#'·'- '·'* '를 지우고 줄바꿈은 둔다
 * 2. 간지·오행 한자 읽기(readGanzhi) — 괄호 안 한자 표기를 지운 뒤, 남은 천간·지지·오행 한자를 한글 독음으로 바꾼다('일간 庚은' → '일간 경은', '甲申에서' → '갑신에서').
 *    괄호를 먼저 지우므로 '금(庚) 기운'은 '금(경) 기운'이 아니라 '금 기운'이 된다. 사용자가 직접 쓴 한자는 그대로 두고, 바꾼 뒤에도 남는 다른 한자는 지금처럼 문장을 뺀다.
 * 그리고 상담 답에서는 지시문이 새어 나온 문장(META_LEAK_RE — '사용자가 ~', '해요체', '첫 두 문장' 등)도 뺀다.
 */
import { COUNSELOR_PERSONAS, type ChatCounselor } from '@saju/shared';
import { toneProblems } from '../interpretation/plainGuard.js';

const HANJA_RE = /[一-鿿]/g;
/** '경금(庚金)', '용신 목(木)'처럼 한글 뒤 괄호 안 한자 표기 — 괄호째 지운다 */
const HANJA_PAREN_RE = /\s?[(（][一-鿿·,\s]+[)）]/g;
/** '그대로'·'귀하게/귀하다'(일상어)는 호칭이 아니라 걸리지 않게 뒤 글자를 본다 */
const YOU_RE = /(?:^|[^가-힣])(당신|그대(?!로)|귀하(?![게고다지]))/g;
/** 반말 호칭 '너'(너는·너를·너의·너도·너랑·너한테·너에게·너가·너만) — '너무'·'너희'·'너도밤나무'는 걸리지 않게 낱말 끝을 본다 */
const NEO_RE = /(?:^|[^가-힣])(너)(?=(?:는|를|의|도|랑|한테|에게|가|만)?(?:[^가-힣]|$))/g;
/** 문장 끝 — 마침표·물음표·느낌표 뒤 공백 */
const SENTENCE_SPLIT = /(?<=[.!?])\s+/;
/** 빼도 되는 문장 비율의 상한 — 넘으면 답 전체를 버린다 */
const MAX_DROP_RATIO = 1 / 3;

export interface PlainAllowance {
  /** 비유·관용구·'당신'을 허용할 근거 글(사용자 입력, 사전 해석, 카드 뜻 등) */
  tone: string;
  /** 한자를 허용할 근거 글(사용자가 직접 쓴 글만 — 사주 요약·basis 의 한자는 옮기지 말라고 지시했다) */
  hanja: string;
  /** 근거 글과 상관없이 더 허용할 표현(toneProblems 가 돌려주는 낱말) — 상담사 말투(chatAllowance) */
  toneWords?: readonly string[];
  /** 반말 호칭 '너'도 막는다 — 상담(chatAllowance) */
  blockNeo?: boolean;
  /** 문장을 빼기 전에 천간·지지·오행 한자를 한글 독음으로 바꾼다 — 상담(chatAllowance) */
  readGanzhi?: boolean;
  /** 문장을 빼기 전에 마크다운 기호를 지운다 — 상담(chatAllowance) */
  stripMarkdown?: boolean;
  /** 지시문·답을 짜는 생각을 그대로 적은 문장을 뺀다 — 상담(chatAllowance) */
  blockMeta?: boolean;
}

/**
 * 지시문이 답에 새어 나온 문장 — 2026-12-16 다시 돌린 점검에서 도의 답 첫 문단이
 * "사용자가 이름을 밝히지 않았으므로 이름 없이 말합니다. 상담사 도의 말투(해요체, 담백), 선택지 구조로 답합니다."였다.
 * 상담 답은 사용자를 이름으로 부르거나 주어를 빼므로 '사용자가'·'해요체'·'첫 두 문장' 같은 말이 나오지 않는다
 */
export const META_LEAK_RE =
  /사용자(?:가|는|의|에게|를)\s|사용자\s?(?:성별|이름)|사주 요약의|해요체|합쇼체|반말체|반말로 씁니다|(?:정리|팩폭|감성|분석)형(?:으로|답게)\s?(?:씁|답|말)|상담사 문단|상담사 [진재몽도]의 말투|첫 두 문장|첫 문장에서|이름 없이 말합니다|"[^"]{1,12}님"(?:으로|이라고) 부릅니다|요약에 근거하|지시문|답을 짜는 순서/;

/** 천간·지지·오행 한자의 한글 독음 — 상담 답에서 문장을 빼기 전에 바꾼다 */
const GANZHI_READING: Record<string, string> = {
  甲: '갑', 乙: '을', 丙: '병', 丁: '정', 戊: '무', 己: '기', 庚: '경', 辛: '신', 壬: '임', 癸: '계',
  子: '자', 丑: '축', 寅: '인', 卯: '묘', 辰: '진', 巳: '사', 午: '오', 未: '미', 申: '신', 酉: '유', 戌: '술', 亥: '해',
  木: '목', 火: '화', 土: '토', 金: '금', 水: '수',
};
const GANZHI_HANJA_RE = new RegExp(`[${Object.keys(GANZHI_READING).join('')}]`, 'g');

/** 천간·지지·오행 한자를 한글로 읽는다 — allowed(사용자가 직접 쓴 한자)는 그대로 둔다 */
export function readGanzhi(text: string, allowed: ReadonlySet<string> = new Set()): string {
  return text.replace(GANZHI_HANJA_RE, (c) => (allowed.has(c) ? c : GANZHI_READING[c]!));
}

/**
 * 한 줄의 마크다운 기호를 지운다 — '**'·'__'(굵게), 줄머리의 '#'(제목)·'- '·'* '·'• '(목록 기호), 구분선('---'·'***')만 있는 줄.
 * 줄바꿈은 건드리지 않는다(cleanAiText 가 줄 단위로 넘긴다)
 */
export function stripMarkdownLine(line: string): string {
  if (/^\s*(?:[-*_]\s*){3,}$/.test(line)) return '';
  return line.replace(/\*\*|__/g, '').replace(/^(\s*)(?:#{1,6}\s*|[-*•]\s+)/, '$1');
}

/**
 * 상담사 말투에서 성인 일상어로 쓰이는 CHILDISH 낱말 — 그 상담사 답에서만 허용한다.
 * - 재: "콕 집어 말하면"(돌려 말하지 않는 말투)
 */
const COUNSELOR_TONE_WORDS: Record<ChatCounselor, readonly string[]> = {
  jin: [],
  jae: ['콕'],
  mong: [],
  do: [],
};

/** 상담 답의 문체 검사 허용 범위 — 사용자가 이 방에서 쓴 말(said) + 그 상담사의 말버릇·말투 예시 + 상담사별 허용 낱말 */
export function chatAllowance(counselor: ChatCounselor, said: string): PlainAllowance {
  const p = COUNSELOR_PERSONAS[counselor];
  const voice = [...p.speech.habits, ...p.speech.samples].join('\n');
  return {
    tone: said,
    hanja: said,
    toneWords: [...toneProblems(voice), ...COUNSELOR_TONE_WORDS[counselor]],
    blockNeo: true,
    readGanzhi: true,
    stripMarkdown: true,
    blockMeta: true,
  };
}

const hanjaOf = (text: string) => new Set(text.match(HANJA_RE) ?? []);
const youOf = (text: string) => new Set([...text.matchAll(YOU_RE), ...text.matchAll(NEO_RE)].map((m) => m[1]!));
const toneOf = (allow: PlainAllowance) => new Set([...toneProblems(allow.tone), ...(allow.toneWords ?? [])]);

/** 문장 하나가 문체 기준을 어겼는가 */
function violates(sentence: string, allowedHanja: Set<string>, allowedTone: Set<string>, allowedYou: Set<string>, blockNeo = false, blockMeta = false): boolean {
  if (blockMeta && META_LEAK_RE.test(sentence)) return true;
  if ((sentence.match(HANJA_RE) ?? []).some((c) => !allowedHanja.has(c))) return true;
  if ([...sentence.matchAll(YOU_RE)].some((m) => !allowedYou.has(m[1]!))) return true;
  if (blockNeo && [...sentence.matchAll(NEO_RE)].some((m) => !allowedYou.has(m[1]!))) return true;
  return toneProblems(sentence).some((p) => !allowedTone.has(p));
}

/**
 * 문단 목록에서 기준을 어긴 문장을 빼고 돌려준다. 빈 문단은 없앤다.
 * 남는 문장이 없거나 뺀 문장이 많으면 null.
 */
export function cleanAiParagraphs(paragraphs: string[], allow: PlainAllowance): string[] | null {
  return inspectParagraphs(paragraphs, allow).paragraphs;
}

/** 검사 결과와 함께 — 평가 스크립트(scripts/persona-eval.ts)가 '고쳐서 통과'와 '문장을 뺌'을 가르는 데 쓴다 */
export interface AiTextInspection {
  /** 검사를 거친 글 — 많이 빠졌거나 남은 문장이 없으면 null */
  text: string | null;
  /** 검사한 문장 수 */
  total: number;
  /** 뺀 문장 수 */
  dropped: number;
  /** 마크다운 기호를 지웠거나 한자를 한글로 읽어 바꾼 곳이 있다(상담만) */
  rewritten: boolean;
}

function inspectParagraphs(paragraphs: string[], allow: PlainAllowance): { paragraphs: string[] | null; total: number; dropped: number; rewritten: boolean } {
  const allowedHanja = hanjaOf(allow.hanja);
  const allowedTone = toneOf(allow);
  const allowedYou = youOf(allow.tone);
  let total = 0;
  let dropped = 0;
  let rewritten = false;
  const out: string[] = [];
  for (const raw of paragraphs) {
    // 순서: 마크다운 기호 → 괄호 안 한자 표기 지우기 → 남은 간지·오행 한자 읽기 → 문장 검사
    const unmarked = allow.stripMarkdown ? stripMarkdownLine(raw) : raw;
    const unparen = unmarked.replace(HANJA_PAREN_RE, (m) => ([...m.matchAll(HANJA_RE)].every((x) => allowedHanja.has(x[0])) ? m : ''));
    const para = (allow.readGanzhi ? readGanzhi(unparen, allowedHanja) : unparen).trim();
    if (para !== raw.trim()) rewritten = true;
    if (!para) continue;
    let sentences = para.split(SENTENCE_SPLIT).filter((s) => s.trim());
    if (allow.blockMeta) {
      // 지시문이 새어 나온 문장(답을 짜는 생각)은 내용이 아니므로 빼고, 뺀 수도 '문장을 뺌' 비율에 넣지 않는다.
      // 문단의 절반 이상이 그런 문장이면 남은 문장도 같은 생각의 일부로 보고 문단째 뺀다(2026-12-16 점검: 재의 답 첫 문단이 "사용자 성별은 남이고 … 반말 팩폭형으로 씁니다.")
      const meta = sentences.filter((s) => META_LEAK_RE.test(s)).length;
      if (meta > 0) {
        rewritten = true;
        sentences = meta * 2 >= sentences.length ? [] : sentences.filter((s) => !META_LEAK_RE.test(s));
      }
      if (!sentences.length) continue;
    }
    const kept = sentences.filter((s) => !violates(s, allowedHanja, allowedTone, allowedYou, allow.blockNeo, allow.blockMeta));
    total += sentences.length;
    dropped += sentences.length - kept.length;
    if (kept.length) out.push(kept.join(' '));
  }
  const ok = total > 0 && out.length > 0 && dropped <= total * MAX_DROP_RATIO;
  return { paragraphs: ok ? out : null, total, dropped, rewritten };
}

/** 줄바꿈으로 문단을 나눈 글(상담 답변)에 같은 검사 — 문단 사이는 원래 글의 줄바꿈 방식(빈 줄 또는 한 줄)으로 다시 잇는다 */
export function cleanAiText(text: string, allow: PlainAllowance): string | null {
  return inspectAiText(text, allow).text;
}

/** cleanAiText 와 같은 검사에 뺀 문장 수·고친 곳 여부를 더해 돌려준다 */
export function inspectAiText(text: string, allow: PlainAllowance): AiTextInspection {
  const r = inspectParagraphs(text.split(/\n+/), allow);
  return { text: r.paragraphs ? r.paragraphs.join(text.includes('\n\n') ? '\n\n' : '\n') : null, total: r.total, dropped: r.dropped, rewritten: r.rewritten };
}

/** 한 줄 머리말 — 어긴 곳이 있으면 null(호출부가 첫 문단에서 대신 만든다) */
export function cleanAiLine(line: string, allow: PlainAllowance): string | null {
  const t = line.replace(HANJA_PAREN_RE, '').trim();
  return t && !violates(t, hanjaOf(allow.hanja), toneOf(allow), youOf(allow.tone), allow.blockNeo, allow.blockMeta) ? t : null;
}
