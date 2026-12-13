/**
 * 상담사 사진과 소개 — 진(사주·물어보기), 연(궁합), 서(타로), 몽(꿈해몽).
 * 상담사는 실제 인물이 아니라 AI 상담사이며, 소개 문구(ko.json 의 counselors.<키>.intro)에 그 사실을 적는다.
 */
import { Moon } from 'lucide-react';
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
