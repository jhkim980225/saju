import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReportDto, ReportType, SampleReportDto } from '@saju/shared';
import { ArrowLeft, ChevronRight, FileText, Loader2, Printer } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Page } from '@/components/AppShell';
import { DaeunTimeline } from '@/components/DaeunTimeline';
import { ELEMENT_COUNT_NOTE, ElementBars } from '@/components/ElementBars';
import { PillarTable } from '@/components/PillarTable';
import { ReadingSectionCard } from '@/components/ReadingSection';
import { toast } from '@/components/Toast';
import { TopicReportCards } from '@/components/TopicReportCards';
import { Badge, Button, Card, Chip, EmptyState, ErrorState, IconButton, PageHeader, Spinner, cx } from '@/components/ui';
import { PendingReportNotice } from '@/components/PendingReportNotice';
import { qk, useProfiles } from '@/hooks/queries';
import { SessionGateError, useSessionGate } from '@/hooks/useSessionGate';
import { api } from '@/lib/api';
import { honorOf, t } from '@/lib/copy';
import { formatDateKo } from '@/lib/format';
import { IS_TOSS, isNativeApp, nativePlatform } from '@/lib/platform';
import { STORAGE_KEYS, storage } from '@/lib/storage';
import { printCurrentPage } from '@/native';
import { useGoBack } from '@/hooks/useGoBack';

const TYPE_LABEL: Record<ReportType, string> = { lifetime: '사주분석서', yearly: '신년운세', compatibility: '궁합', love: '연애·결혼운', career_wealth: '재물·직업운' };

export function ReportsPage() {
  const navigate = useNavigate();
  const goBack = useGoBack('/my');
  // 처음 들어온 방문자는 세션이 없으므로 게스트 세션을 만든 뒤에 목록을 부른다(다른 탭 화면과 같은 방식)
  const gate = useSessionGate();
  const q = useQuery({ queryKey: qk.reports, queryFn: api.reports, enabled: gate.ready });
  const profiles = useProfiles();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const profileList = profiles.data ?? [];
  const target = profileList.find((p) => p.id === (pickedId ?? storage.get(STORAGE_KEYS.activeProfile))) ?? profileList[0];
  // 결제로 연 택일 결과도 보관함에 함께 보여 준다 (잠긴 미리보기는 택일 화면의 '최근에 본 택일'에)
  const taekil = useQuery({ queryKey: ['taekil', 'list'], queryFn: api.taekilList, enabled: gate.ready });
  const items = [
    ...(q.data ?? []).map((r) => ({ id: r.id, to: `/reports/${r.id}`, label: TYPE_LABEL[r.type] as string, title: r.title, createdAt: r.createdAt })),
    ...(taekil.data ?? []).filter((r) => !r.locked).map((r) => ({ id: r.id, to: `/taekil/r/${r.id}`, label: t('taekil.result.libraryBadge'), title: r.title, createdAt: r.createdAt })),
  ].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return (
    <div className="min-h-page">
      <PageHeader
        left={
          <IconButton label={t('common.back')} onClick={goBack}>
            <ArrowLeft className="size-6" />
          </IconButton>
        }
        title="내 리포트 보관함"
        width="wide"
      />
      {/* PC: 왼쪽 8칸 보관함 목록·주제별 리포트 + 오른쪽 4칸 바로 가기 */}
      <Page width="wide" className="pb-10 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
        <div className="lg:col-span-8">
          {gate.failed && <SessionGateError onRetry={gate.retry} />}
          <PendingReportNotice className="mb-4" />
          {(q.isLoading || (!gate.ready && !gate.failed)) && <Spinner />}
          {/* 목록을 못 불러오면(연결 끊김·세션 없음) 빈 화면 대신 다시 시도 안내를 보인다 */}
          {q.isError && <ErrorState title={t('error.server.title')} body={t('error.server.body')} onRetry={() => q.refetch()} />}
          {q.data && !taekil.isLoading && items.length === 0 && (
            <div className="lg:rounded-3xl lg:border lg:border-line lg:bg-surface">
              <EmptyState title={IS_TOSS ? '아직 구매한 리포트가 없어요' : t('empty.history.title')} body="구매한 리포트는 여기에 보관돼요." action={
                  // 저장한 사주가 없으면 내 사주 화면을 거치지 않고 바로 입력으로
                  (profiles.data?.length ?? 0) === 0 ? (
                    <Button onClick={() => navigate('/profiles/new?save=1&relation=self&next=/saju')}>{t('today.noProfileCta')}</Button>
                  ) : (
                    <Button onClick={() => navigate('/saju')}>{t('empty.history.cta')}</Button>
                  )
                } />
            </div>
          )}
          <ul className={cx('mt-2 space-y-2 lg:mt-0', items.length > 0 && 'lg:space-y-0 lg:divide-y lg:divide-line lg:overflow-hidden lg:rounded-3xl lg:border lg:border-line lg:bg-surface')}>
            {items.map((r) => (
              <li key={r.id}>
                <Link to={r.to} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 lg:gap-6 lg:rounded-none lg:border-0 lg:px-7 lg:py-5 lg:transition-colors lg:hover:bg-subtle">
                  {/* PC: 종류 | 제목 | 만든 날 — 넓은 목록 */}
                  <div className="flex-1 lg:grid lg:grid-cols-[8rem_minmax(0,1fr)_auto] lg:items-center lg:gap-6">
                    <span>
                      <Badge>{r.label}</Badge>
                    </span>
                    <p className="mt-1.5 font-semibold lg:mt-0 lg:text-[17px]">{r.title}</p>
                    <p className="text-xs text-ink-3 lg:text-sm">{formatDateKo(r.createdAt)}</p>
                  </div>
                  <ChevronRight className="size-5 text-ink-3" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>

          {target && (
            <div className="mt-10 border-t border-line pt-2 lg:mt-6 lg:rounded-3xl lg:border lg:bg-surface lg:px-8 lg:pb-8">
              {profileList.length > 1 && (
                <div className="no-scrollbar -mx-5 mt-6 flex gap-2 overflow-x-auto px-5 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0" role="group" aria-label="리포트를 볼 사람">
                  {profileList.map((p) => (
                    <Chip key={p.id} active={p.id === target.id} onClick={() => setPickedId(p.id)}>
                      {p.name} · {p.dayPillar}
                    </Chip>
                  ))}
                </div>
              )}
              <TopicReportCards profileId={target.id} name={target.name} returnTo="/my/reports" heading={`${honorOf(target.name)} 주제별 리포트`} className={profileList.length > 1 ? 'mt-4' : 'mt-6'} />
            </div>
          )}
        </div>
        {/* PC 전용 — 관련 화면 바로 가기 */}
        <aside className="hidden lg:col-span-4 lg:block">
          <Card className="p-0">
            <h2 className="px-6 pb-2 pt-6 text-[17px] font-bold">{t('my.shortcuts')}</h2>
            <div className="divide-y divide-line pb-2">
              {[
                ['/my/payments', t('my.payments')],
                ['/store', IS_TOSS ? '리포트 구매' : '이용권 · 리포트 구매'],
                ['/saju', t('tabs.mySaju')],
              ].map(([to, label]) => (
                <Link key={to} to={to!} className="flex items-center justify-between px-6 py-4 text-[15px] hover:text-gold">
                  {label}
                  <ChevronRight className="size-5 text-ink-3" aria-hidden />
                </Link>
              ))}
            </div>
          </Card>
        </aside>
      </Page>
    </div>
  );
}

/**
 * PDF로 저장 — 웹은 브라우저 인쇄 → 'PDF로 저장', 앱은 시스템 인쇄 화면(native/print.ts).
 * 다크 테마여도 종이에는 밝은 테마로 찍는다.
 */
async function printAsPdf(name: string) {
  const root = document.documentElement;
  const prev = root.dataset.theme;
  root.dataset.theme = 'light';
  const restore = () => {
    if (prev) root.dataset.theme = prev;
    else delete root.dataset.theme;
  };
  if (isNativeApp()) {
    // 인쇄 화면이 닫힐 때까지 웹뷰가 인쇄 원본이므로 그 뒤에 테마를 되돌린다
    try {
      await printCurrentPage(name);
    } catch {
      toast('PDF 저장 화면을 열지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      restore();
    }
    return;
  }
  const afterPrint = () => {
    restore();
    window.removeEventListener('afterprint', afterPrint);
  };
  window.addEventListener('afterprint', afterPrint);
  window.print();
}

/** 앱의 인쇄 화면에서 PDF 파일로 남기는 방법 */
const APP_PDF_HINT = {
  android: "인쇄 화면에서 프린터를 'PDF로 저장'으로 고르면 파일로 남아요.",
  ios: "인쇄 화면 위쪽 공유 버튼에서 '파일에 저장'을 고르면 PDF로 남아요.",
} as const;

/** 다듬기 진행 확인 주기 */
const POLL_MS = 2000;
/** 이만큼 내려 읽고 있으면 본문을 바로 바꾸지 않고 '바꿔 보기'를 띄운다 */
const READING_SCROLL_Y = 240;

/** 화면 위쪽 1/3 안에서 읽고 있는 섹션 — 본문을 바꾼 뒤에도 그 섹션이 같은 자리에 오게 한다 */
function sectionInView(): { key: string; top: number } | null {
  let found: { key: string; top: number } | null = null;
  for (const el of document.querySelectorAll<HTMLElement>('section[id^="sec-"]')) {
    if (el.closest('.hidden')) continue; // 다른 탭에 있어 보이지 않는 섹션
    const top = el.getBoundingClientRect().top;
    if (top > window.innerHeight / 3) break;
    found = { key: el.id.slice('sec-'.length), top };
  }
  return found;
}

function PolishingNotice({ progress }: { progress: ReportDto['progress'] }) {
  const known = progress !== null && progress.total > 0;
  return (
    <div className="mt-4 rounded-2xl border border-line bg-surface p-4 print:hidden">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <Loader2 className="size-4 animate-spin text-ink-3" aria-hidden />
        AI가 문장을 다듬고 있어요
        {known && (
          <span className="tabular ml-auto text-ink-3">
            {progress.done}/{progress.total}
          </span>
        )}
      </p>
      <div
        role="progressbar"
        aria-label="AI 문장 다듬기 진행"
        aria-valuemin={0}
        aria-valuemax={known ? progress.total : undefined}
        aria-valuenow={known ? progress.done : undefined}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-subtle"
      >
        <div className="h-full rounded-full bg-action transition-[width] duration-500" style={{ width: known ? `${Math.round((progress.done / progress.total) * 100)}%` : '0%' }} />
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-2">기본 풀이부터 읽어 보세요. 문장 정리가 끝나면 바꿔 드려요.</p>
    </div>
  );
}

/**
 * 사주분석서는 섹션이 40개 가까이 되어 한 줄로 읽기에는 너무 길다. 주제별 탭으로 나눠 한 번에 한 묶음만 보여 준다.
 * 섹션 key 로 탭을 고르고, 규칙에 없는 섹션은 바로 앞 섹션의 탭을 따른다. 인쇄(PDF)할 때는 모든 탭을 순서대로 찍는다.
 */
const LIFETIME_TABS: { id: string; label: string; match: (key: string) => boolean }[] = [
  { id: 'nature', label: '타고난 사주', match: (k) => ['personality', 'chart', 'elements', 'strength', 'yongsin', 'tenGods', 'shinsal', 'relations', 'stages'].includes(k) },
  { id: 'areas', label: '분야별 운', match: (k) => ['wealth', 'love', 'career', 'health', 'closing'].includes(k) },
  { id: 'daeun', label: '대운', match: (k) => k === 'daeun' || k.startsWith('daeun-') },
  { id: 'years', label: '연도별 운세', match: (k) => /^year\d{4}$/.test(k) || k === 'months' || k.startsWith('month-') },
];

function groupByTab(sections: ReportDto['sections']) {
  const groups = new Map(LIFETIME_TABS.map((tab) => [tab.id, [] as ReportDto['sections']]));
  let current = LIFETIME_TABS[0]!.id;
  for (const s of sections) {
    current = LIFETIME_TABS.find((tab) => tab.match(s.key))?.id ?? current;
    groups.get(current)!.push(s);
  }
  return LIFETIME_TABS.map((tab) => ({ ...tab, sections: groups.get(tab.id)! })).filter((tab) => tab.sections.length > 0);
}

type LifetimeTab = ReturnType<typeof groupByTab>[number];

/**
 * PC 전용 오른쪽 목차. 탭이 없는 리포트는 섹션 목록(목차), 사주분석서는 주제(탭) 목록과 지금 주제의 섹션 목록이다.
 * 인쇄(PDF)에는 본문 안의 목차가 나오므로 여기서는 숨긴다.
 */
function ReportAsideNav({ sections, lead, tabs, activeTab, onSelectTab }: { sections: ReportDto['sections']; lead: ReportDto['sections'][number] | null; tabs: LifetimeTab[] | null; activeTab?: string; onSelectTab: (id: string) => void }) {
  const link = (s: ReportDto['sections'][number]) => (
    <a href={`#sec-${s.key}`} className="block rounded-lg px-3 py-1.5 text-[15px] leading-snug text-ink-2 hover:bg-subtle hover:text-ink">
      {s.title}
    </a>
  );
  const box = 'rounded-3xl border border-line bg-surface p-5';
  return (
    <aside className="hidden lg:sticky lg:top-6 lg:block lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto print:hidden">
      {tabs ? (
        // 사주분석서: 탭 막대(사주분석서 주제)와 같은 일을 한다 — 눌러 주제를 바꾸고, 지금 주제의 섹션으로 건너뛴다
        <div className={box}>
          <h2 className="px-3 text-[17px] font-bold">목차</h2>
          <ol className="mt-3 space-y-1">
            {lead && <li>{link(lead)}</li>}
            {tabs.map((tab) => (
              <li key={tab.id}>
                <button
                  type="button"
                  aria-current={tab.id === activeTab ? 'true' : undefined}
                  onClick={() => onSelectTab(tab.id)}
                  className={cx('flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[15px] font-semibold', tab.id === activeTab ? 'bg-subtle text-ink' : 'text-ink-2 hover:bg-subtle hover:text-ink')}
                >
                  {tab.label}
                  <span className="tabular text-xs font-normal text-ink-3">{tab.sections.length}</span>
                </button>
                {tab.id === activeTab && (
                  <ol className="mb-2 ml-3 mt-1 border-l border-line pl-1">
                    {tab.sections.map((s) => (
                      <li key={s.key}>{link(s)}</li>
                    ))}
                  </ol>
                )}
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <nav aria-label="목차" className={box}>
          <h2 className="px-3 text-[17px] font-bold">목차</h2>
          <ol className="mt-3 space-y-0.5">
            {sections.map((s) => (
              <li key={s.key}>{link(s)}</li>
            ))}
          </ol>
        </nav>
      )}
    </aside>
  );
}

/** 견본 머리말 — 누구의 사주인지, 실제로 받게 되는 문서와 무엇이 같은지 */
function SampleNotice({ subject }: { subject: string }) {
  return (
    <div className="mt-3 rounded-2xl border border-gold/40 bg-surface p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-gold">
        <FileText className="size-4" aria-hidden />
        {t('sampleReport.badge')}
      </p>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{t('sampleReport.notice', { subject })}</p>
    </div>
  );
}

/** 견본 맨 아래 — 내 사주로 받아 보러 상점의 평생 사주분석서로 */
function SampleBuyCard() {
  return (
    <Card className="mt-8 border-line-strong">
      <p className="font-serif text-lg font-semibold">{t('sampleReport.ctaTitle')}</p>
      <p className="mt-1 text-sm leading-relaxed text-ink-2">{t('sampleReport.ctaBody')}</p>
      <Link to="/store?product=report_saju_lifetime" className="mt-4 inline-flex h-12 w-full items-center justify-center rounded-full bg-action font-semibold text-on-action">
        {t('sampleReport.ctaButton')}
      </Link>
    </Card>
  );
}

/** 화면 위에 붙는 막대 높이 — PageHeader(56px). PC 도 모바일 틀이라 화면 폭과 상관없이 같다 */
const stickyTop = () => 56;

/** 견본(예시 사주)을 보관함 리포트와 같은 모양으로 바꾼다 — 같은 화면으로 그리려고 */
const sampleAsReport = (s: SampleReportDto): ReportDto => ({
  id: 'sample',
  type: 'lifetime',
  title: s.title,
  profileId: '',
  partnerProfileId: null,
  year: null,
  sections: s.sections,
  generator: 'rule',
  status: 'ready',
  progress: null,
  createdAt: new Date().toISOString(),
});

/** 평생 사주분석서 견본(`/reports/sample`) — 예시 사주로 만든 전체 본문을 로그인 없이 보여 준다 */
export function SampleReportPage() {
  return <ReportViewPage sample />;
}

export function ReportViewPage({ sample = false }: { sample?: boolean } = {}) {
  const goBack = useGoBack(sample ? '/store' : '/reports');
  const { id } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['report', id], queryFn: () => api.report(id!), enabled: !sample && Boolean(id) });
  const sq = useQuery({ queryKey: ['report-sample'], queryFn: api.sampleReport, enabled: sample, staleTime: 60 * 60 * 1000 });
  const report = sample ? (sq.data ? sampleAsReport(sq.data) : undefined) : q.data;
  // 한 사람의 사주로 쓴 리포트(사주분석서·연애·결혼운·재물·직업운)는 근거가 되는 여덟 글자 표·다섯 기운 도넛·10년 흐름 타임라인을 함께 보여 준다
  const profileChart = useQuery({
    queryKey: ['chart', report?.profileId],
    queryFn: () => api.chart({ profileId: report!.profileId }),
    enabled: !sample && (report?.type === 'lifetime' || report?.type === 'love' || report?.type === 'career_wealth'),
  });
  const chart = sample ? { data: sq.data?.chart } : profileChart;

  // 규칙 기반 본문을 먼저 보여 주고, AI 가 다듬는 동안 본문 없이 진행만 폴링한다
  const polishing = report?.status === 'polishing';
  const progress = useQuery({
    queryKey: ['report-progress', id],
    queryFn: () => api.reportProgress(id!),
    enabled: polishing,
    refetchInterval: (query) => (query.state.data?.status === 'ready' ? false : POLL_MS),
  });
  const polishedReady = polishing && progress.data?.status === 'ready';
  /** 읽는 중이라 아직 바꾸지 않은 최종본 */
  const [polished, setPolished] = useState<ReportDto | null>(null);
  const anchor = useRef<{ key: string; top: number } | null>(null);

  useEffect(() => {
    if (!polishedReady || !id) return;
    let cancelled = false;
    api
      .report(id)
      .then((next) => {
        if (cancelled) return;
        // 아직 읽기 전이면 바로 바꾸고, 읽는 중이면 글이 갑자기 바뀌지 않게 '바꿔 보기'를 띄운다
        if (window.scrollY < READING_SCROLL_Y) {
          qc.setQueryData(['report', id], next);
          toast('AI가 다듬은 문장으로 바꿨어요');
        } else setPolished(next);
      })
      .catch(() => undefined); // 실패해도 지금 본문(규칙 기반)으로 계속 읽을 수 있다 — 다음에 열면 최종본
    return () => {
      cancelled = true;
    };
  }, [polishedReady, id, qc]);

  const swapToPolished = () => {
    if (!polished) return;
    anchor.current = sectionInView();
    qc.setQueryData(['report', id], polished);
    setPolished(null);
  };
  useLayoutEffect(() => {
    const a = anchor.current;
    if (!a) return;
    anchor.current = null;
    const el = document.getElementById(`sec-${a.key}`);
    if (el) window.scrollBy(0, el.getBoundingClientRect().top - a.top);
  }, [report]);

  const printing = useRef(false);
  const savePdf = () => {
    if (!report || printing.current) return;
    printing.current = true;
    void printAsPdf(report.title).finally(() => {
      printing.current = false;
    });
  };
  const platform = nativePlatform();
  const appHint = platform === 'web' ? null : APP_PDF_HINT[platform];
  // 첫 섹션에 '한눈에 보기'(points)가 있으면 표와 차트보다 먼저 보여 준다(옛 저장본은 그대로 순서대로)
  const lead = report?.sections[0]?.points?.length ? report.sections[0] : null;
  const rest = report ? (lead ? report.sections.slice(1) : report.sections) : [];
  const tabs = report?.type === 'lifetime' ? groupByTab(rest) : null;
  const [params, setParams] = useSearchParams();
  const activeTab = tabs?.find((tab) => tab.id === params.get('tab'))?.id ?? tabs?.[0]?.id;
  const tabBar = useRef<HTMLDivElement>(null);
  const selectTab = (tabId: string) => {
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        next.set('tab', tabId);
        return next;
      },
      // 주소가 바뀌어도 ScrollRestoration 이 맨 위로 올리지 않게 — 스크롤 위치는 아래에서 직접 맞춘다
      { replace: true, preventScrollReset: true },
    );
    // 탭 막대가 화면 위에 붙을 만큼 내려와 있으면, 새 탭을 처음부터 읽도록 탭 막대 바로 아래로 올린다
    const bar = tabBar.current;
    if (bar && bar.getBoundingClientRect().top <= stickyTop() + 1) {
      requestAnimationFrame(() => {
        const content = bar.nextElementSibling;
        if (content) window.scrollTo({ top: window.scrollY + content.getBoundingClientRect().top - stickyTop() - bar.offsetHeight });
      });
    }
  };
  const charts = chart.data && {
    pillars: (
      <Card className="break-inside-avoid">
        <h2 className="mb-3 font-semibold">사주 원국: 타고난 여덟 글자</h2>
        <PillarTable chart={chart.data} />
      </Card>
    ),
    elements: (
      <Card className="break-inside-avoid">
        <h2 className="font-semibold">{t('result.ohaengChart.title')}</h2>
        <p className="mb-4 mt-1 text-sm text-ink-3">{ELEMENT_COUNT_NOTE}</p>
        <ElementBars chart={chart.data} />
      </Card>
    ),
    daeun: (
      <Card className="break-inside-avoid">
        <h2 className="mb-1 font-semibold">대운: 10년 단위로 바뀌는 흐름</h2>
        <DaeunTimeline chart={chart.data} />
      </Card>
    ),
  };

  return (
    <div className="min-h-page">
      <PageHeader
        left={
          <IconButton label={t('common.back')} onClick={goBack}>
            <ArrowLeft className="size-6" />
          </IconButton>
        }
        // PC 에서는 제목을 본문 카드 맨 위(아래 h1)에 크게 두므로 머리말 제목은 화면 읽기 프로그램용으로만 남긴다
        title={<span className="lg:sr-only">{report?.title ?? '리포트'}</span>}
        right={
          report && !IS_TOSS && !sample ? (
            <IconButton label="PDF로 저장" onClick={savePdf}>
              <Printer className="size-5" />
            </IconButton>
          ) : undefined
        }
        width="wide"
      />
      <Page width="wide" className="pb-10 print:px-0">
        {(sample ? sq.isLoading : q.isLoading) && <Spinner />}
        {(sample ? sq.error : q.error) && <ErrorState title={t('error.notFound.title')} />}
        {report && (
          // PC: 읽기 폭(최대 800px) 본문 카드 + 오른쪽 목차. 인쇄할 때는 본문만 한 줄로 찍는다
          <div className="lg:grid lg:grid-cols-[minmax(0,50rem)_17rem] lg:items-start lg:justify-center lg:gap-8 print:block">
            <div className="lg:min-w-0 lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:px-10 lg:pb-10 lg:pt-8 print:rounded-none print:border-0 print:bg-transparent print:p-0">
              <h1 className="mt-2 font-serif text-2xl font-semibold leading-snug lg:mt-0 lg:text-[2rem] lg:font-bold lg:leading-tight lg:tracking-tight">{report.title}</h1>
              {sample && sq.data ? (
                <SampleNotice subject={sq.data.subject} />
              ) : (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge>{TYPE_LABEL[report.type]}</Badge>
                  {report.generator === 'ai' && <Badge tone="gold">{t('result.aiBadge')}</Badge>}
                  <span className="text-xs text-ink-3">{formatDateKo(report.createdAt)} 작성</span>
                </div>
              )}
              {/* 토스 미니앱 첫 버전에는 PDF 저장이 없다. 견본은 사는 문서가 아니라 PDF 저장을 두지 않는다 */}
              <div className={IS_TOSS || sample ? 'hidden' : 'print:hidden'}>
                <Button variant="secondary" size="sm" className="mt-4" onClick={savePdf}>
                  <Printer className="size-4" aria-hidden />
                  PDF로 저장
                </Button>
                {appHint && <p className="mt-2 text-xs text-ink-3">{appHint}</p>}
              </div>
              {polishing && !polishedReady && <PolishingNotice progress={progress.data?.progress ?? report.progress} />}

              {/* 사주를 몰라도 10초 안에 — 표·용어보다 '한눈에 보기'를 먼저 */}
              {lead && <ReadingSectionCard section={lead} />}

              {/* 탭이 있으면 표·차트는 해당 탭(타고난 사주·대운) 안에서 보여 준다 */}
              {charts && !tabs && (
                <div className="mt-2 space-y-4">
                  {charts.pillars}
                  {charts.elements}
                  {charts.daeun}
                </div>
              )}

              {/* 탭이 있으면 목차는 인쇄(PDF)에서만 — 화면에서는 탭이 목차 역할을 한다 */}
              {report.sections.length > 8 && (
                // PC 에서는 오른쪽 목차(ReportAsideNav)가 대신하고, 이 목차는 인쇄(PDF)에서 나온다
                <nav className={cx('mt-6 rounded-2xl border border-line bg-surface p-5 print:break-after-page', tabs ? 'hidden print:block' : 'lg:hidden print:block')} aria-label="목차">
                  <h2 className="font-semibold">목차</h2>
                  <ol className="mt-3 grid gap-x-6 gap-y-1.5 text-[15px] sm:grid-cols-2">
                    {report.sections.map((s, i) => (
                      <li key={s.key} className="flex gap-2">
                        <span className="tabular w-6 shrink-0 text-right text-ink-3">{i + 1}</span>
                        <a href={`#sec-${s.key}`} className="text-ink-2 hover:text-ink hover:underline">
                          {s.title}
                        </a>
                      </li>
                    ))}
                  </ol>
                </nav>
              )}

              {tabs ? (
                <>
                  <div
                    ref={tabBar}
                    role="tablist"
                    aria-label="사주분석서 주제"
                    className="no-scrollbar sticky top-[calc(56px+env(safe-area-inset-top))] z-20 -mx-5 mt-6 flex gap-2 overflow-x-auto border-b border-line bg-canvas/95 px-5 py-2 backdrop-blur lg:top-0 lg:-mx-10 lg:bg-surface/95 lg:px-10 lg:py-3 print:hidden"
                  >
                    {tabs.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        id={`tab-${tab.id}`}
                        aria-selected={tab.id === activeTab}
                        aria-controls={`panel-${tab.id}`}
                        onClick={() => selectTab(tab.id)}
                        className={cx(
                          'shrink-0 rounded-full px-4 py-2 text-sm transition-colors',
                          tab.id === activeTab ? 'bg-action font-semibold text-on-action' : 'bg-subtle text-ink-2 hover:text-ink',
                        )}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <div>
                    {tabs.map((tab, i) => {
                      const next = tabs[i + 1];
                      return (
                        <div
                          key={tab.id}
                          role="tabpanel"
                          id={`panel-${tab.id}`}
                          aria-labelledby={`tab-${tab.id}`}
                          className={cx(tab.id !== activeTab && 'hidden print:block')}
                        >
                          {charts && tab.id === 'nature' && (
                            <div className="mt-4 space-y-4">
                              {charts.pillars}
                              {charts.elements}
                            </div>
                          )}
                          {charts && tab.id === 'daeun' && <div className="mt-4">{charts.daeun}</div>}
                          {tab.sections.map((s) => (
                            <ReadingSectionCard key={s.key} section={s} />
                          ))}
                          {next && (
                            <Button variant="secondary" className="mt-6 w-full print:hidden" onClick={() => selectTab(next.id)}>
                              다음: {next.label}
                              <ChevronRight className="size-4" aria-hidden />
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                rest.map((s) => <ReadingSectionCard key={s.key} section={s} />)
              )}
              {sample && <SampleBuyCard />}
              <p className="mt-6 text-xs text-ink-3">{t('disclaimer.standard')}</p>
              {report.type === 'career_wealth' && <p className="mt-1 text-xs text-ink-3">{t('disclaimer.finance')}</p>}
              {report.generator === 'ai' && <p className="mt-1 text-xs text-ink-3">{t('disclaimer.ai')}</p>}
            </div>
            <ReportAsideNav sections={report.sections} lead={lead} tabs={tabs} activeTab={activeTab} onSelectTab={selectTab} />
          </div>
        )}
      </Page>
      {polished && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4 lg:left-[var(--side-w)] print:hidden">
          <div role="status" className="pointer-events-auto flex items-center gap-3 rounded-full border border-line bg-surface py-2 pl-5 pr-2 shadow-lg">
            <span className="text-sm font-medium">AI가 다듬은 문장이 준비됐어요</span>
            <Button size="sm" onClick={swapToPolished}>
              바꿔 보기
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
