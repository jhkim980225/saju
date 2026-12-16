import { useQueries, useQuery } from '@tanstack/react-query';
import { FORTUNE_MONTH_SPAN, type DailyFortuneDto, type FortuneMonthDto, type ProfileDto } from '@saju/shared';
import { ChevronRight, Share2, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useDesktop } from '@/lib/useDesktop';
import { Link, useNavigate } from 'react-router';
import { AdSlot } from '@/components/AdSlot';
import { AttendanceCard, useAttendance } from '@/components/AttendanceCard';
import { Page } from '@/components/AppShell';
import { HeaderActions } from '@/components/HeaderActions';
import { BottomSheet } from '@/components/BottomSheet';
import { CategoryScores, ClosingCard, EnergyCard, MealsCard, SpotHelperCards, TipsCard } from '@/components/DailySections';
import { FortuneCounselorCard } from '@/components/Counselor';
import { FortuneMonthCalendar } from '@/components/FortuneMonthCalendar';
import { ToneBadge } from '@/components/FreeFortune';
import { ShareSheet } from '@/components/ShareSheet';
import { KeyPointsCard } from '@/components/KeyPointsCard';
import { MoreMenu } from '@/components/MoreMenu';
import { ProductCardGrid } from '@/components/ProductCardGrid';
import { MoonEmblem } from '@/components/Seal';
import { BasisNote, Badge, Button, Card, EmptyState, ErrorState, PageHeader, ScoreBar, Spinner, cx } from '@/components/ui';
import { useProducts, useProfiles } from '@/hooks/queries';
import { SessionGateError, useSessionGate } from '@/hooks/useSessionGate';
import { api } from '@/lib/api';
import { track } from '@/lib/analytics';
import { deviceDraft } from '@/lib/deviceDraft';
import { t } from '@/lib/copy';
import { isoDate, targetFortuneYear, todayKst, weekdayOf, won } from '@/lib/format';
import { zodiacPath } from '@/lib/freeFortune';
import { ganzhiKo } from '@/lib/ganzhi';
import { IS_TOSS } from '@/lib/platform';
import { useSession } from '@/lib/session';
import { STORAGE_KEYS, storage } from '@/lib/storage';
import { monthKey, monthOf, shiftMonth, type MonthRef } from '@/lib/taekil';
import { useFutureDayGate } from '@/lib/tossBridge';
import { BirthForm } from './BirthFormPage';

const WEEK = ['월', '화', '수', '목', '금', '토', '일'];
const NEW_PROFILE_PATH = '/profiles/new?save=1&relation=self&next=/today';


function weekDates(todayIso: string): string[] {
  const [y, m, d] = todayIso.split('-').map(Number) as [number, number, number];
  const base = new Date(y, m - 1, d);
  const dow = (base.getDay() + 6) % 7; // 월=0
  return Array.from({ length: 7 }, (_, i) => isoDate(new Date(y, m - 1, d - dow + i)));
}

export function TodayPage() {
  const navigate = useNavigate();
  const user = useSession((s) => s.user);
  // 사주 입력 전 화면은 PC 와 모바일의 구성이 달라 CSS 로 숨기지 않고 하나만 그린다(같은 문구가 두 번 생기지 않게)
  const desktop = useDesktop();
  const today = todayKst();
  const [date, setDate] = useState(today.iso);
  const [pickProfile, setPickProfile] = useState(false);
  const gate = useSessionGate();
  // 출석 체크 — 로그인한 회원이 이 화면을 열면 하루에 한 번 자동으로 출석한다(사주 입력 전이어도 센다). 카드는 운세 본문과 함께 보이고, 비회원에게는 없다
  const attendance = useAttendance(gate.ready);
  const profiles = useProfiles();
  // 회원은 저장한 사주만 — 기기에 남은 입력값은 가입하지 않은 방문자·게스트에게만 쓴다
  const draft = deviceDraft();
  const list = profiles.data ?? [];
  const activeId = storage.get(STORAGE_KEYS.activeProfile);
  const [profileId, setProfileId] = useState<string | undefined>(undefined);
  const profile: ProfileDto | undefined = list.find((p) => p.id === (profileId ?? activeId)) ?? list.find((p) => p.isPrimary) ?? list[0];
  const useBirth = !profile && Boolean(draft) && profiles.isFetched;

  const fetchDay = (d: string): Promise<DailyFortuneDto> =>
    profile ? (api.dailyByProfile(profile.id, d) as Promise<DailyFortuneDto>) : api.dailyByBirth(draft!.dto, d, draft?.form.name);
  const enabled = Boolean(profile) || useBirth;
  const daily = useQuery({ queryKey: ['daily', profile?.id ?? 'draft', date, user?.id], queryFn: () => fetchDay(date), enabled });

  // 이달의 흐름·이번 주 흐름 — 한 달 치 점수·등급을 요청 1번으로 받는다(POST /fortune/month, 10분 캐시). 주가 두 달에 걸치면 두 달을 받는다
  const fetchMonth = (m: MonthRef): Promise<FortuneMonthDto> =>
    api.fortuneMonth(profile ? { profileId: profile.id, year: m.year, month: m.month } : { birth: draft!.dto, year: m.year, month: m.month });
  // 비회원 입력은 생년월일까지 키에 넣는다 — 10분 캐시 동안 입력을 바꿔도 이전 사람의 달력이 남지 않게
  const monthWho = profile?.id ?? `draft:${draft ? JSON.stringify(draft.dto) : ''}`;
  const monthQuery = (m: MonthRef) => ({ queryKey: ['fortuneMonth', monthWho, monthKey(m), user?.id], queryFn: () => fetchMonth(m), enabled, staleTime: 10 * 60_000 });
  const thisMonth = monthOf(today.iso);
  const monthRange = { min: shiftMonth(thisMonth, -FORTUNE_MONTH_SPAN), max: shiftMonth(thisMonth, FORTUNE_MONTH_SPAN) };
  const [calMonth, setCalMonth] = useState<MonthRef>(thisMonth);
  const calendar = useQuery(monthQuery(calMonth));
  const dates = useMemo(() => weekDates(today.iso), [today.iso]);
  const weekMonths = useMemo(() => [...new Set(dates.map((iso) => iso.slice(0, 7)))].map((k) => monthOf(`${k}-01`)), [dates]);
  const weekQueries = useQueries({ queries: weekMonths.map(monthQuery) });
  const weekDays = new Map(weekQueries.flatMap((q) => q.data?.days ?? []).map((x) => [x.date, x]));

  useEffect(() => {
    if (daily.data) track('daily_viewed', { grade: daily.data.evaluation.grade });
  }, [daily.data]);

  const d = daily.data;
  const name = profile?.name ?? draft?.form.name ?? t('common.me');
  const [, mm, dd] = date.split('-').map(Number) as [number, number, number];

  const [shareOpen, setShareOpen] = useState(false);
  // 토스 미니앱: 내일부터의 운세는 보상형 광고로 미리 본다 (웹·앱에서는 그대로 통과)
  const futureGate = useFutureDayGate(today.iso);
  /** 달력에서 고른 날 — 본문이 달력 위에 있으므로 고른 뒤 맨 위로 올린다 */
  const pickFromCalendar = (iso: string) =>
    futureGate.select(iso, (picked) => {
      setDate(picked);
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {
        // 스크롤을 지원하지 않는 환경(테스트 등)
      }
    });

  const top = d ? [...d.categories].sort((a, b) => b.score - a.score) : [];
  const [ty, tm, td] = today.iso.split('-').map(Number) as [number, number, number];
  const tomorrow = isoDate(new Date(ty, tm - 1, td + 1));
  // 사주 입력 전 — 모바일은 안내(빈 상태), PC 는 입력 배너와 오늘의 일진·띠별 운세를 한 화면에
  const noInput = profiles.isFetched && !profile && !draft;
  const pcIntro = noInput && desktop;

  return (
    <div className="min-h-page">
      {/* PC 사주 입력 전 화면은 TodayIntro 가 제목(h1)을 직접 그린다 */}
      {!pcIntro && (
        <PageHeader
          title={t('today.dateTitle', { month: mm, day: dd, weekday: weekdayOf(date) })}
          right={
            list.length > 0 ? (
              <button type="button" onClick={() => setPickProfile(true)} className="rounded-full border border-line-strong px-3 py-1.5 text-sm">
                {profile?.name ?? '선택'} ▾
              </button>
            ) : undefined
          }
          actions={<HeaderActions />}
          width="wide"
        />
      )}
      <Page width="wide" className="pb-10">
        {gate.failed && <SessionGateError onRetry={gate.retry} />}
        {profiles.isLoading && <Spinner />}
        {noInput && !pcIntro && (
          <EmptyState title={t('today.noProfileTitle')} body={t('today.noProfileBody')} action={<Button onClick={() => navigate(NEW_PROFILE_PATH)}>{t('today.noProfileCta')}</Button>} />
        )}
        {pcIntro && <TodayIntro onDetail={() => navigate(NEW_PROFILE_PATH)} />}
        {useBirth && (
          <p className="mt-2 rounded-xl bg-subtle p-3 text-sm text-ink-2">
            입력한 생년월일로 보고 있어요.{' '}
            <Link to="/result" className="font-semibold underline">
              결과에서 저장
            </Link>
            하면 매일 바로 볼 수 있어요.
          </p>
        )}
        {daily.error && <ErrorState title={t('error.server.title')} onRetry={() => daily.refetch()} />}
        {enabled && daily.isLoading && <Spinner />}

        {d && (
          <div className="animate-fade lg:mt-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
            <div className="lg:col-span-8">
              <section className="pt-4 lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-10">
                <p className="text-sm font-semibold text-ink-3">{t('today.headlineLabel')}</p>
                <h2 className="mt-2 font-serif text-[26px] font-semibold leading-snug lg:text-[34px] lg:leading-[1.4]">{d.headline}</h2>
                <div className="mt-3 flex items-center gap-2">
                  <Badge tone={d.evaluation.grade === 'great' || d.evaluation.grade === 'good' ? 'gold' : 'default'}>{d.gradeLabel}</Badge>
                  <span className="tabular text-sm text-ink-3">총운 {d.evaluation.scores.total}점</span>
                </div>
                <p className="mt-2 text-xs text-ink-3">점수와 등급은 오늘의 일진과 내 사주의 관계를 달달사주 기준으로 환산한 서비스 자체 지표예요.</p>
                <p className="prose-reading mt-4 text-[17px] leading-relaxed lg:mt-6 lg:text-lg lg:leading-[1.8]">{d.message}</p>
              </section>

              {d.keyPoints && d.keyPoints.length > 0 ? (
                // 사주를 몰라도 10초 안에 — 무엇이 잘 풀리고 무엇을 조심할지
                <KeyPointsCard title="한눈에 보는 오늘" items={d.keyPoints} level={3} className="lg:mt-6 lg:p-8" />
              ) : top.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2 text-sm">
                  <span className="rounded-full bg-subtle px-3 py-1.5">
                    <b className="mr-1">{t('today.actions.boost')}</b>
                    {top[0]!.label}
                  </span>
                  <span className="rounded-full bg-subtle px-3 py-1.5">
                    <b className="mr-1">{t('today.actions.watch')}</b>
                    {top[top.length - 1]!.label}
                  </span>
                </div>
              )}

              {/* 출석 체크 — 모바일은 운세 카드 아래, PC 는 오른쪽 보조 영역(한 곳에만 그린다) */}
              {!desktop && attendance.data && <AttendanceCard data={attendance.data} className="mt-6" />}

              {/* 하루를 길게 읽는 섹션 — 서버가 채우지 않은 선택 칸은 그리지 않는다 */}
              {d.energy && d.energy.groups.length > 0 && <EnergyCard energy={d.energy} className="mt-6" />}
              <CategoryScores categories={d.categories} className="mt-6" />
              {/* 운세 → 상담: 상담사 넷을 말투 유형과 함께 보여 주고 고른 상담사 방으로(질문은 보내지 않는다). 오늘 운세일 때만, 토스 미니앱에는 AI 상담이 없다 */}
              {!IS_TOSS && date === today.iso && <FortuneCounselorCard daily={d} className="mt-6" />}
              {d.tips && d.tips.length > 0 && <TipsCard tips={d.tips} className="mt-6" />}
              {d.meals && d.meals.length > 0 && <MealsCard meals={d.meals} className="mt-6" />}
              <SpotHelperCards spot={d.spot} helper={d.helper} className="mt-6" />

              <Card className="mt-6 lg:p-8">
                <h3 className="font-semibold lg:text-xl lg:font-bold">{t('today.weekFlowTitle')}</h3>
                <p className="mt-1 text-sm text-ink-3">원이 클수록 총운 점수가 높은 날이에요. 요일을 누르면 그날의 운세를 볼 수 있어요.</p>
                <ol className="mt-4 grid grid-cols-7 gap-1 text-center">
                  {dates.map((iso, i) => {
                    const w = weekDays.get(iso);
                    const score = w?.score ?? 0;
                    return (
                      <li key={iso}>
                        <button type="button" onClick={() => futureGate.select(iso, setDate)} className={cx('flex w-full flex-col items-center gap-1.5 rounded-xl py-2', iso === date && 'bg-subtle')} aria-label={`${WEEK[i]}요일 ${score}점`}>
                          <span className={cx('text-xs', iso === today.iso ? 'font-bold text-ink' : 'text-ink-3')}>{WEEK[i]}</span>
                          <span className="relative grid size-7 place-items-center">
                            <span className="absolute inset-0 rounded-full border border-line-strong" />
                            <span className="rounded-full bg-action transition-all" style={{ width: `${Math.max(6, (score / 100) * 28)}px`, height: `${Math.max(6, (score / 100) * 28)}px`, opacity: w ? 1 : 0.15 }} />
                          </span>
                          <span className="tabular text-[11px] text-ink-3">{w ? score : ''}</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </Card>

              <Card as="section" className="mt-4 lg:mt-6 lg:p-8">
                <h3 className="font-semibold lg:text-xl lg:font-bold">{t('today.monthFlow.title')}</h3>
                <p className="mt-1 text-sm text-ink-3">{t('today.monthFlow.body')}</p>
                <div className="mt-4">
                  <FortuneMonthCalendar
                    month={calMonth}
                    onMonthChange={setCalMonth}
                    min={monthRange.min}
                    max={monthRange.max}
                    data={calendar.data}
                    loading={calendar.isLoading}
                    error={calendar.isError}
                    onRetry={() => calendar.refetch()}
                    today={today.iso}
                    selected={date}
                    onSelect={pickFromCalendar}
                  />
                </div>
              </Card>

            </div>

            <div className="lg:col-span-4">
              {/* PC 보조 영역 맨 위 — 점수 요약 */}
              <Card className="hidden lg:block lg:p-7">
                <p className="text-sm font-semibold text-gold">{t('today.pc.scoreLabel')}</p>
                <p className="mt-2 flex items-baseline gap-2">
                  <span className="tabular font-serif text-[52px] font-bold leading-none">{d.evaluation.scores.total}</span>
                  <span className="text-ink-3">/ 100</span>
                  <span className="ml-auto">
                    <Badge tone={d.evaluation.grade === 'great' || d.evaluation.grade === 'good' ? 'gold' : 'default'}>{d.gradeLabel}</Badge>
                  </span>
                </p>
                {top.length > 0 && (
                  <dl className="mt-5 space-y-3 border-t border-line pt-5 text-sm">
                    {(
                      [
                        ['boost', top[0]!],
                        ['watch', top[top.length - 1]!],
                      ] as const
                    ).map(([k, c]) => (
                      <div key={k}>
                        <dt className="flex items-center justify-between text-ink-3">
                          {t(`today.actions.${k}`)}
                          <span className="font-semibold text-ink">{c.label}</span>
                        </dt>
                        <dd className="mt-1.5">
                          <ScoreBar score={c.score} label={c.label} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </Card>

              {desktop && attendance.data && <AttendanceCard data={attendance.data} className="mt-4" />}

              <Card className="mt-4 lg:p-7">
                <h3 className="flex items-center gap-2 font-semibold">
                  <Sparkles className="size-4 text-gold" aria-hidden />
                  {d.keyPoints?.length ? '오늘의 행운' : '오늘의 조언'}
                </h3>
                {!d.keyPoints?.length && <p className="mt-2 text-[15px] leading-relaxed">{d.advice}</p>}
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  {[
                    ['행운의 색', d.lucky.color],
                    ['행운의 숫자', String(d.lucky.number)],
                    ['좋은 방향', d.lucky.direction],
                    ['좋은 시간', d.lucky.time],
                    ['행운 아이템', d.lucky.item],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-xl bg-subtle p-3">
                      <dt className="text-xs text-ink-3">{k}</dt>
                      <dd className="mt-1 font-medium">{v}</dd>
                    </div>
                  ))}
                </dl>
              </Card>

              <Card className="mt-4 lg:p-7">
                <h3 className="font-semibold">오늘 운세의 근거</h3>
                <p className="mt-1 text-sm text-ink-3">날마다 그날의 간지(일진)가 바뀌어요. 오늘의 일진이 내 사주, 특히 일간(나를 나타내는 글자)과 어떤 관계인지를 보고 하루의 흐름을 해석해요.</p>
                <div className="mt-3 space-y-2 text-[15px] leading-relaxed text-ink-2">
                  {(d.why ?? []).map((w) => (
                    <p key={w}>{w}</p>
                  ))}
                </div>
                {/* 용어로 본 근거는 본문 바로 아래 상자에 늘 보여 준다 */}
                {d.basis && <BasisNote>{d.basis}</BasisNote>}
              </Card>

              {d.closing && <ClosingCard text={d.closing} className="mt-6" />}

              {/* PC 보조 영역 — 다른 날·다른 운세 바로가기 */}
              <Card className="mt-4 hidden lg:block lg:p-7">
                <h3 className="font-semibold">{t('today.pc.moreTitle')}</h3>
                <ul className="mt-3 divide-y divide-line">
                  <li>
                    <button
                      type="button"
                      onClick={() => (date === tomorrow ? setDate(today.iso) : futureGate.select(tomorrow, setDate))}
                      className="flex w-full items-center justify-between py-3 text-left text-[15px] font-medium hover:text-gold"
                    >
                      {date === tomorrow ? t('today.pc.backToToday') : t('today.pc.tomorrow')}
                      <ChevronRight className="size-4 text-ink-3" aria-hidden />
                    </button>
                  </li>
                  {[
                    ...(IS_TOSS ? [] : [['/tarot/daily', t('today.pc.tarotTitle')]]),
                    ['/zodiac', t('today.pc.zodiacTitle')],
                    [profile ? `/saju/${profile.id}` : '/result', t('today.pc.mySaju')],
                  ].map(([to, label]) => (
                    <li key={to}>
                      <Link to={to!} className="flex items-center justify-between py-3 text-[15px] font-medium hover:text-gold">
                        {label}
                        <ChevronRight className="size-4 text-ink-3" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>

              <div className="mt-6">
                <AdSlot placement="home_infeed" />
              </div>

              <div className="mt-6 grid grid-cols-2 gap-2">
                <Button variant="secondary" onClick={() => setShareOpen(true)}>
                  <Share2 className="size-4" aria-hidden />
                  {t('common.share')}
                </Button>
                {profile ? (
                  <Link to={`/yearly/${profile.id}`} className="inline-flex h-12 items-center justify-center rounded-full bg-action-2 font-semibold">
                    {targetFortuneYear()} 신년운세
                  </Link>
                ) : (
                  <Link to="/input" className="inline-flex h-12 items-center justify-center rounded-full bg-action-2 font-semibold">
                    내 사주 보기
                  </Link>
                )}
              </div>
              <p className="mt-6 text-xs text-ink-3">{t('disclaimer.short')}</p>
            </div>
          </div>
        )}

        {!pcIntro && <MoreMenu exclude="/today" className="mt-10" />}
        {/* 맨 아래 상품 카드 — 하단 탭 높이만큼의 여백은 AppShell 이 둔다 */}
        {d && <ProductCardGrid title={t('today.sections.productsTitle')} limit={4} className="mt-10" />}
      </Page>

      {d && (
        <ShareSheet
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          payload={{
            title: t('share.kakaoToday.title', { name, headline: d.headline }),
            text: `${d.shareText} — ${t('share.kakaoToday.description')}`,
            url: `${window.location.origin}/today`,
            buttons: [{ title: t('share.kakaoToday.buttonPrimary'), url: `${window.location.origin}/today` }],
          }}
        />
      )}
      {futureGate.sheet}
      <BottomSheet open={pickProfile} onClose={() => setPickProfile(false)} title={t('today.profileSwitch')}>
        <ul className="divide-y divide-line">
          {list.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className={cx('flex w-full items-center justify-between py-3.5 text-left', p.id === profile?.id && 'font-semibold')}
                onClick={() => {
                  setProfileId(p.id);
                  storage.set(STORAGE_KEYS.activeProfile, p.id);
                  setPickProfile(false);
                }}
              >
                {p.name}
                <span className="text-sm text-ink-3">
                  {p.zodiac}띠 · {p.birth.year}년생
                </span>
              </button>
            </li>
          ))}
        </ul>
        <Button variant="secondary" block className="mt-3" onClick={() => navigate('/profiles/new?save=1&next=/today')}>
          {t('my.addProfile')}
        </Button>
      </BottomSheet>
    </div>
  );
}

/** 다음 절기 시각(KST) — '12월 7일 11:52' */
function termAt(at: string): string {
  const k = new Date(Date.parse(at) + 9 * 3_600_000);
  return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 ${String(k.getUTCHours()).padStart(2, '0')}:${String(k.getUTCMinutes()).padStart(2, '0')}`;
}

/** 꿈해몽 사전의 많이 찾는 꿈 — 사전 데이터는 꿈해몽 화면에서만 불러오므로 낱말(주소)만 둔다 */
const DREAM_PICKS = ['뱀', '돼지', '이빨', '물', '돈', '아기', '호랑이', '불'];

/**
 * PC 오늘 화면 — 사주 입력 전. 남색 배너 안에서 바로 입력(BirthForm banner: 저장 후 이 화면으로 돌아온다)하고,
 * 옆에 오늘의 일진, 아래에 띠별 오늘의 운세 12개와 타로·신년운세·꿈해몽 입구를 둔다.
 * 일진은 만세력(GET /saju/manse), 띠별 운세는 GET /zodiac, 가격은 상품 목록에서 온다.
 */
function TodayIntro({ onDetail }: { onDetail: () => void }) {
  const today = todayKst();
  const manse = useQuery({ queryKey: ['manse', today.iso], queryFn: () => api.manse(today.iso), staleTime: 60 * 60_000 });
  const zodiac = useQuery({ queryKey: ['zodiac', 'overview', 'today', today.iso], queryFn: () => api.zodiacOverview('today', today.iso), staleTime: 10 * 60_000 });
  const { data: products } = useProducts();
  const year = targetFortuneYear();
  const yearly = products?.find((p) => p.id === `report_newyear_${year}`);
  const m = manse.data;
  const nextTerm = m?.solarTerms.find((s) => Date.parse(s.at) > Date.now());
  const cardCls = 'rounded-[1.75rem] border border-line bg-surface p-7';

  return (
    <div className="animate-fade pb-4">
      <header className="flex flex-wrap items-end justify-between gap-4 pt-10">
        <div>
          <p className="text-[15px] text-ink-3">
            {today.year}년 {today.month}월 {today.day}일 {today.weekday}
          </p>
          <h1 className="mt-1.5 font-serif text-[34px] font-bold tracking-tight">{t('today.pc.introTitle')}</h1>
        </div>
        {m && (
          <p className="inline-flex items-center gap-2.5 rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink-2">
            <strong className="font-serif text-base text-ink">{m.dayPillar}</strong>
            {t('today.dayPillar', { ganji: ganzhiKo(m.dayPillar) })}
            {nextTerm && (
              <>
                <span className="text-line-strong" aria-hidden>
                  |
                </span>
                {t('today.pc.nextTerm')} {nextTerm.name} · {termAt(nextTerm.at).split(' ').slice(0, 2).join(' ')}
              </>
            )}
          </p>
        )}
      </header>

      <section className="mt-8 grid grid-cols-12 gap-6">
        {/* 늘 남색 배너 — data-theme="dark" 로 안쪽 토큰(입력칸·버튼·글자색)을 밤하늘 값으로 쓴다 */}
        <div data-theme="dark" className="night-sky relative col-span-12 flex min-h-[340px] flex-col gap-6 overflow-hidden rounded-[1.75rem] px-11 py-10 xl:col-span-8">
          <MoonEmblem className="pointer-events-none absolute -right-10 -top-8 w-[320px] opacity-90" />
          <div className="relative max-w-[460px]">
            <p className="text-sm font-semibold text-gold">{t('today.noProfileTitle')}</p>
            <h2 className="mt-2.5 font-serif text-[32px] font-bold leading-[1.35] text-ink">
              {t('today.pc.bannerTitle')
                .split('\n')
                .map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))}
            </h2>
            <p className="mt-2.5 text-base leading-relaxed text-ink-2">{t('today.noProfileBody')}</p>
          </div>
          <div className="relative">
            <BirthForm variant="banner" mode="create" next="/today" initialRelation="self" />
          </div>
          <p className="relative -mt-2 text-sm text-ink-2">
            {t('today.pc.bannerDetail')}{' '}
            <button type="button" onClick={onDetail} className="inline-flex items-center font-semibold text-ink underline-offset-4 hover:underline">
              {t('today.noProfileCta')}
              <ChevronRight className="size-4 text-gold" aria-hidden />
            </button>
          </p>
        </div>

        <div className={cx(cardCls, 'col-span-12 flex flex-col gap-4 lg:p-8 xl:col-span-4')}>
          <p className="text-sm font-semibold text-gold">{t('today.pc.iljinLabel')}</p>
          {m ? (
            <>
              <p className="flex items-baseline gap-3">
                <span className="font-serif text-[56px] font-bold leading-none">{m.dayPillar}</span>
                <span className="text-lg font-semibold">{t('today.dayPillar', { ganji: ganzhiKo(m.dayPillar) })}</span>
              </p>
              <p className="text-[15px] leading-relaxed text-ink-2">{t('today.pc.iljinBody')}</p>
              <dl className="mt-auto grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 border-t border-line pt-4 text-sm">
                <dt className="text-ink-3">{t('today.pc.yearPillar')}</dt>
                <dd className="font-semibold">
                  {m.yearPillar} {ganzhiKo(m.yearPillar)}년
                </dd>
                <dt className="text-ink-3">{t('today.pc.monthPillar')}</dt>
                <dd className="font-semibold">
                  {m.monthPillar} {ganzhiKo(m.monthPillar)}월
                </dd>
                {nextTerm && (
                  <>
                    <dt className="text-ink-3">{t('today.pc.nextTerm')}</dt>
                    <dd className="font-semibold">
                      {nextTerm.name} · {termAt(nextTerm.at)}
                    </dd>
                  </>
                )}
              </dl>
              <p className="text-xs leading-relaxed text-ink-3">{t('today.pc.pillarNote')}</p>
            </>
          ) : manse.isError ? (
            <Link to="/manse" className="text-[15px] font-semibold underline-offset-4 hover:underline">
              만세력
            </Link>
          ) : (
            <Spinner />
          )}
        </div>
      </section>

      <section className="mt-10" aria-labelledby="today-zodiac">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="today-zodiac" className="text-[22px] font-bold">
            {t('today.pc.zodiacTitle')}
          </h2>
          <Link to="/zodiac" className="inline-flex items-center text-sm font-semibold text-ink-2 hover:text-ink">
            {t('today.pc.zodiacAll')}
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>
        {zodiac.isLoading && <Spinner />}
        {zodiac.data && (
          <ul className="mt-4 grid grid-cols-4 gap-3 xl:grid-cols-6">
            {zodiac.data.items.map((it) => (
              <li key={it.animal.slug}>
                <Link to={zodiacPath(it.animal.slug)} className="flex h-full min-h-[150px] flex-col gap-2.5 rounded-[1.25rem] border border-line bg-surface p-[18px] transition-colors hover:border-line-strong">
                  <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                    <span className="flex items-baseline gap-1.5">
                      <span className="font-serif text-2xl font-bold" aria-hidden>
                        {it.animal.hanja}
                      </span>
                      <span className="text-sm font-semibold">{it.animal.name}띠</span>
                    </span>
                    <ToneBadge tone={it.tone} label={it.toneLabel} />
                  </span>
                  <span className="text-sm leading-relaxed text-ink-2">{it.headline}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {zodiac.isError && (
          <Link to="/zodiac" className="mt-4 block rounded-[1.25rem] border border-line bg-surface p-5 font-semibold">
            {t('today.pc.zodiacAll')}
          </Link>
        )}
      </section>

      <section className={cx('mt-10 grid gap-6', IS_TOSS ? 'grid-cols-2' : 'grid-cols-3')}>
        {!IS_TOSS && (
          <div className={cx(cardCls, 'flex items-center gap-5')}>
            <img src="/tarot/back.webp" alt="" width={96} height={160} className="h-40 w-24 shrink-0 rounded-[10px] object-cover shadow-lg" />
            <div className="flex min-w-0 flex-col gap-2.5">
              <h3 className="text-[19px] font-bold">{t('today.pc.tarotTitle')}</h3>
              <p className="text-sm leading-relaxed text-ink-2">{t('today.pc.tarotBody')}</p>
              <Link to="/tarot/daily" className="inline-flex h-11 items-center self-start rounded-full bg-action px-[18px] text-sm font-semibold text-on-action">
                {t('today.pc.tarotCta')}
              </Link>
            </div>
          </div>
        )}
        <div className={cx(cardCls, 'flex flex-col gap-2.5')}>
          <p className="text-[13px] font-semibold text-gold">{t('today.pc.yearlyLabel')}</p>
          <h3 className="text-[19px] font-bold">
            {year} {t('today.pc.yearlyLabel')}
          </h3>
          <p className="text-sm leading-relaxed text-ink-2">{t('today.pc.yearlyBody', { year })}</p>
          <div className="mt-auto flex items-center justify-between gap-3 pt-2">
            {yearly ? <strong className="tabular text-lg">{won(yearly.price)}</strong> : <span />}
            <Link to="/yearly" className="inline-flex items-center text-sm font-semibold text-gold">
              {t('today.pc.yearlyCta')}
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          </div>
        </div>
        <div className={cx(cardCls, 'flex flex-col gap-3')}>
          <p className="text-[13px] font-semibold text-gold">{t('today.pc.dreamLabel')}</p>
          <h3 className="text-[19px] font-bold">{t('today.pc.dreamTitle')}</h3>
          <ul className="flex flex-wrap gap-2">
            {DREAM_PICKS.map((w) => (
              <li key={w}>
                <Link to={`/dream/${w}`} className="inline-flex h-9 items-center rounded-full bg-subtle px-3.5 text-sm hover:text-gold">
                  {w}
                </Link>
              </li>
            ))}
          </ul>
          <Link to="/dream" className="mt-auto inline-flex items-center pt-1 text-sm font-semibold text-ink-2 hover:text-ink">
            {t('today.pc.dreamAll')}
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>
      </section>

      <footer className="mt-10 border-t border-line pt-6 text-[13px] leading-relaxed text-ink-3">
        <p>{t('disclaimer.standard')}</p>
      </footer>
    </div>
  );
}
