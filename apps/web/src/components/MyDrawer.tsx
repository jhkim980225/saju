/**
 * 마이페이지 패널 — 머리말 ☰(HeaderActions)로 연다. 모바일 틀(가운데 480px) 안에서 오른쪽에서 밀려 나오고 뒤는 어둡게 덮는다.
 * 위에서부터: 로그인 상태(회원은 로그인 방법·이메일, 게스트는 로그인·회원가입) → 저장한 사주 바로 가기(없으면 등록 안내)
 * → 질문권 잔액과 사러 가기 → 메뉴(문의하기·결제 내역·보관함 등) → 로그아웃·회원탈퇴 → 남색 바닥글(약관·처리방침·사업자 정보).
 * 접근성은 BottomSheet 와 같은 방식이다: role="dialog" aria-modal, Esc·배경 누르기로 닫기, 열린 동안 본문 스크롤 잠금,
 * 앱 뒤로가기(yd:back)·토스 뒤로가기로 닫기. 여기에 Tab 포커스 가두기와 닫은 뒤 ☰ 버튼으로 포커스 되돌리기를 더했다.
 * 우리 서비스에 없는 기능(선물하기·쿠폰·재화 교환)은 두지 않는다.
 */
import { BookOpen, CalendarDays, ChevronRight, CircleHelp, LayoutGrid, Layers, Receipt, Settings, ShoppingBag, X, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, type MouseEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router';
import { relationText, SOCIAL_PROVIDER_LABEL, type SocialProvider, type UserDto } from '@saju/shared';
import { useProfiles, useWallet } from '@/hooks/queries';
import { useLogout } from '@/hooks/useLogout';
import { honorOf, t } from '@/lib/copy';
import { bizInfoCheckUrl, footerBusinessRows } from '@/lib/legal';
import { IS_TOSS } from '@/lib/platform';
import { isMember, useSession } from '@/lib/session';
import { useSheetHistory } from '@/lib/tossBridge';
import { cx } from './ui';

/** 이용권 화면에서 질문권 묶음의 위치 — 머리말 질문권 알약과 이 패널의 '질문권 사러 가기'가 /store#credits 로 가고, StorePage 가 이 id 로 스크롤한다 */
export const CREDITS_ANCHOR = 'credits';

const BIZ_ROWS = footerBusinessRows();
const BIZ_CHECK_URL = bizInfoCheckUrl();

/** 패널 안에서 Tab 으로 오갈 수 있는 요소 */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

function providerLabel(provider: UserDto['provider']): string {
  if (provider === 'email') return '이메일';
  if (provider === 'toss') return '토스';
  if (provider === 'guest') return '게스트';
  return SOCIAL_PROVIDER_LABEL[provider as SocialProvider] ?? provider;
}

export function MyDrawer({ id, open, onClose, returnFocus }: { id?: string; open: boolean; onClose: () => void; returnFocus?: RefObject<HTMLElement | null> }) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // 토스 미니앱: 뒤로가기를 누르면 화면은 그대로 두고 패널만 닫는다(웹·앱 빌드에서는 아무 일도 하지 않는다)
  useSheetHistory(open, onClose);
  useEffect(() => {
    if (!open) return;
    const trigger = returnFocus?.current ?? null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      // 포커스 가두기 — 패널의 처음·끝에서 Tab 을 누르면 반대쪽 끝으로 돌아간다
      const root = panel.current;
      if (e.key !== 'Tab' || !root) return;
      const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === root || !root.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !root.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    const onBack = () => onClose();
    window.addEventListener('yd:back', onBack);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('yd:back', onBack);
      document.body.style.overflow = prev;
      // 같은 화면에서 닫았으면 ☰ 버튼으로 돌아간다(다른 화면으로 옮겨 갔으면 버튼이 이미 사라졌다)
      if (trigger?.isConnected) trigger.focus();
    };
  }, [open, onClose, returnFocus]);

  if (!open) return null;
  // 패널 안 링크를 누르면 닫는다 — 지금 화면과 같은 주소로 가는 링크는 경로가 바뀌지 않아도 닫히게
  const closeOnLink = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('a')) onClose();
  };
  return createPortal(
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby={titleId} id={id}>
      <button type="button" tabIndex={-1} aria-label={t('drawer.close')} className="animate-fade absolute inset-0 bg-[var(--scrim)]" onClick={onClose} />
      <div
        ref={panel}
        tabIndex={-1}
        onClick={closeOnLink}
        className="animate-drawer safe-top absolute inset-y-0 right-0 flex w-[min(88%,380px)] flex-col bg-canvas shadow-[-12px_0_40px_rgba(3,6,18,0.18)] outline-none"
      >
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-5">
          <h2 id={titleId} className="flex-1 text-[17px] font-semibold">
            {t('drawer.title')}
          </h2>
          <button type="button" aria-label={t('drawer.close')} onClick={onClose} className="-mr-2 grid size-10 place-items-center rounded-full text-ink-2 hover:bg-subtle">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain">
          <div className="space-y-3 px-5 py-4">
            <AccountSection />
            <ProfileSection />
            <CreditsSection />
          </div>
          <DrawerMenu />
          <AccountActions onClose={onClose} />
          <DrawerFooter />
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** 로그인 상태 — 회원은 이름·로그인 방법·이메일, 게스트는 로그인·회원가입(예전 첫 화면 머리말 버튼), 토스는 토스 계정 안내 */
function AccountSection() {
  const user = useSession((s) => s.user);
  const { pathname, search } = useLocation();
  if (isMember(user)) {
    return (
      <section aria-label={t('drawer.accountLabel')} className="rounded-2xl bg-subtle px-4 py-3.5">
        <p className="text-xs font-semibold text-gold">{t('drawer.loginWith', { provider: providerLabel(user!.provider) })}</p>
        <p className="mt-1 text-[17px] font-semibold">{t('common.honorific', { name: user!.nickname })}</p>
        {user!.email && <p className="mt-0.5 break-all text-sm text-ink-3">{user!.email}</p>}
      </section>
    );
  }
  if (IS_TOSS) return <p className="rounded-2xl bg-subtle px-4 py-3.5 text-sm leading-relaxed text-ink-2">{t('drawer.tossGuest')}</p>;
  // 로그인·가입을 마치면 지금 보던 화면으로 돌아온다
  const next = encodeURIComponent(`${pathname}${search}`);
  return (
    <section aria-label={t('drawer.login')} className="rounded-2xl bg-subtle px-4 py-4">
      <p className="text-[15px] font-semibold leading-snug">{t('drawer.guestTitle')}</p>
      <p className="mt-1 text-sm leading-relaxed text-ink-2">{t('drawer.guestBody')}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Link to={`/login?next=${next}`} className="inline-flex h-11 items-center justify-center rounded-xl border border-line-strong bg-surface text-[15px] font-semibold">
          {t('drawer.login')}
        </Link>
        <Link to={`/signup?next=${next}`} className="inline-flex h-11 items-center justify-center rounded-xl bg-action text-[15px] font-semibold text-on-action">
          {t('drawer.signup')}
        </Link>
      </div>
    </section>
  );
}

/** 저장한 사주 — 대표 사주로 바로 가기와 마이의 목록(관리), 없으면 내 사주 등록 안내 */
function ProfileSection() {
  const token = useSession((s) => s.accessToken);
  const profiles = useProfiles();
  // 세션이 있으면 목록을 받은 뒤에 그린다(불러오는 동안 등록 안내가 잠깐 보이지 않게)
  if (token && !profiles.data) return null;
  const list = profiles.data ?? [];
  if (list.length === 0) {
    return (
      <section aria-label={t('drawer.profilesTitle')} className="rounded-2xl border border-line px-4 py-3.5">
        <p className="text-sm leading-relaxed text-ink-2">{t('drawer.profileEmpty')}</p>
        <Link to="/profiles/new?save=1&relation=self&next=/saju" className="mt-2 inline-flex items-center gap-0.5 text-sm font-semibold text-gold">
          {t('drawer.profileAdd')}
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </section>
    );
  }
  const main = list.find((p) => p.isPrimary) ?? list[0]!;
  return (
    <section aria-label={t('drawer.profilesTitle')} className="rounded-2xl border border-line">
      <div className="flex items-center justify-between px-4 pt-3">
        <h3 className="text-sm font-semibold text-ink-3">
          {t('drawer.profilesTitle')} {t('drawer.profilesCount', { count: list.length })}
        </h3>
        <Link to="/my" className="text-sm font-semibold text-ink-2 hover:text-ink">
          {t('drawer.profilesManage')}
        </Link>
      </div>
      <Link to={`/saju/${main.id}`} className="flex items-center gap-2 px-4 pb-3.5 pt-1.5">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">
            {honorOf(main.name)} 사주 <span className="text-xs font-normal text-ink-3">{relationText(main)}</span>
          </span>
          <span className="block text-sm text-ink-3">
            {main.birth.calendar === 'lunar' ? '음력' : '양력'} {main.birth.year}.{main.birth.month}.{main.birth.day} · {main.zodiac}띠
          </span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden />
      </Link>
    </section>
  );
}

/** 질문권 잔액 — 마이 화면과 같은 지갑 데이터. 토스 미니앱은 질문권 상품이 없어 그리지 않는다 */
function CreditsSection() {
  const wallet = useWallet();
  if (IS_TOSS || !wallet.data) return null;
  return (
    <section aria-label={t('drawer.creditsTitle')} className="flex items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3.5">
      <div>
        <p className="text-sm text-ink-3">{t('drawer.creditsTitle')}</p>
        <p className="tabular text-lg font-bold">{t('drawer.creditsCount', { count: wallet.data.credits })}</p>
      </div>
      <Link to={`/store#${CREDITS_ANCHOR}`} className="inline-flex h-10 shrink-0 items-center rounded-full bg-action px-4 text-sm font-semibold text-on-action">
        {t('drawer.creditsBuy')}
      </Link>
    </section>
  );
}

function DrawerMenu() {
  const items: { to: string; label: string; icon: LucideIcon }[] = [
    // 웹 하단 탭의 첫 칸은 홈(/)이라 오늘의 운세로 가는 길을 여기에도 둔다(예전 첫 화면 머리말의 '내 운세' 버튼)
    { to: '/today', label: t('drawer.menu.today'), icon: CalendarDays },
    { to: '/support', label: t('drawer.menu.support'), icon: CircleHelp },
    { to: '/my/payments', label: t('drawer.menu.payments'), icon: Receipt },
    { to: '/my/reports', label: t('drawer.menu.reports'), icon: BookOpen },
    // 토스 미니앱에는 타로가 없다
    ...(IS_TOSS ? [] : [{ to: '/tarot/history', label: t('drawer.menu.tarotHistory'), icon: Layers }]),
    { to: '/store', label: IS_TOSS ? t('drawer.menu.storeToss') : t('drawer.menu.store'), icon: ShoppingBag },
    { to: '/menu', label: t('drawer.menu.all'), icon: LayoutGrid },
    { to: '/my/settings', label: t('drawer.menu.settings'), icon: Settings },
  ];
  return (
    <nav aria-label={t('drawer.menuLabel')} className="border-t border-line">
      <ul className="divide-y divide-line">
        {items.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <Link to={to} className="flex items-center gap-3 px-5 py-3.5 text-[15px] hover:bg-subtle">
              <Icon className="size-5 text-ink-3" aria-hidden />
              <span className="flex-1">{label}</span>
              <ChevronRight className="size-5 text-ink-3" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** 로그아웃·회원탈퇴 — 회원일 때만. 탈퇴는 설정 화면의 탈퇴 확인 창을 바로 연다 */
function AccountActions({ onClose }: { onClose: () => void }) {
  const user = useSession((s) => s.user);
  const logout = useLogout();
  if (!isMember(user)) return null;
  return (
    <div className="flex items-center justify-between border-t border-line px-5 py-4 text-sm text-ink-3">
      {/* 토스 미니앱은 토스 계정으로 자동 로그인이라 로그아웃이 없다(설정 화면과 같다) */}
      {IS_TOSS ? (
        <span />
      ) : (
        <button
          type="button"
          onClick={() => {
            // 첫 화면에서 로그아웃하면 경로가 그대로라 패널을 직접 닫는다
            onClose();
            void logout();
          }}
          className="underline underline-offset-4 hover:text-ink-2"
        >
          {t('drawer.logout')}
        </button>
      )}
      <Link to="/my/settings" state={{ confirmDelete: true }} className="underline underline-offset-4 hover:text-ink-2">
        {t('drawer.deleteAccount')}
      </Link>
    </div>
  );
}

/** 남색 바닥글 — 약관·처리방침·환불 규정·사업자 정보. 테마와 관계없이 밤하늘 남색이다 */
function DrawerFooter() {
  const link = 'text-[#f4ecd9] underline-offset-4 hover:underline';
  return (
    <footer aria-label={t('drawer.footerLabel')} className={cx('mt-2 bg-[#0a1236] px-5 pb-[calc(24px+env(safe-area-inset-bottom))] pt-5 text-xs leading-relaxed text-[#c9c1ae]')}>
      <ul className="flex flex-wrap gap-x-4 gap-y-2">
        <li>
          <Link to="/legal/terms" className={link}>
            {t('my.terms')}
          </Link>
        </li>
        <li>
          <Link to="/legal/privacy" className={cx(link, 'font-semibold')}>
            {t('my.privacy')}
          </Link>
        </li>
        <li>
          <Link to="/legal/refund" className={link}>
            {t('my.refund')}
          </Link>
        </li>
        {BIZ_CHECK_URL && (
          <li>
            <a href={BIZ_CHECK_URL} target="_blank" rel="noopener noreferrer" className={link}>
              {t('my.bizCheck')}
            </a>
          </li>
        )}
      </ul>
      {/* 사업자 정보 — apps/web/.env 의 VITE_BIZ_* 가 있을 때만(첫 화면 바닥글과 같은 값) */}
      {BIZ_ROWS.length > 0 && (
        <ul className="mt-3 space-y-0.5">
          {BIZ_ROWS.map((r) => (
            <li key={r.key} className="break-keep">
              {r.text}
            </li>
          ))}
        </ul>
      )}
    </footer>
  );
}
