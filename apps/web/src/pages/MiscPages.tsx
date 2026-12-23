import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router';
import { Page } from '@/components/AppShell';
import { HeaderActions } from '@/components/HeaderActions';
import { AccuracyLink, BasicsLink, FortuneDirectory, MoreMenu, RelatedLinks } from '@/components/MoreMenu';
import { FreeCardGrid, freeCardArtReady, GuideBanners, guideBannerArtReady, ProductCardGrid } from '@/components/ProductCardGrid';
import { TaekilEntryCard } from '@/components/TaekilEntryCard';
import { Card, IconButton, PageHeader, Spinner, TextInput, cx, type PageWidth } from '@/components/ui';
import { useConfig } from '@/hooks/queries';
import { api } from '@/lib/api';
import { t } from '@/lib/copy';
import { formatDateKo, todayKst } from '@/lib/format';
import { ganzhiKo, yearNickname } from '@/lib/ganzhi';
import { webLegalDocs } from '@/lib/legal';
import { IS_TOSS } from '@/lib/platform';
import { legalDocOverride } from '@/lib/tossBridge';
import { useGoBack } from '@/hooks/useGoBack';

function BackHeader({ title, width = 'medium' }: { title: string; width?: PageWidth }) {
  const goBack = useGoBack('/today');
  return (
    <PageHeader
      left={
        <IconButton label={t('common.back')} onClick={goBack}>
          <ArrowLeft className="size-6" />
        </IconButton>
      }
      title={title}
      width={width}
    />
  );
}

/**
 * 전체 운세 — 위쪽에 첫 화면과 같은 그림 상품 카드 격자, 아래에 무료 카드 격자(그림이 모두 준비되기 전에는 첫 화면·오늘 탭 아래와 같은 버튼 묶음)와 안내 배너 두 개(그림이 없으면 한 줄 바로가기).
 * 아래 lg: 블록(묶음별 4열 카드)은 PC 도 모바일 틀을 쓰게 된 뒤로 보이지 않는다(docs/decisions/2026-12-mobile-frame.md).
 */
export function MenuPage() {
  return (
    <div className="min-h-page pb-10 lg:pb-16">
      <PageHeader title="전체 운세" width="wide" actions={<HeaderActions />} />
      <Page width="wide">
        <div className="lg:hidden">
          <ProductCardGrid className="mt-4" />
          {/* 무료 카드 그림 9장이 모두 있으면 그림 카드로, 아직이면 예전 아이콘 버튼 묶음으로 */}
          {freeCardArtReady() ? <FreeCardGrid className="mt-9" /> : <MoreMenu title="무엇을 볼까요?" className="mt-9" />}
          {guideBannerArtReady() ? (
            <GuideBanners className="mt-6" />
          ) : (
            <>
              <BasicsLink className="mt-6" />
              <AccuracyLink className="mt-2" />
            </>
          )}
        </div>
        <div className="hidden lg:block">
          <p className="text-base text-ink-2">{t('menu.intro')}</p>
          <FortuneDirectory className="mt-10" />
        </div>
      </Page>
    </div>
  );
}

/**
 * 만세력 — 날짜별 년·월·일 간지와 그 해의 24절기.
 * 처음 보는 사람 기준: 맨 위에 "이게 뭔지" 한 줄, 고른 날을 문장으로 먼저, 한자 아래에는 읽는 법.
 */
export function MansePage() {
  const [date, setDate] = useState(todayKst().iso);
  const q = useQuery({ queryKey: ['manse', date], queryFn: () => api.manse(date) });
  const d = q.data;
  // 사주의 새해는 1월 1일이 아니라 입춘 — 그 전이면 아직 지난해로 센다는 걸 알려 준다
  const ipchun = d?.solarTerms.find((s) => s.name === '입춘');
  const beforeIpchun = Boolean(d && ipchun && new Date(`${d.date}T12:00:00+09:00`) < new Date(ipchun.at));
  return (
    <div className="min-h-page">
      <BackHeader title="만세력" width="wide" />
      {/* PC: 왼쪽 8칸에 날짜 선택·간지·절기 표, 오른쪽 4칸에 택일 안내와 관련 메뉴 */}
      <Page width="wide" className="pb-12 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 lg:pb-16">
        <div className="space-y-4 lg:col-span-8 lg:space-y-6">
          <div className="space-y-4 lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-8">
            <p className="pt-2 text-[15px] leading-relaxed text-ink-2 lg:pt-0 lg:text-base">만세력은 날짜마다 연·월·일의 간지(干支)를 적어 둔 달력이에요. 날짜를 선택하면 그날의 간지와 음력 날짜, 그해 24절기를 볼 수 있어요.</p>
            <TextInput type="date" value={date} min="1900-01-01" max="2100-12-31" onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="날짜 선택" className="lg:max-w-xs" />
          </div>
          {q.isLoading && <Spinner />}
          {d && (
            <>
              <Card className="lg:p-8">
                <p className="text-sm text-ink-3 lg:text-[15px]">
                  양력 {formatDateKo(d.date)}
                  {d.lunar && ` · 음력 ${d.lunar.year}.${d.lunar.month}.${d.lunar.day}${d.lunar.isLeapMonth ? '(윤)' : ''}`}
                </p>
                <p className="mt-2 text-[17px] font-medium leading-relaxed lg:text-[22px] lg:font-bold">
                  간지로는 {ganzhiKo(d.yearPillar)}년{yearNickname(d.yearPillar) && `(${yearNickname(d.yearPillar)})`} {ganzhiKo(d.monthPillar)}월 {ganzhiKo(d.dayPillar)}일이에요.
                </p>
                {beforeIpchun && <p className="mt-1 text-sm text-ink-3">사주에서는 입춘(2월 4일 무렵)을 한 해의 시작으로 보므로, 이날은 아직 지난해의 간지를 써요.</p>}
                <div className="mt-4 grid grid-cols-3 gap-2 text-center lg:mt-6 lg:gap-4">
                  {(
                    [
                      ['연주', d.yearPillar],
                      ['월주', d.monthPillar],
                      ['일주', d.dayPillar],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k} className="rounded-xl bg-subtle py-3 lg:rounded-2xl lg:py-6">
                      <p className="text-xs text-ink-3 lg:text-sm">{k}</p>
                      <p className="mt-1 font-serif text-2xl lg:mt-2 lg:text-[2.5rem] lg:leading-tight">{v}</p>
                      <p className="mt-0.5 text-sm text-ink-2 lg:mt-1 lg:text-base">{ganzhiKo(v)}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-xs text-ink-3 lg:text-sm">연주·월주·일주는 각각 그해·그달·그날의 간지예요. 위는 한자, 아래는 한글 독음이에요.</p>
              </Card>
              <Card className="lg:p-8">
                <h2 className="font-semibold lg:text-[22px] lg:font-bold">{d.date.slice(0, 4)}년 24절기</h2>
                <p className="mt-1 text-sm text-ink-3 lg:mt-2 lg:text-[15px] lg:leading-relaxed">태양의 움직임에 따라 한 해를 스물넷으로 나눈 날이에요. 사주의 달(월주)은 이 가운데 입춘·경칩·청명처럼 달의 시작이 되는 열두 절기에서 바뀌어요.</p>
                <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm lg:mt-5 lg:grid-cols-3 lg:gap-x-6 lg:gap-y-0 lg:text-[15px]">
                  {d.solarTerms.map((s) => (
                    <li key={s.at} className="flex justify-between lg:border-b lg:border-line lg:py-2.5">
                      <span className="lg:font-medium">{s.name}</span>
                      <span className="tabular text-ink-3">{new Date(s.at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-ink-3 lg:mt-4 lg:text-sm">시각은 한국 표준시 기준이에요.</p>
              </Card>
            </>
          )}
        </div>
        <aside className="lg:col-span-4">
          {d && <TaekilEntryCard date={date > todayKst().iso ? date : undefined} className="mt-4 lg:mt-0 lg:p-6" />}
          <RelatedLinks ids={['basics', 'today', 'zodiac', 'tojeong']} className={cx('hidden lg:block', d && 'lg:mt-6')} />
        </aside>
      </Page>
    </div>
  );
}

// 이용약관·처리방침 본문은 lib/legal.ts(사업자 정보는 apps/web/.env 의 VITE_BIZ_*, 문의처는 서버 SUPPORT_EMAIL 이 먼저). 면책 고지는 공용 문구
const legalDocs = (supportEmail?: string | null): Record<string, { title: string; body: string[] }> => ({
  // 토스 빌드는 toss/legal.ts(해요체)를 쓰므로 웹 약관 본문이 번들에 들어가지 않게 뺀다
  ...(IS_TOSS ? {} : webLegalDocs(supportEmail)),
  disclaimer: { title: '면책 고지', body: [t('disclaimer.full'), t('disclaimer.health'), t('disclaimer.finance'), t('disclaimer.ai')] },
});

export function LegalPage() {
  const { doc } = useParams();
  const supportEmail = useConfig().data?.supportEmail;
  const LEGAL = legalDocs(supportEmail);
  // 토스 미니앱은 토스용 약관·처리방침을 등록해 둔다(src/toss/legal.ts). 웹·앱은 위 legalDocs 를 쓴다
  const page = legalDocOverride(doc ?? '') ?? LEGAL[doc ?? ''] ?? legalDocOverride('terms') ?? LEGAL.terms!;
  return (
    <div className="min-h-page">
      <BackHeader title={page.title} />
      {/* PC: 읽기 좋은 폭(본문 폭 medium, 카드 약 700px)의 카드 한 장 */}
      <Page width="medium" className="pb-12 pt-4 lg:pb-16">
        <div className="space-y-4 text-[15px] leading-relaxed text-ink-2 lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-10 lg:text-base lg:leading-[1.8]">
          {page.body.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      </Page>
    </div>
  );
}

export { NotFoundPage } from './NotFoundPage';
