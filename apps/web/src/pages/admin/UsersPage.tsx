/**
 * 회원 목록(/admin/users) — 회원 ID·이메일·가입 방식·질문권·결제 합계. ID 앞부분·이메일·닉네임으로 찾고, 줄을 누르면 회원 상세로 간다.
 * 검색어·구분·쪽은 주소(?q=&kind=&page=)에 두어 뒤로 가기로 돌아와도 그대로다.
 */
import { ADMIN_USER_KINDS, type AdminUserKind } from '@saju/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { Card, Chip, ErrorState, Spinner } from '@/components/ui';
import { qk } from '@/hooks/queries';
import { api } from '@/lib/api';
import { won } from '@/lib/format';
import { AdminTitle, Pager, SearchBox, Table, num, when } from './ui';

const KIND_LABEL: Record<AdminUserKind, string> = { members: '회원', guests: '게스트', deleted: '탈퇴', all: '전체' };

export function AdminUsersPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const kind = (ADMIN_USER_KINDS as readonly string[]).includes(params.get('kind') ?? '') ? (params.get('kind') as AdminUserKind) : 'members';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const query = { q: q || undefined, kind, page };
  const list = useQuery({ queryKey: qk.adminUsers(query), queryFn: () => api.adminUsers(query), placeholderData: keepPreviousData });
  const go = (next: { q?: string; kind?: AdminUserKind; page?: number }) => {
    const v = { q, kind, page: 1, ...next };
    setParams({ ...(v.q ? { q: v.q } : {}), ...(v.kind !== 'members' ? { kind: v.kind } : {}), ...(v.page > 1 ? { page: String(v.page) } : {}) });
  };

  return (
    <>
      <AdminTitle>회원</AdminTitle>
      <Card className="p-4 a-lg:p-5">
        <div className="flex flex-col gap-3 a-lg:flex-row a-lg:items-center a-lg:justify-between">
          <div className="flex flex-wrap gap-2" role="group" aria-label="회원 구분">
            {ADMIN_USER_KINDS.map((k) => (
              <Chip key={k} active={k === kind} onClick={() => go({ kind: k })}>
                {KIND_LABEL[k]}
              </Chip>
            ))}
          </div>
          <div className="a-lg:w-96">
            <SearchBox key={q} initial={q} placeholder="회원 ID 앞부분, 이메일, 닉네임" onSearch={(v) => go({ q: v })} />
          </div>
        </div>
        <div className="mt-4">
          {list.isLoading && <Spinner />}
          {list.isError && <ErrorState title="회원 목록을 불러오지 못했어요" body={list.error.message} onRetry={() => void list.refetch()} />}
          {list.data && (
            <>
              <Table
                head={['회원 ID', '이메일', '닉네임', '가입 방식', '질문권(유상)', '사주', '결제', '가입·생성', '상태']}
                align={['l', 'l', 'l', 'l', 'r', 'r', 'r', 'l', 'l']}
                empty="찾는 회원이 없어요."
                rows={list.data.items.map((u) => [
                  <Link key="id" to={`/admin/users/${u.id}`} className="font-mono text-xs text-ink underline-offset-2 hover:underline">
                    {u.id}
                  </Link>,
                  u.email ?? <span className="text-ink-3">-</span>,
                  u.nickname,
                  u.providerLabel,
                  `${num(u.credits)} (${num(u.paidCredits)})`,
                  num(u.profileCount),
                  u.paidOrders > 0 ? `${num(u.paidOrders)}건 ${won(u.paidTotal)}` : '-',
                  when(u.registeredAt ?? u.createdAt),
                  u.deletedAt ? <span className="text-danger">탈퇴 {when(u.deletedAt)}</span> : u.role === 'admin' ? <span className="font-semibold text-gold">관리자</span> : u.registeredAt ? '회원' : '게스트',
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
