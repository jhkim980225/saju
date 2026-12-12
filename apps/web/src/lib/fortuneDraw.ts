/**
 * 첫 화면 '오늘의 점괘 뽑기' — 점괘 문장 고르기와 하루 한 번 저장(docs/features/fortune.md 「오늘의 점괘 뽑기」).
 *
 * - 저장한 사주(프로필)나 이 기기에 입력해 둔 생년월일이 있으면 오늘의 운세(/fortune/daily)의 한 줄을 그대로 쓴다.
 *   새 사주 사실을 만들지 않는다.
 * - 사주가 없으면 오늘의 일진(그날의 간지)만으로 문장을 고른다. 천간마다 성질을 설명한 문장 세 개를 두고,
 *   천간과 지지의 오행 관계(같은 오행 · 서로 생함 · 서로 극함)로 그중 하나를 고른다. 내 사주와의 관계는 보지 않으므로
 *   화면에서 '달달사주 기준'이라고 밝힌다. 길흉은 정하지 않는다.
 * - 같은 날(KST) 다시 누르면 저장해 둔 점괘를 그대로 보여 준다(`yd.fortuneDraw`).
 */
import type { BranchInfo, Element, StemInfo } from '@saju/core';
import { storage } from './storage';

/** 오늘 뽑은 점괘 — 하루에 하나 */
export const FORTUNE_DRAW_KEY = 'yd.fortuneDraw';

/** 일진의 천간·지지 오행 관계 */
export type PillarRelation = 'same' | 'branchFeedsStem' | 'stemFeedsBranch' | 'stemControlsBranch' | 'branchControlsStem';

/** 상생(목 → 화 → 토 → 금 → 수 → 목)과 상극(목 → 토 → 수 → 화 → 금 → 목) */
const FEEDS: Record<Element, Element> = { wood: 'fire', fire: 'earth', earth: 'metal', metal: 'water', water: 'wood' };
const CONTROLS: Record<Element, Element> = { wood: 'earth', earth: 'water', water: 'fire', fire: 'metal', metal: 'wood' };

export function pillarRelation(stem: Element, branch: Element): PillarRelation {
  if (stem === branch) return 'same';
  if (FEEDS[branch] === stem) return 'branchFeedsStem';
  if (FEEDS[stem] === branch) return 'stemFeedsBranch';
  if (CONTROLS[stem] === branch) return 'stemControlsBranch';
  return 'branchControlsStem';
}

/** 오행 이름 */
const EL: Record<Element, { ko: string; hanja: string }> = {
  wood: { ko: '목', hanja: '木' },
  fire: { ko: '화', hanja: '火' },
  earth: { ko: '토', hanja: '土' },
  metal: { ko: '금', hanja: '金' },
  water: { ko: '수', hanja: '水' },
};

/** 마지막 글자에 받침이 있는가 */
const hasBatchim = (word: string) => {
  const last = word.charCodeAt(word.length - 1);
  return last >= 0xac00 && last <= 0xd7a3 && (last - 0xac00) % 28 !== 0;
};
/** 조사 — 받침이 있으면 앞의 것, 없으면 뒤의 것('천간 갑과'·'천간 무와') */
export const josa = (word: string, withBatchim: string, without: string) => `${word}${hasBatchim(word) ? withBatchim : without}`;
/** '목(木)이' · '화(火)를' — 괄호 앞 한글로 조사를 정한다 */
const elWith = (e: Element, withBatchim: string, without: string) => `${EL[e].ko}(${EL[e].hanja})${hasBatchim(EL[e].ko) ? withBatchim : without}`;
const subj = (e: Element) => elWith(e, '이', '가');
const obj = (e: Element) => elWith(e, '을', '를');

/**
 * 천간별 점괘 한 줄 — 십간의 성질(양목 갑은 앞으로 나아가는 추진력, 음목 을은 유연한 조율 …)을 그날의 행동으로 옮겼다.
 * same: 천간과 지지가 같은 오행(그 성질이 뚜렷하다) · flow: 서로 생하는 관계(흐름이 이어진다) · check: 서로 극하는 관계(견제한다)
 */
export const STEM_LINES: Record<string, { same: string; flow: string; check: string }> = {
  甲: {
    same: '앞으로 나아가려는 추진력이 뚜렷한 날이에요. 새 일을 시작하거나 방향을 정하는 일에 어울려요.',
    flow: '시작한 일을 다음 단계로 이어 가기 좋은 날이에요. 계획을 실제 일정으로 옮기는 데 힘을 쓰세요.',
    check: '나아가려는 기운과 이를 제어하는 기운이 함께 있는 날이에요. 속도보다 방향이 맞는지부터 점검하는 편이 좋아요.',
  },
  乙: {
    same: '상황에 맞춰 유연하게 움직이는 성질이 뚜렷한 날이에요. 여러 사람의 의견을 조율하는 일에 어울려요.',
    flow: '사람 사이를 잇고 관계를 넓히기 좋은 날이에요. 오래 연락하지 못한 사람에게 안부를 전하기에도 알맞아요.',
    check: '이쪽저쪽 맞춰 주다 보면 할 일이 늘어날 수 있는 날이에요. 지키기 어려운 약속은 줄이는 것이 좋아요.',
  },
  丙: {
    same: '밖으로 드러나는 성질이 강한 날이에요. 생각을 말과 글로 표현하고 알리는 일에 어울려요.',
    flow: '계획을 행동으로 옮기고 결과를 보여 주기 좋은 날이에요. 미뤄 둔 발표나 제안이 있다면 오늘 꺼내도 돼요.',
    check: '의욕이 앞서기 쉬운 날이에요. 말과 행동의 속도를 조절하면 실수를 줄일 수 있어요.',
  },
  丁: {
    same: '한 가지에 집중하는 힘이 뚜렷한 날이에요. 공부나 세밀한 작업에 어울려요.',
    flow: '세심하게 살피고 주변 사람을 챙기기 좋은 날이에요. 작은 배려가 관계를 부드럽게 만들어요.',
    check: '신경 쓸 일이 많아질 수 있는 날이에요. 오늘 할 일의 범위를 좁혀 두면 집중이 흐트러지지 않아요.',
  },
  戊: {
    same: '안정을 지키려는 성질이 뚜렷한 날이에요. 맡은 일을 꾸준히 이어 가는 것이 어울려요.',
    flow: '신뢰를 바탕으로 사람과 일을 연결하기 좋은 날이에요. 중간에서 의견을 모으는 역할이 잘 맞아요.',
    check: '안정을 지키려는 기운과 변화를 부르는 기운이 함께 있는 날이에요. 큰 결정은 조건을 한 번 더 따진 뒤에 내리세요.',
  },
  己: {
    same: '실속을 챙기고 살림과 일정을 정리하기 좋은 날이에요. 미뤄 둔 정리를 끝내기에 알맞아요.',
    flow: '준비해 둔 것을 하나의 결과물로 묶기 좋은 날이에요. 자료와 기록을 정돈하는 일이 잘 맞아요.',
    check: '챙길 일이 여러 갈래로 나뉘기 쉬운 날이에요. 우선순위를 정해 두면 하루가 덜 분주해요.',
  },
  庚: {
    same: '결단하는 성질이 뚜렷한 날이에요. 미뤄 둔 결정을 내리거나 불필요한 일을 정리하기에 어울려요.',
    flow: '원칙을 세우고 일을 매듭짓기 좋은 날이에요. 끝내지 못한 일의 마감을 정하세요.',
    check: '판단이 날카로워지기 쉬운 날이에요. 옳은 말이라도 표현은 부드럽게 고르는 것이 좋아요.',
  },
  辛: {
    same: '세밀하게 다듬는 성질이 뚜렷한 날이에요. 마무리와 점검이 필요한 일에 어울려요.',
    flow: '완성도를 높이고 결과를 정돈하기 좋은 날이에요. 마지막 확인을 거치면 결과물이 깔끔해져요.',
    check: '작은 일에 예민해지기 쉬운 날이에요. 판단 기준을 미리 정해 두면 결정이 수월해요.',
  },
  壬: {
    same: '생각의 폭이 넓어지는 성질이 뚜렷한 날이에요. 정보를 모으고 여러 가능성을 검토하기에 어울려요.',
    flow: '사람과 정보가 오가며 일의 범위가 넓어지기 좋은 날이에요. 새로운 사람과의 대화에서 참고할 만한 내용을 얻을 수 있어요.',
    check: '하고 싶은 일이 많아지기 쉬운 날이에요. 한두 가지로 범위를 정해 두는 것이 좋아요.',
  },
  癸: {
    same: '차분히 생각을 정리하고 계획을 세우기 좋은 날이에요. 혼자 집중하는 시간을 확보하세요.',
    flow: '조용히 준비해 온 일을 하나씩 진행하기 좋은 날이에요. 드러나지 않는 준비가 다음 단계의 바탕이 돼요.',
    check: '생각이 많아지기 쉬운 날이에요. 결정은 사실을 확인한 뒤에 내리는 것이 좋아요.',
  },
};

/** 관계 다섯 가지를 점괘 한 줄의 세 묶음으로 */
const LINE_GROUP: Record<PillarRelation, 'same' | 'flow' | 'check'> = {
  same: 'same',
  branchFeedsStem: 'flow',
  stemFeedsBranch: 'flow',
  stemControlsBranch: 'check',
  branchControlsStem: 'check',
};

export interface GeneralFortune {
  ganzhi: { hanja: string; hangul: string };
  relation: PillarRelation;
  headline: string;
  /** 일진의 짜임 — 천간과 지지의 오행 관계를 설명하는 한 문장 */
  basis: string;
}

/** 일진(천간·지지) → 사주 없이 보는 점괘 */
export function generalFortune(stem: StemInfo, branch: BranchInfo): GeneralFortune {
  const relation = pillarRelation(stem.element, branch.element);
  const s = `천간 ${stem.hangul}`;
  const b = `지지 ${branch.hangul}`;
  const se = stem.element;
  const be = branch.element;
  const basis = {
    same: `${josa(s, '과', '와')} ${josa(b, '이', '가')} 모두 ${EL[se].ko}(${EL[se].hanja})에 속해, 같은 오행이 겹친 짜임이에요.`,
    branchFeedsStem: `${b}의 ${subj(be)} ${s}의 ${obj(se)} 생(生)하여 돕는 짜임이에요.`,
    stemFeedsBranch: `${s}의 ${subj(se)} ${b}의 ${obj(be)} 생(生)하여 기운이 이어지는 짜임이에요.`,
    stemControlsBranch: `${s}의 ${subj(se)} ${b}의 ${obj(be)} 극(剋)하여 제어하는 짜임이에요.`,
    branchControlsStem: `${b}의 ${subj(be)} ${s}의 ${obj(se)} 극(剋)하여 견제하는 짜임이에요.`,
  }[relation];
  return {
    ganzhi: { hanja: stem.hanja + branch.hanja, hangul: stem.hangul + branch.hangul },
    relation,
    headline: STEM_LINES[stem.hanja]![LINE_GROUP[relation]],
    basis,
  };
}

/** 'YYYY-MM-DD' 의 일진으로 점괘를 고른다 — 만세력 엔진은 점통을 누를 때만 불러온다(첫 화면 번들을 가볍게) */
export async function generalFortuneOf(iso: string): Promise<GeneralFortune> {
  const { BRANCHES, STEMS, dayPillarOf } = await import('@saju/core');
  const [year, month, day] = iso.split('-').map(Number) as [number, number, number];
  const dp = dayPillarOf({ year, month, day });
  return generalFortune(STEMS[dp.stem]!, BRANCHES[dp.branch]!);
}

/* ── 하루 한 번 저장 ── */

/**
 * 뽑은 점괘. owner 는 누구의 점괘인지 가린다 — 저장한 사주는 '사용자 ID:프로필 ID', 입력해 둔 생년월일은 입력값 요약,
 * 사주 없이 본 점괘는 'general'. 다른 사람이 로그인한 기기에서 남의 한 줄이 보이지 않게 한다.
 */
export interface DrawRecord {
  date: string;
  kind: 'profile' | 'draft' | 'general';
  owner: string;
  ganzhi: { hanja: string; hangul: string };
  headline: string;
  /** 사주 없이 본 점괘의 일진 짜임 설명 */
  basis?: string;
  /** 저장한 사주·입력의 이름(없으면 빈 값) */
  name?: string;
}

/** 입력해 둔 생년월일을 짧은 문자열로 — 입력이 바뀌면 다른 점괘로 본다 */
export function draftOwner(dto: unknown): string {
  const s = JSON.stringify(dto ?? null);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return `draft:${(h >>> 0).toString(36)}`;
}

export function readDraw(): DrawRecord | null {
  const r = storage.getJSON<DrawRecord>(FORTUNE_DRAW_KEY);
  return r && typeof r.date === 'string' && typeof r.headline === 'string' && r.ganzhi ? r : null;
}

export function saveDraw(record: DrawRecord) {
  storage.setJSON(FORTUNE_DRAW_KEY, record);
}

/**
 * 오늘 다시 보여 줄 점괘 — 날짜가 오늘이고, 지금 이 기기의 사람과 같은 사람의 점괘일 때만.
 * owner 가 null 이면 지금 사람을 모른다(사주 없음) — 사주 없이 본 점괘만 돌려준다.
 */
export function todaysDraw(today: string, owner: { userId: string | null; draft: string | null }): DrawRecord | null {
  const r = readDraw();
  if (!r || r.date !== today) return null;
  if (r.kind === 'general') return r;
  if (r.kind === 'profile') return owner.userId && r.owner.startsWith(`${owner.userId}:`) ? r : null;
  return owner.draft && r.owner === owner.draft ? r : null;
}
