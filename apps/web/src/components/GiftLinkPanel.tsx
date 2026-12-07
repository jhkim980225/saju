import type { GiftDto } from '@saju/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Send } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, friendlyMessage } from '@/lib/api';
import { t } from '@/lib/copy';
import { GIFT_QUERY_KEY, cacheGiftLink, cachedGiftLink, giftDate, giftShareable } from '@/lib/gift';
import { copyLink } from '@/lib/share';
import { ShareSheet } from './ShareSheet';
import { toast } from './Toast';
import { Button, cx } from './ui';

/**
 * 선물 링크 — 보여 주기·복사·보내기(공유 시트: 카카오톡은 키가 있을 때만)·다시 만들기.
 * 서버는 토큰 원문을 갖고 있지 않아 같은 링크를 다시 보여 줄 수 없다. 이 탭에서 만든 링크만 다시 보이고,
 * 잃어버렸으면 새로 만든다(전 링크는 열리지 않는다 — 확인을 받는다).
 * autoCreate: 링크를 한 번도 만들지 않은 선물이면 바로 만든다(결제 완료 화면)
 */
export function GiftLinkPanel({ gift, autoCreate = false, className }: { gift: GiftDto; autoCreate?: boolean; className?: string }) {
  const qc = useQueryClient();
  const [url, setUrl] = useState<string | null>(() => cachedGiftLink(gift.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [share, setShare] = useState(false);
  const started = useRef(false);
  const year = gift.year ?? '';

  const issue = useCallback(
    async (reissue: boolean) => {
      if (reissue && !window.confirm(t('gift.reissueConfirm'))) return;
      setBusy(true);
      setError(null);
      try {
        const link = await api.giftLink(gift.id);
        cacheGiftLink(gift.id, link.url);
        setUrl(link.url);
        if (reissue) toast(t('gift.reissued'));
        await qc.invalidateQueries({ queryKey: GIFT_QUERY_KEY });
      } catch (e) {
        setError(friendlyMessage(e));
      } finally {
        setBusy(false);
      }
    },
    [gift.id, qc],
  );

  useEffect(() => {
    if (!autoCreate || started.current || url || gift.linkIssued || !giftShareable(gift)) return;
    started.current = true;
    void issue(false);
  }, [autoCreate, gift, issue, url]);

  if (!giftShareable(gift)) return null;

  const copy = async () => {
    if (!url) return;
    toast((await copyLink(url)) ? t('gift.copied') : t('gift.copyFailed'));
  };

  return (
    <div className={cx('space-y-3', className)}>
      {url ? (
        <>
          <label className="block text-sm font-semibold text-ink" htmlFor={`gift-link-${gift.id}`}>
            {t('gift.linkTitle')}
          </label>
          <input
            id={`gift-link-${gift.id}`}
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            className="h-12 w-full truncate rounded-xl border border-line-strong bg-subtle px-3 text-sm text-ink-2 outline-none focus:border-focus"
          />
          <p className="text-xs leading-relaxed text-ink-3">{t('gift.linkBody')}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => void copy()}>
              <Copy className="size-4" aria-hidden />
              {t('gift.copy')}
            </Button>
            <Button onClick={() => setShare(true)}>
              <Send className="size-4" aria-hidden />
              {t('gift.send')}
            </Button>
          </div>
          <button type="button" className="text-xs text-ink-3 underline underline-offset-2" disabled={busy} onClick={() => void issue(true)}>
            {t('gift.reissue')}
          </button>
        </>
      ) : gift.linkIssued ? (
        <>
          <p className="text-sm leading-relaxed text-ink-2">{t('gift.linkHidden')}</p>
          <Button variant="secondary" block loading={busy} onClick={() => void issue(true)}>
            {t('gift.reissue')}
          </Button>
        </>
      ) : (
        <Button block loading={busy} onClick={() => void issue(false)}>
          {t('gift.makeLink')}
        </Button>
      )}
      <p className="text-xs text-ink-3">{t('gift.expires', { date: giftDate(gift.expiresAt) })}</p>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {url && <ShareSheet open={share} onClose={() => setShare(false)} payload={{ title: t('gift.shareTitle', { year }), text: t('gift.shareText', { year }), url, buttonTitle: t('gift.redeem') }} />}
    </div>
  );
}

/** 결제 완료 화면 — 방금 결제한 선물 주문의 선물을 찾아 링크를 바로 만든다(결제 확정과 같은 묶음에서 선물이 생긴다) */
export function GiftOrderLink({ orderId }: { orderId: string }) {
  const q = useQuery({ queryKey: GIFT_QUERY_KEY, queryFn: api.gifts });
  const gift = q.data?.find((g) => g.orderId === orderId);
  if (q.isLoading) return <p className="text-sm text-ink-3">{t('gift.successLoading')}</p>;
  if (!gift) return <p className="text-sm text-ink-2">{t('gift.successBody')}</p>;
  return <GiftLinkPanel gift={gift} autoCreate className="text-left" />;
}
