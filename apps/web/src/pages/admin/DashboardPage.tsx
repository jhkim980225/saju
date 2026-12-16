/**
 * 운영 통계(/admin) — 관리자 화면의 대시보드. 서버 GET /admin/stats 가 관리자인지 다시 확인한다.
 */
import { ADMIN_STATS_DAYS, type AdminContentDeadlineDto, type AdminDailyStatDto, type AdminStatsDays, type AdminStatsDto } from '@saju/shared';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Badge, Button, Card, ErrorState, Segmented, Spinner, cx } from '@/components/ui';
import { qk } from '@/hooks/queries';
import { api } from '@/lib/api';
import { won } from '@/lib/format';
import { AdminTitle, Stat, StatusBadge, Table, num, when } from './ui';

const md = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const hhmm = (t: number) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
const sumOf = (rows: AdminDailyStatDto[], k: keyof Omit<AdminDailyStatDto, 'date'>) => rows.reduce((s, r) => s + r[k], 0);

/** 지표 하나의 날짜별 막대 — 막대에 마우스를 올리거나 키보드로 고르면 그날 값을 보여 준다 */
function DailyBars({ title, rows, value, format }: { title: string; rows: AdminDailyStatDto[]; value: (r: AdminDailyStatDto) => number; format: (n: number) => string }) {
  const [active, setActive] = useState<number | null>(null);
  const values = rows.map(value);
  const max = Math.max(...values, 0);
  const total = values.reduce((s, v) => s + v, 0);
  const shown = active === null ? null : rows[active];
  return (
    <Card className="p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="tabular text-xs text-ink-3">{shown ? `${md(shown.date)} · ${format(values[active!]!)}` : `합계 ${format(total)}`}</p>
      </div>
      <div className="relative mt-3 h-32 border-b border-line">
        {max > 0 && <span className="tabular absolute -top-1 left-0 text-[10px] text-ink-3">{format(max)}</span>}
        <div className="absolute inset-0 top-4 flex items-end gap-0.5" onMouseLeave={() => setActive(null)}>
          {rows.map((r, i) => {
            const v = values[i]!;
            const h = max > 0 ? Math.max((v / max) * 100, v > 0 ? 3 : 0) : 0;
            return (
              <div
                key={r.date}
                role="img"
                tabIndex={0}
                aria-label={`${md(r.date)} ${format(v)}`}
                className="flex h-full flex-1 cursor-default items-end outline-none focus-visible:bg-subtle"
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              >
                <div className={cx('w-full rounded-t bg-gold transition-opacity', active !== null && active !== i && 'opacity-40')} style={{ height: `${h}%` }} />
              </div>
            );
          })}
        </div>
      </div>
      <div className="tabular mt-1 flex justify-between text-[10px] text-ink-3">
        <span>{md(rows[0]!.date)}</span>
        <span>{md(rows[Math.floor(rows.length / 2)]!.date)}</span>
        <span>{md(rows.at(-1)!.date)}</span>
      </div>
    </Card>
  );
}

function Stats({ data }: { data: AdminStatsDto }) {
  const d = data.daily;
  const today = d.at(-1)!;
  const revenue = sumOf(d, 'revenue');
  const refund = sumOf(d, 'refundAmount');
  const newest = useMemo(() => [...d].reverse(), [d]);
  return (
    <div className="space-y-4">
      <section aria-label="오늘">
        <h2 className="mb-2 text-sm font-semibold text-ink-2">오늘 ({md(today.date)})</h2>
        <div className="grid grid-cols-2 gap-2 a-sm:grid-cols-4">
          <Stat label="매출" value={won(today.revenue)} sub={`결제 ${num(today.paidCount)}건`} />
          <Stat label="가입" value={`${num(today.signups)}명`} sub={`새 방문 기기 ${num(today.newUsers)}`} />
          <Stat label="AI 상담 답변" value={`${num(today.chatAnswers)}회`} sub={`타로 ${num(today.tarot)} · 꿈풀이 ${num(today.dreams)}`} />
          <Stat label="AI 예상 비용" value={won(today.aiCostKrw)} sub={`호출 ${num(today.aiCalls)}회`} />
        </div>
      </section>

      <section aria-label={`최근 ${data.days}일`}>
        <h2 className="mb-2 text-sm font-semibold text-ink-2">최근 {data.days}일 합계</h2>
        <div className="grid grid-cols-2 gap-2 a-sm:grid-cols-4">
          <Stat label="매출" value={won(revenue)} sub={`결제 ${num(sumOf(d, 'paidCount'))}건`} />
          <Stat label="환불·취소" value={won(refund)} sub={`${num(sumOf(d, 'refundCount'))}건`} />
          <Stat label="가입" value={`${num(sumOf(d, 'signups'))}명`} sub={`탈퇴 ${num(sumOf(d, 'withdrawals'))}명`} />
          <Stat label="AI 예상 비용" value={won(sumOf(d, 'aiCostKrw'))} sub={revenue > 0 ? `매출의 ${Math.round((sumOf(d, 'aiCostKrw') / revenue) * 100)}%` : undefined} />
        </div>
      </section>

      <section aria-label="누적">
        <h2 className="mb-2 text-sm font-semibold text-ink-2">누적</h2>
        <div className="grid grid-cols-2 gap-2 a-sm:grid-cols-4">
          <Stat label="전체 회원" value={`${num(data.totals.members)}명`} />
          <Stat label="게스트(가입 전 기기)" value={num(data.totals.guests)} />
          <Stat label="누적 매출(환불 제외)" value={won(data.totals.revenue)} sub={`결제 ${num(data.totals.paidOrders)}건`} />
          <Stat label="환불·취소 주문" value={`${num(data.totals.refundedOrders)}건`} />
        </div>
      </section>

      <section aria-label="날짜별 차트" className="grid gap-3 a-md:grid-cols-3">
        <DailyBars title="날짜별 매출" rows={d} value={(r) => r.revenue} format={won} />
        <DailyBars title="날짜별 가입" rows={d} value={(r) => r.signups} format={(n) => `${num(n)}명`} />
        <DailyBars title="날짜별 새 방문 기기" rows={d} value={(r) => r.newUsers} format={num} />
      </section>

      <div className="grid gap-4 a-lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="text-sm font-semibold">상품별 판매 (최근 {data.days}일)</h2>
          {data.products.length === 0 ? (
            <p className="mt-3 text-sm text-ink-3">기간 안에 결제된 상품이 없어요.</p>
          ) : (
            <Table head={['상품', '건수', '금액']} rows={data.products.map((p) => [p.name, num(p.count), won(p.revenue)])} />
          )}
        </Card>
        <Card className="p-4">
          <h2 className="text-sm font-semibold">가입 방식 (최근 {data.days}일)</h2>
          {data.signupsByProvider.length === 0 ? (
            <p className="mt-3 text-sm text-ink-3">기간 안에 가입한 회원이 없어요.</p>
          ) : (
            <Table head={['방식', '가입']} rows={data.signupsByProvider.map((p) => [p.label, `${num(p.count)}명`])} />
          )}
        </Card>
      </div>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">최근 주문 20건</h2>
        {data.recentOrders.length === 0 ? (
          <p className="mt-3 text-sm text-ink-3">아직 주문이 없어요.</p>
        ) : (
          <Table
            head={['주문 시각', '상품', '금액', '상태', '결제 수단', '회원', '주문 번호']}
            align={['l', 'l', 'r', 'l', 'l', 'l', 'l']}
            rows={data.recentOrders.map((o) => [
              when(o.createdAt),
              o.name,
              won(o.amount),
              <StatusBadge key="s" status={o.status} />,
              o.providerLabel,
              <Link key="u" to={`/admin/users/${o.userId}`} className="font-mono text-xs text-ink-2 underline-offset-2 hover:underline">
                {o.userId}
              </Link>,
              <span key="o" className="font-mono text-xs">{o.id}</span>,
            ])}
          />
        )}
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">날짜별 표</h2>
        <Table
          head={['날짜', '새 방문', '가입', '탈퇴', '결제', '매출', '환불', '타로', '상담', '꿈풀이', '리포트', 'AI 호출', 'AI 비용', '서버 오류']}
          rows={newest.map((r) => [
            md(r.date),
            num(r.newUsers),
            num(r.signups),
            num(r.withdrawals),
            num(r.paidCount),
            won(r.revenue),
            r.refundCount > 0 ? `${num(r.refundCount)}건 ${won(r.refundAmount)}` : '-',
            num(r.tarot),
            num(r.chatAnswers),
            num(r.dreams),
            num(r.reports),
            num(r.aiCalls),
            won(r.aiCostKrw),
            num(r.serverErrors),
          ])}
        />
      </Card>

      <p className="text-xs leading-relaxed text-ink-3">
        매출과 결제 수는 그날 결제된 주문 기준이라 나중에 환불된 주문도 들어가고, 환불은 실제로 회수한 날에 따로 세요. 새 방문 기기는 그날 처음 생긴 계정 수(게스트 포함)라서 방문자 수와 정확히 같지는 않아요. AI 비용은 토큰 수에 단가와 환율을 곱한 어림값이에요.
      </p>
    </div>
  );
}

/** 마감 한 줄 — 남은 날(오늘이면 '오늘', 지났으면 지난 날) */
function deadlineText(d: AdminContentDeadlineDto): string {
  const left = d.daysLeft ?? 0;
  if (left === 0) return `${d.title} 마감 오늘(${d.dueLabel})`;
  return left > 0 ? `${d.title} 마감까지 ${num(left)}일` : `${d.title} 기한이 ${num(-left)}일 지났어요`;
}

/**
 * 맨 위 '확인할 일' 줄(GET /admin/todo) — 답변 대기 문의, 환불 요청, 실패하거나 늦은 예약 실행, 마감.
 * 마감은 콘텐츠 점검의 '마감이 있는 일'과 같은 목록에서 서버가 고른 것(기한 지난 일, 30일 이내 일, 다음 마감 하나)이다.
 * 늘 보이고, 불러오지 못해도 대시보드는 그대로 둔다
 */
function TodoBar() {
  const todo = useQuery({ queryKey: qk.adminTodo, queryFn: () => api.adminTodo(), staleTime: 30_000 });
  const t = todo.data;
  if (!t) return null;
  const cron = t.delayedCronJobs + t.failedCronJobs;
  const item = (n: number) => cx('font-semibold underline-offset-2 hover:underline', n > 0 ? 'text-danger' : 'text-ink-2');
  const deadlineTone = (d: AdminContentDeadlineDto) => (d.status === 'overdue' ? 'text-danger' : d.status === 'soon' ? 'text-gold' : 'text-ink-2');
  return (
    <section aria-label="확인할 일" className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-surface px-4 py-3 text-sm">
      <strong className="text-ink">확인할 일</strong>
      <Link to="/admin/inquiries?status=open" className={item(t.openInquiries)}>
        답변 대기 문의 {num(t.openInquiries)}건
      </Link>
      <Link to="/admin/orders?status=refund_requested" className={item(t.refundRequests)}>
        환불 요청 {num(t.refundRequests)}건
      </Link>
      <Link to="/admin/ops" className={item(cron)}>
        실패하거나 늦은 예약 실행 {num(cron)}개
      </Link>
      {t.deadlines.map((d) => (
        <Link key={d.id} to="/admin/content" className={cx('font-semibold underline-offset-2 hover:underline', deadlineTone(d))}>
          {deadlineText(d)}
        </Link>
      ))}
      <Link to="/admin/ops" className="ml-auto text-xs font-semibold text-ink-2 hover:text-ink">
        운영 상태 보기
      </Link>
    </section>
  );
}

export function AdminDashboardPage() {
  const [days, setDays] = useState<AdminStatsDays>(7);
  const stats = useQuery({ queryKey: qk.adminStats(days), queryFn: () => api.adminStats(days), staleTime: 30_000 });
  return (
    <>
      <AdminTitle
        right={
          <div className="flex items-center gap-2 text-xs text-ink-3">
            {stats.data && <Badge>{hhmm(stats.data.generatedAt)} 기준</Badge>}
            <Button size="sm" variant="ghost" onClick={() => void stats.refetch()} loading={stats.isFetching} aria-label="새로 고침">
              <RefreshCw className="size-4" />
            </Button>
          </div>
        }
      >
        대시보드
      </AdminTitle>
      <div className="mb-4 w-56">
        <Segmented name="admin-days" value={String(days) as `${AdminStatsDays}`} onChange={(v) => setDays(Number(v) as AdminStatsDays)} options={ADMIN_STATS_DAYS.map((n) => ({ value: String(n) as `${AdminStatsDays}`, label: `${n}일` }))} />
      </div>
      <TodoBar />
      {stats.isLoading && <Spinner />}
      {stats.isError && <ErrorState title="통계를 불러오지 못했어요" body={stats.error.message} onRetry={() => void stats.refetch()} />}
      {stats.data && <Stats data={stats.data} />}
    </>
  );
}
