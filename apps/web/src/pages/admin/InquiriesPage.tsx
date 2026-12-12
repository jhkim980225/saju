/**
 * 문의 목록(/admin/inquiries)·문의 상세(/admin/inquiries/:id) — 유형·상태로 거르고 회원 ID·이메일로 찾는다.
 * 상세에서 본문·관련 주문을 보고 답변을 쓰거나 상태를 바꾼다(답변을 쓰면 답변 완료). 문서: docs/features/support.md
 */
import {
  ADMIN_INQUIRY_STATUS_FILTERS,
  ADMIN_INQUIRY_TYPE_FILTERS,
  INQUIRY_ANSWER_MAX,
  INQUIRY_STATUSES,
  INQUIRY_STATUS_LABEL,
  INQUIRY_TYPE_LABEL,
  type AdminInquiryDetailDto,
  type AdminInquiryStatusFilter,
  type AdminInquiryTypeFilter,
  type InquiryStatus,
} from '@saju/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { toast } from '@/components/Toast';
import { Button, Card, Chip, ErrorState, Spinner, cx } from '@/components/ui';
import { qk } from '@/hooks/queries';
import { ApiError, api } from '@/lib/api';
import { won } from '@/lib/format';
import { AdminTitle, IdText, Pager, SearchBox, StatusBadge, Table, when } from './ui';

const TYPE_FILTER_LABEL: Record<AdminInquiryTypeFilter, string> = { all: '전체 유형', ...INQUIRY_TYPE_LABEL };
const STATUS_FILTER_LABEL: Record<AdminInquiryStatusFilter, string> = { all: '전체 상태', ...INQUIRY_STATUS_LABEL };

export function InquiryStatusBadge({ status }: { status: InquiryStatus }) {
  const tone = status === 'open' ? 'bg-gold/15 text-gold' : status === 'answered' ? 'bg-success/10 text-success' : 'bg-subtle text-ink-3';
  return <span className={cx('rounded-full px-2 py-0.5 text-xs font-medium', tone)}>{INQUIRY_STATUS_LABEL[status]}</span>;
}

const userLabel = (r: { userEmail: string | null; userNickname: string | null; userProvider: string | null; userId: string }) =>
  r.userEmail ?? (r.userProvider === 'guest' ? `게스트 ${r.userId.slice(0, 13)}` : (r.userNickname ?? r.userId.slice(0, 13)));

export function AdminInquiriesPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const type = (ADMIN_INQUIRY_TYPE_FILTERS as readonly string[]).includes(params.get('type') ?? '') ? (params.get('type') as AdminInquiryTypeFilter) : 'all';
  const status = (ADMIN_INQUIRY_STATUS_FILTERS as readonly string[]).includes(params.get('status') ?? '') ? (params.get('status') as AdminInquiryStatusFilter) : 'all';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const query = { q: q || undefined, type, status, page };
  const list = useQuery({ queryKey: qk.adminInquiries(query), queryFn: () => api.adminInquiries(query), placeholderData: keepPreviousData });
  const go = (next: { q?: string; type?: AdminInquiryTypeFilter; status?: AdminInquiryStatusFilter; page?: number }) => {
    const v = { q, type, status, page: 1, ...next };
    setParams({
      ...(v.q ? { q: v.q } : {}),
      ...(v.type !== 'all' ? { type: v.type } : {}),
      ...(v.status !== 'all' ? { status: v.status } : {}),
      ...(v.page > 1 ? { page: String(v.page) } : {}),
    });
  };

  return (
    <>
      <AdminTitle right={list.data ? <span className="text-sm text-ink-3">답변 대기 {list.data.openCount.toLocaleString('ko-KR')}건</span> : undefined}>문의</AdminTitle>
      <Card className="p-4 a-lg:p-5">
        <div className="flex flex-col gap-3 a-xl:flex-row a-xl:items-center a-xl:justify-between">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2" role="group" aria-label="문의 유형">
              {ADMIN_INQUIRY_TYPE_FILTERS.map((f) => (
                <Chip key={f} active={f === type} onClick={() => go({ type: f })}>
                  {TYPE_FILTER_LABEL[f]}
                </Chip>
              ))}
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="처리 상태">
              {ADMIN_INQUIRY_STATUS_FILTERS.map((f) => (
                <Chip key={f} active={f === status} onClick={() => go({ status: f })}>
                  {STATUS_FILTER_LABEL[f]}
                </Chip>
              ))}
            </div>
          </div>
          <div className="a-xl:w-96">
            <SearchBox key={q} initial={q} placeholder="회원 ID, 이메일" onSearch={(v) => go({ q: v })} />
          </div>
        </div>
        <div className="mt-4">
          {list.isLoading && <Spinner />}
          {list.isError && <ErrorState title="문의 목록을 불러오지 못했어요" body={list.error.message} onRetry={() => void list.refetch()} />}
          {list.data && (
            <>
              <Table
                head={['받은 시각', '유형', '상태', '내용', '회원', '답변 시각']}
                align={['l', 'l', 'l', 'l', 'l', 'l']}
                empty="찾는 문의가 없어요."
                rows={list.data.items.map((i) => [
                  when(i.createdAt),
                  INQUIRY_TYPE_LABEL[i.type],
                  <InquiryStatusBadge key="s" status={i.status} />,
                  <Link key="b" to={`/admin/inquiries/${i.id}`} className="inline-block max-w-[28rem] truncate align-bottom text-ink underline-offset-2 hover:underline">
                    {i.preview}
                    {i.hasOrder && <span className="ml-1 text-xs text-ink-3">(주문 있음)</span>}
                  </Link>,
                  <Link key="u" to={`/admin/users/${i.userId}`} className="text-ink underline-offset-2 hover:underline">
                    {userLabel(i)}
                  </Link>,
                  when(i.answeredAt),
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

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3 py-2 text-sm">
      <dt className="text-ink-3">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function AnswerForm({ inquiry }: { inquiry: AdminInquiryDetailDto }) {
  const qc = useQueryClient();
  const [answer, setAnswer] = useState(inquiry.answer ?? '');
  const [status, setStatus] = useState<InquiryStatus>(inquiry.answer ? inquiry.status : 'answered');
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (dto: { answer?: string; status?: InquiryStatus }) => api.adminUpdateInquiry(inquiry.id, dto),
    onSuccess: (updated) => {
      qc.setQueryData(qk.adminInquiry(inquiry.id), updated);
      void qc.invalidateQueries({ queryKey: ['admin', 'inquiries'] });
      setError(null);
      toast('저장했어요');
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'),
  });
  const trimmed = answer.trim();
  const answerChanged = trimmed !== (inquiry.answer ?? '');
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        save.mutate({ ...(answerChanged && trimmed ? { answer: trimmed } : {}), status });
      }}
    >
      <div>
        <label htmlFor="admin-inquiry-answer" className="text-sm font-medium">
          답변
        </label>
        <textarea
          id="admin-inquiry-answer"
          value={answer}
          onChange={(e) => setAnswer(e.target.value.slice(0, INQUIRY_ANSWER_MAX))}
          rows={8}
          className="mt-2 w-full resize-y rounded-xl border border-line-strong bg-surface px-4 py-3 text-[15px] leading-relaxed outline-none focus:border-focus"
        />
        <p className="tabular mt-1 text-right text-xs text-ink-3">
          {answer.length.toLocaleString('ko-KR')} / {INQUIRY_ANSWER_MAX.toLocaleString('ko-KR')}자
          {inquiry.contactEmail ? ' · 답변이 바뀌면 연락받을 이메일로 안내 메일을 보내요(메일이 켜져 있을 때, 답변 내용은 넣지 않음)' : ''}
        </p>
      </div>
      <fieldset>
        <legend className="text-sm font-medium">상태</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {INQUIRY_STATUSES.map((s) => (
            <Chip key={s} active={status === s} onClick={() => setStatus(s)}>
              {INQUIRY_STATUS_LABEL[s]}
            </Chip>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" loading={save.isPending} disabled={!answerChanged && status === inquiry.status}>
        저장
      </Button>
    </form>
  );
}

export function AdminInquiryDetailPage() {
  const { id = '' } = useParams();
  const detail = useQuery({ queryKey: qk.adminInquiry(id), queryFn: () => api.adminInquiry(id), enabled: Boolean(id) });
  const d = detail.data;
  return (
    <>
      <Link to="/admin/inquiries" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden />
        문의 목록
      </Link>
      <AdminTitle right={d ? <InquiryStatusBadge status={d.status} /> : undefined}>{d ? `${INQUIRY_TYPE_LABEL[d.type]}` : '문의'}</AdminTitle>
      {detail.isLoading && <Spinner />}
      {detail.isError && <ErrorState title="문의를 불러오지 못했어요" body={detail.error.message} onRetry={() => void detail.refetch()} />}
      {d && (
        <div className="grid gap-4 a-lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] a-lg:items-start">
          <div className="space-y-4">
            <Card className="p-5">
              <h2 className="text-sm font-semibold text-ink-3">문의 내용</h2>
              <p className="mt-3 whitespace-pre-wrap break-words text-[15px] leading-relaxed">{d.body}</p>
            </Card>
            <Card className="p-5">
              <h2 className="mb-3 text-sm font-semibold text-ink-3">답변·상태</h2>
              <AnswerForm key={`${d.id}:${d.updatedAt}`} inquiry={d} />
            </Card>
          </div>
          <div className="space-y-4">
            <Card className="p-5">
              <h2 className="text-sm font-semibold text-ink-3">정보</h2>
              <dl className="mt-2 divide-y divide-line">
                <Row label="문의 ID">
                  <IdText id={d.id} />
                </Row>
                <Row label="받은 시각">{when(d.createdAt)}</Row>
                <Row label="답변 시각">{when(d.answeredAt)}</Row>
                <Row label="회원">
                  <Link to={`/admin/users/${d.userId}`} className="underline-offset-2 hover:underline">
                    {userLabel(d)}
                  </Link>
                </Row>
                <Row label="연락받을 이메일">{d.contactEmail ? <a href={`mailto:${d.contactEmail}`} className="underline-offset-2 hover:underline">{d.contactEmail}</a> : '-'}</Row>
              </dl>
            </Card>
            {d.order && (
              <Card className="p-5">
                <h2 className="text-sm font-semibold text-ink-3">관련 주문</h2>
                <Table
                  head={['상품', '금액', '상태', '결제 시각']}
                  align={['l', 'r', 'l', 'l']}
                  rows={[[d.order.name, won(d.order.amount), <StatusBadge key="s" status={d.order.status} refundRequested={d.order.refundRequestedAt !== null} />, when(d.order.paidAt)]]}
                />
                <p className="mt-2">
                  <IdText id={d.order.id} />
                </p>
              </Card>
            )}
          </div>
        </div>
      )}
    </>
  );
}
