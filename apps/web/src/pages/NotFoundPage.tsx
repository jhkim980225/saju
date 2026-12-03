import { Link } from 'react-router';
import { Page } from '@/components/AppShell';
import { Button, EmptyState } from '@/components/ui';
import { t } from '@/lib/copy';

/** PC 에서 404 카드 아래에 보이는 주요 메뉴 */
const MAIN_LINKS: { to: string; label: string }[] = [
  { to: '/today', label: t('tabs.today') },
  { to: '/saju', label: t('tabs.mySaju') },
  { to: '/compatibility', label: t('tabs.compatibility') },
  { to: '/ask', label: t('tabs.ask') },
  { to: '/menu', label: '전체 운세' },
];

export function NotFoundPage() {
  return (
    <Page className="flex min-h-page items-center justify-center">
      {/* PC: 가운데 카드 + 주요 메뉴 링크. 모바일은 빈 화면 안내만 */}
      <div className="lg:w-full lg:max-w-[35rem] lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-8">
        <EmptyState
          title={t('error.notFound.title')}
          body={t('error.notFound.body')}
          action={
            <Link to="/">
              <Button>{t('error.notFound.cta')}</Button>
            </Link>
          }
        />
        <nav className="hidden border-t border-line pt-6 lg:block" aria-label={t('error.notFound.menuTitle')}>
          <p className="text-center text-sm font-semibold text-ink-3">{t('error.notFound.menuTitle')}</p>
          <ul className="mt-3 flex flex-wrap justify-center gap-2">
            {MAIN_LINKS.map((l) => (
              <li key={l.to}>
                <Link to={l.to} className="inline-flex h-10 items-center rounded-full border border-line-strong px-4 text-sm font-semibold transition-colors hover:border-ink-3">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </Page>
  );
}
