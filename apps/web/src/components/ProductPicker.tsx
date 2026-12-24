import type { ProductDto } from '@saju/shared';
import { Moon } from 'lucide-react';
import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import { t } from '@/lib/copy';
import { won } from '@/lib/format';
import { isBuyable, isListed } from '@/lib/products';
import { FREE_BANNER_IMAGES, PRODUCT_CARD_IMAGES } from './productCards';
import { Badge, cx } from './ui';

/**
 * 지금 고를 수 있는 상품인가 — 출시 예정·이미 산 상품(계정당 1회 등)은 목록에 보이되 고를 수 없다.
 * 웹에서 결제창이 연결되지 않은 상품은 목록에도 보이지 않는다(lib/products.ts 의 isListed). 판정은 isBuyable 하나로 모은다
 */
export const isSelectable = isBuyable;

/**
 * 처음 골라 둘 상품 — 목록에서 고를 수 있는 첫 상품.
 * 서버 badge 를 기본값으로 삼지 않는다: '계정당 1회'처럼 추천이 아닌 배지도 있고,
 * 비싼 쪽을 미리 골라 두면 사용자가 모르고 더 큰 금액을 결제하게 될 수 있어서다. 서버 목록 차례(값싼 단품이 먼저)를 따른다.
 */
export const defaultSelection = (products: ProductDto[]) => products.find(isSelectable)?.id ?? null;

/**
 * 고른 값이 없거나 더는 고를 수 없게 되면(구매 완료 등) 기본 상품으로 되돌린다.
 * 상품 목록이 늦게 와도 첫 상품이 골라진 채로 보이게 하려고 화면이 아닌 여기서 맞춘다.
 */
export function useEnsureSelection(products: ProductDto[], selected: string | null, setSelected: (id: string | null) => void) {
  const fallback = defaultSelection(products);
  const valid = selected !== null && products.some((p) => p.id === selected && isSelectable(p));
  useEffect(() => {
    if (!valid && selected !== fallback) setSelected(fallback);
  }, [valid, selected, fallback, setSelected]);
}

/** 상품 그림(첫 화면 상품 카드와 같은 그림) — 권한 종류로 고른다. 그림이 없으면 남색 바탕에 달 */
function productArt(p: ProductDto): string | undefined {
  const g = p.grants;
  if (p.type === 'credit_pack') return FREE_BANNER_IMAGES.ask;
  if (g.some((x) => x.startsWith('report:yearly'))) return PRODUCT_CARD_IMAGES.yearly;
  if (g.includes('report:mini')) return PRODUCT_CARD_IMAGES.mini;
  if (g.includes('report:lifetime')) return PRODUCT_CARD_IMAGES.lifetime;
  if (g.includes('report:compatibility') || g.includes('report:compat_mini')) return PRODUCT_CARD_IMAGES.compat;
  if (g.includes('report:love')) return PRODUCT_CARD_IMAGES.love;
  if (g.includes('report:career_wealth')) return PRODUCT_CARD_IMAGES.wealth;
  if (g.some((x) => x.startsWith('tarot:'))) return PRODUCT_CARD_IMAGES.tarot;
  if (g.some((x) => x.startsWith('taekil:'))) return PRODUCT_CARD_IMAGES.taekil;
  return undefined;
}

/**
 * 상품 고르기 목록 — 한 줄에 그림·이름·배지·가격, 오른쪽에 라디오 원. 한 줄을 누르면 테두리가 강조되고 설명이 펼쳐진다.
 * 결제 버튼은 목록 아래에 하나만 두고(상점 묶음, 결제 시트 아래쪽) 고른 상품으로 결제한다.
 *
 * 접근성: role="radiogroup"/"radio" 와 WAI-ARIA 라디오 그룹 키보드 규칙 —
 * Tab 으로는 고른 줄 하나에만 들어오고, 화살표(위·아래·왼쪽·오른쪽)·Home·End 로 고를 수 있는 줄 사이를 옮기며 바로 고른다.
 * 고를 수 없는 줄(구매 완료·준비 중)은 건너뛴다.
 * 가격은 고정이라 정가 취소선·할인 표시가 없다. 금액은 서버 상품 목록(catalog.ts) 값 그대로다.
 */
export function ProductPicker({
  products,
  value,
  onChange,
  label,
  labelledBy,
  art = true,
  itemId,
  className,
}: {
  products: ProductDto[];
  value: string | null;
  onChange: (id: string) => void;
  /** 목록 이름 — labelledBy(묶음 제목 id)가 없을 때 */
  label?: string;
  labelledBy?: string;
  /** 줄 왼쪽 상품 그림 — 좁은 결제 시트에서는 끈다 */
  art?: boolean;
  /** 줄에 DOM id 를 준다 — 상점의 #credits 처럼 주소로 특정 상품에 바로 올 때 */
  itemId?: (p: ProductDto) => string | undefined;
  className?: string;
}) {
  const baseId = useId();
  const refs = useRef(new Map<string, HTMLButtonElement>());
  // 웹에서 결제창이 연결되지 않은 상품은 그리지 않는다 — 골라도 주문이 만들어지지 않는다
  const listed = products.filter(isListed);
  const selectable = listed.filter(isSelectable);
  // Tab 으로 들어올 줄 — 고른 줄, 없으면 고를 수 있는 첫 줄
  const tabStop = selectable.some((p) => p.id === value) ? value : (selectable[0]?.id ?? null);

  const move = (e: KeyboardEvent<HTMLButtonElement>, from: string) => {
    const i = selectable.findIndex((p) => p.id === from);
    const n = selectable.length;
    if (i < 0 || n === 0) return;
    let next: number | null = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = (i + 1) % n;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = (i - 1 + n) % n;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    if (next === null) return;
    e.preventDefault();
    const id = selectable[next]!.id;
    onChange(id);
    refs.current.get(id)?.focus();
  };

  return (
    <div role="radiogroup" aria-label={labelledBy ? undefined : label} aria-labelledby={labelledBy} className={cx('space-y-2', className)}>
      {listed.map((p) => {
        const on = value === p.id;
        const can = isSelectable(p);
        const id = `${baseId}-${p.id}`;
        const src = art ? productArt(p) : undefined;
        const status = p.comingSoon ? t('store.comingSoon') : !p.purchasable ? t('store.purchased') : null;
        return (
          <button
            key={p.id}
            id={itemId?.(p)}
            ref={(el) => {
              if (el) refs.current.set(p.id, el);
              else refs.current.delete(p.id);
            }}
            type="button"
            role="radio"
            aria-checked={on}
            aria-labelledby={`${id}-name ${id}-price`}
            aria-describedby={on ? `${id}-desc` : undefined}
            disabled={!can}
            tabIndex={p.id === tabStop ? 0 : -1}
            onClick={() => onChange(p.id)}
            onKeyDown={(e) => move(e, p.id)}
            className={cx(
              'block w-full scroll-mt-24 rounded-2xl border p-3.5 text-left transition-colors disabled:cursor-not-allowed',
              on ? 'border-focus bg-subtle shadow-[inset_0_0_0_1px_var(--focus)]' : 'border-line bg-surface enabled:hover:border-line-strong',
              !can && 'opacity-60',
            )}
          >
            <span className="flex items-center gap-3">
              {art && (
                <span aria-hidden className="relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#0e1538]">
                  {src ? <img src={src} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" /> : <Moon className="size-5 text-[#e8c47c]" strokeWidth={1.5} />}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span id={`${id}-name`} className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold leading-snug break-keep">
                  {p.name}
                  {p.badge && <Badge tone="gold">{p.badge}</Badge>}
                  {p.comingSoon && <Badge>{t('store.comingSoonBadge')}</Badge>}
                </span>
                <span id={`${id}-price`} className="mt-0.5 flex items-baseline gap-2">
                  <span className="tabular font-bold">{won(p.price)}</span>
                  {status && <span className="text-sm text-ink-3">{status}</span>}
                </span>
              </span>
              <span
                aria-hidden
                className={cx('grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors', on ? 'border-focus' : can ? 'border-line-strong' : 'border-line')}
              >
                {on && <span className="size-3 rounded-full bg-focus" />}
              </span>
            </span>
            {on && (
              <span id={`${id}-desc`} className="mt-2.5 block text-sm leading-relaxed text-ink-2">
                {p.description}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
