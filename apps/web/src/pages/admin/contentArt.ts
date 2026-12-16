/**
 * 관리자 콘텐츠 점검의 그림 준비 상태 — 그림 파일은 웹 번들에만 있어 서버가 모르므로 웹이 직접 계산한다.
 * 화면이 실제로 그림을 고르는 목록(productCards.ts 의 import.meta.glob 결과)을 그대로 읽고, 기대하는 파일 목록과 비교한다.
 * 그림을 새로 불러오지 않는다: glob 결과(이미 번들에 있는 URL 문자열)의 키에 값이 있는지만 본다.
 * 기대 목록의 근거: docs/COUNSELOR_ART.md, docs/FREE_CARD_ART.md, components/ProductCardGrid.tsx 의 PRODUCT_CARDS.
 */
import { CHAT_COUNSELORS } from '@saju/shared';
import { PRODUCT_CARDS, freeCardArtReady, guideBannerArtReady } from '@/components/ProductCardGrid';
import {
  COUNSELOR_IMAGES,
  FREE_CARD_IMAGES,
  FREE_CARD_KEYS,
  GUIDE_BANNER_IMAGES,
  GUIDE_BANNER_KEYS,
  PRODUCT_CARD_IMAGES,
  type CounselorKey,
  type FreeCardKey,
  type GuideBannerKey,
  type ProductCardKey,
} from '@/components/productCards';

/** 기대하는 그림 한 장 */
export interface ArtItem {
  key: string;
  /** 화면에서 부르는 이름 */
  label: string;
  /** assets/cards 안 파일 이름 */
  file: string;
}

export interface ArtCheck {
  total: number;
  present: ArtItem[];
  missing: ArtItem[];
}

/** 기대 목록과 들어온 그림(키 → 번들 URL) 비교 — 값이 비어 있으면 없는 그림이다 */
export function compareArt(items: ArtItem[], images: Partial<Record<string, string | undefined>>): ArtCheck {
  const present = items.filter((i) => Boolean(images[i.key]));
  const missing = items.filter((i) => !images[i.key]);
  return { total: items.length, present, missing };
}

/**
 * 그림이 빠졌을 때 화면이 어떻게 보이는지
 * - each: 빠진 그림 자리만 남색 바탕·달 아이콘으로 대신한다
 * - all: 한 장이라도 빠지면 묶음 전체를 예전 모양으로 보여 준다
 */
export type ArtFallback = 'each' | 'all';

export interface ArtGroupStatus extends ArtCheck {
  id: 'counselors' | 'freeCards' | 'guideBanners' | 'productCards';
  title: string;
  fallback: ArtFallback;
  /** 빠졌을 때 화면이 대신 보여 주는 것(조사 '으로/로' 포함) */
  fallbackText: string;
  /** all 묶음: 지금 그림으로 보이는지(화면이 쓰는 판정 함수 그대로) */
  shownAsArt: boolean;
  doc: string;
}

const COUNSELOR_LABEL: Record<CounselorKey, string> = { jin: '진', jae: '재', mong: '몽', do: '도', yeon: '연', seo: '서' };
/** 진은 첫 화면 머리말 그림(hero.webp)을 같이 쓴다 */
const counselorFile = (k: CounselorKey) => (k === 'jin' ? 'hero.webp' : `counselor-${k}.webp`);
/** 물어보기 상담사 넷(packages/shared/src/counselors.ts) + 궁합 화면의 연 + 타로 화면의 서 */
const COUNSELOR_KEYS: CounselorKey[] = [...CHAT_COUNSELORS, 'yeon', 'seo'];
const COUNSELOR_WHERE: Partial<Record<CounselorKey, string>> = { yeon: '궁합', seo: '타로' };

const FREE_CARD_LABEL: Record<FreeCardKey, string> = {
  today: '오늘의 운세',
  yearly: '신년 총운',
  compat: '궁합 점수',
  tarot: '오늘의 타로',
  tojeong: '토정비결',
  dream: '꿈해몽 사전',
  zodiac: '띠·별자리 운세',
  taekil: '좋은 날 고르기',
  manse: '만세력',
};

const GUIDE_BANNER_LABEL: Record<GuideBannerKey, string> = { basics: '사주 기초', accuracy: '계산 방법과 검증' };

const PRODUCT_CARD_LABEL: Record<ProductCardKey, string> = {
  mini: '첫 사주 미니 리포트',
  yearly: '신년운세',
  love: '연애·결혼운',
  compat: '사주 궁합',
  wealth: '재물·직업운',
  lifetime: '평생 사주분석서',
  tarot: '질문 타로',
  taekil: '택일',
};

export const COUNSELOR_ART: ArtItem[] = COUNSELOR_KEYS.map((k) => ({
  key: k,
  label: COUNSELOR_WHERE[k] ? `${COUNSELOR_LABEL[k]}(${COUNSELOR_WHERE[k]})` : COUNSELOR_LABEL[k],
  file: counselorFile(k),
}));
export const FREE_CARD_ART: ArtItem[] = FREE_CARD_KEYS.map((k) => ({ key: k, label: FREE_CARD_LABEL[k], file: `free-${k}.webp` }));
export const GUIDE_BANNER_ART: ArtItem[] = GUIDE_BANNER_KEYS.map((k) => ({ key: k, label: GUIDE_BANNER_LABEL[k], file: `guide-${k}.webp` }));
export const PRODUCT_CARD_ART: ArtItem[] = PRODUCT_CARDS.map((c) => ({ key: c.key, label: PRODUCT_CARD_LABEL[c.key], file: `${c.key}.webp` }));

/** 묶음별 그림 준비 상태 — 지금 번들 기준 */
export function artGroups(): ArtGroupStatus[] {
  return [
    {
      id: 'counselors',
      title: '상담사 그림',
      fallback: 'each',
      fallbackText: '남색 원에 달 아이콘으로',
      shownAsArt: true,
      doc: 'docs/COUNSELOR_ART.md',
      ...compareArt(COUNSELOR_ART, COUNSELOR_IMAGES),
    },
    {
      id: 'freeCards',
      title: '무료 카드(전체 운세)',
      fallback: 'all',
      fallbackText: '예전 버튼 묶음으로',
      shownAsArt: freeCardArtReady(),
      doc: 'docs/FREE_CARD_ART.md',
      ...compareArt(FREE_CARD_ART, FREE_CARD_IMAGES),
    },
    {
      id: 'guideBanners',
      title: '안내 배너(전체 운세)',
      fallback: 'all',
      fallbackText: '예전 한 줄 바로가기로',
      shownAsArt: guideBannerArtReady(),
      doc: 'docs/FREE_CARD_ART.md',
      ...compareArt(GUIDE_BANNER_ART, GUIDE_BANNER_IMAGES),
    },
    {
      id: 'productCards',
      title: '상품 카드',
      fallback: 'each',
      fallbackText: '남색 바탕에 달 아이콘으로',
      shownAsArt: true,
      doc: 'docs/COUNSELOR_ART.md',
      ...compareArt(PRODUCT_CARD_ART, PRODUCT_CARD_IMAGES),
    },
  ];
}
