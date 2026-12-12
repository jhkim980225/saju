import { TAEKIL_PRODUCT_ID } from '@saju/shared';
import type { CSSProperties } from 'react';
import { Moon } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import { useProducts } from '@/hooks/queries';
import { t } from '@/lib/copy';
import { targetFortuneYear, won } from '@/lib/format';
import { IS_TOSS } from '@/lib/platform';
import { FREE_BANNER_IMAGES, PRODUCT_CARD_IMAGES, type FreeBannerKey, type ProductCardKey } from './productCards';
import { cx } from './ui';

/* ── 그림 모양 — 0~100 좌표의 SVG 를 CSS mask 로 씌운다. 카드마다 다른 모양으로 자른다 ── */

type Shape = 'circle' | 'star' | 'heart' | 'peaks' | 'leaf' | 'rounded' | 'arch' | 'cloud';

const SHAPE_SVG: Record<Shape, string> = {
  circle: "<circle cx='50' cy='50' r='50'/>",
  // 끝을 둥글린 통통한 다섯 꼭짓점 별(안쪽 반지름을 크게 잡아 그림이 덜 잘리게) — 선을 같은 색으로 둘러 모서리를 둥글게 한다
  star: "<path d='M50 5 L67.6 28.7 L95.6 38.2 L78.5 62.3 L78.2 91.8 L50 83 L21.8 91.8 L21.5 62.3 L4.4 38.2 L32.4 28.7 Z' stroke='black' stroke-width='10' stroke-linejoin='round'/>",
  heart: "<path d='M50 96 C22 76 1 58 1 33 C1 14 15 2 31 2 C41 2 47 8 50 15 C53 8 59 2 69 2 C85 2 99 14 99 33 C99 58 78 76 50 96 Z'/>",
  // 두 봉우리 — 위가 둥근 두 언덕을 나란히. 가운데 골을 얕게 해 그림 한가운데가 잘리지 않게 한다
  peaks: "<path d='M0 100 V26 A25 20 0 0 1 50 26 A25 20 0 0 1 100 26 V100 Z'/>",
  // 마주 보는 두 모서리만 크게 둥글린 잎 모양
  leaf: "<path d='M0 100 V42 A42 42 0 0 1 42 0 H100 V58 A42 42 0 0 1 58 100 Z'/>",
  rounded: "<rect width='100' height='100' rx='24'/>",
  arch: "<path d='M0 100 V50 A50 50 0 0 1 100 50 V100 Z'/>",
  cloud: "<circle cx='30' cy='56' r='26'/><circle cx='56' cy='38' r='32'/><circle cx='76' cy='62' r='24'/><rect x='4' y='60' width='92' height='38' rx='19'/>",
};

function maskStyle(shape: Shape): CSSProperties {
  const url = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'>${SHAPE_SVG[shape]}</svg>`)}")`;
  const common = { maskSize: '100% 100%', maskRepeat: 'no-repeat', maskPosition: 'center' } as const;
  return {
    maskImage: url,
    WebkitMaskImage: url,
    ...common,
    WebkitMaskSize: common.maskSize,
    WebkitMaskRepeat: common.maskRepeat,
    WebkitMaskPosition: common.maskPosition,
  };
}

/** 모양별 mask 스타일 — 한 번만 만든다 */
const MASKS = Object.fromEntries((Object.keys(SHAPE_SVG) as Shape[]).map((k) => [k, maskStyle(k)])) as Record<Shape, CSSProperties>;

/* ── 카드 바탕색 — 밝은 화면은 파스텔 그대로, 밤하늘은 같은 색을 카드 바탕(--surface)에 조금만 섞는다 ── */

const TINT_CLASS = 'bg-[var(--tint)] dark:bg-[color-mix(in_oklab,var(--tint)_16%,var(--surface))]';
const tintStyle = (tint: string) => ({ '--tint': tint }) as CSSProperties;

/* ── 상품 카드 8장 ── */

interface ProductCard {
  key: ProductCardKey;
  /** 기존 화면 — 사주가 필요한 상품은 그 화면이 저장한 사주가 없을 때 사주 입력으로 보낸다 */
  to: string;
  /** 가격을 읽을 서버 상품 ID(catalog.ts) */
  productId: () => string;
  shape: Shape;
  tint: string;
  isNew?: boolean;
}

/**
 * 연결 화면
 * - 미니 리포트·평생 사주분석서: 내 사주(/saju)의 잠금 풀이·사주분석서 결제 카드
 * - 연애·결혼운, 재물·직업운: 내 사주의 주제별 리포트 묶음(#topic-reports 로 내려간다)
 * - 신년운세·궁합·타로·택일: 각 화면의 무료 풀이 아래 결제 시트
 */
export const PRODUCT_CARDS: ProductCard[] = [
  { key: 'mini', to: '/saju', productId: () => 'report_saju_mini', shape: 'circle', tint: '#fff2cc' },
  { key: 'yearly', to: '/yearly', productId: () => `report_newyear_${targetFortuneYear()}`, shape: 'star', tint: '#ffe2d1', isNew: true },
  { key: 'love', to: '/saju#topic-reports', productId: () => 'report_love', shape: 'heart', tint: '#ffe1ea' },
  { key: 'compat', to: '/compatibility', productId: () => 'report_compat', shape: 'peaks', tint: '#f1e4ff' },
  { key: 'wealth', to: '/saju#topic-reports', productId: () => 'report_career_wealth', shape: 'leaf', tint: '#dcf2e3' },
  { key: 'lifetime', to: '/saju', productId: () => 'report_saju_lifetime', shape: 'rounded', tint: '#deebff' },
  { key: 'tarot', to: '/tarot', productId: () => 'tarot_question_3', shape: 'arch', tint: '#e4e4fb' },
  { key: 'taekil', to: '/taekil', productId: () => TAEKIL_PRODUCT_ID, shape: 'cloud', tint: '#ddf1f3' },
];

const cardName = (key: ProductCardKey) => t(`productCards.items.${key}.name`, { year: targetFortuneYear() });

/**
 * 그림 상품 카드 2열 격자 — 첫 화면과 전체 운세 위쪽.
 * 가격은 서버 상품 목록(useProducts)에서 읽고, 아직 오지 않았거나 판매하지 않는 상품이면 가격 칸만 비운다.
 * 가격은 고정이라 정가 취소선·할인 표시가 없다. 토스 미니앱 첫 버전에는 타로가 없다.
 */
export function ProductCardGrid({ title, className }: { title?: string; className?: string }) {
  const { data: products } = useProducts();
  const titleId = useId();
  const cards = PRODUCT_CARDS.filter((c) => !(IS_TOSS && c.key === 'tarot'));
  return (
    <section className={className} aria-labelledby={titleId}>
      <h2 id={titleId} className="text-lg font-semibold">
        {title ?? t('productCards.title')}
      </h2>
      <ul className="mt-3 grid grid-cols-2 gap-3" aria-label={t('productCards.listLabel')}>
        {cards.map((c) => {
          const product = products?.find((p) => p.id === c.productId());
          const price = product && !product.comingSoon ? won(product.price) : null;
          return (
            <li key={c.key}>
              <Link to={c.to} data-card={c.key} className={cx('flex h-full flex-col rounded-3xl p-3 pb-4 transition-[filter] hover:brightness-[0.97]', TINT_CLASS)} style={tintStyle(c.tint)}>
                <span className="relative block px-2 pt-1">
                  {PRODUCT_CARD_IMAGES[c.key] ? (
                    <img src={PRODUCT_CARD_IMAGES[c.key]} alt="" loading="lazy" decoding="async" className="block aspect-square w-full object-cover" style={MASKS[c.shape]} />
                  ) : (
                    // 그림 파일이 아직 없으면 같은 모양 안에 남색 밤하늘과 달
                    <span aria-hidden className="grid aspect-square w-full place-items-center bg-gradient-to-b from-[#1b2452] to-[#0e1538]" style={MASKS[c.shape]}>
                      <Moon className="size-1/3 text-[#f2c66d]" strokeWidth={1.4} />
                    </span>
                  )}
                  {c.isNew && <span className="absolute left-0 top-0 rounded-full bg-action px-2 py-0.5 text-[11px] font-bold tracking-wide text-on-action">{t('productCards.new')}</span>}
                </span>
                <span className="mt-3 flex items-start justify-between gap-1.5">
                  <strong className="min-w-0 text-[15px] font-bold leading-snug break-keep">{cardName(c.key)}</strong>
                  {price && <span className="tabular shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-[#0e1538] shadow-[0_1px_3px_rgba(14,21,56,0.12)]">{price}</span>}
                </span>
                <span className="mt-1.5 text-[13px] leading-snug text-ink-2 break-keep">{t(`productCards.items.${c.key}.desc`)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {cards.some((c) => PRODUCT_CARD_IMAGES[c.key]) && <p className="mt-2 text-right text-[11px] text-ink-3">{t('productCards.aiArt')}</p>}
    </section>
  );
}

/* ── 무료 배너 2개 — 그림은 오른쪽, 글자는 왼쪽 아래 ── */

const FREE_BANNERS: { key: FreeBannerKey; to: string; tint: string }[] = [
  { key: 'today', to: '/today', tint: '#fff0d6' },
  { key: 'ask', to: '/ask', tint: '#e6ecff' },
];

/** 왼쪽 끝을 흐리게 지워 그림이 글자 쪽으로 자연스럽게 이어지게 한다 */
const BANNER_FADE: CSSProperties = {
  maskImage: 'linear-gradient(to right, transparent 0%, #000 45%)',
  WebkitMaskImage: 'linear-gradient(to right, transparent 0%, #000 45%)',
};

export function FreeBanners({ className }: { className?: string }) {
  const titleId = useId();
  // 토스 미니앱 첫 버전에는 AI 상담이 없다
  const banners = FREE_BANNERS.filter((b) => !(IS_TOSS && b.key === 'ask'));
  return (
    <section className={className} aria-labelledby={titleId}>
      <h2 id={titleId} className="text-lg font-semibold">
        {t('productCards.free.title')}
      </h2>
      <ul className="mt-3 space-y-3">
        {banners.map((b) => (
          <li key={b.key}>
            <Link to={b.to} data-banner={b.key} className={cx('relative flex min-h-[8.5rem] overflow-hidden rounded-3xl transition-[filter] hover:brightness-[0.97]', TINT_CLASS)} style={tintStyle(b.tint)}>
              {FREE_BANNER_IMAGES[b.key] && <img src={FREE_BANNER_IMAGES[b.key]} alt="" loading="lazy" decoding="async" className="absolute inset-y-0 right-0 h-full w-[56%] object-cover" style={BANNER_FADE} />}
              <span className="relative mt-auto block w-[58%] p-4 pr-1">
                <span className="inline-block rounded-full bg-wood-soft px-2.5 py-0.5 text-xs font-bold text-wood-ink">{t(`productCards.free.items.${b.key}.tag`)}</span>
                <strong className="mt-1.5 block text-[17px] font-bold leading-snug">{t(`productCards.free.items.${b.key}.name`)}</strong>
                <span className="mt-0.5 block text-[13px] leading-snug text-ink-2 break-keep">{t(`productCards.free.items.${b.key}.desc`)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
