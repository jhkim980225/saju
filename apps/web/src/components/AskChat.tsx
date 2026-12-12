/**
 * AI 상담 대화방(/ask)의 조각 — 상담사 사진, 날짜 구분선, 상담사 말풍선 틀, 맞춤 질문 카드.
 * 상담사는 실제 인물이 아니라 AI 상담이라는 점을 머리말 부제와 입력창 아래 안내로 밝힌다.
 */
import { CHAT_CONTEXT_LABEL, CHAT_CONTEXT_OPTIONS } from '@saju/shared';
import { Moon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { t } from '@/lib/copy';
import { CHAT_CONTEXT_FIELDS, dateDividerLabel, type ChatContextField, type StoredChatContext } from '@/lib/askChat';
import { HERO_IMAGE } from './productCards';
import { cx } from './ui';

/** 상담사 동그란 사진 — 첫 화면 머리말 그림(HERO_IMAGE)을 얼굴 쪽으로 잘라 쓴다. 그림이 없으면 남색 원에 달 아이콘 */
export function CounselorAvatar({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  return (
    <span aria-hidden className={cx('relative block shrink-0 overflow-hidden rounded-full bg-[#060b24]', size === 'lg' ? 'size-12' : 'size-9')}>
      {HERO_IMAGE ? (
        // 그림(정사각형)의 얼굴 가운데가 대략 가로 52%·세로 40% 자리 — 1.8배로 키워 그 자리를 원 가운데에 맞춘다
        <img src={HERO_IMAGE} alt="" decoding="async" className="absolute left-[-44%] top-[-22%] w-[180%] max-w-none" />
      ) : (
        <Moon className="absolute inset-0 m-auto size-1/2 text-[#f3d98b]" />
      )}
    </span>
  );
}

/** 날짜 구분선 — '12월 13일 일요일' */
export function DateDivider({ dateKey }: { dateKey: string }) {
  return (
    <li role="separator" aria-label={dateDividerLabel(dateKey)} className="flex items-center gap-3 py-1 text-xs text-ink-3">
      <span className="h-px flex-1 bg-line" />
      <span aria-hidden className="rounded-full bg-subtle px-3 py-1">
        {dateDividerLabel(dateKey)}
      </span>
      <span className="h-px flex-1 bg-line" />
    </li>
  );
}

/** 상담사 쪽 줄 — 왼쪽에 작은 사진, 위에 이름 */
export function CounselorRow({ children, footer, className }: { children: ReactNode; footer?: ReactNode; className?: string }) {
  return (
    <div className={cx('flex items-start gap-2', className)}>
      <CounselorAvatar />
      <div className="min-w-0 max-w-[82%]">
        <p className="mb-1 text-xs font-medium text-ink-3">{t('ask.room.name')}</p>
        {children}
        {footer}
      </div>
    </div>
  );
}

export const counselorBubbleClass = 'whitespace-pre-line rounded-2xl rounded-tl-md border border-line bg-surface px-4 py-3 text-[15px] leading-relaxed';

/**
 * 맞춤 질문 카드 — 곁에 있는 사람·하는 일·가장 궁금한 것을 차례로 묻는다(진행 막대).
 * 답할 때마다 onAnswer 로 저장하고, 마지막 답을 고르면 onDone.
 */
export function ContextQuiz({ value, onAnswer, onDone }: { value: StoredChatContext; onAnswer: (field: ChatContextField, option: string) => void; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const field = CHAT_CONTEXT_FIELDS[step]!;
  const labels = CHAT_CONTEXT_LABEL[field] as Record<string, string>;
  const total = CHAT_CONTEXT_FIELDS.length;
  return (
    <CounselorRow footer={<p className="mt-1.5 text-xs text-ink-3">{t('ask.context.note')}</p>}>
      <section aria-label={t('ask.context.progress', { current: step + 1, total })} className="rounded-2xl rounded-tl-md border border-line bg-surface p-4">
        <p className="text-sm text-ink-2">{t('ask.context.intro')}</p>
        <div className="mt-3 flex items-center gap-2">
          <div role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={step + 1} aria-label={t('ask.context.progress', { current: step + 1, total })} className="flex flex-1 gap-1">
            {CHAT_CONTEXT_FIELDS.map((f, i) => (
              <span key={f} className={cx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-action' : 'bg-line')} />
            ))}
          </div>
          <span className="tabular text-xs text-ink-3">
            {step + 1}/{total}
          </span>
        </div>
        <p className="mt-3 text-[15px] font-semibold">{t(`ask.context.${field}`)}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {CHAT_CONTEXT_OPTIONS[field].map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={value[field] === o}
              onClick={() => {
                onAnswer(field, o);
                if (step + 1 < total) setStep(step + 1);
                else onDone();
              }}
              className={cx(
                'inline-flex min-h-10 items-center rounded-full border px-3.5 text-sm font-medium',
                value[field] === o ? 'border-action bg-action text-on-action' : 'border-line-strong bg-surface text-ink-2 hover:bg-subtle',
              )}
            >
              {labels[o]}
            </button>
          ))}
        </div>
      </section>
    </CounselorRow>
  );
}
