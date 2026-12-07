import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import type { PaymentProvider, PaymentResultDto } from '@saju/shared';
import { Page } from '@/components/AppShell';
import { GiftOrderLink } from '@/components/GiftLinkPanel';
import { Button, Spinner, cx } from '@/components/ui';
import { api, ApiError, friendlyMessage } from '@/lib/api';
import { track } from '@/lib/analytics';
import { t } from '@/lib/copy';
import { clearPendingCheckout, pendingCheckout } from '@/lib/payments';

/** 웹훅으로 확정되는 결제(그로블)를 기다리는 간격·횟수 — 2초씩 최대 90초 */
export const WEBHOOK_POLL_MS = 2_000;
const WEBHOOK_POLL_TRIES = 45;
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** 결과 카드 — 모바일은 상자 없이(display: contents) 기존 배치 그대로, PC 는 가운데 흰 카드 */
const RESULT_CARD = 'contents lg:block lg:w-full lg:max-w-[30rem] lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:px-10 lg:py-12';

/**
 * 결제 성공 리다이렉트 — 쿼리(토스: paymentKey/orderId/amount, 포트원: paymentId) 를 서버에 넘겨 승인한다.
 * 금액은 쿼리값이 아닌, 주문 생성 시 저장한 금액과 교차 확인하고 서버가 다시 검증한다.
 * 그로블은 승인 API 가 없어 서버가 웹훅으로 확정한다 — 여기서는 주문 상태를 조회하며 기다린다.
 */
export function PaymentSuccessPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  // 승인 후 저장소에서 지우므로, 돌아갈 경로 등은 첫 렌더 시점 값을 고정해서 쓴다
  const [pending] = useState(pendingCheckout);
  const [state, setState] = useState<{ status: 'loading' | 'waiting' | 'timeout' | 'done' | 'error'; result?: PaymentResultDto; message?: string }>({ status: 'loading' });
  /** 진행 중인 결제를 확인하러 온 경우(구매 버튼을 다시 눌렀는데 같은 상품의 결제가 진행 중) — 같은 주문으로 결제창을 다시 열 수 있다 */
  const resuming = params.get('resume') === '1' && Boolean(pending?.resume);
  const [reopening, setReopening] = useState(false);
  const [reopenError, setReopenError] = useState<string | null>(null);
  const ran = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /** 웹훅 확정 대기 — paid 가 되면 완료, 실패 상태면 안내, 시간 안에 안 오면 timeout */
  const waitForWebhook = useCallback(
    async (orderId: string) => {
      setState({ status: 'waiting' });
      for (let i = 0; i < WEBHOOK_POLL_TRIES && alive.current; i++) {
        const order = await api.order(orderId).catch(() => null);
        if (!alive.current) return;
        if (order?.status === 'paid') {
          track('purchase', { product: order.productId, price: order.amount, orderId: order.id, channel: 'web' });
          clearPendingCheckout();
          await qc.invalidateQueries();
          setState({ status: 'done' });
          return;
        }
        if (order && order.status !== 'pending') {
          // 기다리는 동안 그로블 주문이 failed 가 되는 건 웹훅의 금액·상품 불일치나 구매 한도뿐이다
          // ('결제하지 않고 돌아가기'도 failed 로 닫지만 그때는 이 화면을 떠난다)
          setState({ status: 'error', message: t('payment.mismatchBody') });
          return;
        }
        await delay(WEBHOOK_POLL_MS);
      }
      if (alive.current) setState({ status: 'timeout' });
    },
    [qc],
  );

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const orderId = params.get('orderId') ?? params.get('paymentId') ?? pending?.orderId;
    const paymentKey = params.get('paymentKey') ?? params.get('paymentId') ?? undefined;
    const provider = (params.get('provider') as PaymentProvider | null) ?? pending?.provider ?? (params.get('paymentKey') ? 'toss' : 'portone');
    if (provider === 'groble') {
      // 그로블 결제창의 '이동 페이지'는 고정 주소라 주문 ID 가 없다 — 떠나기 전에 저장한 주문으로 기다린다
      if (!pending?.orderId) setState({ status: 'error', message: '결제 정보를 찾을 수 없어요. 결제했다면 마이 > 결제 내역에서 확인해 주세요.' });
      else void waitForWebhook(pending.orderId);
      return;
    }
    const amount = Number(params.get('amount') ?? pending?.amount);
    if (params.get('code') && !params.get('paymentKey') && provider === 'portone') {
      navigate(`/payments/fail?orderId=${orderId}&code=${params.get('code')}&message=${encodeURIComponent(params.get('message') ?? '')}`, { replace: true });
      return;
    }
    if (!orderId || !Number.isFinite(amount)) {
      setState({ status: 'error', message: '결제 정보를 찾을 수 없어요.' });
      return;
    }
    api
      .confirmPayment({ provider, orderId, amount, paymentKey })
      .then(async (result) => {
        track('purchase', { product: result.order.productId, price: result.order.amount, orderId: result.order.id, channel: 'web' });
        clearPendingCheckout();
        await qc.invalidateQueries();
        setState({ status: 'done', result });
      })
      .catch((e) => setState({ status: 'error', message: e instanceof ApiError ? e.message : t('payment.failBody') }));
  }, [navigate, params, pending, qc, waitForWebhook]);

  /** 돌아갈 곳 — 선물하기 시트를 다시 여는 표시(?gift=…)는 지운다(결제가 끝났으므로) */
  const returnPath = () => {
    const to = pending?.returnTo ?? '/my/payments';
    if (!pending?.gift) return to;
    const [path, query = ''] = to.split('?');
    const q = new URLSearchParams(query);
    q.delete('gift');
    return q.toString() ? `${path}?${q}` : path!;
  };
  const goBack = () => navigate(returnPath(), { replace: true });

  /**
   * '결제하지 않고 돌아가기' — 결제창 진입 페이지에서 결제하지 않고 돌아온 경우다. 주문을 failed(USER_CANCEL)로 닫아
   * 결제 확인 지연 알림 대상에서 빼고, 진행 중인 결제로 남지 않게 한다. 실제로 결제했다면 늦게 온 결제 알림으로 그대로 지급된다
   */
  const leaveWithoutPaying = () => {
    if (pending?.orderId && pending.provider === 'groble') void api.failPayment(pending.orderId, 'USER_CANCEL', '결제하지 않고 돌아감').catch(() => undefined);
    clearPendingCheckout();
    goBack();
  };

  /** "결제하지 않았어요" — 같은 주문(같은 ref)으로 결제창을 다시 연다. 새 주문을 만들지 않으므로 결제가 두 번 확정되지 않는다 */
  const reopenCheckout = async () => {
    if (!pending?.resume) return;
    setReopening(true);
    setReopenError(null);
    try {
      const checkout = await api.createOrder({ ...pending.resume, resumeOrderId: pending.orderId });
      if (!checkout.checkout.redirectUrl) throw new Error(t('payment.failBody'));
      window.location.assign(checkout.checkout.redirectUrl);
    } catch (e) {
      const reason = e instanceof ApiError ? (e.details as { reason?: string } | undefined)?.reason : undefined;
      // 그사이 결제가 확인됐다 — 확인 화면이 곧 완료로 바뀐다
      if (reason === 'ALREADY_PAID') void waitForWebhook(pending.orderId);
      else setReopenError(friendlyMessage(e, t('payment.failBody')));
    } finally {
      setReopening(false);
    }
  };
  const reopenButton = resuming && (
    <Button onClick={() => void reopenCheckout()} loading={reopening}>
      {t('payment.reopenCheckout')}
    </Button>
  );

  return (
    <Page className="flex min-h-page flex-col items-center justify-center text-center">
      {/* PC: 가운데 카드. 모바일은 카드 없이 그대로(contents) */}
      <div className={RESULT_CARD}>
        {state.status === 'loading' && (
          <>
            <Spinner label={t('payment.processingTitle')} />
            <p className="text-sm text-ink-3">{t('payment.processingBody')}</p>
          </>
        )}
        {state.status === 'waiting' && (
          <div className="space-y-4">
            {resuming && <h1 className="font-serif text-2xl font-semibold">{t('payment.inProgressTitle')}</h1>}
            <Spinner label={t('payment.processingTitle')} />
            <p className="text-sm text-ink-3">{resuming ? t('payment.inProgressBody') : t('payment.waitingBody')}</p>
            {reopenError && <p className="text-sm text-danger">{reopenError}</p>}
            <div className="grid gap-2">
              {reopenButton}
              {/* 결제창에서 그냥 돌아온 경우(진입 페이지)도 같은 화면으로 온다 — 기다리지 않고 나갈 수 있게 */}
              <Button variant="secondary" onClick={resuming ? goBack : leaveWithoutPaying}>
                {resuming ? t('common.back') : t('payment.notPaidBack')}
              </Button>
            </div>
          </div>
        )}
        {state.status === 'timeout' && (
          <div className="space-y-4">
            <h1 className="font-serif text-2xl font-semibold">{t('payment.timeoutTitle')}</h1>
            <p className="text-ink-2">{t('payment.webhookTimeoutBody')}</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => navigate('/my/payments', { replace: true })}>
                {t('my.payments')}
              </Button>
              <Button onClick={() => pending?.orderId && void waitForWebhook(pending.orderId)}>{t('payment.recheck')}</Button>
            </div>
            {reopenError && <p className="text-sm text-danger">{reopenError}</p>}
            {reopenButton}
          </div>
        )}
        {state.status === 'done' && pending?.gift && (
          // 선물 — 산 사람에게 지급한 것은 없고, 받는 분께 보낼 링크를 바로 보여 준다
          <div className="animate-fade space-y-4">
            <CheckCircle2 className="mx-auto size-12 text-success" aria-hidden />
            <h1 className="font-serif text-2xl font-semibold">{t('gift.successTitle')}</h1>
            <p className="text-ink-2">{t('gift.successBody')}</p>
            <GiftOrderLink orderId={state.result?.order.id ?? pending.orderId} />
            <Button size="lg" block variant="secondary" onClick={goBack}>
              {t('gift.done')}
            </Button>
            <p className="text-xs text-ink-3">{t('payment.receiptNote')}</p>
          </div>
        )}
        {state.status === 'done' && !pending?.gift && (
          <div className="animate-fade space-y-4">
            <CheckCircle2 className="mx-auto size-12 text-success" aria-hidden />
            <h1 className="font-serif text-2xl font-semibold">{t('payment.successTitle')}</h1>
            <p className="text-ink-2">{pending?.profileName ? t('payment.successBody', { name: pending.profileName }) : '구매한 콘텐츠를 지금 바로 볼 수 있어요.'}</p>
            {state.result && state.result.granted.credits > 0 && <p className="text-sm text-ink-2">AI 상담 질문권 {state.result.granted.credits}회가 지급됐어요.</p>}
            <Button size="lg" block onClick={goBack}>
              {t('payment.successCta')}
            </Button>
            <p className="text-xs text-ink-3">{t('payment.receiptNote')}</p>
          </div>
        )}
        {state.status === 'error' && (
          <div className="space-y-4">
            <XCircle className="mx-auto size-12 text-danger" aria-hidden />
            <h1 className="font-serif text-2xl font-semibold">{t('payment.failTitle')}</h1>
            <p className="text-ink-2">{state.message}</p>
            <p className="text-sm text-ink-3">{t('payment.failDuplicateNote')}</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => navigate('/my/payments', { replace: true })}>
                {t('my.payments')}
              </Button>
              <Button onClick={goBack}>{t('common.back')}</Button>
            </div>
          </div>
        )}
      </div>
    </Page>
  );
}

export function PaymentFailPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [pending] = useState(pendingCheckout);
  const code = params.get('code') ?? '';
  const cancelled = /CANCEL/i.test(code);
  useEffect(() => {
    // 결제사가 돌려보낸 주소의 주문 ID 로만 실패 처리한다. 저장해 둔 진행 중 주문으로 대신하면, 남이 보낸 /payments/fail 링크만 열어도
    // 결제 중이던 내 주문이 실패로 닫힌다(보안 점검 2026-11-30)
    const orderId = params.get('orderId');
    if (orderId) void api.failPayment(orderId, code.slice(0, 100), params.get('message')?.slice(0, 200) || undefined).catch(() => undefined);
    if (!pending || pending.orderId === orderId) clearPendingCheckout();
  }, [code, params, pending]);
  return (
    <Page className="flex min-h-page flex-col items-center justify-center text-center">
      {/* PC: 가운데 카드. 모바일은 카드 없이 그대로(contents) — 간격(space-y-4)은 감싼 쪽에서 준다 */}
      <div className={cx(RESULT_CARD, 'space-y-4')}>
        <XCircle className="mx-auto size-12 text-ink-3" aria-hidden />
        <h1 className="font-serif text-2xl font-semibold">{cancelled ? t('payment.cancelTitle') : t('payment.failTitle')}</h1>
        {/* 주소의 message 는 누구나 바꿀 수 있어 화면에 그대로 보여 주지 않는다 — 공식 주소에 가짜 안내(입금·연락처)를 띄우는 데 쓰일 수 있다 */}
        <p className="text-ink-2">{cancelled ? t('payment.cancelBody') : t('payment.failBody')}</p>
        <Button block size="lg" onClick={() => navigate(pending?.returnTo ?? '/today', { replace: true })}>
          {cancelled ? '돌아가기' : t('payment.failRetry')}
        </Button>
        <p className="text-xs text-ink-3">{t('payment.failHelp')}</p>
      </div>
    </Page>
  );
}
