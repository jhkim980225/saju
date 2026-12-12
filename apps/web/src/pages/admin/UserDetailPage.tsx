/**
 * 회원 상세(/admin/users/:id) — 계정 정보, 질문권 지급, 주문(환불), 질문권 원장, 이용 권한, 저장한 사주(이름·관계만), 누적 이용량.
 * 환불·지급은 기존 관리자 API(POST /admin/orders/:id/refund, /admin/users/:id/credits)를 쓴다.
 * 그로블·인앱결제는 서버가 환불을 받지 않으므로(그로블 판매자 화면·스토어에서 환불) 버튼 대신 안내를 보인다.
 */
import type { AdminOrderRowDto } from '@saju/shared';
import { RELATION_LABEL } from '@saju/shared/profile';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { BottomSheet } from '@/components/BottomSheet';
import { toast } from '@/components/Toast';
import { Button, Card, ErrorState, Field, Spinner, TextInput } from '@/components/ui';
import { qk } from '@/hooks/queries';
import { api } from '@/lib/api';
import { won } from '@/lib/format';
import { AdminTitle, IdText, Stat, StatusBadge, Table, num, when } from './ui';

const LEDGER_REASON: Record<string, string> = { purchase: '구매', consume: '사용', refund: '환불·회수', bonus: '지급', admin: '계정 이동' };

function Info({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-ink-3">{k}</dt>
          <dd className="min-w-0 break-all text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function GrantCredits({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const [amount, setAmount] = useState('1');
  const [memo, setMemo] = useState('');
  const grant = useMutation({
    mutationFn: () => api.adminGrantCredits(userId, Number(amount), memo.trim() || '운영 지급'),
    onSuccess: async (r) => {
      toast(`질문권을 지급했어요. 지금 ${num(r.credits)}회`);
      setMemo('');
      await qc.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (e) => toast(e.message),
  });
  const n = Number(amount);
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        grant.mutate();
      }}
    >
      <div className="w-28">
        <Field label="지급할 수(회)" htmlFor="grant-amount">
          <TextInput id="grant-amount" inputMode="numeric" className="h-11" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 4))} />
        </Field>
      </div>
      <div className="min-w-48 flex-1">
        <Field label="메모(고객에게는 보이지 않아요)" htmlFor="grant-memo">
          <TextInput id="grant-memo" className="h-11" maxLength={100} placeholder="예) 문의 보상" value={memo} onChange={(e) => setMemo(e.target.value)} />
        </Field>
      </div>
      <Button type="submit" size="sm" className="h-11 px-5" loading={grant.isPending} disabled={!(n >= 1 && n <= 1000)}>
        지급
      </Button>
    </form>
  );
}

function RefundSheet({ order, onClose }: { order: AdminOrderRowDto | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const refund = useMutation({
    mutationFn: () => api.adminRefund(order!.id, reason.trim()),
    onSuccess: async () => {
      toast('환불했어요. 지급한 권한과 질문권도 회수했어요.');
      setReason('');
      onClose();
      await qc.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (e) => toast(e.message),
  });
  return (
    <BottomSheet
      open={order !== null}
      onClose={onClose}
      title="주문 환불"
      footer={
        <Button block loading={refund.isPending} disabled={!reason.trim()} onClick={() => refund.mutate()}>
          {order ? `${won(order.amount)} 환불하기` : '환불하기'}
        </Button>
      }
    >
      {order && (
        <div className="space-y-4">
          <Info rows={[['상품', order.name], ['금액', won(order.amount)], ['결제 수단', order.providerLabel], ['주문 번호', <IdText key="o" id={order.id} />]]} />
          <p className="text-xs leading-relaxed text-ink-3">결제사에 취소를 요청하고, 이 주문으로 준 권한과 질문권을 회수해요. 질문권 팩은 남은 유상 질문권 비율만큼만 환불돼요.</p>
          <Field label="환불 사유" htmlFor="refund-reason">
            <TextInput id="refund-reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예) 고객 요청(단순 변심)" />
          </Field>
        </div>
      )}
    </BottomSheet>
  );
}

function refundHint(o: AdminOrderRowDto) {
  if (o.status !== 'paid') return null;
  if (o.provider === 'groble') return <span className="text-xs text-ink-3">그로블 판매자 화면에서 환불</span>;
  if (o.provider.startsWith('iap_')) return <span className="text-xs text-ink-3">스토어에서 환불</span>;
  return 'button';
}

export function AdminUserDetailPage() {
  const { id = '' } = useParams();
  const detail = useQuery({ queryKey: qk.adminUser(id), queryFn: () => api.adminUser(id) });
  const [refunding, setRefunding] = useState<AdminOrderRowDto | null>(null);

  const back = (
    <Link to="/admin/users" className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
      <ArrowLeft className="size-4" aria-hidden />
      회원 목록
    </Link>
  );
  if (detail.isLoading) return <Spinner />;
  if (detail.isError || !detail.data)
    return (
      <>
        {back}
        <ErrorState title="회원 정보를 불러오지 못했어요" body={detail.error?.message} onRetry={() => void detail.refetch()} />
      </>
    );
  const { user: u, orders, ledger, entitlements, profiles, activity } = detail.data;

  return (
    <>
      <div className="mb-3">{back}</div>
      <AdminTitle>{u.email ?? u.nickname}</AdminTitle>
      <div className="-mt-3 mb-5">
        <IdText id={u.id} className="text-sm" />
      </div>

      <div className="grid grid-cols-2 gap-2 a-sm:grid-cols-4">
        <Stat label="질문권" value={`${num(u.credits)}회`} sub={`유상 ${num(u.paidCredits)}회`} />
        <Stat label="결제" value={won(u.paidTotal)} sub={`${num(u.paidOrders)}건(환불 제외)`} />
        <Stat label="저장한 사주" value={`${num(u.profileCount)}개`} />
        <Stat label="누적 이용" value={`상담 ${num(activity.chatAnswers)}회`} sub={`타로 ${num(activity.tarot)} · 리포트 ${num(activity.reports)}`} />
      </div>

      <div className="mt-4 grid gap-4 a-lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-4 text-sm font-semibold">계정</h2>
          <Info
            rows={[
              ['이메일', u.email ?? '-'],
              ['닉네임', u.nickname],
              ['가입 방식', u.providerLabel],
              ['연결한 로그인', u.linkedProviders.length ? u.linkedProviders.map((l) => l.label).join(', ') : '-'],
              ['상태', u.deletedAt ? <span className="text-danger">탈퇴 ({when(u.deletedAt)})</span> : u.role === 'admin' ? '관리자' : u.registeredAt ? '회원' : '게스트'],
              ['처음 방문', when(u.createdAt)],
              ['회원 가입', when(u.registeredAt)],
              ['이메일 인증', when(u.emailVerifiedAt)],
              ['마케팅 동의', u.marketingConsent ? '동의' : '안 함'],
              ['앱 알림', u.pushEnabled ? '켬' : '끔'],
              ['최근 변경', when(u.updatedAt)],
            ]}
          />
        </Card>
        <Card className="p-5">
          <h2 className="mb-4 text-sm font-semibold">무상 질문권 지급</h2>
          {u.deletedAt ? <p className="text-sm text-ink-3">탈퇴한 회원에게는 지급할 수 없어요.</p> : <GrantCredits userId={u.id} />}
          <h2 className="mb-2 mt-6 text-sm font-semibold">저장한 사주</h2>
          <Table
            head={['이름', '관계', '대표', '저장']}
            align={['l', 'l', 'l', 'l']}
            empty="저장한 사주가 없어요."
            rows={profiles.map((p) => [p.name, RELATION_LABEL[p.relation as keyof typeof RELATION_LABEL] ?? p.relation, p.isPrimary ? '대표' : '', when(p.createdAt)])}
          />
        </Card>
      </div>

      <Card className="mt-4 p-5">
        <h2 className="mb-2 text-sm font-semibold">주문 ({num(orders.length)})</h2>
        <Table
          head={['주문 시각', '상품', '금액', '상태', '결제 수단', '결제 시각', '주문 번호', '']}
          align={['l', 'l', 'r', 'l', 'l', 'l', 'l', 'r']}
          empty="주문이 없어요."
          rows={orders.map((o) => {
            const hint = refundHint(o);
            return [
              when(o.createdAt),
              o.name,
              won(o.amount),
              <StatusBadge key="s" status={o.status} refundRequested={o.refundRequestedAt !== null} />,
              o.providerLabel,
              when(o.paidAt),
              <IdText key="o" id={o.id} />,
              hint === 'button' ? (
                <Button key="r" size="sm" variant="ghost" onClick={() => setRefunding(o)}>
                  환불
                </Button>
              ) : (
                (hint ?? '')
              ),
            ];
          })}
        />
      </Card>

      <div className="mt-4 grid gap-4 a-lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-2 text-sm font-semibold">질문권 원장 (최근 100건)</h2>
          <Table
            head={['시각', '변동', '사유', '구분', '잔액', '메모']}
            align={['l', 'r', 'l', 'l', 'r', 'l']}
            empty="질문권 변동이 없어요."
            rows={ledger.map((l) => [
              when(l.createdAt),
              <span key="d" className={l.delta > 0 ? 'text-success' : 'text-danger'}>
                {l.delta > 0 ? `+${num(l.delta)}` : num(l.delta)}
              </span>,
              LEDGER_REASON[l.reason] ?? l.reason,
              l.source === 'paid' ? '유상' : '무상',
              num(l.balanceAfter),
              l.memo ?? '',
            ])}
          />
        </Card>
        <Card className="p-5">
          <h2 className="mb-2 text-sm font-semibold">이용 권한</h2>
          <Table
            head={['권한', '받은 시각', '만료', '주문 번호']}
            align={['l', 'l', 'l', 'l']}
            empty="받은 권한이 없어요."
            rows={entitlements.map((e) => [<span key="k" className="font-mono text-xs">{e.key}</span>, when(e.createdAt), e.expiresAt ? when(e.expiresAt) : '없음', e.orderId ? <IdText key="o" id={e.orderId} /> : '-'])}
          />
        </Card>
      </div>

      <RefundSheet order={refunding} onClose={() => setRefunding(null)} />
    </>
  );
}
