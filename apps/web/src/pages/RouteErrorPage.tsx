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

const isJs = (r: Response) => r.ok && (r.headers.get('content-type') ?? '').includes('javascript');

/**
 * 실패한 코드 조각과 그 조각이 불러오는 조각을 서버에서 다시 받아 브라우저 캐시를 새것으로 바꿔 둔다.
 * 예전 서버는 배포 도중 아직 없는 조각을 요청받으면 첫 화면 HTML 을 1년 캐시로 내보냈고(2026-12-09 고침),
 * 그 HTML 을 저장한 브라우저는 새로 고침만으로는 낫지 않는다. cache: 'reload' 로 받으면 저장본이 새 응답으로 바뀐다
 */
export async function refreshChunkCache(error: unknown, fetchImpl: typeof fetch = fetch): Promise<number> {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const start = msg.match(/https?:\/\/[^\s'"]+?\.js/)?.[0];
  if (!start || new URL(start).origin !== window.location.origin) return 0;
  const seen = new Set<string>();
  const queue = [start];
  let replaced = 0;
  while (queue.length > 0 && seen.size < 40) {
    const u = queue.shift()!;
    if (seen.has(u)) continue;
    seen.add(u);
    try {
      let r = await fetchImpl(u);
      if (!isJs(r)) {
        r = await fetchImpl(u, { cache: 'reload' });
        replaced++;
      }
      if (!isJs(r)) continue;
      for (const m of (await r.text()).matchAll(/["'`]\.\/([\w.-]+\.js)["'`]/g)) queue.push(new URL(m[1]!, u).href);
    } catch {
      // 네트워크 오류면 그 조각은 건너뛴다 — 새로 고침 뒤 다시 받는다
    }
  }
  return replaced;
}

/** 캐시를 고친 뒤 새로 고침한다. 같은 탭에서 30초 안에 이미 한 번 했으면 다시 하지 않는다(무한 새로 고침 방지) */
async function reloadOnce(error: unknown): Promise<void> {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < 30_000) return;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return;
  }
  await Promise.race([refreshChunkCache(error), new Promise((r) => setTimeout(r, 5000))]);
  window.location.reload();
}

export function RouteErrorPage() {
  const error = useRouteError();
  const chunk = isChunkLoadError(error);

  useEffect(() => {
    console.error('[route-error]', error);
    if (chunk) void reloadOnce(error);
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
              <Button
                onClick={async () => {
                  if (chunk) await Promise.race([refreshChunkCache(error), new Promise((r) => setTimeout(r, 5000))]);
                  window.location.reload();
                }}
              >
                {t('error.page.reload')}
              </Button>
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
