import type { ProductDto } from '@saju/shared';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useProducts } from '@/hooks/queries';
import { track } from '@/lib/analytics';
import { t } from '@/lib/copy';
import { won } from '@/lib/format';
import { isNativeApp } from '@/lib/platform';
import { isBuyable } from '@/lib/products';
import { BottomSheet } from './BottomSheet';
import { TermsConsent } from './TermsConsent';
import { ProductPicker, defaultSelection, useEnsureSelection } from './ProductPicker';
import { SampleReportLink } from './SampleReportLink';
import { Button } from './ui';
import { friendlyMessage } from '@/lib/api';

/**
 * 결제 바텀시트 — 후보 상품 중 구매 가능한 것을 보여 주고, 선택한 상품으로 onPurchase 를 호출한다.
 * 결제 진행(로그인 확인 → 프로필 확보 → 결제창)은 호출한 화면이 담당한다.
 * 후보는 isBuyable(lib/products.ts)로 거른다 — 웹에서 결제창이 연결되지 않은 상품은 후보에서 빠져 기본 선택이 되지 않는다.
 */
export type PaywallDescribe = (product: ProductDto | undefined) => { title?: string; subtitle?: string; benefits?: string[] } | undefined;

export function PaywallSheet({
  open,
  onClose,
  productIds,
  name,
  subtitle,
  title,
  benefits,
  describe,
  notice,
  onPurchase,
}: {
  open: boolean;
  onClose: () => void;
  productIds: string[];
  name?: string;
  subtitle?: string;
  /** 시트 제목·혜택 목록을 화면에 맞게 바꿀 때 (타로 등) */
  title?: string;
  benefits?: string[];
  /** 고른 상품에 따라 제목·소제목·혜택 목록을 바꿀 때 — 돌려준 칸은 title·subtitle·benefits 속성보다 우선한다. 고른 상품이 없으면 undefined 를 받는다 */
  describe?: PaywallDescribe;
  /** 결제 전에 알려야 할 안내(예: 이미 가진 상품과 겹치는 범위) — 혜택 목록과 상품 목록 사이에 보여 준다 */
  notice?: string;
  onPurchase: (p: ProductDto) => Promise<void>;
}) {
  const { data: products } = useProducts();
  const candidates = (products ?? []).filter((p) => productIds.includes(p.id) && isBuyable(p)).sort((a, b) => productIds.indexOf(a.id) - productIds.indexOf(b.id));
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      track('paywall_viewed', { products: productIds.join(',') });
      setError(null);
    }
  }, [open, productIds]);
  // 닫혔다가 다시 열리면 선택을 첫 후보로 다시 맞춘다 — 다른 버튼(다른 productIds 차례)으로 다시 열었을 때 앞서 고른 상품이 남아 있지 않게
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSelected(defaultSelection(candidates));
  }
  // 첫 후보를 골라 둔다 — 화면이 넘긴 productIds 차례대로다. 화면은 누른 버튼에 적힌 상품(없으면 값싼 상품)을 맨 앞에 넘긴다
  useEnsureSelection(candidates, selected, setSelected);

  const product = candidates.find((c) => c.id === selected);
  // 고른 상품에 맞춘 제목·소제목·혜택 — 없으면 화면이 넘긴 고정 값을 쓴다
  const described = describe?.(product);
  const sheetTitle = described?.title ?? title;
  const sheetSubtitle = described?.subtitle ?? subtitle;
  const sheetBenefits = described?.benefits ?? benefits;
  const pay = async () => {
    if (!product) return;
    setBusy(true);
    setError(null);
    try {
      await onPurchase(product);
    } catch (e) {
      setError(friendlyMessage(e, t('payment.failBody')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={<span className="font-serif">{sheetTitle ?? (name ? t('paywall.sheetTitle', { name }) : t('paywall.sheetTitleDefault'))}</span>}
      footer={
        <div className="space-y-2">
          <Button block size="lg" loading={busy} disabled={!product} onClick={pay}>
            {product ? t('paywall.payButton', { price: won(product.price) }) : t('paywall.ctaNoPrice')}
          </Button>
          <TermsConsent className="text-center text-xs text-ink-3" />
        </div>
      }
    >
      {/* 기본 소제목은 평생 사주분석서의 범위라, 다른 상품을 골랐을 때는 내지 않는다(고른 상품의 설명은 목록에 나온다) */}
      {(sheetSubtitle ?? (product?.id === 'report_saju_lifetime' ? t('paywall.sheetSubtitle') : null)) && <p className="text-[15px] text-ink-2">{sheetSubtitle ?? t('paywall.sheetSubtitle')}</p>}
      <ul className="mt-4 space-y-2 text-[15px]">
        {(sheetBenefits ?? [t('paywall.benefitContinue'), t('paywall.benefitRevisit'), t('paywall.benefitDepth')]).map((b) => (
          <li key={b} className="flex items-start gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            {b}
          </li>
        ))}
      </ul>
      {notice && (
        <p role="note" className="mt-4 rounded-xl bg-subtle p-3 text-sm leading-relaxed text-ink-2">
          {notice}
        </p>
      )}

      {/* 후보가 여럿이면(단품·패키지, 질문권 10회·30회) 라디오로 골라 아래 버튼 하나로 결제한다 — 상점과 같은 목록 */}
      <ProductPicker products={candidates} value={selected} onChange={setSelected} label={t('store.pickLabel')} art={false} className="mt-5" />
      {products && candidates.length === 0 && <p className="mt-5 text-sm text-ink-3">{t('paywall.noneBuyable')}</p>}
      {/* 평생 사주분석서(또는 그것이 든 패키지)를 고르면 받을 문서의 견본을 먼저 볼 수 있게 한다 */}
      {product?.grants.includes('report:lifetime') && <SampleReportLink className="mt-3" />}

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-subtle p-3 text-sm text-danger">
          {error}
        </p>
      )}
      <p className="mt-4 text-xs text-ink-3">{t('paywall.previewKept')}</p>
      {isNativeApp() && <p className="mt-1 text-xs text-ink-3">{t('paywall.restoreWhere')}</p>}
    </BottomSheet>
  );
}
