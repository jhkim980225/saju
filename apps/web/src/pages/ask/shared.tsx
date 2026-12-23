/**
 * 물어보기의 상담사 목록(pages/AskPage.tsx)과 대화방(AskRoom.tsx)이 함께 쓰는 조각 — 상담 대상 고르기, 질문권 알약, 질문권 결제 창
 */
import type { ProfileDto } from '@saju/shared';
import { relationText } from '@saju/shared/profile';
import { Ticket } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { BottomSheet } from '@/components/BottomSheet';
import { PaywallSheet } from '@/components/PaywallSheet';
import { Button, cx } from '@/components/ui';
import { useProfiles } from '@/hooks/queries';
import { usePurchase } from '@/hooks/usePurchase';
import { t } from '@/lib/copy';
import { STORAGE_KEYS, storage } from '@/lib/storage';

const pillClass = 'tabular inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-3 text-[13px] font-semibold text-ink-2';
export const barChipClass = 'inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink-2 hover:bg-subtle';

export const profileLabel = (p: { name: string; relation: string; relationLabel?: string | null }) => {
  const rel = relationText(p);
  return rel === p.name ? p.name : `${rel} · ${p.name}`;
};

/**
 * 상담 대상(프로필) — 마지막으로 쓴 프로필(activeProfile) → 대표 → 첫 프로필.
 * 목록과 대화방이 같은 사람을 보도록 고를 때 activeProfile 에 적는다(오늘의 운세 화면과 같은 규칙).
 */
export function useAskProfile() {
  const profiles = useProfiles();
  const list = profiles.data ?? [];
  const [profileId, setProfileId] = useState<string | undefined>(storage.get(STORAGE_KEYS.activeProfile) ?? undefined);
  const profile = list.find((p) => p.id === profileId) ?? list.find((p) => p.isPrimary) ?? list[0];
  const choose = (id: string) => {
    setProfileId(id);
    storage.set(STORAGE_KEYS.activeProfile, id);
  };
  return { profiles, list, profile, choose };
}

/** 질문권 알약 — 그 자리에서 질문권을 사는 창(PaywallSheet)을 연다(게스트도 보인다) */
export function CreditPill({ credits, onClick }: { credits: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={pillClass}>
      <Ticket className="size-3.5 text-gold" aria-hidden />
      질문권 {credits}
    </button>
  );
}

/** 상담 대상 고르기 시트 — 목록과 대화방이 함께 쓴다 */
export function ProfileSheet({ open, onClose, list, current, onPick, addPath }: { open: boolean; onClose: () => void; list: ProfileDto[]; current?: string; onPick: (id: string) => void; addPath: string }) {
  const navigate = useNavigate();
  return (
    <BottomSheet open={open} onClose={onClose} title={t('today.profileSwitch')}>
      <ul className="divide-y divide-line">
        {list.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              aria-pressed={p.id === current}
              className={cx('flex w-full items-center justify-between py-3.5 text-left', p.id === current && 'font-semibold')}
              onClick={() => {
                onPick(p.id);
                onClose();
              }}
            >
              {profileLabel(p)}
              <span className="text-sm text-ink-3">
                {p.zodiac}띠 · {p.birth.year}년생
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Button variant="secondary" block className="mt-3" onClick={() => navigate(addPath)}>
        {t('ask.room.addPerson')}
      </Button>
    </BottomSheet>
  );
}

/** 질문권 결제 창 — 결제를 마치면 returnTo 화면으로 돌아온다. 안내 문구(subtitle)는 pages/AskPage.tsx 가 정해 내려 준다 */
export function ChatPaywallSheet({ open, onClose, returnTo, subtitle }: { open: boolean; onClose: () => void; returnTo: string; subtitle: string }) {
  const purchase = usePurchase();
  return (
    <PaywallSheet
      open={open}
      onClose={onClose}
      productIds={['chat_pack_10', 'chat_pack_30']}
      subtitle={subtitle}
      onPurchase={async (product) => {
        await purchase({ product, returnTo });
      }}
    />
  );
}
