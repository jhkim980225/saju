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

/* ── 카드 공통 — 그림이 카드 전체를 채우고(세로 3:4), 아래쪽을 밤하늘 남색으로 덮어 그 위에 흰 글자를 올린다 ── */

/** 그림 아래쪽을 남색으로 덮는 그라데이션(글자 읽기용) */
const CARD_SHADE = 'bg-[linear-gradient(to_bottom,rgba(6,11,36,0)_35%,rgba(6,11,36,0.78)_68%,#060b24_100%)]';
/** 그림 파일이 아직 없을 때의 밤하늘 바탕 */
const NIGHT_FILL = 'bg-[radial-gradient(120%_80%_at_50%_20%,#26306a_0%,#111a45_55%,#060b24_100%)]';

/* ── 상품 카드 8장 ── */

interface ProductCard {
  key: ProductCardKey;
  /** 기존 화면 — 사주가 필요한 상품은 그 화면이 저장한 사주가 없을 때 사주 입력으로 보낸다 */
  to: string;
  /** 가격을 읽을 서버 상품 ID(catalog.ts) */
  productId: () => string;
  isNew?: boolean;
}

/**
 * 연결 화면
 * - 미니 리포트·평생 사주분석서: 내 사주(/saju)의 잠금 풀이·사주분석서 결제 카드
 * - 연애·결혼운, 재물·직업운: 내 사주의 주제별 리포트 묶음(#topic-reports 로 내려간다)
 * - 신년운세·궁합·타로·택일: 각 화면의 무료 풀이 아래 결제 시트
 */
export const PRODUCT_CARDS: ProductCard[] = [
  { key: 'mini', to: '/saju', productId: () => 'report_saju_mini' },
  { key: 'yearly', to: '/yearly', productId: () => `report_newyear_${targetFortuneYear()}`, isNew: true },
  { key: 'love', to: '/saju#topic-reports', productId: () => 'report_love' },
  { key: 'compat', to: '/compatibility', productId: () => 'report_compat' },
  { key: 'wealth', to: '/saju#topic-reports', productId: () => 'report_career_wealth' },
  { key: 'lifetime', to: '/saju', productId: () => 'report_saju_lifetime' },
  { key: 'tarot', to: '/tarot', productId: () => 'tarot_question_3' },
  { key: 'taekil', to: '/taekil', productId: () => TAEKIL_PRODUCT_ID },
];

const cardName = (key: ProductCardKey) => t(`productCards.items.${key}.name`, { year: targetFortuneYear() });

/**
 * 그림 상품 카드 2열 격자 — 첫 화면과 전체 운세 위쪽.
 * 가격은 서버 상품 목록(useProducts)에서 읽고, 아직 오지 않았거나 판매하지 않는 상품이면 가격 칸만 비운다.
 * 가격은 고정이라 정가 취소선·할인 표시가 없다. 토스 미니앱 첫 버전에는 타로가 없다.
 * limit: 앞에서부터 이만큼만 보여 준다(오늘의 운세 맨 아래 '이런 운세는 어때요?' 등).
 */
export function ProductCardGrid({ title, className, limit }: { title?: string; className?: string; limit?: number }) {
  const { data: products } = useProducts();
  const titleId = useId();
  const cards = PRODUCT_CARDS.filter((c) => !(IS_TOSS && c.key === 'tarot')).slice(0, limit);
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
              <Link to={c.to} data-card={c.key} className={cx('relative block aspect-[3/4] overflow-hidden rounded-3xl text-white shadow-[0_8px_24px_rgba(6,11,36,0.18)] transition-[filter] hover:brightness-110', NIGHT_FILL)}>
                {PRODUCT_CARD_IMAGES[c.key] ? (
                  <img src={PRODUCT_CARD_IMAGES[c.key]} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  // 그림 파일이 아직 없으면 밤하늘에 달
                  <span aria-hidden className="absolute inset-x-0 top-[18%] grid place-items-center">
                    <Moon className="size-14 text-[#f2c66d]" strokeWidth={1.3} />
                  </span>
                )}
                <span aria-hidden className={cx('absolute inset-0', CARD_SHADE)} />
                {c.isNew && <span className="absolute left-3 top-3 rounded-full bg-[#e8c47c] px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#060b24]">{t('productCards.new')}</span>}
                <span className="absolute inset-x-0 bottom-0 block p-3.5">
                  <strong className="block text-[15px] font-bold leading-snug break-keep [text-shadow:0_1px_6px_rgba(6,11,36,0.6)]">{cardName(c.key)}</strong>
                  <span className="mt-1 block text-[12px] leading-snug text-white/80 break-keep">{t(`productCards.items.${c.key}.desc`)}</span>
                  {price && <span className="tabular mt-2 inline-block rounded-full bg-white/95 px-2.5 py-0.5 text-xs font-bold text-[#0e1538]">{price}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {cards.some((c) => PRODUCT_CARD_IMAGES[c.key]) && <p className="mt-2 text-right text-[11px] text-ink-3">{t('productCards.aiArt')}</p>}
    </section>
  );
}

/* ── 무료 배너 2개 — 밤하늘 바탕, 그림은 오른쪽, 흰 글자는 왼쪽 아래 ── */

const FREE_BANNERS: { key: FreeBannerKey; to: string }[] = [
  { key: 'today', to: '/today' },
  { key: 'ask', to: '/ask' },
];

/** 왼쪽 끝을 흐리게 지워 그림이 글자 쪽으로 자연스럽게 이어지게 한다 */
const BANNER_FADE: CSSProperties = {
  maskImage: 'linear-gradient(to right, transparent 0%, #000 40%)',
  WebkitMaskImage: 'linear-gradient(to right, transparent 0%, #000 40%)',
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
            <Link to={b.to} data-banner={b.key} className={cx('relative flex min-h-[8.5rem] overflow-hidden rounded-3xl text-white shadow-[0_8px_24px_rgba(6,11,36,0.18)] transition-[filter] hover:brightness-110', NIGHT_FILL)}>
              {FREE_BANNER_IMAGES[b.key] && <img src={FREE_BANNER_IMAGES[b.key]} alt="" loading="lazy" decoding="async" className="absolute inset-y-0 right-0 h-full w-[62%] object-cover" style={BANNER_FADE} />}
              <span className="relative mt-auto block w-[58%] p-4 pr-1">
                <span className="inline-block rounded-full bg-[#e8c47c] px-2.5 py-0.5 text-xs font-bold text-[#060b24]">{t(`productCards.free.items.${b.key}.tag`)}</span>
                <strong className="mt-1.5 block text-[17px] font-bold leading-snug">{t(`productCards.free.items.${b.key}.name`)}</strong>
                <span className="mt-0.5 block text-[13px] leading-snug text-white/80 break-keep">{t(`productCards.free.items.${b.key}.desc`)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
