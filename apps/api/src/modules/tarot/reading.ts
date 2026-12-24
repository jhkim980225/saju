/**
 * 타로 리딩 생성 (규칙 기반) — 카드 문안(content/) + 펼침 자리 + 주제 + (있으면) 사주 원국.
 *
 * 무료/유료 경계 (docs/research/05-tarot-market.md §7.4, 06 §6):
 * - 무료: 카드 공개, 카드별 전통 뜻·한 줄, 총평, 펼침의 앞쪽 freeCards 장 자리 풀이
 * - 유료: 나머지 자리별 풀이, 자리끼리 견주어 읽기(links), 카드끼리 이어지는 이야기, 행동 두 가지와 다시 살펴볼 신호, 사주로 본 근거
 * 잠긴 섹션은 본문을 잘라 보내지 않는다. 무료로 보이는 값(자리, 카드 종류, 방향, 장 수)으로 만든 사실 한 줄만 담는다(interpretation/lock.ts, lockFacts.ts).
 *
 * 유료 펼침의 자리 풀이는 compose.ts 가 조립한다 — 자리 틀 문장 + 카드별 조각(content/facets) + 주제 문장.
 * 오늘의 카드와 같은 general·advice 문안은 지금·앞날 자리(주제 문안이 없을 때)와 나의 태도 자리에만 쓰고,
 * 이야기와 행동은 자리 풀이에 쓴 문장을 다시 쓰지 않는다. 켈틱 크로스는 고민 분야(focus)를 받아 주제 문안과 주제 문장을 고른다.
 *
 * 2차 펼침 방식:
 * - 예·아니오: 오늘의 카드처럼 전부 무료. 기울기는 yesno.ts 의 카드·방향별 표
 * - 양자택일: 총평·한 줄·행동을 두 선택지에 같은 무게로 — 어느 한쪽을 정답으로 고르지 않는다(06 §8.4)
 * - 궁합 타로: 나의 자리는 내 일간, 상대 자리는 상대 일간, 둘 사이 자리는 두 사람 모두에 견준다
 * - 재회 5장: 헤어진 상대에게 연락하거나 다시 만나기를 권하지 않는다 — 연애 문안을 쓰지 않고, 연락을 권하는 조언은 걸러 낸다(compose.ts 의 CONTACT_ADVICE)
 * - 켈틱 크로스: 십자(1~6)와 기둥(7~10)으로 나눠 이야기를 잇는다
 *
 * 사주 결합은 "달달사주 방식" 연결임을 화면에 밝힌다 — 타로의 원소와 오행을 잇는 전통은 없다.
 * 사주 결합 문장은 docs/PLAIN_KOREAN.md 기준 — 일간·오행·용신 같은 정식 용어를 쓰고, 섹션에서 처음 나올 때 뜻을 붙인다.
 * 한자는 정의 자리의 괄호에만, 글자별 근거(庚金·용신 木·카드 원소)는 basis('사주로 보면')에 둔다.
 * 총평의 슈트 이야기는 전통 원소(완드 불·컵 물·소드 공기·펜타클 흙)로 말한다 — 오행 연결은 사주 섹션에서만.
 */
import { calculateCompatibility, controls, generates, type Element, type SajuChart } from '@saju/core';
import { TAROT_SPREADS, TAROT_TOPICS, type ReadingSection, type TarotCardDto, type TarotFocus, type TarotPlacedCardDto, type TarotSpread, type TarotTopic, type TarotYesNoLean } from '@saju/shared';
import { lock } from '../interpretation/lock.js';
import { josa, pick } from '../interpretation/reading.js';
import { CONTACT_ADVICE, LOVE_CONTACT_ADVICE, TOPIC_FIELD, actionParagraphs, actionPlanOf, cj, fill, firstSentence, frameOf, lensField, linkDefsOf, linkParagraphs, positionParagraphs, type Field, type LinkVerdict } from './compose.js';
import { CELTIC_STORY_LENS, DECK, facetOf, type PositionRole, type TarotCardContent, type TarotOrientation, type TarotOrientationContent, type TarotSuit } from './content/index.js';
import type { DrawnCard } from './deck.js';
import { tarotActionsFact, tarotCompatSajuFact, tarotLinksFact, tarotPositionFact, tarotSajuFact, tarotStoryFact, type LockFactCard } from './lockFacts.js';
import { YES_NO_LABEL, leanOf } from './yesno.js';

export const TAROT_DISCLAIMER =
  '타로는 지금의 마음과 상황을 정리해 보는 참고 도구입니다. 미래를 확정하지 않으므로, 중요한 결정은 본인의 판단과 전문가의 조언을 함께 고려해 주세요.';

// ── 달달사주 방식 원소 연결 ───────────────────────────────────

/** 완드 = 잎이 돋은 나무 지팡이(木), 컵 = 물(水), 소드 = 공기를 金으로(金), 펜타클 = 흙(土). 전통 원소로는 완드가 불이다 */
const SUIT_ELEMENT = { wands: 'wood', cups: 'water', swords: 'metal', pentacles: 'earth' } as const satisfies Record<string, Element>;
/**
 * 메이저 22장 — 황금여명회 체계에서 카드마다 붙인 행성·별자리·원소를 따른다.
 * 행성은 동양 이름(水星·金星·火星·木星·土星, 太陰·太陽)의 오행으로, 별자리는 그 별자리의 원소로(공기 = 소드와 같은 金) 잇는다.
 */
const MAJOR_ELEMENT: readonly [Element, string][] = [
  ['metal', '바람(공기)의 카드'],
  ['water', '수성(水星)의 카드'],
  ['water', '달(太陰)의 카드'],
  ['metal', '금성(金星)의 카드'],
  ['fire', '양자리(불)의 카드'],
  ['earth', '황소자리(흙)의 카드'],
  ['metal', '쌍둥이자리(공기)의 카드'],
  ['water', '게자리(물)의 카드'],
  ['fire', '사자자리(불)의 카드'],
  ['earth', '처녀자리(흙)의 카드'],
  ['wood', '목성(木星)의 카드'],
  ['metal', '천칭자리(공기)의 카드'],
  ['water', '물의 카드'],
  ['water', '전갈자리(물)의 카드'],
  ['fire', '궁수자리(불)의 카드'],
  ['earth', '염소자리(흙)의 카드'],
  ['fire', '화성(火星)의 카드'],
  ['metal', '물병자리(공기)의 카드'],
  ['water', '물고기자리(물)의 카드'],
  ['fire', '태양(太陽)의 카드'],
  ['fire', '불의 카드'],
  ['earth', '토성(土星)의 카드'],
];
/** 연결 방식의 자세한 근거 — '사주로 보면'(basis) 안에만. 전통 원소와 달달사주의 오행 연결을 구분해 적는다 */
export const ELEMENT_NOTE =
  '타로의 원소와 사주의 오행을 달달사주 방식으로 연결한 해석이에요. 전통 타로(황금여명회 체계)에서 완드는 불, 컵은 물, 소드는 공기, 펜타클은 흙의 원소입니다. 달달사주는 완드를 그림 속 나무 지팡이에 따라 木으로, 컵은 水, 소드는 공기를 金으로 보아 金, 펜타클은 土로 잇고, 메이저 카드는 전통적으로 대응하는 행성(수성·금성·화성·목성·토성·해·달)의 오행과 별자리의 원소를 따랐어요.';
/** 본문에 보이는 안내 — 전통에 없는 해석임을 밝힌다 */
export const ELEMENT_NOTE_PLAIN = '카드에 오행을 대응시키는 방식은 달달사주 기준입니다. 전통 타로에는 없는 해석이므로 참고로 봐 주세요.';

/** 슈트의 전통 원소와 주제(라이더-웨이트-스미스·황금여명회 체계) — 총평에서 같은 슈트가 몰렸을 때 */
const SUIT_THEME: Record<TarotSuit, { name: string; element: string; theme: string }> = {
  wands: { name: '완드', element: '불', theme: '의욕과 행동, 일의 추진' },
  cups: { name: '컵', element: '물', theme: '감정과 관계' },
  swords: { name: '소드', element: '공기', theme: '생각과 판단, 갈등' },
  pentacles: { name: '펜타클', element: '흙', theme: '돈과 일, 생활의 현실적인 기반' },
};

export function cardElement(c: TarotCardContent): Element {
  return c.suit ? SUIT_ELEMENT[c.suit] : MAJOR_ELEMENT[c.number]![0];
}

// ── 카드 DTO ─────────────────────────────────────────────

const REV = (o: TarotOrientation) => (o === 'reversed' ? ' (역방향)' : '');

export function cardDto(d: DrawnCard): TarotCardDto {
  const c = DECK[d.index]!;
  const o = c[d.orientation];
  return {
    id: c.id,
    index: d.index,
    nameKo: c.nameKo,
    nameEn: c.nameEn,
    arcana: c.arcana,
    suit: c.suit,
    number: c.number,
    orientation: d.orientation,
    image: `/tarot/cards/${c.id}.webp`,
    imagery: c.imagery,
    keywords: o.keywords,
    meaning: o.summary,
    element: cardElement(c),
    yesNo: o.yesNo,
  };
}

// ── 주제·자리별 문안 선택 ─────────────────────────────────

/** 상대의 마음을 읽는 자리는 '속마음' 문안, 도움·조언 자리는 '조언' 문안 */
const POSITION_FIELD: Record<string, Field> = { outer: 'feelings', inner: 'feelings', them: 'feelings', help: 'advice', need: 'advice', partner: 'feelings', together: 'advice' };

function fieldFor(topic: TarotTopic | null, positionKey: string): Field {
  return POSITION_FIELD[positionKey] ?? (topic ? TOPIC_FIELD[topic] : 'general');
}

/**
 * 카드의 한 줄 풀이(무료)에 쓰는 문안 칸.
 * 재회 5장은 헤어진 상대에게 연락하거나 다가가기를 권하지 않으므로 연애 문안('먼저 다가가면 좋은 반응이 돌아오기 쉬워요' 같은 문장)을 쓰지 않고
 * 전체 흐름 문안으로 읽는다. 나에게 필요한 것 자리도 카드의 조언이 누군가에게 연락하라는 내용이면 전체 흐름 문안을 쓴다.
 */
function lineField(spread: TarotSpread, topic: TarotTopic | null, positionKey: string, lens: 'love' | 'career' | 'money' | null, o: TarotOrientationContent): Field {
  const field = POSITION_FIELD[positionKey] ?? lens ?? fieldFor(topic, positionKey);
  // 속마음·궁합의 도움·함께 챙길 것 자리 — 조언이 누군가에게 연락하라는 내용이면 연애 문안으로 읽는다(그 자리의 풀이도 연애 문안의 첫 문장으로 시작한다)
  if (spread !== 'reunion5') return field === 'advice' && (topic === 'feelings' || topic === 'compat') && LOVE_CONTACT_ADVICE.test(firstSentence(o.advice)) ? 'love' : field;
  if (field === 'love') return 'general';
  if (field === 'advice' && CONTACT_ADVICE.test(firstSentence(o.advice))) return 'general';
  return field;
}

// ── 사주 결합 ────────────────────────────────────────────

type Relation = 'same' | 'support' | 'express' | 'manage' | 'test';
function relationTo(dayMaster: Element, el: Element): Relation {
  if (el === dayMaster) return 'same';
  if (generates(el) === dayMaster) return 'support';
  if (generates(dayMaster) === el) return 'express';
  if (controls(dayMaster) === el) return 'manage';
  return 'test';
}
/** 일간에 힘이 되는 관계 — 같은 오행이거나 일간을 생하는 오행 */
const helps = (r: Relation) => r === 'same' || r === 'support';

/** 부를 말 — 이름이 있으면 '서윤님', 없으면 '나' */
interface Who {
  /** 이름이 있는가 */
  named: boolean;
  /** 서윤님의 / 나의 */
  of: string;
}
function whoOf(name: string | null | undefined): Who {
  const n = (name ?? '').trim();
  if (!n || n === '나' || n === '본인') return { named: false, of: '나의' };
  return { named: true, of: `${n}님의` };
}

/** 오행 한글 이름 */
const EL_KO: Record<Element, string> = { wood: '목', fire: '화', earth: '토', metal: '금', water: '수' };
/** 오행 한자 */
const hanja = (el: Element) => ({ wood: '木', fire: '火', earth: '土', metal: '金', water: '水' })[el];
/** 일간 이름 — 본문은 "경금(庚金)", basis 는 "庚金(경금)". withJosa 는 괄호 뒤에 조사를 붙인다("무토(戊土)예요") */
const dmName = (chart: SajuChart, withBatchim = '', without = '') => {
  const ko = `${chart.dayMaster.hangul}${EL_KO[chart.dayMaster.element]}`;
  return `${ko}(${chart.dayMaster.hanja}${hanja(chart.dayMaster.element)})${josa(ko, withBatchim, without).slice(ko.length)}`;
};
const dmTerm = (chart: SajuChart) => `${chart.dayMaster.hanja}${hanja(chart.dayMaster.element)}(${chart.dayMaster.hangul}${EL_KO[chart.dayMaster.element]})`;
/** 카드별 원소 — "컵 3=水" (basis 전용) */
const cardEls = (placed: TarotPlacedCardDto[]) => placed.map((p) => `${p.nameKo}=${hanja(p.element)}`).join('·');

/** 일간의 오행이 어떤 쪽에 힘이 있는지 — 성향을 직접 말한다 */
const ELEMENT_NATURE: Record<Element, string> = {
  wood: '새로 시작하고 넓혀 가는 데 힘이 있는',
  fire: '생각과 감정을 밖으로 드러내는 데 힘이 있는',
  earth: '맡은 것을 지키고 관리하는 데 힘이 있는',
  metal: '판단하고 정리하는 데 힘이 있는',
  water: '상황과 사람을 살피는 데 힘이 있는',
};

/** 섹션에서 처음 나올 때 붙이는 뜻 */
const GLOSS = {
  dayMaster: '일간(태어난 날의 천간으로, 나 자신을 나타내는 글자)',
  elements: '오행(목·화·토·금·수의 다섯 기운)',
  yongsin: '용신(사주의 균형을 맞추는 데 가장 필요하다고 보는 오행)',
} as const;

/**
 * 카드의 오행이 일간과 맺는 관계 — 오행의 생극으로 말한다.
 * glossed 면 생·극의 뜻을 괄호로 붙인다(한 섹션에서 그 관계가 처음 나올 때).
 */
function relationPhrase(rel: Relation, glossed: boolean): string {
  const g = (term: string, gloss: string) => (glossed ? `${term}(${gloss})` : term);
  switch (rel) {
    case 'same':
      return '일간과 같은 오행';
    case 'support':
      return `일간을 ${g('생하는', '돕는')} 오행`;
    case 'express':
      return `일간이 ${g('생하는', '기운을 내어 주는')} 오행`;
    case 'manage':
      return `일간이 ${g('극하는', '다스리는')} 오행`;
    default:
      return `일간을 ${g('극하는', '제어하는')} 오행`;
  }
}

/** 카드와 일간의 관계 — 한두 문장. X 는 '…카드는' 같은 주어 */
function relationLine(rel: Relation, x: string, w: Who): string {
  const what = `${w.of} ${relationPhrase(rel, true)}`;
  switch (rel) {
    case 'same':
      return `${x} ${what}이에요. 카드가 말하는 내용이 타고난 성향과 잘 맞아 받아들이기 수월해요.`;
    case 'support':
      return `${x} ${what}이에요. 카드가 권하는 방향으로 움직이는 데 부담이 적습니다.`;
    case 'express':
      return `${x} ${what}이라, 가진 힘을 밖으로 쓰게 하는 카드로 봐요. 생각에 그치기보다 직접 실행할 때 카드의 뜻이 잘 드러나요.`;
    case 'manage':
      return `${x} ${what}이라, 직접 관리해 결과로 만들어 가는 카드로 봐요. 구체적인 계획으로 옮기세요.`;
    default:
      return `${x} ${what}이라 다소 부담으로 느껴질 수 있어요. 대신 무엇을 고쳐야 할지 분명하게 짚어 주는 카드로 읽어요.`;
  }
}

/** 카드 오행과 용신 — 같음 · 생함 · 극함 · 부딪히지 않음 */
type YongsinRel = 'same' | 'feed' | 'press' | 'calm';
const yongsinRel = (el: Element, y: Element): YongsinRel => (el === y ? 'same' : generates(el) === y ? 'feed' : controls(el) === y ? 'press' : 'calm');
/** 용신과의 관계를 짧게 — "용신을 생하는 오행". glossed 면 용신에 뜻을 붙인다 */
const yongsinWord = (r: YongsinRel, glossed: boolean): string => {
  const y = glossed ? GLOSS.yongsin : '용신';
  return { same: `${y}과 같은 오행`, feed: `${y}을 생하는 오행`, press: `${y}을 극하는 오행`, calm: `${y}과 부딪히지 않는 오행` }[r];
};

/** 카드 오행과 용신의 관계 — 섹션에서 용신이 처음 나오는 자리라 뜻을 붙인다 */
function yongsinLine(who: string, el: Element, y: Element, w: Who): string {
  const rel = yongsinRel(el, y);
  const ys = `${w.of} ${GLOSS.yongsin}인 ${EL_KO[y]}`;
  if (rel === 'same') return `${who} ${josa(ys, '과', '와')} 같은 오행이에요. 이번에는 카드의 조언을 적극적으로 따르세요.`;
  if (rel === 'feed') return `${who} ${josa(ys, '을', '를')} 생하는 오행이에요. 카드의 조언을 적극적으로 실천하기 좋은 때입니다.`;
  if (rel === 'press') return `${who} ${josa(ys, '을', '를')} 극하는 오행이에요. 서두르기보다 속도를 늦추고 한 번 더 살펴보라는 뜻으로 읽어요.`;
  return `${who} ${josa(ys, '과', '와')} 직접 부딪히지 않는 오행이에요. 카드의 조언을 자신의 속도에 맞춰 실천하세요.`;
}

/** 카드 이름 + '카드는' — '힘'·'달'·'별'처럼 보통 낱말과 헷갈리는 이름도 카드로 읽히게 */
const cardIs = (p: TarotPlacedCardDto) => `${p.nameKo} 카드는`;
/** 자리 이름 + 카드 — "'현재' 자리의 컵 3 카드는" */
const atPosition = (p: TarotPlacedCardDto) => `'${p.position.label}' 자리의 ${cardIs(p)}`;

/** 결론 한 줄 — 몇 장이 일간에 힘이 되는지 */
function sajuSummary(rels: Relation[], w: Who): string {
  const n = rels.length;
  const help = rels.filter(helps).length;
  const act = rels.filter((r) => r === 'express' || r === 'manage').length;
  const to = `${w.of.slice(0, -1)}에게`;
  if (n === 1) {
    const r = rels[0]!;
    if (helps(r)) return `${to} 힘이 되는 카드예요`;
    if (r === 'test') return '부담이 될 수 있지만 고칠 점을 짚어 주는 카드예요';
    return '직접 움직일 때 뜻이 잘 드러나는 카드예요';
  }
  if (help === n) return `${n}장 모두 ${to} 힘이 되는 카드예요`;
  if (help > 0) return `${n}장 가운데 ${help}장이 ${to} 힘이 되는 카드예요`;
  if (act > 0) return `${n}장 가운데 ${act}장이 직접 움직일 때 뜻이 잘 드러나는 카드예요`;
  return `${n}장 모두 고칠 점을 짚어 주는 카드예요`;
}

interface SajuPart {
  summary: string;
  paragraphs: string[];
  basis: string;
}

function sajuLines(chart: SajuChart, placed: TarotPlacedCardDto[], spread: TarotSpread, name: string | null | undefined): SajuPart {
  const dm = chart.dayMaster;
  const w = whoOf(name);
  const y = chart.yongsin.yongsin;
  const intro = `사주로 보면 ${w.named ? `${w.of} ` : ''}${GLOSS.dayMaster}은 ${dmName(chart, '이에요', '예요')}. ${ELEMENT_NATURE[dm.element]} 기운입니다. 달달사주는 카드마다 ${GLOSS.elements} 가운데 하나를 대응시켜, 그 오행이 일간과 어떤 관계인지 살폈어요.`;
  const paragraphs = [intro];
  const rels = placed.map((p) => relationTo(dm.element, p.element));
  // 용신과 견주는 카드 — 보통 마지막 자리, 양자택일은 어느 선택지도 편들지 않도록 '지금의 나' 자리
  const anchor = spread === 'choice' ? placed[0]! : placed.at(-1)!;
  /** 바로 앞 문장의 주어가 이 카드 한 장이면 '이 카드는'으로 — 같은 주어를 두 번 연달아 쓰지 않게 */
  let lastSubject: TarotPlacedCardDto | null = null;
  if (placed.length === 1) {
    const p = placed[0]!;
    const x = spread === 'daily' ? `오늘 뽑은 ${cardIs(p)}` : `이번에 뽑은 ${cardIs(p)}`;
    paragraphs.push(relationLine(rels[0]!, x, w));
    lastSubject = p;
  } else {
    // 같은 관계끼리 묶어 한 문장으로 — 같은 말을 카드마다 되풀이하지 않게
    const order: Relation[] = [];
    for (const r of rels) if (!order.includes(r)) order.push(r);
    for (const r of order) {
      const group = placed.filter((_, i) => rels[i] === r);
      const x = group.length === 1 ? atPosition(group[0]!) : `${group.map((p) => `'${p.position.label}'`).join('·')} 자리의 카드는`;
      paragraphs.push(relationLine(r, x, w));
      lastSubject = group.length === 1 ? group[0]! : null;
    }
  }
  const anchorName = cardIs(anchor);
  const who =
    lastSubject === anchor
      ? '이 카드는'
      : anchor === placed.at(-1)
        ? `마지막 '${anchor.position.label}' 자리의 ${anchorName}`
        : `'${anchor.position.label}' 자리의 ${anchorName}`;
  paragraphs.push(yongsinLine(who, anchor.element, y, w));
  if (spread === 'choice') paragraphs.push('두 선택지 카드의 오행은 어느 쪽이 맞다는 뜻이 아니에요. 그 길을 갈 때 어떻게 느끼기 쉬운지를 보여 주는 참고로 읽어 주세요.');
  paragraphs.push(ELEMENT_NOTE_PLAIN);
  return {
    summary: sajuSummary(rels, w),
    paragraphs,
    basis: `일간 ${dmTerm(chart)} · 용신 ${hanja(y)} · 카드 원소 ${cardEls(placed)} — ${ELEMENT_NOTE}`,
  };
}

export interface TarotPerson {
  name: string;
  chart: SajuChart;
}

/** 두 사람의 일간 사이 — 오행의 생극으로 (me 쪽에서 본 관계) */
function pairLine(me: TarotPerson, partner: TarotPerson): string {
  const [m, p] = [`${me.name}님`, `${partner.name}님`];
  switch (relationTo(me.chart.dayMaster.element, partner.chart.dayMaster.element)) {
    case 'same':
      return '두 사람의 일간이 같은 오행이라 서로의 성향을 빨리 이해해요. 다만 고집이 맞설 때는 한 사람이 먼저 한발 물러서는 편이 좋아요.';
    case 'support':
      return `${p}의 일간이 ${m}의 일간을 생하는 관계라, ${josa(p, '이', '가')} ${josa(m, '을', '를')} 받쳐 주는 사이로 봐요. 받는 쪽이 고마움을 자주 표현하면 관계가 오래 편안하게 이어져요.`;
    case 'express':
      return `${m}의 일간이 ${p}의 일간을 생하는 관계라, ${josa(m, '이', '가')} ${josa(p, '을', '를')} 받쳐 주는 사이로 봐요. 주는 쪽이 지치지 않도록 서로 챙겨 주세요.`;
    case 'manage':
      return `${m}의 일간이 ${p}의 일간을 극하는 관계라, ${josa(m, '이', '가')} ${josa(p, '을', '를')} 이끌고 다잡아 주는 사이로 봐요. 이끄는 쪽이 상대의 속도를 한 번 더 살피면 좋아요.`;
    default:
      return `${p}의 일간이 ${m}의 일간을 극하는 관계라, ${josa(p, '이', '가')} ${josa(m, '을', '를')} 이끌고 다잡아 주는 사이로 봐요. 이끄는 쪽이 상대의 속도를 한 번 더 살피면 좋아요.`;
  }
}

/** 궁합 타로 — 나의 자리는 내 일간, 상대 자리는 상대 일간, 둘 사이 자리는 두 사람 모두에 견준다 */
function compatSajuLines(me: TarotPerson, partner: TarotPerson, placed: TarotPlacedCardDto[]): SajuPart {
  const [a, b] = [me.chart, partner.chart];
  const [m, pn] = [`${me.name}님`, `${partner.name}님`];
  const paragraphs = [
    `사주로 보면 ${m}의 ${GLOSS.dayMaster}은 ${dmName(a)}, ${pn}의 일간은 ${dmName(b, '이에요', '예요')}. 달달사주는 카드마다 ${GLOSS.elements} 가운데 하나를 대응시켜, 그 오행이 두 사람의 일간과 각각 어떤 관계인지 살폈어요.`,
  ];
  // 생·극의 뜻은 관계마다 처음 한 번만
  const seen = new Set<Relation>();
  const rel = (r: Relation) => {
    const s = relationPhrase(r, !seen.has(r));
    seen.add(r);
    return s;
  };
  for (const p of placed) {
    const [xa, xb] = [relationTo(a.dayMaster.element, p.element), relationTo(b.dayMaster.element, p.element)];
    if (p.position.key === 'me') paragraphs.push(`${atPosition(p)} ${m}의 ${rel(xa)}이에요.`);
    else if (p.position.key === 'partner') paragraphs.push(`${atPosition(p)} ${pn}의 ${rel(xb)}이에요.`);
    else {
      const ta = rel(xa);
      const tb = rel(xb);
      paragraphs.push(`${atPosition(p)} ${m}에게는 ${ta}, ${pn}에게는 ${tb}이에요.`);
    }
  }
  paragraphs.push(pairLine(me, partner));
  // 마지막 카드와 두 사람의 용신
  const last = placed.at(-1)!;
  const [ra, rb] = [yongsinRel(last.element, a.yongsin.yongsin), yongsinRel(last.element, b.yongsin.yongsin)];
  const align = (r: YongsinRel) => r === 'same' || r === 'feed';
  const closing =
    align(ra) && align(rb)
      ? '두 사람 모두 이 카드의 조언을 적극적으로 함께 실천하기 좋아요.'
      : ra === 'press' || rb === 'press'
        ? '한 사람에게는 속도를 늦추라는 뜻으로 읽으니, 서로의 속도를 맞춰 가며 조언을 실천해 보세요.'
        : '두 사람의 속도에 맞춰 카드의 조언을 함께 실천하세요.';
  const lastLine =
    ra === rb
      ? `마지막 '${last.position.label}' 자리의 ${cardIs(last)} 두 사람 모두에게 ${yongsinWord(ra, true)}이에요.`
      : `마지막 '${last.position.label}' 자리의 ${cardIs(last)} ${m}에게는 ${yongsinWord(ra, true)}, ${pn}에게는 ${yongsinWord(rb, false)}이에요.`;
  paragraphs.push(`${lastLine} ${closing}`);
  paragraphs.push(ELEMENT_NOTE_PLAIN);
  // 두 일간의 관계 — 궁합 계산과 같은 근거 문장은 basis 에
  const stem = calculateCompatibility(a, b).factors.find((f) => f.key.startsWith('stem_'));
  const basis = `${me.name} 일간 ${dmTerm(a)}·용신 ${hanja(a.yongsin.yongsin)} · ${partner.name} 일간 ${dmTerm(b)}·용신 ${hanja(b.yongsin.yongsin)} · 카드 원소 ${cardEls(placed)}${stem ? ` · ${stem.label}` : ''} — ${ELEMENT_NOTE}`;
  const help = placed.filter((p) => helps(relationTo(a.dayMaster.element, p.element)) && helps(relationTo(b.dayMaster.element, p.element))).length;
  const summary = help > 0 ? `${placed.length}장 가운데 ${help}장이 두 사람 모두에게 힘이 되는 카드예요` : '두 사람이 서로 다른 쪽에서 힘을 얻는 카드들이에요';
  return { summary, paragraphs, basis };
}

// ── 총평 ─────────────────────────────────────────────────

/** 메이저·마이너 아르카나 — 화면에서 처음 나오는 자리라 뜻을 붙인다 */
const MAJOR_TERM = '메이저 아르카나(78장 가운데 인생의 큰 주제를 다루는 22장)';

function overviewParagraph(placed: TarotPlacedCardDto[], seed: string): string {
  const majors = placed.filter((p) => p.arcana === 'major');
  const reversed = placed.filter((p) => p.orientation === 'reversed').length;
  const parts: string[] = [];
  if (placed.length === 1) {
    const p = placed[0]!;
    parts.push(`${p.nameKo}${REV(p.orientation)} 한 장이 오늘의 메시지예요. ${p.meaning}.`);
  } else if (majors.length === 0) {
    parts.push(
      pick(
        [
          `${placed.length}장 모두 마이너 아르카나(일상의 구체적인 일을 다루는 56장)예요. 큰 전환보다는 지금 고르는 선택과 생활 습관이 결과를 좌우하는 때로 읽어요.`,
          '인생의 큰 주제를 다루는 메이저 아르카나 없이, 마이너 아르카나(일상의 구체적인 일을 다루는 56장)로만 펼쳐졌어요. 생활 속 작은 결정들이 이 고민을 푸는 데 중요하다는 뜻으로 읽어요.',
        ],
        seed,
      ),
    );
  } else if (majors.length === 1) {
    parts.push(`${MAJOR_TERM}인 ${cj(majors[0]!.nameKo, '이', '가')} ${majors[0]!.position.label} 자리에 나왔어요. 메이저 아르카나가 놓인 자리는 지금 고민에서 가장 비중이 큰 부분으로 봅니다.`);
  } else {
    parts.push(`${MAJOR_TERM}가 ${majors.length}장 나왔어요. 이 고민이 지금 마음에서 큰 비중을 차지하고 있다고 읽어요.`);
  }
  if (placed.length > 1) {
    if (reversed === 0) parts.push('모두 정방향이라 카드의 뜻이 그대로 드러나요.');
    else if (reversed * 2 > placed.length)
      parts.push(`역방향 카드가 ${reversed}장으로 절반을 넘어요. 일의 결과가 바로 드러나기보다 시간이 걸리는 흐름이라, 서두르기보다 생각을 정리할 시간부터 갖는 편이 좋아요.`);
    // 같은 슈트가 두 장 이상이면 그 슈트의 전통 원소·주제를 짚는다(오행 연결은 사주 섹션에서만)
    const counts = new Map<TarotSuit, number>();
    for (const p of placed) if (p.suit) counts.set(p.suit, (counts.get(p.suit) ?? 0) + 1);
    const top = [...counts].sort((a, b) => b[1] - a[1])[0];
    // 열 장 펼침에서는 같은 슈트 두 장이 거의 언제나 나오므로 세 장부터 짚는다
    if (top && top[1] >= (placed.length >= 10 ? 3 : 2)) {
      const s = SUIT_THEME[top[0]];
      parts.push(`${cj(s.name, '이', '가')} ${top[1]}장이에요. ${cj(s.name, '은', '는')} ${s.element}의 원소에 해당하는 슈트(마이너 아르카나를 이루는 네 무리)로 ${josa(s.theme, '을', '를')} 다루기 때문에, 이번 고민에서는 이 부분이 중요한 쟁점입니다.`);
    }
  }
  return parts.join(' ');
}

/** 양자택일 총평 — 두 선택지를 같은 무게로 나란히 놓고, 어느 쪽도 정답으로 고르지 않는다 */
function choiceOverview(placed: TarotPlacedCardDto[], options: { a: string; b: string }): string {
  const [now, a, b] = placed as [TarotPlacedCardDto, TarotPlacedCardDto, TarotPlacedCardDto];
  return [
    // 카드의 한 줄 풀이는 바로 아래 '지금의 나' 자리 풀이(무료)에 나오므로 총평에서 되풀이하지 않는다
    `${now.position.label} 자리에는 ${cj(now.nameKo, '이', '가')} 놓였어요.`,
    `A(${options.a}) 쪽에는 ${a.nameKo}${REV(a.orientation)}, B(${options.b}) 쪽에는 ${b.nameKo}${REV(b.orientation)} 카드가 나왔어요.`,
    '어느 쪽이 정답이라기보다, 두 길에서 각각 무엇을 기대하고 무엇을 챙기면 좋을지 보여 주는 카드로 읽어요.',
  ].join(' ');
}

function headlineOf(placed: TarotPlacedCardDto[], spread?: TarotSpread): string {
  // 양자택일은 선택지 카드가 한 줄을 차지하지 않도록 '지금의 나' 카드로
  if (spread === 'choice') return placed[0]!.meaning;
  const center = placed.find((p) => p.arcana === 'major') ?? placed.at(-1)!;
  return center.meaning;
}

// ── 카드끼리 이어지는 이야기(규칙 기반) ───────────────────

/**
 * 이야기 틀 문장 — 펼침마다 읽는 순서가 다르다. 토큰은 자리 key(카드 이름)와 자리 key + 'Kw'(그 카드의 첫 키워드)이고,
 * 조사 토큰 규칙은 content/frameTypes.ts 와 같다. 자리 풀이에 쓰는 문장(카드 문안, 조각의 block·past·wish·bond, 자리 틀)은 다시 쓰지 않는다.
 * 켈틱 크로스는 시간 흐름 → 마음 안쪽 → 나의 태도와 주변에서 흐름의 방향으로, 세 문단이다.
 */
const STORY_FRAMES: Partial<Record<TarotSpread, string[]>> = {
  celtic: [
    '시간 순서로 먼저 이으면, 지나가는 것 자리의 {past}, 지금 상황 자리의 {present}, 다가오는 것 자리의 {near} 순서예요. 「{pastKw}」의 카드가 물러나는 자리에 있고 지금은 「{presentKw}」의 카드가 중심에 있으며, 그 뒤로 「{nearKw}」의 카드가 이어지는 구성으로 읽어요. 이 흐름 위에 가로막는 것 자리의 {cross}{cross:이} 놓여, 「{crossKw}」{crossKw:을} 어떻게 다룰지가 과제로 남아 있어요.',
    '마음 안쪽을 보는 세 자리에는 {root}, {goal}, {hopes}{hopes:이} 놓였어요. 바탕 자리에는 「{rootKw}」의 카드가, 바라는 것 자리에는 「{goalKw}」의 카드가, 바람과 걱정 자리에는 「{hopesKw}」의 카드가 놓인 구성이에요. 세 자리의 내용이 한 방향으로 이어지는지 서로 어긋나는지를 살펴보면, 이 고민에서 무엇을 가장 바라는지 정리하기 쉬워요.',
    '나의 태도 자리의 {attitude}{attitude:은} 「{attitudeKw}」{attitudeKw:을}, 주변 자리의 {surroundings}{surroundings:은} 「{surroundingsKw}」{surroundingsKw:을} 보여 줘요. 이 두 자리가 지금처럼 이어지면, 일은 흐름의 방향 자리의 {outcome}{outcome:이} 가리키는 「{outcomeKw}」 쪽에 가까워져요. 열 자리 가운데 내가 직접 바꿀 수 있는 것은 나의 태도이므로, 그 자리의 풀이를 먼저 다시 읽어 보세요. 흐름의 방향 자리의 카드는 정해진 결과가 아니라 지금 그대로 갈 때 이어지기 쉬운 방향이에요.',
  ],
  three: [
    '세 장을 순서대로 이으면, 지금 상황 자리의 {situation}{situation:이} 가리키는 「{situationKw}」에서 시작해 흐름 자리의 {flow}{flow:이} 가리키는 「{flowKw}」 쪽으로 이어지는 구성이에요. 조언 자리의 {advice}{advice:은} 그 사이에서 내가 다룰 수 있는 부분으로 「{adviceKw}」{adviceKw:을} 짚어요.',
    '세 자리 가운데 지금 바로 정할 수 있는 것은 조언 자리의 내용이에요. 흐름 자리의 카드는 정해진 결과가 아니라 지금 기울어 있는 방향이므로, 조언 자리의 내용을 실천한 뒤에 흐름이 달라지는지 지켜보세요.',
  ],
  feelings5: [
    '다섯 장을 이으면, 나의 마음 자리의 {me}{me:은} 「{meKw}」{meKw:을} 가리키고, 상대 쪽의 두 자리에 놓인 {outer}{outer:과} {inner}{inner:은} 각각 「{outerKw}」{outerKw:과} 「{innerKw}」{innerKw:을} 가리켜요. 둘 사이의 흐름 자리의 {between}{between:은} 지금 두 사람 사이에 「{betweenKw}」{betweenKw:이} 있다고 말해요.',
    '도움이 되는 것 자리의 {help}{help:은} 이 흐름 안에서 내가 살필 것으로 「{helpKw}」{helpKw:을} 짚어요. 상대 쪽 자리의 카드는 상대의 마음을 확정하는 것이 아니라 가능성을 보여 주는 것이므로, 실제로 오가는 말과 행동을 함께 놓고 읽어 주세요.',
  ],
  // 재회는 키워드 대신 핵심 조각을 쓴다 — 키워드 가운데 '고백'처럼 이 펼침에서 권유나 예고로 읽힐 낱말이 있다
  reunion5: [
    '다섯 장을 이으면, 멀어진 이유 자리의 {why}{why:은} 그 무렵의 내 상태로 「{whyCore}」{whyCore:을}, 지금 나의 마음 자리의 {me}{me:은} 남아 있는 마음으로 「{meCore}」{meCore:을} 가리켜요. 상대 쪽 흐름 자리에는 {them}{them:이}, 앞으로의 흐름 자리에는 {ahead}{ahead:이} 놓여 각각 「{themCore}」{themCore:과} 「{aheadCore}」{aheadCore:을} 보여 줘요.',
    '나에게 필요한 것 자리의 {need}{need:은} 관계의 방향과 상관없이 내가 돌볼 것으로 「{needCore}」{needCore:을} 짚어요. 카드는 다시 만난다거나 끝났다고 정해 주지 않으므로, 앞으로의 흐름 자리는 지금 상태가 이어질 때의 방향으로만 읽어 주세요.',
  ],
  compat: [
    '다섯 장은 두 사람의 마음에서 시작해 함께 할 일로 이어져요. 나의 마음 자리의 {me}{me:과} 상대의 마음 자리의 {partner}{partner:은} 두 사람이 이 관계에서 각자 마음에 둔 것을 보여 줘요. 서로 끌리는 점 자리의 {bond}{bond:은} 두 사람을 잇는 것으로 「{bondKw}」{bondKw:을}, 조율할 점 자리의 {friction}{friction:은} 맞춰 갈 것으로 「{frictionKw}」{frictionKw:을} 가리켜요.',
    '함께 챙길 것 자리의 {together}{together:은} 앞의 네 자리를 받아 두 사람이 같이 다룰 것으로 「{togetherKw}」{togetherKw:을} 짚어요. 끌리는 점과 조율할 점은 어느 한 사람의 몫이 아니므로, 이 자리의 풀이는 두 사람이 같이 읽어 보세요.',
  ],
};
/** 양자택일 — 두 선택지를 같은 문장 틀에 나란히 놓고, 어느 쪽도 정답으로 고르지 않는다 */
const STORY_CHOICE = [
  '지금의 나 자리의 {now}{now:은} 지금 고민하는 마음에 「{nowKw}」{nowKw:이} 있다고 보여 줘요.',
  'A({optA}) 쪽에 놓인 {optionA}{optionA:은} 「{optionAKw}」{optionAKw:을}, B({optB}) 쪽에 놓인 {optionB}{optionB:은} 「{optionBKw}」{optionBKw:을} 가리켜요.',
  '두 카드는 어느 길이 맞다고 정해 주지 않아요. 각 길에서 기대할 수 있는 것과 챙겨야 할 것을 나란히 놓고, 지금의 나에게 더 중요한 기준이 무엇인지부터 정하세요.',
];
/** 자리 구성이 틀과 맞지 않을 때(저장된 카드가 모자란 옛 리딩 등) 쓰는 마지막 문단 */
const STORY_FALLBACK_CLOSING = '카드가 보여 주는 것은 정해진 결과가 아니라 지금 기울어 있는 방향이에요. 마음에 걸리는 자리의 풀이부터 다시 읽어 보세요.';

/** 사용자가 적은 질문 — 해석하지 않고 이야기 첫 문장에 그대로 인용한다(조사를 붙이지 않는 틀) */
function questionLead(question: string | null | undefined): string {
  const q = (question ?? '').replace(/\s+/g, ' ').trim();
  return q ? `적어 주신 질문 「${q}」에 대한 카드로 이어 읽어요. ` : '';
}

/** 규칙 기반 '카드끼리 이어지는 이야기' — 카드 이름, 첫 키워드, 자리 이름으로 엮는다(자리 구성이 틀과 맞지 않을 때만 핵심 조각을 나열한다) */
function ruleStory(spread: TarotSpread, placed: TarotPlacedCardDto[], options: { a: string; b: string } | null, question: string | null | undefined, lens: TarotFocus | null = null): string[] {
  const vars: Record<string, string> = {};
  for (const p of placed) {
    vars[p.position.key] = p.nameKo;
    vars[`${p.position.key}Core`] = facetOf(p.id, p.orientation).core;
    // 이야기 틀 문장은 카드의 첫 키워드로 엮는다 — 핵심 조각은 자리 풀이와 견주기에 이미 인용되어 같은 인용이 세 번 네 번 되풀이되지 않게
    vars[`${p.position.key}Kw`] = p.keywords[0] ?? p.nameKo;
  }
  const complete = TAROT_SPREADS[spread].positions.every((pos) => Object.hasOwn(vars, pos.key));
  const frames = spread === 'choice' ? (options ? STORY_CHOICE : undefined) : STORY_FRAMES[spread];
  const paragraphs =
    frames && complete
      ? frames.map((frame) => fill(frame, options ? { ...vars, optA: options.a, optB: options.b } : vars))
      : [`${placed.length}장을 자리 순서대로 이으면, ${placed.map((p) => `${p.position.label} 자리의 ${p.nameKo}(「${vars[`${p.position.key}Core`]}」)`).join(', ')} 순서예요.`, STORY_FALLBACK_CLOSING];
  // 켈틱 크로스의 고민 분야 — 마음 안쪽의 세 자리를 그 분야에서 어떻게 읽을지 한 문장을 둘째 문단 끝에 덧붙인다
  if (spread === 'celtic' && lens && frames && complete && paragraphs.length > 1) paragraphs[1] += ` ${CELTIC_STORY_LENS[lens]}`;
  paragraphs[0] = `${questionLead(question)}${paragraphs[0]}`;
  return paragraphs;
}

// ── 리딩 조립 ─────────────────────────────────────────────

export interface BuiltReading {
  cards: TarotPlacedCardDto[];
  headline: string;
  sections: ReadingSection[];
  basis: string | null;
  /** 예·아니오 기울기 (다른 펼침 방식은 null) */
  lean: TarotYesNoLean | null;
  /** AI 이야기의 입력에 더할 규칙 기반 자료 — 화면 응답에는 싣지 않는다. 오늘의 카드와 예·아니오는 빈 값이다 */
  aiMaterial: TarotAiMaterial;
}

export interface TarotAiMaterial {
  /** 켈틱 크로스의 고민 분야 이름('연애', '일·진로' …). 고르지 않았거나 다른 펼침이면 null */
  focusLabel: string | null;
  /** 자리별 카드의 자리 성격과 핵심 조각 */
  cards: { position: string; role: PositionRole; core: string }[];
  /** 자리끼리 견준 결과 */
  links: LinkVerdict[];
}

const lockFactCard = (p: TarotPlacedCardDto): LockFactCard => ({ positionLabel: p.position.label, nameKo: p.nameKo, orientation: p.orientation, arcana: p.arcana, suit: p.suit, element: p.element });

export function buildTarotReading(input: {
  id: string;
  spread: TarotSpread;
  topic: TarotTopic | null;
  drawn: DrawnCard[];
  chart: SajuChart | null;
  unlocked: boolean;
  aiParagraphs?: string[] | null;
  /** 양자택일 선택지 */
  options?: { a: string; b: string } | null;
  /** 궁합 타로 — 나와 상대 (둘 다 있을 때만 두 사람 근거) */
  people?: { me: TarotPerson; partner: TarotPerson } | null;
  /** 사주 주인의 이름 — 사주 문장에서 "서윤님에게"처럼 부른다(없으면 '나') */
  name?: string | null;
  /** 켈틱 크로스의 고민 분야 — 없으면(옛 리딩 포함) 전체 흐름으로 읽는다. 다른 펼침에서는 쓰지 않는다 */
  focus?: TarotFocus | null;
  /** 사용자가 적은 질문 — 규칙 기반 이야기의 첫 문장에 인용만 한다 */
  question?: string | null;
}): BuiltReading {
  const def = TAROT_SPREADS[input.spread];
  const productId = def.productId ?? '';
  const options = input.spread === 'choice' ? (input.options ?? null) : null;
  const lens = input.spread === 'celtic' ? (input.focus ?? null) : null;
  /** 켈틱 크로스에서 연애·일·돈을 골랐으면 카드의 한 줄 풀이도 그 문안에서 가져온다 */
  const lensLine = lensField(lens);
  // 저장된 카드가 자리 수보다 많으면(있을 수 없지만) 자리 수만큼만 읽는다
  const placed: TarotPlacedCardDto[] = input.drawn.slice(0, def.positions.length).map((d, i) => {
    const pos = def.positions[i]!;
    const o: TarotOrientationContent = DECK[d.index]![d.orientation];
    // 양자택일 — 자리 힌트에 사용자가 적은 선택지를 넣는다
    const hint = options && pos.key === 'optionA' ? `${options.a} 쪽의 흐름` : options && pos.key === 'optionB' ? `${options.b} 쪽의 흐름` : pos.hint;
    const dto = cardDto(d);
    // 재회 — 카드의 요약이 누군가에게 연락하거나 마음을 표현하라는 내용이면 전체 흐름 문안의 첫 문장으로 바꾼다(총평의 한 줄에도 쓰인다)
    // 연애 고민(연애 3장·속마음 5장·켈틱의 연애 분야)도 요약이 누군가에게 먼저 연락하라는 내용이면 같은 방식으로 바꾼다
    const loveContext = input.topic === 'love' || input.topic === 'feelings' || lens === 'love';
    const avoidMeaning = input.spread === 'reunion5' ? CONTACT_ADVICE.test(dto.meaning) : loveContext && LOVE_CONTACT_ADVICE.test(dto.meaning);
    const meaning = avoidMeaning ? firstSentence(o.general).replace(/\.$/, '') : dto.meaning;
    return { ...dto, meaning, position: { key: pos.key, label: pos.label, hint }, line: firstSentence(o[lineField(input.spread, input.topic, pos.key, lensLine, o)]) };
  });
  const noAiMaterial: TarotAiMaterial = { focusLabel: null, cards: [], links: [] };
  const saju =
    input.spread === 'compat' && input.people ? compatSajuLines(input.people.me, input.people.partner, placed) : input.chart ? sajuLines(input.chart, placed, input.spread, input.name) : null;
  /** 사주 섹션 — 결론(summary)·본문(용어는 처음 나올 때 뜻을 붙여서), 글자별 근거는 basis('사주로 보면')에 */
  const sajuSection = (title: string): ReadingSection => ({ key: 'saju', title, summary: saju!.summary, paragraphs: saju!.paragraphs, basis: saju!.basis });

  // 예·아니오 — 전부 무료. 기울기는 카드·방향별 표(yesno.ts)로
  if (input.spread === 'yesno') {
    const p = placed[0]!;
    const o = DECK[p.index]![p.orientation];
    const lean = leanOf(input.drawn[0]!);
    const who = `${p.orientation === 'reversed' ? '역방향으로 나온 ' : ''}${cj(p.nameKo, '은', '는')} 「${p.keywords[0]}」의 카드라`;
    /** 카드별 기울기 표는 전통 뜻을 바탕으로 서비스가 나눈 것 — 한 번 밝힌다 */
    const own = '카드별 예·아니오 기울기는 전통 의미를 바탕으로 달달사주가 정한 기준입니다.';
    const leanText: Record<TarotYesNoLean, string> = {
      yes: `${who}, 이 질문에서는 '예' 쪽으로 기울어 있어요. 정해진 답이라기보다 지금 상황이 그쪽에 가깝다는 뜻이에요. ${own}`,
      maybe: `${who}, 지금은 어느 한쪽으로 정해지지 않은 조건부 흐름이에요. 아래 조건을 챙길수록 바라는 쪽으로 가기 쉬워요. ${own}`,
      no: `${who}, 지금은 '아니오' 쪽으로 기울어 있어요. 안 된다는 뜻이라기보다, 서두르기 전에 한 번 더 살펴보라는 뜻으로 읽어요. ${own}`,
    };
    const sections: ReadingSection[] = [
      { key: 'lean', title: '카드의 기울기', summary: YES_NO_LABEL[lean], keywords: p.keywords, paragraphs: [leanText[lean], `${lean === 'maybe' ? '조건' : '지금 해 볼 수 있는 한 가지'} — ${o.advice}`] },
      { key: 'card', title: `${p.nameKo}${REV(p.orientation)}`, summary: p.meaning, keywords: p.keywords, paragraphs: [o.general] },
    ];
    if (saju) sections.push(sajuSection('사주로 본 이 카드'));
    return { cards: placed, headline: p.meaning, sections, basis: saju?.basis ?? null, lean, aiMaterial: noAiMaterial };
  }

  // 오늘의 카드 — 전부 무료
  if (input.spread === 'daily') {
    const p = placed[0]!;
    const o = DECK[p.index]![p.orientation];
    const sections: ReadingSection[] = [
      { key: 'today', title: `${p.nameKo}${REV(p.orientation)}`, summary: p.meaning, keywords: p.keywords, paragraphs: [o.general, o.advice] },
    ];
    if (saju) sections.push(sajuSection('사주로 본 오늘의 카드'));
    return { cards: placed, headline: p.meaning, sections, basis: saju?.basis ?? null, lean: null, aiMaterial: noAiMaterial };
  }

  const seed = input.id;
  const headline = headlineOf(placed, input.spread);
  const overview =
    options && placed.length === 3
      ? choiceOverview(placed, options)
      : input.spread === 'compat' && input.people
        ? `${input.people.me.name}님과 ${input.people.partner.name}님 사이를 다섯 장으로 펼쳤어요. ${overviewParagraph(placed, seed)}`
        : overviewParagraph(placed, seed);
  const sections: ReadingSection[] = [{ key: 'overview', title: '총평', summary: headline, paragraphs: [overview] }];

  const isLocked = !input.unlocked;
  const factCards = placed.map(lockFactCard);

  // 자리별 풀이 — 앞쪽 freeCards 장은 무료. 문단은 자리 틀 문장 + 카드 조각 + 주제 문장으로 조립한다(compose.ts)
  const aiCards: TarotAiMaterial['cards'] = [];
  placed.forEach((p, i) => {
    const frame = frameOf(input.spread, p.position.key);
    if (!frame) throw new Error(`자리 틀 문장이 없는 자리: ${input.spread}/${p.position.key}`);
    const c = DECK[p.index]!;
    const paragraphs = positionParagraphs({ spread: input.spread, topic: input.topic, posKey: p.position.key, card: c, orientation: p.orientation, lens, seed });
    aiCards.push({ position: p.position.label, role: frame.role, core: facetOf(p.id, p.orientation).core });
    // 요약은 그 자리가 무엇을 보는지와 카드 이름만 말한다 — 카드의 한 줄 풀이(p.line)는 주제 문안이라 걸림돌·바탕 같은 자리의 뜻과 어긋나고,
    // 잠긴 응답에도 요약이 그대로 나가므로 카드의 뜻이나 유료 조각을 넣지 않는다. 한 줄 풀이는 카드 목록(cards[].line)에 그대로 있다
    const section: ReadingSection = { key: `pos-${p.position.key}`, title: `${p.position.label} · ${p.nameKo}${REV(p.orientation)}`, summary: fill(frame.summary, { card: p.nameKo }), keywords: p.keywords, paragraphs };
    const locked = isLocked && i >= def.freeCards;
    sections.push(lock(section, locked, productId, locked ? { fact: tarotPositionFact(factCards[i]!, factCards) } : undefined));
  });

  // 자리끼리 견주어 읽기 — 두 자리의 카드를 나란히 놓고 읽는다(양자택일에는 없다). AI 이야기가 story 를 덮어써도 남도록 따로 둔다
  const links = linkParagraphs(input.spread, placed, lens);
  if (links.paragraphs.length > 0) {
    sections.push(
      lock(
        { key: 'links', title: '자리끼리 견주어 읽기', summary: '두 자리에 놓인 카드를 나란히 놓고 읽어요', paragraphs: links.paragraphs },
        isLocked,
        productId,
        isLocked ? { fact: tarotLinksFact(linkDefsOf(input.spread).map((l) => l.title)) } : undefined,
      ),
    );
  }

  // 카드끼리 이어지는 이야기 (AI 가 있으면 AI 문단)
  const story = input.aiParagraphs && input.aiParagraphs.length > 0 ? input.aiParagraphs : ruleStory(input.spread, placed, options, input.question, lens);
  sections.push(
    lock({ key: 'story', title: '카드끼리 이어지는 이야기', summary: '자리마다 놓인 카드가 어떻게 이어지는지 읽어요', paragraphs: story }, isLocked, productId, isLocked ? { fact: tarotStoryFact(factCards) } : undefined),
  );

  // 행동 — 양자택일은 지금의 나 + 두 선택지에서 하나씩 같은 무게로. 그 밖에는 행동 두 줄(자리 풀이에 쓰지 않은 문장)과 다시 살펴볼 신호 한 줄
  const advice = (p: TarotPlacedCardDto) => DECK[p.index]![p.orientation].advice;
  const plan = actionPlanOf(input.spread);
  const labelOf = (key: string) => placed.find((p) => p.position.key === key)?.position.label;
  if (input.spread === 'choice' && placed.length === 3) {
    const actions = [advice(placed[0]!), `A를 고른다면 — ${advice(placed[1]!)}`, `B를 고른다면 — ${advice(placed[2]!)}`];
    const fact = isLocked ? tarotActionsFact(placed.map((p) => p.position.label), null) : undefined;
    sections.push(lock({ key: 'actions', title: '지금 해 볼 수 있는 행동', summary: '카드의 뜻에 맞춰 해 볼 수 있는 일', paragraphs: actions }, isLocked, productId, isLocked ? { fact } : undefined));
  } else {
    const actions = actionParagraphs(input.spread, input.topic, placed, lens);
    const fact = isLocked
      ? tarotActionsFact(
          (plan?.sources ?? []).map((s) => labelOf(s.pos)).filter((l): l is string => !!l),
          plan ? (labelOf(plan.signalFrom) ?? null) : null,
        )
      : undefined;
    sections.push(lock({ key: 'actions', title: '지금 해 볼 수 있는 행동', summary: '카드의 뜻에 맞춰 해 볼 일과 다시 살펴볼 신호', paragraphs: actions }, isLocked, productId, isLocked ? { fact } : undefined));
  }

  if (saju) {
    // 잠겨 있으면 용어 근거(basis)와 본문을 보내지 않는다(lock) — 일간의 오행과 같은 오행 카드의 장 수만 사실 한 줄로
    const chart = input.chart;
    const sajuFact = !isLocked
      ? undefined
      : input.spread === 'compat' && input.people
        ? // 두 사람의 일간 오행과 그 오행에 대응하는 카드의 장 수 — 이야기 섹션의 사실 한 줄(정·역방향 장 수)과 같은 문장이 되지 않게 따로 만든다
          tarotCompatSajuFact({
            meName: input.people.me.name,
            partnerName: input.people.partner.name,
            meElementKo: EL_KO[input.people.me.chart.dayMaster.element],
            partnerElementKo: EL_KO[input.people.partner.chart.dayMaster.element],
            meCount: placed.filter((p) => p.element === input.people!.me.chart.dayMaster.element).length,
            partnerCount: placed.filter((p) => p.element === input.people!.partner.chart.dayMaster.element).length,
            total: placed.length,
          })
        : chart
          ? tarotSajuFact({
              name: whoOf(input.name).named ? (input.name ?? '').trim() : null,
              dayElementKo: EL_KO[chart.dayMaster.element],
              sameElementCount: placed.filter((p) => p.element === chart.dayMaster.element).length,
              total: placed.length,
            })
          : undefined;
    // 열린 요약(힘이 되는 카드의 장 수)은 유료 풀이의 결론이므로, 잠긴 응답에는 무엇을 읽는 섹션인지만 적는다
    const sajuOpen = sajuSection('사주로 본 근거');
    const sajuLockedSummary = input.spread === 'compat' && input.people ? '뽑은 카드를 두 사람의 사주 오행과 견주어 읽어요' : '뽑은 카드를 내 사주의 오행과 견주어 읽어요';
    sections.push(lock(isLocked ? { ...sajuOpen, summary: sajuLockedSummary } : sajuOpen, isLocked, productId, isLocked ? { fact: sajuFact } : undefined));
  }

  // AI 입력 자료는 열린 리딩에서만 채운다 — 잠긴 리딩의 결과물에는 유료 조각(core, 견준 결과)을 어디에도 싣지 않는다
  const aiMaterial: TarotAiMaterial = isLocked ? noAiMaterial : { focusLabel: lens ? TAROT_TOPICS[lens].label : null, cards: aiCards, links: links.verdicts };
  return { cards: placed, headline, sections, basis: saju?.basis ?? null, lean: null, aiMaterial };
}
