import { ArrowLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Page } from '@/components/AppShell';
import { RelatedLinks } from '@/components/MoreMenu';
import { ServiceNote as Note } from '@/components/TermSheet';
import { Card, IconButton, PageHeader } from '@/components/ui';
import { ACCURACY_META, ACCURACY_PATH, VERIFIED_ON, VERIFY_HIGHLIGHTS, VERIFY_ROWS } from '@/lib/accuracy';
import { t } from '@/lib/copy';
import { usePageMeta } from '@/lib/pageMeta';
import { useDesktop } from '@/lib/useDesktop';
import { useGoBack } from '@/hooks/useGoBack';

/** 항목 주제 — 본문 번호(01~10) 순서. PC 오른쪽 목차도 이 목록으로 만든다 */
const TOPICS = ['계산 원칙', '년주·월주와 절기', '일주와 시주', '음력 변환', '표준시와 서머타임', '경도 보정', '자시와 시간 모름', '독립 검증 결과', '다른 곳과 결과가 다를 때', '계산 범위와 한계'];
const sectionId = (n: number) => `accuracy-${n}`;

/**
 * 계산 방법·정확도 공개(/accuracy) — "AI 가 지어내지 않는 사주"의 근거를 사실만으로 밝힌다.
 * 계산 규칙은 docs/SAJU_ENGINE.md §1~§5, 검증 수치는 §4(2026-12-02 독립 검증)와 같아야 한다.
 * PC: 본문 8칸 + 오른쪽 목차·검증 요약 4칸. 모바일: 검증 요약을 본문 위에 한 번만 그린다(useDesktop).
 */
export function AccuracyPage() {
  const goBack = useGoBack('/today');
  const desktop = useDesktop();
  usePageMeta({ ...ACCURACY_META, path: ACCURACY_PATH });
  return (
    <div className="min-h-page pb-16">
      <PageHeader
        left={
          <IconButton label={t('common.back')} onClick={goBack}>
            <ArrowLeft className="size-6" />
          </IconButton>
        }
        title="달달사주는 이렇게 계산해요"
        width="wide"
      />
      <Page width="wide" className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
        <div className="space-y-5 lg:col-span-8">
          <p className="pt-2 text-[15px] leading-relaxed text-ink-2 lg:text-base">
            달달사주의 사주 계산은 정해진 규칙을 따르며, 그 규칙과 검증 결과를 이 화면에 공개해요. 다른 사주 서비스와 결과가 다를 때 어디에서 차이가 생기는지도 함께 정리했어요.
          </p>
          {!desktop && <Highlights />}
          <AccuracyContent />
        </div>
        {desktop && (
          // 오른쪽 칸은 본문 높이만큼 늘이고, 검증 요약·관련 메뉴 아래의 목차만 따라 내려온다(세 카드를 함께 고정하면 화면보다 길어 아래가 잘린다)
          <aside className="lg:col-span-4 lg:mt-2 lg:space-y-6 lg:self-stretch">
            <Highlights />
            <RelatedLinks ids={['basics', 'manse', 'saju']} />
            <nav className="rounded-3xl border border-line bg-surface p-6 lg:sticky lg:top-8" aria-labelledby="accuracy-toc">
              <h2 id="accuracy-toc" className="text-[17px] font-bold">
                {t('basics.toc')}
              </h2>
              <ol className="mt-3 space-y-0.5">
                {TOPICS.map((topic, i) => (
                  <li key={topic}>
                    <a href={`#${sectionId(i + 1)}`} className="flex items-center gap-3 rounded-xl px-2 py-2 text-[15px] text-ink-2 transition-colors hover:bg-subtle hover:text-ink">
                      <span className="tabular w-6 text-xs font-semibold text-gold">{String(i + 1).padStart(2, '0')}</span>
                      {topic}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </aside>
        )}
      </Page>
    </div>
  );
}

/** 검증 결과 요약 수치 — PC 는 오른쪽 칸, 모바일은 본문 위 */
function Highlights() {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5 lg:rounded-3xl lg:p-6" aria-labelledby="accuracy-highlights">
      <h2 id="accuracy-highlights" className="text-[17px] font-bold">
        독립 검증 요약
      </h2>
      <p className="mt-1 text-xs text-ink-3">{VERIFIED_ON} · 천문 계산 라이브러리 astronomy-engine 과 비교</p>
      <dl className="mt-3 divide-y divide-line">
        {VERIFY_HIGHLIGHTS.map((h) => (
          <div key={h.label} className="py-2.5">
            <dt className="text-[13px] text-ink-3">{h.label}</dt>
            <dd className="mt-0.5">
              <span className="tabular block text-lg font-bold">{h.value}</span>
              <span className="block text-[13px] text-ink-2">{h.detail}</span>
            </dd>
          </div>
        ))}
      </dl>
      <a href={`#${sectionId(8)}`} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-ink-2 hover:text-ink">
        검증 결과 자세히 보기
        <ChevronRight className="size-4" aria-hidden />
      </a>
    </section>
  );
}

function AccuracyContent() {
  return (
    <>
      <Section n={1} title="같은 입력은 언제나 같은 결과를 내요">
        <p>
          사주 원국(태어난 해·달·날·시를 천간과 지지 두 글자씩, 모두 여덟 글자로 나타낸 것)은 정해진 계산 규칙으로 세워요. 천간은 갑·을·병 같은 열 글자, 지지는 자·축·인 같은 열두 글자이고, 둘을 짝지은 이름(예: 갑자)을 간지라고 해요.
        </p>
        <p>원국과 오행(목·화·토·금·수) 개수, 신강·신약(일간의 힘이 강한지 약한지), 용신(사주의 균형에 가장 도움이 되는 오행), 대운(10년 단위로 바뀌는 운의 흐름)은 모두 계산 엔진이 구해요. AI는 간지를 계산하지 않아요. 풀이 본문도 정해진 규칙으로 만들고, AI는 그 문장을 다듬거나 상담에 답할 때만 써요. 이때도 계산 결과에 없는 사주 내용을 만들지 않도록 지시해요.</p>
        <p>계산에는 무작위 요소가 없어서, 같은 생년월일시와 같은 설정을 넣으면 언제 계산해도 같은 결과가 나와요.</p>
      </Section>

      <Section n={2} title="년주와 월주는 절기 시각으로 나눠요">
        <p>
          절기는 태양이 하늘에서 지나는 위치(황경)로 한 해를 스물네 마디로 나눈 시점이에요. 사주에서는 이 가운데 한 달의 시작이 되는 열두 절기(12절: 입춘·경칩·청명·입하·망종·소서·입추·백로·한로·입동·대설·소한)를 써요. 절기가 바뀌는 순간을 절입이라고 해요.
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>년주(태어난 해의 기둥)는 1월 1일이나 설날이 아니라 입춘 시각에 바뀌어요. 입춘 전에 태어났다면 앞 해의 간지를 써요.</li>
          <li>월주(태어난 달의 기둥)는 음력 달이 아니라 12절의 절입 시각으로 나눠요. 절입이 있는 날 태어났다면 태어난 시각이 절입 전인지 후인지에 따라 월주가 달라져요.</li>
          <li>절입 시각은 분 단위까지 계산하고, 태어난 실제 순간과 비교해요. 그래서 년주와 월주는 아래의 경도 보정과 관계없이 정해져요.</li>
        </ul>
        <p>절입 1시간 안에 태어났다면 계산 확인 화면에서 월주 판단에 주의가 필요하다고 알려 드려요.</p>
      </Section>

      <Section n={3} title="일주는 날짜를, 시주는 보정한 시각을 써요">
        <p>일주(태어난 날의 기둥)는 날짜를 끊김 없이 이어지는 날수(율리우스일)로 바꾼 뒤 60갑자를 차례로 세어 구해요. 2000년 1월 1일이 무오일이라는 기준점에서 출발해요.</p>
        <p>시주(태어난 시의 기둥)는 하루를 두 시간씩 열두 구간으로 나눈 지지(자시 23~1시, 축시 1~3시 …)로 정하고, 천간은 그날의 일간(태어난 날의 천간)에 따라 정해져요. 이때 시계 시각이 아니라 아래 표준시·서머타임·경도 보정을 거친 시각을 써요.</p>
      </Section>

      <Section n={4} title="음력은 한국천문연구원 자료로 바꿔요">
        <p>
          음력 생일은 한국천문연구원이 발표한 음력 자료로 양력 날짜로 바꿔요. 음력 한 달은 합삭(달이 태양과 같은 방향에 놓여 보이지 않는 순간)이 든 날에 시작하는데, 한국 음력은 한국 표준시로 이 날짜를 정해요. 그래서 중국 음력과 초하루가 하루 다른 달이 있고, 달달사주는 한국 기준을 따라요.
        </p>
        <p>그해에 없는 윤달이나 날짜를 넣으면 계산하지 않고 다시 확인해 달라고 안내해요.</p>
      </Section>

      <Section n={5} title="태어날 당시의 표준시와 서머타임을 반영해요">
        <p>한국의 표준시는 여러 번 바뀌었어요. 출생 기록에 적힌 시각은 그 당시 시계 기준이므로, 계산할 때 당시의 표준시를 적용해요.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[18rem] text-left text-sm">
            <thead className="text-xs text-ink-3">
              <tr>
                <th className="py-1.5 pr-3 font-medium">기간</th>
                <th className="py-1.5 font-medium">표준시</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {[
                ['1908-04-01 ~ 1911-12-31', 'UTC+8:30'],
                ['1912-01-01 ~ 1954-03-20', 'UTC+9'],
                ['1954-03-21 ~ 1961-08-09', 'UTC+8:30'],
                ['1961-08-10 ~ 현재', 'UTC+9'],
              ].map(([when, offset]) => (
                <tr key={when} className="border-t border-line">
                  <td className="py-2 pr-3">{when}</td>
                  <td className="py-2">{offset}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>서머타임(여름철에 시계를 1시간 앞당기던 제도)이 시행된 1948~1951년, 1955~1960년, 1987~1988년의 해당 기간에 태어났다면 자동으로 1시간을 되돌려 계산해요. 시행 날짜는 국제 시간대 데이터베이스(IANA tz database)의 서울 기록을 따르고, 해외 출생은 그 지역의 기록을 써요.</p>
      </Section>

      <Section n={6} title="서울의 경도를 기준으로 시각을 보정해요">
        <p>
          한국 표준시(UTC+9)는 동경 135도를 기준으로 한 시각이에요. 서울은 동경 약 127도에 있어 해가 가장 높이 뜨는 시각이 표준시보다 약 32분 늦어요(경도 1도마다 4분). 그래서 기본 설정은 서울의 경도에 맞춘 시각(지방평균태양시)으로 시주를 정해요. 태어난 곳은 따로 묻지 않아요. 서울과 국내 다른 도시의 차이는 대부분 10분 안쪽이에요(예: 부산은 서울보다 약 8분 빨라요). 예전에 다른 도시를 골라 저장한 사주는 그 도시의 경도를 그대로 써요.
        </p>
        <p>예를 들어 서울에서 오후 1시 10분에 태어났다면 12시 38분으로 보아 오시(11~13시)가 돼요. 보정하지 않으면 미시(13~15시)가 되어 시주가 달라져요.</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>기본: 서울의 경도로 보정해요(약 −32분).</li>
          <li>더 정밀하게: 경도에 더해 균시차(계절에 따라 실제 태양이 평균보다 최대 16분가량 빠르거나 늦는 차이)까지 반영해요(진태양시).</li>
          <li>시계 그대로: 보정하지 않아요.</li>
        </ul>
        <p>보정한 분량과 그 이유(경도 차이, 서머타임)는 생년월일을 넣은 뒤 계산 확인 화면에서 보여 드려요.</p>
      </Section>

      <Section n={7} title="자시 처리와 태어난 시간을 모를 때">
        <p>자시(밤 11시~새벽 1시)는 날짜가 바뀌는 시간대라 학파에 따라 일주를 다르게 봐요.</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>통자시(기본): 밤 11시부터 다음 날로 보고 일주를 다음 날 간지로 써요.</li>
          <li>야자시: 밤 11시~자정 출생은 일주를 그날 간지로 두고, 시주의 천간만 다음 날 기준으로 정해요.</li>
        </ul>
        <p>태어난 시간을 모르면 시주를 뺀 여섯 글자로 계산해요. 년주·월주·대운은 생일 정오를 기준으로 정하고, 생일 당일에 절입이 있어 시각에 따라 월주가 달라질 수 있으면 그 사실을 알려 드려요.</p>
      </Section>

      <Section n={8} title="독립 계산과 비교한 검증 결과">
        <p>
          {VERIFIED_ON}에 달달사주 계산 엔진이 쓰지 않는 공개 천문 계산 라이브러리 astronomy-engine 으로 태양과 달의 위치를 다시 계산해, 엔진의 결과와 비교했어요. 엔진은 절기 시각을 lunar-javascript 로, 음력을 한국천문연구원 자료로 구하므로 서로 다른 방법으로 얻은 값을 맞춰 본 것이에요.
        </p>
        {/* 모바일에서도 가로로 밀지 않고 읽히게 표 대신 항목별 목록으로 — PC 는 왼쪽에 항목, 오른쪽에 결과 */}
        <dl className="divide-y divide-line rounded-xl border border-line">
          {VERIFY_ROWS.map((r) => (
            <div key={r.item} className="px-4 py-3 lg:grid lg:grid-cols-[7.5rem_minmax(0,1fr)] lg:gap-4">
              <dt className="font-semibold break-keep">{r.item}</dt>
              <dd className="mt-0.5 lg:mt-0">
                <span className="block">{r.result}</span>
                <span className="mt-0.5 block text-sm text-ink-3">{r.scope}</span>
              </dd>
            </div>
          ))}
        </dl>
        <p>
          절입 시각의 차이가 가장 클 때 62초라는 것은, 절입 1분 안팎에 태어난 경우에만 두 계산의 월주가 갈릴 수 있다는 뜻이에요. 중기는 열두 절 사이에 드는 나머지 절기(우수·춘분 등)이며, 음력에서는 중기가 없는 달을 윤달로 둬요. 대운수는 첫 대운이 시작되는 나이예요.
        </p>
        <p className="text-sm text-ink-2">
          지장간(지지 안에 담긴 천간), 12운성(일간이 각 지지에서 맞는 기운의 단계), 십성(일간과 다른 글자의 관계를 열 가지로 나눈 것), 신살 표는 명리학 기준표와 한 칸씩 대조했어요. 같은 비교를 줄인 표본(무작위 출생 2,000건)으로 계산 엔진의 자동 테스트에 넣어, 엔진을 고칠 때마다 다시 확인해요.
        </p>
      </Section>

      <Section n={9} title="다른 곳과 결과가 다를 때">
        <p>사주 계산에는 학파와 서비스마다 다른 선택지가 있어, 같은 생년월일시라도 결과가 다를 수 있어요. 주로 다음 지점에서 갈려요.</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>경도 보정: 보정하지 않거나, 일정한 값(예: 30분)을 빼거나, 태어난 곳의 경도를 따로 받아 보정하는 방식도 쓰여요. 시주가 바뀌는 경계(홀수 시 정각) 근처에 태어났다면 시주가 달라질 수 있어요.</li>
          <li>자시 처리: 밤 11시~자정 출생은 통자시와 야자시에 따라 일주가 하루 달라져요.</li>
          <li>서머타임·옛 표준시: 이를 반영하지 않는 계산에서는 해당 기간 출생의 시주가 달라질 수 있어요.</li>
          <li>해의 경계: 띠와 년주를 입춘이 아니라 설날이나 1월 1일로 나누면 1~2월생의 년주가 달라져요.</li>
          <li>대운수: 날수를 3으로 나눈 값을 반올림하는지 버리는지에 따라 1년 차이가 날 수 있어요.</li>
        </ul>
        <p>
          경도 보정과 자시 처리는 직접 고를 수 있어요. 생년월일 입력 화면 아래 &lsquo;고급 설정&rsquo;을 열면 &lsquo;시간 맞추는 방식&rsquo;(기본·더 정밀하게·시계 그대로)과 &lsquo;밤 11시~자정에 태어났다면&rsquo;(다음 날·그날)을 바꿀 수 있어요. 저장한 사주는 프로필 수정 화면에서 같은 항목을 바꿔요.
        </p>
        <Link to="/input" className="inline-flex items-center gap-1 text-[15px] font-semibold text-gold hover:underline">
          사주 입력 화면으로 가기
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </Section>

      <Section n={10} title="계산 범위와 한계">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>생년월일은 1900~2050년까지 넣을 수 있어요. 음력 자료가 2050년까지 있기 때문이에요.</li>
          <li>계산이 정확하다는 것은 여덟 글자를 규칙대로 세웠다는 뜻이며, 풀이가 앞일을 맞힌다는 뜻은 아니에요. 출생 기록의 시각 자체에 몇 분의 차이가 있을 수도 있어요.</li>
          <li>신살은 풀이를 돕는 보조 요소이고, 신살 하나로 길흉을 판단하지 않아요.</li>
        </ul>
        <Note>오행 개수는 여덟 글자를 단순히 센 값이에요. 신강·신약 점수(0~100), 용신(일간의 강약을 기준으로 한 억부 중심의 간이 계산으로, 계절의 균형을 보는 조후와 사주 구조를 보는 격국은 반영하지 않음), 대운 시작 나이(날수 ÷ 3, 반올림) 계산 방식은 달달사주가 정한 기준이며, 학파에 따라 다르게 볼 수 있어요.</Note>
      </Section>
    </>
  );
}

function Section({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <Card as="section" className="space-y-3 text-[15px] leading-relaxed lg:space-y-4 lg:p-8 lg:text-[17px] lg:leading-[1.8]">
      <div id={sectionId(n)} className="scroll-mt-16">
        <p className="tabular text-xs font-semibold tracking-wide text-gold lg:text-sm">
          {String(n).padStart(2, '0')} · {TOPICS[n - 1]}
        </p>
        <h2 className="mt-1 font-serif text-lg font-semibold lg:text-[22px] lg:font-bold">{title}</h2>
      </div>
      {children}
    </Card>
  );
}
