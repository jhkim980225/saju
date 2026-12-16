/**
 * 상담사 사진과 소개 — 물어보기의 넷(진·재·몽·도), 궁합의 연, 타로의 서, 꿈해몽의 몽.
 * 상담사는 실제 인물이 아니라 AI 상담사이며, 소개 문구(ko.json 의 counselors.<키>.intro, 물어보기는 'AI 상담사' 표시)에 그 사실을 적는다.
 * 오늘의 운세에서 상담으로 이어지는 카드(FortuneCounselorCard)도 여기 둔다.
 */
import { COUNSELOR_PERSONAS, type DailyFortuneDto } from '@saju/shared';
import { ChevronRight, Moon } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import { counselorPath, counselorVars, hasBatchim, topCategory } from '@/lib/askChat';
import { useVisibleCounselors } from '@/lib/counselorVisibility';
import { t } from '@/lib/copy';
import { COUNSELOR_IMAGES, type CounselorKey } from './productCards';
import { cx } from './ui';

/**
 * 그림마다 얼굴 자리가 달라서 원 안에 잘라 넣는 위치를 따로 둔다.
 * scale: 그림을 원 지름의 몇 배로 키울지, x·y: 얼굴 가운데의 그림 안 비율(0~1) — 이 점을 원 가운데에 맞춘다.
 */
const FACE: Record<CounselorKey, { scale: number; x: number; y: number }> = {
  jin: { scale: 1.8, x: 0.522, y: 0.4 },
  yeon: { scale: 2.2, x: 0.45, y: 0.31 },
  seo: { scale: 3, x: 0.54, y: 0.245 },
  mong: { scale: 2, x: 0.46, y: 0.28 },
  // 재·도는 아직 그림이 없어 달 아이콘으로 나온다. 아래 값은 임시이며, 그림(counselor-jae.webp·counselor-do.webp)이 들어오면 얼굴 자리에 맞춘다(docs/COUNSELOR_ART.md)
  jae: { scale: 2, x: 0.5, y: 0.3 },
  do: { scale: 2, x: 0.5, y: 0.3 },
};

const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;

/** 상담사 동그란 사진 — 그림을 얼굴 쪽으로 잘라 쓴다. 그림이 없으면 남색 원에 달 아이콘 */
export function CounselorAvatar({ counselor = 'jin', size = 'sm' }: { counselor?: CounselorKey; size?: 'sm' | 'lg' }) {
  const src = COUNSELOR_IMAGES[counselor];
  const f = FACE[counselor];
  return (
    <span aria-hidden data-counselor={counselor} className={cx('relative block shrink-0 overflow-hidden rounded-full bg-[#060b24]', size === 'lg' ? 'size-12' : 'size-9')}>
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute max-w-none"
          style={{ width: pct(f.scale), left: pct(0.5 - f.x * f.scale), top: pct(0.5 - f.y * f.scale) }}
        />
      ) : (
        <Moon className="absolute inset-0 m-auto size-1/2 text-[#f3d98b]" />
      )}
    </span>
  );
}

/** 화면 머리말·안내 영역에 넣는 상담사 한 줄 — 동그란 사진, 이름, 'AI 상담사' 소개 */
export function CounselorIntro({ counselor, className }: { counselor: CounselorKey; className?: string }) {
  return (
    <div data-counselor-intro={counselor} className={cx('flex items-center gap-3', className)}>
      <CounselorAvatar counselor={counselor} size="lg" />
      <p className="min-w-0 text-sm leading-snug">
        <span className="block text-[15px] font-semibold text-ink">{t(`counselors.${counselor}.name`)}</span>
        <span className="block break-keep text-ink-3">{t(`counselors.${counselor}.intro`)}</span>
      </p>
    </div>
  );
}

/** 운세 → 상담 카드의 안내 문장 — 가장 좋은 분야가 있으면 그 분야를 짚는다 */
export function fortuneCardBody(label: string | null | undefined): string {
  return label ? t('ask.fortuneCard.body', { label, labelGa: hasBatchim(label) ? '이' : '가' }) : t('ask.fortuneCard.bodyGeneral');
}

/**
 * 오늘의 운세 → 상담 — 상담사 넷을 말투 유형과 그 말투로 쓴 한 줄과 함께 보여 주고, 사용자가 고른 상담사 방으로 간다.
 * 상담사는 분야가 아니라 말투 유형으로 나뉘고 모두 모든 분야를 받는다(2026-12-16). 오늘 가장 좋은 분야는 대화방이
 * 같은 운세로 다시 정해 인사와 첫 추천 질문('오늘의 ○○운을 더 자세히 알고 싶어요', ?from=today)으로 이어 간다.
 * 질문을 자동으로 보내지 않는다(질문권이 든다).
 */
export function FortuneCounselorCard({ daily, className }: { daily: Pick<DailyFortuneDto, 'categories'>; className?: string }) {
  const titleId = useId();
  const field = topCategory(daily);
  const label = field ? daily.categories.find((c) => c.key === field)?.label : undefined;
  // 관리자가 숨긴 상담사는 뺀다(받지 못하면 넷 모두)
  const visible = useVisibleCounselors();
  return (
    <section aria-labelledby={titleId} data-fortune-counselor className={cx('rounded-2xl border border-line bg-surface p-5', className)}>
      <h3 id={titleId} className="font-semibold">
        {t('ask.fortuneCard.title')}
      </h3>
      <p className="mt-1 text-sm leading-relaxed text-ink-3">{fortuneCardBody(label)}</p>
      <ul className="mt-4 space-y-2">
        {visible.map((c) => {
          const persona = COUNSELOR_PERSONAS[c];
          return (
            <li key={c}>
              <Link
                to={counselorPath(c, { fromToday: true })}
                aria-label={t('ask.fortuneCard.pick', { ...counselorVars(c), style: persona.style })}
                className="flex items-start gap-3 rounded-2xl border border-line px-3.5 py-3 hover:bg-subtle"
              >
                <CounselorAvatar counselor={c} size="lg" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold">
                    {persona.name}
                    <span className="ml-1.5 text-xs font-medium text-ink-3">
                      {t('ask.list.aiBadge')} · {persona.style}
                    </span>
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed text-ink-2">{t(`ask.fortuneCard.line.${c}`)}</span>
                </span>
                <ChevronRight className="mt-3 size-4 shrink-0 text-ink-3" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-center text-xs leading-relaxed text-ink-3">{t('ask.fortuneCard.note')}</p>
    </section>
  );
}
