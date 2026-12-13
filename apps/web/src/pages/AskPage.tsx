import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CRISIS_PATTERN, type ChatMessageDto, type DailyFortuneDto, type ProductDto } from '@saju/shared';
import { relationText } from '@saju/shared/profile';
import { ChevronDown, Copy, EllipsisVertical, MessageCircleQuestion, Plus, SendHorizontal, Ticket, Trash2 } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Page } from '@/components/AppShell';
import { HeaderActions } from '@/components/HeaderActions';
import { AskSegment } from '@/components/AskSegment';
import { ContextQuiz, CounselorAvatar, CounselorRow, DateDivider, counselorBubbleClass } from '@/components/AskChat';
import { BottomSheet } from '@/components/BottomSheet';
import { PaywallSheet } from '@/components/PaywallSheet';
import { RewardedAdCard } from '@/components/RewardedAdCard';
import { toast } from '@/components/Toast';
import { Button, EmptyState, PageHeader, Spinner, cx } from '@/components/ui';
import { qk, useConfig, useProfiles, useWallet } from '@/hooks/queries';
import { SessionGateError, useSessionGate } from '@/hooks/useSessionGate';
import { usePurchase } from '@/hooks/usePurchase';
import { api, ApiError, friendlyMessage } from '@/lib/api';
import { contextForSend, kstDateKey, readChatContexts, timeLabel, topCategory, writeChatContext, type StoredChatContext } from '@/lib/askChat';
import { todayKst } from '@/lib/format';
import { isMember, useSession } from '@/lib/session';
import { uuid } from '@/lib/uuid';
import { track } from '@/lib/analytics';
import { t } from '@/lib/copy';
import { STORAGE_KEYS, storage } from '@/lib/storage';
import ko from '@/i18n/ko.json';

const SUGGESTIONS = ['career', 'money', 'workStyle', 'relationship'] as const;
/** 분야별 추천 질문 분야(맞춤 정보의 '가장 궁금한 것'과 같은 열쇠) */
const POPULAR = Object.fromEntries(Object.entries(ko.ask.popular).map(([k, v]) => [k, Object.values(v)])) as Record<keyof typeof ko.ask.popular, string[]>;
const POPULAR_GROUPS = Object.keys(POPULAR) as (keyof typeof POPULAR)[];

/** 입력창 위 추천 질문 — 맞춤 정보에서 고른 '가장 궁금한 것' 분야의 질문을 앞에 둔다 */
function suggestionList(focus: string | undefined): string[] {
  const base = SUGGESTIONS.map((k) => t(`ask.suggestions.${k}`));
  const first = focus && focus in POPULAR ? POPULAR[focus as keyof typeof POPULAR] : [];
  return [...new Set([...first, ...base])];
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

/**
 * 물어보기 — AI 상담 대화방(메신저 형식).
 * 머리말(상담사 사진·이름·부제) → 오늘 무료·질문권 알약 → 날짜 구분선과 말풍선(먼저 건네는 인사·맞춤 질문 카드 포함) → 입력창 위 추천 질문·프로필·분야별 추천 질문('추천 질문' 시트).
 * 인사와 맞춤 질문 카드는 화면에서만 그리고 서버에 저장하지 않는다(질문권을 쓰지 않는다).
 */
export function AskPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const gate = useSessionGate();
  const profiles = useProfiles();
  const config = useConfig();
  const wallet = useWallet();
  const user = useSession((s) => s.user);
  const member = isMember(user);
  const list = profiles.data ?? [];
  const [profileId, setProfileId] = useState<string | undefined>(storage.get(STORAGE_KEYS.activeProfile) ?? undefined);
  const profile = list.find((p) => p.id === profileId) ?? list.find((p) => p.isPrimary) ?? list[0];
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
  const ctx: StoredChatContext = (profile && contexts[profile.id]) || {};

  const history = useQuery({ queryKey: ['chat', profile?.id], queryFn: () => api.chatHistory(profile!.id), enabled: Boolean(profile) });
  // 먼저 건네는 인사 — 오늘의 운세 화면과 같은 쿼리 키라 캐시를 함께 쓴다
  const daily = useQuery({
    queryKey: ['daily', profile?.id, today.iso, user?.id],
    queryFn: () => api.dailyByProfile(profile!.id, today.iso) as Promise<DailyFortuneDto>,
    enabled: Boolean(profile),
    staleTime: 10 * 60_000,
  });
  const send = useMutation({
    mutationFn: (message: string) => api.chatSend(profile!.id, message, uuid(), contextForSend(ctx)),
    onMutate: (message) => setOptimistic({ id: 'pending', role: 'user', content: message, createdAt: new Date().toISOString() }),
    onSuccess: async (data) => {
      track('chat_sent');
      if (data.usedFree) toast(t('ask.free.used'));
      await qc.invalidateQueries({ queryKey: ['chat', profile?.id] });
      // 질문권 잔액과 오늘 남은 무료 질문(지갑 응답의 dailyFreeChat)을 새로 받는다
      await qc.invalidateQueries({ queryKey: qk.wallet });
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'INSUFFICIENT_CREDITS') setPaywall(true);
    },
    onSettled: () => setOptimistic(null),
  });

  /** 이 프로필과 나눈 대화 지우기(서버 DELETE /chat) */
  const clear = useMutation({
    mutationFn: () => api.chatClear(profile!.id),
    onSuccess: async () => {
      setConfirmClear(false);
      qc.setQueryData(['chat', profile?.id], []);
      await qc.invalidateQueries({ queryKey: ['chat', profile?.id] });
      toast(t('ask.clear.done'));
    },
  });

  const messages = [...(history.data ?? []), ...(optimistic ? [optimistic] : [])];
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
  const freeChat = wallet.data?.dailyFreeChat;

  const onPurchase = async (product: ProductDto) => {
    await purchase({ product, returnTo: '/ask' });
  };

  const saveContext = (next: StoredChatContext) => {
    if (!profile) return;
    setContexts(writeChatContext(profile.id, next));
  };

  // 먼저 건네는 인사 — 오늘의 운세에서 점수가 가장 높은 분야. 운세를 못 받으면 일반 인사
  const top = daily.data && 'categories' in daily.data ? topCategory(daily.data) : null;
  const greeting = profile && (top ? t(`ask.greeting.${top}`, { name: profile.name }) : daily.isError ? t('ask.greeting.fallback', { name: profile.name }) : null);

  const quiz = profile && (
    <li>
      <ContextQuiz
        key={`${profile.id}:${editingContext}`}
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

  const profileLabel = (p: { name: string; relation: string; relationLabel?: string | null }) => {
    const rel = relationText(p);
    return rel === p.name ? p.name : `${rel} · ${p.name}`;
  };

  return (
    <div className="flex min-h-page flex-col">
      <PageHeader title={t('ask.title')} width="wide" actions={<HeaderActions credits={false} />} />
      <Page width="wide" className="flex-1">
        <div className="mb-3">
          <AskSegment />
        </div>
        {gate.failed && <SessionGateError onRetry={gate.retry} />}
        {profiles.isLoading && <Spinner />}
        {profiles.isFetched && list.length === 0 && (
          <EmptyState title={t('ask.noProfileTitle')} body={t('ask.noProfileBody')} action={<Button onClick={() => navigate('/profiles/new?save=1&relation=self&next=/ask')}>{t('today.noProfileCta')}</Button>} />
        )}
        {profile && (
          <>
            {/* 대화방 머리말 — 상담사 사진·이름·부제, 오른쪽에 상담 메뉴(맞춤 정보 바꾸기·대화 지우기) */}
            <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
              <CounselorAvatar size="lg" />
              <div className="min-w-0 flex-1">
                <h2 className="text-[16px] font-semibold">{t('ask.room.name')}</h2>
                <p className="text-xs leading-snug text-ink-3">{t('ask.room.subtitle')}</p>
              </div>
              <button type="button" aria-label={t('ask.room.menu')} aria-haspopup="dialog" onClick={() => setMenuOpen(true)} className="grid size-10 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-subtle">
                <EllipsisVertical className="size-5" aria-hidden />
              </button>
            </div>

            {/* 상태 알약 — 오늘 무료(회원)·로그인 안내(게스트)·질문권. 값이 없으면 숨긴다 */}
            {aiEnabled && (
              <div role="group" aria-label={t('ask.room.status')} className="mt-3 flex flex-wrap items-center gap-2">
                {member && freeChat && <span className={pillClass}>{t('ask.free.pill', { remaining: freeChat.remaining, limit: freeChat.limit })}</span>}
                {user && !member && (
                  <Link to="/login?next=/ask" className={cx(pillClass, 'text-info')}>
                    {t('ask.free.guest')}
                  </Link>
                )}
                {wallet.data && (
                  // 질문권 알약 — 그 자리에서 질문권을 사는 창(PaywallSheet)을 연다(게스트도 보인다)
                  <button type="button" onClick={() => setPaywall(true)} className={pillClass}>
                    <Ticket className="size-3.5 text-gold" aria-hidden />
                    질문권 {wallet.data.credits}
                  </button>
                )}
              </div>
            )}
            {!aiEnabled && config.isSuccess && <p className="mt-3 rounded-xl bg-subtle px-3 py-2 text-xs leading-relaxed text-ink-2">{t('ask.ruleNotice')}</p>}

            {!history.isLoading && (
              <ol className="mt-5 space-y-4" aria-live="polite">
                {days.map((d) => (
                  <Fragment key={d.key}>
                    <DateDivider dateKey={d.key} />
                    {d.key === today.iso && greeting && (
                      <li data-greeting>
                        <CounselorRow>
                          <div className={counselorBubbleClass}>{greeting}</div>
                        </CounselorRow>
                      </li>
                    )}
                    {d.key === today.iso && showFirstQuiz && quiz}
                    {d.items.map((m) =>
                      m.role === 'user' ? (
                        <li key={m.id} data-msg className="flex flex-col items-end">
                          <div data-bubble className="max-w-[82%] whitespace-pre-line rounded-2xl rounded-tr-md bg-action px-4 py-3 text-[15px] leading-relaxed text-on-action">
                            {m.content}
                          </div>
                          <time dateTime={m.createdAt} className="mt-1 text-[11px] text-ink-3">
                            {timeLabel(m.createdAt)}
                          </time>
                        </li>
                      ) : (
                        <li key={m.id} data-msg>
                          <CounselorRow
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
                    <CounselorRow>
                      <div className={cx(counselorBubbleClass, 'text-sm text-ink-3')}>{t('ask.typing')}…</div>
                    </CounselorRow>
                  </li>
                )}
              </ol>
            )}
            {aiEnabled && user?.role !== 'admin' && wallet.data && wallet.data.credits < creditCost && !(freeChat && freeChat.remaining > 0) && <RewardedAdCard />}
            {lastUser && CRISIS_PATTERN.test(lastUser.content) && <p className="mt-4 rounded-xl bg-subtle p-3 text-sm text-info">{t('ask.crisisNote')}</p>}
            {send.error && !(send.error instanceof ApiError && send.error.code === 'INSUFFICIENT_CREDITS') && <p className="mt-3 text-sm text-danger">{friendlyMessage(send.error)}</p>}
            {(history.data?.length ?? 0) > 0 && (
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

            {/* 입력창 — 하단 탭 위에 고정. 위에 추천 질문·상담 대상·분야별 추천 질문, 아래에 AI 상담 안내 */}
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
                  {suggestionList(ctx.focus).map((q) => (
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
                  <Link to="/profiles/new?save=1&next=/ask" className={barChipClass}>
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
                <p className="mt-1.5 text-center text-[11px] text-ink-3">{t('ask.room.footnote')}</p>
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
          {(history.data?.length ?? 0) > 0 && (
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
      <BottomSheet open={pickProfile} onClose={() => setPickProfile(false)} title={t('today.profileSwitch')}>
        <ul className="divide-y divide-line">
          {list.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                aria-pressed={p.id === profile?.id}
                className={cx('flex w-full items-center justify-between py-3.5 text-left', p.id === profile?.id && 'font-semibold')}
                onClick={() => {
                  setProfileId(p.id);
                  setEditingContext(false);
                  setPickProfile(false);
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
        <Button variant="secondary" block className="mt-3" onClick={() => navigate('/profiles/new?save=1&next=/ask')}>
          {t('ask.room.addPerson')}
        </Button>
      </BottomSheet>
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
        title={t('ask.clear.title')}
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
        <p className="text-[15px] leading-relaxed text-ink-2">{t('ask.clear.body', { name: profile?.name ?? '' })}</p>
        {clear.error && <p className="mt-2 text-sm text-danger">{friendlyMessage(clear.error)}</p>}
      </BottomSheet>
      <PaywallSheet open={paywall} onClose={() => setPaywall(false)} productIds={['chat_pack_10', 'chat_pack_30']} subtitle="저장한 사주의 계산 결과를 바탕으로 AI가 답변합니다. 질문권은 유효기간이 없어요." onPurchase={onPurchase} />
    </div>
  );
}
