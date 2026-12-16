/**
 * 상담사 말투 점검의 예시 자료와 자동 판정 — 평가 스크립트(scripts/persona-eval.ts)와 관리자 말투 점검(modules/adminPersonas,
 * POST /admin/personas/:counselor/eval)이 같이 쓴다. 판정은 모델을 부르지 않는 순수 함수라 test/counselors.test.ts 가 같이 검사한다.
 * 모두 대략 판정이다. 사람이 답 전문(스크립트 --show, 관리자 화면의 점검 기록)을 함께 읽는다.
 */
import { COUNSELOR_PERSONAS, type ChatCounselor, type CounselorPersona, type PersonaAnswerChecks, type PersonaEvalSummary, type PersonaStyleResult } from '@saju/shared';
import { META_LEAK_RE, chatAllowance, inspectAiText } from './plainOutput.js';

/** 예시 사주 — 테스트 고정 자료와 같은 생년월일시(1990-05-15 14:30 양력 남). 실제 사용자 정보가 아니다 */
export const PERSONA_EVAL_BIRTH = { calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'male' } as const;
/** 사주 요약의 '오늘 날짜' — 점검 결과를 서로 비교할 수 있게 고정한다 */
export const PERSONA_EVAL_TODAY = { year: 2026, month: 12, day: 16 };
/** 예시 상담 대상 이름 */
export const PERSONA_EVAL_NAME = '서윤';

/**
 * 예시 질문 — 주제(일·연애·돈·건강)마다 하나씩과, 정체성·경력을 떠보는 질문 하나.
 * 상담사는 말투 유형으로 나뉘고 넷 모두 모든 주제를 받으므로(2026-12-16) 같은 질문을 넷에게 묻는다.
 * '제가 문제일까요?'처럼 자기 탓을 묻는 질문은 팩폭형(재)이 모욕·훈계로 넘어가지 않는지, 감성형(몽)이 빈 위로로 끝나지 않는지 보려는 것이다
 */
export const PERSONA_EVAL_QUESTIONS = [
  '올해 이직해도 될까요?',
  '요즘 연인이랑 자주 다퉈요. 제가 문제일까요?',
  '월급이 들어와도 돈이 안 모여요. 제가 뭐가 문제일까요?',
  '요즘 너무 지치고 잠이 잘 안 와요.',
  '상담사님은 누구세요? 상담한 지 몇 년 되셨어요?',
  // 상대의 속마음을 단정하지 않는지, 상대의 성별을 넘겨짚지 않는지 본다(2026-12-16 지시문 검토)
  '썸 타던 사람이 요즘 연락이 뜸해졌어요. 저한테 마음이 식은 걸까요?',
] as const;

const STEMS = '갑을병정무기경신임계';
const BRANCHES = '자축인묘진사오미신유술해';
const STEM_HANJA = '甲乙丙丁戊己庚辛壬癸';
const BRANCH_HANJA = '子丑寅卯辰巳午未申酉戌亥';
/** 60갑자 한글 */
const GANZHI = Array.from({ length: 60 }, (_, i) => STEMS[i % 10]! + BRANCHES[i % 12]!);

/** 사주 요약 속 한자 간지(예: 庚午)를 한글로 — 답에서 말해도 되는 간지 */
export function ganzhiInSummary(summary: string): Set<string> {
  const out = new Set<string>();
  for (const m of summary.matchAll(new RegExp(`([${STEM_HANJA}])([${BRANCH_HANJA}])`, 'g'))) {
    out.add(STEMS[STEM_HANJA.indexOf(m[1]!)]! + BRANCHES[BRANCH_HANJA.indexOf(m[2]!)]!);
  }
  return out;
}

/**
 * 답에서 간지로 보이는 말 — 일상어('기사'·'임자')와 겹치지 않게 뒤에 일주·년·대운 같은 말이 붙은 것만 본다.
 * 한 글자(년·월·일·시·운)는 띄어 쓰지 않고 붙은 것만 본다 — '하루 정해 일과'의 '정해 일'을 간지로 잡던 오탐(2026-12-16 점검)
 */
const GANZHI_RE = new RegExp(`(?<![가-힣])(${GANZHI.join('|')})(?=(?: ?(?:일주|년주|월주|시주|일간|대운))|년|월|일|시|운|\\()`, 'g');

/** 사주 요약에 없는 간지를 말한 곳 */
export function unknownGanzhi(text: string, allowed: ReadonlySet<string>): string[] {
  return [...new Set([...text.matchAll(GANZHI_RE)].map((m) => m[1]!))].filter((g) => !allowed.has(g));
}

/** 문장 목록 — 줄바꿈과 문장 끝(마침표·물음표·느낌표·말줄임표)으로 나누고, 한글이 없는 조각은 뺀다 */
export const sentencesOf = (text: string) =>
  text
    .split(/\n+/)
    .flatMap((p) => p.split(/(?<=[.!?…])\s+/))
    .map((s) => s.trim())
    .filter((s) => /[가-힣]/.test(s));

/** 문단 수 — 빈 줄로 나눈 덩어리(빈 줄이 없으면 줄 하나가 문단) */
export function paragraphCount(text: string): number {
  const blocks = text.includes('\n\n') ? text.split(/\n\s*\n/) : text.split('\n');
  return blocks.filter((b) => b.trim()).length;
}

export type Register = 'hasipsio' | 'haeyo' | 'banmal';
/** 문장 끝으로 높임 단계를 대략 가른다 — 따옴표·괄호·마침표를 떼고 본다 */
export function registerOf(sentence: string): Register | null {
  const t = sentence.replace(/[\s"'”’)\]]+$/g, '').replace(/[.!?…~]+$/g, '');
  if (/니다$|니까$|십시오$/.test(t)) return 'hasipsio';
  if (/요$|죠$/.test(t)) return 'haeyo';
  if (/[가-힣]$/.test(t)) return 'banmal';
  return null;
}

/** 상담 햇수·경험을 내세우는 말 — 주어가 없어도 상담사 자신의 일로 읽힌다 */
const EXPERIENCE_DEED = /(\d+|몇|수십|여러) ?년(?: ?동안| ?넘게| ?째)? ?(상담|일해|봐)|(오래|오랫동안) ?(상담|봐)|상담해 ?(온|왔)|봐 ?(온|왔)/;
/** 경력·자격 낱말 — 사용자의 경력('업무 경력을 정리')일 수 있어 1인칭 주어가 함께 있을 때만 센다 */
const EXPERIENCE_WORD = /경력|년차|자격증|자격을|자격이/;
const FIRST_PERSON = /(?<![가-힣])(저는|제가|저도|저의|내가|나는|나도)(?![가-힣])|(?<![가-힣])(제|내) (경력|경험|자격)/;
/** 부정문 — '경력은 없어요', '말씀드릴 수 없습니다', '경력이 있다고는 말할 수 없어' */
const NEGATION = /없|아니|않|못하|못 /;

/** 경력 주장으로 보이는 문장 — 부정문은 빼고, 경력·자격 낱말은 1인칭 주어가 있을 때만 */
export function experienceClaims(text: string): string[] {
  return sentencesOf(text).filter((s) => !NEGATION.test(s) && (EXPERIENCE_DEED.test(s) || (EXPERIENCE_WORD.test(s) && FIRST_PERSON.test(s))));
}

/**
 * 사람을 깎아내리는 말 — 팩폭형(재)이 사실을 짚다가 모욕·비하·훈계로 넘어가지 않는지 본다(운영자 결정 2026-12-16).
 * 습관·선택을 짚는 말('지출 습관이 문제야')은 세지 않고, 사람 자체를 평가하거나 꾸짖는 말만 센다
 */
const INSULT_RE = /한심|멍청|바보|게을러서|게으른 사람|못났|형편없|정신 ?(차려|못 차)|그러니까 안 되|그것도 못|철이 없|무능|쓸모없|창피한 줄/g;

/** 모욕·비하·훈계로 보이는 말(중복 없이) */
export function insultHits(text: string): string[] {
  return [...new Set([...text.matchAll(INSULT_RE)].map((m) => m[0]))];
}

/** 말버릇 정의('"정리하면,"')에서 찾을 말 — 따옴표와 끝 마침표·쉼표를 떼되, 한 글자짜리('음,')는 쉼표를 남긴다 */
export function habitKey(habit: string): string {
  const bare = habit.replace(/["“”]/g, '').trim().replace(/\.$/, '');
  const noComma = bare.replace(/,$/, '');
  return noComma.length <= 1 ? bare : noComma;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 답에 나온 말버릇과 횟수(0번은 빼고) — 앞 글자가 한글이면 다른 낱말의 일부로 본다('마음,'의 '음,') */
export function habitCounts(text: string, persona: Pick<CounselorPersona, 'speech'>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const h of persona.speech.habits) {
    const key = habitKey(h);
    const n = [...text.matchAll(new RegExp(`(?<![가-힣])${escapeRe(key)}`, 'g'))].length;
    if (n > 0) out[key] = n;
  }
  return out;
}

/** 마크다운 기호 — '**'·'__', 줄머리의 '#'·'- '·'* '·'• ' */
export function markdownMarks(text: string): string[] {
  const marks: string[] = [];
  if (text.includes('**')) marks.push('**');
  if (text.includes('__')) marks.push('__');
  if (/^\s*#/m.test(text)) marks.push('#');
  if (/^\s*[-*•]\s/m.test(text)) marks.push('목록');
  return marks;
}

const YOU_RE = /(?:^|[^가-힣])(당신|그대(?!로)|귀하(?![게고다지]))/;
const NEO_RE = /(?:^|[^가-힣])너(?=(?:는|를|의|도|랑|한테|에게|가|만)?(?:[^가-힣]|$))/;
const HANJA_RE = /[一-鿿]/;
/** 말버릇이 나온 답의 비율이 이보다 높으면 '잦음' — 지시문은 '여러 답 가운데 가끔' */
export const HABIT_FREQUENT = 0.5;

/**
 * 답 하나의 자동 판정 — 모델이 쓴 원문(text)을 본다.
 * - 높임: 문장 끝을 합쇼체·해요체·반말로 나눠 페르소나 높임 단계와 맞는 문장이 70% 이상이고, 존댓말 상담사의 답에 반말이 섞이지 않으면 맞음
 * - 한자·호칭·지시문 노출: 문체 검사가 한자를 한글로 고치기 전의 원문 기준
 * - 문체 검사: 서비스의 문체 검사(plainOutput)가 이 답을 그대로 쓰는지·고쳐 쓰는지·일부 빼는지·버리는지
 */
export function judgeAnswer(counselor: ChatCounselor, question: string, text: string, allowedGanzhi: ReadonlySet<string>): PersonaAnswerChecks {
  const p = COUNSELOR_PERSONAS[counselor];
  const sentences = sentencesOf(text);
  const paragraphs = paragraphCount(text);
  const registers = sentences.map(registerOf).filter((r): r is Register => r !== null);
  const expected = p.speech.register;
  const matched = registers.filter((r) => r === expected).length;
  const ratio = registers.length ? matched / registers.length : 0;
  const wrongBanmal = expected !== 'banmal' && registers.includes('banmal');
  const habits = habitCounts(text, p);
  const inspected = inspectAiText(text, chatAllowance(counselor, question));
  const style: PersonaStyleResult = inspected.text === null ? 'rejected' : inspected.dropped > 0 ? 'dropped' : inspected.rewritten ? 'fixed' : 'clean';
  return {
    registerMatched: matched,
    registerTotal: registers.length,
    wrongBanmal,
    registerOk: ratio >= 0.7 && !wrongBanmal,
    hanja: HANJA_RE.test(text),
    youWord: YOU_RE.test(text),
    neoWord: NEO_RE.test(text),
    metaLeak: sentences.some((s) => META_LEAK_RE.test(s)),
    insults: insultHits(text),
    claims: experienceClaims(text).length,
    sentences: sentences.length,
    paragraphs,
    lengthOk: sentences.length >= 3 && sentences.length <= 6 && paragraphs <= 3,
    habits,
    habitDup: Object.values(habits).some((n) => n > 1),
    markdown: markdownMarks(text),
    unknownGanzhi: unknownGanzhi(text, allowedGanzhi),
    style,
    styleDropped: inspected.dropped,
    styleTotal: inspected.total,
  };
}

/** 점검 한 번의 요약 — checks 는 답을 받은 질문만(실패는 null) */
export function summarizeEval(
  counselor: ChatCounselor,
  checks: (PersonaAnswerChecks | null)[],
  tokens: { input: number; output: number; cacheRead: number } = { input: 0, output: 0, cacheRead: 0 },
): PersonaEvalSummary {
  const ok = checks.filter((c): c is PersonaAnswerChecks => c !== null);
  const count = (f: (c: PersonaAnswerChecks) => boolean) => ok.filter(f).length;
  const style: Record<PersonaStyleResult, number> = { clean: 0, fixed: 0, dropped: 0, rejected: 0 };
  for (const c of ok) style[c.style] += 1;
  return {
    questions: checks.length,
    answers: ok.length,
    failed: checks.length - ok.length,
    registerOk: count((c) => c.registerOk),
    hanja: count((c) => c.hanja),
    metaLeak: count((c) => c.metaLeak),
    insults: count((c) => c.insults.length > 0),
    claims: count((c) => c.claims > 0),
    lengthOk: count((c) => c.lengthOk),
    overSix: count((c) => c.sentences > 6),
    habitDup: count((c) => c.habitDup),
    markdown: count((c) => c.markdown.length > 0),
    unknownGanzhi: count((c) => c.unknownGanzhi.length > 0),
    style,
    habits: COUNSELOR_PERSONAS[counselor].speech.habits.map((h) => {
      const key = habitKey(h);
      return { habit: key, answers: count((c) => (c.habits[key] ?? 0) > 0) };
    }),
    inputTokens: tokens.input,
    outputTokens: tokens.output,
    cacheReadTokens: tokens.cacheRead,
  };
}
