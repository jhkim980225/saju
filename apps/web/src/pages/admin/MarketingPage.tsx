/**
 * 마케팅(/admin/marketing) — 신규 회원·가입 경로·첫 결제 전환·일별 추이·궁합 초대·오늘의 운세 푸시·출석, 외부 도구 연결 상태.
 * 서버 GET /admin/marketing 이 관리자인지 다시 확인하고 집계 숫자만 돌려준다(회원 목록·내보내기 없음).
 * 외부 도구는 웹 빌드에 키가 들어 있는지만 보고 켜짐·꺼짐으로 보여 준다. 키 값은 화면에 내지 않는다.
 */
import { ADMIN_MARKETING_PUSH_DAYS, type AdminMarketingDto } from '@saju/shared';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { Badge, Button, Card, ErrorState, Spinner, cx } from '@/components/ui';
import { qk, useConfig } from '@/hooks/queries';
import { api } from '@/lib/api';
import { AdminTitle, Stat, Table, num } from './ui';

const PROVIDER_LABEL: Record<string, string> = { email: '이메일', kakao: '카카오', naver: '네이버', google: '구글', apple: '애플', toss: '토스' };

const hhmm = (t: number) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '-');
const people = (n: number) => `${num(n)}명`;
const diff = (n: number) => (n > 0 ? `${num(n)}명 많음` : n < 0 ? `${num(-n)}명 적음` : '같음');
/** 웹 빌드 키가 들어 있는지만 본다(값은 쓰지 않는다) */
const hasKey = (v: unknown) => typeof v === 'string' && v.trim() !== '';

/** 카드 머리 — 제목, 오른쪽 짧은 표시, 설명 */
function Head({ title, right, desc }: { title: string; right?: string; desc: string }) {
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        {right && <p className="text-xs text-ink-3">{right}</p>}
      </div>
      <p className="mt-1 text-xs text-ink-3">{desc}</p>
    </>
  );
}

function OnOff({ on }: { on: boolean }) {
  return <span className={cx('rounded-full px-2 py-0.5 text-xs font-medium', on ? 'bg-success/10 text-success' : 'bg-subtle text-ink-3')}>{on ? '켜짐' : '꺼짐'}</span>;
}

/** 외부 도구 연결 상태 — 웹 빌드 키(VITE_*)와 서버 /config 의 광고 설정 */
function Tools() {
  const config = useConfig();
  const env = import.meta.env;
  const ads = config.data?.ads;
  const tools: { label: string; on: boolean; note: string }[] = [
    { label: 'GA4', on: hasKey(env.VITE_GA4_MEASUREMENT_ID), note: '방문·유입 경로·전환 분석' },
    { label: 'Cloudflare 방문 통계', on: hasKey(env.VITE_CF_BEACON_TOKEN), note: '쿠키 없는 방문 수(Cloudflare 대시보드)' },
    { label: '메타 픽셀', on: hasKey(env.VITE_META_PIXEL_ID), note: '메타 광고 전환' },
    { label: '카카오 픽셀', on: hasKey(env.VITE_KAKAO_PIXEL_ID), note: '카카오 광고 전환' },
    { label: '카카오톡 공유', on: hasKey(env.VITE_KAKAO_JS_KEY), note: '공유 시트의 카카오톡 버튼' },
    { label: '웹 광고', on: ads?.enabled === true, note: ads?.enabled ? `서버 설정 · ${ads.provider}` : '서버 설정(/config 의 ads.enabled)' },
  ];
  const anyOff = tools.some((t) => !t.on);
  return (
    <Card className="p-4">
      <Head title="외부 도구 연결 상태" desc="이 웹 빌드에 키가 들어 있는지만 봐요. 키 값은 보여 주지 않아요." />
      <ul className="mt-3 divide-y divide-line text-sm">
        {tools.map((t) => (
          <li key={t.label} className="flex items-center justify-between gap-3 py-2">
            <span>
              <span className="font-medium">{t.label}</span>
              <span className="ml-2 text-xs text-ink-3">{t.note}</span>
            </span>
            <OnOff on={t.on} />
          </li>
        ))}
      </ul>
      {anyOff && <p className="mt-2 text-xs text-ink-3">꺼진 도구는 docs/ADS_ANALYTICS.md 에서 키 발급과 설정 방법을 확인해요.</p>}
    </Card>
  );
}

function Marketing({ data }: { data: AdminMarketingDto }) {
  const m = data.members;
  const providerTotal = data.signupsByProvider.reduce((s, p) => s + p.count, 0);
  const inv = data.invites;
  const att = data.attendance;
  return (
    <div className="space-y-4">
      <section aria-label="요약">
        <div className="grid grid-cols-2 gap-2 a-sm:grid-cols-3 a-lg:grid-cols-5">
          <Stat label="최근 7일 신규 회원" value={people(m.new7d)} sub={`그 앞 7일 ${people(m.prev7d)}보다 ${diff(m.new7d - m.prev7d)}`} />
          <Stat label="최근 30일 신규 회원" value={people(m.new30d)} sub={`지금 회원 ${people(m.total)}`} />
          <Stat label="마케팅 수신 동의" value={people(m.marketingConsent)} sub={`회원 ${people(m.total)} 중 ${pct(m.marketingConsent, m.total)}`} />
          <Stat label="푸시를 받는 회원" value={people(m.pushReceivers)} sub={`게스트 포함 ${people(m.pushReceiversWithGuests)}`} />
          <Stat label="첫 결제 전환" value={people(m.paidOf30d)} sub={`30일 신규 회원 ${people(m.new30d)} 중 ${pct(m.paidOf30d, m.new30d)}`} />
        </div>
        <p className="mt-2 text-xs text-ink-3">
          신규 회원은 회원이 된 날(게스트에서 바뀐 날 포함) 기준이고 나중에 탈퇴한 회원도 세요. 동의·푸시·지금 회원 수는 탈퇴한 회원과 게스트를 빼요. 첫 결제 전환은 결제를 마친 주문이 하나라도 있는 회원이고, 나중에 환불한 주문도 들어가요.
        </p>
      </section>

      <div className="grid gap-4 a-lg:grid-cols-2">
        <Card className="p-4">
          <Head title="가입 경로" right="최근 30일" desc="최근 30일 신규 회원을 회원 방법별로 셌어요. 게스트에서 회원이 된 경우도 그때 고른 방법으로 세요." />
          <Table
            head={['회원 방법', '신규 회원', '비율']}
            rows={data.signupsByProvider.map((p) => [PROVIDER_LABEL[p.provider] ?? p.provider, people(p.count), pct(p.count, providerTotal)])}
          />
        </Card>

        <Card className="p-4">
          <Head title="궁합 초대 링크" right="최근 30일에 만든 초대" desc="초대 링크로 받은 사람이 들어와 연결되면 입소문으로 봐요." />
          <div className="mt-3 grid grid-cols-2 gap-2 a-sm:grid-cols-3">
            <Stat label="만든 초대" value={`${num(inv.created)}건`} />
            <Stat label="연결" value={`${num(inv.connected)}건`} sub={`연결률 ${pct(inv.connected, inv.created)}`} />
            <Stat label="공유를 그만둠" value={`${num(inv.revoked)}건`} sub="연결 뒤 받은 사람이 끊음" />
            <Stat label="기간 지나 만료" value={`${num(inv.expired)}건`} sub="연결되지 않은 대기 초대" />
          </div>
        </Card>
      </div>

      <Card className="p-4">
        <Head
          title="일별 추이"
          right="최근 14일 · 최신이 위"
          desc="새 게스트는 그날 게스트로 만들어진 계정 수예요. 나중에 회원이 되었거나 로그인으로 합쳐진 게스트도 세요. 게스트는 기기마다 하나라 같은 기기로 다시 오면 세지 않고, 저장소를 지운 기기는 다시 세므로 정확한 방문 수가 아니에요. 방문 수는 GA4 나 Cloudflare 방문 통계에서 봐요."
        />
        <Table
          head={['날짜', '새 게스트', '신규 회원', '첫 결제 회원', '궁합 초대 만듦', '초대 연결']}
          rows={data.daily.map((d) => [d.date, num(d.newGuests), num(d.signups), num(d.firstPayers), num(d.invitesCreated), num(d.invitesConnected)])}
        />
      </Card>

      <div className="grid gap-4 a-lg:grid-cols-2">
        <Card className="p-4">
          <Head
            title="오늘의 운세 푸시"
            right={data.push.enabled ? '발송 켜짐 · 매일 08:00 KST' : '발송 꺼짐'}
            desc={`최근 ${ADMIN_MARKETING_PUSH_DAYS}일의 발송 결과예요. 보냄·실패·지운 토큰은 기기 수, 대상·건너뜀은 사람 수예요. 발송이 꺼져 있었거나 보낼 대상이 없던 날은 기록이 없어요.`}
          />
          <Table
            head={['날짜', '대상', '보냄', '실패', '지운 토큰', '건너뜀']}
            rows={data.push.days.map((d) =>
              d.recorded
                ? [d.date, people(d.users ?? 0), num(d.sent ?? 0), num(d.failed ?? 0), num(d.removed ?? 0), people(d.skipped ?? 0)]
                : [d.date, <span key="none" className="text-ink-3">기록 없음</span>, '-', '-', '-', '-'],
            )}
          />
        </Card>

        <Card className="p-4">
          <Head
            title="재방문(출석)"
            desc={`오늘의 운세를 연 회원의 출석 기록으로 셌어요. 출석은 회원만 하고, 출석 기록은 ${att.retentionDays}일 동안 보관한 뒤 지워요.`}
          />
          <div className="mt-3 grid grid-cols-2 gap-2 a-sm:grid-cols-3">
            <Stat label="오늘 출석" value={people(att.today)} />
            <Stat label="최근 7일 일평균" value={`${(att.last7d / 7).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}명`} sub={`7일 합 ${num(att.last7d)}회`} />
            <Stat label="7일 연속 보상" value={`${num(att.rewards30d)}회`} sub="최근 30일 지급" />
          </div>
        </Card>
      </div>

      <Tools />
    </div>
  );
}

export function AdminMarketingPage() {
  const marketing = useQuery({ queryKey: qk.adminMarketing, queryFn: api.adminMarketing, staleTime: 30_000 });
  return (
    <>
      <AdminTitle
        right={
          <div className="flex items-center gap-2 text-xs text-ink-3">
            {marketing.data && <Badge>{hhmm(marketing.data.generatedAt)} 기준</Badge>}
            <Button size="sm" variant="ghost" onClick={() => void marketing.refetch()} loading={marketing.isFetching} aria-label="새로 고침">
              <RefreshCw className="size-4" />
            </Button>
          </div>
        }
      >
        마케팅
      </AdminTitle>
      <p className="-mt-3 mb-4 text-sm text-ink-3">
        회원이 어디서 들어오고 결제와 재방문으로 이어지는지 집계 숫자로 봐요. 날짜는 모두 한국 시간이고 기간은 오늘을 포함해요. 회원 개인 정보와 목록은 보여 주지 않아요.
      </p>
      {marketing.isLoading && <Spinner />}
      {marketing.isError && <ErrorState title="마케팅 집계를 불러오지 못했어요" body={marketing.error.message} onRetry={() => void marketing.refetch()} />}
      {marketing.data && <Marketing data={marketing.data} />}
    </>
  );
}
