/**
 * 꿈해몽 — 무료 사전(검색·분류·키워드 페이지, SEO + 콘텐츠 광고)과 AI 꿈풀이.
 *
 * 사전 데이터는 @saju/shared/dream 을 이 화면 묶음(지연 로딩)에서만 불러온다 → 첫 화면 번들에 들어가지 않는다.
 * 광고: 사전 화면 본문 중간·하단(web_content_mid)만. AI 꿈풀이 입력 화면에는 넣지 않는다(상담 입력창 주변 금지 정책).
 */
import { DREAM_CATEGORIES, DREAM_CATEGORY_META, DREAM_ENTRIES, DREAM_TONE_HINT, dreamEntriesOf, dreamTitle, getDreamEntry, resolveDreamTerm, type DreamCategory, type DreamEntry } from '@saju/shared/dream';
import { ChevronRight } from 'lucide-react';
import { useMemo } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import { AdSlot } from '@/components/AdSlot';
import { Page } from '@/components/AppShell';
import { CounselorIntro } from '@/components/Counselor';
import { Card, EmptyState, cx } from '@/components/ui';
import { usePageMeta } from '@/hooks/usePageMeta';
import { AiDreamCard, DreamFooter, DreamHeader, DreamSearch, EntryLink, PC_CARD, SITE, ToneBadge, dreamPath } from './dream/parts';

// 화면 조각은 pages/dream/ 에 나눠 두었다 — 라우트(App.tsx)는 이 파일의 내보내기를 그대로 쓴다
export { DreamAskPage } from './dream/DreamAskPage';
export { ToneBadge, dreamPath } from './dream/parts';

/** 많이 찾는 꿈 — 사전에 없는 것은 건너뛴다 */
const POPULAR = ['뱀', '돼지', '이빨', '똥', '죽는-꿈', '호랑이', '물', '불', '전-애인', '쫓기는-꿈', '떨어지는-꿈', '시험', '아기', '돈', '조상', '귀신'];
const isCategory = (v: string | null): v is DreamCategory => Boolean(v) && (DREAM_CATEGORIES as readonly string[]).includes(v!);

// ---------------------------------------------------------------------------
// /dream — 사전 첫 화면 (검색 · 많이 찾는 꿈 · 분류별 목록)
// ---------------------------------------------------------------------------

export function DreamHomePage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('c');
  const category: DreamCategory = isCategory(raw) ? raw : 'animal';
  const meta = DREAM_CATEGORY_META[category];
  const list = useMemo(() => dreamEntriesOf(category), [category]);
  const popular = useMemo(() => POPULAR.map((s) => getDreamEntry(s)).filter((e): e is DreamEntry => Boolean(e)), []);
  const total = DREAM_ENTRIES.length;

  usePageMeta({
    title: isCategory(raw) ? `${SITE} | ${meta.label} 꿈해몽 — ${meta.description}` : `${SITE} | 꿈해몽 사전 — 자주 꾸는 꿈 ${total}가지 풀이`,
    description: isCategory(raw)
      ? `${list
          .slice(0, 8)
          .map((e) => dreamTitle(e))
          .join(', ')} 등 ${meta.label}에 관한 꿈 ${list.length}가지의 전통 해석과 상황별 풀이를 무료로 볼 수 있어요.`
      : `뱀꿈, 돼지꿈, 이가 빠지는 꿈처럼 자주 꾸는 꿈 ${total}가지의 전통 해석을 차분하게 정리했어요. 꿈 이야기를 적으면 AI 꿈풀이도 받아 볼 수 있어요.`,
    // 분류 보기(?c=)도 /dream 을 대표 주소로 둔다 — 쿼리 주소는 사전 렌더링할 수 없어 정적 HTML 의 canonical 이 /dream 이다(docs/features/seo.md)
    canonicalPath: '/dream',
  });

  return (
    <div className="min-h-page pb-16">
      <DreamHeader title="꿈해몽" fallback="/" />
      <Page width="wide">
        {/* 데스크톱: 검색·많이 찾는 꿈(8칸, 흰 카드) + AI 꿈풀이·길흉 안내(4칸) */}
        <div className="lg:mt-2 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
          <section className={`pt-4 lg:col-span-8 ${PC_CARD}`}>
            <p className="text-sm font-semibold text-ink-3">무료 꿈해몽 사전</p>
            <h2 className="mt-2 font-serif text-[26px] font-semibold leading-snug lg:text-[30px]">
              <span className="block">어젯밤 꿈,</span>
              <span className="block">무슨 뜻이었을까요?</span>
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-2">자주 꾸는 꿈 {total}가지를 전해 오는 해석으로 정리했어요.</p>
            {/* 꿈해몽 상담사 몽 — AI 꿈풀이(/dream/ask)에서도 같은 상담사가 풀이한다 */}
            <CounselorIntro counselor="mong" className="mt-5" />
            <div className="mt-6">
              <DreamSearch />
            </div>
            <section className="mt-8" aria-labelledby="dream-popular">
              <h2 id="dream-popular" className="text-lg font-semibold lg:text-xl lg:font-bold">
                많이 찾는 꿈
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {popular.map((e) => (
                  <li key={e.slug}>
                    <Link to={dreamPath(e)} className="inline-flex h-10 items-center rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink-2 hover:text-ink">
                      {dreamTitle(e)}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </section>
          <aside className="mt-8 space-y-4 lg:col-span-4 lg:mt-0">
            <AiDreamCard />
            <p className="rounded-2xl border border-line p-4 text-sm leading-relaxed text-ink-2 lg:rounded-3xl lg:bg-surface lg:p-6">
              <b className="font-semibold text-ink">길몽·흉몽 표시에 대해</b> 전해 오는 해석이 좋은 쪽인지 주의할 쪽인지를 표시한 것이에요. 흉몽이 곧 나쁜 일을 예고하는 것은 아니므로, 현재의 마음 상태를 돌아보는 계기로 읽어 주세요.
            </p>
          </aside>
        </div>

        <div className="mt-10">
          <AdSlot placement="web_content_mid" />
        </div>

        <section className="mt-10" aria-labelledby="dream-browse">
          <h2 id="dream-browse" className="text-lg font-semibold lg:text-[22px] lg:font-bold">
            분류로 찾아보기
          </h2>
          <nav aria-label="꿈 분류" className="no-scrollbar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
            {DREAM_CATEGORIES.map((c) => (
              <Link
                key={c}
                to={`/dream?c=${c}`}
                replace
                preventScrollReset
                aria-current={c === category ? 'page' : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  setParams({ c }, { replace: true, preventScrollReset: true });
                }}
                className={cx(
                  'inline-flex h-10 shrink-0 items-center rounded-full border px-4 text-sm font-medium transition-colors',
                  c === category ? 'border-action bg-action text-on-action' : 'border-line-strong bg-surface text-ink-2',
                )}
              >
                {DREAM_CATEGORY_META[c].label}
              </Link>
            ))}
          </nav>
          <p className="mt-4 text-sm text-ink-3">
            {meta.description} · {list.length}가지
          </p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:mt-4 lg:grid-cols-3 lg:gap-4 xl:grid-cols-4">
            {list.map((e) => (
              <li key={e.slug}>
                <EntryLink entry={e} />
              </li>
            ))}
          </ul>
        </section>

        <div className="mt-10">
          <AdSlot placement="web_content_mid" />
        </div>
        <DreamFooter />
      </Page>
    </div>
  );
}

// ---------------------------------------------------------------------------
// /dream/:slug — 키워드 페이지
// ---------------------------------------------------------------------------

export function DreamEntryPage() {
  const { slug = '' } = useParams();
  const entry = getDreamEntry(slug);
  if (entry) return <DreamEntryView key={entry.slug} entry={entry} />;
  // 별칭·'뱀꿈' 같은 주소는 대표 키워드 페이지로
  const alias = resolveDreamTerm(slug.replace(/-/g, ' '));
  if (alias) return <Navigate to={dreamPath(alias)} replace />;
  return <DreamNotFound slug={slug} />;
}

function DreamNotFound({ slug }: { slug: string }) {
  usePageMeta({ title: `${SITE} | 꿈해몽` });
  return (
    <div className="min-h-page pb-16">
      <DreamHeader title="꿈해몽" fallback="/dream" width="medium" />
      <Page width="medium">
        <div className={`${PC_CARD} lg:mt-6 lg:pt-0`}>
          <EmptyState title="사전에 없는 꿈이에요" body={`'${slug.replace(/-/g, ' ')}'에 꼭 맞는 항목을 찾지 못했어요. 다른 말로 찾아보거나, 꿈 이야기를 적어 AI 꿈풀이를 받아 보세요.`} />
          <DreamSearch autoFocus />
        </div>
        <div className="mt-6">
          <AiDreamCard />
        </div>
      </Page>
    </div>
  );
}

function DreamEntryView({ entry }: { entry: DreamEntry }) {
  const title = dreamTitle(entry);
  const cat = DREAM_CATEGORY_META[entry.category];
  const related = useMemo(() => {
    const same = dreamEntriesOf(entry.category);
    const i = same.findIndex((e) => e.slug === entry.slug);
    return [...same.slice(i + 1), ...same.slice(0, i)].slice(0, 8);
  }, [entry]);

  usePageMeta({
    title: `${SITE} | ${title} 해몽 — 뜻과 상황별 풀이`,
    description: `${entry.summary} ${entry.variations.map((v) => v.title).join(', ')} 등 상황별 풀이를 정리했어요.`.slice(0, 160),
    canonicalPath: dreamPath(entry),
  });

  return (
    <div className="min-h-page pb-16">
      <DreamHeader title={`${title} 해몽`} fallback="/dream" />
      <Page width="wide">
        {/* 데스크톱: 본문 8칸(흰 카드) + 오른쪽 4칸(AI 꿈풀이·관련 꿈·다른 꿈 찾기) */}
        <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
          <article className="lg:col-span-8">
            <nav aria-label="위치" className="pt-3 text-sm text-ink-3 lg:pt-1">
              <Link to="/dream" className="hover:text-ink">
                꿈해몽
              </Link>
              <span aria-hidden> › </span>
              <Link to={`/dream?c=${entry.category}`} className="hover:text-ink">
                {cat.label}
              </Link>
            </nav>
            <div className={`${PC_CARD} lg:mt-4`}>
              <div className="mt-4 flex items-center gap-2 lg:mt-0">
                <ToneBadge tone={entry.tone} />
                <span className="text-sm text-ink-3">{DREAM_TONE_HINT[entry.tone]}</span>
              </div>
              <p className="mt-3 font-serif text-[22px] font-semibold leading-snug lg:mt-4 lg:text-[26px]">{entry.summary}</p>
              <p className="prose-reading mt-4 text-[17px] leading-relaxed lg:mt-5 lg:leading-[1.8]">{entry.meaning}</p>
            </div>

            <div className="mt-8">
              <AdSlot placement="web_content_mid" />
            </div>

            <section className="mt-8" aria-labelledby="dream-variations">
              <h2 id="dream-variations" className="text-lg font-semibold lg:text-[22px] lg:font-bold">
                상황별 풀이
              </h2>
              <ul className="mt-3 space-y-3 lg:mt-4">
                {entry.variations.map((v) => (
                  <li key={v.title}>
                    <Card as="article" className="lg:p-7">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="font-semibold leading-snug lg:text-[17px]">{v.title}</h3>
                        <ToneBadge tone={v.tone ?? entry.tone} />
                      </div>
                      <p className="mt-2 text-[15px] leading-relaxed text-ink-2 lg:text-base lg:leading-[1.8]">{v.text}</p>
                    </Card>
                  </li>
                ))}
              </ul>
            </section>

            {entry.aliases.length > 0 && (
              <p className="mt-6 text-sm leading-relaxed text-ink-3">
                <span className="font-semibold text-ink-2">이렇게도 찾아요 </span>
                {entry.aliases.join(' · ')}
              </p>
            )}

            <div className="mt-8">
              <AdSlot placement="web_content_mid" />
            </div>
          </article>

          <aside className="mt-10 space-y-6 lg:col-span-4 lg:mt-10">
            <AiDreamCard keyword={entry} />
            <section aria-labelledby="dream-related">
              <h2 id="dream-related" className="text-lg font-semibold lg:text-xl lg:font-bold">
                {cat.label}에 관한 다른 꿈
              </h2>
              <ul className="mt-3 grid gap-2">
                {related.map((e) => (
                  <li key={e.slug}>
                    <EntryLink entry={e} compact />
                  </li>
                ))}
              </ul>
              <Link to={`/dream?c=${entry.category}`} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-gold">
                {cat.label} 전체 보기
                <ChevronRight className="size-4" aria-hidden />
              </Link>
            </section>
            <div>
              <p className="mb-2 text-sm font-semibold text-ink-2">다른 꿈 찾기</p>
              <DreamSearch />
            </div>
          </aside>
        </div>
        <DreamFooter />
      </Page>
    </div>
  );
}
