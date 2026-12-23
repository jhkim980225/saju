import { toast } from '@/components/Toast';
import { isNativeApp } from '@/lib/platform';
import { printCurrentPage } from '@/native';

/**
 * PDF로 저장 — 웹은 브라우저 인쇄 → 'PDF로 저장', 앱은 시스템 인쇄 화면(native/print.ts).
 * 다크 테마여도 종이에는 밝은 테마로 찍는다.
 */
export async function printAsPdf(name: string) {
  const root = document.documentElement;
  const prev = root.dataset.theme;
  root.dataset.theme = 'light';
  const restore = () => {
    if (prev) root.dataset.theme = prev;
    else delete root.dataset.theme;
  };
  if (isNativeApp()) {
    // 인쇄 화면이 닫힐 때까지 웹뷰가 인쇄 원본이므로 그 뒤에 테마를 되돌린다
    try {
      await printCurrentPage(name);
    } catch {
      toast('PDF 저장 화면을 열지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      restore();
    }
    return;
  }
  const afterPrint = () => {
    restore();
    window.removeEventListener('afterprint', afterPrint);
  };
  window.addEventListener('afterprint', afterPrint);
  window.print();
}

/** 앱의 인쇄 화면에서 PDF 파일로 남기는 방법 */
export const APP_PDF_HINT = {
  android: "인쇄 화면에서 프린터를 'PDF로 저장'으로 고르면 파일로 남아요.",
  ios: "인쇄 화면 위쪽 공유 버튼에서 '파일에 저장'을 고르면 PDF로 남아요.",
} as const;
