/**
 * 운영 통계(/admin) — 관리자 계정(role admin)만 볼 수 있다. 서버 GET /admin/stats 가 관리자인지 다시 확인한다.
 * 운영자 혼자 보는 내부 화면이라 문구를 ko.json 에 두지 않고 이 파일에 둔다.
 * 날짜별 차트는 지표 하나씩 따로 그린다(서로 다른 단위를 한 차트의 두 축에 겹치지 않는다). 같은 값은 아래 날짜별 표에도 있다.
 */
import { ADMIN_STATS_DAYS, type AdminDailyStatDto, type AdminStatsDays, type AdminStatsDto } from '@saju/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Page } from '@/components/AppShell';
import { Badge, Button, Card, ErrorState, Field, PageHeader, Segmented, Spinner, TextInput, cx } from '@/components/ui';
import { qk } from '@/hooks/queries';
import { ApiError, api } from '@/lib/api';
import { won } from '@/lib/format';
import { isMember, useSession } from '@/lib/session';

const STATUS_LABEL: Record<AdminStatsDto['recentOrders'][number]['status'], string> = { pending: '결제 대기', paid: '결제 완료', failed: '실패', canceled: '취소', refunded: '환불' };
const num = (n: number) => n.toLocaleString('ko-KR');
const md = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const hhmm = (t: number) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
const when = (t: number) => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const sumOf = (rows: AdminDailyStatDto[], k: keyof Omit<AdminDailyStatDto, 'date'>) => rows.reduce((s, r) => s + r[k], 0);

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-4 py-3">
      <p className="text-xs text-ink-3">{label}</p>
      <p className="tabular mt-1 text-xl font-bold">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-ink-3">{sub}</p>}
    </div>
  );
}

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

function Table({ head, rows, align }: { head: string[]; rows: (string | number)[][]; align?: ('l' | 'r')[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="tabular w-full text-sm">
        <thead>
          <tr className="border-b border-line text-xs text-ink-3">
            {head.map((h, i) => (
              <th key={h} className={cx('whitespace-nowrap px-2 py-2 font-medium', (align?.[i] ?? (i === 0 ? 'l' : 'r')) === 'l' ? 'text-left' : 'text-right')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className="border-b border-line last:border-0">
              {r.map((c, i) => (
                <td key={i} className={cx('whitespace-nowrap px-2 py-2', (align?.[i] ?? (i === 0 ? 'l' : 'r')) === 'l' ? 'text-left' : 'text-right')}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="매출" value={won(today.revenue)} sub={`결제 ${num(today.paidCount)}건`} />
          <Stat label="가입" value={`${num(today.signups)}명`} sub={`새 방문 기기 ${num(today.newUsers)}`} />
          <Stat label="AI 상담 답변" value={`${num(today.chatAnswers)}회`} sub={`타로 ${num(today.tarot)} · 꿈풀이 ${num(today.dreams)}`} />
          <Stat label="AI 예상 비용" value={won(today.aiCostKrw)} sub={`호출 ${num(today.aiCalls)}회`} />
        </div>
      </section>

      <section aria-label={`최근 ${data.days}일`}>
        <h2 className="mb-2 text-sm font-semibold text-ink-2">최근 {data.days}일 합계</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="매출" value={won(revenue)} sub={`결제 ${num(sumOf(d, 'paidCount'))}건`} />
          <Stat label="환불·취소" value={won(refund)} sub={`${num(sumOf(d, 'refundCount'))}건`} />
          <Stat label="가입" value={`${num(sumOf(d, 'signups'))}명`} sub={`탈퇴 ${num(sumOf(d, 'withdrawals'))}명`} />
          <Stat label="AI 예상 비용" value={won(sumOf(d, 'aiCostKrw'))} sub={revenue > 0 ? `매출의 ${Math.round((sumOf(d, 'aiCostKrw') / revenue) * 100)}%` : undefined} />
        </div>
      </section>

      <section aria-label="누적">
        <h2 className="mb-2 text-sm font-semibold text-ink-2">누적</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="전체 회원" value={`${num(data.totals.members)}명`} />
          <Stat label="게스트(가입 전 기기)" value={num(data.totals.guests)} />
          <Stat label="누적 매출(환불 제외)" value={won(data.totals.revenue)} sub={`결제 ${num(data.totals.paidOrders)}건`} />
          <Stat label="환불·취소 주문" value={`${num(data.totals.refundedOrders)}건`} />
        </div>
      </section>

      <section aria-label="날짜별 차트" className="grid gap-3 md:grid-cols-3">
        <DailyBars title="날짜별 매출" rows={d} value={(r) => r.revenue} format={won} />
        <DailyBars title="날짜별 가입" rows={d} value={(r) => r.signups} format={(n) => `${num(n)}명`} />
        <DailyBars title="날짜별 새 방문 기기" rows={d} value={(r) => r.newUsers} format={num} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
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
            head={['주문 시각', '상품', '금액', '상태', '결제 수단', '주문 번호']}
            align={['l', 'l', 'r', 'l', 'l', 'l']}
            rows={data.recentOrders.map((o) => [
              when(o.createdAt),
              o.name,
              won(o.amount),
              STATUS_LABEL[o.status] ?? o.status,
              o.providerLabel,
              o.id,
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

/** 관리자 로그인 — 일반 로그인 화면(서비스 소개·소셜 버튼) 대신 이메일·비밀번호 칸만 둔다. 관리자 계정은 이메일 계정이다 */
function AdminLogin({ signedInAsOther }: { signedInAsOther: boolean }) {
  const qc = useQueryClient();
  const setTokens = useSession((s) => s.setTokens);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const tokens = await api.login({ email, password });
      if (tokens.user.role !== 'admin') {
        setError('관리자 계정이 아니에요. 관리자 이메일로 다시 로그인해 주세요.');
      }
      setTokens(tokens);
      await qc.invalidateQueries();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="mx-auto mt-6 max-w-sm p-6">
      <h2 className="text-lg font-semibold text-ink">관리자 로그인</h2>
      {signedInAsOther && !error && <p className="mt-1 text-sm text-ink-3">지금 계정은 관리자 계정이 아니에요.</p>}
      <form onSubmit={submit} noValidate className="mt-5 space-y-4">
        <Field label="이메일" htmlFor="admin-email">
          <TextInput id="admin-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="비밀번호" htmlFor="admin-password">
          <TextInput id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" loading={busy} disabled={!email || !password}>
          로그인
        </Button>
      </form>
    </Card>
  );
}

export function AdminPage() {
  const user = useSession((s) => s.user);
  const [days, setDays] = useState<AdminStatsDays>(7);
  const isAdmin = isMember(user) && user?.role === 'admin';
  const stats = useQuery({ queryKey: qk.adminStats(days), queryFn: () => api.adminStats(days), enabled: isAdmin, staleTime: 30_000 });
  const forbidden = stats.error instanceof ApiError && stats.error.status === 403;

  return (
    <>
      <PageHeader title="운영 통계" width="wide" />
      <Page width="wide" className="space-y-4 pb-10">
        {!isAdmin || forbidden ? (
          <AdminLogin signedInAsOther={isMember(user)} />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="w-56">
                <Segmented name="admin-days" value={String(days) as `${AdminStatsDays}`} onChange={(v) => setDays(Number(v) as AdminStatsDays)} options={ADMIN_STATS_DAYS.map((n) => ({ value: String(n) as `${AdminStatsDays}`, label: `${n}일` }))} />
              </div>
              <div className="flex items-center gap-2 text-xs text-ink-3">
                {stats.data && <Badge>{hhmm(stats.data.generatedAt)} 기준</Badge>}
                <Button size="sm" variant="ghost" onClick={() => void stats.refetch()} loading={stats.isFetching} aria-label="새로 고침">
                  <RefreshCw className="size-4" />
                </Button>
              </div>
            </div>
            {stats.isLoading && <Spinner />}
            {stats.isError && <ErrorState title="통계를 불러오지 못했어요" body="잠시 뒤 다시 시도해 주세요." onRetry={() => void stats.refetch()} />}
            {stats.data && <Stats data={stats.data} />}
          </>
        )}
      </Page>
    </>
  );
}
