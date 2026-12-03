import type { ReadingDto } from '@saju/shared';
import { t } from '@/lib/copy';
import { Card } from './ui';

/**
 * '서로 끌리는 상대' 그림 카드 — 일간과 천간합을 이루는 천간의 성향을 이성 인물 그림으로 보여 준다.
 * 그림 파일은 src/assets/match/<천간>-<성별>.webp 이다(예: gi-female.webp). 파일이 없는 조합은 카드를 그리지 않는다.
 */
export const STEM_IMAGE_KEYS = ['gap', 'eul', 'byeong', 'jeong', 'mu', 'gi', 'gyeong', 'sin', 'im', 'gye'] as const;

const IMAGES = import.meta.glob<string>('../assets/match/*.webp', { eager: true, query: '?url', import: 'default' });

export function idealMatchImage(stemIndex: number, gender: 'male' | 'female', images: Record<string, string> = IMAGES): string | undefined {
  const key = STEM_IMAGE_KEYS[stemIndex];
  return key ? images[`../assets/match/${key}-${gender}.webp`] : undefined;
}

export function IdealMatchCard({ match, images }: { match: NonNullable<ReadingDto['idealMatch']>; images?: Record<string, string> }) {
  const src = idealMatchImage(match.stemIndex, match.gender, images);
  if (!src) return null;
  return (
    // PC(lg↑): 왼쪽에 그림, 오른쪽에 설명을 두는 가로 카드(모바일은 위에서 아래로)
    <Card as="section" className="mb-6 lg:mb-0 lg:mt-5 lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:grid-rows-[1fr_auto_auto_auto_1fr] lg:gap-x-8 lg:p-8">
      <h2 className="font-semibold lg:col-start-2 lg:self-end lg:text-sm lg:text-gold">{t('result.idealMatch.title')}</h2>
      <img
        src={src}
        alt={t('result.idealMatch.alt', { name: match.name, who: t(`result.idealMatch.${match.gender}`) })}
        loading="lazy"
        decoding="async"
        width={768}
        height={1024}
        className="mx-auto mt-4 aspect-[3/4] w-full max-w-xs rounded-xl bg-subtle object-cover lg:col-start-1 lg:row-span-5 lg:row-start-1 lg:mt-0"
      />
      <p className="mt-4 font-semibold lg:col-start-2 lg:mt-2 lg:text-lg">
        {match.name} · {match.title}
      </p>
      <p className="mt-1 text-sm text-ink-2 lg:col-start-2 lg:text-[15px] lg:leading-relaxed">{match.summary}</p>
      <p className="mt-3 text-xs leading-relaxed text-ink-3 lg:col-start-2">{t('result.idealMatch.note')}</p>
    </Card>
  );
}
