import { COMPAT_INVITE_LABEL_MAX, type CompatInviteDto } from '@saju/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Link2, Send } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router';
import { api, friendlyMessage } from '@/lib/api';
import {
  COMPAT_INVITES_QUERY_KEY,
  cacheInviteLink,
  cachedInviteLink,
  inviteDate,
  inviteEntryAvailable,
  invitePartnerName,
  inviteResultPath,
} from '@/lib/compatInvite';
import { t } from '@/lib/copy';
import { copyLink } from '@/lib/share';
import { ensureSession, useSession } from '@/lib/session';
import { BottomSheet } from './BottomSheet';
import { defaultSenderName } from './GiftSheet';
import { ShareSheet } from './ShareSheet';
import { toast } from './Toast';
import { Badge, Button, Field, TextInput, cx } from './ui';

/**
 * 궁합 초대 링크(docs/features/compatibility.md 「궁합 초대 링크」) — 궁합 화면의 진입 카드·만들기 시트·'초대로 본 궁합' 목록.
 * 공유 문구에는 이름·일주 같은 개인정보를 넣지 않는다. 링크 토큰은 서버에 해시만 남아 이 탭에서 만든 링크만 다시 보인다
 */

/** 진입 카드 — 고른 내 사주로 초대 링크를 만든다 */
export function CompatInviteEntry({ profileId, profileName, className }: { profileId: string | undefined; profileName: string | undefined; className?: string }) {
  const [open, setOpen] = useState(false);
  if (!inviteEntryAvailable()) return null;
  return (
    <section className={cx('rounded-2xl border border-line bg-surface p-5 lg:rounded-3xl lg:p-6', className)} aria-labelledby="compat-invite-entry">
      <h2 id="compat-invite-entry" className="flex items-center gap-2 text-[17px] font-bold">
        <Link2 className="size-4 text-gold" aria-hidden />
        {t('compatInvite.entryTitle')}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-ink-2">{t('compatInvite.entryBody')}</p>
      <Button block variant="secondary" className="mt-4" disabled={!profileId} onClick={() => setOpen(true)}>
        {t('compatInvite.entryCta')}
      </Button>
      {!profileId && <p className="mt-2 text-xs text-ink-3">{t('compatInvite.needProfile')}</p>}
      {profileId && <CompatInviteSheet open={open} onClose={() => setOpen(false)} profileId={profileId} profileName={profileName ?? ''} />}
    </section>
  );
}

/** 만들기 시트 — 내 이름(선택)을 적고 링크를 만든 뒤 복사·보내기 */
function CompatInviteSheet({ open, onClose, profileId, profileName }: { open: boolean; onClose: () => void; profileId: string; profileName: string }) {
  const qc = useQueryClient();
  const user = useSession((s) => s.user);
  const fieldId = useId();
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ id: string; url: string; expiresAt: string } | null>(null);
  // 시트를 열 때마다 새로 — 닉네임이 이메일 앞부분이면 미리 넣지 않는다(선물하기와 같은 규칙)
  useEffect(() => {
    if (!open) return;
    setLabel(defaultSenderName(user));
    setMade(null);
    setError(null);
  }, [open, user]);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      await ensureSession();
      const r = await api.createCompatInvite({ profileId, inviterLabel: label.trim() || undefined });
      cacheInviteLink(r.invite.id, r.url);
      setMade({ id: r.invite.id, url: r.url, expiresAt: r.invite.expiresAt });
      await qc.invalidateQueries({ queryKey: COMPAT_INVITES_QUERY_KEY });
    } catch (e) {
      setError(friendlyMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={t('compatInvite.sheetTitle')}>
      {made ? (
        <div className="space-y-4">
          <InviteLinkBox inviteId={made.id} url={made.url} expiresAt={made.expiresAt} />
          <Button block variant="secondary" onClick={onClose}>
            {t('compatInvite.done')}
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="rounded-xl bg-subtle p-3 text-sm text-ink-2">
            {t('compatInvite.sheetProfile')}: <span className="font-semibold text-ink">{profileName}</span>
          </p>
          <Field label={t('compatInvite.labelField')} htmlFor={fieldId} helper={t('compatInvite.labelHelper')}>
            <TextInput id={fieldId} maxLength={COMPAT_INVITE_LABEL_MAX} value={label} placeholder={t('compatInvite.labelPlaceholder')} onChange={(e) => setLabel(e.target.value)} />
          </Field>
          <p className="text-sm leading-relaxed text-ink-2">{t('compatInvite.privacyNote')}</p>
          <Button block size="lg" loading={busy} onClick={() => void create()}>
            {t('compatInvite.create')}
          </Button>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </BottomSheet>
  );
}

/** 만든 링크 — 보여 주기·복사·보내기(공유 시트). 공유 문구에는 이름을 넣지 않는다 */
function InviteLinkBox({ inviteId, url, expiresAt }: { inviteId: string; url: string; expiresAt: string }) {
  const [share, setShare] = useState(false);
  const inputId = `invite-link-${inviteId}`;
  const copy = async () => toast((await copyLink(url)) ? t('compatInvite.copied') : t('compatInvite.copyFailed'));
  return (
    <div className="space-y-3">
      <label className="block text-sm font-semibold text-ink" htmlFor={inputId}>
        {t('compatInvite.linkTitle')}
      </label>
      <input
        id={inputId}
        readOnly
        value={url}
        onFocus={(e) => e.currentTarget.select()}
        className="h-12 w-full truncate rounded-xl border border-line-strong bg-subtle px-3 text-sm text-ink-2 outline-none focus:border-focus"
      />
      <p className="text-xs leading-relaxed text-ink-3">{t('compatInvite.linkBody')}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => void copy()}>
          <Copy className="size-4" aria-hidden />
          {t('compatInvite.copy')}
        </Button>
        <Button onClick={() => setShare(true)}>
          <Send className="size-4" aria-hidden />
          {t('compatInvite.send')}
        </Button>
      </div>
      <p className="text-xs text-ink-3">{t('compatInvite.expires', { date: inviteDate(expiresAt) })}</p>
      <ShareSheet
        open={share}
        onClose={() => setShare(false)}
        payload={{ title: t('compatInvite.shareTitle'), text: t('compatInvite.shareText'), url, buttonTitle: t('compatInvite.shareButton') }}
      />
    </div>
  );
}

const statusTone = (s: CompatInviteDto['status']) => (s === 'connected' ? 'success' : s === 'pending' ? 'gold' : 'default');

/** '초대로 본 궁합' 목록 — 보낸 초대(연결 전·연결됨·공유 끝남·기간 지남)와 받아서 연결한 초대. 하나도 없으면 그리지 않는다 */
export function CompatInviteList({ className }: { className?: string }) {
  const token = useSession((s) => s.accessToken);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: COMPAT_INVITES_QUERY_KEY, queryFn: api.compatInvites, enabled: Boolean(token) && inviteEntryAvailable() });
  const [linkOf, setLinkOf] = useState<CompatInviteDto | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const sent = q.data?.sent ?? [];
  const received = q.data?.received ?? [];
  if (sent.length + received.length === 0) return null;

  const remove = async (i: CompatInviteDto) => {
    if (!window.confirm(t('compatInvite.removeConfirm'))) return;
    setBusyId(i.id);
    try {
      await api.deleteCompatInvite(i.id);
      toast(t('compatInvite.removed'));
      await qc.invalidateQueries({ queryKey: COMPAT_INVITES_QUERY_KEY });
    } catch (e) {
      toast(friendlyMessage(e));
    } finally {
      setBusyId(null);
    }
  };

  const item = (i: CompatInviteDto) => {
    const title =
      i.role === 'invitee'
        ? t('compatInvite.itemFrom', { name: invitePartnerName(i) })
        : i.status === 'connected'
          ? invitePartnerName(i)
          : i.status === 'revoked'
            ? t('compatInvite.endedTitle')
            : t('compatInvite.waiting');
    return (
      <li key={i.id} className="py-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-semibold">{title}</p>
            {i.myProfileName && <p className="mt-0.5 truncate text-sm text-ink-3">{t('compatInvite.itemMine', { name: i.myProfileName })}</p>}
            {i.status === 'revoked' && <p className="mt-0.5 text-sm text-ink-3">{t('compatInvite.revokedNote')}</p>}
            {i.status === 'pending' && <p className="mt-0.5 text-xs text-ink-3">{t('compatInvite.expires', { date: inviteDate(i.expiresAt) })}</p>}
          </div>
          <Badge tone={statusTone(i.status)}>{t(`compatInvite.status.${i.status}`)}</Badge>
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {i.status === 'connected' && (
            <Link to={inviteResultPath(i.id)} className="font-semibold text-gold">
              {t('compatInvite.open')}
            </Link>
          )}
          {i.role === 'inviter' && i.status === 'pending' && (
            <button type="button" className="font-semibold text-gold" onClick={() => setLinkOf(i)}>
              {t('compatInvite.showLink')}
            </button>
          )}
          {i.role === 'inviter' && (
            <button type="button" className="text-ink-3 underline underline-offset-2" disabled={busyId === i.id} onClick={() => void remove(i)}>
              {t('compatInvite.remove')}
            </button>
          )}
        </div>
      </li>
    );
  };

  return (
    <section className={cx('rounded-2xl border border-line bg-surface p-5 lg:rounded-3xl lg:p-6', className)} aria-labelledby="compat-invite-list">
      <h2 id="compat-invite-list" className="text-[17px] font-bold">
        {t('compatInvite.listTitle')}
      </h2>
      {received.length > 0 && (
        <>
          <h3 className="mt-3 text-sm font-semibold text-ink-3">{t('compatInvite.receivedTitle')}</h3>
          <ul className="divide-y divide-line">{received.map(item)}</ul>
        </>
      )}
      {sent.length > 0 && (
        <>
          <h3 className="mt-3 text-sm font-semibold text-ink-3">{t('compatInvite.sentTitle')}</h3>
          <ul className="divide-y divide-line">{sent.map(item)}</ul>
        </>
      )}
      {linkOf && <PendingLinkSheet invite={linkOf} onClose={() => setLinkOf(null)} />}
    </section>
  );
}

/** 연결 전 초대의 링크 — 이 탭에서 만든 링크면 그대로, 아니면 다시 만든다(전 링크는 열리지 않는다 — 확인을 받는다) */
function PendingLinkSheet({ invite, onClose }: { invite: CompatInviteDto; onClose: () => void }) {
  const qc = useQueryClient();
  const [url, setUrl] = useState<string | null>(() => cachedInviteLink(invite.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reissue = async () => {
    if (!window.confirm(t('compatInvite.reissueConfirm'))) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.compatInviteLink(invite.id);
      cacheInviteLink(invite.id, r.url);
      setUrl(r.url);
      toast(t('compatInvite.reissued'));
      await qc.invalidateQueries({ queryKey: COMPAT_INVITES_QUERY_KEY });
    } catch (e) {
      setError(friendlyMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <BottomSheet open onClose={onClose} title={t('compatInvite.sheetTitle')}>
      <div className="space-y-4">
        {url ? (
          <>
            <InviteLinkBox inviteId={invite.id} url={url} expiresAt={invite.expiresAt} />
            <button type="button" className="text-xs text-ink-3 underline underline-offset-2" disabled={busy} onClick={() => void reissue()}>
              {t('compatInvite.reissue')}
            </button>
          </>
        ) : (
          <>
            <p className="text-sm leading-relaxed text-ink-2">{t('compatInvite.linkHidden')}</p>
            <Button block variant="secondary" loading={busy} onClick={() => void reissue()}>
              {t('compatInvite.reissue')}
            </Button>
          </>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </BottomSheet>
  );
}
