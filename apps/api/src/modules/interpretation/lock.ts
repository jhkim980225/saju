/**
 * 유료 잠금 — 잠긴 섹션의 응답을 허용 목록으로 만든다.
 * 섹션을 펼쳐 복사하지 않으므로 근거 줄(basis)·점수·키워드·해 볼 일·한눈에 보기가 무료 응답에 남지 않고,
 * ReadingSection 에 새 칸이 생겨도 여기에 적지 않으면 잠긴 응답에 실리지 않는다.
 * 미리보기는 본문을 잘라 쓰지 않고, 호출하는 쪽이 넘긴 '사실 한 줄'(무료 원국이나 무료 화면에서 다시 셀 수 있는 값)만 쓴다.
 */
import type { ReadingSection } from '@saju/shared';

export interface LockOpts {
  /** 잠긴 섹션에 보여 줄 사실 한 줄. 없거나 빈 문자열이면 미리보기 문단을 두지 않는다 */
  fact?: string;
  /** 잠금 카드에 보여 줄 목차. 없으면 섹션이 가진 목차를 쓴다 */
  toc?: string[];
  /** 잠긴 뒤에도 남길 칸. 신년운세 화면의 분야 점수처럼 이미 무료로 정해 둔 값에만 쓴다 */
  keep?: Array<'score'>;
}

/**
 * locked 가 false 이면 섹션을 그대로(같은 참조로) 돌려준다.
 * true 이면 key·title·summary·paragraphs·toc·lockFact·locked·unlockProductId 만 담은 새 객체를 돌려준다.
 * paragraphs 에도 같은 문장을 하나 넣는 까닭은 옛 웹·앱 번들이 paragraphs 만 그리기 때문이다.
 */
export function lock(section: ReadingSection, locked: boolean, productId: string, opts?: LockOpts): ReadingSection {
  if (!locked) return section;
  const fact = typeof opts?.fact === 'string' && opts.fact.trim() !== '' ? opts.fact : undefined;
  const out: ReadingSection = {
    key: section.key,
    title: section.title,
    summary: section.summary,
    paragraphs: fact ? [fact] : [],
  };
  const toc = opts?.toc ?? section.toc;
  if (toc) out.toc = toc;
  if (fact) out.lockFact = fact;
  if (opts?.keep?.includes('score') && typeof section.score === 'number') out.score = section.score;
  out.locked = true;
  out.unlockProductId = productId;
  return out;
}

/**
 * 용어 뜻 붙이기나 중복 문장 제거가 끝난 섹션 배열에서, 잠긴 섹션의 lockFact 를 paragraphs[0] 과 맞춘다.
 * 뜻이 괄호로 붙은 뒤의 글과 같아지고, 문단이 지워진 섹션에서는 lockFact 칸도 지운다.
 * 입력은 바꾸지 않고 새 배열을 돌려준다.
 */
export function syncLockFacts(sections: ReadingSection[]): ReadingSection[] {
  return sections.map((section) => {
    if (!section.locked || section.lockFact === undefined) return section;
    const first = section.paragraphs[0];
    if (first === undefined) {
      const { lockFact: _removed, ...rest } = section;
      return rest;
    }
    return first === section.lockFact ? section : { ...section, lockFact: first };
  });
}
