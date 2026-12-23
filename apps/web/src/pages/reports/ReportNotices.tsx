import type { ReportDto } from '@saju/shared';
import { FileText, Loader2 } from 'lucide-react';
import { Link } from 'react-router';
import { Card } from '@/components/ui';
import { t } from '@/lib/copy';

/** AI 가 문장을 다듬는 동안의 진행 안내 — 진행 수를 알면 막대와 함께 보여 준다 */
export function PolishingNotice({ progress }: { progress: ReportDto['progress'] }) {
  const known = progress !== null && progress.total > 0;
  return (
    <div className="mt-4 rounded-2xl border border-line bg-surface p-4 print:hidden">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <Loader2 className="size-4 animate-spin text-ink-3" aria-hidden />
        AI가 문장을 다듬고 있어요
        {known && (
          <span className="tabular ml-auto text-ink-3">
            {progress.done}/{progress.total}
          </span>
        )}
      </p>
      <div
        role="progressbar"
        aria-label="AI 문장 다듬기 진행"
        aria-valuemin={0}
        aria-valuemax={known ? progress.total : undefined}
        aria-valuenow={known ? progress.done : undefined}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-subtle"
      >
        <div className="h-full rounded-full bg-action transition-[width] duration-500" style={{ width: known ? `${Math.round((progress.done / progress.total) * 100)}%` : '0%' }} />
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-2">기본 풀이부터 읽어 보세요. 문장 정리가 끝나면 바꿔 드려요.</p>
    </div>
  );
}

/** 견본 머리말 — 누구의 사주인지, 실제로 받게 되는 문서와 무엇이 같은지 */
export function SampleNotice({ subject }: { subject: string }) {
  return (
    <div className="mt-3 rounded-2xl border border-gold/40 bg-surface p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-gold">
        <FileText className="size-4" aria-hidden />
        {t('sampleReport.badge')}
      </p>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{t('sampleReport.notice', { subject })}</p>
    </div>
  );
}

/** 견본 맨 아래 — 내 사주로 받아 보러 상점의 평생 사주분석서로 */
export function SampleBuyCard() {
  return (
    <Card className="mt-8 border-line-strong">
      <p className="font-serif text-lg font-semibold">{t('sampleReport.ctaTitle')}</p>
      <p className="mt-1 text-sm leading-relaxed text-ink-2">{t('sampleReport.ctaBody')}</p>
      <Link to="/store?product=report_saju_lifetime" className="mt-4 inline-flex h-12 w-full items-center justify-center rounded-full bg-action font-semibold text-on-action">
        {t('sampleReport.ctaButton')}
      </Link>
    </Card>
  );
}
