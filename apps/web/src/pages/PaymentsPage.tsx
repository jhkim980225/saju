import { REFUND_REASON_LABEL, REFUND_UNOPENED_DAYS, type OrderDto, type RefundReason } from '@saju/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { Page } from '@/components/AppShell';
import { BottomSheet } from '@/components/BottomSheet';
import { toast } from '@/components/Toast';
import { Badge, Button, Card, EmptyState, IconButton, PageHeader, Spinner, cx } from '@/components/ui';
import { qk, useConfig, useWallet } from '@/hooks/queries';
import { BUSINESS } from '@/lib/legal';
import { api, friendlyMessage } from '@/lib/api';
import { t } from '@/lib/copy';
import { formatDateKo, won } from '@/lib/format';
import { IS_TOSS } from '@/lib/platform';
import { useGoBack } from '@/hooks/useGoBack';

const STATUS_LABEL = { pending: '결제 대기', paid: '결제 완료', failed: '실패', canceled: '취소', refunded: '환불' } as const;
const REASON_LABEL: Record<string, string> = { purchase: '구매', consume: '사용', refund: '환불', bonus: '지급', admin: '운영' };

/** 결제 내역에서 환불을 요청할 수 있는 주문 — 서버가 정한 사유가 하나라도 있을 때(열어 보지 않음·두 번 결제). 토스 미니앱은 토스에서 환불한다 */
const canRequestRefund = (o: OrderDto) => !IS_TOSS && o.refundReasons.length > 0;

/** 환불 요청 창 — 사유를 고르면 운영자에게 알림이 가고, 실제 환불은 운영자가 결제사에서 한다 */
function RefundRequestSheet({ order, supportEmail, onClose }: { order: OrderDto | null; supportEmail: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState<RefundReason | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: () => api.requestRefund(order!.id, reason!),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.orders });
      toast('환불 요청을 보냈어요');
      close();
    },
    onError: (e) => setError(friendlyMessage(e, '환불 요청을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.')),
  });
  const close = () => {
    setReason(null);
    setError(null);
    onClose();
  };
  return (
    <BottomSheet open={order !== null} onClose={close} title="환불 요청">
      {order && (
        <>
          <div className="rounded-xl bg-subtle px-4 py-3">
            <p className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">{order.orderName}</span>
              <span className="tabular shrink-0 font-semibold">{won(order.amount)}</span>
            </p>
            <p className="mt-1 text-sm text-ink-3">
              {formatDateKo(order.paidAt ?? order.createdAt)} 결제 · 주문번호 {order.id}
            </p>
          </div>
          <fieldset className="mt-5">
            <legend className="text-sm font-semibold">환불을 요청하는 이유</legend>
            <div className="mt-2 space-y-2">
              {order.refundReasons.map((r) => (
                <label
                  key={r}
                  className={cx('flex items-center gap-3 rounded-xl border px-4 py-3 text-[15px] transition-colors', reason === r ? 'border-gold bg-subtle' : 'border-line hover:bg-subtle')}
                >
                  <input type="radio" name="refund-reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="size-4 accent-[var(--gold)]" />
                  {REFUND_REASON_LABEL[r]}
                </label>
              ))}
            </div>
          </fieldset>
          <p className="mt-4 text-xs leading-relaxed text-ink-3">
            요청을 확인한 뒤 결제한 수단으로 환불해 드리고, 환불이 끝나면 이 화면에 '환불'로 표시돼요. 환불 요청은 구매한 지 {REFUND_UNOPENED_DAYS}일이 지나지 않았고 아직 열어 보지 않은 상품, 쓰지 않은 질문권, 실수로 두 번 결제한 상품만 할 수 있어요(이용약관 제5조).
          </p>
          {error && (
            <p role="alert" className="mt-3 text-sm text-danger">
              {error}
            </p>
          )}
          <Button block className="mt-5" disabled={reason === null} loading={send.isPending} onClick={() => send.mutate()}>
            환불 요청하기
          </Button>
        </>
      )}
    </BottomSheet>
  );
}

export function PaymentsPage() {
  const navigate = useNavigate();
  const goBack = useGoBack('/my');
  const orders = useQuery({ queryKey: qk.orders, queryFn: api.orders });
  const [refunding, setRefunding] = useState<OrderDto | null>(null);
  const wallet = useWallet();
  const config = useConfig();
  // 문의처: 서버 설정(SUPPORT_EMAIL)이 우선, 없으면 약관에 적은 사업자 이메일(VITE_BIZ_EMAIL)
  const supportEmail = config.data?.supportEmail || BUSINESS.EMAIL || null;
  const visible = (orders.data ?? []).filter((o) => o.status !== 'pending');
  const hasWallet = !IS_TOSS && Boolean(wallet.data);
  return (
    <div className="min-h-page">
      <PageHeader
        left={
          <IconButton label={t('common.back')} onClick={goBack}>
            <ArrowLeft className="size-6" />
          </IconButton>
        }
        title={t('my.payments')}
        width="wide"
      />
      {/* PC: 왼쪽 8칸 결제 목록(두 줄에 걸침) + 오른쪽 4칸 질문권·환불 안내. DOM 순서는 모바일 그대로 */}
      <Page width="wide" className="space-y-4 pb-10 lg:grid lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:items-start lg:gap-6 lg:space-y-0">
        {/* 토스 미니앱 첫 버전에는 질문권(AI 상담)이 없다 */}
        {hasWallet && wallet.data && (
          <Card className="lg:col-span-4 lg:col-start-9 lg:row-start-1 lg:p-7">
            <p className="text-sm text-ink-3">AI 상담 질문권</p>
            <p className="tabular mt-1 text-3xl font-bold lg:text-4xl">{wallet.data.credits}회</p>
            <p className="mt-1 text-xs text-ink-3">
              구매 {wallet.data.paidCredits}회 · 무료로 받은 {wallet.data.freeCredits}회. 무료로 받은 질문권부터 쓰며, 유효기간은 없어요.
            </p>
            {wallet.data.ledger.length > 0 && (
              <ul className="mt-4 divide-y divide-line text-sm">
                {wallet.data.ledger.slice(0, 20).map((l) => (
                  <li key={l.id} className="flex justify-between py-2.5">
                    <span>
                      {REASON_LABEL[l.reason] ?? l.reason} · {l.memo}
                    </span>
                    <span className={`tabular font-semibold ${l.delta > 0 ? 'text-success' : 'text-ink-2'}`}>{l.delta > 0 ? `+${l.delta}` : l.delta}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
        {(orders.isLoading || orders.data) && (
          <div className="lg:col-span-8 lg:col-start-1 lg:row-span-2 lg:row-start-1">
            {orders.isLoading && <Spinner />}
            {orders.data && visible.length === 0 && (
              <div className="lg:rounded-3xl lg:border lg:border-line lg:bg-surface">
                <EmptyState title={t('empty.payments.title')} body={t('empty.payments.body')} action={IS_TOSS ? <Button onClick={() => navigate('/store')}>리포트 둘러보기</Button> : undefined} />
                {/* PC 전용 — 빈 화면 대신 다음 행동(상점)으로 */}
                {!IS_TOSS && (
                  <div className="hidden lg:-mt-8 lg:flex lg:justify-center lg:pb-12">
                    <Button onClick={() => navigate('/store')}>이용권 · 리포트 구매</Button>
                  </div>
                )}
              </div>
            )}
            {visible.length > 0 && (
              <Card className="p-0">
                <ul className="divide-y divide-line">
                  {visible.map((o) => (
                    // PC: 상품·주문번호 | 결제일·금액·수단 | 상태 — 넓은 목록
                    <li key={o.id} className="px-5 py-4 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_6rem] lg:items-center lg:gap-x-8 lg:px-7 lg:py-5">
                      <div className="flex items-center justify-between lg:contents">
                        <p className="font-medium lg:col-start-1 lg:row-start-1 lg:text-[17px]">{o.orderName}</p>
                        <span className="flex lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:justify-self-end">
                          <Badge tone={o.status === 'paid' && !o.refundRequestedAt ? 'success' : 'default'}>{o.status === 'paid' && o.refundRequestedAt ? '환불 요청됨' : STATUS_LABEL[o.status]}</Badge>
                        </span>
                      </div>
                      <p className="tabular mt-1 text-sm text-ink-3 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:text-[15px] lg:text-ink-2">
                        {/* 결제 대행사 이름(그로블 등)은 구매자에게 의미가 없어 보여 주지 않는다 */}
                        {formatDateKo(o.paidAt ?? o.createdAt)} · {won(o.amount)}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-ink-3 lg:col-start-1 lg:row-start-2 lg:mt-1">
                        주문번호 {o.id}
                        {canRequestRefund(o) && !o.refundRequestedAt && (
                          <button type="button" className="font-semibold text-ink-2 underline underline-offset-2 hover:text-gold" onClick={() => setRefunding(o)}>
                            환불 요청
                          </button>
                        )}
                      </p>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        )}
        {IS_TOSS ? (
          // 토스 미니앱: 환불은 토스 앱(Android)·Apple(iPhone)에서 요청한다 — 절차는 약관에 적어 둔다
          <p className={cx('text-xs leading-relaxed text-ink-3 lg:col-span-4 lg:col-start-9 lg:px-1 lg:text-[13px]', hasWallet ? 'lg:row-start-2' : 'lg:row-start-1')}>
            리포트를 열어 본 뒤에는 청약 철회가 제한될 수 있어요. 환불은 토스 앱의 결제 내역에서 요청할 수 있고, iPhone에서는 Apple 고객지원에서 요청해요. 자세한 절차는{' '}
            <Link to="/legal/terms" className="underline">
              이용약관
            </Link>
            에서 볼 수 있어요.
          </p>
        ) : (
          <p className={cx('text-xs leading-relaxed text-ink-3 lg:col-span-4 lg:col-start-9 lg:px-1 lg:text-[13px]', hasWallet ? 'lg:row-start-2' : 'lg:row-start-1')}>
            아직 열어 보지 않은 상품(구매 {REFUND_UNOPENED_DAYS}일 안), 쓰지 않은 질문권, 실수로 두 번 결제한 상품은 '환불 요청'으로 환불을 요청할 수 있어요. 열어 본 디지털 콘텐츠는 청약철회가 제한돼요. 결제했는데 열리지 않거나 내용이 안내와 다르면{' '}
            {supportEmail ? (
              <a href={`mailto:${supportEmail}`} className="underline">
                {supportEmail}
              </a>
            ) : (
              '고객센터'
            )}
            로 알려 주세요. 자세한 기준은{' '}
            <Link to="/legal/terms" className="underline">
              이용약관
            </Link>{' '}
            제5·6조에 있어요.
          </p>
        )}
      </Page>
      <RefundRequestSheet order={refunding} supportEmail={supportEmail} onClose={() => setRefunding(null)} />
    </div>
  );
}
