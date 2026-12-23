import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  COUNSELOR_PERSONAS,
  CRISIS_PATTERN,
  DAILY_TICKET_CREDITS,
  DAILY_TICKET_FREE_CAP,
  DEFAULT_CHAT_COUNSELOR,
  type ChatCounselor,
  type ChatMessageDto,
  type ChatSource,
  type DailyFortuneDto,
  type ProductDto,
  type ProfileDto,
} from '@saju/shared';
import { relationText } from '@saju/shared/profile';
import { ArrowLeft, ChevronDown, Copy, EllipsisVertical, MessageCircleQuestion, Plus, SendHorizontal, Ticket, Trash2 } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { Page } from '@/components/AppShell';
import { HeaderActions } from '@/components/HeaderActions';
import { AskSegment } from '@/components/AskSegment';
import { ContextQuiz, CounselorAvatar, CounselorRow, DateDivider, counselorBubbleClass } from '@/components/AskChat';
import { BottomSheet } from '@/components/BottomSheet';
import { PaywallSheet } from '@/components/PaywallSheet';
import { RewardedAdCard } from '@/components/RewardedAdCard';
import { toast } from '@/components/Toast';
import { Button, Card, EmptyState, IconButton, PageHeader, Spinner, cx } from '@/components/ui';
import { qk, useConfig, useProfiles, useWallet } from '@/hooks/queries';
import { SessionGateError, useSessionGate } from '@/hooks/useSessionGate';
import { usePurchase } from '@/hooks/usePurchase';
import { api, ApiError, friendlyMessage } from '@/lib/api';
import { contextForSend, counselorPath, counselorVars, hasBatchim, isChatCounselor, kstDateKey, readChatContexts, roomTimeLabel, timeLabel, topCategory, writeChatContext, type RoomEntry, type StoredChatContext } from '@/lib/askChat';
import { useVisibleCounselors } from '@/lib/counselorVisibility';
import { todayKst } from '@/lib/format';
import { isMember, useSession } from '@/lib/session';
import { uuid } from '@/lib/uuid';
import { track } from '@/lib/analytics';
import { t } from '@/lib/copy';
import { STORAGE_KEYS, storage } from '@/lib/storage';
import ko from '@/i18n/ko.json';

/** 분야별 추천 질문 분야(맞춤 정보의 '가장 궁금한 것'과 같은 열쇠) */
const POPULAR = Object.fromEntries(Object.entries(ko.ask.popular).map(([k, v]) => [k, Object.values(v)])) as Record<keyof typeof ko.ask.popular, string[]>;
const POPULAR_GROUPS = Object.keys(POPULAR) as (keyof typeof POPULAR)[];

/**
 * 입력창 위 추천 질문 — 앞에서부터
 * 1) 오늘의 운세에서 들어왔으면 오늘의 운세를 더 묻는 질문,
 * 2) 맞춤 정보의 '가장 궁금한 것' 분야의 질문(상담사는 말투 유형으로 나뉘고 모두 모든 분야를 받는다),
 * 3) 이 상담사의 말투가 드러나는 질문(ask.counselorQuestions).
 */
export function suggestionList(counselor: ChatCounselor, focus: string | undefined, first?: string | null): string[] {
  const mine = focus && focus in POPULAR ? POPULAR[focus as keyof typeof POPULAR] : [];
  const own = Object.values(ko.ask.counselorQuestions[counselor]);
  return [...new Set([...(first ? [first] : []), ...mine, ...own])];
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(t('ask.room.copied'));
  } catch {
    toast(t('ask.room.copyFailed'));
  }
}

const pillClass = 'tabular inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-3 text-[13px] font-semibold text-ink-2';
const barChipClass = 'inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink-2 hover:bg-subtle';

const profileLabel = (p: { name: string; relation: string; relationLabel?: string | null }) => {
  const rel = relationText(p);
  return rel === p.name ? p.name : `${rel} · ${p.name}`;
};

/**
 * 상담 대상(프로필) — 마지막으로 쓴 프로필(activeProfile) → 대표 → 첫 프로필.
 * 목록과 대화방이 같은 사람을 보도록 고를 때 activeProfile 에 적는다(오늘의 운세 화면과 같은 규칙).
 */
function useAskProfile() {
  const profiles = useProfiles();
  const list = profiles.data ?? [];
  const [profileId, setProfileId] = useState<string | undefined>(storage.get(STORAGE_KEYS.activeProfile) ?? undefined);
  const profile = list.find((p) => p.id === profileId) ?? list.find((p) => p.isPrimary) ?? list[0];
  const choose = (id: string) => {
    setProfileId(id);
    storage.set(STORAGE_KEYS.activeProfile, id);
  };
  return { profiles, list, profile, choose };
}

/** 질문권 알약 — 그 자리에서 질문권을 사는 창(PaywallSheet)을 연다(게스트도 보인다) */
function CreditPill({ credits, onClick }: { credits: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={pillClass}>
      <Ticket className="size-3.5 text-gold" aria-hidden />
      질문권 {credits}
    </button>
  );
}

/** 상담 대상 고르기 시트 — 목록과 대화방이 함께 쓴다 */
function ProfileSheet({ open, onClose, list, current, onPick, addPath }: { open: boolean; onClose: () => void; list: ProfileDto[]; current?: string; onPick: (id: string) => void; addPath: string }) {
  const navigate = useNavigate();
  return (
    <BottomSheet open={open} onClose={onClose} title={t('today.profileSwitch')}>
      <ul className="divide-y divide-line">
        {list.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              aria-pressed={p.id === current}
              className={cx('flex w-full items-center justify-between py-3.5 text-left', p.id === current && 'font-semibold')}
              onClick={() => {
                onPick(p.id);
                onClose();
              }}
            >
              {profileLabel(p)}
              <span className="text-sm text-ink-3">
                {p.zodiac}띠 · {p.birth.year}년생
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Button variant="secondary" block className="mt-3" onClick={() => navigate(addPath)}>
        {t('ask.room.addPerson')}
      </Button>
    </BottomSheet>
  );
}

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
  const purchase = usePurchase();
  const [paywall, setPaywall] = useState(false);
  const [pickProfile, setPickProfile] = useState(false);
  const today = todayKst();
  const rooms = useQuery({ queryKey: qk.chatRooms(profile?.id), queryFn: () => api.chatRooms(profile!.id), enabled: Boolean(profile) });
  const byCounselor = new Map((rooms.data ?? []).map((r) => [r.counselor, r]));
  // 관리자가 숨긴 상담사는 목록에서 뺀다(받지 못하면 넷 모두)
  const visible = useVisibleCounselors();
  const aiEnabled = config.data?.ai.enabled ?? false;

  const onPurchase = async (product: ProductDto) => {
    await purchase({ product, returnTo: '/ask' });
  };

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

        {/* 이용 현황 — 질문권 알약과 매일 저녁 질문권 안내(회원: 저녁 8시에 1회·무상 2회까지, 게스트: 가입 안내). 잔액을 받지 못하면 알약을 숨긴다 */}
        {aiEnabled && (
          <div role="group" aria-label={t('ask.room.status')}>
            {wallet.data && <CreditPill credits={wallet.data.credits} onClick={() => setPaywall(true)} />}
            {member && <p className="mt-2 text-xs leading-relaxed text-ink-3">{t('ask.dailyTicket.member', { credits: DAILY_TICKET_CREDITS, cap: DAILY_TICKET_FREE_CAP })}</p>}
            {user && !member && (
              <Link to="/signup?next=/ask" className="mt-2 inline-block text-xs leading-relaxed text-info underline">
                {t('ask.dailyTicket.guest', { credits: DAILY_TICKET_CREDITS })}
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
      <PaywallSheet open={paywall} onClose={() => setPaywall(false)} productIds={['chat_pack_10', 'chat_pack_30']} subtitle={CHAT_PAYWALL_SUBTITLE} onPurchase={onPurchase} />
    </div>
  );
}

/** 상담사 대화방 /ask/:counselor — 모르는 상담사 키는 목록으로 보낸다 */
export function AskRoomPage() {
  const { counselor } = useParams();
  if (!isChatCounselor(counselor)) return <Navigate to="/ask" replace />;
  return <AskRoom key={counselor} counselor={counselor} />;
}

/**
 * 상담사 대화방(메신저 형식).
 * 머리말(뒤로 가기는 상담사 목록으로, 상담사 사진·이름·'AI 상담사 · 말투 유형', 질문권 알약, 상담 메뉴) → 날짜 구분선과 말풍선
 * (먼저 건네는 인사·맞춤 질문 카드 포함) → 입력창 위 추천 질문·프로필·분야별 추천 질문('추천 질문' 시트).
 * 인사와 맞춤 질문 카드는 화면에서만 그리고 서버에 저장하지 않는다(질문권을 쓰지 않는다).
 * ?from=today(오늘의 운세에서 들어옴)면 첫 추천 질문을 오늘의 운세를 더 묻는 질문으로 둔다. 질문은 자동으로 보내지 않는다.
 */
function AskRoom({ counselor }: { counselor: ChatCounselor }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const gate = useSessionGate();
  const [search] = useSearchParams();
  const fromToday = search.get('from') === 'today';
  // 들어온 경로 — 목록·운세 뽑기는 링크의 state, 오늘의 운세 카드는 ?from=today(운세 뽑기 링크도 ?from=today 라 state 가 먼저다). 모르면 보내지 않는다
  const entry = (useLocation().state as RoomEntry | null)?.from;
  const source: ChatSource | undefined = entry === 'list' || entry === 'draw' ? entry : fromToday ? 'today' : undefined;
  const { profiles, list, profile, choose } = useAskProfile();
  const config = useConfig();
  const wallet = useWallet();
  const user = useSession((s) => s.user);
  const persona = COUNSELOR_PERSONAS[counselor];
  const vars = counselorVars(counselor);
  const roomPath = counselorPath(counselor);
  const [text, setText] = useState('');
  const [paywall, setPaywall] = useState(false);
  const [optimistic, setOptimistic] = useState<ChatMessageDto | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pickProfile, setPickProfile] = useState(false);
  const [popularOpen, setPopularOpen] = useState(false);
  const [contexts, setContexts] = useState(readChatContexts);
  const [editingContext, setEditingContext] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  // 하단 고정 입력 영역(추천 질문·상담 대상·입력창·안내)의 실제 높이 + 하단 탭까지의 거리.
  // 글꼴 크기·화면 폭·오류 문구에 따라 높이가 달라지므로 재서 대화 목록 아래 여백과 스크롤 기준으로 쓴다
  const composer = useRef<HTMLFormElement>(null);
  const [dock, setDock] = useState(360);
  useEffect(() => {
    const el = composer.current;
    if (!el) return;
    const measure = () => setDock(Math.ceil(window.innerHeight - el.getBoundingClientRect().top) + 16);
    measure();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  });
  const purchase = usePurchase();
  const today = todayKst();
  // 맞춤 정보는 프로필마다 저장하고 네 상담사가 함께 쓴다
  const ctx: StoredChatContext = (profile && contexts[profile.id]) || {};

  const history = useQuery({ queryKey: qk.chat(profile?.id, counselor), queryFn: () => api.chatHistory(profile!.id, counselor), enabled: Boolean(profile) });
  // 먼저 건네는 인사 — 오늘의 운세 화면과 같은 쿼리 키라 캐시를 함께 쓴다
  const daily = useQuery({
    queryKey: ['daily', profile?.id, today.iso, user?.id],
    queryFn: () => api.dailyByProfile(profile!.id, today.iso) as Promise<DailyFortuneDto>,
    enabled: Boolean(profile),
    staleTime: 10 * 60_000,
  });
  const send = useMutation({
    mutationFn: (message: string) => api.chatSend({ profileId: profile!.id, counselor, message, requestId: uuid(), context: contextForSend(ctx), source }),
    onMutate: (message) => setOptimistic({ id: 'pending', role: 'user', counselor, content: message, createdAt: new Date().toISOString() }),
    onSuccess: async () => {
      track('chat_sent');
      await qc.invalidateQueries({ queryKey: qk.chat(profile?.id, counselor) });
      void qc.invalidateQueries({ queryKey: qk.chatRooms(profile?.id) });
      // 질문권 잔액을 새로 받는다
      await qc.invalidateQueries({ queryKey: qk.wallet });
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'INSUFFICIENT_CREDITS') setPaywall(true);
    },
    onSettled: () => setOptimistic(null),
  });

  /** 이 프로필로 이 상담사와 나눈 대화만 지우기(서버 DELETE /chat?profileId&counselor) */
  const clear = useMutation({
    mutationFn: () => api.chatClear(profile!.id, counselor),
    onSuccess: async () => {
      setConfirmClear(false);
      qc.setQueryData(qk.chat(profile?.id, counselor), []);
      await qc.invalidateQueries({ queryKey: qk.chat(profile?.id, counselor) });
      void qc.invalidateQueries({ queryKey: qk.chatRooms(profile?.id) });
      toast(t('ask.clear.done', vars));
    },
  });

  // 서버가 상담사별로 돌려주지만, 다른 방의 말풍선이 섞여 보이지 않게 한 번 더 거른다(상담사가 없는 옛 대화는 진의 방)
  const mine = (history.data ?? []).filter((m) => (m.counselor ?? DEFAULT_CHAT_COUNSELOR) === counselor);
  const messages = [...mine, ...(optimistic ? [optimistic] : [])];
  useEffect(() => {
    bottom.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [messages.length, send.isPending, editingContext, dock]);

  const submit = (msg: string) => {
    const m = msg.trim();
    if (!m || send.isPending || !profile) return;
    setText('');
    send.mutate(m);
  };
  const aiEnabled = config.data?.ai.enabled ?? false;
  // 한 번 묻는 데 드는 질문권(AI_CHAT_CREDIT_COST) — 잔액이 이보다 적으면 질문할 수 없으니 보상형 광고 카드를 보여 준다
  const creditCost = config.data?.ai.creditCost ?? 1;
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');

  const onPurchase = async (product: ProductDto) => {
    await purchase({ product, returnTo: roomPath });
  };

  const saveContext = (next: StoredChatContext) => {
    if (!profile) return;
    setContexts(writeChatContext(profile.id, next));
  };

  // 먼저 건네는 인사 — 오늘의 운세에서 점수가 가장 높은 분야를 이 상담사의 말투로. 운세를 못 받으면 일반 인사
  const top = daily.data && 'categories' in daily.data ? topCategory(daily.data) : null;
  const greeting = profile && (top ? t(`ask.greeting.${counselor}.${top}`, { name: profile.name }) : daily.isError ? t(`ask.greeting.${counselor}.fallback`, { name: profile.name }) : null);
  // 오늘의 운세에서 들어왔으면 첫 추천 질문을 오늘의 운세를 더 묻는 질문으로
  const topLabel = top && daily.data ? daily.data.categories.find((c) => c.key === top)?.label : undefined;
  const todayChip = fromToday ? (topLabel ? t('ask.fromToday.field', { label: topLabel, labelEul: hasBatchim(topLabel) ? '을' : '를' }) : t('ask.fromToday.general')) : null;

  const quiz = profile && (
    <li>
      <ContextQuiz
        key={`${profile.id}:${editingContext}`}
        counselor={counselor}
        value={ctx}
        onAnswer={(field, option) => saveContext({ ...ctx, [field]: option })}
        onDone={() => {
          saveContext({ ...readChatContexts()[profile.id], done: true });
          setEditingContext(false);
          toast(t('ask.context.saved'));
        }}
      />
    </li>
  );
  const showFirstQuiz = Boolean(profile) && !ctx.done && !editingContext;

  // 날짜별로 묶는다 — 오늘 묶음은 늘 있고, 그 맨 앞에 인사와 (처음 한 번) 맞춤 질문 카드를 둔다
  const days: { key: string; items: ChatMessageDto[] }[] = [];
  for (const m of messages) {
    const key = kstDateKey(m.createdAt);
    const last = days[days.length - 1];
    if (last?.key === key) last.items.push(m);
    else days.push({ key, items: [m] });
  }
  if (!days.some((d) => d.key === today.iso)) days.push({ key: today.iso, items: [] });

  return (
    <div className="flex min-h-page flex-col">
      <PageHeader
        title={t('ask.title')}
        width="wide"
        left={
          <IconButton label={t('ask.room.back')} onClick={() => navigate('/ask')}>
            <ArrowLeft className="size-6" />
          </IconButton>
        }
        actions={<HeaderActions credits={false} />}
      />
      <Page width="wide" className="flex-1">
        {gate.failed && <SessionGateError onRetry={gate.retry} />}
        {profiles.isLoading && <Spinner />}
        {profiles.isFetched && list.length === 0 && (
          <EmptyState
            title={t('ask.noProfileTitle', vars)}
            body={t('ask.noProfileBody', vars)}
            action={<Button onClick={() => navigate(`/profiles/new?save=1&relation=self&next=${roomPath}`)}>{t('today.noProfileCta')}</Button>}
          />
        )}
        {profile && (
          <>
            {/* 대화방 머리말 — 상담사 사진·이름·'AI 상담사 · 말투 유형', 질문권 알약, 오른쪽에 상담 메뉴(맞춤 정보 바꾸기·대화 지우기) */}
            <div data-room={counselor} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
              <CounselorAvatar counselor={counselor} size="lg" />
              <div className="min-w-0 flex-1">
                <h2 className="text-[16px] font-semibold">{persona.name}</h2>
                <p className="text-xs leading-snug text-ink-3">{t('ask.room.subtitle', { style: persona.style })}</p>
              </div>
              {aiEnabled && wallet.data && (
                <div role="group" aria-label={t('ask.room.status')}>
                  <CreditPill credits={wallet.data.credits} onClick={() => setPaywall(true)} />
                </div>
              )}
              <button type="button" aria-label={t('ask.room.menu')} aria-haspopup="dialog" onClick={() => setMenuOpen(true)} className="grid size-10 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-subtle">
                <EllipsisVertical className="size-5" aria-hidden />
              </button>
            </div>
            {!aiEnabled && config.isSuccess && <p className="mt-3 rounded-xl bg-subtle px-3 py-2 text-xs leading-relaxed text-ink-2">{t('ask.ruleNotice')}</p>}

            {!history.isLoading && (
              <ol className="mt-5 space-y-4" aria-live="polite">
                {days.map((d) => (
                  <Fragment key={d.key}>
                    <DateDivider dateKey={d.key} />
                    {d.key === today.iso && greeting && (
                      <li data-greeting>
                        <CounselorRow counselor={counselor}>
                          <div className={counselorBubbleClass}>{greeting}</div>
                        </CounselorRow>
                      </li>
                    )}
                    {d.key === today.iso && showFirstQuiz && quiz}
                    {d.items.map((m) =>
                      m.role === 'user' ? (
                        <li key={m.id} data-msg className="animate-dot flex flex-col items-end">
                          <div data-bubble className="max-w-[82%] whitespace-pre-line rounded-2xl rounded-tr-md bg-action px-4 py-3 text-[15px] leading-relaxed text-on-action">
                            {m.content}
                          </div>
                          <time dateTime={m.createdAt} className="mt-1 text-[11px] text-ink-3">
                            {timeLabel(m.createdAt)}
                          </time>
                        </li>
                      ) : (
                        <li key={m.id} data-msg className="animate-dot">
                          <CounselorRow
                            counselor={counselor}
                            footer={
                              <div className="mt-1 flex items-center gap-2 text-[11px] text-ink-3">
                                <time dateTime={m.createdAt}>{timeLabel(m.createdAt)}</time>
                                <button type="button" onClick={() => void copyText(m.content)} aria-label={t('ask.room.copy')} className="inline-flex h-6 items-center gap-1 rounded-full px-1.5 hover:bg-subtle">
                                  <Copy className="size-3.5" aria-hidden />
                                  {t('ask.room.copy')}
                                </button>
                              </div>
                            }
                          >
                            <div data-bubble className={counselorBubbleClass}>
                              {m.content}
                            </div>
                          </CounselorRow>
                        </li>
                      ),
                    )}
                  </Fragment>
                ))}
                {editingContext && quiz}
                {send.isPending && (
                  <li>
                    <CounselorRow counselor={counselor}>
                      <div className={cx(counselorBubbleClass, 'text-sm text-ink-3')}>{t('ask.typing')}
                        <span className="typing-dots" aria-hidden>
                          <span />
                          <span />
                          <span />
                        </span>
                      </div>
                    </CounselorRow>
                  </li>
                )}
              </ol>
            )}
            {aiEnabled && user?.role !== 'admin' && wallet.data && wallet.data.credits < creditCost && <RewardedAdCard />}
            {lastUser && CRISIS_PATTERN.test(lastUser.content) && <p className="mt-4 rounded-xl bg-subtle p-3 text-sm text-info">{t('ask.crisisNote')}</p>}
            {send.error && !(send.error instanceof ApiError && send.error.code === 'INSUFFICIENT_CREDITS') && <p className="mt-3 text-sm text-danger">{friendlyMessage(send.error)}</p>}
            {mine.length > 0 && (
              <div className="mt-6 text-center">
                <button type="button" onClick={() => setConfirmClear(true)} disabled={send.isPending} className="inline-flex items-center gap-1.5 text-sm text-ink-3 underline disabled:opacity-40">
                  <Trash2 className="size-4" aria-hidden />
                  {t('ask.clear.button')}
                </button>
              </div>
            )}
            {/* 아래로 내릴 때 하단 고정 입력 영역(추천 질문·입력창·안내)과 하단 탭에 가리지 않게 여백을 둔다 */}
            <div ref={bottom} style={{ scrollMarginBottom: dock }} />
            <div aria-hidden style={{ height: dock }} />

            {/* 입력창 — 하단 탭 위에 고정. 위에 추천 질문·상담 대상·분야별 추천 질문, 아래에 AI 상담사 안내 */}
            <form
              ref={composer}
              className="safe-bottom fixed inset-x-0 bottom-[calc(84px+env(safe-area-inset-bottom))] z-30 border-t border-line bg-canvas"
              onSubmit={(e) => {
                e.preventDefault();
                submit(text);
              }}
            >
              <div className="mx-auto max-w-xl px-4 pb-1.5 pt-2">
                <div role="group" aria-label={t('ask.suggestionsTitle')} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
                  {suggestionList(counselor, ctx.focus, todayChip).map((q) => (
                    <button key={q} type="button" disabled={send.isPending} onClick={() => submit(q)} className={cx(barChipClass, 'border-line bg-subtle disabled:opacity-40')}>
                      {q}
                    </button>
                  ))}
                </div>
                <div className="no-scrollbar -mx-4 mt-2 flex items-center gap-2 overflow-x-auto px-4">
                  <button type="button" onClick={() => setPickProfile(true)} aria-label={t('ask.room.profileChip', { label: profileLabel(profile) })} className={cx(barChipClass, 'font-semibold text-ink')}>
                    {profileLabel(profile)}
                    <ChevronDown className="size-4" aria-hidden />
                  </button>
                  <Link to={`/profiles/new?save=1&next=${roomPath}`} className={barChipClass}>
                    <Plus className="size-4" aria-hidden />
                    {t('ask.room.addPerson')}
                  </Link>
                  <button type="button" onClick={() => setPopularOpen(true)} className={cx(barChipClass, 'ml-auto')}>
                    <MessageCircleQuestion className="size-4" aria-hidden />
                    {t('ask.room.popular')}
                  </button>
                </div>
                <div className="mt-2 flex items-end gap-2">
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value.slice(0, 500))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        submit(text);
                      }
                    }}
                    rows={1}
                    placeholder={t('ask.placeholder')}
                    aria-label={t('ask.placeholder')}
                    className="max-h-32 min-h-12 flex-1 resize-none rounded-2xl border border-line-strong bg-surface px-4 py-3 text-base outline-none focus:border-focus"
                  />
                  <button type="submit" aria-label={t('ask.send')} disabled={!text.trim() || send.isPending} className="grid size-12 shrink-0 place-items-center rounded-full bg-action text-on-action disabled:opacity-40">
                    <SendHorizontal className="size-5" />
                  </button>
                </div>
                <p className="mt-1.5 text-center text-[11px] text-ink-3">{t('ask.room.footnote', vars)}</p>
              </div>
            </form>
          </>
        )}
      </Page>
      <BottomSheet open={menuOpen} onClose={() => setMenuOpen(false)} title={t('ask.room.menu')}>
        <ul className="divide-y divide-line">
          <li>
            <button
              type="button"
              className="w-full py-3.5 text-left text-[15px]"
              onClick={() => {
                setMenuOpen(false);
                setEditingContext(true);
              }}
            >
              {t('ask.room.menuEditContext')}
            </button>
          </li>
          {mine.length > 0 && (
            <li>
              <button
                type="button"
                className="w-full py-3.5 text-left text-[15px]"
                onClick={() => {
                  setMenuOpen(false);
                  setConfirmClear(true);
                }}
              >
                {t('ask.clear.button')}
              </button>
            </li>
          )}
        </ul>
      </BottomSheet>
      <ProfileSheet
        open={pickProfile}
        onClose={() => setPickProfile(false)}
        list={list}
        current={profile?.id}
        onPick={(id) => {
          choose(id);
          setEditingContext(false);
        }}
        addPath={`/profiles/new?save=1&next=${roomPath}`}
      />
      <BottomSheet open={popularOpen} onClose={() => setPopularOpen(false)} title={t('ask.popularTitle')}>
        <div className="space-y-5">
          {POPULAR_GROUPS.map((g) => (
            <section key={g} aria-label={t(`ask.popularGroup.${g}`)}>
              <h3 className="text-sm font-semibold text-ink-3">{t(`ask.popularGroup.${g}`)}</h3>
              <ul className="mt-1 divide-y divide-line">
                {POPULAR[g].map((q) => (
                  <li key={q}>
                    <button
                      type="button"
                      disabled={send.isPending}
                      className="w-full py-3 text-left text-[15px] disabled:opacity-40"
                      onClick={() => {
                        setPopularOpen(false);
                        submit(q);
                      }}
                    >
                      {q}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </BottomSheet>
      <BottomSheet
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title={t('ask.clear.title', vars)}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setConfirmClear(false)}>
              {t('common.cancel')}
            </Button>
            <Button onClick={() => clear.mutate()} disabled={clear.isPending}>
              {t('ask.clear.confirm')}
            </Button>
          </div>
        }
      >
        <p className="text-[15px] leading-relaxed text-ink-2">{t('ask.clear.body', { ...vars, name: profile?.name ?? '' })}</p>
        {clear.error && <p className="mt-2 text-sm text-danger">{friendlyMessage(clear.error)}</p>}
      </BottomSheet>
      <PaywallSheet open={paywall} onClose={() => setPaywall(false)} productIds={['chat_pack_10', 'chat_pack_30']} subtitle={CHAT_PAYWALL_SUBTITLE} onPurchase={onPurchase} />
    </div>
  );
}
