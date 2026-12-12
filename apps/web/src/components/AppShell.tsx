import { CalendarDays, CircleUserRound, HeartHandshake, House, MessageCircleQuestion, ScrollText } from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { t } from '@/lib/copy';
import { IS_TOSS, isNativeApp } from '@/lib/platform';
import { PAGE_WIDTH, cx, type PageWidth } from './ui';

// 첫 탭: 웹은 첫 화면(/)으로 간다. 앱·토스는 첫 화면이 오늘의 운세라 그대로 /today
const FIRST_TAB = !isNativeApp() && !IS_TOSS ? { to: '/', label: t('tabs.home'), icon: House } : { to: '/today', label: t('tabs.today'), icon: CalendarDays };

const TABS = [
  FIRST_TAB,
  { to: '/saju', label: t('tabs.mySaju'), icon: ScrollText },
  { to: '/compatibility', label: t('tabs.compatibility'), icon: HeartHandshake },
  { to: '/ask', label: t('tabs.ask'), icon: MessageCircleQuestion },
  { to: '/my', label: t('tabs.my'), icon: CircleUserRound },
];

/**
 * 하단 탭 레이아웃 — 화면 아래에 떠 있는 둥근 알약 모양 탭(높이 64px, 아래 여백 12px + safe-area).
 * 아이콘만 보이고, 탭 이름은 화면 읽기 프로그램용으로만 둔다. PC 도 모바일 틀 안에 같은 탭을 그린다
 */
export function TabLayout() {
  // 타로는 물어보기 탭 안의 '타로로 묻기'
  const { pathname } = useLocation();
  const askActive = pathname.startsWith('/tarot');
  return (
    <div className="min-h-page pb-[calc(96px+env(safe-area-inset-bottom))]">
      <Outlet />
      <nav className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-5 pb-[calc(12px+env(safe-area-inset-bottom))] print:hidden" aria-label="주요 메뉴">
        <ul className="pointer-events-auto mx-auto grid h-16 max-w-[22rem] grid-cols-5 rounded-full border border-line bg-surface/95 px-2 shadow-[0_8px_28px_rgba(31,29,26,0.14)] backdrop-blur">
          {TABS.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={to === '/'}
                title={label}
                className={({ isActive }) =>
                  cx('flex h-full items-center justify-center rounded-full transition-colors', isActive || (to === '/ask' && askActive) ? 'text-ink' : 'text-ink-3/60 hover:text-ink-2')
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className="size-7" strokeWidth={isActive || (to === '/ask' && askActive) ? 2.4 : 1.8} aria-hidden />
                    <span className="sr-only">{label}</span>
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
