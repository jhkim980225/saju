/**
 * 결과 이미지 카드(1080×1920 PNG) 저장·공유 — 파일 공유(navigator.share files) → PNG 내려받기 순이다.
 *  - 앱(Capacitor)의 @capacitor/share 는 기기 파일 경로만 받는데 파일 저장 플러그인이 없으므로, 웹뷰가 Web Share API 파일 공유를
 *    지원할 때만 쓴다(iOS WKWebView). Android WebView 는 navigator.share 가 없어 앱에서는 선택지를 숨긴다.
 *  - 분석 이벤트: share {channel: 'image', kind: 'saju' | 'compat', via: 'file' | 'download'} — 개인정보 없음.
 * 토스 빌드에서는 공유 시트(components/ShareSheet)가 바뀌어 이 파일을 쓰지 않는다.
 */
import { track } from './analytics';
import { isNativeApp } from './platform';
import { appWebOrigin } from '../native/env';

/**
 * 공유할 주소 — 앱 웹뷰에서 window.location.origin 으로 만든 주소(capacitor://localhost/…, https://localhost/…)는
 * 받은 사람이 열 수 없으므로 서비스 주소로 바꾼다. 웹에서는 그대로 둔다.
 */
export function publicUrl(url: string): string {
  if (!isNativeApp() || typeof window === 'undefined') return url;
  const origin = window.location.origin;
  return url.startsWith(origin) ? `${appWebOrigin()}${url.slice(origin.length)}` : url;
}

// ---------------------------------------------------------------------------
// 결과 이미지 카드 — 파일 공유 또는 PNG 내려받기
// ---------------------------------------------------------------------------

/** 이 브라우저·웹뷰가 이미지 파일 공유(Web Share API Level 2)를 지원하는지 */
export function canShareImageFile(): boolean {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function' || typeof File === 'undefined') return false;
    return navigator.canShare({ files: [new File([new Uint8Array(8)], 'card.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
}

/**
 * 공유 시트에 '이미지 저장'을 보여 줄지.
 * 웹은 파일 공유가 안 되어도 PNG 로 내려받을 수 있어 늘 보여 준다. 앱 웹뷰는 내려받기가 동작하지 않으므로
 * 파일 공유를 지원할 때만 보여 준다(Android WebView 는 navigator.share 가 없어 숨겨진다).
 */
export function imageCardAvailable(): boolean {
  if (typeof document === 'undefined' || typeof HTMLCanvasElement === 'undefined') return false;
  return isNativeApp() ? canShareImageFile() : true;
}

/** PNG 내려받기가 동작하는 환경인지(앱 웹뷰는 a[download] 를 처리하지 않는다) */
export function imageDownloadAvailable(): boolean {
  return !isNativeApp();
}

/** 이미지 파일 공유 — 'shared' | 'cancelled'(사용자가 닫음) | 'failed'(지원 안 함·사용자 동작 만료 등) */
export async function shareImage(file: File, p: { title: string; text: string; url: string; kind: string }): Promise<'shared' | 'cancelled' | 'failed'> {
  if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare?.({ files: [file] })) return 'failed';
  try {
    // 주소는 글에 붙여 보낸다 — url 을 따로 넘기면 파일을 버리고 주소만 받는 앱이 있다
    await navigator.share({ files: [file], title: p.title, text: `${p.text}\n${publicUrl(p.url)}` });
    track('share', { channel: 'image', kind: p.kind, via: 'file' });
    return 'shared';
  } catch (e) {
    return (e as { name?: string } | null)?.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

/** PNG 내려받기 */
export function downloadImage(blob: Blob, fileName: string, kind: string): boolean {
  try {
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = fileName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    // 내려받기가 시작될 시간을 두고 주소를 푼다
    setTimeout(() => URL.revokeObjectURL(href), 30_000);
    track('share', { channel: 'image', kind, via: 'download' });
    return true;
  } catch {
    return false;
  }
}
