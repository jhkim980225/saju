/**
 * 머리말 오른쪽 버튼 묶음 — [질문권 잔액 알약] [? 문의하기] [☰ 마이페이지 열기].
 * 첫 화면(/) 머리말과 하단 탭 묶음의 첫 화면들(오늘·내 사주·궁합·물어보기·타로·마이·전체 운세)의 PageHeader 오른쪽에 붙인다. 관리자 화면에는 붙이지 않는다.
 * - 질문권 알약: 회원에게만 지갑 잔액(useWallet, 마이 화면과 같은 데이터)을 보여 주고, 누르면 이용권 화면의 질문권 묶음(/store#credits)으로 간다.
 *   게스트·로그아웃 상태와 토스 미니앱(질문권 상품이 없다)에서는 숨긴다.
 * - ☰ 는 마이페이지 패널(MyDrawer)을 연다. 패널은 경로가 바뀌면 닫힌다.
 * variant="night" 는 첫 화면처럼 늘 밤하늘·그림 위에 올라가는 머리말용으로, 테마와 관계없이 흰 버튼에 남색 글자다.
 */
import { Menu, Ticket } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useWallet } from '@/hooks/queries';
import { t } from '@/lib/copy';
import { IS_TOSS } from '@/lib/platform';
import { isMember, useSession } from '@/lib/session';
import { CREDITS_ANCHOR, MyDrawer } from './MyDrawer';
import { cx } from './ui';

type Variant = 'surface' | 'night';

const ROUND: Record<Variant, string> = {
  // 사이트 토큰 — 밝은 화면은 흰 버튼, 밤하늘 테마는 남색 카드색 버튼
  surface: 'border border-line-strong bg-surface text-ink shadow-[0_2px_8px_rgba(14,21,56,0.08)] hover:bg-subtle',
  // 밤하늘 머리말(첫 화면) — 어두운 그림 위에서도 잘 보이도록 흰 버튼 고정
  night: 'bg-white text-[#0e1538] shadow-[0_2px_12px_rgba(3,6,18,0.35)] hover:bg-[#f3f4f7]',
};

/** 머리말의 둥근 알약 모양 — 물어보기 화면의 질문권 버튼도 같은 모양을 쓴다 */
export const headerPillClass = (variant: Variant = 'surface') => cx('tabular inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold', ROUND[variant]);
const roundButton = (variant: Variant) => cx('grid size-10 shrink-0 place-items-center rounded-full', ROUND[variant]);

export function HeaderActions({ variant = 'surface', credits = true, className }: { variant?: Variant; /** false 면 질문권 알약을 그리지 않는다(물어보기처럼 화면에 질문권 버튼이 따로 있을 때) */ credits?: boolean; className?: string }) {
  const user = useSession((s) => s.user);
  const member = isMember(user);
  const wallet = useWallet();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawerId = useId();
  const { pathname } = useLocation();
  // 경로가 바뀌면(패널 안 링크·뒤로가기) 닫는다
  useEffect(() => setOpen(false), [pathname]);
  const showCredits = credits && member && !IS_TOSS && wallet.data !== undefined;

  return (
    <div role="group" aria-label={t('headerActions.label')} className={cx('flex shrink-0 items-center gap-1.5', className)}>
      {showCredits && (
        <Link to={`/store#${CREDITS_ANCHOR}`} aria-label={t('headerActions.credits', { count: wallet.data!.credits })} className={headerPillClass(variant)}>
          <Ticket className={cx('size-4', variant === 'night' ? 'text-[#86601c]' : 'text-gold')} aria-hidden />
          {wallet.data!.credits}
        </Link>
      )}
      <Link to="/support" aria-label={t('headerActions.support')} className={roundButton(variant)}>
        <span aria-hidden className="text-[17px] font-bold leading-none">
          ?
        </span>
      </Link>
      <button
        ref={menuButton}
        type="button"
        aria-label={t('headerActions.openMenu')}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? drawerId : undefined}
        onClick={() => setOpen(true)}
        className={roundButton(variant)}
      >
        <Menu className="size-5" aria-hidden />
      </button>
      <MyDrawer id={drawerId} open={open} onClose={close} returnFocus={menuButton} />
    </div>
  );
}
