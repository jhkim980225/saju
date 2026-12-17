/**
 * 관리자 화면 틀(/admin/*) — PC 는 왼쪽 사이드바, 모바일은 위쪽 메뉴 줄. 서비스의 하단 탭·사이드 메뉴는 쓰지 않는다.
 * 관리자 계정(role admin)이 아니면 메뉴 대신 관리자 로그인 칸만 보인다. 서버도 모든 /admin API 에서 관리자인지 다시 확인한다.
 */
import { Activity, ArrowLeft, ClipboardCheck, Inbox, LayoutDashboard, Megaphone, MessagesSquare, Receipt, Ticket, UserRound, Users } from 'lucide-react';
import { Suspense } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { Spinner, cx } from '@/components/ui';
import { isMember, useSession } from '@/lib/session';
import { AdminLogin } from './ui';

const NAV = [
  { to: '/admin', label: '대시보드', icon: LayoutDashboard, end: true },
  { to: '/admin/users', label: '회원', icon: Users, end: false },
  { to: '/admin/orders', label: '주문', icon: Receipt, end: false },
  { to: '/admin/inquiries', label: '문의', icon: Inbox, end: false },
  { to: '/admin/counseling', label: '상담', icon: MessagesSquare, end: false },
  { to: '/admin/personas', label: '페르소나', icon: UserRound, end: false },
  { to: '/admin/credits', label: '질문권', icon: Ticket, end: false },
  { to: '/admin/marketing', label: '마케팅', icon: Megaphone, end: false },
  { to: '/admin/ops', label: '운영 상태', icon: Activity, end: false },
  { to: '/admin/content', label: '콘텐츠 점검', icon: ClipboardCheck, end: false },
];

export function AdminLayout() {
  const user = useSession((s) => s.user);
  const isAdmin = isMember(user) && user?.role === 'admin';
  return (
    <div className="min-h-screen bg-page a-lg:flex">
      <aside className="border-b border-line bg-surface a-lg:sticky a-lg:top-0 a-lg:flex a-lg:h-screen a-lg:w-60 a-lg:shrink-0 a-lg:flex-col a-lg:border-r a-lg:border-b-0">
        <div className="flex items-center justify-between px-4 py-3 a-lg:px-6 a-lg:py-6">
          <Link to="/admin" className="text-base font-bold text-ink">
            달달사주 <span className="ml-1 rounded bg-ink px-1.5 py-0.5 text-[11px] font-semibold text-surface">관리자</span>
          </Link>
          <Link to="/" className="text-xs text-ink-3 hover:text-ink a-lg:hidden">
            서비스로
          </Link>
        </div>
        {isAdmin && (
          <nav aria-label="관리자 메뉴" className="no-scrollbar flex gap-1 overflow-x-auto px-3 pb-2 a-lg:flex-col a-lg:px-3 a-lg:pb-0">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) => cx('flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm', isActive ? 'bg-subtle font-semibold text-ink' : 'text-ink-2 hover:bg-subtle/60')}
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </NavLink>
            ))}
          </nav>
        )}
        <div className="mt-auto hidden border-t border-line px-6 py-4 a-lg:block">
          {isAdmin && user?.email && <p className="truncate text-xs text-ink-3">{user.email}</p>}
          <Link to="/" className="mt-2 inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
            <ArrowLeft className="size-4" aria-hidden />
            서비스로 돌아가기
          </Link>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 a-lg:px-10 a-lg:py-8">
        <div className="mx-auto max-w-6xl">
          {isAdmin ? (
            <Suspense fallback={<Spinner />}>
              <Outlet />
            </Suspense>
          ) : (
            <AdminLogin signedInAsOther={isMember(user)} />
          )}
        </div>
      </main>
    </div>
  );
}
