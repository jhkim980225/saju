/**
 * 운영 상태(/admin/ops) — 예약 실행 기록, 결제 웹훅 수신, 확인 대기 결제·로그인 잠금, 날짜별 서버 오류·AI 호출.
 * 서버 GET /admin/ops 가 관리자인지 다시 확인한다. 결제자 정보는 응답에 없다.
 * 화면 배치·문구는 관리자 설계 아티팩트의 운영 상태 보드(Ops)와 맞춘다 — 같은 크론에서 이어 도는 작업(하루 요약·집계 정리, 결제 확인 지연·묶음 알림 정리)은 한 줄로 묶는다
 */
import { ADMIN_STATS_DAYS, type AdminCronJobDto, type AdminOpsDailyDto, type AdminOpsDto, type AdminStatsDays, type AdminWebhookEventDto, type CronJobName } from '@saju/shared';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Badge, Button, Card, ErrorState, Segmented, Spinner, cx } from '@/components/ui';
import { qk } from '@/hooks/queries';
import { api } from '@/lib/api';
import { won } from '@/lib/format';
import { AdminTitle, Stat, Table, num, when } from './ui';

const md = (date: string) => date.slice(5);
const hhmm = (t: number) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
const duration = (ms: number | null) => (ms === null ? '-' : ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}초`);
const sumOf = (rows: AdminOpsDailyDto[], value: (r: AdminOpsDailyDto) => number) => rows.reduce((s, r) => s + value(r), 0);

/** 결과 칸 색 — 초록 정상 · 회색 꺼짐(기록 없음 포함) · 빨강 실패나 지연 */
const CRON_STATUS: Record<AdminCronJobDto['status'], { label: string; tone: string }> = {
  ok: { label: '정상', tone: 'bg-success/10 text-success' },
  failed: { label: '실패', tone: 'bg-danger/10 text-danger' },
  delayed: { label: '지연', tone: 'bg-danger/10 text-danger' },
  off: { label: '꺼짐', tone: 'bg-subtle text-ink-3' },
  never: { label: '기록 없음', tone: 'bg-subtle text-ink-3' },
};
/** 여러 작업을 묶은 줄의 결과 — 가장 나쁜 것 */
const SEVERITY: AdminCronJobDto['status'][] = ['failed', 'delayed', 'never', 'ok', 'off'];

/** 표의 줄 — 같은 크론에서 차례로 도는 작업은 한 줄로 묶는다. 순서는 설계 보드와 같다 */
const CRON_ROWS: { label: string; jobs: CronJobName[]; schedule?: (jobs: AdminCronJobDto[]) => string }[] = [
  { label: '매일 저녁 질문권', jobs: ['매일 저녁 질문권'] },
  { label: '운영 하루 요약 · 집계 정리', jobs: ['운영 하루 요약', '운영 집계 정리'] },
  { label: '오늘의 운세 푸시', jobs: ['오늘의 운세 푸시'] },
  { label: '결제 확인 지연 · 묶음 알림 정리', jobs: ['결제 확인 지연', '묶음 알림 정리'] },
  // 토스 결제(미니앱)는 보류 중이라 꺼져 있으면 그렇게 적는다
  { label: '토스 환불 확인', jobs: ['토스 환불 확인'], schedule: ([j]) => (j?.enabled ? '매일 08:00 KST' : '매일 08:00 KST(토스 보류)') },
];

interface CronRow {
  label: string;
  schedule: string;
  lastStartedAt: number | null;
  durationMs: number | null;
  status: AdminCronJobDto['status'];
  error: string | null;
  failures: number;
}

/** 묶은 줄 — 마지막 실행은 가장 오래된 것(하나라도 늦으면 보이게), 소요는 합, 결과는 가장 나쁜 것 */
function cronRows(jobs: AdminCronJobDto[]): CronRow[] {
  return CRON_ROWS.map((row) => {
    const list = row.jobs.map((n) => jobs.find((j) => j.name === n)).filter((j): j is AdminCronJobDto => Boolean(j));
    const starts = list.map((j) => j.lastStartedAt);
    const durations = list.map((j) => j.lastDurationMs).filter((d): d is number => d !== null);
    const status = SEVERITY.find((st) => list.some((j) => j.status === st)) ?? 'never';
    return {
      label: row.label,
      schedule: row.schedule?.(list) ?? list[0]?.schedule ?? '-',
      lastStartedAt: starts.includes(null) ? null : Math.min(...(starts as number[])),
      durationMs: durations.length > 0 ? durations.reduce((a, b) => a + b, 0) : null,
      status,
      error: list.find((j) => j.status === 'failed')?.lastError ?? null,
      failures: list.reduce((a, j) => a + j.failures, 0),
    };
  });
}

function CronStatus({ row, days }: { row: CronRow; days: number }) {
  const s = CRON_STATUS[row.status];
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <span className={cx('rounded-full px-2 py-0.5 text-xs font-medium', s.tone)}>{s.label}</span>
      {row.status === 'failed' && row.error && (
        <span className="max-w-xs truncate text-xs text-ink-3" title={row.error}>
          {row.error}
        </span>
      )}
      {row.status !== 'failed' && row.failures > 0 && <span className="text-xs text-danger">{`${days}일 동안 실패 ${num(row.failures)}번`}</span>}
    </span>
  );
}

/** 결제사가 보내는 이벤트 종류 — 모르는 종류는 받은 글 그대로 보인다 */
const WEBHOOK_TYPE_LABEL: Record<string, string> = {
  'payment.completed': '결제 완료',
  'payment.refunded': '결제 취소(환불)',
  'payment.cancel_requested': '취소 요청',
  PAYMENT_STATUS_CHANGED: '결제 상태 변경',
  DEPOSIT_CALLBACK: '가상계좌 입금',
  'Transaction.Paid': '결제 완료',
  'Transaction.Cancelled': '결제 취소',
  DUPLICATE_PAYMENT: '중복 결제',
  MOCK: '테스트 결제',
};

const WEBHOOK_RESULT: Record<AdminWebhookEventDto['result'], { label: string; tone: string }> = {
  processed: { label: '처리함', tone: 'bg-success/10 text-success' },
  duplicate: { label: '중복', tone: 'bg-subtle text-ink-3' },
  pending_target: { label: '대상 미정', tone: 'bg-gold/15 text-gold' },
  refund_needed: { label: '환불 필요', tone: 'bg-danger/10 text-danger' },
  unprocessed: { label: '처리 안 됨', tone: 'bg-danger/10 text-danger' },
};

function WebhookOrder({ w }: { w: AdminWebhookEventDto }) {
  if (!w.orderId) return <span className="text-xs text-ink-3">주문 없음</span>;
  return (
    <Link to={`/admin/orders?q=${encodeURIComponent(w.orderId)}`} className="text-xs font-semibold text-ink-2 underline-offset-2 hover:underline" title={w.orderId}>
      {w.result === 'pending_target' ? '사주 저장 전 결제' : '주문 화면으로'}
    </Link>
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
          <Stat label="서버 오류" value={`${num(sumOf(d, (r) => r.serverErrors))}건`} sub="처리하지 못한 500 응답 수" />
          <Stat label="AI 호출" value={`${num(aiCalls)}회`} sub={aiFailures > 0 ? `상담·꿈풀이·타로·다듬기 · 실패 ${num(aiFailures)}회` : '상담·꿈풀이·타로·다듬기'} />
          <Stat label="AI 예상 비용" value={won(sumOf(d, (r) => r.aiCostKrw))} sub="원, 어림값" />
          <Stat label="확인 대기 결제" value={`${num(data.pendingPayments)}건`} sub={data.delayedPayments > 0 ? `10분마다 재확인 · 30분 넘김 ${num(data.delayedPayments)}건` : '10분마다 재확인'} />
          <Stat label="로그인 잠금" value={`${num(data.lockedLogins)}개`} sub="실패 누적으로 잠긴 계정" />
        </div>
      </section>

      <Card className="p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">예약 실행</h2>
          <p className="text-xs text-ink-3">결과 칸 색: 초록 정상 · 회색 꺼짐 · 빨강 실패나 지연</p>
        </div>
        <p className="mt-1 text-xs text-ink-3">마지막 실행 시각과 결과예요. 예상 주기보다 오래 실행되지 않은 일(10분 작업은 30분, 하루 작업은 25시간)이 있으면 빨간색으로 표시해요.</p>
        <Table
          head={['일', '주기', '마지막 실행', '소요', '결과']}
          align={['l', 'l', 'l', 'r', 'l']}
          rows={cronRows(data.cronJobs).map((r) => [
            <span key="n" className="font-medium">
              {r.label}
            </span>,
            r.schedule,
            when(r.lastStartedAt),
            duration(r.durationMs),
            <CronStatus key="s" row={r} days={data.days} />,
          ])}
        />
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">결제 웹훅 최근 수신</h2>
        <p className="mt-1 text-xs text-ink-3">
          그로블 결제 알림(중계 포함)과 스토어 알림을 새것부터 30건 보여 줘요. 같은 이벤트를 두 번 받으면 한 번만 처리하고 &lsquo;중복&rsquo;으로 남겨요. 결제 금액과 상품만 보이고 결제자 정보는 보이지 않아요.
        </p>
        <Table
          head={['받은 시각', '종류', '상품', '금액', '처리', '주문']}
          align={['l', 'l', 'l', 'r', 'l', 'l']}
          empty="최근 받은 결제 웹훅이 없어요."
          rows={data.webhooks.map((w, i) => [
            when(w.receivedAt),
            <span key={`t${i}`} className="inline-flex flex-col">
              <span>{WEBHOOK_TYPE_LABEL[w.type] ?? w.type}</span>
              {w.provider !== 'groble' && <span className="text-xs text-ink-3">{w.providerLabel}</span>}
            </span>,
            w.productName ?? '-',
            w.amount === null ? '-' : won(w.amount),
            <span key={`r${i}`} className={cx('rounded-full px-2 py-0.5 text-xs font-medium', WEBHOOK_RESULT[w.result].tone)}>
              {WEBHOOK_RESULT[w.result].label}
            </span>,
            <WebhookOrder key={`o${i}`} w={w} />,
          ])}
        />
        <p className="mt-2 text-xs text-ink-3">대상 미정은 사주를 저장하기 전에 결제해 리포트 대상이 아직 정해지지 않은 주문이에요. 환불 필요는 같은 주문에 결제가 한 번 더 들어왔거나 이미 가진 콘텐츠를 다시 결제해 지급하지 않은 결제예요.</p>
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">날짜별 운영 지표</h2>
        <p className="mt-1 text-xs text-ink-3">대시보드의 날짜별 값 가운데 운영에 쓰는 것만 모았어요.</p>
        <Table
          head={['날짜', '서버 오류', 'AI 호출', 'AI 예상 비용', '상담 답', '꿈풀이', '다듬기']}
          rows={newest.map((r) => [md(r.date), num(r.serverErrors), num(r.aiCalls), won(r.aiCostKrw), num(r.aiByKind.chat), num(r.aiByKind.dream), num(r.aiByKind.report + r.aiByKind.taekil)])}
        />
      </Card>

      <p className="text-xs leading-relaxed text-ink-3">
        날짜는 한국 시간 기준이에요. AI 비용은 토큰 수에 단가와 환율을 곱한 어림값이고, AI 호출에는 타로 이야기도 들어요. 다듬기는 리포트 다듬기와 택일 상세를 합친 수예요. 확인 대기 결제는 결제 확인 화면에서 기다렸지만 아직 결제 알림이 오지 않은 주문이에요.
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
      <p className="-mt-3 mb-4 text-sm text-ink-3">예약 실행, 결제 웹훅, 서버 오류, AI 호출을 한곳에서 봐요. 운영 알림(텔레그램 등)으로 받던 내용을 화면에서도 확인해요.</p>
      <div className="mb-4 w-56">
        <Segmented name="admin-ops-days" value={String(days) as `${AdminStatsDays}`} onChange={(v) => setDays(Number(v) as AdminStatsDays)} options={ADMIN_STATS_DAYS.map((n) => ({ value: String(n) as `${AdminStatsDays}`, label: `${n}일` }))} />
      </div>
      {ops.isLoading && <Spinner />}
      {ops.isError && <ErrorState title="운영 상태를 불러오지 못했어요" body={ops.error.message} onRetry={() => void ops.refetch()} />}
      {ops.data && <Ops data={ops.data} />}
    </>
  );
}
