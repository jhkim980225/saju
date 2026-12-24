import type { ProductDto, ReportCreateDto } from '@saju/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, FileText } from 'lucide-react';
import { useNavigate } from 'react-router';
import { qk } from '@/hooks/queries';
import { api, friendlyMessage } from '@/lib/api';
import { t } from '@/lib/copy';
import { won } from '@/lib/format';
import { isBuyable } from '@/lib/products';
import { toast } from './Toast';
import { Button, Card, cx } from './ui';

/**
 * 구매한 보고서 열기 — 결제 직후 서버가 미리 만들어 두므로 보통은 저장본을 바로 돌려준다.
 * 처음 만드는 경우에도 규칙 기반 본문을 바로 돌려주고, AI 다듬기는 보고서 화면에서 진행률과 함께 이어진다.
 */
export function useOpenReport() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: ReportCreateDto) => api.createReport(dto),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: qk.reports });
      // 받은 본문을 그대로 넘겨 보고서 화면이 다시 받지 않게 한다
      qc.setQueryData(['report', r.id], r);
      navigate(`/reports/${r.id}`);
    },
    onError: (e) => toast(friendlyMessage(e, t('error.server.title'))),
  });
}

/** 사주분석서(내 사주) · 신년운세 · 궁합 화면 아래에 두는 '보고서 열기' 카드 */
export function OpenReportCard({ dto, title, body, className = 'mt-6' }: { dto: ReportCreateDto; title: string; body: string; className?: string }) {
  const open = useOpenReport();
  return (
    <Card className={cx('border-line-strong lg:p-7', className)}>
      <div className="flex items-start gap-3">
        <FileText className="mt-0.5 size-6 shrink-0 text-ink-2" strokeWidth={1.5} aria-hidden />
        <div>
          <p className="font-serif text-lg font-semibold">{title}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-2">{body}</p>
        </div>
      </div>
      <Button block className="mt-4 lg:h-14 lg:text-[17px]" loading={open.isPending} onClick={() => open.mutate(dto)}>
        {open.isPending ? '리포트를 여는 중이에요' : '리포트 열기'}
      </Button>
    </Card>
  );
}

/**
 * PC(lg↑) 오른쪽 보조 영역의 리포트 안내 카드 — 상품 이름·설명·가격은 서버 상품 정보 그대로 쓴다.
 * 누르면 화면의 잠금 카드와 같은 결제 흐름(onClick)을 연다. 모바일에서는 그리지 않는다(hidden lg:flex).
 */
export function ReportCtaCard({ product, onClick, labelId }: { product: ProductDto; onClick: () => void; labelId: string }) {
  return (
    <section className="hidden rounded-3xl bg-action p-7 text-on-action lg:flex lg:flex-col lg:gap-3" aria-labelledby={labelId}>
      {product.badge && <span className="text-[13px] font-semibold opacity-80">{product.badge}</span>}
      <h2 id={labelId} className="font-serif text-[22px] font-bold">
        {product.name}
      </h2>
      <p className="text-sm leading-relaxed opacity-85">{product.description}</p>
      <button
        type="button"
        onClick={onClick}
        className="mt-2 inline-flex h-14 items-center justify-center gap-2 rounded-full bg-on-action px-6 text-base font-bold text-action transition-transform active:scale-[0.98]"
      >
        {isBuyable(product) ? t('paywall.cta', { price: won(product.price) }) : t('paywall.ctaNoPrice')}
        <ArrowRight className="size-5" aria-hidden />
      </button>
    </section>
  );
}
