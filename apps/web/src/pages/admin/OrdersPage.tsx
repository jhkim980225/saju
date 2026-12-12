/**
 * 주문 목록(/admin/orders) — 상태(환불 요청 포함)로 거르고 주문 번호·회원 ID·이메일로 찾는다. 회원을 누르면 회원 상세로 간다.
 */
import { ADMIN_ORDER_STATUSES, type AdminOrderStatusFilter } from '@saju/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { Card, Chip, ErrorState, Spinner } from '@/components/ui';
import { qk } from '@/hooks/queries';
import { api } from '@/lib/api';
import { won } from '@/lib/format';
import { AdminTitle, IdText, Pager, SearchBox, StatusBadge, Table, when } from './ui';

const FILTER_LABEL: Record<AdminOrderStatusFilter, string> = {
  all: '전체',
  paid: '결제 완료',
  refund_requested: '환불 요청',
  pending: '결제 대기',
  failed: '실패',
  canceled: '취소',
  refunded: '환불',
};
const FILTERS: AdminOrderStatusFilter[] = ['all', 'paid', 'refund_requested', 'pending', 'failed', 'canceled', 'refunded'];

export function AdminOrdersPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const status = (ADMIN_ORDER_STATUSES as readonly string[]).includes(params.get('status') ?? '') ? (params.get('status') as AdminOrderStatusFilter) : 'all';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const query = { q: q || undefined, status, page };
  const list = useQuery({ queryKey: qk.adminOrders(query), queryFn: () => api.adminOrders(query), placeholderData: keepPreviousData });
  const go = (next: { q?: string; status?: AdminOrderStatusFilter; page?: number }) => {
    const v = { q, status, page: 1, ...next };
    setParams({ ...(v.q ? { q: v.q } : {}), ...(v.status !== 'all' ? { status: v.status } : {}), ...(v.page > 1 ? { page: String(v.page) } : {}) });
  };

  return (
    <>
      <AdminTitle>주문</AdminTitle>
      <Card className="p-4 a-lg:p-5">
        <div className="flex flex-col gap-3 a-lg:flex-row a-lg:items-center a-lg:justify-between">
          <div className="flex flex-wrap gap-2" role="group" aria-label="주문 상태">
            {FILTERS.map((f) => (
              <Chip key={f} active={f === status} onClick={() => go({ status: f })}>
                {FILTER_LABEL[f]}
              </Chip>
            ))}
          </div>
          <div className="a-lg:w-96">
            <SearchBox key={q} initial={q} placeholder="주문 번호, 회원 ID, 이메일" onSearch={(v) => go({ q: v })} />
          </div>
        </div>
        <div className="mt-4">
          {list.isLoading && <Spinner />}
          {list.isError && <ErrorState title="주문 목록을 불러오지 못했어요" body={list.error.message} onRetry={() => void list.refetch()} />}
          {list.data && (
            <>
              <Table
                head={['주문 시각', '상품', '금액', '상태', '결제 수단', '회원', '결제 시각', '주문 번호']}
                align={['l', 'l', 'r', 'l', 'l', 'l', 'l', 'l']}
                empty="찾는 주문이 없어요."
                rows={list.data.items.map((o) => [
                  when(o.createdAt),
                  o.name,
                  won(o.amount),
                  <StatusBadge key="s" status={o.status} refundRequested={o.refundRequestedAt !== null} />,
                  o.providerLabel,
                  <Link key="u" to={`/admin/users/${o.userId}`} className="text-ink underline-offset-2 hover:underline">
                    {o.userEmail ?? o.userNickname ?? o.userId.slice(0, 13)}
                  </Link>,
                  when(o.paidAt),
                  <IdText key="o" id={o.id} />,
                ])}
              />
              <Pager page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={(p) => go({ page: p })} />
            </>
          )}
        </div>
      </Card>
    </>
  );
}
