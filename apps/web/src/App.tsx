import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Suspense, lazy, useEffect, useLayoutEffect, useRef, type ComponentType } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, ScrollRestoration, useLocation } from 'react-router';
import { TabLayout } from './components/AppShell';
import { NoticeBar } from './components/NoticeBar';
import { ToastHost } from './components/Toast';
import { Spinner } from './components/ui';
import { ApiError } from './lib/api';
import { track } from './lib/analytics';
import { useRouteMeta } from './lib/pageMeta';
import { IS_TOSS, isNativeApp } from './lib/platform';
import { applyRouteTransform } from './lib/tossBridge';
import { recoverInAppPurchases } from './lib/payments';
import { isMember, useSession } from './lib/session';
import { LandingPage } from './pages/LandingPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { RouteErrorPage } from './pages/RouteErrorPage';

const lazyPage = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => lazy(() => load().then((m) => ({ default: m[name] })));
const AskPage = lazyPage(() => import('./pages/AskPage'), 'AskPage');
const AskRoomPage = lazyPage(() => import('./pages/AskPage'), 'AskRoomPage');
const AdminLayout = lazyPage(() => import('./pages/admin/AdminLayout'), 'AdminLayout');
const AdminDashboardPage = lazyPage(() => import('./pages/admin/DashboardPage'), 'AdminDashboardPage');
const AdminUsersPage = lazyPage(() => import('./pages/admin/UsersPage'), 'AdminUsersPage');
const AdminUserDetailPage = lazyPage(() => import('./pages/admin/UserDetailPage'), 'AdminUserDetailPage');
const AdminOrdersPage = lazyPage(() => import('./pages/admin/OrdersPage'), 'AdminOrdersPage');
const AdminInquiriesPage = lazyPage(() => import('./pages/admin/InquiriesPage'), 'AdminInquiriesPage');
const AdminInquiryDetailPage = lazyPage(() => import('./pages/admin/InquiriesPage'), 'AdminInquiryDetailPage');
const AdminCounselingPage = lazyPage(() => import('./pages/admin/CounselingPage'), 'AdminCounselingPage');
const AdminPersonasPage = lazyPage(() => import('./pages/admin/PersonasPage'), 'AdminPersonasPage');
const AdminCreditsPage = lazyPage(() => import('./pages/admin/CreditsPage'), 'AdminCreditsPage');
const AdminOpsPage = lazyPage(() => import('./pages/admin/OpsPage'), 'AdminOpsPage');
const AdminMarketingPage = lazyPage(() => import('./pages/admin/MarketingPage'), 'AdminMarketingPage');
const AdminContentPage = lazyPage(() => import('./pages/admin/ContentPage'), 'AdminContentPage');
const SupportPage = lazyPage(() => import('./pages/SupportPage'), 'SupportPage');
const SupportWritePage = lazyPage(() => import('./pages/SupportPage'), 'SupportWritePage');
const SupportDetailPage = lazyPage(() => import('./pages/SupportPage'), 'SupportDetailPage');
const SettingsPage = lazyPage(() => import('./pages/SettingsPage'), 'SettingsPage');
const LoginPage = lazyPage(() => import('./pages/AuthPages'), 'LoginPage');
const SignupPage = lazyPage(() => import('./pages/AuthPages'), 'SignupPage');
const OAuthCallbackPage = lazyPage(() => import('./pages/AuthPages'), 'OAuthCallbackPage');
const ForgotPasswordPage = lazyPage(() => import('./pages/PasswordPages'), 'ForgotPasswordPage');
const ResetPasswordPage = lazyPage(() => import('./pages/PasswordPages'), 'ResetPasswordPage');
const BirthFormPage = lazyPage(() => import('./pages/BirthFormPage'), 'BirthFormPage');
const CompatibilityPage = lazyPage(() => import('./pages/CompatibilityPage'), 'CompatibilityPage');
const ConfirmPage = lazyPage(() => import('./pages/ConfirmPage'), 'ConfirmPage');
const LegalPage = lazyPage(() => import('./pages/MiscPages'), 'LegalPage');
const MansePage = lazyPage(() => import('./pages/MiscPages'), 'MansePage');
const BasicsPage = lazyPage(() => import('./pages/BasicsPage'), 'BasicsPage');
const AccuracyPage = lazyPage(() => import('./pages/AccuracyPage'), 'AccuracyPage');
const MenuPage = lazyPage(() => import('./pages/MiscPages'), 'MenuPage');
const MyPage = lazyPage(() => import('./pages/MyPage'), 'MyPage');
const MySajuPage = lazyPage(() => import('./pages/MySajuPage'), 'MySajuPage');
const PaymentSuccessPage = lazyPage(() => import('./pages/PaymentResultPages'), 'PaymentSuccessPage');
const PaymentFailPage = lazyPage(() => import('./pages/PaymentResultPages'), 'PaymentFailPage');
const InviteTokenPage = lazyPage(() => import('./pages/CompatInvitePage'), 'InviteTokenPage');
const InvitePage = lazyPage(() => import('./pages/CompatInvitePage'), 'InvitePage');
const CompatInviteResultPage = lazyPage(() => import('./pages/CompatInvitePage'), 'CompatInviteResultPage');
const PaymentsPage = lazyPage(() => import('./pages/PaymentsPage'), 'PaymentsPage');
const ReportsPage = lazyPage(() => import('./pages/ReportsPage'), 'ReportsPage');
const ReportViewPage = lazyPage(() => import('./pages/ReportsPage'), 'ReportViewPage');
const SampleReportPage = lazyPage(() => import('./pages/ReportsPage'), 'SampleReportPage');
const ResultPage = lazyPage(() => import('./pages/ResultPage'), 'ResultPage');
const SummaryPage = lazyPage(() => import('./pages/SummaryPage'), 'SummaryPage');
const StorePage = lazyPage(() => import('./pages/StorePage'), 'StorePage');
const TodayPage = lazyPage(() => import('./pages/TodayPage'), 'TodayPage');
const YearlyPage = lazyPage(() => import('./pages/YearlyPage'), 'YearlyPage');
const YearlyEntryPage = lazyPage(() => import('./pages/YearlyPage'), 'YearlyEntryPage');
const TarotHomePage = lazyPage(() => import('./pages/TarotHomePage'), 'TarotHomePage');
const TarotAskPage = lazyPage(() => import('./pages/TarotAskPage'), 'TarotAskPage');
const TarotDrawPage = lazyPage(() => import('./pages/TarotDrawPage'), 'TarotDrawPage');
const TarotResultPage = lazyPage(() => import('./pages/TarotResultPage'), 'TarotResultPage');
const TarotDailyPage = lazyPage(() => import('./pages/TarotResultPage'), 'TarotDailyPage');
const TarotHistoryPage = lazyPage(() => import('./pages/TarotHistoryPage'), 'TarotHistoryPage');
const TojeongPage = lazyPage(() => import('./pages/TojeongPage'), 'TojeongPage');
const DreamHomePage = lazyPage(() => import('./pages/DreamPages'), 'DreamHomePage');
const DreamAskPage = lazyPage(() => import('./pages/DreamPages'), 'DreamAskPage');
const DreamEntryPage = lazyPage(() => import('./pages/DreamPages'), 'DreamEntryPage');
const ZodiacHubPage = lazyPage(() => import('./pages/ZodiacPage'), 'ZodiacHubPage');
const ZodiacDetailPage = lazyPage(() => import('./pages/ZodiacPage'), 'ZodiacDetailPage');
const HoroscopeHubPage = lazyPage(() => import('./pages/HoroscopePage'), 'HoroscopeHubPage');
const HoroscopeDetailPage = lazyPage(() => import('./pages/HoroscopePage'), 'HoroscopeDetailPage');
const TaekilPage = lazyPage(() => import('./pages/TaekilPage'), 'TaekilPage');
const TaekilResultPage = lazyPage(() => import('./pages/TaekilResultPage'), 'TaekilResultPage');

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
});

function RootLayout() {
  const location = useLocation();
  useEffect(() => {
    track('page_view', { path: location.pathname });
  }, [location.pathname]);
  useRouteMeta(location.pathname);
  // 화면 전환 효과: 주소(경로)가 바뀔 때마다 옅게 나타나는 애니메이션을 다시 시작한다
  const pageRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = pageRef.current;
    if (!el) return;
    el.classList.remove('animate-page');
    void el.offsetWidth;
    el.classList.add('animate-page');
  }, [location.pathname]);
  const isAdmin = location.pathname === '/admin' || location.pathname.startsWith('/admin/');
  // 서비스 화면은 PC 에서도 가운데 480px 모바일 틀(styles/index.css)이고, 넓은 표를 쓰는 관리자 화면만 틀을 푼다.
  // 그리기 전에 바꿔야 관리자 화면이 틀 안에 잠깐 보였다가 넓어지지 않는다
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (isAdmin) root.dataset.layout = 'wide';
    else delete root.dataset.layout;
  }, [isAdmin]);
  // 앱: 끊긴 인앱결제 복구 (회원 로그인 상태에서 시작·복귀 시)
  const member = useSession((s) => isMember(s.user));
  useEffect(() => {
    if ((!isNativeApp() && !IS_TOSS) || !member) return;
    const run = () =>
      void recoverInAppPurchases()
        .then(async (n) => {
          if (n > 0) await queryClient.invalidateQueries();
        })
        .catch(() => undefined);
    run();
    const onVisible = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [member]);
  return (
    <>
      <ScrollRestoration />
      {/* 약관 변경 등 서비스 공지(GET /config notices) */}
      <NoticeBar />
      <div ref={pageRef}>
        <Suspense fallback={<Spinner />}>
          <Outlet />
        </Suspense>
      </div>
      <ToastHost />
    </>
  );
}

export const routes = [
  {
    element: <RootLayout />,
    // 화면을 그리다 난 오류·배포 뒤 지워진 코드 조각 — 기본 오류 화면(오류 내용과 코드 위치가 보임) 대신 안내 화면
    errorElement: <RouteErrorPage />,
    children: [
      // 앱(Capacitor)은 랜딩 대신 오늘 탭으로 시작
      { path: '/input', element: <BirthFormPage /> },
      { path: '/confirm', element: <ConfirmPage /> },
      { path: '/result/summary', element: <SummaryPage /> },
      { path: '/profiles/new', element: <BirthFormPage /> },
      { path: '/profiles/:id/edit', element: <BirthFormPage /> },
      { path: '/saju/:profileId/summary', element: <SummaryPage /> },
      { path: '/reports/sample', element: <SampleReportPage /> },
      { path: '/reports/:id', element: <ReportViewPage /> },
      { path: '/login', element: <LoginPage /> },
      { path: '/signup', element: <SignupPage /> },
      { path: '/password/forgot', element: <ForgotPasswordPage /> },
      { path: '/password/reset', element: <ResetPasswordPage /> },
      { path: '/auth/callback/:provider', element: <OAuthCallbackPage /> },
      { path: '/payments/success', element: <PaymentSuccessPage /> },
      { path: '/payments/fail', element: <PaymentFailPage /> },
      // 궁합 초대 받기 — 받은 사람이 한 가지 일에 집중하는 화면(하단 탭 없음). /invite/:token 은 토큰을 저장소로 옮기고 /invite 로 바꾼다
      { path: '/invite/:token', element: <InviteTokenPage /> },
      { path: '/invite', element: <InvitePage /> },
      // 화면 아래에 고정 버튼 막대가 있는 흐름(입력·확인·질문·카드 뽑기)과 한 가지 일에 집중하는 화면(로그인·결제 결과·인쇄용 요약·리포트 보기)은
      // 하단 탭 없이 두고, 나머지는 모두 하단 탭을 보여 다른 메뉴로 바로 이어지게 한다
      // 관리자 화면 — 자체 사이드바 틀을 쓰고 서비스의 하단 탭은 없다. 모바일 틀을 풀고 넓은 화면을 쓴다(RootLayout 의 data-layout)
      {
        path: '/admin',
        element: <AdminLayout />,
        children: [
          { index: true, element: <AdminDashboardPage /> },
          { path: 'users', element: <AdminUsersPage /> },
          { path: 'users/:id', element: <AdminUserDetailPage /> },
          { path: 'orders', element: <AdminOrdersPage /> },
          { path: 'inquiries', element: <AdminInquiriesPage /> },
          { path: 'inquiries/:id', element: <AdminInquiryDetailPage /> },
          { path: 'counseling', element: <AdminCounselingPage /> },
          { path: 'personas', element: <AdminPersonasPage /> },
          { path: 'credits', element: <AdminCreditsPage /> },
          { path: 'marketing', element: <AdminMarketingPage /> },
          { path: 'ops', element: <AdminOpsPage /> },
          { path: 'content', element: <AdminContentPage /> },
        ],
      },
      { path: '/tarot/ask', element: <TarotAskPage /> },
      { path: '/tarot/draw', element: <TarotDrawPage /> },
      {
        element: <TabLayout />,
        children: [
          // 웹 첫 화면도 하단 탭을 보여 준다(앱은 랜딩 대신 오늘 탭으로 시작)
          { path: '/', element: isNativeApp() ? <Navigate to="/today" replace /> : <LandingPage /> },
          { path: '/result', element: <ResultPage /> },
          { path: '/saju/:profileId', element: <MySajuPage /> },
          { path: '/yearly', element: <YearlyEntryPage /> },
          { path: '/yearly/:profileId', element: <YearlyPage /> },
          { path: '/my/payments', element: <PaymentsPage /> },
          { path: '/my/reports', element: <ReportsPage /> },
          { path: '/my/settings', element: <SettingsPage /> },
          // 문의하기 — 설정·결제 내역처럼 하단 탭 안에 둔다(헤더의 ? 버튼·마이에서 들어온다). 색인하지 않는다(pageMeta NOINDEX_PREFIXES)
          { path: '/support', element: <SupportPage /> },
          { path: '/support/write', element: <SupportWritePage /> },
          { path: '/support/:id', element: <SupportDetailPage /> },
          { path: '/store', element: <StorePage /> },
          { path: '/manse', element: <MansePage /> },
          { path: '/basics', element: <BasicsPage /> },
          { path: '/accuracy', element: <AccuracyPage /> },
          { path: '/legal/:doc', element: <LegalPage /> },
          { path: '/tarot/daily', element: <TarotDailyPage /> },
          { path: '/tarot/r/:id', element: <TarotResultPage /> },
          { path: '/tarot/history', element: <TarotHistoryPage /> },
          { path: '/tojeong', element: <TojeongPage /> },
          { path: '/dream', element: <DreamHomePage /> },
          { path: '/dream/ask', element: <DreamAskPage /> },
          { path: '/dream/:slug', element: <DreamEntryPage /> },
          { path: '/taekil', element: <TaekilPage /> },
          { path: '/taekil/r/:id', element: <TaekilResultPage /> },
          { path: '/today', element: <TodayPage /> },
          { path: '/saju', element: <MySajuPage /> },
          { path: '/compatibility', element: <CompatibilityPage /> },
          { path: '/compatibility/invites/:id', element: <CompatInviteResultPage /> },
          // 물어보기 — 상담사 목록과 상담사별 대화방(모르는 상담사 키는 목록으로 보낸다)
          { path: '/ask', element: <AskPage /> },
          { path: '/ask/:counselor', element: <AskRoomPage /> },
          { path: '/tarot', element: <TarotHomePage /> },
          { path: '/my', element: <MyPage /> },
          // 운영 통계 — 관리자 계정만(서버가 다시 확인한다). 색인하지 않는다(pageMeta NOINDEX_PREFIXES)
          { path: '/menu', element: <MenuPage /> },
          // 띠별·별자리 운세 — 공개 SEO 페이지(하단 탭을 함께 보여 다른 메뉴로 이어지게)
          { path: '/zodiac', element: <ZodiacHubPage /> },
          { path: '/zodiac/:animal/:period?', element: <ZodiacDetailPage /> },
          { path: '/horoscope', element: <HoroscopeHubPage /> },
          { path: '/horoscope/:sign/:period?', element: <HoroscopeDetailPage /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

// 토스 미니앱 빌드는 main.tsx 가 렌더 전에 라우트 변환을 등록하므로, 라우터는 첫 렌더 때 만든다
let router: ReturnType<typeof createBrowserRouter> | null = null;

export function App() {
  router ??= createBrowserRouter(applyRouteTransform(routes));
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
