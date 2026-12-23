/**
 * /dream/ask — AI 꿈풀이. 입력 화면에는 광고를 넣지 않는다(상담 입력창 주변 금지 정책).
 */
import type { ProductDto } from '@saju/shared';
import { DREAM_CRISIS_PATTERN, DREAM_TEXT_MAX, DREAM_TEXT_MIN, dreamTitle, extractDreamSymbols, getDreamEntry, resolveDreamTerm, type DreamInterpretationDto } from '@saju/shared/dream';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Page } from '@/components/AppShell';
import { CounselorAvatar, CounselorIntro } from '@/components/Counselor';
import { PaywallSheet } from '@/components/PaywallSheet';
import { RewardedAdCard } from '@/components/RewardedAdCard';
import { Badge, Button, Chip } from '@/components/ui';
import { qk, useConfig, useProfiles, useWallet } from '@/hooks/queries';
import { usePageMeta } from '@/hooks/usePageMeta';
import { SessionGateError, useSessionGate } from '@/hooks/useSessionGate';
import { useSession } from '@/lib/session';
import { usePurchase } from '@/hooks/usePurchase';
import { api, ApiError, friendlyMessage } from '@/lib/api';
import { uuid } from '@/lib/uuid';
import { honorOf, t } from '@/lib/copy';
import { DreamHeader, PC_CARD, SITE, ToneBadge } from './parts';

const CRISIS_NOTE = t('ask.crisisNote');
const LAST_RESULT_KEY = 'yd.dreamLast';

function readLast(): { text: string; result: DreamInterpretationDto } | null {
  try {
    const raw = window.sessionStorage.getItem(LAST_RESULT_KEY);
    return raw ? (JSON.parse(raw) as { text: string; result: DreamInterpretationDto }) : null;
  } catch {
    return null;
  }
}
function saveLast(v: { text: string; result: DreamInterpretationDto }) {
  try {
    // 꿈 이야기는 민감할 수 있어 탭을 닫으면 사라지는 sessionStorage 에만 둔다
    window.sessionStorage.setItem(LAST_RESULT_KEY, JSON.stringify(v));
  } catch {
    /* 저장 못 해도 화면은 그대로 */
  }
}

export function DreamAskPage() {
  const gate = useSessionGate();
  const qc = useQueryClient();
  const config = useConfig();
  const wallet = useWallet();
  // 관리자는 질문권을 쓰지 않으므로 보상형 광고 카드를 띄우지 않는다
  const isAdmin = useSession((s) => s.user?.role === 'admin');
  const profiles = useProfiles();
  const purchase = usePurchase();
  const [params, setParams] = useSearchParams();
  const last = useMemo(readLast, []);
  const [text, setText] = useState(() => {
    const k = params.get('k');
    const e = k ? (getDreamEntry(k) ?? resolveDreamTerm(k)) : undefined;
    if (e) return `${dreamTitle(e)}을 꿨어요. `;
    const prefill = params.get('text');
    if (prefill) return prefill.slice(0, DREAM_TEXT_MAX);
    return last?.text ?? '';
  });
  const [result, setResult] = useState<DreamInterpretationDto | null>(() => (params.get('k') || params.get('text') ? null : (last?.result ?? null)));
  const [choice, setChoice] = useState<string | null>(null); // null = 대표 프로필, 'none' = 사주 없이
  const [paywall, setPaywall] = useState(false);
  const resultRef = useRef<HTMLElement>(null);

  usePageMeta({
    title: `${SITE} | AI 꿈풀이 — 내 꿈 이야기로 풀어 보기`,
    description: '꿈 내용을 적으면 꿈해몽 사전의 전통 해석을 바탕으로 AI가 맞춤 풀이를 써 드려요.',
    canonicalPath: '/dream/ask',
  });

  const aiEnabled = config.data?.ai.enabled ?? false;
  // 한 번 풀이에 드는 질문권 — 잔액이 이보다 적으면 보상형 광고 카드를 보여 준다
  const creditCost = config.data?.ai.creditCost ?? 1;
  const list = profiles.data ?? [];
  const primary = list.find((p) => p.isPrimary) ?? list[0];
  const selected = choice === 'none' ? null : (list.find((p) => p.id === choice) ?? primary ?? null);
  const deferred = useDeferredValue(text);
  const preview = useMemo(() => extractDreamSymbols(deferred, 6), [deferred]);
  const trimmed = text.trim();
  const crisisNow = DREAM_CRISIS_PATTERN.test(text) || Boolean(result?.crisis);

  const interpret = useMutation({
    mutationFn: () => api.dreamInterpret({ text: trimmed, requestId: uuid(), ...(selected ? { profileId: selected.id } : {}), ...(choice === 'none' ? { withoutSaju: true } : {}) }),
    onSuccess: async (r) => {
      setResult(r);
      saveLast({ text: trimmed, result: r });
      // 미리 채운 주소(?k=·?text=)를 지워 두면, 상징 페이지에 갔다가 돌아와도 방금 풀이가 그대로 보인다
      if (params.has('k') || params.has('text')) setParams({}, { replace: true, preventScrollReset: true });
      await qc.invalidateQueries({ queryKey: qk.wallet });
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'INSUFFICIENT_CREDITS') setPaywall(true);
    },
  });

  useEffect(() => {
    if (result && interpret.isSuccess) resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [result, interpret.isSuccess]);

  const canSubmit = trimmed.length >= DREAM_TEXT_MIN && gate.ready && !interpret.isPending;
  const onPurchase = async (product: ProductDto) => {
    await purchase({ product, returnTo: '/dream/ask' });
  };

  return (
    <div className="min-h-page pb-16">
      <DreamHeader
        title="AI 꿈풀이"
        fallback="/dream"
        width="medium"
        right={
          wallet.data && aiEnabled ? (
            <button type="button" onClick={() => setPaywall(true)} className="tabular rounded-full border border-line-strong px-3 py-1.5 text-sm">
              질문권 {wallet.data.credits}
            </button>
          ) : undefined
        }
      />
      <Page width="medium">
        {gate.failed && <SessionGateError onRetry={gate.retry} />}
        {/* 데스크톱: 입력 영역을 가운데 흰 카드 하나로 */}
        <div className={`${PC_CARD} lg:mt-6`}>
          {/* 꿈해몽 상담사 몽이 묻는 자리 */}
          <CounselorIntro counselor="mong" className="mt-4 lg:mt-0" />
          <h2 className="mt-5 font-serif text-[22px] font-semibold leading-snug lg:text-[26px]">어떤 꿈을 꾸셨나요?</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-2">기억나는 장면과 그때의 느낌을 편하게 적어 주세요. 꿈에 나온 것들을 꿈해몽 사전에서 찾아, 전해 오는 풀이를 바탕으로 풀어 드려요.</p>
          <p className="mt-3 rounded-xl bg-subtle p-3 text-sm leading-relaxed text-ink-2">
            {aiEnabled ? 'AI가 꿈 이야기와 사전의 전통 해석을 바탕으로 풀이를 작성해요. 한 번 풀이할 때마다 질문권 1회가 차감돼요.' : '현재 AI 꿈풀이를 준비 중이어서, 사전의 전통 해석을 엮은 기본 풀이를 드려요. 질문권은 차감되지 않아요.'}
          </p>

          <form
            className="mt-6"
            onSubmit={(e) => {
              e.preventDefault();
              if (canSubmit) interpret.mutate();
            }}
          >
            <label htmlFor="dream-text" className="flex items-center justify-between text-[15px] font-semibold">
              꿈 내용
              <span className="tabular text-sm font-normal text-ink-3">
                {text.length}/{DREAM_TEXT_MAX}
              </span>
            </label>
            <textarea
              id="dream-text"
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, DREAM_TEXT_MAX))}
              rows={6}
              placeholder="예) 큰 뱀이 집 안으로 들어와 제 손을 물었어요. 무섭기보다는 신기한 느낌이었어요."
              className="mt-2 w-full resize-none rounded-xl border border-line-strong bg-surface px-4 py-3 text-base leading-relaxed outline-none placeholder:text-ink-3 focus:border-focus lg:min-h-48 lg:px-5 lg:py-4 lg:text-[17px]"
            />
            <div className="mt-2 min-h-6 text-sm text-ink-3" aria-live="polite">
              {preview.length > 0 ? (
                <span>
                  사전에서 찾은 상징 <span className="font-medium text-ink-2">{preview.map((m) => m.entry.keyword).join(' · ')}</span>
                </span>
              ) : trimmed.length > 0 ? (
                <span>사람·동물·물건·장소를 적으면 사전에서 상징을 찾아요.</span>
              ) : null}
            </div>

            {aiEnabled && list.length > 0 && (
              <fieldset className="mt-5">
                <legend className="text-[15px] font-semibold">사주와 함께 보기</legend>
                <p className="mt-1 text-sm text-ink-3">선택한 사람의 타고난 성향을 반영해 풀이 끝에 한두 문장을 덧붙여요.</p>
                <div className="no-scrollbar -mx-5 mt-2 flex gap-2 overflow-x-auto px-5 lg:mx-0 lg:flex-wrap lg:px-0">
                  {list.map((p) => (
                    <Chip key={p.id} active={selected?.id === p.id} onClick={() => setChoice(p.id)}>
                      {p.name}
                    </Chip>
                  ))}
                  <Chip active={choice === 'none'} onClick={() => setChoice('none')}>
                    사주 없이
                  </Chip>
                </div>
              </fieldset>
            )}

            {crisisNow && (
              <p role="note" className="mt-4 rounded-xl bg-subtle p-3 text-sm leading-relaxed text-info">
                {CRISIS_NOTE}
              </p>
            )}

            <Button type="submit" block size="lg" className="mt-6 lg:h-15 lg:text-lg" disabled={!canSubmit} loading={interpret.isPending}>
              {interpret.isPending ? '꿈을 읽고 있어요' : aiEnabled ? '꿈풀이 보기 · 질문권 1회' : '꿈풀이 보기'}
            </Button>
            {trimmed.length > 0 && trimmed.length < DREAM_TEXT_MIN && <p className="mt-2 text-sm text-ink-3">꿈 내용을 {DREAM_TEXT_MIN}자 이상 적어 주세요.</p>}
            {interpret.error && !(interpret.error instanceof ApiError && interpret.error.code === 'INSUFFICIENT_CREDITS') && (
              <p role="alert" className="mt-3 text-sm text-danger">
                {friendlyMessage(interpret.error)}
              </p>
            )}
            <p className="mt-3 text-xs leading-relaxed text-ink-3">꿈 이야기는 풀이를 만드는 데에만 쓰고 서버에 저장하지 않아요.</p>
          </form>
        </div>

        {aiEnabled && !isAdmin && wallet.data && wallet.data.credits < creditCost && <RewardedAdCard />}

        {result && <DreamResult ref={resultRef} result={result} />}

        <p className="mt-10 text-sm">
          <Link to="/dream" className="inline-flex items-center gap-1 font-semibold text-gold">
            꿈해몽 사전 둘러보기
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </p>
      </Page>
      <PaywallSheet open={paywall} onClose={() => setPaywall(false)} productIds={['chat_pack_10', 'chat_pack_30']} subtitle="AI 상담과 AI 꿈풀이에 함께 쓰는 질문권이에요. 질문권은 유효기간이 없어요." onPurchase={onPurchase} />
    </div>
  );
}

function DreamResult({ result, ref }: { result: DreamInterpretationDto; ref: React.Ref<HTMLElement> }) {
  return (
    <section ref={ref} aria-labelledby="dream-result-title" className="mt-10 scroll-mt-20 border-t border-line pt-8 lg:mt-6 lg:rounded-3xl lg:border lg:bg-surface lg:p-8">
      <div className="flex flex-wrap items-center gap-2 text-sm text-ink-3">
        {result.generator === 'ai' && (
          <>
            <CounselorAvatar counselor="mong" />
            <span className="font-medium text-ink-2">{t('counselors.mong.resultBy')}</span>
          </>
        )}
        <Badge tone={result.generator === 'ai' ? 'gold' : 'default'}>{result.generator === 'ai' ? 'AI가 쓴 풀이' : '기본 풀이'}</Badge>
        {result.profileName && <span>{honorOf(result.profileName)} 사주와 함께 봤어요</span>}
      </div>
      <h2 id="dream-result-title" className="mt-3 font-serif text-[22px] font-semibold leading-snug lg:text-[26px]">
        {result.headline}
      </h2>
      <div className="prose-reading mt-4 space-y-4 text-[17px] leading-relaxed lg:leading-[1.8]">
        {result.paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>

      {result.symbols.length > 0 && (
        <section className="mt-8" aria-labelledby="dream-symbols">
          <h3 id="dream-symbols" className="font-semibold">
            사전에서 찾은 상징
          </h3>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {result.symbols.map((s) => (
              <li key={s.slug}>
                <Link to={`/dream/${s.slug}`} className="flex h-full items-start gap-3 rounded-2xl border border-line bg-surface p-4 hover:border-line-strong">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="font-semibold">{s.keyword}</span>
                      <ToneBadge tone={s.variation?.tone ?? s.tone} />
                    </span>
                    <span className="mt-1 block text-sm leading-relaxed text-ink-2">{s.variation ? s.variation.title : s.summary}</span>
                  </span>
                  <ChevronRight className="mt-0.5 size-5 shrink-0 text-ink-3" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {result.creditsCharged > 0 && (
        <p className="mt-6 text-sm text-ink-3">
          질문권 {result.creditsCharged}회를 썼어요 · 남은 질문권 {result.creditsLeft}회
        </p>
      )}
      <div className="mt-6 space-y-1.5 text-xs leading-relaxed text-ink-3">
        <p>{result.notice}</p>
        <p>{result.disclaimer}</p>
      </div>
    </section>
  );
}
