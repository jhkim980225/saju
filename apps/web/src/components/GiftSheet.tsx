import type { ProductDto } from '@saju/shared';
import { GIFT_LABEL_MAX, GIFT_MESSAGE_MAX } from '@saju/shared';
import { useEffect, useId, useState } from 'react';
import { usePurchase } from '@/hooks/usePurchase';
import { track } from '@/lib/analytics';
import { friendlyMessage } from '@/lib/api';
import { t } from '@/lib/copy';
import { won } from '@/lib/format';
import { useSession } from '@/lib/session';
import { BottomSheet } from './BottomSheet';
import { TermsConsent } from './TermsConsent';
import { Button, Field, TextInput } from './ui';

/** 이메일 가입의 기본 닉네임(이메일 앞부분)은 보내는 사람 이름 칸에 미리 넣지 않는다 — 받는 사람에게 이메일 일부가 보이지 않게 */
export function defaultSenderName(user: { nickname: string; email: string | null; provider: string } | null): string {
  if (!user || user.provider === 'guest') return '';
  const local = user.email?.split('@')[0]?.slice(0, GIFT_LABEL_MAX).toLowerCase();
  const nick = user.nickname.trim();
  return local && nick.toLowerCase() === local ? '' : nick.slice(0, GIFT_LABEL_MAX);
}

const length = (s: string) => [...s].length;

/**
 * 신년운세 선물하기 시트 — 받는 분 호칭·메시지·보내는 사람 이름(모두 선택)을 받아 선물 주문으로 결제창을 연다.
 * 로그인 확인과 결제창 이동은 일반 구매와 같은 usePurchase 가 맡는다(프로필은 고르지 않는다).
 * 앱·토스 빌드에서는 이 시트를 열지 않는다(lib/gift.ts giftEntryAvailable)
 */
export function GiftSheet({ open, onClose, product, year, returnTo }: { open: boolean; onClose: () => void; product: ProductDto | undefined; year: number; returnTo: string }) {
  const purchase = usePurchase();
  const user = useSession((s) => s.user);
  const [recipient, setRecipient] = useState('');
  const [message, setMessage] = useState('');
  const [sender, setSender] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = { recipient: useId(), message: useId(), sender: useId() };

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSender((s) => s || defaultSenderName(user));
    track('paywall_viewed', { products: `gift:${product?.id ?? ''}` });
  }, [open, user, product?.id]);

  const over = length(recipient) > GIFT_LABEL_MAX || length(sender) > GIFT_LABEL_MAX || length(message) > GIFT_MESSAGE_MAX;
  const pay = async () => {
    if (!product || over) return;
    setBusy(true);
    setError(null);
    try {
      await purchase({
        product,
        returnTo,
        gift: { recipientLabel: recipient.trim() || undefined, message: message.trim() || undefined, senderLabel: sender.trim() || undefined },
      });
    } catch (e) {
      setError(friendlyMessage(e, t('payment.failBody')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={<span className="font-serif">{t('gift.sheetTitle', { year })}</span>}
      footer={
        <div className="space-y-2">
          <Button block size="lg" loading={busy} disabled={!product || over} onClick={() => void pay()}>
            {product ? t('gift.pay', { price: won(product.price) }) : t('paywall.ctaNoPrice')}
          </Button>
          <TermsConsent className="text-center text-xs text-ink-3" />
        </div>
      }
    >
      <p className="text-[15px] leading-relaxed text-ink-2">{t('gift.sheetBody', { year })}</p>
      <div className="mt-5 space-y-5">
        <Field label={t('gift.recipientLabel')} htmlFor={ids.recipient} helper={t('gift.counter', { n: length(recipient), max: GIFT_LABEL_MAX })}>
          <TextInput id={ids.recipient} value={recipient} maxLength={GIFT_LABEL_MAX} placeholder={t('gift.recipientPlaceholder')} onChange={(e) => setRecipient(e.target.value)} autoComplete="off" />
        </Field>
        <Field label={t('gift.messageLabel')} htmlFor={ids.message} helper={t('gift.counter', { n: length(message), max: GIFT_MESSAGE_MAX })}>
          <textarea
            id={ids.message}
            value={message}
            maxLength={GIFT_MESSAGE_MAX}
            rows={3}
            placeholder={t('gift.messagePlaceholder')}
            onChange={(e) => setMessage(e.target.value.replace(/\n/g, ' '))}
            className="w-full resize-none rounded-xl border border-line-strong bg-surface px-4 py-3 text-base text-ink outline-none placeholder:text-ink-3 focus:border-focus"
          />
        </Field>
        <Field label={t('gift.senderLabel')} htmlFor={ids.sender} helper={t('gift.senderHelper')}>
          <TextInput id={ids.sender} value={sender} maxLength={GIFT_LABEL_MAX} onChange={(e) => setSender(e.target.value)} autoComplete="off" />
        </Field>
      </div>
      <p className="mt-5 rounded-xl bg-subtle p-3 text-sm leading-relaxed text-ink-2">{t('gift.policy')}</p>
      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-subtle p-3 text-sm text-danger">
          {error}
        </p>
      )}
    </BottomSheet>
  );
}
