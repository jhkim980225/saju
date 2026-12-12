import { CalendarDays, CircleUserRound, HeartHandshake, MessageCircleQuestion, ScrollText } from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { t } from '@/lib/copy';
import { PAGE_WIDTH, cx, type PageWidth } from './ui';

const TABS = [
  { to: '/today', label: t('tabs.today'), icon: CalendarDays },
  { to: '/saju', label: t('tabs.mySaju'), icon: ScrollText },
  { to: '/compatibility', label: t('tabs.compatibility'), icon: HeartHandshake },
  { to: '/ask', label: t('tabs.ask'), icon: MessageCircleQuestion },
  { to: '/my', label: t('tabs.my'), icon: CircleUserRound },
];

/** 하단 탭 레이아웃 (탭바 49pt + safe-area). PC 도 모바일 틀 안에 같은 하단 탭을 그린다 */
export function TabLayout() {
  // 타로는 물어보기 탭 안의 '타로로 묻기'
  const { pathname } = useLocation();
  const askActive = pathname.startsWith('/tarot');
  return (
    <div className="min-h-page pb-[calc(64px+env(safe-area-inset-bottom))]">
      <Outlet />
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas/95 backdrop-blur print:hidden" aria-label="주요 메뉴">
        <ul className="mx-auto grid h-16 max-w-xl grid-cols-5">
          {TABS.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                className={({ isActive }) => cx('flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium', isActive || (to === '/ask' && askActive) ? 'text-gold' : 'text-ink-3')}
              >
                {({ isActive }) => (
                  <>
                    <Icon className="size-6" strokeWidth={isActive || (to === '/ask' && askActive) ? 2 : 1.5} aria-hidden />
                    {label}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

/** 페이지 본문 컨테이너 (좌우 20px. width 의 lg: 폭은 모바일 틀에서는 효과가 없다) */
export function Page({ children, className, width = 'narrow' }: { children: React.ReactNode; className?: string; width?: PageWidth }) {
  return <main className={cx('mx-auto w-full px-5', PAGE_WIDTH[width], className)}>{children}</main>;
}
