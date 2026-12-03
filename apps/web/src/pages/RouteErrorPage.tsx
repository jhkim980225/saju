import { useEffect } from 'react';
import { useRouteError } from 'react-router';
import { Page } from '@/components/AppShell';
import { Button, EmptyState } from '@/components/ui';
import { t } from '@/lib/copy';

/**
 * 화면을 그리다 난 오류를 받는 라우트 오류 화면(루트 라우트의 errorElement).
 * 이 화면이 없으면 React Router 기본 화면이 오류 메시지와 스택(코드 위치)을 그대로 보여 준다.
 * 사용자에게는 쉬운 안내와 새로 고침·처음으로 버튼만 보이고, 오류 내용은 개발자 도구 콘솔에만 남긴다.
 */

const RELOAD_KEY = 'yd.chunkReloadAt';

/** 배포 뒤 예전 화면이 지워진 코드 조각(chunk)을 불러오다 실패한 경우 — 새로 고침하면 새 버전으로 해결된다 */
export function isChunkLoadError(e: unknown): boolean {
  const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e ?? '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk \S+ failed|is not a valid JavaScript MIME type/i.test(msg);
}

/** 같은 탭에서 30초 안에 이미 한 번 새로 고침했으면 다시 하지 않는다(무한 새로 고침 방지) */
function reloadOnce(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < 30_000) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

export function RouteErrorPage() {
  const error = useRouteError();
  const chunk = isChunkLoadError(error);

  useEffect(() => {
    console.error('[route-error]', error);
    if (chunk) reloadOnce();
  }, [error, chunk]);

  return (
    <Page className="flex min-h-page items-center justify-center">
      {/* PC: 가운데 카드. 모바일은 상자 없이(display: contents) 그대로 */}
      <div className="contents lg:block lg:w-full lg:max-w-[30rem] lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:px-6">
        <EmptyState
          title={t('error.page.title')}
          body={t('error.page.body')}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => window.location.reload()}>{t('error.page.reload')}</Button>
              <Button variant="secondary" onClick={() => window.location.assign('/')}>
                {t('error.page.home')}
              </Button>
            </div>
          }
        />
      </div>
    </Page>
  );
}
