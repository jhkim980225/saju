/**
 * 첫 화면·전체 운세의 상품 카드와 무료 배너 그림 — 그림 경로는 이 파일에만 둔다.
 * `assets/cards/<키>.webp`(카드는 세로 3:4, 예: 768×1024. 배너는 가로 2:1)를 넣으면 빌드할 때 자동으로 잡힌다.
 * 파일이 없는 키는 undefined 이고, 화면은 그 자리에 남색 바탕과 달 아이콘을 그린다.
 * 화면은 그림을 모양(mask) 안에 object-cover 로 채운다.
 */
const files = import.meta.glob<string>('../assets/cards/*.{webp,png,jpg}', { eager: true, import: 'default' });
const byKey: Record<string, string> = {};
for (const [path, url] of Object.entries(files)) byKey[path.replace(/^.*\/|\.[a-z]+$/g, '')] = url;

export type ProductCardKey = 'mini' | 'yearly' | 'love' | 'compat' | 'wealth' | 'lifetime' | 'tarot' | 'taekil';
export type FreeBannerKey = 'ask' | 'today';
/** 전체 운세의 무료 카드 — 그림 파일은 `free-<키>.webp`(세로 3:4, 768×1024). 규칙·장면: docs/FREE_CARD_ART.md */
export type FreeCardKey = 'today' | 'yearly' | 'compat' | 'tarot' | 'tojeong' | 'dream' | 'zodiac' | 'taekil' | 'manse';
export const FREE_CARD_KEYS: FreeCardKey[] = ['today', 'yearly', 'compat', 'tarot', 'tojeong', 'dream', 'zodiac', 'taekil', 'manse'];

/** 상품 카드 그림(세로 3:4) */
export const PRODUCT_CARD_IMAGES = byKey as Partial<Record<ProductCardKey, string>>;

/** 무료 카드 그림(세로 3:4) — 상품 카드와 키가 겹치므로(yearly·compat·tarot·taekil) 파일 이름에 `free-` 를 붙인다 */
export const FREE_CARD_IMAGES: Partial<Record<FreeCardKey, string>> = Object.fromEntries(FREE_CARD_KEYS.map((k) => [k, byKey[`free-${k}`]]));

/** 전체 운세 아래쪽 안내 배너(사주 기초·계산 방법과 검증) — 그림 파일은 `guide-<키>.webp`(가로 2:1, 주인공은 오른쪽 절반) */
export type GuideBannerKey = 'basics' | 'accuracy';
export const GUIDE_BANNER_KEYS: GuideBannerKey[] = ['basics', 'accuracy'];
export const GUIDE_BANNER_IMAGES: Partial<Record<GuideBannerKey, string>> = Object.fromEntries(GUIDE_BANNER_KEYS.map((k) => [k, byKey[`guide-${k}`]]));

/** 무료 배너 그림(가로 2:1) */
export const FREE_BANNER_IMAGES = byKey as Partial<Record<FreeBannerKey, string>>;

/** 첫 화면 머리말 그림(정사각형 이상, 인물이 위쪽 가운데). 없으면 머리말은 달 그림을 쓴다 */
export const HERO_IMAGE: string | undefined = byKey.hero;

/**
 * 상담사 — 물어보기에서 고르는 넷(진·재·몽·도, packages/shared/src/counselors.ts)과 궁합 화면의 연, 타로의 서.
 * 연은 궁합, 몽은 꿈해몽 화면에도 나온다.
 */
export type CounselorKey = 'jin' | 'yeon' | 'jae' | 'mong' | 'do' | 'seo';

/**
 * 상담사 사진(정사각형, 인물이 위쪽) — 진은 첫 화면 머리말 그림을 같이 쓰고, 나머지는 `counselor-<키>.webp`(960×960).
 * 재·도는 아직 그림이 없어 달 아이콘으로 나온다.
 * 파일이 없는 상담사는 undefined 이고, 화면은 남색 원에 달 아이콘을 그린다. 그림 규칙: docs/COUNSELOR_ART.md
 */
export const COUNSELOR_IMAGES: Partial<Record<CounselorKey, string>> = {
  jin: byKey.hero,
  yeon: byKey['counselor-yeon'],
  seo: byKey['counselor-seo'],
  mong: byKey['counselor-mong'],
  jae: byKey['counselor-jae'],
  do: byKey['counselor-do'],
};

/** 첫 화면 '오늘의 운세 뽑기'의 점통 그림(600×680, 짙은 남보라 단색 바탕). 없으면 점통 자리에 남색 원을 그린다 */
export const DRAW_IMAGE: string | undefined = byKey.draw;
