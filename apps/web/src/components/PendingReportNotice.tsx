import type { OrderDto } from '@saju/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { qk, useProfiles } from '@/hooks/queries';
import { api, friendlyMessage } from '@/lib/api';
import { t } from '@/lib/copy';
import { isMember, useSession } from '@/lib/session';
import { BottomSheet } from './BottomSheet';
import { toast } from './Toast';
import { Button, cx } from './ui';

/** 사주 없이 먼저 결제한 뒤 사주를 저장하러 가는 주소 — 저장하면 서버가 그 사주로 리포트를 열고 보관함으로 돌아온다 */
export const PENDING_ADD_PATH = '/profiles/new?save=1&relation=self&next=/my/reports';

/**
 * 사주 없이 먼저 결제해 리포트 대상이 아직 정해지지 않은 주문(OrderDto.needsProfile).
 * 저장한 사주가 없는 회원은 상점에서 결제부터 하고(2026-12-15 운영자 결정), 사주를 처음 저장하면 서버가 그 사주로 리포트를 연다
 */
export function usePendingTargetOrders(): OrderDto[] {
  const member = useSession((s) => isMember(s.user));
  const orders = useQuery({ queryKey: qk.orders, queryFn: api.orders, enabled: member });
  return (orders.data ?? []).filter((o) => o.needsProfile === true);
}

const names = (orders: OrderDto[]) => orders.map((o) => o.orderName).join(', ');

/**
 * 결제한 리포트를 열 사주를 정하라는 안내 — 마이·보관함·결제 내역에 둔다.
 * 저장한 사주가 없으면 사주 입력으로 보내고, 사주가 이미 있으면(다른 기기에서 저장했거나 계정을 합친 경우) 고르는 창을 연다
 */
export function PendingReportNotice({ className }: { className?: string }) {
  const waiting = usePendingTargetOrders();
  const profiles = useProfiles();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const assign = useMutation({
    mutationFn: (profileId: string) => api.assignPendingTargets(profileId),
    onSuccess: async () => {
      setOpen(false);
      await qc.invalidateQueries();
      toast(t('pendingReport.assigned'));
    },
    onError: (e) => toast(friendlyMessage(e, t('pendingReport.assignFailed'))),
  });
  if (waiting.length === 0 || !profiles.data) return null;
  const actionClass = 'mt-3 flex h-12 w-full items-center justify-center gap-1 rounded-full bg-action px-5 text-[15px] font-semibold text-on-action hover:opacity-85';
  return (
    <section aria-label={t('pendingReport.title')} className={cx('rounded-2xl border border-gold/60 bg-subtle p-4', className)}>
      <h2 className="font-semibold">{t('pendingReport.title')}</h2>
      <p className="mt-1 text-sm leading-relaxed text-ink-2">{t('pendingReport.body', { products: names(waiting) })}</p>
      {profiles.data.length === 0 ? (
        <Link to={PENDING_ADD_PATH} className={actionClass}>
          {t('pendingReport.addCta')}
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      ) : (
        <Button block className="mt-3" onClick={() => setOpen(true)}>
          {t('pendingReport.pickCta')}
        </Button>
      )}
      <BottomSheet open={open} onClose={() => setOpen(false)} title={t('pendingReport.pickTitle')}>
        <p className="text-sm leading-relaxed text-ink-2">{t('pendingReport.pickBody', { products: names(waiting) })}</p>
        <ul className="mt-4 space-y-2">
          {profiles.data.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                disabled={assign.isPending}
                onClick={() => assign.mutate(p.id)}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-line px-4 py-3.5 text-left transition-colors hover:border-gold hover:bg-subtle disabled:opacity-40"
              >
                <span className="min-w-0">
                  <span className="block font-semibold">{p.name}</span>
                  <span className="mt-0.5 block text-sm text-ink-3">
                    {p.birth.year}.{p.birth.month}.{p.birth.day}생 · {p.zodiac}띠
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-gold">
                  {t('pendingReport.pickThis')}
                  <ChevronRight className="size-4" aria-hidden />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </BottomSheet>
    </section>
  );
}

/** 사주 입력 화면 위쪽 안내 — 지금 저장하는 사주로 결제한 리포트가 열린다는 것을 저장 전에 알린다 */
export function PendingSaveNotice({ className }: { className?: string }) {
  const waiting = usePendingTargetOrders();
  const profiles = useProfiles();
  // 사주가 이미 있으면 자동으로 정해지지 않는다(고르는 창에서 정한다) — 이 안내를 띄우지 않는다
  if (waiting.length === 0 || !profiles.data || profiles.data.length > 0) return null;
  return (
    <p role="note" className={cx('rounded-2xl border border-gold/60 bg-subtle p-4 text-sm leading-relaxed text-ink-2', className)}>
      <strong className="block font-semibold text-ink">{t('pendingReport.saveTitle')}</strong>
      {t('pendingReport.saveBody', { products: names(waiting) })}
    </p>
  );
}
