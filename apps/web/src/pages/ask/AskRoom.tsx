import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { COUNSELOR_PERSONAS, CRISIS_PATTERN, DEFAULT_CHAT_COUNSELOR, type ChatCounselor, type ChatMessageDto, type ChatSource, type DailyFortuneDto } from '@saju/shared';
import { ArrowLeft, ChevronDown, EllipsisVertical, MessageCircleQuestion, Plus, SendHorizontal, Trash2 } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { Page } from '@/components/AppShell';
import { HeaderActions } from '@/components/HeaderActions';
import { ContextQuiz, CounselorAvatar, CounselorRow, DateDivider, counselorBubbleClass } from '@/components/AskChat';
import { BottomSheet } from '@/components/BottomSheet';
import { RewardedAdCard } from '@/components/RewardedAdCard';
import { toast } from '@/components/Toast';
import { Button, EmptyState, IconButton, PageHeader, Spinner, cx } from '@/components/ui';
import { qk, useConfig, useWallet } from '@/hooks/queries';
import { SessionGateError, useSessionGate } from '@/hooks/useSessionGate';
import { api, ApiError, friendlyMessage } from '@/lib/api';
import { contextForSend, counselorPath, counselorVars, hasBatchim, kstDateKey, readChatContexts, topCategory, writeChatContext, type RoomEntry, type StoredChatContext } from '@/lib/askChat';
import { todayKst } from '@/lib/format';
import { useSession } from '@/lib/session';
import { uuid } from '@/lib/uuid';
import { track } from '@/lib/analytics';
import { t } from '@/lib/copy';
import { ChatMessage } from './ChatMessage';
import { PopularSheet } from './PopularSheet';
import { ChatPaywallSheet, CreditPill, ProfileSheet, barChipClass, profileLabel, useAskProfile } from './shared';
import { suggestionList } from './suggestions';
import { useDockHeight } from './useDockHeight';

/**
 * 상담사 대화방(메신저 형식).
 * 머리말(뒤로 가기는 상담사 목록으로, 상담사 사진·이름·'AI 상담사 · 말투 유형', 질문권 알약, 상담 메뉴) → 날짜 구분선과 말풍선
 * (먼저 건네는 인사·맞춤 질문 카드 포함) → 입력창 위 추천 질문·프로필·분야별 추천 질문('추천 질문' 시트).
 * 인사와 맞춤 질문 카드는 화면에서만 그리고 서버에 저장하지 않는다(질문권을 쓰지 않는다).
 * ?from=today(오늘의 운세에서 들어옴)면 첫 추천 질문을 오늘의 운세를 더 묻는 질문으로 둔다. 질문은 자동으로 보내지 않는다.
 */
export function AskRoom({ counselor, paywallSubtitle }: { counselor: ChatCounselor; paywallSubtitle: string }) {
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
  const composer = useRef<HTMLFormElement>(null);
  const dock = useDockHeight(composer);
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
                    {d.items.map((m) => (
                      <ChatMessage key={m.id} message={m} counselor={counselor} />
                    ))}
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
      <PopularSheet
        open={popularOpen}
        onClose={() => setPopularOpen(false)}
        disabled={send.isPending}
        onPick={(q) => {
          setPopularOpen(false);
          submit(q);
        }}
      />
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
      <ChatPaywallSheet open={paywall} onClose={() => setPaywall(false)} returnTo={roomPath} subtitle={paywallSubtitle} />
    </div>
  );
}
