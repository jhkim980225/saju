/**
 * 꿈해몽 화면들이 함께 쓰는 조각 — 머리말, 길흉 표시, 항목 링크, 사전 검색, AI 꿈풀이 안내 카드, 맺음말.
 * pages/DreamPages.tsx 묶음(지연 로딩)에서만 불러온다.
 */
import { DREAM_DISCLAIMER, DREAM_SOURCE_NOTE, DREAM_TONE_HINT, DREAM_TONE_LABEL, dreamTitle, searchDreams, type DreamEntry, type DreamTone } from '@saju/shared/dream';
import { ArrowLeft, ChevronRight, MoonStar, Search } from 'lucide-react';
import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Card, IconButton, PageHeader, cx, type PageWidth } from '@/components/ui';
import { hasAppHistory } from '@/hooks/useGoBack';
import { t } from '@/lib/copy';
import { IS_TOSS } from '@/lib/platform';

export const SITE = '달달사주';
/** 데스크톱에서만 흰 카드로 감싼다(모바일은 지금처럼 바탕 위에 그대로) */
export const PC_CARD = 'lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-8';

export const dreamPath = (e: Pick<DreamEntry, 'slug'>) => `/dream/${e.slug}`;

export function DreamHeader({ title, fallback, width = 'wide', right }: { title: ReactNode; fallback: string; width?: PageWidth; right?: ReactNode }) {
  const navigate = useNavigate();
  // 검색으로 바로 들어온 경우(앱 안 이력이 없음)에는 사이트 밖으로 나가지 않고 상위 화면으로
  const back = () => (hasAppHistory() ? navigate(-1) : navigate(fallback));
  return (
    <PageHeader
      width={width}
      left={
        <IconButton label={t('common.back')} onClick={back}>
          <ArrowLeft className="size-6" />
        </IconButton>
      }
      title={title}
      right={right}
    />
  );
}

export function ToneBadge({ tone }: { tone: DreamTone }) {
  return (
    <span
      title={DREAM_TONE_HINT[tone]}
      className={cx(
        'inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-xs font-semibold',
        tone === 'good' && 'border border-gold/40 text-gold',
        tone === 'bad' && 'border border-line-strong text-ink-2',
        tone === 'neutral' && 'bg-subtle text-ink-3',
      )}
    >
      {DREAM_TONE_LABEL[tone]}
    </span>
  );
}

export function EntryLink({ entry, compact }: { entry: DreamEntry; compact?: boolean }) {
  return (
    <Link to={dreamPath(entry)} className="flex h-full items-start gap-3 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-line-strong lg:rounded-3xl lg:p-5">
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="font-semibold">{dreamTitle(entry)}</span>
          <ToneBadge tone={entry.tone} />
        </span>
        {!compact && <span className="mt-1 block text-sm leading-relaxed text-ink-2">{entry.summary}</span>}
      </span>
      <ChevronRight className="mt-0.5 size-5 shrink-0 text-ink-3" aria-hidden />
    </Link>
  );
}

/** 사전 검색 — 별칭('구렁이')·'뱀꿈'·입력 중인 앞부분('호랑')·초성('ㅎㄹㅇ')까지 찾는다 */
export function DreamSearch({ autoFocus }: { autoFocus?: boolean }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const deferred = useDeferredValue(q);
  const results = useMemo(() => searchDreams(deferred, 8), [deferred]);
  const typed = deferred.trim().length > 0;
  return (
    <div role="search">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const first = searchDreams(q, 1)[0];
          if (first) navigate(dreamPath(first));
        }}
        className="relative"
      >
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-3" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value.slice(0, 40))}
          aria-label="꿈 키워드 검색"
          placeholder="예) 뱀, 돼지꿈, 이가 빠지는 꿈"
          autoFocus={autoFocus}
          enterKeyHint="search"
          className="h-13 w-full rounded-xl border border-line-strong bg-surface pl-12 pr-4 text-base text-ink outline-none placeholder:text-ink-3 focus:border-focus"
        />
      </form>
      {typed && (
        <div className="mt-2" aria-live="polite">
          {results.length > 0 ? (
            <ul aria-label="검색 결과" className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
              {results.map((e) => (
                <li key={e.slug}>
                  <Link to={dreamPath(e)} className="flex items-center gap-3 px-4 py-3 hover:bg-subtle">
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="font-semibold">{dreamTitle(e)}</span>
                        <ToneBadge tone={e.tone} />
                      </span>
                      <span className="mt-0.5 block truncate text-sm text-ink-3">{e.summary}</span>
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          ) : IS_TOSS ? (
            // 토스 미니앱 첫 버전에는 AI 꿈풀이가 없다
            <p className="rounded-xl bg-subtle p-4 text-sm leading-relaxed text-ink-2">사전에 꼭 맞는 꿈이 없어요. 다른 낱말로 다시 찾아 주세요.</p>
          ) : (
            <p className="rounded-xl bg-subtle p-4 text-sm leading-relaxed text-ink-2">
              사전에 꼭 맞는 꿈이 없어요. 꿈 이야기를 그대로 적으면{' '}
              <Link to={`/dream/ask?text=${encodeURIComponent(q.trim())}`} className="font-semibold text-gold underline underline-offset-2">
                AI 꿈풀이
              </Link>
              가 풀어 드려요.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function AiDreamCard({ keyword }: { keyword?: DreamEntry }) {
  if (IS_TOSS) return null; // 토스 미니앱 첫 버전에는 AI 꿈풀이가 없다
  const to = keyword ? `/dream/ask?k=${encodeURIComponent(keyword.slug)}` : '/dream/ask';
  return (
    <Card className="bg-subtle">
      <p className="flex items-center gap-2 text-sm font-semibold text-ink-3">
        <MoonStar className="size-4" aria-hidden />
        AI 꿈풀이
      </p>
      <p className="mt-2 font-serif text-lg font-semibold leading-snug">{keyword ? '내 꿈에 맞춰 더 자세히 풀어 볼까요?' : '내 꿈 이야기로 풀어 보기'}</p>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-2">꿈 내용을 적어 주시면 사전의 전통 해석을 바탕으로 AI가 풀이해 드려요. 저장한 사주가 있으면 함께 참고해요.</p>
      <Link to={to} className="mt-4 inline-flex h-11 items-center rounded-full bg-action px-5 text-sm font-semibold text-on-action lg:flex lg:h-13 lg:w-full lg:justify-center lg:gap-1.5 lg:text-base">
        꿈 이야기 적기
        <ChevronRight className="hidden size-5 lg:block" aria-hidden />
      </Link>
    </Card>
  );
}

export function DreamFooter() {
  return (
    <footer className="mt-10 space-y-1.5 border-t border-line pt-6 text-xs leading-relaxed text-ink-3">
      <p>{DREAM_DISCLAIMER}</p>
      <p>{DREAM_SOURCE_NOTE}</p>
    </footer>
  );
}
