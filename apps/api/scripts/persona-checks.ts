/**
 * 상담사 말투 평가(scripts/persona-eval.ts)의 자동 판정 — 모델을 부르지 않는 순수 함수라 test/counselors.test.ts 가 같이 검사한다.
 * 모두 대략 판정이다. 사람이 답 전문(--show)을 함께 읽는다.
 */
import type { CounselorPersona } from '@saju/shared';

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
