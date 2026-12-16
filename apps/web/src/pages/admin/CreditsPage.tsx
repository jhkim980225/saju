/**
 * 질문권 원장 집계(/admin/credits) — 출처별 지급·사용·환급, 저녁 8시 지급 기록(대상 회원·지급·건너뜀), 잔액 분포.
 * 서버 GET /admin/credits 가 관리자인지 다시 확인하고 집계만 돌려준다(회원 이메일·이름 없음).
 * 화면 배치·문구는 관리자 설계 아티팩트의 질문권 보드(Credits)와 맞춘다.
 */
import {
  ADMIN_STATS_DAYS,
  DAILY_TICKET_FREE_CAP,
  type AdminCreditBalanceBucket,
  type AdminCreditCategory,
  type AdminCreditsDto,
  type AdminDailyTicketDayDto,
  type AdminDailyTicketStatus,
  type AdminStatsDays,
} from '@saju/shared';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, ErrorState, Segmented, Spinner, cx } from '@/components/ui';
import { qk } from '@/hooks/queries';
import { api } from '@/lib/api';
import { AdminTitle, Stat, Table, num } from './ui';

/** 출처별 이름·구분·원장 표시 — 서버의 출처 구분(modules/adminCredits/service.ts)과 같은 순서 */
const CATEGORY: Record<AdminCreditCategory, { label: string; kind: string; mark: string; hideWhenEmpty?: boolean }> = {
  purchase: { label: '결제(질문권 팩·리포트에 딸린 질문권)', kind: '유상', mark: 'reason=purchase' },
  daily_ticket: { label: '매일 저녁 질문권', kind: '무상', mark: 'ref_type=daily_ticket' },
  attendance: { label: '출석 보상(7일 연속)', kind: '무상', mark: "memo='출석 보상'" },
  rewarded_ad: { label: '보상형 광고(앱)', kind: '무상', mark: 'AdMob 서버 콜백' },
  admin_grant: { label: '관리자 지급', kind: '무상', mark: '회원 화면에서 지급' },
  signup_bonus: { label: '가입 보너스', kind: '무상', mark: "memo='가입 축하 크레딧'", hideWhenEmpty: true },
  consume_chat: { label: '상담에 씀', kind: '차감', mark: 'ref_type=chat' },
  consume_dream: { label: '꿈풀이에 씀', kind: '차감', mark: 'ref_type=dream' },
  ai_refund: { label: '장애·문체 탈락 환급', kind: '환급', mark: '차감한 몫 그대로' },
  order_refund: { label: '결제 환불로 회수', kind: '유상 회수', mark: 'reason=refund' },
  guest_merge: { label: '게스트 병합 이동', kind: '이동', mark: 'reason=admin', hideWhenEmpty: true },
  other: { label: '기타', kind: '-', mark: '위에 맞지 않는 줄', hideWhenEmpty: true },
};

const BUCKET_LABEL: Record<AdminCreditBalanceBucket, string> = { '0': '0회', '1': '1회', '2': '2회', '3-10': '3~10회', '11+': '11회 이상' };

/** 결과 칸 색 — 초록 정상 · 회색 대기·시작 전 · 빨강 실패나 빠짐 */
const TICKET_STATUS: Record<AdminDailyTicketStatus, { label: string; tone: string }> = {
  ok: { label: '정상', tone: 'bg-success/10 text-success' },
  all_capped: { label: '정상(모두 상한)', tone: 'bg-success/10 text-success' },
  partial: { label: '일부 실패', tone: 'bg-danger/10 text-danger' },
  failed: { label: '실패', tone: 'bg-danger/10 text-danger' },
  missed: { label: '실행 빠짐', tone: 'bg-danger/10 text-danger' },
  none: { label: '지급 없음', tone: 'bg-subtle text-ink-3' },
  waiting: { label: '대기', tone: 'bg-subtle text-ink-3' },
  before_start: { label: '제도 시작 전', tone: 'bg-subtle text-ink-3' },
};

const hhmm = (t: number) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
const hms = (t: number) => new Date(t).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
/** 증감 — 늘면 +, 줄면 − */
const signed = (n: number) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : '0');
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '-');
const people = (n: number | null) => (n === null ? '-' : `${num(n)}명`);

/** 결과 — 실행 결과를 남기기 전 날(원장으로 추정)은 '기록 전'을 붙인다 */
function TicketResult({ d }: { d: AdminDailyTicketDayDto }) {
  const s = TICKET_STATUS[d.status];
  const estimated = !d.recorded && d.status !== 'waiting' && d.status !== 'before_start' && d.status !== 'missed';
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cx('rounded-full px-2 py-0.5 text-xs font-medium', s.tone)}>{s.label}</span>
      {estimated && <span className="text-xs text-ink-3">기록 전</span>}
    </span>
  );
}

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

function Credits({ data }: { data: AdminCreditsDto }) {
  const s = data.summary;
  const cat = (c: AdminCreditCategory) => data.categories.find((x) => x.category === c);
  const chatUsed = -(cat('consume_chat')?.delta ?? 0);
  const dreamUsed = -(cat('consume_dream')?.delta ?? 0);
  const rows = data.categories.filter((c) => !(CATEGORY[c.category].hideWhenEmpty && c.count === 0));
  return (
    <div className="space-y-4">
      <section aria-label={`최근 ${data.days}일 요약`}>
        <h2 className="mb-2 text-sm font-semibold text-ink-2">
          최근 {data.days}일 ({data.from} ~ {data.to})
        </h2>
        <div className="grid grid-cols-2 gap-2 a-sm:grid-cols-3 a-lg:grid-cols-5">
          <Stat label="지급한 질문권" value={num(s.granted.paid + s.granted.free)} sub={`유상 ${num(s.granted.paid)} · 무상 ${num(s.granted.free)}`} />
          <Stat label="쓴 질문권" value={num(s.used.paid + s.used.free)} sub={`상담 ${num(chatUsed)} · 꿈풀이 ${num(dreamUsed)}`} />
          <Stat label="돌려준 질문권" value={num(s.aiRefunded.paid + s.aiRefunded.free)} sub={`장애 · 문체 탈락 · 유상 ${num(s.aiRefunded.paid)}`} />
          <Stat label="남은 잔액 합" value={num(s.balance.paid + s.balance.free)} sub={`유상 ${num(s.balance.paid)} · 무상 ${num(s.balance.free)}`} />
          <Stat label="저녁 질문권 건너뜀" value={`${num(s.dailyTicketCappedNow)}명`} sub={`무상 잔액 ${DAILY_TICKET_FREE_CAP}회 이상 · 회원 ${num(s.dailyTicketMembersNow)}명 중`} />
        </div>
        {s.revoked > 0 && <p className="mt-2 text-xs text-ink-3">결제 환불로 회수한 유상 질문권 {num(s.revoked)}회는 지급 합계에서 빼지 않았어요.</p>}
      </section>

      <Card className="p-4">
        <Head title="출처별 원장" desc="어디서 들어오고 어디로 나갔는지 봐요. 유상분은 환불할 수 있는 몫이라 따로 세요." />
        <Table
          head={['출처', '구분', '건수', '질문권', '원장 표시']}
          align={['l', 'l', 'r', 'r', 'l']}
          rows={rows.map((c) => [
            <span key="l" className={cx('font-medium', c.category === 'other' && c.count > 0 && 'text-danger')}>
              {CATEGORY[c.category].label}
            </span>,
            CATEGORY[c.category].kind,
            num(c.count),
            <span key="d" className="inline-flex flex-col items-end">
              <span>{signed(c.delta)}</span>
              {c.paidDelta !== 0 && c.paidDelta !== c.delta && <span className="text-xs text-ink-3">유상 {signed(c.paidDelta)}</span>}
            </span>,
            <code key="m" className="rounded bg-subtle px-1.5 py-0.5 text-xs text-ink-2">
              {CATEGORY[c.category].mark}
            </code>,
          ])}
        />
      </Card>

      <Card className="p-4">
        <Head
          title="저녁 8시 지급 기록"
          right={`건너뜀 = 무상 잔액이 상한 ${DAILY_TICKET_FREE_CAP}회 이상인 회원`}
          desc="예약 실행(매일 20:00 KST)마다 한 줄이에요. 실행이 빠진 날이 있으면 바로 보여요. '기록 전'이 붙은 날은 실행 결과를 남기기 전이라 지급 수만 원장으로 셌어요."
        />
        <Table
          head={['날짜', '실행 시각', '대상 회원', '지급', '건너뜀', '결과']}
          align={['l', 'l', 'r', 'r', 'r', 'l']}
          rows={data.dailyTicket.days.map((d) => [d.date, d.ranAt ? hms(d.ranAt) : '-', people(d.members), people(d.granted), people(d.skipped), <TicketResult key="s" d={d} />])}
        />
      </Card>

      <Card className="p-4">
        <Head title="잔액 분포" desc={`회원(가입, 탈퇴 제외) ${num(data.balances.members)}명의 질문권 잔액(유상+무상)별 인원이에요. 잔액 0 인 회원이 많으면 결제 시트 노출을 점검해요.`} />
        <Table
          head={['잔액', '회원 수', '그중 유상 잔액이 있는 회원', '비율']}
          rows={data.balances.buckets.map((b) => [BUCKET_LABEL[b.bucket], `${num(b.members)}명`, `${num(b.withPaid)}명`, pct(b.members, data.balances.members)])}
        />
      </Card>

      <p className="text-xs leading-relaxed text-ink-3">
        기간 합계는 원장에 줄이 남은 날(KST) 기준이에요. 지급 합계에는 결제·저녁 질문권·출석·광고·관리자 지급·가입 보너스가 들고, 환급과 게스트 병합 이동은 빠져요. 건수는 같은 회원의 같은 대상(주문·요청·날짜)을 한 건으로 세요. 질문권 칸 아래의 유상은 그중 유상분이에요. 잔액 합과 위 요약의 저녁 질문권 건너뜀은 지금 기준이고, 지난 날의 대상 회원·건너뜀은 저녁 8시 지급 기록에 있어요.
      </p>
    </div>
  );
}

export function AdminCreditsPage() {
  const [days, setDays] = useState<AdminStatsDays>(7);
  const credits = useQuery({ queryKey: qk.adminCredits(days), queryFn: () => api.adminCredits(days), staleTime: 30_000 });
  return (
    <>
      <AdminTitle
        right={
          <div className="flex items-center gap-2 text-xs text-ink-3">
            {credits.data && <Badge>{hhmm(credits.data.generatedAt)} 기준</Badge>}
            <Button size="sm" variant="ghost" onClick={() => void credits.refetch()} loading={credits.isFetching} aria-label="새로 고침">
              <RefreshCw className="size-4" />
            </Button>
          </div>
        }
      >
        질문권
      </AdminTitle>
      <p className="-mt-3 mb-4 text-sm text-ink-3">질문권 원장(credit_ledger)을 출처별로 묶어 봐요. 유상분과 무상분을 나눠 보고, 저녁 8시 지급이 제대로 돌았는지 확인해요.</p>
      <div className="mb-4 w-56">
        <Segmented name="admin-credits-days" value={String(days) as `${AdminStatsDays}`} onChange={(v) => setDays(Number(v) as AdminStatsDays)} options={ADMIN_STATS_DAYS.map((n) => ({ value: String(n) as `${AdminStatsDays}`, label: `${n}일` }))} />
      </div>
      {credits.isLoading && <Spinner />}
      {credits.isError && <ErrorState title="질문권 집계를 불러오지 못했어요" body={credits.error.message} onRetry={() => void credits.refetch()} />}
      {credits.data && <Credits data={credits.data} />}
    </>
  );
}
