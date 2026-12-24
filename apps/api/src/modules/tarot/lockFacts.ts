/**
 * 타로 잠금 섹션의 '사실 한 줄' — 잠긴 섹션(pos-자리, links, story, actions, saju)의 잠금 카드에 보여 줄 문장을 만든다.
 *
 * 재료는 결제 전에도 응답의 cards 에 들어 있는 값(자리, 카드 이름, 방향, 메이저·마이너, 슈트, 오행)뿐이다.
 * 카드 뜻, 키워드 해석, 조언 내용, 예·아니오 기울기는 넣지 않는다(유료 본문).
 * 총평과 카드의 한 줄 풀이(무료)와 같은 문장이 되지 않게, 장 수와 자리 이름으로만 말한다.
 *
 * 이 파일은 tarot/reading.ts 를 import 하지 않는다(reading.ts 가 이 파일을 쓴다). 필요한 값은 인자로 받는다.
 * 문체: docs/PLAIN_KOREAN.md. 카드와 오행의 대응은 달달사주 자체 기준이므로 사주 문장에 '달달사주 기준으로'를 넣는다.
 * 한 응답 안에서 잠긴 섹션의 사실 한 줄은 서로 달라야 한다 — 섹션마다 다른 값을 말하고, 궁합 타로의 사주 섹션도 전용 문장(tarotCompatSajuFact)을 쓴다.
 */

/** 사실 한 줄에 쓰는 카드 정보. TarotPlacedCardDto 에서 그대로 옮겨 담는다 */
export interface LockFactCard {
  /** 자리 이름. packages/shared 의 TAROT_SPREADS positions label 그대로 */
  positionLabel: string;
  nameKo: string;
  orientation: 'upright' | 'reversed';
  arcana: 'major' | 'minor';
  /** 'wands' | 'cups' | 'swords' | 'pentacles', 메이저는 null */
  suit: string | null;
  element: string;
}

// ── 낱말 ─────────────────────────────────────────────────

/** 슈트 이름과 그 슈트가 다루는 주제. reading.ts 의 총평(SUIT_THEME)과 같은 낱말을 쓴다 */
const SUIT_WORD: Record<string, { name: string; theme: string }> = {
  wands: { name: '완드', theme: '의욕과 행동을 다루는' },
  cups: { name: '컵', theme: '감정과 관계를 다루는' },
  swords: { name: '소드', theme: '생각과 판단을 다루는' },
  pentacles: { name: '펜타클', theme: '돈과 생활의 기반을 다루는' },
};
const ORIENT_WORD = { upright: '정방향', reversed: '역방향' } as const;
const NATIVE_NUM = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];

/** 뽑은 장 수 — 3·5·10 은 '세 장'·'다섯 장'·'열 장', 그 밖은 숫자 */
const jang = (n: number) => (n === 3 ? '세 장' : n === 5 ? '다섯 장' : n === 10 ? '열 장' : `${n}장`);
/** '두 가지', '다섯 쌍' — 열을 넘으면 숫자 */
const nativeCount = (n: number, unit: string) => (n >= 1 && n <= 10 ? `${NATIVE_NUM[n]} ${unit}` : `${n}${unit}`);

/** 숫자로 끝나는 말의 받침 — 0 영, 1 일, 3 삼, 6 육, 7 칠, 8 팔 */
const DIGIT_HAS_BATCHIM = [true, true, false, true, false, false, true, true, true, false];
/** 낱말 끝의 받침에 맞는 조사만 돌려준다. 한글도 숫자도 아니면 받침이 있는 쪽을 쓴다 */
function particle(word: string, withBatchim: string, without: string): string {
  const last = word.trim().at(-1) ?? '';
  if (/\d/.test(last)) return DIGIT_HAS_BATCHIM[Number(last)] ? withBatchim : without;
  const ch = last.charCodeAt(0);
  if (!(ch >= 0xac00 && ch <= 0xd7a3)) return withBatchim;
  return (ch - 0xac00) % 28 > 0 ? withBatchim : without;
}

const quote = (label: string) => `'${label.trim()}'`;
const clean = (labels: string[]) => labels.map((l) => l.trim()).filter((l) => l !== '');
/** 자리 이름 잇기 — 둘이면 "'A'과 'B'", 셋 이상이면 "'A', 'B', 'C'" */
function joinLabels(labels: string[]): string {
  if (labels.length === 2) return `${quote(labels[0]!)}${particle(labels[0]!, '과', '와')} ${quote(labels[1]!)}`;
  return labels.map(quote).join(', ');
}

// ── 자리별 풀이(pos-자리) ─────────────────────────────────

/** 카드의 종류 — 메이저 아르카나, 네 슈트, (슈트를 알 수 없는) 마이너 아르카나 */
function kindOf(card: LockFactCard): { same: (c: LockFactCard) => boolean; belongs: string; counted: string } {
  if (card.arcana === 'major') {
    return { same: (c) => c.arcana === 'major', belongs: '인생의 큰 주제를 다루는 메이저 아르카나에 속하고', counted: '메이저 아르카나 카드는' };
  }
  const suit = card.suit ? SUIT_WORD[card.suit] : undefined;
  if (suit) {
    return { same: (c) => c.arcana === 'minor' && c.suit === card.suit, belongs: `${suit.theme} ${suit.name} 슈트에 속하고`, counted: `${suit.name} 슈트의 카드는` };
  }
  return { same: (c) => c.arcana === 'minor', belongs: '일상의 구체적인 일을 다루는 마이너 아르카나에 속하고', counted: '마이너 아르카나 카드는' };
}

/**
 * 잠긴 자리 섹션의 사실 한 줄 — 그 자리에 놓인 카드의 방향과 종류, 같은 종류 카드의 장 수.
 * 섹션 제목이 이미 '자리 · 카드(방향)'이므로 제목만 되풀이하지 않고 종류와 장 수를 더한다.
 * all 은 그 리딩에서 뽑은 카드 전부(card 포함)다.
 */
export function tarotPositionFact(card: LockFactCard, all: LockFactCard[]): string {
  const kind = kindOf(card);
  const head = `${quote(card.positionLabel)} 자리에 ${ORIENT_WORD[card.orientation] ?? '정방향'}으로 놓인 ${card.nameKo.trim()} 카드는`;
  // card 가 all 에 빠져 있어도 그 카드 한 장은 센다
  const count = Math.max(1, all.filter(kind.same).length);
  if (all.length <= 1) return `${head} ${kind.belongs.replace(/에 속하고$/, '에 속해요.')}`;
  return `${head} ${kind.belongs}, 이번에 뽑은 ${jang(all.length)} 가운데 ${kind.counted} ${count}장이에요.`;
}

// ── 카드끼리 이어지는 이야기(story) ───────────────────────

/** 역방향 자리 이름을 문장에 적는 최대 장 수 — 넘으면 장 수만 말한다 */
const REVERSED_NAMED_MAX = 3;

/** 잠긴 이야기 섹션의 사실 한 줄 — 정방향·역방향 장 수와, 역방향이 적을 때는 그 카드가 놓인 자리 */
export function tarotStoryFact(cards: LockFactCard[]): string {
  const total = cards.length;
  if (total === 0) return '이야기는 이번에 뽑은 카드를 자리 순서대로 이어서 읽어요.';
  const reversed = cards.filter((c) => c.orientation === 'reversed');
  const upright = total - reversed.length;
  if (total === 1) return `이번에 뽑은 카드는 ${reversed.length === 1 ? '역방향' : '정방향'}으로 놓였어요.`;
  if (reversed.length === 0) return `이번에 뽑은 ${jang(total)}은 모두 정방향으로 놓였어요.`;
  if (upright === 0) return `이번에 뽑은 ${jang(total)}은 모두 역방향으로 놓였어요.`;
  const labels = clean(reversed.map((c) => c.positionLabel));
  if (reversed.length <= REVERSED_NAMED_MAX && labels.length === reversed.length) {
    return `이번에 뽑은 ${jang(total)} 가운데 정방향 카드는 ${upright}장이고, 역방향 카드는 ${joinLabels(labels)} 자리의 ${reversed.length}장이에요.`;
  }
  return `이번에 뽑은 ${jang(total)} 가운데 정방향 카드는 ${upright}장, 역방향 카드는 ${reversed.length}장이에요.`;
}

// ── 지금 해 볼 수 있는 행동(actions) ──────────────────────

/**
 * 잠긴 행동 섹션의 사실 한 줄 — 행동을 가져오는 자리와 다시 살펴볼 신호를 정하는 자리. 조언 내용은 넣지 않는다.
 * sourceLabels 는 실제로 행동을 가져온 자리의 이름, signalLabel 은 신호를 정한 자리의 이름(신호가 없는 펼침은 null)이다.
 */
export function tarotActionsFact(sourceLabels: string[], signalLabel: string | null): string {
  const sources = clean(sourceLabels);
  const signal = signalLabel?.trim() ? signalLabel.trim() : null;
  const lead = sources.length > 0 ? `행동 ${nativeCount(sources.length, '가지')}는` : '행동은';
  if (signal) {
    const from = sources.length > 0 ? `${joinLabels(sources)} 자리의 카드에서` : '이번에 뽑은 카드에서';
    return `${lead} ${from}, 다시 살펴볼 신호는 ${quote(signal)} 자리의 카드에서 가져와요.`;
  }
  if (sources.length === 0) return '행동은 이번에 뽑은 카드의 조언에서 가져와요.';
  return `${lead} ${joinLabels(sources)} 자리에 놓인 카드의 조언에서 가져와요.`;
}

// ── 자리끼리 견주어 읽기(links) ───────────────────────────

/** 잠긴 견주기 섹션의 사실 한 줄 — 견주는 쌍의 수와 첫 쌍의 제목. pairTitles 는 LinkDef 의 title 순서 그대로 */
export function tarotLinksFact(pairTitles: string[]): string {
  const titles = clean(pairTitles);
  if (titles.length === 0) return '이번 펼침에서는 뽑은 카드가 놓인 자리를 둘씩 견주어 읽어요.';
  const first = titles[0]!;
  const end = `${quote(first)}${particle(first, '이에요', '예요')}.`;
  if (titles.length === 1) return `이번 펼침에서 견주어 읽는 자리는 한 쌍이고, 그 쌍은 ${end}`;
  return `이번 펼침에서 견주어 읽는 자리는 ${nativeCount(titles.length, '쌍')}이고, 첫 쌍은 ${end}`;
}

// ── 사주로 본 근거(saju) ──────────────────────────────────

/** 섹션에서 처음 나오는 용어라 뜻을 붙인다. reading.ts 의 사주 섹션과 같은 설명이다 */
const DAY_MASTER_TERM = '일간(태어난 날의 천간으로, 나 자신을 나타내는 글자)';

/**
 * 잠긴 사주 섹션의 사실 한 줄 — 일간의 오행과, 달달사주 기준으로 같은 오행에 대응하는 카드의 장 수.
 * dayElementKo 는 '목'·'화'·'토'·'금'·'수', sameElementCount 는 그 오행에 대응하는 카드 수, total 은 뽑은 장 수다.
 */
export function tarotSajuFact(input: { name: string | null; dayElementKo: string; sameElementCount: number; total: number }): string {
  const name = input.name?.trim();
  const el = `${input.dayElementKo.trim().replace(/\s*기운$/, '')} 기운`;
  const total = Math.max(0, Math.floor(input.total));
  const count = Math.min(Math.max(0, Math.floor(input.sameElementCount)), Math.max(total, 0));
  const head = `${name ? `${name}님의 ` : ''}${DAY_MASTER_TERM}은 ${el}이고, 달달사주 기준으로 같은 ${el}에 대응하는 카드는`;
  if (count === 0) return `${head} 이번에 뽑은 카드 가운데 없어요.`;
  if (total <= 1) return `${head} 이번에 뽑은 카드 한 장이에요.`;
  return `${head} 이번에 뽑은 ${jang(total)} 가운데 ${count}장이에요.`;
}

/**
 * 궁합 타로의 잠긴 사주 섹션 — 두 사람 일간의 오행과, 달달사주 기준으로 그 오행에 대응하는 카드의 장 수.
 * 이야기 섹션의 사실 한 줄(정방향·역방향 장 수)과 다른 값을 말해, 한 응답에서 같은 문장이 두 번 나오지 않게 한다.
 * meCount·partnerCount 는 각자의 일간 오행에 대응하는 카드 수다. 두 사람의 오행이 같으면 한 번만 센다.
 */
export function tarotCompatSajuFact(input: { meName: string; partnerName: string; meElementKo: string; partnerElementKo: string; meCount: number; partnerCount: number; total: number }): string {
  const el = (ko: string) => `${ko.trim().replace(/\s*기운$/, '')} 기운`;
  const who = (name: string, fallback: string) => (name.trim() ? `${name.trim()}님` : fallback);
  const [me, partner] = [who(input.meName, '나'), who(input.partnerName, '상대')];
  const [meEl, partnerEl] = [el(input.meElementKo), el(input.partnerElementKo)];
  const total = Math.max(0, Math.floor(input.total));
  const clamp = (n: number) => Math.min(Math.max(0, Math.floor(n)), total);
  const count = (n: number) => (n === 0 ? '없어요' : `${n}장이에요`);
  const head = `${me}의 ${DAY_MASTER_TERM}은 ${meEl}, ${partner}의 일간은 ${partnerEl}이고, 달달사주 기준으로`;
  if (meEl === partnerEl) return `${head} 두 사람과 같은 ${meEl}에 대응하는 카드는 이번에 뽑은 ${jang(total)} 가운데 ${count(clamp(input.meCount))}.`;
  return `${head} 이번에 뽑은 ${jang(total)} 가운데 ${meEl}에 대응하는 카드는 ${clamp(input.meCount)}장, ${partnerEl}에 대응하는 카드는 ${clamp(input.partnerCount)}장이에요.`;
}
