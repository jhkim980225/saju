/**
 * 마이(/my) — 계정 요약(질문권·출석 안내), 저장한 사주, 내 활동(보관함·결제 내역·구매·타로 기록·전체 운세)만 둔다.
 * 화면 테마·글자 크기·알림·로그인 방법·비밀번호·약관·로그아웃·탈퇴는 설정(/my/settings, SettingsPage)에 있다.
 * PC: 왼쪽 5칸(계정·내 활동) + 오른쪽 7칸(저장한 사주). 모바일은 계정 → 저장한 사주 → 내 활동 차례
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BarChart3, BookOpen, ChevronRight, LayoutGrid, Layers, Pencil, Receipt, Settings, ShoppingBag, Trash2, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { DAILY_TICKET_CREDITS, DAILY_TICKET_FREE_CAP, relationText } from '@saju/shared';
import { Page } from '@/components/AppShell';
import { HeaderActions } from '@/components/HeaderActions';
import { BottomSheet } from '@/components/BottomSheet';
import { Badge, Button, Card, IconButton, PageHeader, cx } from '@/components/ui';
import { PendingReportNotice } from '@/components/PendingReportNotice';
import { qk, useProfiles, useWallet } from '@/hooks/queries';
import { SessionGateError, useSessionGate } from '@/hooks/useSessionGate';
import { api } from '@/lib/api';
import { honorOf, t } from '@/lib/copy';
import { IS_TOSS } from '@/lib/platform';
import { isMember, useSession } from '@/lib/session';

const PROVIDER_LABEL: Record<string, string> = { kakao: '카카오', naver: '네이버', google: '구글', apple: '애플', email: '이메일', guest: '게스트', toss: '토스' };

export function MyPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const user = useSession((s) => s.user);
  const gate = useSessionGate();
  const profiles = useProfiles();
  const wallet = useWallet();
  // 토스 미니앱: 사주 삭제 확인을 시스템 대화상자(취소/확인) 대신 앱 안 시트([닫기]/[삭제하기])로 묻는다
  const [removeTarget, setRemoveTarget] = useState<{ id: string; name: string } | null>(null);
  const removeProfile = useMutation({
    mutationFn: (id: string) => api.deleteProfile(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.profiles }),
  });
  const member = isMember(user);

  const activity: { to: string; label: string; icon: LucideIcon }[] = [
    { to: '/my/reports', label: '내 리포트 보관함', icon: BookOpen },
    { to: '/my/payments', label: t('my.payments'), icon: Receipt },
    // 토스 미니앱 첫 버전에는 이용권(질문권)이 없다 — 리포트만 판다
    { to: '/store', label: IS_TOSS ? '리포트 구매' : '이용권 · 리포트 구매', icon: ShoppingBag },
    { to: '/tarot/history', label: '타로 기록', icon: Layers },
    // 사주 기초·만세력·꿈해몽·띠별·별자리·택일은 전체 운세에 모여 있다(모바일 하단 탭에는 전체 운세가 없어서 여기서 이어 준다)
    { to: '/menu', label: '전체 운세', icon: LayoutGrid },
    // 관리자 계정에만 운영 통계(/admin)를 보여 준다
    ...(user?.role === 'admin' ? [{ to: '/admin', label: '운영 통계', icon: BarChart3 }] : []),
    { to: '/my/settings', label: '설정', icon: Settings },
  ];

  return (
    <div className="min-h-page">
      <PageHeader
        title={t('tabs.my')}
        width="wide"
        right={
          <IconButton label="설정" onClick={() => navigate('/my/settings')}>
            <Settings className="size-6" />
          </IconButton>
        }
        actions={<HeaderActions />}
      />
      <Page width="wide" className="space-y-4 pb-10 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 lg:space-y-0">
        {gate.failed && (
          <div className="lg:col-span-12">
            <SessionGateError onRetry={gate.retry} />
          </div>
        )}
        <PendingReportNotice className="lg:col-span-12" />
        <Card className="lg:col-span-5 lg:p-7">
          {member ? (
            <div className="flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-lg font-semibold lg:text-xl">{t('common.honorific', { name: user!.nickname })}</p>
                <p className="break-all text-sm text-ink-3">{user!.email ?? `${PROVIDER_LABEL[user!.provider] ?? user!.provider}로 로그인했어요`}</p>
              </div>
              {user!.role === 'admin' ? <Badge tone="gold">관리자 · 전체 이용</Badge> : user!.isPremium && <Badge tone="gold">플러스</Badge>}
            </div>
          ) : IS_TOSS ? (
            // 토스 미니앱에는 로그인 화면이 없다 — 토스 계정으로 자동으로 들어온다
            <p className="text-sm text-ink-2">저장한 사주는 이 기기에 보관돼요. 토스 앱을 최신 버전으로 올리면 기기를 바꿔도 이어서 볼 수 있어요.</p>
          ) : (
            <div className="space-y-3">
              <p className="font-semibold">로그인하면 저장한 사주와 구매 내역을 안전하게 보관해요</p>
              <p className="text-sm text-ink-2">지금까지 저장한 사주 정보는 그대로 유지돼요.</p>
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={() => navigate('/login?next=/my')}>로그인</Button>
                <Button variant="secondary" onClick={() => navigate('/signup?next=/my')}>
                  가입하기
                </Button>
              </div>
            </div>
          )}
          {/* 질문권은 계정에 쌓이는 것이라 회원에게만 보여 준다(토스는 토스 계정으로 자동 로그인) — 로그인 전에는 로그인·가입 안내만 둔다 */}
          {!IS_TOSS && member && wallet.data && (
            <Link to="/my/payments" className="mt-4 flex items-center justify-between rounded-xl bg-subtle px-4 py-3 text-sm lg:mt-5 lg:py-4 lg:text-[15px]">
              <span>AI 상담 질문권</span>
              <span className="tabular font-semibold lg:text-lg">{wallet.data.credits}회</span>
            </Link>
          )}
          {/* 매일 저녁 질문권 안내 — 매일 20:00 KST 에 무상 질문권 1회, 무상 잔액 2회까지(docs/features/ask.md) */}
          {!IS_TOSS && member && wallet.data && (
            <Link to="/ask" className="mt-2 block text-xs leading-relaxed text-ink-3 hover:text-ink-2">
              {t('ask.dailyTicket.member', { credits: DAILY_TICKET_CREDITS, cap: DAILY_TICKET_FREE_CAP })}
            </Link>
          )}
          {/* 출석 보상 안내 — 오늘의 운세를 7일 연속으로 열면 무상 질문권 1회(docs/features/attendance.md) */}
          {!IS_TOSS && member && wallet.data && (
            <Link to="/today" className="mt-2 block text-xs leading-relaxed text-ink-3 hover:text-ink-2">
              {t('attendance.myHint')}
            </Link>
          )}
        </Card>

        <Card className="lg:col-span-7 lg:col-start-6 lg:row-span-2 lg:row-start-1 lg:p-8">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold lg:text-[22px] lg:font-bold">
              {t('my.savedProfiles')} ({profiles.data?.length ?? 0})
            </h2>
            <Link to="/profiles/new?save=1&next=/my" className="text-sm font-semibold text-gold lg:text-[15px]">
              + {t('my.addProfile')}
            </Link>
          </div>
          {/* 내 사주(본인)가 아직 없으면 맨 위에 자리를 보여 준다 — 오늘의 운세·사주 풀이·점통이 모두 이 사주를 쓴다 */}
          {profiles.data && !profiles.data.some((p) => p.isPrimary || p.relation === 'self') && (
            <div className="mt-3 flex items-center gap-3 rounded-2xl border border-dashed border-line-strong px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{t('my.selfSlot.title')}</p>
                <p className="mt-0.5 text-sm leading-relaxed text-ink-3">{t('my.selfSlot.body')}</p>
              </div>
              <Link to="/profiles/new?save=1&relation=self&next=/my" className="shrink-0 rounded-full bg-action px-4 py-2 text-sm font-semibold text-on-action hover:opacity-85">
                {t('my.selfSlot.cta')}
              </Link>
            </div>
          )}
          {profiles.data && profiles.data.length === 0 && <p className="mt-3 text-sm text-ink-3">{t('empty.savedProfiles.body')}</p>}
          <ul className="mt-3 divide-y divide-line lg:mt-4">
            {profiles.data?.map((p) => (
              <li key={p.id} className="flex items-center gap-2 py-3 lg:py-4">
                <Link to={`/saju/${p.id}`} className="min-w-0 flex-1">
                  <p className="font-medium lg:text-[17px]">
                    {p.name} <span className="text-xs text-ink-3">{relationText(p)}</span>
                  </p>
                  <p className="text-sm text-ink-3">
                    {p.birth.calendar === 'lunar' ? '음력' : '양력'} {p.birth.year}.{p.birth.month}.{p.birth.day} · {p.zodiac}띠
                  </p>
                </Link>
                <Link to={`/profiles/${p.id}/edit`} aria-label={`${p.name} 수정`} className="grid size-10 place-items-center rounded-full text-ink-3 hover:bg-subtle">
                  <Pencil className="size-4" />
                </Link>
                <button
                  type="button"
                  aria-label={`${p.name} 삭제`}
                  className="grid size-10 place-items-center rounded-full text-ink-3 hover:bg-subtle"
                  onClick={() => {
                    if (IS_TOSS) setRemoveTarget({ id: p.id, name: p.name });
                    else if (window.confirm(`${honorOf(p.name)} 사주를 삭제할까요?`)) removeProfile.mutate(p.id);
                  }}
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <nav aria-label="내 활동" className="lg:col-span-5 lg:row-start-2">
          <Card className="divide-y divide-line p-0">
            {activity.map(({ to, label, icon: Icon }) => (
              <Link key={to} to={to} className={cx('flex items-center gap-3 px-5 py-4 text-[15px] hover:bg-subtle lg:px-6')}>
                <Icon className="size-5 text-ink-3" aria-hidden />
                <span className="flex-1">{label}</span>
                <ChevronRight className="size-5 text-ink-3" aria-hidden />
              </Link>
            ))}
          </Card>
        </nav>
      </Page>

      {IS_TOSS && (
        <BottomSheet
          open={removeTarget !== null}
          onClose={() => setRemoveTarget(null)}
          title={removeTarget ? `${honorOf(removeTarget.name)} 사주를 삭제할까요?` : ''}
          footer={
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => setRemoveTarget(null)}>
                {t('common.cancel')}
              </Button>
              <Button
                onClick={() => {
                  if (removeTarget) removeProfile.mutate(removeTarget.id);
                  setRemoveTarget(null);
                }}
              >
                삭제하기
              </Button>
            </div>
          }
        >
          <p className="text-[15px] leading-relaxed text-ink-2">저장한 이름과 생년월일 정보를 지워요. 지운 뒤에는 되돌릴 수 없어요.</p>
        </BottomSheet>
      )}
    </div>
  );
}
