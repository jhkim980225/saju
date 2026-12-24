/**
 * 신년운세 리포트 조립기 — 그해의 시기 판단 문서.
 * 평생 사주분석서의 열두 달(report.ts monthSections)을 다시 싣지 않고, 신년운세 사실 계산기(yearlyFacts.ts)의 값과
 * 신년운세 전용 문안(content/yearly*.ts)으로 본문을 만든다. 연도는 인자로 받는다(다음 해 상품이 같은 코드를 쓴다).
 *
 * 섹션 구성(23개, 화면 순서)
 *  1. total        '{연도}년 한눈에 보기' — 세운의 십성, 용신·희신·기신, 12운성, 원국에 없는·많은 십성 무리, 전년 비교, 신살
 *  2. yearNatal    '올해의 글자와 내 사주의 관계' — 세운이 원국 자리와 맺는 합·충·형. 이 key 는 저장본이 새 구성인지 가리는 표식이라 바꾸지 않는다
 *  3. daeunContext '올해가 속한 대운'
 *  4. quarters     '분기별 흐름' — 사주의 달 순서로 세 달씩 네 구간
 *  5. timing       '기회가 되는 달과 속도를 조절할 달' — 달이 뽑힌 근거를 한 문장씩
 *  6~10. wealth · love · career · health · study — 분야별 달 점수와 힘이 실리는 달
 *  11. months      '{연도}년 열두 달의 흐름' — 달을 나누는 기준, 점수 목록, 달 풀이를 읽는 법
 *  12~23. month-1 ~ month-12 — 글자 조합, 원국 자리와의 관계, 최고·최저 분야, 12운성 + tips(해 볼 일, 미룰 일, 좋은 날, 여유를 둘 날)
 *
 * 분야 섹션은 다섯 개가 같은 틀로 읽히지 않게 분야마다 문단의 순서(AREA_ORDER)와 문장의 짜임(content/yearlyAreas.ts 의 AREA_HIGH 등)을 달리하고,
 * 그 분야와 이어지는 원국의 사실(재성·관성·인성의 개수와 자리, 일지의 십성, 일간의 강약)을 한 문단씩 넣는다.
 *
 * 반복 방지 규칙(한 권 안에서 12자 넘는 같은 문장이 두 번 나오면 plain-report 검사가 실패한다)
 * - 용어의 뜻(세운·용신·12운성·원국·합·충 등)은 화면 순서대로 처음 나오는 곳에만 붙인다. 그래서 섹션을 반환 순서대로 만든다.
 * - 관계 문장 머리에는 그달의 간지를 넣는다(월운의 천간은 열 달 주기라 2월과 12월의 천간이 같다).
 * - 같은 (자리, 관계 종류)는 자리 문안(POSITION_RELATION, 조합마다 변형 3~8개)을 한 번씩만 쓴다. 변형의 수는 한 권에 나오는 횟수의 최댓값에 맞춰 두었고,
 *   그래도 변형을 다 쓰면 처음 나온 곳과 그달의 사실(월운 천간의 십성, 가장 높은 분야)을 넣은 문장으로 쓴다.
 * - 자리 문안은 (1) 그 자리가 한 권에서 처음 나올 때는 자리의 뜻을 말하는 변형('일주는 … 자리여서')을, 같은 섹션에서 그 자리가 또 나오면 뜻을 다시 말하지 않는 변형을, (2) 한 섹션 안에서는 앞 문안과
 *   소개 구절·첫 문장의 끝말이 다른 변형을 먼저 고른다.
 * - 합·충이 없는 달의 설명 문안(NO_RELATION)은 한 권에 한 번만 쓰고, 그 뒤에는 달 이름이 든 한 줄로 쓴다.
 * - 같은 무리 조합·같은 등급 쪽이 바로 앞 달과 이어지면(2·3월, 8·9월) MONTH_PAIR_AGAIN 을 쓴다.
 * - '해 볼 일'·'미룰 일'은 이미 쓴 문장을 건너뛰고, 그 분야의 문장을 다 쓰면 다음 순위 분야로 넘어간다.
 * - 같은 무리 조합·같은 등급 쪽이 떨어진 달에 다시 나오면 MONTH_PAIR(변형 3개)의 남은 변형을 쓴다.
 * - 달의 첫 문장은 그달의 총운 점수가 열두 달 가운데 몇 번째인지를 함께 말한다(일간이 같은 두 사람도 이 문장이 서로 다르다).
 * - 변형은 씨앗(연도와 출생 시각)의 해시로 고른다. 같은 입력이면 같은 본문이 나오고, 사람이 다르면 일간이 같아도 다른 변형이 뽑힌다
 *   (달의 조합 문안, 12운성 문안, 자리 문안, 할 일 문장 모두). 두 사람의 리포트가 같은 문장을 나눠 쓰는 비율을 낮추려는 것이다.
 * - 성인이 되기 전의 나이(그해의 만 나이 19세 미만)이면 한눈에 보기 첫 문단 뒤에 바꾸어 읽는 법을 붙이고, 할 일 문장·달의 조합 문안·자리 문안에서
 *   직장·금융·연애 장면이 아닌 변형을 먼저 고른다. 그해의 만 나이가 65세 이상이면 같은 방식으로 직장·시험 장면이 아닌 변형을 먼저 고르고 읽는 법을 붙인다.
 *   (고를 변형이 남지 않으면 그대로 쓴다. 십성의 한 해 풀이처럼 공용 문안에서 오는 문장은 바꾸지 못하므로 읽는 법 안내가 그 몫을 맡는다.)
 * - 한 섹션에서 같은 두 글자가 관계를 둘 이루면(인·해의 육합과 파처럼) 둘째 문장은 '~도 함께 이뤄요'로 쓰고, 자리의 뜻은 한 섹션에서 한 번만 말한다.
 * - 시기 정리에서 근거로 든 합·충은 그달의 섹션에도 나오게 한다(달 섹션은 관계를 두 건까지만 싣는다).
 * - 분야 섹션의 '총운보다 앞서는 달'은 그 분야 점수가 50점 이상이고 낮은 달로 꼽히지 않은 달만 모두 싣는다. 건강의 '피로가 쌓이기 쉬운 달'은
 *   서로 다른 글자 쌍의 관계가 두 건 이상인 달만 세고, 그런 달은 건강 점수가 높은 달 목록에서 뺀다.
 *
 * 주의: 이 파일과 report.ts 는 서로를 가져온다(report.ts 가 buildYearlyReport 를 다시 내보낸다).
 * report.ts 에서 가져온 값은 함수 본문 안에서만 쓰고, 파일 최상위의 상수 초기화에서는 쓰지 않는다(초기화 전 접근 오류가 난다).
 *
 * 문체는 docs/PLAIN_KOREAN.md 를 따른다. 점수·등급·순위는 달달사주 자체 지표이고 한 해 안에서 견준 상대값이라고 밝힌다.
 */
import { GRADE_LABEL, TEN_GOD_GROUP, hashSeed } from '@saju/core';
import type { FortuneHighlight, PillarPosition, RelationType, SajuChart, TenGod, TenGodGroup, TwelveStage } from '@saju/core';
import { GRADE_PLAIN_LABEL, TEN_GOD_PLAIN_LABEL, type ReadingSection } from '@saju/shared';
import { TEN_GOD_CONTENT } from './content/index.js';
import { LUCK_CONTENT } from './content/luck.js';
import { ELEMENT_PLAIN, STRENGTH_PLAIN, displayName, nameSubject } from './content/plain.js';
import { GROUP_PLAIN, POSITION_PLAIN, RELATION_PLAIN, YEAR_AREA_SUMMARY } from './content/reportPlain.js';
// 같은 이름의 표가 reportPlain.ts(gloss 등)에도 있어 별칭으로 받는다 — lineLow 는 tenGods.ts 쪽이다
import { TEN_GOD_PLAIN as TEN_GOD_LUCK } from './content/tenGods.js';
import { AREA_AHEAD, AREA_HIGH, AREA_HOLD, AREA_LINK, AREA_LOW, AREA_NATAL, AREA_PUSH, IN_LUCK_LOW, STUDY_IN_LUCK, STUDY_YEAR_SUMMARY } from './content/yearlyAreas.js';
import { MONTH_PAIR, MONTH_PAIR_AGAIN, MONTH_STAGE } from './content/yearlyMonth.js';
import { MONTH_AREA_DOWN } from './content/yearlyMonthDown.js';
import { MONTH_AREA_UP } from './content/yearlyMonthUp.js';
import { NO_RELATION, POSITION_RELATION, RELATION_CAVEAT } from './content/yearlyRelations.js';
import { DAEUN_SEUN, QUARTER_GUIDE, TIMING_GUIDE, TIMING_REASON, YEAR_COMPARE, YEAR_GROUP_MEETS, YEAR_GROUP_SOME, YEAR_STAGE } from './content/yearlyYear.js';
import { band, luckOpening, luckyPoint, particle } from './reading.js';
import { elWord, fitTerm, goodMonths, ieyo, isGoodGrade, luckEls, monthDay, monthLabel, range, reportOnce, ro, tgp } from './report.js';
import { daeunEval, daeunLuck, isLowGrade, yearHeadline } from './verdicts.js';
import { YEAR_AREAS, yearlyFacts, type DayPick, type MonthFacts, type NatalTouch, type RelKind, type YearArea } from './yearlyFacts.js';

/** 분야 이름 — 본문과 목록 머리말 */
const AREA_NAME: Record<YearArea, string> = { wealth: '재물', love: '애정', career: '일', health: '건강', study: '학업' };
const AREA_TITLE: Record<YearArea, string> = { wealth: '재물운', love: '애정운', career: '일·사업운', health: '건강운', study: '학업·자기계발운' };
/** 목록 머리말의 분야 이름 — '해 볼 일(일)'처럼 읽히지 않게 섹션 제목과 같은 이름을 쓴다 */
const AREA_TIP: Record<YearArea, string> = { wealth: '재물', love: '애정', career: '일·사업', health: '건강', study: '학업·자기계발' };
/** 관계 종류 이름 — 처음 나온 곳을 가리키는 한 줄에 쓴다 */
const KIND_NAME: Record<RelKind, string> = { pull: '합', clash: '충', tense: '형', drift: '파·해', sore: '원진' };
/** 시기 정리에서 종류 이름으로 처음 말할 때 붙이는 뜻과, 그 종류에 드는 세부 관계 이름(합·충은 섹션 머리 문장이 뜻을 말한다) */
const KIND_GLOSS: Record<RelKind, string> = { pull: '', clash: '', tense: '서로 마찰을 일으켜 조정이 필요한 관계', drift: '결합을 깨뜨리거나 서로 방해하는 관계', sore: '서로 꺼리는 관계' };
const KIND_TYPES: Record<RelKind, readonly RelationType[]> = { pull: [], clash: [], tense: ['형'], drift: ['파', '해'], sore: ['원진'] };
/** 관계 정의 가운데 신년운세에서 고쳐 쓰는 것 — 반합의 정의에 나오는 '삼합'을 풀어 쓴다(삼합의 정의는 이 리포트에 따로 나오지 않는다) */
const REL_DEF: Partial<Record<RelationType, string>> = { 반합: '세 지지가 모여 한 오행을 이루는 삼합 가운데 두 지지가 만난 관계' };
/** 분야 섹션의 문단 순서 — luck 세운의 십성, natal 원국의 사실, series 달 점수, high·low 높은 달·낮은 달, ahead 총운보다 앞서는 달, link 분야와 이어지는 달 */
type AreaBlock = 'luck' | 'natal' | 'series' | 'high' | 'low' | 'ahead' | 'link';
const AREA_ORDER: Record<YearArea, readonly AreaBlock[]> = {
  // 재물은 natal 이 link 보다 먼저 와야 한다(재성의 뜻을 natal 문단이 붙인다). 일은 low 가 high 바로 뒤에 와야 한다(AREA_LOW.career 가 '반대로'로 시작)
  wealth: ['luck', 'natal', 'series', 'high', 'low', 'ahead', 'link'],
  love: ['natal', 'luck', 'link', 'series', 'high', 'low', 'ahead'],
  career: ['luck', 'series', 'high', 'low', 'link', 'natal', 'ahead'],
  health: ['natal', 'luck', 'series', 'low', 'high', 'link', 'ahead'],
  study: ['luck', 'natal', 'link', 'series', 'high', 'low', 'ahead'],
};
/** 원국의 개수로 읽는 분야와 그 십성의 무리 */
const AREA_GROUP: Record<'wealth' | 'career' | 'study', TenGodGroup> = { wealth: '재성', career: '관성', study: '인성' };
/** 순위를 말하는 수 — '세 번째로 높아요' */
const RANK_WORD = ['첫', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'] as const;
const PILLAR_ORDER: readonly PillarPosition[] = ['year', 'month', 'day', 'hour'];
/** 성인이 되기 전의 나이에는 뒤로 미루는 문안 — 직장·금융·술자리·연애 장면 */
const ADULT_TIP =
  /술자리|야근|보증|할부|계약|약관|급여|보수|단가|견적|청구|세금|보험|공과금|경조사|금융|적금|수익|갚을|자동이체|이력|결정권|윗사람|손님|회의|동료|일감|통장|카드|수입|지출|빌려|결제|성과|공동 구매|내는 돈|돈을 모으|퇴근|일터|거래|주문|업무|직장|본업|근무|중고|가입|새로운 사람|소개 자리|귀가|연락 횟수|기념일|결혼|승진|이직|생활비|살림|보상|담당|인계|결재|납기|협업|부수입|저축|예산|사업|영업|출장|실적|직책|음주|카페인|고객|매출|투자|대출|상사/;
/** 일터를 떠났을 수 있는 나이(그해의 만 나이 65세 이상)에는 뒤로 미루는 문안 — 직장·시험 장면 */
const WORK_TIP =
  /야근|퇴근|시험|승진|이직|성적|윗사람|상사|입사|취업|이력|직장|일터|근무|회의|발표|보고서|보고하|결재|업무|동료|거래처|인계|프로젝트|출장|급여|단가|실적|직책|평가|일감|손님|협업|납기|담당|본업|사업|영업|견적|청구|고객|매출/;
/** 신살이 한 권에서 처음 나올 때 붙이는 말 */
const SHINSAL_NOTE = '신살은 사주의 특정 글자 조합에 붙인 이름이고, 그 가운데 도움이 된다고 보는 것을 길신이라고 해요. 신살 하나만으로 좋고 나쁨을 정하지는 않습니다.';
/** 글자 자리 이름의 앞 글자 — '일' + '간' = 일간, '월' + '지' = 월지 */
const POSITION_CHAR: Record<PillarPosition, string> = { year: '연', month: '월', day: '일', hour: '시' };
/** 요약 줄에 쓰는 자리의 뜻(연주 집안과 윗세대, 월주 사회 환경과 일, 일주 나와 가까운 사람, 시주 자녀와 앞으로의 계획) */
const POSITION_MOVES: Record<PillarPosition, string> = { day: '나와 가까운 관계', month: '일과 사회 환경', year: '집안과 윗세대', hour: '자녀와 앞으로의 계획' };
/** 신살 하이라이트 — 일주·월주와의 합·충 하이라이트는 '원국 자리와의 관계' 문단이 같은 사실을 말하므로 뺀다 */
const SHINSAL_HIGHLIGHTS: readonly FortuneHighlight[] = ['dohwa', 'yeokma', 'hwagae', 'cheoneul', 'munchang', 'yangin', 'gongmang'];
/**
 * 시기 정리의 12운성 근거 — saju-core STAGE_ENERGY(제왕 10, 건록 9, 장생 8, 관대 7, 쇠·양 6, 목욕·태 5, 병·묘 4, 사 3, 절 2)에서
 * 값이 높은 네 단계와 낮은 네 단계.
 */
const STAGE_HIGH: readonly TwelveStage[] = ['제왕', '건록', '장생', '관대'];
const STAGE_LOW: readonly TwelveStage[] = ['절', '사', '병', '묘'];
const QUARTER_RANK: Record<1 | 2 | 3 | 4, string> = { 1: '가장 높아요', 2: '두 번째로 높아요', 3: '세 번째예요', 4: '가장 낮아요' };
const GROUP_ORDER: readonly TenGodGroup[] = ['비겁', '식상', '재성', '관성', '인성'];
/** 본문에서 처음 쓸 때 괄호로 붙이는 뜻 — 세운·용신·12운성 등은 report.ts 의 reportOnce().term 이 맡는다 */
const GLOSS = {
  원국: '타고난 사주의 글자 전체',
  천을귀인: '도움을 주는 사람을 만난다고 보는 글자 조합',
  공망: '기운이 온전히 작용하지 않는다고 보는 지지',
} as const;
/**
 * 같은 달에 함께 나오면 서로 엇갈리는 '해 볼 일'과 '미룰 일'의 짝 — 함께 뽑히면 '미룰 일'을 다른 문장으로 바꾼다.
 * (함께 다녀올 날 잡기 ↔ 주말 일정 하나 넘기기, 견적 내기 ↔ 조건을 받아 본 뒤 결정)
 */
const TIP_CONFLICTS: readonly (readonly [string, string])[] = [
  [MONTH_AREA_UP.love.식상[1], MONTH_AREA_DOWN.health.식상[1]],
  [MONTH_AREA_UP.wealth.식상[1], MONTH_AREA_DOWN.career.재성[1]],
];

const asc = (a: number, b: number) => a - b;
const dayText = (d: { month: number; day: number }) => `${d.month}월 ${d.day}일`;
const pickText = (d: DayPick) => `${dayText(d)}(${d.weekday})`;
/** 자리 문안의 소개 구절 — 첫 쉼표까지('일주는 나 자신과 가장 가까운 사람의 자리여서', '{when} 일주에 합이 들어') */
/** 자리의 뜻을 말하는 첫 구절 — 한 섹션에서 그 자리의 뜻을 이미 말했으면 이 구절을 떼고 쓴다('일주는 … 자리여서, 이달에는 …' → '이달에는 …') */
const MEANING_CLAUSE = /^(?:[연월일시]주는 [^.,]*(?:, [^.,]*)?자리여서|가까운 관계를 나타내는 일주에 합이 드는 때여서), /;
const saysMeaning = (text: string) => MEANING_CLAUSE.test(text);
const introOf = (text: string) => text.slice(0, Math.max(0, explainsPosition(text) ? text.indexOf('자리여서,') + 4 : text.indexOf(',')));
/** 자리의 뜻을 말하며 시작하는 변형인가 — 그 자리가 한 권에서 처음 나올 때 쓴다 */
function explainsPosition(text: string) {
  return /^[연월일시]주는 [^.]*?자리여서,/.test(text);
}
/** 문안의 첫 문장 끝말 — '쉬워요', '있어요', '때예요', '좋습니다' 등 마침표 앞 세 글자 */
const firstEnding = (text: string) => (text.split(/(?<=[.!?])\s+/)[0] ?? '').replace(/[.!?]$/, '').slice(-3);

export function buildYearlyReport(chart: SajuChart, year: number, profileName: string | null = null): ReadingSection[] {
  const name = displayName(profileName);
  const facts = yearlyFacts(chart, year);
  const ev = facts.ev;
  const stg = ev.pillar.stemTenGod;
  const btg = ev.pillar.branchTenGod;
  const tg = TEN_GOD_CONTENT[stg];
  const bt = TEN_GOD_CONTENT[btg];
  const seed = `${year}-${chart.birthUtc}`;
  const seedHash = hashSeed(seed);
  const once = reportOnce();
  const y = chart.yongsin;
  const months = facts.months;
  const mev = months.map((m) => m.ev);
  const mLabel = (i: number) => monthLabel(year, i);
  const monthList = (list: number[], sep = '·') => list.map(mLabel).join(sep);
  const hourKnown = chart.pillars.hour !== null;
  const yearLow = isLowGrade(ev.grade);
  const daeun = facts.daeun;
  // 그해의 만 나이가 19세 미만이면 성인의 생활 장면(직장·금융)을 바꾸어 읽게 안내한다
  const age = year - chart.solarDate.year;
  const minor = age < 19;
  // 그해의 만 나이가 65세 이상이면 직장·시험 장면을 바꾸어 읽게 안내한다
  const senior = age >= 65;
  /** 이 나이에는 뒤로 미루는 장면 — 해당하는 문안은 다른 변형이 남아 있지 않을 때만 쓴다 */
  const sceneSkip = minor ? ADULT_TIP : senior ? WORK_TIP : null;
  const offScene = (text: string) => Boolean(sceneSkip?.test(text));
  // 유년기(스무 살 전)의 대운과 성인이 되기 전에 지나는 대운은 재물·연애·직장 풀이 대신 학업·친구·집안 분위기로 읽는다
  const childDaeun = Boolean(daeun && (daeun.endAge < 20 || minor));
  /** 사람마다 다른 변형 번호 — 같은 일간이어도 출생 시각이 다르면 달라진다 */
  // hashSeed(FNV-1a)는 아래쪽 비트가 글자의 홀짝을 그대로 따라가, 나머지만 쓰면 두 사람의 변형이 문안마다 함께 같아지거나 함께 달라진다. 그래서 비트를 한 번 더 섞는다
  const variantOf = (salt: string, n: number) => {
    let h = hashSeed(`${seed}-${salt}`);
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) % n;
  };

  // 좋은 달은 달마다 붙인 등급과 맞게 — '좋음' 이상인 달(없으면 상대적으로 나은 두 달). 사주분석서의 열두 달과 같은 기준
  const best = goodMonths(mev);
  const anyGood = best.some((i) => isGoodGrade(mev[i]!.grade));
  const ranked = mev.map((e, i) => ({ i, s: e.scores.total })).sort((a, b) => b.s - a.s);
  const careful = ranked.slice(-2).map((r) => r.i).sort(asc);
  const monthTotals = mev.map((e) => e.scores.total);

  // ---- 용어 뜻풀이 ----------------------------------------------------------
  /** 문장 속 용어가 한 권에서 처음이면 뜻을 붙인다 */
  const gloss = (text: string, word: keyof typeof GLOSS) => (text.includes(word) && once.first(`term:${word}`) ? text.replace(word, `${word}(${GLOSS[word]})`) : text);
  /** 십성의 무리 — 처음이면 '재성(돈 감각, 현실 감각을 나타내는 십성의 무리)' */
  const groupTerm = (g: TenGodGroup, plainSuffix = '') => (once.first(`group:${g}`) ? `${g}(${GROUP_PLAIN[g].what}${particle(GROUP_PLAIN[g].what, '을', '를')} 나타내는 십성의 무리)` : `${g}${plainSuffix}`);
  /** 신살 하이라이트 문장 — 문장이 신살의 뜻을 함께 말하므로 뜻을 붙인 것으로 친다. 한 권에서 처음이면 신살이 무엇인지 한 번 덧붙인다 */
  const shinsalLines = (hs: FortuneHighlight[], n: number) => {
    const r = once.highlights(hs.filter((h) => SHINSAL_HIGHLIGHTS.includes(h)), n);
    for (const t of r.terms) once.first(`term:${t}`);
    if (r.text.length && once.first('note:shinsal')) r.text[0] = `${r.text[0]} ${SHINSAL_NOTE}`;
    return r;
  };

  // ---- 원국 자리와의 관계 ----------------------------------------------------
  /** '일지', '월간' — 글자 자리 이름 */
  const spot = (t: NatalTouch) => `${POSITION_CHAR[t.position]}${t.target === 'stem' ? '간' : '지'}`;
  /** 관계 이름 — 한 권에서 처음이면 정의를 붙인다 */
  const relDefined = new Set<string>();
  const relName = (t: NatalTouch) => {
    if (!once.first(`rel:${t.type}`)) return t.type;
    relDefined.add(t.type);
    return `${t.type}(${REL_DEF[t.type] ?? RELATION_PLAIN[t.type].def})`;
  };
  /** "세운의 지지 미가 일지 축과 충(…)을 이뤄요." — who 는 '세운' 또는 '임인월' */
  const relHead = (who: string, gz: string, t: NatalTouch) => {
    const stem = t.target === 'stem';
    const letter = stem ? gz.slice(0, 1) : gz.slice(1, 2);
    const pillar = chart.pillars[t.position];
    const natal = pillar ? (stem ? pillar.stem.hangul : pillar.branch.hangul) : '';
    // 같은 두 글자가 이 섹션에서 이미 다른 관계로 나왔으면 같은 글자 쌍의 이야기임을 밝힌다(인·해의 육합과 파, 미·자의 원진과 해 등)
    const pair = `${t.position}:${t.target}`;
    const again = sectionPairs.has(pair);
    sectionPairs.add(pair);
    if (again) return `${who}의 ${stem ? '천간' : '지지'} ${letter}${particle(letter, '은', '는')} ${spot(t)} ${natal}${particle(natal, '과', '와')} ${relName(t)}도 함께 이뤄요.`;
    return `${who}의 ${stem ? '천간' : '지지'} ${letter}${particle(letter, '이', '가')} ${spot(t)} ${natal}${particle(natal, '과', '와')} ${relName(t)}${particle(t.type, '을', '를')} 이뤄요.`;
  };
  /** (자리, 종류)별로 쓴 변형과 처음 나온 곳 */
  const relSeen = new Map<string, { used: number[]; first: string }>();
  let lastEnding = '';
  /** 한 섹션 안에서 이미 쓴 소개 구절 — 같은 구절로 시작하는 문단이 한 섹션에 두 번 나오지 않게 한다 */
  let sectionIntros = new Set<string>();
  /** 한 권에서 소개 구절을 쓴 횟수 — 같은 구절이 여러 달에 몰리지 않게 한다 */
  const introCount = new Map<string, number>();
  /** 자리의 뜻을 이미 말한 자리 */
  const positionExplained = new Set<PillarPosition>();
  /** 이 섹션에서 자리의 뜻을 말한 자리 */
  let sectionExplained = new Set<PillarPosition>();
  /** 이 섹션에서 관계 문장을 쓴 글자 쌍(자리와 천간·지지) */
  let sectionPairs = new Set<string>();
  const newRelSection = () => {
    lastEnding = '';
    sectionIntros = new Set();
    sectionExplained = new Set();
    sectionPairs = new Set();
  };
  /**
   * 관계 문장 뒤에 붙는 자리 문안. 아직 쓰지 않은 변형을 사람마다 다른 순서로 놓고,
   * (1) 그 자리가 한 권에서 처음이면 자리의 뜻을 말하는 변형만, (2) 이 섹션에서 쓰지 않은 소개 구절,
   * (3) 바로 앞 문안과 다른 첫 문장 끝말, (4) 한 권에서 덜 쓴 소개 구절 순으로 벌점이 가장 낮은 것을 고른다.
   * 변형을 다 썼으면 처음 나온 곳과 그달의 사실을 넣은 문장으로 쓴다(m 이 없는 한 해 문장은 같은 (자리, 종류)가 한 번뿐이라 여기에 오지 않는다).
   */
  const relFollow = (t: NatalTouch, label: string | null, m?: MonthFacts) => {
    const key = `${t.position}:${t.kind}`;
    const seen = relSeen.get(key) ?? { used: [], first: label === null ? "앞의 '올해의 글자와 내 사주의 관계'에서" : `${label}에` };
    relSeen.set(key, seen);
    const variants = POSITION_RELATION[t.position][t.kind];
    const when = label === null ? '올해에는' : '이달에는';
    if (seen.used.length >= variants.length) {
      lastEnding = '';
      const kind = KIND_NAME[t.kind];
      const again = `${seen.first} 본 ${POSITION_PLAIN[t.position].pillar}의 ${kind}${particle(kind, '이', '가')} ${label ?? '올해'}에 다시 나타나요.`;
      if (!m) return again;
      const top = AREA_NAME[m.areaRank[0]!.area];
      const stemTg = m.luck.stemTenGod;
      return `${again} ${label}은 월운의 천간이 ${stemTg}${particle(stemTg, '이고', '고')} 점수가 가장 높은 분야가 ${top}인 달이므로, 그때 정한 대처를 ${top} 쪽 일정에 먼저 적용해 보세요.`;
    }
    const start = variantOf(key, variants.length);
    const fresh = variants.map((_, k) => (start + k) % variants.length).filter((k) => !seen.used.includes(k));
    const explaining = fresh.filter((k) => explainsPosition(variants[k]!));
    const left = !positionExplained.has(t.position) && explaining.length ? explaining : fresh;
    const penalty = (k: number) => {
      const intro = introOf(variants[k]!);
      // 이 섹션에서 뜻을 이미 말한 자리는 뜻을 다시 말하지 않는 변형을 먼저 쓴다(뜻을 말하는 변형이 뽑히면 그 구절을 떼고 쓴다)
      const repeatsMeaning = sectionExplained.has(t.position) && saysMeaning(variants[k]!) ? 3 : 0;
      return (sectionIntros.has(intro) ? 8 : 0) + (offScene(variants[k]!) ? 6 : 0) + (firstEnding(variants[k]!) === lastEnding ? 4 : 0) + repeatsMeaning + Math.min(3, introCount.get(intro) ?? 0);
    };
    const v = left.reduce((a, k) => (penalty(k) < penalty(a) ? k : a), left[0]!);
    const text = variants[v]!;
    seen.used.push(v);
    lastEnding = firstEnding(text);
    const intro = introOf(text);
    sectionIntros.add(intro);
    introCount.set(intro, (introCount.get(intro) ?? 0) + 1);
    // 한 섹션에서 같은 자리의 뜻을 두 번 말하지 않는다
    const shown = sectionExplained.has(t.position) ? text.replace(MEANING_CLAUSE, '') : text;
    if (explainsPosition(text)) positionExplained.add(t.position);
    if (saysMeaning(text)) sectionExplained.add(t.position);
    // 파·해 문안의 '파나 해가'는 실제로 이룬 관계 이름으로 바꾼다
    // 어린 나이의 사주에서는 시주의 '자녀'를 동생·후배로 바꿔 쓴다(한눈에 보기의 읽는 법 안내와 같은 말)
    const fitted = minor ? shown.replace('자녀와 아랫사람', '동생과 후배').replace(/자녀나 (?:아랫사람|후배)/g, '동생이나 후배') : shown;
    return fitted.replace('{when}', when).replace('파나 해가', `${t.type}${particle(t.type, '이', '가')}`);
  };
  let noRelationUsed = false;

  // ---- 1. 한눈에 보기 --------------------------------------------------------
  const gz = ev.pillar.ganzhi.hangul;
  const [gs, gb] = [gz.slice(0, 1), gz.slice(1, 2)];
  // '천간 정은 상관(…)에, 지지 미는 정재(…)에 해당하는 해예요' — 세운의 글자가 일간에게 어떤 십성인지
  const opening =
    btg !== stg
      ? `${once.term('세운')}의 천간 ${gs}${particle(gs, '은', '는')} ${nameSubject(name, '의')}일간에게 ${tgp(once, stg, '에', '에')}, 지지 ${gb}${particle(gb, '은', '는')} ${tgp(once, btg, '에', '에')} 해당하는 해예요.`
      : `${once.term('세운')}의 천간 ${gs}${particle(gs, '과', '와')} 지지 ${gb}${particle(gb, '이', '가')} ${nameSubject(name, '의')}일간에게 모두 ${tgp(once, stg, '에', '에')} 해당하는 해예요.`;
  const basics = '간지의 앞 글자를 천간, 뒤 글자를 지지라고 하고, 일간은 태어난 날의 천간으로 나 자신을 나타내는 글자입니다. 십성은 일간을 기준으로 다른 글자와의 관계를 열 가지로 나눈 것이에요.';
  const stemLine = yearLow ? `천간의 ${stg}${ro(stg)} 보면, ${TEN_GOD_LUCK[stg].lineLow}` : `천간의 ${stg}${ro(stg)} 보면, ${luckOpening(tg.inLuck.general, '')}`;
  // 등급이 낮은 해에는 지지의 십성도 낮은 쪽 문장으로 읽는다(천간 한 문장만 남으면 첫 풀이가 빈약하다)
  const branchLine = btg === stg ? '' : yearLow ? `지지의 ${btg}${ro(btg)} 보면, ${TEN_GOD_LUCK[btg].lineLow}` : `지지의 ${btg}${ro(btg)} 보면, ${luckOpening(bt.inLuck.general, '')}`;
  const defs = `달달사주 기준으로 ${nameSubject(name, '의')}${once.term('용신')}은 ${elWord(y.yongsin)}, ${once.term('희신')}은 ${elWord(y.heesin)}, ${once.term('기신')}은 ${elWord(y.gisin)}이에요.`;
  const fitTexts = [once.fit(ev.fit.stem, 'stem').text, once.fit(ev.fit.branch, 'branch').text];
  // 천간과 지지가 모두 중립이면 같은 설명을 두 번 하지 않고 한 문장으로 묶는다
  const bothNeutral = ev.fit.stem === 'neutral' && ev.fit.branch === 'neutral' && fitTexts[0]?.startsWith('천간은 ');
  const totalFit = bothNeutral ? fitTexts[0]!.replace('천간은 ', '천간과 지지가 모두 ') : fitTexts.filter(Boolean).join(' ');
  const yearStage = ev.pillar.twelveStage;
  const stageLine = `${once.term('12운성')}으로 보면 올해의 지지에서 일간은 ${yearStage} 단계예요. ${YEAR_STAGE[yearStage]}`;
  // 세운의 십성 무리가 원국에 없거나(0개) 많을 때(3개 이상, 달달사주 기준). 모두 알맞게 있으면 한 문장만
  const meets = facts.groupMeets.filter((m) => m.natal !== 'some');
  const meetLines = meets.length
    ? meets.map((m) =>
        m.natal === 'absent'
          ? `${gloss('원국', '원국')}에 없는 ${groupTerm(m.group)}${particle(m.group, '이', '가')} 올해 들어와요. ${YEAR_GROUP_MEETS[m.group].absent}`
          : `${gloss('원국', '원국')}에 이미 많은(달달사주 기준으로 세 개 이상) ${groupTerm(m.group)}${particle(m.group, '이', '가')} 올해 한 번 더 들어와요. ${YEAR_GROUP_MEETS[m.group].many}`,
      )
    : [gloss(YEAR_GROUP_SOME, '원국')];
  const compare = YEAR_COMPARE[facts.shift].replace('{prev}', String(facts.prevEv.scores.total)).replace('{cur}', String(ev.scores.total));
  const totalHl = shinsalLines(ev.highlights, 2);
  // 성인의 생활을 기준으로 쓴 풀이를 어린 나이의 사주에 맞게 읽는 법 — 대운 시작 전(열 살 안팎까지)의 사주는 모두 여기에 든다
  const minorGuide = minor
    ? `성인이 되기 전의 나이에 해당하는 사주예요. 이 리포트의 분야 풀이와 달마다의 할 일은 성인의 생활을 기준으로 쓴 글이므로, 재물은 용돈과 물건을 다루는 습관, 애정은 친구와 가족 사이의 관계, 일은 학교생활과 맡은 역할로 바꾸어 읽어 주세요.${hourKnown ? ' 성인의 사주에서 자녀와 아랫사람의 자리로 읽는 시주는 동생이나 후배, 앞으로의 계획의 자리로 바꾸어 썼습니다.' : ''}`
    : '';
  // 일터를 떠났을 수 있는 나이 — 직장 생활을 기준으로 쓴 풀이를 바꾸어 읽는 법
  const seniorGuide = senior
    ? '이 리포트의 분야 풀이와 달마다의 할 일은 일터에 다니는 성인의 생활을 기준으로 쓴 글이에요. 일터를 떠났다면 일은 집안과 모임에서 맡은 역할, 학업은 새로 익히는 취미와 배움, 재물은 생활비와 모아 둔 자산의 관리로 바꾸어 읽어 주세요.'
    : '';
  const QUARTER_NAME = ['2~4월', '5~7월', '8~10월', `11월~${year + 1}년 1월`] as const;
  const topQuarter = facts.quarters.find((q) => q.rank === 1) ?? facts.quarters[0]!;

  const total: ReadingSection = {
    key: 'total',
    title: `${year}년 한눈에 보기`,
    score: ev.scores.total,
    summary: yearHeadline(chart, year, ev.grade),
    keywords: [`${stg} · ${TEN_GOD_PLAIN_LABEL[stg]}`, GRADE_PLAIN_LABEL[ev.grade], `${ev.scores.total}점`],
    points: [
      { label: '올해의 흐름', text: `${GRADE_PLAIN_LABEL[ev.grade]} (${ev.scores.total}점, 달달사주 기준)` },
      { label: anyGood ? '흐름이 좋은 달' : '상대적으로 나은 달', text: best.map(mLabel).join(', ') },
      { label: '속도를 조절할 달', text: careful.map(mLabel).join(', ') },
      { label: '가장 힘이 실리는 구간', text: `${QUARTER_NAME[topQuarter.index]} (평균 ${topQuarter.avg}점)` },
      { label: '나에게 필요한 것', text: ELEMENT_PLAIN[y.yongsin].need },
      { label: '행운 포인트', text: luckyPoint(y.yongsin) },
    ],
    paragraphs: [`${year}년은 ${gz}년으로, ${opening} ${basics}`, minorGuide, seniorGuide, stemLine, branchLine, totalFit ? `${defs} 올해 세운을 보면 ${totalFit}` : defs, stageLine, ...meetLines, compare, ...totalHl.text].filter(Boolean),
    basis: `${gz}(${ev.pillar.ganzhi.hanja})년 · 천간 ${stg} · 지지 ${btg} · 12운성 ${yearStage} · ${GRADE_LABEL[ev.grade]} · 천간 ${fitTerm(chart, ev.fit.stem, luckEls(ev.pillar).stem)} · 지지 ${fitTerm(chart, ev.fit.branch, luckEls(ev.pillar).branch)}${totalHl.terms.length ? ` · ${totalHl.terms.join(' · ')}` : ''}`,
  };

  // ---- 2. 올해의 글자와 내 사주의 관계 ----------------------------------------
  const pillarNames = hourKnown ? '연주·월주·일주·시주' : '연주·월주·일주';
  const natalHead = [
    `세운의 두 글자가 ${gloss('원국', '원국')}의 자리와 합(글자끼리 결합하는 관계)이나 충(글자끼리 대립하는 관계) 같은 관계를 이루는지 보는 것은, 전통 명리학에서 그해에 어느 자리가 움직이는지를 읽는 방법이에요.`,
    `원국은 태어난 ${hourKnown ? '연·월·일·시' : '연·월·일'}의 기둥인 ${pillarNames}로 이루어집니다. 각 기둥의 위 글자는 ${hourKnown ? '연간·월간·일간·시간' : '연간·월간·일간'}, 아래 글자는 ${hourKnown ? '연지·월지·일지·시지' : '연지·월지·일지'}라고 불러요.${hourKnown ? '' : ' 태어난 시간을 몰라 시주는 빼고 봤어요.'}`,
  ].join(' ');
  const yearTouches = facts.touches.slice(0, 4);
  const natalParagraphs = [natalHead];
  newRelSection();
  for (const t of yearTouches) natalParagraphs.push(`${relHead('세운', gz, t)} ${relFollow(t, null)}`);
  if (!yearTouches.length) {
    natalParagraphs.push(NO_RELATION.replace('{when}', '올해에는'));
    noRelationUsed = true;
  }
  natalParagraphs.push(RELATION_CAVEAT);
  const moved = [...new Set(yearTouches.map((t) => (minor && t.position === 'hour' ? '앞으로의 계획' : POSITION_MOVES[t.position])))];
  const yearNatal: ReadingSection = {
    key: 'yearNatal',
    title: '올해의 글자와 내 사주의 관계',
    summary: moved.length ? `올해는 ${moved.join(', ')}의 자리가 움직이는 해예요` : '세운이 원국의 자리와 합·충을 이루지 않는 해예요',
    paragraphs: natalParagraphs,
    basis: `세운 ${gz}(${ev.pillar.ganzhi.hanja}) · ${facts.touches.length ? facts.touches.map((t) => `${spot(t)}${particle(spot(t), '과', '와')} ${t.type}`).join(' · ') : '원국과 합·충 없음'}`,
  };

  // ---- 3. 올해가 속한 대운 ----------------------------------------------------
  /** 대운 문구 — 사주분석서와 같은 평가(verdicts.ts)로 등급이 낮으면 주의 쪽 문구 */
  const daeunParagraphs: string[] = [];
  if (daeun) {
    const dEv = daeunEval(chart, daeun);
    daeunParagraphs.push(`${year}년은 ${range(daeun)}(${daeun.startYear}~${daeun.endYear}년) ${daeun.ganzhi.hangul} ${once.term('대운')} 안에 있습니다. 한 해의 운은 대운의 흐름 위에서 함께 해석해요.`);
    daeunParagraphs.push(
      childDaeun
        ? `이 대운의 천간은 ${once.tg(daeun.stemTenGod)}${ieyo(daeun.stemTenGod)}. ${daeun.endAge < 20 ? '유년기의 대운은' : '성인이 된 뒤까지 이어지는 대운이지만, 성인이 되기 전에는'} 학업 방식과 친구 관계, 집안 분위기로 나타납니다.`
        : `이 대운의 천간은 ${once.tg(daeun.stemTenGod)}${ieyo(daeun.stemTenGod)}. ${daeun.stemTenGod}${ro(daeun.stemTenGod)} 보면, ${daeunLuck(daeun.stemTenGod, dEv.grade).general} 이 대운은 달달사주 기준 '${GRADE_PLAIN_LABEL[dEv.grade]}'에 해당해요.`,
    );
    if (!childDaeun && facts.daeunBand) daeunParagraphs.push(DAEUN_SEUN[facts.daeunBand][facts.yearBand]);
  } else {
    daeunParagraphs.push(gloss(`아직 첫 ${once.term('대운')}이 시작되기 전이에요. 대운이 시작되기 전에는 타고난 원국과 그해의 세운을 중심으로 해석하며, 그만큼 한 해의 흐름이 비교적 직접 드러나요.`, '원국'));
    const firstDaeun = chart.daeun.periods[0];
    if (firstDaeun) daeunParagraphs.push(`첫 대운은 ${firstDaeun.startAge}세가 되는 ${firstDaeun.startYear}년에 ${firstDaeun.ganzhi.hangul} 대운으로 시작해요. 대운이 시작하는 나이는 성별과 태어난 해의 음양, 태어난 날과 절기 사이의 날수에 따라 사람마다 다르며, 달달사주는 그 날수를 3으로 나누어 계산합니다.`);
    if (minor) daeunParagraphs.push('대운이 시작되기 전의 어린 나이에는 한 해의 운이 배우는 방식과 친구 관계, 집안 분위기로 나타나는 것으로 읽어요. 달마다의 점수는 보호자가 아이의 일정을 정할 때 참고하는 지표로 쓰면 됩니다.');
  }
  const daeunContext: ReadingSection = {
    key: 'daeunContext',
    title: '올해가 속한 대운',
    summary: daeun ? `${range(daeun)} ${daeun.ganzhi.hangul} 대운 안의 한 해예요` : '첫 대운이 시작되기 전의 한 해예요',
    paragraphs: daeunParagraphs,
    basis: daeun ? `${daeun.ganzhi.hangul}(${daeun.ganzhi.hanja}) 대운 ${daeun.startYear}~${daeun.endYear} · 천간 ${daeun.stemTenGod} · 지지 ${daeun.branchTenGod}` : `대운수 ${chart.daeun.startAge}`,
  };

  // ---- 4. 분기별 흐름 --------------------------------------------------------
  const quarterLines = facts.quarters.map((q) => {
    const qName = QUARTER_NAME[q.index];
    const totals = q.months.map((i) => mev[i]!.scores.total);
    const even = totals.every((s) => s === totals[0]);
    const area = AREA_NAME[q.topArea];
    const guide = q.rank === 1 ? QUARTER_GUIDE.top[q.trend] : q.rank === 4 ? QUARTER_GUIDE.bottom[q.trend] : QUARTER_GUIDE.mid[q.trend][q.rank === 2 ? 0 : 1];
    // 추세는 첫 달과 마지막 달의 비교라서, 오르는 구간인데 가운데 달이 가장 높으면 '마지막 달'을 권하는 안내가 사실과 어긋난다
    const [, midM, lastM] = q.months;
    const midPeak = q.trend === 'up' && q.bestMonth === midM && mev[midM!]!.scores.total > mev[lastM!]!.scores.total;
    const peak = mLabel(q.bestMonth);
    const peakGuide =
      q.rank === 1
        ? `가운데 달의 흐름이 가장 높은 구간이므로, 한 해에서 가장 중요한 일정은 ${peak}에 잡으세요.`
        : q.rank === 4
          ? `한 해 가운데 여유를 가장 많이 둘 구간이고, 그 안에서는 ${peak}의 흐름이 가장 나아요. 미룰 수 있는 결정은 ${peak}로 넘기세요.`
          : `가운데 달이 가장 높은 구간이어서, 첫 달에는 준비를 하고 실행은 ${peak}에 맞추는 순서가 좋아요.`;
    // 구간에서 앞서는 분야의 점수도 낮으면 '힘이 실리는'이라고 하지 않는다
    const areaAvg = q.months.reduce((a2, i) => a2 + facts.area[q.topArea].series[i]!, 0) / q.months.length;
    const areaLead = areaAvg < 50 ? '상대적으로 점수가 나은 분야는' : '힘이 실리는 분야는';
    const inside = even ? `${qName}의 세 달은 점수가 같고` : `세 달 가운데 ${peak}이 가장 높고`;
    // 반올림한 평균이 다른 구간과 같으면 순위만 말할 때 어긋나 보이므로 그 점을 밝힌다
    const sum = (x: { months: number[] }) => x.months.reduce((a, i) => a + mev[i]!.scores.total, 0);
    const sameAvg = facts.quarters.filter((o) => o.index !== q.index && o.avg === q.avg);
    const exact = sameAvg.filter((o) => sum(o) === sum(q));
    const others = (list: typeof sameAvg) => list.map((o) => QUARTER_NAME[o.index]).join('·');
    const rankLine = !sameAvg.length
      ? `평균 ${q.avg}점으로 네 구간 가운데 ${QUARTER_RANK[q.rank]}.`
      : exact.length === sameAvg.length
        ? `평균 ${q.avg}점으로 ${others(sameAvg)}과 같아요.`
        : `평균 ${q.avg}점이에요. 반올림한 점수는 ${others(sameAvg)}과 같고, 소수점 아래까지 견주면 네 구간 가운데 ${QUARTER_RANK[q.rank]}.`;
    return `${qName}: ${rankLine} ${inside}, ${areaLead} ${area}${ieyo(area)}. ${midPeak ? peakGuide : guide}`;
  });
  const quarters: ReadingSection = {
    key: 'quarters',
    title: '분기별 흐름',
    summary: `가장 힘이 실리는 구간은 ${QUARTER_NAME[topQuarter.index]}이에요`,
    keywords: facts.quarters.map((q) => `${QUARTER_NAME[q.index]} ${q.avg}점`),
    paragraphs: [
      `한 해를 사주의 달 순서에 맞춰 세 달씩 네 구간으로 나눴어요. 사주의 달은 ${once.term('월운')}의 달로, 달력의 1일이 아니라 절기가 바뀌는 날에 시작합니다. 평균 점수는 달마다의 총운 점수(달달사주 자체 지표)를 구간별로 평균한 값이고, 순위는 이 한 해 안에서 네 구간을 서로 견준 것이에요.`,
      ...quarterLines,
    ],
    basis: `달 총운 점수의 구간 평균(달달사주 기준) · ${facts.quarters.map((q) => `${QUARTER_NAME[q.index]} ${q.avg}`).join(' · ')}`,
  };

  // ---- 5. 기회가 되는 달과 속도를 조절할 달 -------------------------------------
  type Reason = (form: 'mid' | 'end') => string;
  const fixed = (key: keyof typeof TIMING_REASON): Reason => (form) => TIMING_REASON[key][form];
  /**
   * 관계 종류 이름 — 합·충은 앞 섹션 머리 문장이 뜻을 말했고, 형·원진·파·해는 그 종류의 관계가 아직 한 번도 나오지 않았으면 뜻을 붙인다.
   * (육합·반합 같은 세부 이름과 그 정의는 달 섹션에서 처음 나올 때 붙는다)
   */
  const kindName = (kind: RelKind) => {
    const name = KIND_NAME[kind];
    const types = KIND_TYPES[kind];
    if (!types.length || types.some((t) => relDefined.has(t))) return name;
    for (const t of types) if (once.first(`rel:${t}`)) relDefined.add(t);
    return `${name}(${KIND_GLOSS[kind]})`;
  };
  /** '월운이 일지와 합을 이루는' — 조사 때문에 조립기가 만든다 */
  const relReason = (t: NatalTouch): Reason => (form) => `월운이 ${spot(t)}${particle(spot(t), '과', '와')} ${kindName(t.kind)}${particle(KIND_NAME[t.kind], '을', '를')} ${form === 'mid' ? '이루고' : '이루는'}`;
  /** 천간과 지지가 같은 판정일 때 한 구절로 묶는다 */
  const bothFit = (fit: 'yongsin' | 'heesin' | 'gisin'): Reason => (form) => `천간과 지지가 모두 ${{ yongsin: '용신', heesin: '희신', gisin: '기신' }[fit]}에 해당하${form === 'mid' ? '고' : '는'}`;
  const touchOf = (m: MonthFacts, kinds: RelKind[], positions?: PillarPosition[]) => m.allTouches.find((t) => kinds.includes(t.kind) && (!positions || positions.includes(t.position)));
  const goodReasons = (m: MonthFacts): Reason[] => {
    const out: Reason[] = [];
    for (const fit of ['yongsin', 'heesin'] as const) {
      const [st, br] = [m.ev.fit.stem === fit, m.ev.fit.branch === fit];
      if (st && br) out.push(bothFit(fit));
      else if (st) out.push(fixed(fit === 'yongsin' ? 'stemYongsin' : 'stemHeesin'));
      else if (br) out.push(fixed(fit === 'yongsin' ? 'branchYongsin' : 'branchHeesin'));
    }
    const pull = touchOf(m, ['pull'], ['day', 'month']);
    if (pull) out.push(relReason(pull));
    if (m.ev.highlights.includes('cheoneul')) out.push((form) => gloss(TIMING_REASON.cheoneul[form], '천을귀인'));
    if (STAGE_HIGH.includes(m.luck.twelveStage)) out.push(fixed('stageHigh'));
    return out;
  };
  const carefulReasons = (m: MonthFacts): Reason[] => {
    const out: Reason[] = [];
    const [st, br] = [m.ev.fit.stem === 'gisin', m.ev.fit.branch === 'gisin'];
    if (st && br) out.push(bothFit('gisin'));
    else if (st) out.push(fixed('stemGisin'));
    else if (br) out.push(fixed('branchGisin'));
    // 관계 근거는 한 달에 하나만 — 충, 형, 원진·파·해 순으로 먼저 있는 것
    const t = touchOf(m, ['clash']) ?? touchOf(m, ['tense']) ?? touchOf(m, ['sore', 'drift']);
    if (t) out.push(relReason(t));
    if (m.ev.highlights.includes('gongmang')) out.push((form) => gloss(TIMING_REASON.gongmang[form], '공망'));
    if (STAGE_LOW.includes(m.luck.twelveStage)) out.push(fixed('stageLow'));
    return out;
  };
  const timingLine = (i: number, reasons: Reason[], side: '높은' | '낮은') => {
    const head = `${mLabel(i)}(${mev[i]!.scores.total}점)은`;
    const [a, b] = reasons;
    if (a && b) return `${head} ${a('mid')}, ${b('end')} 달이에요.`;
    if (a) return `${head} ${a('end')} 달이에요.`;
    return `${head} 열두 달 가운데 점수가 ${side} 편인 달이에요.`;
  };
  const chance = [...best].sort((a, b) => mev[b]!.scores.total - mev[a]!.scores.total || a - b).slice(0, 3).sort(asc);
  /** 시기 정리에서 근거로 든 관계 — 그달의 섹션에도 나와야 한다 */
  const reasonTouch = new Map<number, NatalTouch>();
  for (const i of chance) {
    const t = touchOf(months[i]!, ['pull'], ['day', 'month']);
    if (t) reasonTouch.set(i, t);
  }
  for (const i of careful) {
    const m = months[i]!;
    const t = touchOf(m, ['clash']) ?? touchOf(m, ['tense']) ?? touchOf(m, ['sore', 'drift']);
    if (t) reasonTouch.set(i, t);
  }
  const anyLow = careful.some((i) => isLowGrade(mev[i]!.grade));
  const timingIntro = [
    anyGood
      ? `기회가 되는 달은 등급이 '좋음' 이상인 달 가운데 점수가 높은 ${monthList(chance)}이에요.`
      : `올해는 등급이 '좋음' 이상인 달이 없어, 열두 달 가운데 상대적으로 나은 ${monthList(chance)}을 기회가 되는 달로 골랐어요.`,
    anyLow
      ? `속도를 조절할 달은 열두 달 가운데 점수가 낮은 ${monthList(careful)}이에요.`
      : `등급이 '조심' 이하인 달은 없어서, 속도를 조절할 달은 열두 달 가운데 점수가 낮은 편인 ${monthList(careful)}로 골랐어요.`,
    '점수와 등급은 달달사주 자체 지표이고, 여기서 고른 달은 이 한 해 안에서 서로 견준 결과예요. 달마다 그렇게 본 근거를 한 문장씩 적었습니다.',
  ].join(' ');
  const timing: ReadingSection = {
    key: 'timing',
    title: '기회가 되는 달과 속도를 조절할 달',
    summary: `${anyGood ? '기회가 되는 달은' : '상대적으로 나은 달은'} ${monthList(chance)}, 속도를 조절할 달은 ${monthList(careful)}이에요`,
    keywords: [...chance.map((i) => `${mLabel(i)} ${mev[i]!.scores.total}점`), ...careful.map((i) => `${mLabel(i)} ${mev[i]!.scores.total}점`)],
    paragraphs: [
      timingIntro,
      ...chance.map((i) => timingLine(i, goodReasons(months[i]!), '높은')),
      TIMING_GUIDE.good[seedHash % 3]!,
      ...careful.map((i) => timingLine(i, carefulReasons(months[i]!), '낮은')),
      TIMING_GUIDE.careful[Math.floor(seedHash / 3) % 3]!,
    ],
    basis: `달 총운 점수와 등급(달달사주 기준) · 기회가 되는 달 ${chance.map((i) => `${mLabel(i)} ${GRADE_LABEL[mev[i]!.grade]}`).join(', ')} · 속도를 조절할 달 ${careful.map((i) => `${mLabel(i)} ${GRADE_LABEL[mev[i]!.grade]}`).join(', ')}`,
  };

  // ---- 6~10. 분야 ------------------------------------------------------------
  /** 그 무리의 글자가 놓인 원국의 자리 — 일간은 빼고, 지지는 본기의 십성으로 본다(chart.tenGodCount 와 같은 기준) */
  const spotsOf = (g: TenGodGroup) =>
    PILLAR_ORDER.flatMap((pos) => {
      const p = chart.pillars[pos];
      if (!p) return [];
      const stem = pos !== 'day' && TEN_GOD_GROUP[p.stem.tenGod as TenGod] === g ? [`${POSITION_CHAR[pos]}간`] : [];
      const branch = TEN_GOD_GROUP[p.branch.tenGod] === g ? [`${POSITION_CHAR[pos]}지`] : [];
      return [...stem, ...branch];
    });
  /** 분야와 이어지는 원국의 사실 한 문단 — 사실 문장(조립기) + 풀이(AREA_NATAL) */
  const natalLine = (key: YearArea): string => {
    if (key === 'love') {
      const tgDay = chart.pillars.day.branch.tenGod;
      const g = TEN_GOD_GROUP[tgDay];
      return `가까운 관계를 살피는 자리인 일지에는 ${tgp(once, tgDay, '이', '가')} 놓여 있고, ${tgDay}${particle(tgDay, '은', '는')} ${groupTerm(g, ' 무리')}에 속해요. ${AREA_NATAL.love[g]}`;
    }
    if (key === 'health') {
      const level = chart.strength.level;
      const bandOf = level === '중화' ? 'even' : level === '신강' || level === '극신강' ? 'strong' : 'weak';
      return `달달사주 기준으로 일간의 강약을 재면 100점 가운데 ${Math.round(chart.strength.score)}점으로, '${STRENGTH_PLAIN[level].chip}'에 해당해요. ${AREA_NATAL.health[bandOf]}`;
    }
    const g = AREA_GROUP[key];
    const spots = spotsOf(g);
    const n = spots.length;
    const noHour = hourKnown ? '' : once.first('note:noHour') ? ', 태어난 시간을 몰라 시주는 빼고 셈' : ', 시주 제외';
    const rule = n > 0 && once.first('note:natalCount') ? ' 달달사주는 한두 개를 알맞은 수로, 세 개 이상을 많은 수로 봐요.' : '';
    const fact = n ? `${gloss('원국', '원국')}에는 ${groupTerm(g)} 글자가 ${n}개 있어요(${spots.join('·')}${noHour}).${rule}` : `${gloss('원국', '원국')}에는 ${groupTerm(g)} 글자가 없어요${noHour ? `(${noHour.slice(2)})` : ''}.`;
    return `${fact} ${AREA_NATAL[key][n === 0 ? 'absent' : n >= 3 ? 'many' : 'some']}`;
  };
  /** 일주·월주와 대립하거나 어긋나는 관계가 서로 다른 글자 쌍으로 두 건 이상인 달(같은 두 글자의 형과 해는 한 건으로 센다) */
  const healthLink = months
    .filter((m) => new Set(m.allTouches.filter((t) => (t.position === 'day' || t.position === 'month') && t.tone === 'negative').map((t) => `${t.position}:${t.target}`)).size >= 2)
    .map((m) => m.index);
  const areaSection = (key: YearArea): ReadingSection => {
    const score = ev.scores[key];
    const label = AREA_NAME[key];
    const a = facts.area[key];
    const lowScore = score < 50;
    const stemText = key === 'study' ? STUDY_IN_LUCK[stg][lowScore ? 'low' : 'high'] : lowScore ? IN_LUCK_LOW[stg][key] : tg.inLuck[key];
    // 점수가 낮은 분야는 지지의 십성도 낮은 쪽 문안으로 읽는다
    const branchText = btg === stg ? '' : key === 'study' ? STUDY_IN_LUCK[btg][lowScore ? 'low' : 'high'] : lowScore ? IN_LUCK_LOW[btg][key] : bt.inLuck[key];
    const hi = Math.max(...a.series);
    const lo = Math.min(...a.series);
    // 점수가 거의 같은 해에 같은 달이 높은 달과 낮은 달에 함께 들어가지 않게 거른다
    // 건강: 피로가 쌓이기 쉬운 달로 꼽은 달은 '몸을 쓰는 일정을 넣기 좋은 달'에서 뺀다
    const link = key === 'health' ? healthLink : facts.link[key];
    const bestM = a.best.filter((i) => a.series[i]! > lo && !(key === 'health' && healthLink.includes(i)));
    const worstM = a.worst.filter((i) => a.series[i]! < hi && !bestM.includes(i));
    // 총운보다 8점 이상 앞서는 달 — 분야 점수가 50점 이상이고 낮은 달로 꼽히지 않은 달을 모두 싣는다
    const aheadM = a.series.map((_, i) => i).filter((i) => a.series[i]! - monthTotals[i]! >= 8 && a.series[i]! >= 50 && !worstM.includes(i));
    // 사람마다 다른 변형 — 어린 나이에는 직장·금융 장면이 아닌 변형이 있으면 그것을 쓴다
    const areaTip = (list: readonly string[], salt: string) => {
      const start = variantOf(salt, list.length);
      const order = list.map((_, k) => list[(start + k) % list.length]!);
      return order.find((x) => !offScene(x)) ?? order[0]!;
    };
    const fill = (text: string, list: number[]) => text.replace('{months}', monthList(list));
    const blocks: Record<AreaBlock, string[]> = {
      luck: [`천간의 ${stg}${ro(stg)} 보면, ${stemText}`, branchText ? `지지의 ${btg}${ro(btg)} 보면, ${branchText}` : ''],
      natal: [],
      series: [
        `${label} 점수(달달사주 기준): ${a.series.map((s, i) => `${mLabel(i)} ${s}점`).join(' · ')}`,
        hi === lo ? `${label} 점수는 열두 달이 모두 같아, 달을 가리기보다 한 해의 계획에 맞춰 일정을 잡으면 됩니다.` : '',
      ],
      high: [bestM.length ? `${fill(AREA_HIGH[key], bestM)} ${areaTip(AREA_PUSH[key], `${key}-push`)}` : ''],
      low: [worstM.length ? `${fill(AREA_LOW[key], worstM)} ${areaTip(AREA_HOLD[key], `${key}-hold`)}` : ''],
      ahead: [aheadM.length ? fill(AREA_AHEAD[key], aheadM) : ''],
      link: [link.length ? fill(AREA_LINK[key].some, link) : AREA_LINK[key].none],
    };
    // natalLine 이 용어의 뜻을 처음 붙이므로 문단을 화면 순서대로 만든다
    const paragraphs: string[] = [];
    for (const b of AREA_ORDER[key]) paragraphs.push(...(b === 'natal' ? [natalLine(key)] : blocks[b]).filter(Boolean));
    return {
      key,
      title: AREA_TITLE[key],
      score,
      summary: key === 'study' ? STUDY_YEAR_SUMMARY[band(score)] : YEAR_AREA_SUMMARY[key][band(score)],
      paragraphs,
      basis: `천간 ${stg} · 지지 ${btg} · ${label} 점수 ${score}(달달사주 기준)`,
    };
  };
  const areas = YEAR_AREAS.map(areaSection);

  // ---- 11. 열두 달의 흐름(머리말) ----------------------------------------------
  // 그 사람의 열두 달 점수 폭 — 달을 가려 잡을 필요가 큰 해인지 알려 준다
  const hiMonth = monthTotals.indexOf(Math.max(...monthTotals));
  const loMonth = monthTotals.indexOf(Math.min(...monthTotals));
  const gap = monthTotals[hiMonth]! - monthTotals[loMonth]!;
  const monthGap =
    gap === 0
      ? '올해는 열두 달의 총운 점수가 모두 같아요. 달을 가리기보다 분야 점수와 날짜를 기준으로 일정을 잡으면 됩니다.'
      : `점수가 가장 높은 ${mLabel(hiMonth)}(${monthTotals[hiMonth]}점)과 가장 낮은 ${mLabel(loMonth)}(${monthTotals[loMonth]}점)의 차이는 ${gap}점이에요. ${gap >= 25 ? '달에 따른 차이가 큰 해여서, 중요한 일정은 달을 가려 잡는 효과가 큽니다.' : gap >= 12 ? '달에 따른 차이가 보통인 해여서, 일정을 옮길 수 있는 일만 점수가 높은 달로 옮기면 됩니다.' : '달에 따른 차이가 작은 해여서, 달보다 분야 점수와 날짜를 기준으로 일정을 잡는 편이 맞습니다.'}`;
  // 한 해의 점수와 달 점수는 따로 계산한 값이라 크게 다를 수 있다 — 차이가 크면 그 까닭을 밝힌다
  const monthAvg = Math.round(monthTotals.reduce((x, s) => x + s, 0) / monthTotals.length);
  const scoreNote =
    Math.abs(monthAvg - ev.scores.total) >= 15
      ? `한 해의 점수(총운 ${ev.scores.total}점과 분야 점수)는 세운의 글자로, 달마다의 점수는 월운의 글자로 따로 계산해서 열두 달의 평균(${monthAvg}점)과 차이가 나요. ${ev.scores.total < monthAvg ? '한 해의 점수가 낮아도 달 점수가 높은 달은 그 안에서 일을 진행하기 수월한 때로 읽으면 됩니다.' : '한 해의 점수가 높아도 달 점수가 낮은 달에는 일정을 가볍게 잡는 편이 맞습니다.'}`
      : '';
  const monthsIntro: ReadingSection = {
    key: 'months',
    title: `${year}년 열두 달의 흐름`,
    summary: `${anyGood ? '흐름이 좋은 달은' : '상대적으로 흐름이 나은 달은'} ${monthList(best)}이에요`,
    keywords: best.map((i) => `${mLabel(i)} ${mev[i]!.scores.total}점`),
    paragraphs: [
      `${once.term('월운')}은 달력의 1일이 아니라 절기가 바뀌는 절입일을 기준으로 나눕니다. 그래서 2월은 ${monthDay(months[0]!.luck.startsAt)} 무렵(${months[0]!.luck.termName})부터 시작해요. 점수는 그달의 간지가 사주와 맺는 관계(용신에 해당하는지, 원국과 합·충을 이루는지, 12운성 등)를 반영한 달달사주 자체 지표로, 100점 만점입니다.`,
      months.map((m, i) => `${mLabel(i)} ${m.ev.scores.total}점`).join(' · '),
      monthGap,
      scoreNote,
      "달마다 적은 '흐름이 좋은 날'과 '여유를 둘 날'은 오늘의 운세와 같은 계산으로 고른 달달사주 자체 지표예요. 이사나 계약처럼 목적이 정해진 날은 택일에서 다시 확인하세요.",
      '달 풀이의 첫 문단은 그달 천간의 십성을 앞에 드러나는 일로, 지지의 십성을 바탕이 되는 환경으로 읽는 달달사주의 방식으로 썼어요. 십성 열 가지를 둘씩 묶은 다섯 무리(비겁·식상·재성·관성·인성)는 서로 힘을 보태는 생의 관계나 한쪽이 다른 쪽을 제어하는 극의 관계에 있어서, 두 무리의 조합에 따라 풀이가 달라집니다.',
    ].filter(Boolean),
    basis: `월운(절기 기준) ${months.map((m, i) => `${mLabel(i)} ${m.luck.ganzhi.hangul}(${m.luck.ganzhi.hanja})`).join(' · ')}`,
  };

  // ---- 12~23. 달 -------------------------------------------------------------
  const titleSeen = new Map<string, number>();
  const pairSeen = new Map<string, { months: number[]; used: number[] }>();
  const againUsed = new Set<string>();
  const usedTips = new Set<string>();
  /** 바로 앞 달의 '미룰 일' 분야 — 같은 분야가 여러 달 이어지지 않게 한다 */
  let prevDownArea: YearArea | null = null;
  /** 그달의 무리 순서로 아직 쓰지 않은 문장을 고른다 — 천간 무리, 지지 무리, 나머지 무리 순 */
  const pickTip = (table: typeof MONTH_AREA_UP, areaOrder: YearArea[], m: MonthFacts, avoid?: string) => {
    const groups = [m.stemGroup, ...(m.branchGroup !== m.stemGroup ? [m.branchGroup] : []), ...GROUP_ORDER.filter((g) => g !== m.stemGroup && g !== m.branchGroup)];
    const start = variantOf(`tip-${m.index}`, 3);
    // 나이에 맞지 않는 장면의 문장을 먼저 건너뛰고, 남는 문장이 없을 때만 쓴다
    for (const skipScene of sceneSkip ? [true, false] : [false]) {
      for (const area of areaOrder) {
        for (const g of groups) {
          for (const k of [start, (start + 1) % 3, (start + 2) % 3]) {
            const text = table[area][g][k]!;
            if (usedTips.has(text) || text === avoid || (skipScene && offScene(text))) continue;
            usedTips.add(text);
            return { area, text };
          }
        }
      }
    }
    return null;
  };
  const monthSecs = months.map((m, i): ReadingSection => {
    const mv = m.ev;
    const luck = m.luck;
    const label = mLabel(i);
    const mgz = luck.ganzhi.hangul;
    const low = !m.high;
    // 한 줄 요약은 사주분석서의 열두 달과 같은 문구·같은 변형 순서를 쓴다(두 문서에서 그달의 주제가 같아야 한다)
    const titleKey = `${luck.stemTenGod}:${low}`;
    const tv = (titleSeen.get(titleKey) ?? 0) % 2;
    titleSeen.set(titleKey, tv + 1);
    const c = low ? LUCK_CONTENT.month[luck.stemTenGod].low : LUCK_CONTENT.month[luck.stemTenGod];
    const paragraphs: string[] = [];

    // (1) 이달의 글자 조합
    // 그달의 총운 점수가 열두 달 가운데 몇 번째인지를 함께 말한다(같은 점수의 달은 같은 순위)
    const rank = monthTotals.filter((s) => s > mv.scores.total).length + 1;
    const lowest = monthTotals.every((s) => s >= mv.scores.total);
    // 위의 네 달은 높은 쪽에서, 아래의 네 달은 낮은 쪽에서 세고, 가운데는 순위를 말하지 않는다('여섯 번째로 낮아요'는 뜻이 잘 전해지지 않는다)
    const fromLow = monthTotals.filter((s) => s < mv.scores.total).length + 1;
    const rankText = gap === 0 ? '다른 달과 같아요' : rank === 1 ? '열두 달 가운데 가장 높아요' : lowest ? '열두 달 가운데 가장 낮아요' : rank <= 4 ? `열두 달 가운데 ${RANK_WORD[rank - 1]} 번째로 높아요` : fromLow <= 4 ? `열두 달 가운데 ${RANK_WORD[fromLow - 1]} 번째로 낮아요` : '열두 달 가운데 중간 정도예요';
    const what =
      luck.stemTenGod === luck.branchTenGod
        ? `천간과 지지가 모두 ${tgp(once, luck.stemTenGod, '에', '에')} 해당하고, 총운 ${mv.scores.total}점은 ${rankText}.`
        : `천간은 ${once.tg(luck.stemTenGod)}, 지지는 ${tgp(once, luck.branchTenGod, '에', '에')} 해당하고, 총운 ${mv.scores.total}점은 ${rankText}.`;
    const tone = m.high ? 'high' : 'low';
    const pairKey = `${m.stemGroup}:${m.branchGroup}:${tone}`;
    const earlier = pairSeen.get(pairKey) ?? { months: [], used: [] };
    pairSeen.set(pairKey, earlier);
    const pairVariants = MONTH_PAIR[m.stemGroup][m.branchGroup][tone];
    const again = MONTH_PAIR_AGAIN[m.stemGroup][tone];
    /** 아직 쓰지 않은 변형 — 사람마다 다른 순서로 고른다 */
    const nextPair = () => {
      const start = variantOf(`pair-${pairKey}-${earlier.used.length}`, 3);
      const left = [start, (start + 1) % 3, (start + 2) % 3].filter((k) => !earlier.used.includes(k));
      const v = left.find((k) => !offScene(pairVariants[k]!)) ?? left[0];
      if (v === undefined) return null;
      earlier.used.push(v);
      return pairVariants[v]!;
    };
    let pairText: string;
    if (!earlier.months.length) {
      pairText = nextPair()!;
    } else if (earlier.months[earlier.months.length - 1] === i - 1 && !againUsed.has(again)) {
      // '앞 달'이라고 말하는 문안이라 바로 앞 달과 이어질 때만 붙인다
      againUsed.add(again);
      pairText = `${mLabel(i - 1)}과 같은 무리의 조합이에요. ${again}`;
    } else {
      // 떨어진 달에 다시 나온 조합은 남은 변형으로 쓰고, 변형을 다 썼으면 그달의 사실을 넣어 쓴다
      const topArea = AREA_NAME[m.areaRank[0]!.area];
      pairText = `${mLabel(earlier.months[0]!)}과 같은 무리의 조합이에요. ${nextPair() ?? `그때의 풀이를 ${label}에 점수가 가장 높은 분야인 ${topArea} 쪽에 맞춰 다시 읽으면 됩니다.`}`;
    }
    earlier.months.push(i);
    // 해를 넘기는 범위(12월의 끝이 다음 해 1월)는 다음 해라고 밝힌다
    const crossesYear = m.lastDay.month < m.firstDay.month;
    paragraphs.push(`${label}(${dayText(m.firstDay)}~${crossesYear ? '다음 해 ' : ''}${dayText(m.lastDay)})은 ${mgz}월로, ${what} ${pairText}`);

    // (2) 원국 자리와의 관계
    newRelSection();
    // 시기 정리에서 이달의 근거로 든 관계가 빠져 있으면 둘째 자리에 넣는다
    const need = reasonTouch.get(i);
    const shown = need && !m.touches.some((t) => t.position === need.position && t.kind === need.kind) ? [...m.touches.slice(0, 1), need] : m.touches;
    for (const t of shown) paragraphs.push(`${relHead(`${mgz}월`, mgz, t)} ${relFollow(t, label, m)}`);
    if (!shown.length) {
      if (noRelationUsed) paragraphs.push(`${label}에는 ${mgz}월의 글자가 원국의 어느 자리와도 합이나 충 같은 관계를 이루지 않아요. 자리의 변동이 적은 달이므로 ${label}의 일정은 아래의 분야 점수를 기준으로 잡으면 됩니다.`);
      else paragraphs.push(NO_RELATION.replace('{when}', '이달에는'));
      noRelationUsed = true;
    }

    // (3) 가장 높은 분야와 낮은 분야
    const top = m.areaRank[0]!;
    const bottom = m.areaRank[m.areaRank.length - 1]!;
    paragraphs.push(
      top.score === bottom.score
        ? `달달사주 기준으로 ${label}에는 다섯 분야의 점수가 ${top.score}점으로 고르게 나와요.`
        : `달달사주 기준으로 ${label}에 점수가 가장 높은 분야는 ${AREA_NAME[top.area]}(${top.score}점), 가장 낮은 분야는 ${AREA_NAME[bottom.area]}(${bottom.score}점)이에요.`,
    );

    // (4) 12운성
    paragraphs.push(`이달의 12운성은 ${luck.twelveStage}${ieyo(luck.twelveStage)}. ${MONTH_STAGE[luck.twelveStage][tone][variantOf(`stage-${luck.twelveStage}`, 3)]!}`);

    // (5) 용신·희신·기신 판정 — 설명 문장은 한 권에 한 번, 이후에는 칩으로만
    const fs = once.fit(mv.fit.stem, 'stem');
    if (fs.text) paragraphs.push(`${label}의 월운에서 ${fs.text}`);

    // (6) 신살
    const hl = shinsalLines(mv.highlights, 1);
    paragraphs.push(...hl.text);

    // 목록 — 날짜와 할 일은 AI 다듬기가 건드리지 않는 tips 에 둔다
    // 12월 섹션에 든 다음 해 1월의 날짜는 '다음 해'를 붙인다(마지막 달은 제목이 이미 다음 해를 말한다)
    const labelYear = i === 11 ? year + 1 : year;
    const dayOf = (d: DayPick) => `${d.year > labelYear ? '다음 해 ' : ''}${pickText(d)}`;
    const order = m.areaRank.map((r) => r.area);
    const scoreOf = (a: YearArea) => m.areaRank.find((r) => r.area === a)!.score;
    // 분야 섹션에서 그 분야의 낮은 달로 꼽은 달에는 그 분야의 '해 볼 일'을, 높은 달로 꼽은 달에는 '미룰 일'을 권하지 않는다
    const upOrder = order.filter((a) => !facts.area[a].worst.includes(i));
    const up = pickTip(MONTH_AREA_UP, upOrder.length ? upOrder : order, m);
    const clashWith = up ? TIP_CONFLICTS.find(([u]) => u === up.text)?.[1] : undefined;
    const lowFirst = [...order].reverse().filter((a) => a !== up?.area);
    const downKept = lowFirst.filter((a) => !facts.area[a].best.includes(i));
    const downOrder = downKept.length ? downKept : lowFirst;
    // 같은 분야의 '미룰 일'이 앞 달에 이어 또 나오면, 다음으로 낮은 분야도 점수가 낮은 편(60점 미만)일 때 그 분야로 바꾼다
    if (downOrder[0] === prevDownArea && downOrder[1] && scoreOf(downOrder[1]) < 60) downOrder.splice(0, 2, downOrder[1], downOrder[0]!);
    const down = pickTip(MONTH_AREA_DOWN, downOrder, m, clashWith);
    prevDownArea = down?.area ?? null;
    const tips = [
      up ? `해 볼 일(${AREA_TIP[up.area]}): ${up.text}` : '',
      down ? `미룰 일(${AREA_TIP[down.area]}): ${down.text}` : '',
      `흐름이 좋은 날(달달사주 기준): ${m.goodDays.map(dayOf).join(' · ')}`,
      `여유를 둘 날: ${m.carefulDays.map(dayOf).join(' · ')}`,
    ].filter(Boolean);

    const touchTerms = m.allTouches.map((t) => `${spot(t)}${particle(spot(t), '과', '와')} ${t.type}`);
    return {
      key: `month-${luck.order}`,
      title: `${label} · ${GRADE_PLAIN_LABEL[mv.grade]}`,
      summary: c.title[tv]!,
      score: mv.scores.total,
      keywords: [`${monthDay(luck.startsAt)}부터`, `${luck.stemTenGod} · ${TEN_GOD_PLAIN_LABEL[luck.stemTenGod]}`, ...(fs.tag ? [fs.tag] : []), `${AREA_NAME[top.area]} ${top.score}점`],
      paragraphs,
      tips,
      basis: `${mgz}(${luck.ganzhi.hanja})월 · ${luck.termName}(${monthDay(luck.startsAt)})부터 · 천간 ${luck.stemTenGod} · 지지 ${luck.branchTenGod} · 12운성 ${luck.twelveStage} · ${GRADE_LABEL[mv.grade]}${hl.terms.length ? ` · ${hl.terms.join(' · ')}` : ''}${touchTerms.length ? ` · ${touchTerms.join(' · ')}` : ''}`,
    };
  });

  return [total, yearNatal, daeunContext, quarters, timing, ...areas, monthsIntro, ...monthSecs];
}
