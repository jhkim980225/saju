import type { ReadingSection } from '@saju/shared';
import { Lock } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { t } from '@/lib/copy';
import { useReveal } from '@/lib/motion';
import { BasisNote, Button, ScoreBar, cx } from './ui';

/** 섹션 key → 카피 가이드의 기능 라벨/감성 제목 */
const SECTION_COPY: Record<string, string> = {
  overview: 'overview',
  personality: 'personality',
  wealth: 'wealth',
  love: 'love',
  career: 'career',
  health: 'health',
  daeun: 'daeun',
};

/**
 * 잠금 카드에 공개할 유료 목차 — 사주를 처음 보는 사람도 무엇을 읽게 되는지 알 수 있게.
 * 서버가 toc 를 내려 주지 않는 옛 응답에서만 쓴다. 본문에 실제로 있는 내용만 적는다
 */
const TOC: Record<string, string[]> = {
  wealth: ['재물이 모이는 방식과 새어 나가기 쉬운 곳', '재능을 수입으로 연결하는 방법', '나에게 맞는 재물 관리 습관'],
  love: ['연애할 때의 성향', '나와 잘 맞는 사람'],
  career: ['강점을 살리기 좋은 일과 분야', '조직형인지 독립형인지', '일에서 기회가 오는 방향'],
  health: ['오행의 균형으로 본 건강 관리 포인트', '챙기면 좋은 생활 습관'],
  tenGods: ['십성으로 본 성향과 동기', '사주에 없는 십성이 뜻하는 과제'],
  daeun: ['지금 지나는 대운', '대운별 흐름(10년 단위)', '시기별 기회와 주의할 점'],
  relations: ['글자 사이의 합·충'],
};

/** 카피 가이드에 없는 섹션의 짧은 라벨(섹션 바로가기 칩용) — 섹션 제목과 맞춰 정식 용어로 */
const SHORT_LABEL: Record<string, string> = {
  elements: '오행',
  yongsin: '용신',
  shinsal: '신살',
  tenGods: '십성',
  chart: '사주 원국',
  strength: '신강·신약',
  relations: '합·충',
  stages: '12운성',
  daeunContext: '대운',
  total: '총운',
  months: '월별 흐름',
  summary: '요약',
  strengths: '잘 맞는 점',
  cautions: '조율할 점',
  advice: '조언',
};

export function sectionLabels(s: ReadingSection): { label: string; title: string } {
  const key = SECTION_COPY[s.key];
  if (key) return { label: t(`result.sections.${key}.label`), title: t(`result.sections.${key}.title`) };
  if (/^year\d{4}$/.test(s.key)) {
    const year = Number(s.key.slice(4));
    // 10월 이후엔 다음 해 운세가 들어오므로 '올해'가 아니라 연도로 표기
    const label = year === new Date().getFullYear() ? t('result.sections.thisYear.label') : t('result.yearLabel', { year });
    return { label, title: t('result.sections.thisYear.title', { year }) };
  }
  // 나머지 섹션도 제목 위에 같은 모양의 분류 이름을 붙인다. 제목이 '용신: 나에게 필요한 기운'처럼
  // 분류 이름으로 시작하면 그 부분은 떼어 내 '용신' / '나에게 필요한 기운'으로 나눈다
  const short = SHORT_LABEL[s.key];
  if (!short || short === s.title) return { label: '', title: s.title };
  const m = s.title.startsWith(short) ? /^\s*[—:]\s*(.+)$/.exec(s.title.slice(short.length)) : null;
  return { label: short, title: m?.[1] ?? s.title };
}

/** 섹션 바로가기 칩 라벨 — 항상 비어 있지 않음 */
export function navLabel(s: ReadingSection): string {
  return sectionLabels(s).label || SHORT_LABEL[s.key] || s.title;
}

/** card: PC(lg↑)에서 회색 바탕 위 흰 카드로 그린다(모바일은 그대로 구분선 목록) — 사주 결과·신년운세·궁합 화면용 */
export function ReadingSectionCard({
  section,
  onUnlock,
  price,
  productName,
  compactLock,
  compactToc,
  card,
  preview,
  factLabel,
  lockBody,
  showLockedScore,
}: {
  section: ReadingSection;
  onUnlock?: (s: ReadingSection) => void;
  price?: string;
  /** 버튼에 적을 상품 이름 — 같은 화면에서 990원·9,900원 버튼이 섞여도 무엇을 사는지 보이게 */
  productName?: string;
  compactLock?: boolean;
  /** 한 줄 잠금 카드 아래에 서버가 내려 준 목차를 작게 이어 보여 준다 — 큰 잠금 카드를 한 장만 두는 화면에서 줄어든 섹션의 목차가 사라지지 않게 */
  compactToc?: boolean;
  card?: boolean;
  /** 잠긴 섹션에서 사실 한 줄(또는 옛 응답의 본문 미리보기)과 잠금 안내 사이에 보여 줄 무료 내용(대운 칸 등) */
  preview?: ReactNode;
  /** 잠긴 섹션의 사실 한 줄(section.lockFact) 위에 붙는 라벨. 기본값은 '내 사주에서 확인한 사실'이고 궁합 화면은 두 사람용 문구를 넘긴다 */
  factLabel?: string;
  /** 잠금 카드의 안내 문장. 값이 있으면 기본 문장('{섹션}의 풀이 전체를 이어서 읽을 수 있어요.')을 대신한다 */
  lockBody?: string;
  /** 잠긴 섹션에도 점수 막대를 그린다. 서버가 잠긴 응답에 점수를 무료로 남기는 화면(신년운세)에서만 켠다 */
  showLockedScore?: boolean;
}) {
  // 리포트 맨 앞 '한눈에 보기'(points)는 리포트가 정한 제목 그대로('한눈에 보는 서윤님')
  const { label, title } = section.points?.length ? { label: '', title: section.title } : sectionLabels(section);
  const locked = Boolean(section.locked);
  const revealRef = useReveal<HTMLElement>();
  // 서버가 목차를 주면 그걸 쓴다(신년운세·궁합처럼 같은 key 라도 내용이 다른 화면)
  // 서버가 빈 목차를 주거나 목차가 없는 옛 응답이면 고정 목차, 그것도 없으면 기본 한 줄을 쓴다
  const toc = (section.toc?.length ? section.toc : undefined) ?? TOC[section.key] ?? TOC[section.key.replace(/\d+/, '')] ?? [t('paywall.tocFallback')];
  // 잠긴 섹션의 사실 한 줄 — 서버가 이 사주에서 계산해 내려 준 문장이다. 없으면(옛 응답) 본문 미리보기를 그린다
  const fact = locked ? section.lockFact?.trim() || undefined : undefined;
  const factId = useId();
  const lockText = lockBody || (label ? t('paywall.lockBody', { section: label }) : t('paywall.lockBodyGeneric'));
  // 한 줄 잠금 카드에 붙이는 목차는 서버가 이 응답에 내려 준 것만 쓴다(고정 목차로 채우지 않는다)
  const serverToc = compactToc && section.toc?.length ? section.toc : undefined;
  return (
    <section
      ref={revealRef}
      id={`sec-${section.key}`}
      className={cx(
        'scroll-mt-28 border-t border-line py-8 first:border-t-0',
        card && 'lg:mt-5 lg:scroll-mt-8 lg:rounded-3xl lg:border lg:bg-surface lg:p-8 lg:first:border-t',
      )}
    >
      {label && <p className="text-sm font-semibold text-ink-3">{label}</p>}
      <h2 className={cx('mt-1 font-serif text-[22px] font-semibold leading-snug', card && 'lg:font-sans lg:font-bold')}>{title}</h2>
      {section.summary && <p className="mt-3 text-[17px] font-medium leading-relaxed text-ink-2">{section.summary}</p>}
      {!locked && section.points && section.points.length > 0 && (
        // 리포트 맨 앞 '한눈에 보기' — 표·용어보다 먼저 결론을 한 줄씩
        <dl className="mt-4 space-y-2.5 rounded-2xl border border-line bg-surface p-4">
          {section.points.map((k) => (
            <div key={k.label} className="grid grid-cols-[5.75rem_1fr] gap-3 text-[15px] leading-relaxed">
              <dt className="text-ink-3">{k.label}</dt>
              <dd className="text-ink">{k.text}</dd>
            </div>
          ))}
        </dl>
      )}
      {/* 잠긴 섹션의 점수는 그리지 않는다. 신년운세의 분야 점수처럼 서버가 무료로 정한 화면만 showLockedScore 로 켠다 */}
      {typeof section.score === 'number' && (!locked || showLockedScore) && (
        <div className="mt-4">
          <ScoreBar score={section.score} label={label} />
        </div>
      )}
      {/* 잠긴 섹션의 키워드는 그리지 않는다(등급 같은 유료 값이 섞일 수 있다. 서버도 지우지만 옛 응답 대비) */}
      {!locked && section.keywords && section.keywords.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2" aria-label={t('result.keywordsLabel')}>
          {section.keywords.map((k) => (
            <li key={k} className="rounded-full bg-subtle px-3 py-1 text-sm text-ink-2">
              {k}
            </li>
          ))}
        </ul>
      )}
      {fact ? (
        // 본문 미리보기 대신 이 사주만의 사실 한 줄을 상자로 보여 준다. 라벨과 문장을 한 묶음으로 읽게 한다
        <div role="group" aria-labelledby={factId} className="mt-5 min-w-0 rounded-2xl border border-line bg-surface px-4 py-3.5 lg:px-5 lg:py-4">
          <p id={factId} className="text-xs font-semibold text-ink-3">
            {factLabel || t('paywall.factLabel')}
          </p>
          <p className={cx('mt-1.5 break-words text-[17px] leading-[1.7] text-ink', card && 'lg:leading-[1.8]')}>{fact}</p>
        </div>
      ) : (
        // 열린 섹션의 본문. 잠겨 있는데 사실 한 줄이 없는 옛 응답은 받은 문단을 지금처럼 흐리게 끝낸다
        section.paragraphs.length > 0 && (
          <div className={cx('prose-reading mt-5', card && 'lg:[&_p]:leading-[1.8]', locked && 'fade-out-bottom max-h-40 overflow-hidden')}>
            {section.paragraphs.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        )
      )}
      {locked && preview}
      {!locked && section.tips && section.tips.length > 0 && (
        <ul className="mt-4 space-y-2">
          {section.tips.map((tip) => (
            <li key={tip} className="flex gap-2.5 text-[15px] leading-relaxed text-ink-2">
              <span className="mt-[9px] size-1.5 shrink-0 rounded-full bg-gold" aria-hidden />
              {tip}
            </li>
          ))}
        </ul>
      )}
      {/* 본문은 쉬운 말로만 쓰고, 명리 용어로 본 근거는 바로 아래 상자에 늘 보여 준다 */}
      {!locked && section.basis && <BasisNote>{section.basis}</BasisNote>}
      {locked && compactLock && (
        // 같은 상품의 잠금 카드는 화면에 한 번만 크게 보이고, 그다음부터는 한 줄로 줄인다
        <div className="mt-2 rounded-xl border border-line px-4 py-3 text-sm" aria-label={t('a11y.lockedSection')}>
          <div className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-start gap-2 text-ink-2">
              <Lock className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
              {lockText}
            </span>
            {onUnlock && (
              <button type="button" className="shrink-0 font-semibold text-gold underline underline-offset-4" onClick={() => onUnlock(section)}>
                {t('paywall.ctaNoPrice')}
              </button>
            )}
          </div>
          {serverToc && (
            // 목차가 한 줄뿐인 섹션도 어색하지 않게 제목 없이 줄만 잇는다
            <ul className="mt-2 space-y-1 pl-6 text-ink-2" aria-label={t('paywall.tocTitle')}>
              {serverToc.map((x) => (
                <li key={x} className="break-words">
                  · {x}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {locked && !compactLock && (
        <div className="mt-2 rounded-2xl border border-gold/40 bg-surface p-5" aria-label={t('a11y.lockedSection')}>
          <p className="flex items-center gap-2 font-semibold text-gold">
            <Lock className="size-4" aria-hidden />
            {t('paywall.lockTitle')}
          </p>
          <p className="mt-2 text-sm text-ink-2">{lockText}</p>
          <p className="mt-4 text-xs font-semibold text-ink-3">{t('paywall.tocTitle')}</p>
          <ul className="mt-2 space-y-1.5 text-[15px] text-ink">
            {toc.map((x) => (
              <li key={x}>· {x}</li>
            ))}
          </ul>
          {onUnlock && (
            <Button block className={cx('mt-5', card && 'lg:h-14 lg:text-[17px]')} onClick={() => onUnlock(section)}>
              {price ? (productName ? t('paywall.ctaProduct', { product: productName, price }) : t('paywall.cta', { price })) : t('paywall.ctaNoPrice')}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
