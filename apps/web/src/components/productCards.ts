/**
 * 첫 화면·전체 운세의 상품 카드와 무료 배너 그림 — 그림 경로는 이 파일에만 둔다.
 * 지금은 임시 SVG 이고, 나중에 같은 키 이름의 사진(.webp, 카드는 정사각형·배너는 가로 2:1)으로 바뀐다.
 * 그때는 아래 import 의 확장자만 바꾸면 된다. 화면은 그림을 모양(mask) 안에 object-cover 로 채운다.
 */
import askImg from '@/assets/cards/ask.svg';
import compatImg from '@/assets/cards/compat.svg';
import lifetimeImg from '@/assets/cards/lifetime.svg';
import loveImg from '@/assets/cards/love.svg';
import miniImg from '@/assets/cards/mini.svg';
import taekilImg from '@/assets/cards/taekil.svg';
import tarotImg from '@/assets/cards/tarot.svg';
import todayImg from '@/assets/cards/today.svg';
import wealthImg from '@/assets/cards/wealth.svg';
import yearlyImg from '@/assets/cards/yearly.svg';

export type ProductCardKey = 'mini' | 'yearly' | 'love' | 'compat' | 'wealth' | 'lifetime' | 'tarot' | 'taekil';
export type FreeBannerKey = 'ask' | 'today';

/** 상품 카드 그림(정사각형) */
export const PRODUCT_CARD_IMAGES: Record<ProductCardKey, string> = {
  mini: miniImg,
  yearly: yearlyImg,
  love: loveImg,
  compat: compatImg,
  wealth: wealthImg,
  lifetime: lifetimeImg,
  tarot: tarotImg,
  taekil: taekilImg,
};

/** 무료 배너 그림(가로 2:1) */
export const FREE_BANNER_IMAGES: Record<FreeBannerKey, string> = {
  ask: askImg,
  today: todayImg,
};
