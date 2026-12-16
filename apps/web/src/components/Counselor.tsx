/**
 * 상담사 사진과 소개 — 물어보기의 다섯(진·연·재·몽·도), 궁합의 연, 타로의 서, 꿈해몽의 몽.
 * 상담사는 실제 인물이 아니라 AI 상담사이며, 소개 문구(ko.json 의 counselors.<키>.intro, 물어보기는 'AI 상담사' 표시)에 그 사실을 적는다.
 * 오늘의 운세에서 상담으로 이어지는 카드(FortuneCounselorCard)도 여기 둔다.
 */
import { COUNSELOR_PERSONAS, type DailyFortuneDto } from '@saju/shared';
import { ChevronRight, Moon } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import { counselorPath, counselorVars, fortuneCounselor, hasBatchim } from '@/lib/askChat';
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

/**
 * 오늘의 운세 → 상담 — 총운을 뺀 분야 가운데 점수가 가장 높은 분야를 맡는 상담사(counselorForField, 없으면 진)를
 * 사진·이름·말투가 드러나는 한 줄과 함께 보여 주고, 누르면 그 상담사 방으로 간다(첫 추천 질문이 오늘의 운세를 더 묻는 질문).
 * 질문을 자동으로 보내지 않는다(질문권이 든다).
 */
export function FortuneCounselorCard({ daily, className }: { daily: Pick<DailyFortuneDto, 'categories'>; className?: string }) {
  const titleId = useId();
  const { field, counselor } = fortuneCounselor(daily);
  const persona = COUNSELOR_PERSONAS[counselor];
  const vars = counselorVars(counselor);
  const label = field ? daily.categories.find((c) => c.key === field)?.label : undefined;
  return (
    <section aria-labelledby={titleId} data-fortune-counselor={counselor} className={cx('rounded-2xl border border-line bg-surface p-5', className)}>
      <h3 id={titleId} className="font-semibold">
        {t('ask.fortuneCard.title')}
      </h3>
      <p className="mt-1 text-sm leading-relaxed text-ink-3">{label ? t('ask.fortuneCard.body', { ...vars, label, labelGa: hasBatchim(label) ? '이' : '가' }) : t('ask.fortuneCard.bodyGeneral', vars)}</p>
      <div className="mt-4 flex items-start gap-3">
        <CounselorAvatar counselor={counselor} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">
            {persona.name}
            <span className="ml-1.5 text-xs font-medium text-ink-3">
              {t('ask.list.aiBadge')} · {persona.specialty}
            </span>
          </p>
          <p className="mt-1.5 rounded-2xl rounded-tl-md bg-subtle px-3.5 py-2.5 text-[15px] leading-relaxed">{t(`ask.fortuneCard.line.${counselor}`)}</p>
        </div>
      </div>
      <Link to={counselorPath(counselor, { fromToday: true })} className="mt-4 flex h-12 items-center justify-center gap-1 rounded-full bg-action px-4 font-semibold text-on-action">
        {t('ask.fortuneCard.cta', vars)}
        <ChevronRight className="size-4" aria-hidden />
      </Link>
      <p className="mt-2 text-center text-xs leading-relaxed text-ink-3">{t('ask.fortuneCard.note')}</p>
    </section>
  );
}
