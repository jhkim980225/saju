/**
 * 유료 타로 펼침의 조립 — 자리 틀 문장(positions.*) + 카드별 조각(facets/) + 주제 문장(lens) + 견주기 문단(links.*).
 *
 * 자리 풀이는 문단 두세 개다.
 * - 첫 문단: 자리가 묻는 것 + 카드 이름과 핵심 조각(core)을 끼운 문장 + (역방향이면) 한 문장.
 *   켈틱 크로스에서 고민 분야를 골랐으면 끼워 읽는 문장도 그 분야의 것(CELTIC_LENS_READ)을 쓴다
 * - 둘째 문단: 자리 성격(role)에 맞는 재료. 걸림돌 자리는 block, 지나온 자리는 past, 바람 자리는 wish 조각을 쓰고
 *   오늘의 카드와 같은 general·advice 문안은 지금 자리(주제 문안이 없을 때)와 나의 태도 자리에만 온전히 쓴다.
 *   앞날 자리는 주제 문안이 없으면 general 의 첫 문장(그림 설명과 오늘 할 일 조언을 뺀 상태 설명)과 block 조각을 이음 문장으로 잇는다
 * - 셋째 문단: 켈틱 크로스의 고민 분야나 3장 펼침의 주제에 맞춘 한 문장(있을 때만)
 *
 * 재회 5장은 헤어진 상대에게 연락하거나 다시 만나기를 권하지 않는다 — 연애 문안(love)을 쓰지 않고,
 * 카드의 조언·속마음 문안 가운데 누군가에게 연락하라는 문장은 걸러 낸다(CONTACT_ADVICE).
 *
 * 견주기 판정(LinkKind)은 두 카드의 예·아니오 기울기만으로 나눈 달달사주 기준이다.
 * 이 파일은 reading.ts 를 가져오지 않는다(reading.ts 가 이 파일을 쓴다).
 */
import { TAROT_FOCUS_KEYS, type TarotFocus, type TarotPlacedCardDto, type TarotSpread, type TarotTopic, type TarotYesNoLean } from '@saju/shared';
import { josa, pick } from '../interpretation/reading.js';
import {
  CELTIC_ACTIONS,
  CELTIC_FRAMES,
  CELTIC_LENS,
  CELTIC_LENS_READ,
  CELTIC_LINKS,
  CELTIC_LINK_LENS,
  CELTIC_SIGNAL_LENS,
  DECK,
  LINK_BASIS_NOTE,
  LINK_BOTH_MAJOR,
  LINK_BOTH_REVERSED,
  LINK_SAME_SUIT,
  SPREAD_ACTIONS,
  SPREAD_FRAMES,
  SPREAD_LINKS,
  THREE_LENS,
  facetOf,
  type ActionPlan,
  type LinkDef,
  type LinkKind,
  type PositionFrame,
  type PositionFrameTable,
  type TarotCardContent,
  type TarotOrientation,
} from './content/index.js';

// ── 조사·문장 도우미 ─────────────────────────────────────

/** 숫자로 끝나는 말의 받침 — 0 영, 1 일, 3 삼, 6 육, 7 칠, 8 팔 */
export const DIGIT_HAS_BATCHIM = [true, true, false, true, false, false, true, true, true, false];

/** 카드 이름 뒤 조사 — "완드 2는", "컵 10은" */
export function cj(name: string, withBatchim: string, without: string) {
  const last = name.at(-1)!;
  if (/\d/.test(last)) return name + (DIGIT_HAS_BATCHIM[Number(last)] ? withBatchim : without);
  return josa(name, withBatchim, without);
}

/** 조사만 — "「…것」을" */
export const particle = (word: string, withBatchim: string, without: string) => cj(word, withBatchim, without).slice(word.length);

/** 문단의 첫 문장 */
export const firstSentence = (t: string) => t.match(/^.+?[요다]\.(?=\s|$)/)?.[0] ?? t;

/** 토큰에 쓸 수 있는 조사 네 쌍 — 쌍의 어느 쪽을 적어도 같다 */
const JOSA_PAIRS: Record<string, readonly [string, string]> = {
  은: ['은', '는'],
  는: ['은', '는'],
  이: ['이', '가'],
  가: ['이', '가'],
  을: ['을', '를'],
  를: ['을', '를'],
  과: ['과', '와'],
  와: ['과', '와'],
};
const TOKEN = /\{([A-Za-z]+)(?::([^{}]*))?\}/g;

/**
 * 틀 문장의 토큰을 채운다. `{name}` 은 값으로, `{name:조사}` 는 값의 받침에 맞춘 조사만으로 바꾼다.
 * 모르는 변수·조사가 있거나 틀 문장에 짝이 맞지 않는 중괄호가 있으면 오류를 던진다(덜 채워진 문장이 화면에 나가지 않게).
 * 값 안의 글자는 다시 훑지 않는다.
 */
export function fill(template: string, vars: Record<string, string>): string {
  if (/[{}]/.test(template.replace(TOKEN, ''))) throw new Error(`틀 문장의 토큰 모양이 잘못됨: ${template}`);
  return template.replace(TOKEN, (_all, name: string, j: string | undefined) => {
    if (!Object.hasOwn(vars, name)) throw new Error(`틀 문장에 알 수 없는 변수: {${name}} — ${template}`);
    const value = vars[name]!;
    if (j === undefined) return value;
    const pair = JOSA_PAIRS[j];
    if (!pair) throw new Error(`틀 문장에 쓸 수 없는 조사: {${name}:${j}} — ${template}`);
    return particle(value, pair[0], pair[1]);
  });
}

// ── 주제·자리별 문안 선택 ─────────────────────────────────

export type Field = 'general' | 'love' | 'feelings' | 'career' | 'money' | 'advice';

/** 주제별로 쓰는 카드 문안 칸 */
export const TOPIC_FIELD: Record<TarotTopic, Field> = {
  love: 'love',
  feelings: 'love',
  reunion: 'love',
  career: 'career',
  money: 'money',
  relation: 'general',
  self: 'general',
  yesno: 'general',
  choice: 'general',
  compat: 'love',
  celtic: 'general',
};

/** 켈틱 크로스의 고민 분야 가운데 카드에 전용 문안 칸이 있는 것 — 관계·나는 전체 흐름(general) 문안을 쓴다 */
export function lensField(lens: TarotFocus | null | undefined): 'love' | 'career' | 'money' | null {
  return lens === 'love' || lens === 'career' || lens === 'money' ? lens : null;
}

/** 지금·앞날 자리의 둘째 문단에 쓰는 문안 칸 */
function topicFieldOf(spread: TarotSpread, topic: TarotTopic | null, lens: TarotFocus | null): Field {
  if (spread === 'celtic') return lensField(lens) ?? 'general';
  return topic ? TOPIC_FIELD[topic] : 'general';
}

/** 상대가 지금 있는 관계를 전제로 하는 주제 — 조언 자리와 행동에 '관계 안에서 내가 먼저 해 볼 행동'(bond)을 쓴다. 재회·켈틱은 아니다 */
const isBondFamily = (topic: TarotTopic | null) => topic === 'love' || topic === 'feelings' || topic === 'compat';

const isFocus = (topic: TarotTopic | null): topic is TarotFocus => !!topic && (TAROT_FOCUS_KEYS as readonly string[]).includes(topic);

// ── 자리 풀이 ─────────────────────────────────────────────

const SPREAD_TABLES: Partial<Record<TarotSpread, PositionFrameTable>> = { celtic: CELTIC_FRAMES, ...SPREAD_FRAMES };
const SPREAD_PLANS: Partial<Record<TarotSpread, ActionPlan>> = { celtic: CELTIC_ACTIONS, ...SPREAD_ACTIONS };
const SPREAD_LINK_DEFS: Partial<Record<TarotSpread, LinkDef[]>> = { celtic: CELTIC_LINKS, ...SPREAD_LINKS };

/** 자리의 틀 문장. 틀이 없는 펼침(오늘의 카드, 예·아니오)이나 모르는 자리는 null */
export function frameOf(spread: TarotSpread, posKey: string): PositionFrame | null {
  return SPREAD_TABLES[spread]?.[posKey] ?? null;
}

export interface PositionContext {
  spread: TarotSpread;
  topic: TarotTopic | null;
  posKey: string;
  card: TarotCardContent;
  orientation: TarotOrientation;
  /** 켈틱 크로스의 고민 분야(다른 펼침은 null) */
  lens: TarotFocus | null;
  /** 틀 문장 두 가지 가운데 하나를 고르는 씨앗(리딩 id) */
  seed: string;
}

/**
 * 카드 문안을 자리에 이어 붙일 때 쓰는 이음 문장 — 문안만 붙이면 자리의 뜻과 끊겨 읽히는 자리에만 둔다.
 * - 켈틱의 나의 태도: 태도를 설명한 첫 문단 뒤에 카드의 조언(오늘 해 볼 일)이 바로 오므로, 조언을 함께 읽는 까닭을 먼저 말한다
 * - 켈틱의 바탕: 지나온 일 조각이 '최근까지', '한동안'으로 시작하므로 한 번의 사건이 아니라 이어져 온 상태로 읽게 한다
 *   (지나가는 것 자리와 같은 말머리가 나란히 나오지 않게 하는 구실도 한다)
 * - 재회의 멀어진 이유: 지나온 일 조각은 내 상태만 말하므로, 카드가 이유를 정해 주는 것이 아니라 그 무렵의 나를 돌아보는 내용임을 밝힌다
 * - 재회의 지금 나의 마음, 궁합의 서로 끌리는 점: 바람 조각을 쓰므로 바람으로 읽는 까닭을 먼저 말한다
 * - 재회의 상대 쪽 흐름·나에게 필요한 것: 상대의 마음이나 연락 여부를 정하는 자리가 아님을 밝힌다
 * - 속마음의 겉으로 보이는 마음·안에 있는 마음, 궁합의 상대의 마음: 속마음 문안이 '그 사람은 ~하고 있어요'로 끊어 말하므로,
 *   카드의 뜻을 상대 쪽에 대어 본 가능성이라는 점을 그 문단 안에서 밝힌다(자리마다 다른 문장 — 한 리딩에 같은 문장이 두 번 나오지 않게)
 * - 양자택일의 두 선택지: 전체 흐름 문안이 '~하는 때예요'로 지금을 말하므로, 그쪽을 골랐을 때의 모습으로 옮겨 읽는다고 먼저 말한다
 */
const POSITION_BRIDGE: Record<string, { before?: string; after?: string }> = {
  'celtic/attitude': { before: '태도는 내가 직접 바꿀 수 있는 부분이라, 이 자리에서는 카드가 권하는 행동을 함께 읽어요.' },
  'celtic/root': { before: '이 자리의 카드는 한 번의 사건보다 그동안 이어져 온 상태로 읽어요.' },
  'reunion5/why': {
    before: '이 카드는 멀어진 이유를 정해 주지 않고, 그 무렵의 내 상태를 돌아보는 데 쓰는 내용이에요.',
    after: '이 상태가 두 사람 사이에 어떤 영향을 주었는지는 실제로 있었던 일에 비추어 살펴보세요. 상대의 마음이나 잘못을 이 카드로 정하지는 않아요.',
  },
  'reunion5/me': { before: '남아 있는 감정을 이 카드의 바람으로 읽으면 다음과 같아요.' },
  'reunion5/them': { before: '다음 내용은 이 카드의 뜻을 상대 쪽에 대어 본 것으로, 실제 상대의 마음과는 다를 수 있어요.', after: '이 자리의 카드는 가능성을 보여 줄 뿐이라, 상대의 마음이나 연락 여부를 이것으로 정하지는 않아요.' },
  'reunion5/need': { before: '이 자리에서는 상대에게 무엇을 하기보다 내 쪽에서 먼저 살필 것을 읽어요.' },
  'feelings5/outer': { before: '다음은 이 카드의 뜻을 상대의 말과 행동 쪽에 대어 읽은 내용이에요.', after: '실제로 상대가 보인 말과 행동에 비추어, 맞는 부분만 참고로 받아들이세요.' },
  'feelings5/inner': { before: '드러나지 않는 마음은 카드로 확인할 수 없으므로, 다음 내용은 그럴 수 있다는 정도로만 읽어 주세요.' },
  'compat/partner': { before: '다음은 이 카드의 뜻을 상대 쪽에 대어 본 내용으로, 상대의 실제 마음과는 다를 수 있어요.', after: '맞는지 궁금한 부분은 짐작으로 정하지 말고 상대에게 직접 물어 확인하세요.' },
  'choice/optionA': { before: 'A 쪽을 골랐을 때의 모습을 이 카드의 뜻으로 옮겨 읽으면 다음과 같아요.' },
  'choice/optionB': { before: 'B 쪽을 골랐을 때의 모습을 이 카드의 뜻으로 옮겨 읽으면 다음과 같아요.' },
  'compat/bond': { before: '끌리는 점은 두 사람이 이 관계에서 채우고 싶은 것과 이어져 있어, 이 자리의 카드는 두 사람이 함께 품은 바람으로 읽어요.' },
};

/** 자리 성격(role)과 다른 재료를 쓰는 자리 — 재회의 지금 나의 마음과 궁합의 서로 끌리는 점은 연애 문안 대신 바람 조각으로 읽는다 */
const MATERIAL_OVERRIDE: Record<string, 'wish'> = { 'reunion5/me': 'wish', 'compat/bond': 'wish' };

/**
 * 앞날 자리의 이음 문장 — 카드의 전체 흐름 문안(general)은 '~하는 때예요'로 지금을 말하고 그림 설명과 오늘 할 일이 섞여 있어,
 * 첫 문장(상태 설명)만 앞날의 모습으로 옮겨 읽고(before) 그때 살펴 둘 점으로 걸림돌 조각을 잇는다(mid).
 * 켈틱의 다가오는 것·흐름의 방향과 3장의 흐름은 주제 문안이 없을 때(관계·나·분야 없음)만, 재회의 앞으로의 흐름은 언제나 이렇게 읽는다.
 */
const OUTLOOK: Record<string, { before: string; mid: string }> = {
  'celtic/near': { before: '가까운 앞날에 이 카드의 뜻이 드러난다면 다음과 같은 모습이기 쉬워요.', mid: '그때 미리 살펴 둘 점도 카드에 함께 담겨 있어요.' },
  'celtic/outcome': { before: '지금 방식이 이어질 때의 모습을 카드의 뜻으로 옮기면 다음과 같아요.', mid: '이 방향으로 가는 동안에는 아래 내용을 함께 살펴 두세요.' },
  'three/flow': { before: '이대로 갈 때의 모습을 카드의 뜻으로 풀면 다음과 같아요.', mid: '이 흐름에서 살펴 둘 점도 함께 읽어요.' },
  'reunion5/ahead': { before: '지금처럼 지낼 때 이어지기 쉬운 모습을 카드의 뜻으로 풀면 다음과 같아요.', mid: '이 흐름 속에서 내가 살펴 둘 점도 함께 읽어요.' },
};

/**
 * 앞날 자리에 주제 문안(연애·일·돈)을 쓸 때 앞에 두는 한 문장 — 주제 문안도 '~하는 때예요', '~하고 있어요'로 지금을 말하므로,
 * 지금의 일이 아니라 앞으로 이어지기 쉬운 모습으로 읽는다는 것을 먼저 밝힌다. 분야마다 다른 문장을 써서 분야끼리 같은 문장이 늘지 않게 한다.
 */
const OUTLOOK_FIELD: Record<string, Partial<Record<Field, string>>> = {
  'celtic/near': {
    love: '다음 내용은 지금의 일이 아니라, 가까운 앞날의 연애에서 나타나기 쉬운 모습으로 읽어 주세요.',
    career: '다음 내용은 지금이 아니라, 가까운 앞날의 일에서 마주하기 쉬운 상황으로 옮겨 읽어요.',
    money: '가까운 앞날의 돈 문제에서 이 카드의 뜻이 드러난다면 다음과 같은 흐름이기 쉬워요.',
  },
  'celtic/outcome': {
    love: '지금의 연애 방식이 이어진다면, 그 뒤에 나타나기 쉬운 모습은 이 카드의 뜻으로 보아 다음과 같아요.',
    career: '일을 지금처럼 해 나갈 때 그 끝에서 마주하기 쉬운 상황을 이 카드의 뜻으로 옮기면 다음과 같아요.',
    money: '돈을 지금처럼 다뤄 갈 때 이어지기 쉬운 흐름을 이 카드의 뜻으로 읽으면 다음과 같아요.',
  },
  'three/flow': {
    love: '이대로 지낼 때 연애에서 이어지기 쉬운 모습을 이 카드의 뜻으로 풀면 다음과 같아요.',
    career: '이대로 갈 때 일에서 이어지기 쉬운 상황을 이 카드의 뜻으로 풀면 다음과 같아요.',
    money: '이대로 갈 때 돈과 관련해 이어지기 쉬운 흐름을 이 카드의 뜻으로 풀면 다음과 같아요.',
  },
};

/**
 * 연애 고민에서 가려내는 조언 — 누군가에게 먼저 연락하거나 마음을 전하라는 문장.
 * 카드의 조언·요약은 상대를 가리지 않고 쓰였는데('오랫동안 연락하지 않았던 사람에게 안부 메시지를 보내세요'),
 * 연애 고민(헤어진 사람·마음에 둔 사람에 대한 질문일 수 있다)에서는 그 상대에게 연락하라는 말로 읽히므로 쓰지 않는다.
 * 재회용(CONTACT_ADVICE)보다 좁게 잡는다 — 지금 만나는 사람과 나누는 대화·약속까지 막지는 않는다.
 */
export const LOVE_CONTACT_ADVICE = /연락|안부|메시지|전화|고백|마음에 둔 사람|서먹해진/;

/** 켈틱의 나의 태도 자리에서 조언 대신 걸림돌 조각을 읽을 때 앞에 두는 문장(연애 분야에서 조언이 연락을 권하는 내용일 때) */
const ATTITUDE_CHECK_BRIDGE = '태도는 내가 직접 바꿀 수 있는 부분이라, 이 자리에서는 지금의 방식에서 살펴 둘 점을 함께 읽어요.';

/**
 * 누군가에게 연락하거나 말을 건네라는 조언을 가려내는 낱말 — 재회 5장에서만 쓴다.
 * 카드의 조언(advice)은 '오랫동안 연락하지 않았던 사람에게 안부 메시지를 보내세요'처럼 상대를 가리지 않고 쓰였는데,
 * 재회 펼침에서는 헤어진 상대에게 연락하라는 말로 읽히므로 이런 문장은 쓰지 않는다. 넓게 잡아 애매한 문장도 거른다.
 */
export const CONTACT_ADVICE = /연락|메시지|메일|안부|전화|통화|고백|사과|만나|약속|제안|물어보|되물어|전하세요|전해 보세요|말해 보세요|대화를|표현해 주면|표현하기 좋|마음에 둔 사람|서먹해진/;

/** 문단에서 연락을 권하는 문장을 뺀다. 모두 빠지면 첫 문장만 남긴다(상태 설명) */
function withoutContactAdvice(text: string): string {
  const all = text.split(/(?<=[.!?])\s+/);
  const kept = all.filter((s) => !CONTACT_ADVICE.test(s));
  return (kept.length > 0 ? kept : all.slice(0, 1)).join(' ');
}

/** 자리 풀이 문단 두세 개 */
export function positionParagraphs(ctx: PositionContext): string[] {
  const frame = frameOf(ctx.spread, ctx.posKey);
  if (!frame) throw new Error(`자리 틀 문장이 없는 자리: ${ctx.spread}/${ctx.posKey}`);
  const o = ctx.card[ctx.orientation];
  const facet = facetOf(ctx.card.id, ctx.orientation);
  const topicField = topicFieldOf(ctx.spread, ctx.topic, ctx.lens);

  // 첫 문단 — 자리가 묻는 것 + 카드를 끼워 읽는 문장
  // 양자택일의 두 선택지는 같은 틀 문장을 쓴다(어느 쪽도 다른 말투로 읽히지 않게)
  const readSeed = ctx.spread === 'choice' && ctx.posKey.startsWith('option') ? `${ctx.seed}option` : ctx.seed + ctx.posKey;
  // 켈틱 크로스에서 고민 분야를 골랐으면 그 분야의 문장을, 아니면 카드의 기울기에 맞는 틀(있을 때)이나 기본 틀 두 가지 가운데 하나를 쓴다
  const lensRead = ctx.spread === 'celtic' && ctx.lens ? CELTIC_LENS_READ[ctx.lens][ctx.posKey] : undefined;
  const read = lensRead ?? pick(frame.readByLean?.[o.yesNo] ?? frame.read, readSeed);
  let first = `${frame.asks} ${fill(read, { card: ctx.card.nameKo, core: facet.core })}`;
  if (ctx.orientation === 'reversed') first += ` ${frame.reversed}`;

  // 둘째 문단 — 자리 성격에 맞는 재료
  const where = `${ctx.spread}/${ctx.posKey}`;
  let bridge = POSITION_BRIDGE[where];
  const loveContact = ctx.spread === 'celtic' && ctx.lens === 'love' && LOVE_CONTACT_ADVICE.test(o.advice);
  const outlook = OUTLOOK[where] && (ctx.spread === 'reunion5' || topicField === 'general') ? OUTLOOK[where] : undefined;
  let second: string;
  switch (outlook ? 'outlook' : (MATERIAL_OVERRIDE[where] ?? frame.role)) {
    case 'outlook':
      second = `${outlook!.before} ${firstSentence(o.general)} ${outlook!.mid} ${facet.block}`;
      break;
    case 'ahead': {
      // 앞날 자리의 주제 문안 — 지금이 아니라 앞으로의 모습으로 읽는다는 문장을 앞에 둔다
      const lead = OUTLOOK_FIELD[where]?.[topicField];
      second = lead ? `${lead} ${o[topicField]}` : o[topicField];
      break;
    }
    case 'block':
      second = facet.block;
      break;
    case 'origin':
      // 재회의 멀어진 이유 — 조각의 말머리('최근까지', '한동안')를 그 무렵으로 바꿔, 헤어지기 전의 일로 읽히게 한다
      second = ctx.spread === 'reunion5' ? facet.past.replace(/^(최근까지는|최근까지|최근에는|최근에|얼마 전까지는|얼마 전까지|한동안|그동안) /, '그 무렵에는 ') : facet.past;
      break;
    case 'wish':
      second = facet.wish;
      break;
    case 'self':
      // 켈틱의 연애 분야 — 카드의 조언이 누군가에게 연락하라는 내용이면, 지금의 방식에서 살펴 둘 점(걸림돌 조각)으로 대신한다
      if (loveContact) {
        second = facet.block;
        bridge = { before: ATTITUDE_CHECK_BRIDGE };
      } else second = o.advice;
      break;
    case 'others':
      // 재회 — 상대의 마음을 읽는 문안에서 연락을 권하는 문장은 뺀다
      second = ctx.spread === 'reunion5' ? withoutContactAdvice(o.feelings) : o.feelings;
      break;
    case 'around':
      second = frame.kw ? fill(frame.kw, { kw: o.keywords.slice(0, 2).join(', ') }) : o[topicField];
      break;
    case 'act':
      if (isBondFamily(ctx.topic)) second = `${firstSentence(o.love)} ${facet.bond}`;
      else if (ctx.spread === 'three' && topicField !== 'general') second = `${firstSentence(o[topicField])} ${o.advice}`;
      // 재회 — 카드의 조언이 누군가에게 연락하라는 내용이면, 내 쪽에서 살필 점(걸림돌 조각)으로 대신한다
      else if (ctx.spread === 'reunion5' && CONTACT_ADVICE.test(o.advice)) second = facet.block;
      else second = o.advice;
      break;
    default:
      // now · ahead — 주제 문안
      second = o[topicField];
  }
  if (bridge?.before) second = `${bridge.before} ${second}`;
  if (bridge?.after) second += ` ${bridge.after}`;
  // 기울기별 덧붙임 — 양자택일은 두 선택지를 같은 무게로 읽으므로 붙이지 않는다
  if (frame.lean && ctx.spread !== 'choice') {
    second += ` ${frame.lean[o.yesNo]}`;
    // 켈틱의 바람과 걱정 자리 — 무거운 카드는 걱정 쪽으로 읽고 그 내용(걸림돌 조각)을 잇는다
    if (ctx.spread === 'celtic' && ctx.posKey === 'hopes' && o.yesNo === 'no') second += ` ${facet.block}`;
  }

  const paragraphs = [first, second];
  // 셋째 문단 — 고민 분야·주제에 대어 읽는 한 문장
  const third = ctx.spread === 'celtic' ? (ctx.lens ? CELTIC_LENS[ctx.lens][ctx.posKey] : undefined) : ctx.spread === 'three' && isFocus(ctx.topic) ? THREE_LENS[ctx.topic][ctx.posKey] : undefined;
  if (third) paragraphs.push(third);
  return paragraphs;
}

// ── 자리끼리 견주어 읽기 ──────────────────────────────────

const LEAN_VALUE: Record<TarotYesNoLean, number> = { yes: 1, maybe: 0, no: -1 };

/** 두 카드의 기울기를 견준 결과 — b 가 a 보다 밝으면 easing, 무거우면 tightening */
export function linkKind(a: TarotYesNoLean, b: TarotYesNoLean): LinkKind {
  const [x, y] = [LEAN_VALUE[a], LEAN_VALUE[b]];
  if (x === y) return x === 1 ? 'bothOpen' : x === -1 ? 'bothHeavy' : 'unsettled';
  return y > x ? 'easing' : 'tightening';
}

/** 펼침에서 견주는 쌍 — 양자택일·오늘의 카드·예·아니오는 없다 */
export const linkDefsOf = (spread: TarotSpread): LinkDef[] => SPREAD_LINK_DEFS[spread] ?? [];

export interface LinkVerdict {
  title: string;
  kind: LinkKind;
  /** 견준 결과 문단(카드 소개 문장을 뺀 판정 부분) */
  text: string;
}

/**
 * '자리끼리 견주어 읽기' 문단 — 쌍마다 한 문단, 끝에 기준 안내 한 문단. lens 는 켈틱 크로스의 고민 분야(없으면 덧붙이지 않는다).
 * 같은 슈트·둘 다 메이저·둘 다 역방향 덧붙임은 먼저 해당하는 하나만 붙이고, 한 리딩에서 같은 문장을 두 번 쓰지 않는다.
 * 저장된 카드가 모자라 한쪽 자리가 없는 쌍은 건너뛴다.
 */
export function linkParagraphs(spread: TarotSpread, placed: TarotPlacedCardDto[], lens: TarotFocus | null = null): { paragraphs: string[]; verdicts: LinkVerdict[] } {
  const paragraphs: string[] = [];
  const verdicts: LinkVerdict[] = [];
  const usedExtras = new Set<string>();
  for (const def of linkDefsOf(spread)) {
    const a = placed.find((p) => p.position.key === def.a);
    const b = placed.find((p) => p.position.key === def.b);
    if (!a || !b) continue;
    const kind = linkKind(a.yesNo, b.yesNo);
    const text = def.kinds[kind];
    let paragraph = `${fill(def.lead, { a: a.nameKo, b: b.nameKo, aCore: facetOf(a.id, a.orientation).core, bCore: facetOf(b.id, b.orientation).core })} ${text}`;
    // 켈틱 크로스의 고민 분야 — 이 쌍을 그 분야의 어떤 장면에 대어 볼지 한 문장(견준 결과와 상관없이 같은 문장)
    const lensLine = spread === 'celtic' && lens ? CELTIC_LINK_LENS[lens][`${def.a}-${def.b}`] : undefined;
    if (lensLine) paragraph += ` ${lensLine}`;
    const extras = [
      a.suit && a.suit === b.suit ? LINK_SAME_SUIT[a.suit] : null,
      a.arcana === 'major' && b.arcana === 'major' ? LINK_BOTH_MAJOR : null,
      a.orientation === 'reversed' && b.orientation === 'reversed' ? LINK_BOTH_REVERSED : null,
    ];
    const extra = extras.find((e): e is string => !!e && !usedExtras.has(e));
    if (extra) {
      usedExtras.add(extra);
      paragraph += ` ${extra}`;
    }
    paragraphs.push(paragraph);
    verdicts.push({ title: def.title, kind, text });
  }
  if (paragraphs.length > 0) paragraphs.push(LINK_BASIS_NOTE);
  return { paragraphs, verdicts };
}

// ── 지금 해 볼 수 있는 행동 ───────────────────────────────

/** 행동 계획 — 행동 두 줄을 가져올 자리와 신호를 정할 자리. 양자택일·무료 펼침은 null */
export const actionPlanOf = (spread: TarotSpread): ActionPlan | null => SPREAD_PLANS[spread] ?? null;

/**
 * 행동 두 줄 + 다시 살펴볼 신호 한 줄.
 * 행동은 자리 풀이에 쓰지 않은 문장이다 — 관계 계열 주제는 그 자리 카드의 bond 조각, 그 밖에는 그 자리 카드의 조언(advice).
 * 머리말은 어느 자리의 어느 카드가 권하는 일인지만 밝힌다. 재회 5장은 조언이 연락을 권하는 내용이면 fallback 문장을 쓴다.
 * lens 는 켈틱 크로스의 고민 분야 — 신호 줄 끝에 그 분야에서 살펴볼 기준을 한 문장 덧붙인다.
 * 양자택일·무료 펼침은 빈 배열이다(양자택일은 reading.ts 가 두 선택지를 같은 무게로 따로 만든다).
 */
export function actionParagraphs(spread: TarotSpread, topic: TarotTopic | null, placed: TarotPlacedCardDto[], lens: TarotFocus | null = null): string[] {
  const plan = actionPlanOf(spread);
  if (!plan) return [];
  const at = (key: string) => placed.find((p) => p.position.key === key);
  const bond = isBondFamily(topic);
  const lines: string[] = [];
  for (const source of plan.sources) {
    const p = at(source.pos);
    if (!p) continue;
    const facet = facetOf(p.id, p.orientation);
    const advice = DECK[p.index]![p.orientation].advice;
    // 재회, 그리고 켈틱의 연애 분야 — 조언이 누군가에게 연락하라는 내용이면 그 자리의 fallback 문장을 쓴다
    const avoid = spread === 'reunion5' ? CONTACT_ADVICE.test(advice) : spread === 'celtic' && lens === 'love' && LOVE_CONTACT_ADVICE.test(advice);
    const text = bond ? facet.bond : avoid && source.fallback ? fill(source.fallback, { core: facet.core }) : advice;
    lines.push(`${fill(source.prefix, { card: p.nameKo })}${text}`);
  }
  const signal = at(plan.signalFrom);
  if (signal) lines.push(`${plan.signal[signal.yesNo]}${spread === 'celtic' && lens ? ` ${CELTIC_SIGNAL_LENS[lens]}` : ''}`);
  return lines;
}
