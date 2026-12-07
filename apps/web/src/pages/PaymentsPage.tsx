import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { Page } from '@/components/AppShell';
import { Badge, Button, Card, EmptyState, IconButton, PageHeader, Spinner, cx } from '@/components/ui';
import { qk, useConfig, useWallet } from '@/hooks/queries';
import { BUSINESS } from '@/lib/legal';
import { api } from '@/lib/api';
import { t } from '@/lib/copy';
import { formatDateKo, won } from '@/lib/format';
import { IS_TOSS } from '@/lib/platform';

const STATUS_LABEL = { pending: '결제 대기', paid: '결제 완료', failed: '실패', canceled: '취소', refunded: '환불' } as const;
const REASON_LABEL: Record<string, string> = { purchase: '구매', consume: '사용', refund: '환불', bonus: '지급', admin: '운영' };
/** 결제 수단 표시 — 웹은 그로블, 앱은 인앱결제 */
const PROVIDER_LABEL: Record<string, string> = { groble: '그로블', toss: '토스페이먼츠', portone: '포트원', mock: '테스트 결제' };

export function PaymentsPage() {
  const navigate = useNavigate();
  const orders = useQuery({ queryKey: qk.orders, queryFn: api.orders });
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
          <IconButton label={t('common.back')} onClick={() => navigate(-1)}>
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
                        <p className="font-medium lg:col-start-1 lg:row-start-1 lg:text-[17px]">
                          {o.orderName}
                          {o.gift && <span className="ml-2 text-sm font-normal text-gold">{t('gift.paymentTag')}</span>}
                        </p>
                        <span className="flex lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:justify-self-end">
                          <Badge tone={o.status === 'paid' ? 'success' : 'default'}>{STATUS_LABEL[o.status]}</Badge>
                        </span>
                      </div>
                      <p className="tabular mt-1 text-sm text-ink-3 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:text-[15px] lg:text-ink-2">
                        {formatDateKo(o.paidAt ?? o.createdAt)} · {won(o.amount)} · {o.provider.startsWith('iap') ? '인앱결제' : (PROVIDER_LABEL[o.provider] ?? o.provider)}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-3 lg:col-start-1 lg:row-start-2 lg:mt-1">주문번호 {o.id}</p>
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
            디지털 콘텐츠 특성상 열람한 리포트는 청약철회가 제한될 수 있어요. 환불 문의는{' '}
            {supportEmail ? (
              <a href={`mailto:${supportEmail}`} className="underline">
                {supportEmail}
              </a>
            ) : (
              '고객센터'
            )}
            로 보내 주세요. 자세한 기준은{' '}
            <Link to="/legal/terms" className="underline">
              이용약관
            </Link>
            제5·6조에 있어요.
          </p>
        )}
      </Page>
    </div>
  );
}
