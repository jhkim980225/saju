import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/lib/api';
import { t } from '@/lib/copy';
import { GIFT_QUERY_KEY, giftDate, giftShareable, giftStatusKey } from '@/lib/gift';
import { IS_TOSS, isNativeApp } from '@/lib/platform';
import { isMember, useSession } from '@/lib/session';
import { GiftLinkPanel } from './GiftLinkPanel';
import { Badge, Card, cx } from './ui';

/**
 * 보낸 선물 — 리포트 보관함·마이에 둔다. 보낸 선물이 없으면 아무것도 그리지 않는다.
 * 받기 전 선물은 링크를 다시 보거나(이 탭에서 만든 것) 새로 만들 수 있다. 앱·토스 빌드에서는 그리지 않는다(선물은 웹 결제만)
 */
export function SentGifts({ className }: { className?: string }) {
  const member = useSession((s) => isMember(s.user));
  const enabled = member && !IS_TOSS && !isNativeApp();
  const q = useQuery({ queryKey: GIFT_QUERY_KEY, queryFn: api.gifts, enabled });
  const [open, setOpen] = useState<string | null>(null);
  if (!enabled || !q.data || q.data.length === 0) return null;
  return (
    <Card as="section" className={cx('lg:p-8', className)}>
      <h2 className="font-semibold lg:text-[22px] lg:font-bold">{t('gift.sentTitle')}</h2>
      <p className="mt-1 text-sm text-ink-3">{t('gift.sentBody')}</p>
      <ul className="mt-3 divide-y divide-line">
        {q.data.map((g) => (
          <li key={g.id} className="py-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium lg:text-[17px]">
                  {g.productName} · {g.recipientLabel ? t('gift.to', { name: g.recipientLabel }) : t('gift.toUnknown')}
                </p>
                {g.message && <p className="mt-0.5 truncate text-sm text-ink-2">{g.message}</p>}
                <p className="mt-0.5 text-xs text-ink-3">
                  {giftDate(g.createdAt)}
                  {g.status === 'pending' && ` · ${t('gift.expires', { date: giftDate(g.expiresAt) })}`}
                </p>
              </div>
              <Badge tone={g.status === 'redeemed' ? 'success' : g.status === 'pending' ? 'gold' : 'default'}>{t(giftStatusKey(g.status))}</Badge>
            </div>
            {giftShareable(g) &&
              (open === g.id ? (
                <GiftLinkPanel gift={g} className="mt-3" />
              ) : (
                <button type="button" className="mt-2 text-sm font-semibold text-gold" onClick={() => setOpen(g.id)} aria-expanded={false}>
                  {t('gift.linkOpen')}
                </button>
              ))}
          </li>
        ))}
      </ul>
    </Card>
  );
}
