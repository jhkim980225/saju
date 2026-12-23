import type { ChatCounselor, ChatMessageDto } from '@saju/shared';
import { Copy } from 'lucide-react';
import { CounselorRow, counselorBubbleClass } from '@/components/AskChat';
import { toast } from '@/components/Toast';
import { timeLabel } from '@/lib/askChat';
import { t } from '@/lib/copy';

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(t('ask.room.copied'));
  } catch {
    toast(t('ask.room.copyFailed'));
  }
}

/** 대화 한 줄 — 내 질문은 오른쪽 말풍선, 상담사 답은 사진·이름과 함께 왼쪽 말풍선(아래에 시각·복사) */
export function ChatMessage({ message: m, counselor }: { message: ChatMessageDto; counselor: ChatCounselor }) {
  if (m.role === 'user') {
    return (
      <li data-msg className="animate-dot flex flex-col items-end">
        <div data-bubble className="max-w-[82%] whitespace-pre-line rounded-2xl rounded-tr-md bg-action px-4 py-3 text-[15px] leading-relaxed text-on-action">
          {m.content}
        </div>
        <time dateTime={m.createdAt} className="mt-1 text-[11px] text-ink-3">
          {timeLabel(m.createdAt)}
        </time>
      </li>
    );
  }
  return (
    <li data-msg className="animate-dot">
      <CounselorRow
        counselor={counselor}
        footer={
          <div className="mt-1 flex items-center gap-2 text-[11px] text-ink-3">
            <time dateTime={m.createdAt}>{timeLabel(m.createdAt)}</time>
            <button type="button" onClick={() => void copyText(m.content)} aria-label={t('ask.room.copy')} className="inline-flex h-6 items-center gap-1 rounded-full px-1.5 hover:bg-subtle">
              <Copy className="size-3.5" aria-hidden />
              {t('ask.room.copy')}
            </button>
          </div>
        }
      >
        <div data-bubble className={counselorBubbleClass}>
          {m.content}
        </div>
      </CounselorRow>
    </li>
  );
}
