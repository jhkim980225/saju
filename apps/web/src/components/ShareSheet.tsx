import { Ellipsis, ImageDown, Link2, MessageCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { t } from '@/lib/copy';
import { isInAppBrowser } from '@/lib/platform';
import { copyLink, kakaoAvailable, preloadKakao, shareKakao, shareLink, systemShareAvailable } from '@/lib/share';
import { canShareImageFile, downloadImage, imageCardAvailable, imageDownloadAvailable, shareImage } from '@/lib/shareImage';
import type { SharePayload } from '@/lib/share';
import type { ShareCardData } from '@/lib/shareCard';
import { BottomSheet } from './BottomSheet';
import { toast } from './Toast';
import { Button, cx } from './ui';

interface CardImage {
  blob: Blob;
  file: File;
  url: string;
}

/**
 * 공유 바텀시트 — 카카오톡(웹 + VITE_KAKAO_JS_KEY 있을 때) / 이미지 저장(card 를 넘긴 화면) / 링크 복사 / 더보기(시스템 공유: 앱 네이티브 또는 Web Share API 지원 시).
 * 사용 예: <ShareSheet open={open} onClose={() => setOpen(false)} payload={{ title, text, url }} card={sajuCardOf(reading, origin)} />
 *
 * 이미지 저장: 누르면 카드 PNG 를 만들어 미리보기를 보여 주고, 두 번째 누름에서 파일 공유(지원할 때) 또는 내려받기를 한다.
 * 파일 공유는 사용자 동작 안에서 바로 불러야 하므로(만드는 데 걸리는 시간 때문에 첫 누름에서는 막힐 수 있다) 이렇게 나눴다.
 */
export function ShareSheet({ open, onClose, payload, card }: { open: boolean; onClose: () => void; payload: SharePayload; card?: ShareCardData }) {
  const kakao = kakaoAvailable();
  const system = systemShareAvailable();
  const imageOption = Boolean(card) && imageCardAvailable();
  const [busy, setBusy] = useState(false);
  const [making, setMaking] = useState(false);
  const [image, setImage] = useState<CardImage | null>(null);

  // 시트가 열릴 때 SDK 를 미리 받아 두면 카카오톡 버튼 클릭 시 팝업 차단 없이 바로 열린다
  useEffect(() => {
    if (open && kakao) preloadKakao();
  }, [open, kakao]);

  // 시트를 닫거나 카드 내용이 바뀌면 미리보기를 지운다(화면이 다시 그려질 때마다 새 객체가 오므로 내용으로 비교한다)
  const cardKey = card ? Object.values(card).join('|') : '';
  useEffect(() => {
    setImage(null);
  }, [open, cardKey]);
  useEffect(() => () => (image ? URL.revokeObjectURL(image.url) : undefined), [image]);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const onKakao = () =>
    run(async () => {
      if (await shareKakao(payload)) return onClose();
      // SDK 로드 실패·도메인 미등록 등 → 링크 복사로 대신한다
      if (await copyLink(payload.url)) {
        toast(t('common.linkCopied'));
        onClose();
      } else toast(t('error.server.title'));
    });

  const onCopy = () =>
    run(async () => {
      if (await copyLink(payload.url)) {
        toast(t('common.linkCopied'));
        onClose();
      } else toast(t('error.server.title'));
    });

  const onMore = () =>
    run(async () => {
      const r = await shareLink(payload);
      if (r === 'copied') toast(t('common.linkCopied'));
      if (r !== 'cancelled') onClose();
    });

  const onMakeImage = () =>
    run(async () => {
      if (!card) return;
      setMaking(true);
      try {
        // 그리기 코드는 처음 누를 때만 받는다
        const { renderShareCard } = await import('@/lib/shareCardCanvas');
        const blob = await renderShareCard(card);
        setImage({ blob, file: new File([blob], card.fileName, { type: 'image/png' }), url: URL.createObjectURL(blob) });
      } catch {
        toast(t('share.image.failed'));
      } finally {
        setMaking(false);
      }
    });

  const onDownload = () => {
    if (!image || !card) return;
    if (downloadImage(image.blob, card.fileName, card.kind)) {
      toast(t('share.imageSaved'));
      onClose();
    } else toast(t('share.image.failed'));
  };

  const onShareImage = () =>
    run(async () => {
      if (!image || !card) return;
      const r = await shareImage(image.file, { title: payload.title, text: card.shareText, url: card.link, kind: card.kind });
      if (r === 'shared') return onClose();
      if (r === 'failed') {
        // 파일 공유가 막히면(사용자 동작 만료 등) 웹에서는 내려받기로 대신한다
        if (imageDownloadAvailable()) onDownload();
        else toast(t('share.image.shareFailed'));
      }
    });

  if (image && card) {
    const fileShare = canShareImageFile();
    const download = imageDownloadAvailable();
    return (
      <BottomSheet open={open} onClose={onClose} title={t('share.image.sheetTitle')}>
        <img src={image.url} alt={t('share.image.previewAlt')} className="mx-auto block max-h-[46dvh] w-auto rounded-2xl border border-line" />
        <p className="mt-3 text-center text-xs leading-relaxed text-ink-3">{card.privacyNote}</p>
        {isInAppBrowser() && <p className="mt-1 text-center text-xs leading-relaxed text-ink-3">{t('share.image.longPressHint')}</p>}
        <div className="mt-4 space-y-2">
          {fileShare && (
            <Button block size="lg" onClick={onShareImage} disabled={busy}>
              {t('share.image.share')}
            </Button>
          )}
          {download && (
            <Button block size={fileShare ? 'md' : 'lg'} variant={fileShare ? 'secondary' : 'primary'} onClick={onDownload} disabled={busy}>
              {t('share.image.download')}
            </Button>
          )}
          <button type="button" onClick={() => setImage(null)} className="mx-auto block py-2 text-sm text-ink-3 underline underline-offset-2">
            {t('share.image.back')}
          </button>
        </div>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={t('share.sheetTitle')}>
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-4 py-3">
        {kakao && (
          <ShareOption label={t('share.kakao')} onClick={onKakao} disabled={busy} iconClassName="bg-[#FEE500] text-[#191919]">
            <MessageCircle className="size-6" fill="currentColor" aria-hidden />
          </ShareOption>
        )}
        {imageOption && (
          <ShareOption label={t('share.saveImage')} onClick={onMakeImage} disabled={busy}>
            <ImageDown className="size-6" aria-hidden />
          </ShareOption>
        )}
        <ShareOption label={t('share.copyLink')} onClick={onCopy} disabled={busy}>
          <Link2 className="size-6" aria-hidden />
        </ShareOption>
        {system && (
          <ShareOption label={t('share.moreOptions')} onClick={onMore} disabled={busy}>
            <Ellipsis className="size-6" aria-hidden />
          </ShareOption>
        )}
      </ul>
      {making && (
        <p className="text-center text-sm text-ink-2" role="status">
          {t('share.image.making')}
        </p>
      )}
      <p className="mt-1 text-center text-xs text-ink-3">{t('share.privacyNote')}</p>
    </BottomSheet>
  );
}

function ShareOption({ label, onClick, disabled, iconClassName, children }: { label: string; onClick: () => void; disabled?: boolean; iconClassName?: string; children: ReactNode }) {
  return (
    <li>
      <button type="button" onClick={onClick} disabled={disabled} className="flex w-[4.5rem] flex-col items-center gap-2 text-sm text-ink-2 disabled:opacity-60">
        <span className={cx('grid size-14 place-items-center rounded-full', iconClassName ?? 'bg-subtle text-ink')}>{children}</span>
        {label}
      </button>
    </li>
  );
}
