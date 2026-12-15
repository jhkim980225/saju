import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { t } from '@/lib/copy';
import { useSheetHistory } from '@/lib/tossBridge';

/** 바텀시트 — ESC/배경 탭/닫기 버튼으로 닫힘. size="wide" 는 PC 에서 긴 글을 읽는 넓은 팝업, 최대 높이 90% (앱 뒤로가기는 native 계층에서 연결). 데스크톱은 가운데 대화상자 */
export function BottomSheet({ open, onClose, title, children, footer, size = 'default' }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'default' | 'wide' }) {
  const panel = useRef<HTMLDivElement>(null);
  // 화면 읽기 프로그램이 시트 제목을 대화 상자 이름으로 읽게
  const titleId = useId();
  // 토스 미니앱: 뒤로가기를 누르면 화면은 그대로 두고 시트만 닫는다(웹·앱 빌드에서는 아무 일도 하지 않는다)
  useSheetHistory(open, onClose);
  useEffect(() => {
    if (!open) return;
    // 시트 위에 시트가 겹쳐 열렸으면(팝업 안 입력 폼의 '시간대로 고르기' 등) 맨 위 시트만 닫는다
    const isTop = () => {
      const all = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      return Boolean(panel.current && all[all.length - 1]?.contains(panel.current));
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && isTop() && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    const onBack = () => isTop() && onClose();
    window.addEventListener('yd:back', onBack);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('yd:back', onBack);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-center lg:p-8" role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined}>
      <button type="button" aria-label={t('a11y.closeSheet')} className="animate-fade absolute inset-0 bg-[var(--scrim)]" onClick={onClose} />
      <div
        ref={panel}
        tabIndex={-1}
        className={`animate-sheet safe-bottom relative flex max-h-[90dvh] w-full max-w-xl flex-col rounded-t-3xl bg-surface shadow-[0_-8px_24px_rgba(31,29,26,0.08)] outline-none lg:rounded-3xl lg:pb-2 lg:shadow-[0_16px_48px_rgba(31,29,26,0.16)] lg:[animation-name:fade-in] ${size === 'wide' ? 'lg:max-h-[88dvh] lg:max-w-2xl' : 'lg:max-h-[80dvh] lg:max-w-lg'}`}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-line-strong lg:hidden" aria-hidden />
        <div className="flex items-start gap-2 px-5 pt-3 lg:pt-5">
          <div id={titleId} className="flex-1 pt-1 text-lg font-semibold">
            {title}
          </div>
          <button type="button" aria-label={t('a11y.closeSheet')} onClick={onClose} className="grid size-10 place-items-center rounded-full text-ink-3 hover:bg-subtle">
            <X className="size-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-4 pt-2">{children}</div>
        {footer && <div className="border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
