import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CRISIS_PATTERN, type ChatMessageDto, type ProductDto } from '@saju/shared';
import { SendHorizontal, Ticket, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useDesktop } from '@/lib/useDesktop';
import { useNavigate } from 'react-router';
import { Page } from '@/components/AppShell';
import { HeaderActions, headerPillClass } from '@/components/HeaderActions';
import { AskSegment } from '@/components/AskSegment';
import { BottomSheet } from '@/components/BottomSheet';
import { PaywallSheet } from '@/components/PaywallSheet';
import { RewardedAdCard } from '@/components/RewardedAdCard';
import { toast } from '@/components/Toast';
import { Button, Chip, EmptyState, PageHeader, Spinner, cx } from '@/components/ui';
import { qk, useConfig, useProfiles, useWallet } from '@/hooks/queries';
import { SessionGateError, useSessionGate } from '@/hooks/useSessionGate';
import { usePurchase } from '@/hooks/usePurchase';
import { api, ApiError, friendlyMessage } from '@/lib/api';
import { uuid } from '@/lib/uuid';
import { track } from '@/lib/analytics';
import { t } from '@/lib/copy';
import { STORAGE_KEYS, storage } from '@/lib/storage';

const SUGGESTIONS = ['career', 'money', 'workStyle', 'relationship'] as const;


export function AskPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const gate = useSessionGate();
  const desktop = useDesktop();
  const profiles = useProfiles();
  const config = useConfig();
  const wallet = useWallet();
  const list = profiles.data ?? [];
  const [profileId, setProfileId] = useState<string | undefined>(storage.get(STORAGE_KEYS.activeProfile) ?? undefined);
  const profile = list.find((p) => p.id === profileId) ?? list.find((p) => p.isPrimary) ?? list[0];
  const [text, setText] = useState('');
  const [paywall, setPaywall] = useState(false);
  const [optimistic, setOptimistic] = useState<ChatMessageDto | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const purchase = usePurchase();

  const history = useQuery({ queryKey: ['chat', profile?.id], queryFn: () => api.chatHistory(profile!.id), enabled: Boolean(profile) });
  const send = useMutation({
    mutationFn: (message: string) => api.chatSend(profile!.id, message, uuid()),
    onMutate: (message) => setOptimistic({ id: 'pending', role: 'user', content: message, createdAt: new Date().toISOString() }),
    onSuccess: async () => {
      track('chat_sent');
      await qc.invalidateQueries({ queryKey: ['chat', profile?.id] });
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
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, send.isPending]);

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
    await purchase({ product, returnTo: '/ask' });
  };

  // 사주 고르기 + 상담 기준 안내 — 모바일은 대화 위, 데스크톱은 오른쪽 열
  const context = profile && (
    <>
      {list.length > 1 && (
        <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pt-1 lg:mx-0 lg:mb-3 lg:flex-wrap lg:overflow-visible lg:px-0 lg:pt-0">
          {list.map((p) => (
            <Chip key={p.id} active={p.id === profile.id} onClick={() => setProfileId(p.id)}>
              {p.name}
            </Chip>
          ))}
        </div>
      )}
      <div className="mt-3 rounded-2xl border border-line bg-surface p-4 text-sm lg:mt-0 lg:rounded-3xl lg:p-6">
        <p className="font-semibold lg:text-[15px]">{t('ask.contextCard', { name: profile.name })}</p>
        <p className="mt-1 text-ink-2">
          {profile.birth.calendar === 'lunar' ? '음력' : '양력'} {profile.birth.year}.{profile.birth.month}.{profile.birth.day}생 · {profile.zodiac}띠
        </p>
        <p className="mt-2 text-xs text-ink-3 lg:mt-3 lg:leading-relaxed">{aiEnabled ? t('ask.aiNotice') : t('ask.ruleNotice')}</p>
      </div>
    </>
  );
  // 추천 질문 — 모바일은 대화가 없을 때만, 데스크톱은 오른쪽 열에 늘 (대화가 있으면 '이어서 물어보기')
  const suggestions = (
    <div className="mt-6 lg:mt-0 lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-6">
      <p className="text-sm font-semibold text-ink-2">{messages.length === 0 ? t('ask.suggestionsTitle') : t('ask.followUpTitle')}</p>
      <div className="mt-3 flex flex-col items-start gap-2">
        {SUGGESTIONS.map((k) => (
          <Chip key={k} onClick={() => submit(t(`ask.suggestions.${k}`))} className="lg:h-auto lg:min-h-10 lg:whitespace-normal lg:py-2 lg:text-left">
            {t(`ask.suggestions.${k}`)}
          </Chip>
        ))}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-page flex-col">
      <PageHeader
        title={t('ask.title')}
        width="wide"
        right={
          // 이 화면은 머리말 질문권 알약 대신 그 자리에서 질문권을 사는 창(PaywallSheet)을 여는 버튼을 쓴다(게스트도 보인다)
          wallet.data && aiEnabled ? (
            <button type="button" onClick={() => setPaywall(true)} className={headerPillClass()}>
              <Ticket className="size-4 text-gold" aria-hidden />
              질문권 {wallet.data.credits}
            </button>
          ) : undefined
        }
        actions={<HeaderActions credits={false} />}
      />
      <Page width="wide" className="flex-1 pb-40 lg:pb-12">
        <div className="mb-3 lg:hidden">
          <AskSegment />
        </div>
        {gate.failed && <SessionGateError onRetry={gate.retry} />}
        {profiles.isLoading && <Spinner />}
        {profiles.isFetched && list.length === 0 && (
          <div className="lg:mt-4 lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-8">
            <EmptyState title={t('today.noProfileTitle')} body="내 사주를 저장하면 사주 풀이를 바탕으로 고민에 답변해 드려요." action={<Button onClick={() => navigate('/profiles/new?save=1&relation=self&next=/ask')}>{t('today.noProfileCta')}</Button>} />
          </div>
        )}
        {profile && (
          // 데스크톱: 대화 8칸(입력창은 카드 아래쪽에 붙음) + 사주·질문권·추천 질문 4칸
          <div className="lg:mt-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
            <div className="lg:col-span-8 lg:flex lg:min-h-[calc(100dvh-10rem)] lg:flex-col lg:rounded-3xl lg:border lg:border-line lg:bg-surface">
              <div className="lg:flex-1 lg:px-8 lg:pb-6 lg:pt-8">
                {!desktop && context}
                {!desktop && messages.length === 0 && !history.isLoading && suggestions}

                <ol className="mt-6 space-y-4 lg:mt-0" aria-live="polite">
                  {messages.map((m) => (
                    <li key={m.id} className={cx('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                      <div className={cx('max-w-[85%] whitespace-pre-line rounded-2xl px-4 py-3 text-[15px] leading-relaxed lg:max-w-[80%] lg:px-5 lg:py-4 lg:text-base lg:leading-[1.8]', m.role === 'user' ? 'bg-action text-on-action' : 'border border-line bg-surface lg:bg-page')}>{m.content}</div>
                    </li>
                  ))}
                  {send.isPending && (
                    <li className="flex justify-start">
                      <div className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-ink-3">{t('ask.typing')}…</div>
                    </li>
                  )}
                </ol>
                {desktop && messages.length === 0 && !history.isLoading && <EmptyState title={t('empty.ask.title')} />}
                {aiEnabled && wallet.data && wallet.data.credits < creditCost && <RewardedAdCard />}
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
                <div ref={bottom} className="lg:scroll-mb-28" />
              </div>
              {/* 입력창 — 모바일은 하단 탭 위에 고정, 데스크톱은 대화 카드 아래쪽에 붙어 사이드바를 가리지 않는다 */}
              <form
                className="safe-bottom fixed inset-x-0 bottom-[calc(84px+env(safe-area-inset-bottom))] z-30 border-t border-line bg-canvas lg:sticky lg:bottom-0 lg:rounded-b-3xl lg:bg-surface"
                onSubmit={(e) => {
                  e.preventDefault();
                  submit(text);
                }}
              >
                <div className="mx-auto flex max-w-xl items-end gap-2 px-4 py-2 lg:max-w-none lg:gap-3 lg:px-8 lg:py-5">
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
                    className="max-h-32 min-h-12 flex-1 resize-none rounded-2xl border border-line-strong bg-surface px-4 py-3 text-base outline-none focus:border-focus lg:min-h-14 lg:py-4"
                  />
                  <button type="submit" aria-label={t('ask.send')} disabled={!text.trim() || send.isPending} className="grid size-12 shrink-0 place-items-center rounded-full bg-action text-on-action disabled:opacity-40 lg:size-14">
                    <SendHorizontal className="size-5" />
                  </button>
                </div>
              </form>
            </div>

            {desktop && (
              <aside className="lg:col-span-4 lg:space-y-4">
                {context}
                {aiEnabled && wallet.data && (
                  <div className="rounded-3xl border border-line bg-surface p-6">
                    <p className="text-sm font-semibold text-ink-3">{t('ask.side.creditsTitle')}</p>
                    <p className="tabular mt-1 font-serif text-[32px] font-bold">{t('ask.side.creditsCount', { count: wallet.data.credits })}</p>
                    <p className="mt-1 text-sm text-ink-3">{t('ask.side.costNote', { count: creditCost })}</p>
                    <Button variant="secondary" block className="mt-4" onClick={() => setPaywall(true)}>
                      {t('ask.side.buy')}
                    </Button>
                  </div>
                )}
                {!history.isLoading && suggestions}
              </aside>
            )}
          </div>
        )}
      </Page>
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
      <PaywallSheet open={paywall} onClose={() => setPaywall(false)} productIds={['chat_pack_30', 'chat_pack_10']} subtitle="저장한 사주의 계산 결과를 바탕으로 AI가 답변합니다. 질문권은 유효기간이 없어요." onPurchase={onPurchase} />
    </div>
  );
}
