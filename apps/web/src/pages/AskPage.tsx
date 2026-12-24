import { useQuery } from '@tanstack/react-query';
import { COUNSELOR_PERSONAS, DAILY_TICKET_CREDITS, DAILY_TICKET_FREE_CAP } from '@saju/shared';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { Page } from '@/components/AppShell';
import { HeaderActions } from '@/components/HeaderActions';
import { AskSegment } from '@/components/AskSegment';
import { CounselorAvatar } from '@/components/AskChat';
import { Button, Card, PageHeader, Spinner, cx } from '@/components/ui';
import { qk, useConfig, useWallet } from '@/hooks/queries';
import { SessionGateError, useSessionGate } from '@/hooks/useSessionGate';
import { api } from '@/lib/api';
import { counselorPath, isChatCounselor, roomTimeLabel, type RoomEntry } from '@/lib/askChat';
import { useVisibleCounselors } from '@/lib/counselorVisibility';
import { todayKst } from '@/lib/format';
import { isMember, useSession } from '@/lib/session';
import { t } from '@/lib/copy';
import { AskRoom } from './ask/AskRoom';
import { ChatPaywallSheet, CreditPill, ProfileSheet, barChipClass, profileLabel, useAskProfile } from './ask/shared';

// 대화방과 함께 쓰는 조각은 pages/ask/ 에 나눠 두었다 — 추천 질문 고르기는 테스트가 이 파일에서 불러 쓴다
export { suggestionList } from './ask/suggestions';

// 물어보기는 토스 미니앱에 없는 화면이라 이 파일만 토스 말투 검사(toss/__tests__/haeyo-tone.test.ts)에서 빠진다 — 이 문구는 pages/ask/ 로 옮기지 않는다
const CHAT_PAYWALL_SUBTITLE = '저장한 사주의 계산 결과를 바탕으로 AI가 답변합니다. 질문권은 유효기간이 없어요.';

/**
 * 물어보기 — 상담사 목록(메신저 친구 목록 형식).
 * 위에서부터 사주로 묻기|타로로 묻기 전환, 질문권 알약과 매일 저녁 질문권 안내, 상담 대상 고르기, 상담사 네 줄
 * (동그란 사진·이름·'AI 상담사'·말투 유형·마지막 메시지와 시각, 대화가 없으면 한 줄 소개). 줄을 누르면 그 상담사 대화방(/ask/:counselor)으로 간다.
 * 사주를 저장하지 않았어도 목록은 보이고, 위에 입력 안내를 둔다.
 */
export function AskPage() {
  const navigate = useNavigate();
  const gate = useSessionGate();
  const { profiles, list, profile, choose } = useAskProfile();
  const config = useConfig();
  const wallet = useWallet();
  const user = useSession((s) => s.user);
  const member = isMember(user);
  const [paywall, setPaywall] = useState(false);
  const [pickProfile, setPickProfile] = useState(false);
  const today = todayKst();
  const rooms = useQuery({ queryKey: qk.chatRooms(profile?.id), queryFn: () => api.chatRooms(profile!.id), enabled: Boolean(profile) });
  const byCounselor = new Map((rooms.data ?? []).map((r) => [r.counselor, r]));
  // 관리자가 숨긴 상담사는 목록에서 뺀다(받지 못하면 넷 모두)
  const visible = useVisibleCounselors();
  const aiEnabled = config.data?.ai.enabled ?? false;
  // 가입하면 바로 주는 질문권 수(공개 설정, 코드 기본 0) — 1 이상일 때만 게스트 안내에 함께 적는다
  const signupBonus = config.data?.signupBonusCredits ?? 0;

  return (
    <div className="min-h-page">
      <PageHeader title={t('ask.title')} width="wide" actions={<HeaderActions credits={false} />} />
      <Page width="wide">
        <div className="mb-3">
          <AskSegment />
        </div>
        {gate.failed && <SessionGateError onRetry={gate.retry} />}
        {profiles.isLoading && <Spinner />}
        {profiles.isFetched && list.length === 0 && (
          <Card className="mb-4 text-center">
            <p className="font-semibold">{t('ask.list.noProfileTitle')}</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-2">{t('ask.list.noProfileBody')}</p>
            <Button className="mt-3" onClick={() => navigate('/profiles/new?save=1&relation=self&next=/ask')}>
              {t('today.noProfileCta')}
            </Button>
          </Card>
        )}

        {/* 이용 현황 — 질문권 알약과 매일 저녁 질문권 안내(회원: 저녁 8시에 1회·무상 2회까지, 게스트: 가입 안내 — 가입 보너스가 켜져 있으면 그 수도 함께). 잔액을 받지 못하면 알약을 숨긴다 */}
        {aiEnabled && (
          <div role="group" aria-label={t('ask.room.status')}>
            {wallet.data && <CreditPill credits={wallet.data.credits} onClick={() => setPaywall(true)} />}
            {member && <p className="mt-2 text-xs leading-relaxed text-ink-3">{t('ask.dailyTicket.member', { credits: DAILY_TICKET_CREDITS, cap: DAILY_TICKET_FREE_CAP })}</p>}
            {user && !member && (
              <Link to="/signup?next=/ask" className="mt-2 inline-block text-xs leading-relaxed text-info underline">
                {signupBonus >= 1 ? t('ask.dailyTicket.guestBonus', { bonus: signupBonus, credits: DAILY_TICKET_CREDITS }) : t('ask.dailyTicket.guest', { credits: DAILY_TICKET_CREDITS })}
              </Link>
            )}
          </div>
        )}
        {!aiEnabled && config.isSuccess && <p className="rounded-xl bg-subtle px-3 py-2 text-xs leading-relaxed text-ink-2">{t('ask.ruleNotice')}</p>}

        {profile && (
          <div className="mt-4">
            <button type="button" onClick={() => setPickProfile(true)} aria-label={t('ask.list.profileChip', { label: profileLabel(profile) })} className={cx(barChipClass, 'font-semibold text-ink')}>
              {profileLabel(profile)}
              <ChevronDown className="size-4" aria-hidden />
            </button>
            <p className="mt-1.5 text-xs text-ink-3">{t('ask.list.profileNote')}</p>
          </div>
        )}

        <p className="mt-5 text-sm leading-relaxed text-ink-2">{t('ask.list.intro')}</p>
        <ul aria-label={t('ask.list.label')} className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {visible.map((c) => {
            const persona = COUNSELOR_PERSONAS[c];
            const room = byCounselor.get(c);
            const preview = room?.lastMessage ?? persona.tagline;
            const at = room?.lastMessage && room.lastAt ? roomTimeLabel(room.lastAt, today.iso) : null;
            const label = `${t('ask.list.rowLabel', { counselor: persona.name, style: persona.style, styleNote: persona.styleNote })}. ${at ? `${at}, ` : ''}${preview}`;
            return (
              <li key={c}>
                <Link to={counselorPath(c)} state={{ from: 'list' } satisfies RoomEntry} data-counselor-row={c} aria-label={label} className="flex items-center gap-3 px-4 py-3.5 hover:bg-subtle">
                  <CounselorAvatar counselor={c} size="lg" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-1.5">
                      <span className="text-[16px] font-semibold text-ink">{persona.name}</span>
                      <span className="shrink-0 rounded-full bg-subtle px-1.5 py-0.5 text-[11px] font-medium text-ink-3">{t('ask.list.aiBadge')}</span>
                      {at && <span className="tabular ml-auto shrink-0 text-[11px] text-ink-3">{at}</span>}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-ink-3">{t('ask.list.style', { style: persona.style, styleNote: persona.styleNote })}</span>
                    <span data-preview className={cx('mt-1 block truncate text-sm', room?.lastMessage ? 'text-ink-2' : 'text-ink-3')}>
                      {preview}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Page>
      <ProfileSheet open={pickProfile} onClose={() => setPickProfile(false)} list={list} current={profile?.id} onPick={choose} addPath="/profiles/new?save=1&next=/ask" />
      <ChatPaywallSheet open={paywall} onClose={() => setPaywall(false)} returnTo="/ask" subtitle={CHAT_PAYWALL_SUBTITLE} />
    </div>
  );
}

/** 상담사 대화방 /ask/:counselor — 모르는 상담사 키는 목록으로 보낸다 */
export function AskRoomPage() {
  const { counselor } = useParams();
  if (!isChatCounselor(counselor)) return <Navigate to="/ask" replace />;
  return <AskRoom key={counselor} counselor={counselor} paywallSubtitle={CHAT_PAYWALL_SUBTITLE} />;
}
