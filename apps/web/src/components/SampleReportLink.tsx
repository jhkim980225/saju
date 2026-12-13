import { ChevronRight, FileText } from 'lucide-react';
import { Link } from 'react-router';
import { t } from '@/lib/copy';
import { cx } from './ui';

/**
 * 평생 사주분석서 견본(`/reports/sample`)으로 가는 줄 — 결제 시트·상점·결과 화면에서 9,900원을 내기 전에 받을 문서를 보여 준다.
 * 라디오 버튼(ProductPicker) 안에는 링크를 둘 수 없어 목록 아래에 따로 둔다.
 */
export function SampleReportLink({ className }: { className?: string }) {
  return (
    <Link to="/reports/sample" className={cx('flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-left hover:bg-subtle', className)}>
      <FileText className="size-5 shrink-0 text-gold" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{t('sampleReport.linkTitle')}</span>
        <span className="block text-sm leading-relaxed text-ink-3">{t('sampleReport.linkBody')}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden />
    </Link>
  );
}
