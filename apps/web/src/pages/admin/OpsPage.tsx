/**
 * 운영 상태(/admin/ops) — 예약 실행 기록, 결제 웹훅 수신, 확인 대기 결제·로그인 잠금, 날짜별 서버 오류·AI 호출.
 * 서버 GET /admin/ops 가 관리자인지 다시 확인한다. 결제자 정보는 응답에 없다
 */
import { ADMIN_STATS_DAYS, type AdminCronJobDto, type AdminOpsDailyDto, type AdminOpsDto, type AdminStatsDays, type AdminWebhookEventDto } from '@saju/shared';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Badge, Button, Card, ErrorState, Segmented, Spinner, cx } from '@/components/ui';
import { qk } from '@/hooks/queries';
import { api } from '@/lib/api';
import { won } from '@/lib/format';
import { AdminTitle, Stat, Table, num, when } from './ui';

const md = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const hhmm = (t: number) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
const duration = (ms: number | null) => (ms === null ? '-' : ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}초`);
const sumOf = (rows: AdminOpsDailyDto[], value: (r: AdminOpsDailyDto) => number) => rows.reduce((s, r) => s + value(r), 0);

const CRON_STATUS: Record<AdminCronJobDto['status'], { label: string; tone: string }> = {
  ok: { label: '정상', tone: 'bg-success/10 text-success' },
  failed: { label: '실패', tone: 'bg-danger/10 text-danger' },
  delayed: { label: '지연', tone: 'bg-danger/10 text-danger' },
  off: { label: '꺼짐', tone: 'bg-subtle text-ink-3' },
  never: { label: '기록 없음', tone: 'bg-subtle text-ink-3' },
};

/** 결제사가 보내는 이벤트 종류 — 모르는 종류는 받은 글 그대로 보인다 */
const WEBHOOK_TYPE_LABEL: Record<string, string> = {
  'payment.completed': '결제 완료',
  'payment.refunded': '환불',
  'payment.cancel_requested': '취소 요청',
  PAYMENT_STATUS_CHANGED: '결제 상태 변경',
  DEPOSIT_CALLBACK: '가상계좌 입금',
  'Transaction.Paid': '결제 완료',
  'Transaction.Cancelled': '결제 취소',
  MOCK: '테스트 결제',
};

function CronStatus({ job }: { job: AdminCronJobDto }) {
  const s = CRON_STATUS[job.status];
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <span className={cx('rounded-full px-2 py-0.5 text-xs font-medium', s.tone)}>{s.label}</span>
      {job.status === 'failed' && job.lastError && <span className="max-w-xs truncate text-xs text-ink-3" title={job.lastError}>{job.lastError}</span>}
    </span>
  );
}

function WebhookResult({ w }: { w: AdminWebhookEventDto }) {
  return w.result === 'processed' ? (
    <span className="rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success">처리함</span>
  ) : (
    <span className="rounded-full bg-danger/10 px-2 py-0.5 text-xs font-medium text-danger">처리 안 됨</span>
  );
}

function Ops({ data }: { data: AdminOpsDto }) {
  const d = data.daily;
  const newest = [...d].reverse();
  const aiCalls = sumOf(d, (r) => r.aiCalls);
  const aiFailures = sumOf(d, (r) => r.aiFailures);
  return (
    <div className="space-y-4">
      <section aria-label={`최근 ${data.days}일 운영 요약`}>
        <h2 className="mb-2 text-sm font-semibold text-ink-2">최근 {data.days}일</h2>
        <div className="grid grid-cols-2 gap-2 a-sm:grid-cols-3 a-lg:grid-cols-5">
          <Stat label="서버 오류" value={`${num(sumOf(d, (r) => r.serverErrors))}건`} sub="처리하지 못한 500 응답" />
          <Stat label="AI 호출" value={`${num(aiCalls)}회`} sub={aiFailures > 0 ? `실패 ${num(aiFailures)}회` : '상담·꿈풀이·타로·다듬기'} />
          <Stat label="AI 예상 비용" value={won(sumOf(d, (r) => r.aiCostKrw))} sub="토큰×단가×환율 어림값" />
          <Stat label="확인 대기 결제" value={`${num(data.pendingPayments)}건`} sub={`30분 넘김 ${num(data.delayedPayments)}건`} />
          <Stat label="로그인 잠금" value={`${num(data.lockedLogins)}개`} sub="지금 잠긴 이메일" />
        </div>
      </section>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">예약 실행 결과</h2>
        <p className="mt-1 text-xs text-ink-3">일마다 마지막 실행 시각과 결과예요. 예상 주기보다 오래 실행되지 않았으면 지연으로 표시해요(10분 작업은 30분, 하루 작업은 25시간).</p>
        <Table
          head={['일', '주기', '마지막 실행', '소요', '결과', `${data.days}일 실행`, `${data.days}일 실패`]}
          align={['l', 'l', 'l', 'r', 'l', 'r', 'r']}
          rows={data.cronJobs.map((j) => [
            <span key="n" className="font-medium">{j.name}</span>,
            j.schedule,
            when(j.lastStartedAt),
            duration(j.lastDurationMs),
            <CronStatus key="s" job={j} />,
            num(j.runs),
            j.failures > 0 ? <span key="f" className="font-semibold text-danger">{num(j.failures)}</span> : '0',
          ])}
        />
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">결제 웹훅 최근 수신</h2>
        <p className="mt-1 text-xs text-ink-3">결제사·스토어가 보낸 결제 알림을 새것부터 30건 보여 줘요. 같은 알림을 다시 받으면 한 번만 처리해요. 결제자 정보는 보이지 않아요.</p>
        <Table
          head={['받은 시각', '결제사', '종류', '상품', '금액', '처리', '주문']}
          align={['l', 'l', 'l', 'l', 'r', 'l', 'l']}
          empty="최근 받은 결제 웹훅이 없어요."
          rows={data.webhooks.map((w, i) => [
            when(w.receivedAt),
            w.providerLabel,
            WEBHOOK_TYPE_LABEL[w.type] ?? w.type,
            w.productName ?? '-',
            w.amount === null ? '-' : won(w.amount),
            <WebhookResult key={`r${i}`} w={w} />,
            w.orderId ? (
              <Link key={`o${i}`} to={`/admin/orders?q=${encodeURIComponent(w.orderId)}`} className="font-mono text-xs text-ink-2 underline-offset-2 hover:underline">
                {w.orderId}
              </Link>
            ) : (
              <span key={`o${i}`} className="text-xs text-ink-3">주문 없음</span>
            ),
          ])}
        />
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">날짜별 운영 지표</h2>
        <Table
          head={['날짜', '서버 오류', 'AI 호출', 'AI 실패', 'AI 예상 비용', '상담', '꿈풀이', '타로', '다듬기']}
          rows={newest.map((r) => [
            md(r.date),
            num(r.serverErrors),
            num(r.aiCalls),
            num(r.aiFailures),
            won(r.aiCostKrw),
            num(r.aiByKind.chat),
            num(r.aiByKind.dream),
            num(r.aiByKind.tarot),
            num(r.aiByKind.report + r.aiByKind.taekil),
          ])}
        />
      </Card>

      <p className="text-xs leading-relaxed text-ink-3">
        날짜는 한국 시간 기준이에요. AI 비용은 토큰 수에 단가와 환율을 곱한 어림값이고, 다듬기는 리포트 다듬기와 택일 상세를 합친 수예요. 확인 대기 결제는 결제 확인 화면에서 기다렸지만 아직 결제 알림이 오지 않은 주문이에요.
      </p>
    </div>
  );
}

export function AdminOpsPage() {
  const [days, setDays] = useState<AdminStatsDays>(7);
  const ops = useQuery({ queryKey: qk.adminOps(days), queryFn: () => api.adminOps(days), staleTime: 30_000 });
  return (
    <>
      <AdminTitle
        right={
          <div className="flex items-center gap-2 text-xs text-ink-3">
            {ops.data && <Badge>{hhmm(ops.data.generatedAt)} 기준</Badge>}
            <Button size="sm" variant="ghost" onClick={() => void ops.refetch()} loading={ops.isFetching} aria-label="새로 고침">
              <RefreshCw className="size-4" />
            </Button>
          </div>
        }
      >
        운영 상태
      </AdminTitle>
      <p className="-mt-3 mb-4 text-sm text-ink-3">예약 실행, 결제 웹훅, 서버 오류, AI 호출을 한곳에서 봐요. 운영 알림으로 받던 내용을 화면에서도 확인할 수 있어요.</p>
      <div className="mb-4 w-56">
        <Segmented name="admin-ops-days" value={String(days) as `${AdminStatsDays}`} onChange={(v) => setDays(Number(v) as AdminStatsDays)} options={ADMIN_STATS_DAYS.map((n) => ({ value: String(n) as `${AdminStatsDays}`, label: `${n}일` }))} />
      </div>
      {ops.isLoading && <Spinner />}
      {ops.isError && <ErrorState title="운영 상태를 불러오지 못했어요" body={ops.error.message} onRetry={() => void ops.refetch()} />}
      {ops.data && <Ops data={ops.data} />}
    </>
  );
}
