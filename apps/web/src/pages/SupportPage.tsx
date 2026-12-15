/**
 * 문의하기 — docs/features/support.md
 *  - /support: 문의 유형 목록(오류 문의·의견 보내기·환불 요청) → 내 문의 내역 → 이메일 문의처
 *  - /support/write?type=: 유형별 작성 화면. 남길 때 세션이 없으면 게스트 세션을 만든다(결과 먼저, 가입은 나중에)
 *  - /support/:id: 남긴 문의와 답변
 * 게스트로 남긴 문의는 그 기기의 게스트 계정에만 있어서, 로그인하지 않았으면 다른 기기에서 볼 수 없다고 안내한다(로그인하면 계정으로 옮겨진다).
 */
import {
  INQUIRY_BODY_MAX,
  INQUIRY_BODY_MIN,
  INQUIRY_STATUS_LABEL,
  INQUIRY_TYPES,
  INQUIRY_TYPE_LABEL,
  type InquiryStatus,
  type InquiryType,
  type OrderDto,
} from '@saju/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, CircleAlert, Mail, MessageSquareText, ReceiptText, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Page } from '@/components/AppShell';
import { toast } from '@/components/Toast';
import { Badge, Button, Card, EmptyState, ErrorState, Field, IconButton, PageHeader, Spinner, TextInput } from '@/components/ui';
import { qk, useConfig } from '@/hooks/queries';
import { ApiError, api, friendlyMessage } from '@/lib/api';
import { t } from '@/lib/copy';
import { formatDateKo, won } from '@/lib/format';
import { BUSINESS } from '@/lib/legal';
import { ensureSession, isMember, useSession } from '@/lib/session';
import { useGoBack } from '@/hooks/useGoBack';

const TYPE_ICON: Record<InquiryType, LucideIcon> = { error: CircleAlert, feedback: MessageSquareText, refund: ReceiptText };

const isInquiryType = (v: string | null): v is InquiryType => (INQUIRY_TYPES as readonly string[]).includes(v ?? '');

function BackHeader({ title, fallback = '/support' }: { title: string; fallback?: string }) {
  const goBack = useGoBack(fallback);
  return (
    <PageHeader
      left={
        <IconButton label={t('common.back')} onClick={goBack}>
          <ArrowLeft className="size-6" />
        </IconButton>
      }
      title={title}
    />
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-2 px-1 text-sm font-semibold text-ink-3">{children}</h2>;
}

export function StatusBadge({ status }: { status: InquiryStatus }) {
  return <Badge tone={status === 'answered' ? 'success' : 'default'}>{INQUIRY_STATUS_LABEL[status]}</Badge>;
}

/** 로그인하지 않은 상태(게스트·세션 없음) 안내 — 남긴 문의는 이 기기에서만 보인다 */
function GuestNotice() {
  const user = useSession((s) => s.user);
  if (isMember(user)) return null;
  return (
    <div className="rounded-xl bg-subtle px-4 py-3 text-sm leading-relaxed text-ink-2">
      {t('support.guestNotice')}{' '}
      <Link to="/login?next=/support" className="font-semibold underline underline-offset-2">
        {t('support.login')}
      </Link>
    </div>
  );
}

/** 이메일 문의처 — 서버 SUPPORT_EMAIL 이 먼저, 없으면 사업자 이메일(VITE_BIZ_EMAIL). 둘 다 없으면 보이지 않는다 */
function EmailContact() {
  const config = useConfig();
  const supportEmail = config.data?.supportEmail || BUSINESS.EMAIL || null;
  if (!supportEmail) return null;
  return (
    <section aria-label={t('support.emailTitle')}>
      <Card className="p-0">
        <a href={`mailto:${supportEmail}`} className="flex items-center gap-4 px-5 py-4 hover:bg-subtle">
          <Mail className="size-5 shrink-0 text-ink-3" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-medium">{t('support.emailTitle')}</span>
            <span className="block text-sm text-ink-3">{t('support.emailBody')}</span>
            <span className="mt-0.5 block break-all text-sm text-ink-2">{supportEmail}</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden />
        </a>
      </Card>
    </section>
  );
}

/** /support — 유형 목록과 내 문의 내역 */
export function SupportPage() {
  const token = useSession((s) => s.accessToken);
  // 세션이 없으면 남긴 문의도 없다 — 화면을 여는 것만으로 게스트 계정을 만들지 않는다
  const list = useQuery({ queryKey: qk.inquiries, queryFn: api.inquiries, enabled: Boolean(token) });
  const items = token ? (list.data ?? []) : [];
  return (
    <div className="min-h-page">
      <BackHeader title={t('support.title')} fallback="/my" />
      <Page className="space-y-7 pb-10">
        <section aria-labelledby="support-types">
          <h2 id="support-types" className="mb-3 px-1 text-lg font-semibold">
            {t('support.pickType')}
          </h2>
          <Card className="divide-y divide-line p-0">
            {INQUIRY_TYPES.map((type) => {
              const Icon = TYPE_ICON[type];
              return (
                <Link key={type} to={`/support/write?type=${type}`} className="flex items-center gap-4 px-5 py-4 hover:bg-subtle">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-subtle text-ink-2">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold">{t(`support.types.${type}.label`)}</span>
                    <span className="mt-0.5 block text-sm leading-snug text-ink-3">{t(`support.types.${type}.desc`)}</span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden />
                </Link>
              );
            })}
          </Card>
        </section>

        <section aria-labelledby="support-history">
          <h2 id="support-history" className="mb-3 px-1 text-lg font-semibold">
            {t('support.history')}
          </h2>
          {token && list.isLoading ? (
            <Spinner />
          ) : token && list.isError ? (
            <ErrorState title={t('support.historyError')} body={friendlyMessage(list.error)} onRetry={() => void list.refetch()} />
          ) : items.length === 0 ? (
            <Card>
              <EmptyState title={t('support.emptyHistory')} body={t('support.emptyHistoryBody')} />
            </Card>
          ) : (
            <Card className="divide-y divide-line p-0">
              {items.map((i) => (
                <Link key={i.id} to={`/support/${i.id}`} className="flex items-center gap-3 px-5 py-4 hover:bg-subtle">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-sm text-ink-3">
                      <span>{INQUIRY_TYPE_LABEL[i.type]}</span>
                      <span aria-hidden>·</span>
                      <span className="tabular">{formatDateKo(i.createdAt)}</span>
                    </span>
                    <span className="mt-1 block truncate text-[15px]">{i.preview}</span>
                  </span>
                  <StatusBadge status={i.status} />
                  <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden />
                </Link>
              ))}
            </Card>
          )}
          <div className="mt-3">
            <GuestNotice />
          </div>
        </section>

        <EmailContact />
      </Page>
    </div>
  );
}

/** 환불 요청에서 고를 수 있는 결제 — 결제가 끝났거나 환불된 주문 */
const pickableOrder = (o: OrderDto) => o.status === 'paid' || o.status === 'refunded';

/** /support/write?type= — 문의 작성 */
export function SupportWritePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const rawType = params.get('type');
  const type: InquiryType = isInquiryType(rawType) ? rawType : 'error';
  const user = useSession((s) => s.user);
  const member = isMember(user);
  const [body, setBody] = useState('');
  const [email, setEmail] = useState(() => user?.email ?? '');
  const [orderId, setOrderId] = useState('');
  const [error, setError] = useState<string | null>(null);
  // 결제는 회원만 하므로 환불 요청에서 회원일 때만 결제 목록을 불러온다
  const orders = useQuery({ queryKey: qk.orders, queryFn: api.orders, enabled: type === 'refund' && member });
  const pickable = (orders.data ?? []).filter(pickableOrder);
  const length = [...body.trim()].length;

  const send = useMutation({
    mutationFn: async () => {
      await ensureSession();
      return api.createInquiry({ type, body, contactEmail: email.trim(), ...(orderId ? { orderId } : {}) });
    },
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: qk.inquiries });
      toast(t('support.write.sent'));
      navigate(`/support/${created.id}`, { replace: true });
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : friendlyMessage(e, t('support.write.failed'))),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (length < INQUIRY_BODY_MIN) return setError(t('support.write.tooShort', { min: INQUIRY_BODY_MIN }));
    send.mutate();
  };

  return (
    <div className="min-h-page">
      <BackHeader title={INQUIRY_TYPE_LABEL[type]} />
      <Page className="pb-10">
        <form onSubmit={submit} noValidate className="space-y-5">
          <p className="text-sm leading-relaxed text-ink-2">{t(`support.write.guide.${type}`)}</p>
          {type === 'refund' && (
            <p className="flex gap-4 text-sm">
              <Link to="/my/payments" className="font-semibold underline underline-offset-2">
                {t('support.write.payments')}
              </Link>
              <Link to="/legal/refund" className="font-semibold underline underline-offset-2">
                {t('support.write.refundRules')}
              </Link>
            </p>
          )}

          <div>
            <label htmlFor="support-body" className="text-[15px] font-medium">
              {t('support.write.bodyLabel')}
            </label>
            <textarea
              id="support-body"
              value={body}
              onChange={(e) => setBody(e.target.value.slice(0, INQUIRY_BODY_MAX))}
              rows={8}
              maxLength={INQUIRY_BODY_MAX}
              placeholder={t(`support.write.placeholder.${type}`)}
              className="mt-2 w-full resize-y rounded-xl border border-line-strong bg-surface px-4 py-3 text-base leading-relaxed outline-none placeholder:text-ink-3 focus:border-focus"
            />
            <p className="tabular mt-1 text-right text-xs text-ink-3" aria-live="polite">
              {t('support.write.count', { n: [...body].length.toLocaleString('ko-KR'), max: INQUIRY_BODY_MAX.toLocaleString('ko-KR') })}
            </p>
          </div>

          {type === 'refund' && pickable.length > 0 && (
            <Field label={t('support.write.orderLabel')} htmlFor="support-order" helper={t('support.write.orderHelper')}>
              <select
                id="support-order"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                className="h-13 w-full rounded-xl border border-line-strong bg-surface px-3 text-base text-ink outline-none focus:border-focus"
              >
                <option value="">{t('support.write.orderNone')}</option>
                {pickable.map((o) => (
                  <option key={o.id} value={o.id}>
                    {formatDateKo(o.paidAt ?? o.createdAt)} · {o.orderName} · {won(o.amount)}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <Field label={t('support.write.emailLabel')} htmlFor="support-email" helper={t('support.write.emailHelper')}>
            <TextInput id="support-email" type="email" inputMode="email" autoComplete="email" value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} />
          </Field>

          <GuestNotice />
          <p className="text-xs leading-relaxed text-ink-3">{t('support.write.privacy')}</p>

          {error && (
            <p role="alert" className="rounded-xl bg-subtle p-3 text-sm text-danger">
              {error}
            </p>
          )}
          <Button type="submit" block size="lg" loading={send.isPending}>
            {t('support.write.submit')}
          </Button>
        </form>
      </Page>
    </div>
  );
}

/** /support/:id — 남긴 문의와 답변 */
export function SupportDetailPage() {
  const { id = '' } = useParams();
  const token = useSession((s) => s.accessToken);
  const item = useQuery({ queryKey: qk.inquiry(id), queryFn: () => api.inquiry(id), enabled: Boolean(token && id) });
  const missing = !token || (item.error instanceof ApiError && item.error.status === 404);
  return (
    <div className="min-h-page">
      <BackHeader title={t('support.detail.title')} />
      <Page className="space-y-6 pb-10">
        {missing ? (
          <>
            <EmptyState title={t('support.detail.notFound')} body={t('support.detail.notFoundBody')} />
            <GuestNotice />
          </>
        ) : item.isLoading ? (
          <Spinner />
        ) : item.isError ? (
          <ErrorState title={t('support.detail.notFound')} body={friendlyMessage(item.error)} onRetry={() => void item.refetch()} />
        ) : item.data ? (
          <>
            <section aria-label={t('support.detail.question')}>
              <SectionTitle>{t('support.detail.question')}</SectionTitle>
              <Card>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-ink-3">
                    {INQUIRY_TYPE_LABEL[item.data.type]} · <span className="tabular">{formatDateKo(item.data.createdAt)}</span>
                  </p>
                  <StatusBadge status={item.data.status} />
                </div>
                <p className="mt-3 whitespace-pre-wrap break-words text-[15px] leading-relaxed">{item.data.body}</p>
                {item.data.order && (
                  <p className="mt-4 rounded-xl bg-subtle px-4 py-3 text-sm text-ink-2">
                    {t('support.detail.order')}: {item.data.order.orderName} · {won(item.data.order.amount)} · 주문번호 {item.data.order.id}
                  </p>
                )}
              </Card>
            </section>
            <section aria-label={t('support.detail.answer')}>
              <SectionTitle>{t('support.detail.answer')}</SectionTitle>
              <Card>
                {item.data.answer ? (
                  <>
                    {item.data.answeredAt && <p className="tabular text-sm text-ink-3">{formatDateKo(item.data.answeredAt)}</p>}
                    <p className="mt-2 whitespace-pre-wrap break-words text-[15px] leading-relaxed">{item.data.answer}</p>
                  </>
                ) : (
                  <p className="text-[15px] leading-relaxed text-ink-2">{t('support.detail.waiting')}</p>
                )}
              </Card>
            </section>
            <EmailContact />
          </>
        ) : null}
      </Page>
    </div>
  );
}
