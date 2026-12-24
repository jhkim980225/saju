/**
 * 관계별 궁합 핵심(미니 궁합) 조립 — 두 사람의 사주 사실을 판정해 네 섹션(lens, lensTalk, lensPace, lensClash)을 만든다.
 *
 * 문안은 content/compatLens.ts(역할), content/compatLensTalk.ts(말하고 듣는 방식),
 * content/compatLensPace.ts(생활 장면), content/compatLensClash.ts(의견이 갈릴 때)에 있고, 이 파일은 사실 판정과 조립만 한다.
 * - 일간의 십성 관계와 일지의 합·충·형·해·파·원진은 전통 명리학의 관계이고, 엔진(@saju/core)의 함수로 판정한다.
 * - 가장 큰 십성 무리(verdicts.ts 의 dominantGroup)와 강약 점수 구간은 달달사주 기준이며, 궁합 리포트 문서와 같은 함수·같은 경계를 쓴다.
 * - 무료 화면의 점수·막대는 다시 말하지 않는다. 오행 보완과 용신 보완도 쓰지 않는다(무료 요약과 상세 궁합이 이미 쓰는 사실).
 *
 * reading.ts 가 이 파일을 불러 쓰므로 여기서는 reading.ts 를 import 하지 않는다. 이름 채우기 함수(fillPeople)는 인자로 받는다.
 * me 는 풀이를 보는 쪽, other 는 그 관계의 상대(상사·최애 등)다. 호출하는 쪽이 swap 을 반영해 넘긴다.
 */
import {
  ELEMENTS,
  TEN_GOD_GROUPS,
  branchBreak,
  branchClash,
  branchHarm,
  branchPunish,
  branchWonjin,
  halfCombine,
  mod,
  sixCombine,
  tenGodOf,
  type SajuChart,
  type TenGod,
  type TenGodGroup,
} from '@saju/core';
import { COMPAT_LENS_LABEL, type CompatLens, type ReadingSection } from '@saju/shared';
import {
  LENS_BASIS_ROLE,
  LENS_FAN_NOTE,
  LENS_POLARITY,
  LENS_ROLE,
  LENS_TIP_ROLE,
  TEN_GOD_LINE,
  TEN_GOD_LINE_FAN,
  TEN_GOD_MEET,
  TEN_GOD_MEET_FAN,
  TEN_GOD_NAME,
  TEN_GOD_SHORT,
  type Polarity,
  type StemRel,
} from './content/compatLens.js';
import {
  CLASH_SCENE,
  CLASH_TITLE,
  LENS_TIP_CLASH,
  POWER_BASIS,
  POWER_BRIDGE,
  POWER_FACT,
  POWER_FACT_BOSS,
  POWER_FACT_FAN,
  POWER_SUMMARY,
  POWER_SUMMARY_FAN,
  type PowerBridgeKind,
  type PowerKind,
} from './content/compatLensClash.js';
import {
  LENS_TIP_PACE,
  PACE_ALSO,
  PACE_ALSO_FAN,
  PACE_BASIS,
  PACE_FACT,
  PACE_FACT_FAN,
  PACE_SCENE,
  PACE_SUMMARY,
  PACE_SUMMARY_FAN,
  PACE_TITLE,
  type PaceKind,
  type PaceTone,
} from './content/compatLensPace.js';
import {
  TALK_BASIS,
  TALK_PAIR,
  TALK_STYLE,
  TALK_STYLE_BOTH,
  TALK_STYLE_FAN_OTHER,
  TALK_STYLE_FAN_SAME,
  TALK_SUMMARY,
  TALK_SUMMARY_FAN,
  TALK_TITLE_FAN,
  type TalkGap,
} from './content/compatLensTalk.js';
import { dominantGroup } from './verdicts.js';

/** 이름 채우기 — {A}·{B}·{A은}… 자리에 두 사람의 이름과 받침에 맞는 조사를 넣는 함수(reading.ts 의 fillPeople) */
export type LensFill = (text: string, a: string, b: string) => string;

/** 두 사람의 사주에서 판정한 사실 — 네 섹션이 이 값으로 문안을 고른다 */
export interface LensFacts {
  /** 일간 오행 관계 — 0 같은 오행, 1 내가 상대를 생, 2 내가 상대를 극, 3 상대가 나를 극, 4 상대가 나를 생 */
  rel: StemRel;
  /** 두 일간의 음양이 같은가(십성의 편·정 구분) */
  polarity: Polarity;
  /** 상대가 나에게 어떤 십성인가 */
  tg: TenGod;
  /** 내가 상대에게 어떤 십성인가 */
  tgBack: TenGod;
  /** 내 사주에서 세력이 가장 큰 십성 무리 */
  groupMe: TenGodGroup;
  /** 상대의 사주에서 세력이 가장 큰 십성 무리 */
  groupOther: TenGodGroup;
  /** 두 무리 사이의 거리 */
  gap: TalkGap;
  /** 두 일지의 관계(우선순위에 따라 하나만) */
  pace: PaceKind;
  /** 일지가 육합이면서 형이나 해·파도 함께 있는가 */
  paceAlso: boolean;
  /** 생활 장면을 고르는 묶음 */
  tone: PaceTone;
  /** 강약 차이 */
  power: PowerKind;
  /**
   * 역할(일간 관계)과 강약이 서로 다른 사람을 주도하는 쪽으로 가리키는가.
   * meLeads 는 내가 상대를 극하는데 상대가 더 강한 경우, otherLeads 는 상대가 나를 극하는데 내가 더 강한 경우이고, 그 밖에는 null 이다.
   */
  bridge: PowerBridgeKind | null;
}

/** 엔진의 신강 경계(59점 이상 신강·극신강) — packages/saju-core/src/elements.ts 의 단계 구간과 같다 */
const STRONG_FROM = 59;
/** 엔진의 신약 경계(42점 미만 신약·극신약) */
const WEAK_BELOW = 42;
/** 한쪽이 더 강하다고 보는 점수 차이 */
const POWER_GAP = 12;

const PACE_TONE: Record<PaceKind, PaceTone> = {
  combine: 'bind',
  half: 'bind',
  clash: 'clash',
  punish: 'friction',
  harm: 'friction',
  wonjin: 'friction',
  same: 'ease',
  gen: 'ease',
  ctl: 'gap',
};

/** 두 일지의 관계를 하나만 고른다 — 충, 육합, 원진, 형, 해·파, 반합, 같은 일지 순서이고 그 밖에는 일지 오행의 상생·상극으로 나눈다 */
function paceOf(me: SajuChart, other: SajuChart): { pace: PaceKind; paceAlso: boolean } {
  const x = me.pillars.day.branch.index;
  const y = other.pillars.day.branch.index;
  const friction = branchPunish(x, y) || branchHarm(x, y) || branchBreak(x, y);
  if (branchClash(x, y)) return { pace: 'clash', paceAlso: false };
  if (sixCombine(x, y)) return { pace: 'combine', paceAlso: friction };
  if (branchWonjin(x, y)) return { pace: 'wonjin', paceAlso: false };
  if (branchPunish(x, y)) return { pace: 'punish', paceAlso: false };
  if (branchHarm(x, y) || branchBreak(x, y)) return { pace: 'harm', paceAlso: false };
  if (halfCombine(x, y)) return { pace: 'half', paceAlso: false };
  if (x === y) return { pace: 'same', paceAlso: false };
  // 두드러진 관계가 없을 때 — 일지 오행의 색인 차이가 2·3 이면 상극, 0·1·4 이면 같거나 상생
  const d = mod(ELEMENTS.indexOf(other.pillars.day.branch.element) - ELEMENTS.indexOf(me.pillars.day.branch.element), 5);
  return { pace: d === 2 || d === 3 ? 'ctl' : 'gen', paceAlso: false };
}

/** 강약 차이 — 둘 다 신강 이상, 둘 다 신약 이하를 먼저 보고, 그 밖에는 점수 차이 12점으로 나눈다 */
function powerOf(me: SajuChart, other: SajuChart): PowerKind {
  const a = me.strength.score;
  const b = other.strength.score;
  if (a >= STRONG_FROM && b >= STRONG_FROM) return 'bothStrong';
  if (a < WEAK_BELOW && b < WEAK_BELOW) return 'bothWeak';
  if (a - b >= POWER_GAP) return 'meStrong';
  if (a - b <= -POWER_GAP) return 'otherStrong';
  return 'even';
}

/**
 * 역할과 강약이 반대 방향인지 판정한다.
 * 첫 섹션의 문안은 극하는 쪽을 '방향·기준을 정하는 쪽'으로 쓰고(rel 2 는 나, rel 3 은 상대),
 * 넷째 섹션의 문안은 일간이 더 강한 쪽을 '결론을 먼저 내는 쪽'으로 쓴다. 두 쪽이 서로 다른 사람일 때만 이어 주는 문장이 필요하다.
 * 생하는 관계(rel 1·4)와 같은 오행(rel 0)의 역할 문안은 누가 결정하는지를 말하지 않으므로 해당하지 않는다.
 */
function bridgeOf(rel: StemRel, power: PowerKind): PowerBridgeKind | null {
  if (rel === 2 && power === 'otherStrong') return 'meLeads';
  if (rel === 3 && power === 'meStrong') return 'otherLeads';
  return null;
}

/** 두 사람의 사주에서 궁합 핵심이 쓰는 사실을 판정한다 */
export function lensFacts(me: SajuChart, other: SajuChart): LensFacts {
  const rel = mod(ELEMENTS.indexOf(other.dayMaster.element) - ELEMENTS.indexOf(me.dayMaster.element), 5) as StemRel;
  const polarity: Polarity = mod(me.dayMaster.index, 2) === mod(other.dayMaster.index, 2) ? 'same' : 'diff';
  const groupMe = dominantGroup(me);
  const groupOther = dominantGroup(other);
  // 무리 다섯은 오행처럼 돌아가며 이웃을 생하고 하나 건너를 극한다 — 색인 차이 1·4 는 이웃, 2·3 은 건너뜀
  const d = mod(TEN_GOD_GROUPS.indexOf(groupOther) - TEN_GOD_GROUPS.indexOf(groupMe), 5);
  const near = Math.min(d, 5 - d);
  const gap: TalkGap = near === 0 ? 'same' : near === 1 ? 'near' : 'far';
  const { pace, paceAlso } = paceOf(me, other);
  const power = powerOf(me, other);
  return {
    rel,
    polarity,
    tg: tenGodOf(me.dayMaster.index, other.dayMaster.index),
    tgBack: tenGodOf(other.dayMaster.index, me.dayMaster.index),
    groupMe,
    groupOther,
    gap,
    pace,
    paceAlso,
    tone: PACE_TONE[pace],
    power,
    bridge: bridgeOf(rel, power),
  };
}

/** 십성 한 줄의 틀 — 십성 이름 뒤에 관계용 짧은 뜻을 괄호로 붙인다(십성 이름은 자동 용어 풀이 대상이 아니다) */
const tenGodLine = (f: LensFacts) => `{B은} {A}에게 ${f.tg}(${TEN_GOD_SHORT[f.tg]}), {A은} {B}에게 ${f.tgBack}(${TEN_GOD_SHORT[f.tgBack]})에 해당해요`;

/**
 * 잠금 카드에 보여 줄 사실 한 줄 — 두 사람 일간의 십성 이름과 짧은 뜻풀이.
 * 열린 상태에서는 lens 섹션의 한 줄 요약(summary)이 이 문장이다. 해석과 권하는 일은 담지 않는다.
 */
export function lensLockFact(me: SajuChart, other: SajuChart, nameMe: string, nameOther: string, fill: LensFill): string {
  return fill(tenGodLine(lensFacts(me, other)), nameMe, nameOther);
}

/** 둘째 섹션의 제목 — 최애·캐릭터는 실제 대화가 없으므로 따로 둔다 */
const talkTitle = (lens: CompatLens) => (lens === 'fan' ? TALK_TITLE_FAN : '말하고 듣는 방식');

/** 잠금 카드와 열린 화면이 함께 쓰는 목차 다섯 줄 — 최애·캐릭터는 '서로'가 아니라 보는 쪽 기준으로 쓴다 */
const lensToc = (lens: CompatLens) => [
  lens === 'fan' ? '나에게 어떤 사람으로 읽히는가' : '서로에게 어떤 사람인가',
  talkTitle(lens),
  PACE_TITLE[lens],
  CLASH_TITLE[lens],
  '두 사람의 사주에서 고른 해 볼 일 세 가지',
];

/** 잠긴 섹션의 한 줄 요약 — 관계 유형만 말하는 안내 문장(사실과 해석은 담지 않는다) */
const lockedSummary = (lens: CompatLens) =>
  lens === 'fan' ? `${COMPAT_LENS_LABEL[lens]}의 사주가 나에게 어떤 사람으로 읽히는지 풀어요` : `${COMPAT_LENS_LABEL[lens]} 관계에서 서로에게 어떤 사람인지 풀어요`;

/** TALK_STYLE 의 {P}·{P은}… 을 한 사람의 이름으로 — {A} 로 바꿔 같은 조사 규칙('내가' 포함)을 쓴다 */
const fillOne = (text: string, name: string, fill: LensFill) => fill(text.replace(/\{P/g, '{A'), name, name);

/**
 * 궁합 핵심 섹션을 만든다.
 * - lockedOnly 가 false 이면 네 섹션(lens, lensTalk, lensPace, lensClash)을 이 순서로 돌려준다.
 * - 최애·캐릭터(fan)는 둘째 섹션의 제목과 목차 첫 두 줄, 요약, 공통 사실 문장이 다른 유형과 다르다(보는 쪽 기준).
 * - 상사(boss)는 넷째 섹션의 사실 문장 가운데 보는 쪽이 더 강한 경우만 전용 문장을 쓴다(상대가 결정하는 자리이므로).
 * - 역할(일간 관계)과 강약이 반대 방향인 쌍(LensFacts.bridge)은 넷째 섹션 첫 문단에 이어 주는 문장이 붙는다.
 * - lockedOnly 가 true 이면 lens 섹션 하나만 돌려주고, 본문·해 볼 일·근거 줄은 만들지 않는다(잠긴 응답에 유료 글이 존재하지 않게).
 *   이때 한 줄 요약은 관계 유형만 말하는 안내 문장이고, 사실 한 줄은 lensLockFact 로 따로 받는다.
 */
export function buildLensSections(
  me: SajuChart,
  other: SajuChart,
  nameMe: string,
  nameOther: string,
  lens: CompatLens,
  fill: LensFill,
  opts: { lockedOnly: boolean },
): ReadingSection[] {
  const title = `${COMPAT_LENS_LABEL[lens]} 궁합 핵심`;
  const toc = lensToc(lens);
  if (opts.lockedOnly) {
    return [{ key: 'lens', title, summary: lockedSummary(lens), paragraphs: [], toc }];
  }

  const f = (s: string) => fill(s, nameMe, nameOther);
  const facts = lensFacts(me, other);
  const { rel, polarity, tg, groupMe, groupOther, gap, pace, paceAlso, tone, power, bridge } = facts;
  // 최애·캐릭터는 만난 적 없는 상대다 — 공통 문장 가운데 두 사람의 대화·생활을 전제하는 것은 fan 전용 문안으로 바꿔 쓴다
  const fan = lens === 'fan';

  const [role, roleAdvice] = LENS_ROLE[lens][rel];
  const [polarityLine, polarityAdvice] = LENS_POLARITY[lens][polarity];
  const [talkScene, talkAdvice] = TALK_PAIR[lens][gap];
  const [paceScene, paceAdvice] = PACE_SCENE[lens][tone];
  const [clashScene, clashAdvice] = CLASH_SCENE[lens][power];

  const paceFact = (fan ? PACE_FACT_FAN : PACE_FACT)[pace];
  // 상사 유형은 상대가 결정하는 자리라, 공통 문장이 어색한 경우에만 전용 문장을 쓴다
  const powerFact = fan ? POWER_FACT_FAN[power] : ((lens === 'boss' ? POWER_FACT_BOSS[power] : undefined) ?? POWER_FACT[power]);

  const hourNote = me.hourKnown && other.hourKnown ? null : '태어난 시각을 모르는 사주는 시주를 빼고 계산했어요';

  return [
    {
      key: 'lens',
      title,
      summary: f(tenGodLine(facts)),
      paragraphs: [
        f(`${role} ${polarityLine}`),
        // 근거 문장 → 십성 이름이 붙는 까닭 → 그 십성일 때의 태도. '누가 누구에게 어떤 십성인지'는 요약이 말하므로 되풀이하지 않는다
        f(`${(fan ? TEN_GOD_LINE_FAN : TEN_GOD_LINE)[rel]} ${TEN_GOD_NAME[tg]} ${(fan ? TEN_GOD_MEET_FAN : TEN_GOD_MEET)[tg]}`),
        f(`${roleAdvice} ${polarityAdvice}`),
      ],
      basis: LENS_BASIS_ROLE,
      toc,
    },
    {
      key: 'lensTalk',
      title: talkTitle(lens),
      summary: (fan ? TALK_SUMMARY_FAN : TALK_SUMMARY)[gap],
      paragraphs: [
        ...(fan
          ? // 보는 쪽은 공통 문단, 상대는 사주에 나타난 경향으로만 말하는 문단
            [fillOne(TALK_STYLE[groupMe], nameMe, fill), f((groupMe === groupOther ? TALK_STYLE_FAN_SAME : TALK_STYLE_FAN_OTHER)[groupOther])]
          : groupMe === groupOther
            ? [f(TALK_STYLE_BOTH[groupMe])]
            : [fillOne(TALK_STYLE[groupMe], nameMe, fill), fillOne(TALK_STYLE[groupOther], nameOther, fill)]),
        f(`${talkScene} ${talkAdvice}`),
      ],
      basis: TALK_BASIS,
    },
    {
      key: 'lensPace',
      title: PACE_TITLE[lens],
      summary: (fan ? PACE_SUMMARY_FAN : PACE_SUMMARY)[tone],
      paragraphs: [f(paceAlso ? `${paceFact} ${fan ? PACE_ALSO_FAN : PACE_ALSO}` : paceFact), f(paceScene), f(paceAdvice)],
      basis: PACE_BASIS,
    },
    {
      key: 'lensClash',
      title: CLASH_TITLE[lens],
      summary: (fan ? POWER_SUMMARY_FAN : POWER_SUMMARY)[power],
      // 역할과 강약이 반대 방향이면 사실 문장 뒤에 두 풀이를 이어 주는 문장을 붙인다
      paragraphs: [f(bridge ? `${powerFact} ${POWER_BRIDGE[lens][bridge]}` : powerFact), f(clashScene), f(clashAdvice)],
      tips: [LENS_TIP_ROLE[lens][rel], LENS_TIP_PACE[lens][tone], LENS_TIP_CLASH[lens][power]],
      basis: [POWER_BASIS, hourNote, lens === 'fan' ? LENS_FAN_NOTE : null].filter((x): x is string => Boolean(x)).join(' · '),
    },
  ];
}
