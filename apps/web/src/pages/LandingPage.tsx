import { useState } from 'react';
import { Link } from 'react-router';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Page } from '@/components/AppShell';
import { BasicsDialog } from '@/components/BasicsDialog';
import { FortuneDraw } from '@/components/FortuneDraw';
import { MoreMenu } from '@/components/MoreMenu';
import { FreeBanners, ProductCardGrid } from '@/components/ProductCardGrid';
import { HERO_IMAGE } from '@/components/productCards';
import { MoonEmblem, Wordmark } from '@/components/Seal';
import { cx } from '@/components/ui';
import { t } from '@/lib/copy';
import { bizInfoCheckUrl, businessLine } from '@/lib/legal';
import { isMember, useSession } from '@/lib/session';
import { BirthForm } from './BirthFormPage';

const BIZ_LINE = businessLine();
const BIZ_CHECK_URL = bizInfoCheckUrl();
/** 머리말의 '무료로 내 사주 보기'가 내려가는 입력 카드 위치 */
const FORM_ANCHOR = 'saju-form';

/**
 * 첫 화면 — PC 도 가운데 480px 모바일 틀이라 한 가지 배치만 쓴다(docs/decisions/2026-12-mobile-frame.md).
 * 위에서 아래로: 밤하늘 머리말(제목 한 줄·입력으로 내려가는 버튼) → 그림 상품 카드 2열 격자 → 무료 배너 2개
 * → 무료 사주 입력 폼 → 풀이 순서 설명 → 다른 운세 → 자주 묻는 질문 → 사업자 정보.
 */
export function LandingPage() {
  const [basics, setBasics] = useState(false);
  return (
    <div className="min-h-page pb-12">
      <div className={cx('night-sky relative overflow-hidden', HERO_IMAGE ? 'pb-7' : 'pb-8')}>
        {HERO_IMAGE && (
          <>
            {/* 웹툰 표지처럼 인물 그림을 머리말 전체에 깔고, 아래로 갈수록 밤하늘 남색으로 덮어 글자를 읽기 쉽게 한다 */}
            <img src={HERO_IMAGE} alt="" fetchPriority="high" decoding="async" className="absolute inset-x-0 top-0 h-[460px] w-full object-cover object-[45%_15%]" />
            <div aria-hidden className="absolute inset-x-0 top-0 h-[460px] bg-[linear-gradient(to_bottom,rgba(6,11,36,0.55)_0%,rgba(6,11,36,0)_18%,rgba(6,11,36,0)_45%,rgba(6,11,36,0.85)_78%,#060b24_100%)]" />
          </>
        )}
        <header className="safe-top relative">
          <div className="mx-auto flex h-14 max-w-xl items-center justify-between px-5">
            <Wordmark night />
            <AuthButtons />
          </div>
        </header>
        <Hero className={cx('relative mx-auto max-w-xl px-5 text-center', HERO_IMAGE && 'pt-[250px]')} />
        <div className="relative mt-5 flex flex-col items-center gap-2 px-5">
          <a href={`#${FORM_ANCHOR}`} className="inline-flex h-12 items-center gap-1 rounded-full bg-[#e8c47c] px-6 text-[15px] font-semibold text-[#060b24] shadow-[0_6px_24px_rgba(232,196,124,0.35)]">
            {t('landing.formTitle')}
            <ChevronDown className="size-4" aria-hidden />
          </a>
          <button type="button" onClick={() => setBasics(true)} className="inline-flex items-center gap-1 px-3 py-1.5 text-sm font-medium text-[#c9c1ae]">
            사주가 처음이라면 사주 기초부터 보기
            <ChevronRight className="size-4 text-[#e8c47c]" aria-hidden />
          </button>
        </div>
      </div>
      <FortuneDraw />

      <Page width="wide">
        <ProductCardGrid className="mt-7" />
        <FreeBanners className="mt-9" />

        <section id={FORM_ANCHOR} aria-labelledby="landing-form-title" className="mt-9 scroll-mt-4 rounded-3xl border border-line bg-surface p-5 shadow-[0_12px_40px_rgba(3,6,18,0.10)]">
          <h2 id="landing-form-title" className="mb-4 text-lg font-semibold">
            {t('landing.formTitle')}
          </h2>
          <BirthForm variant="embedded" />
        </section>

        <Steps />
        <MoreMenu className="mt-10" />
        <Faq />

        <footer className="mt-12 space-y-2 border-t border-line pt-6 text-xs leading-relaxed text-ink-3">
          <p>{t('disclaimer.standard')}</p>
          <p className="flex flex-wrap gap-x-3 gap-y-1">
            <Link to="/legal/terms" className="underline">
              {t('my.terms')}
            </Link>
            <Link to="/legal/privacy" className="underline">
              {t('my.privacy')}
            </Link>
            <Link to="/legal/refund" className="underline">
              {t('my.refund')}
            </Link>
            <Link to="/store" className="underline">
              {t('my.productInfo')}
            </Link>
          </p>
          {/* 전자상거래법상 첫 화면에 표시할 사업자 정보 — apps/web/.env 의 VITE_BIZ_* 가 있을 때만 */}
          {BIZ_LINE && (
            <p>
              {BIZ_LINE}
              {BIZ_CHECK_URL && (
                <>
                  {' · '}
                  <a href={BIZ_CHECK_URL} target="_blank" rel="noopener noreferrer" className="underline">
                    {t('my.bizCheck')}
                  </a>
                </>
              )}
            </p>
          )}
        </footer>
      </Page>
      <BasicsDialog open={basics} onClose={() => setBasics(false)} />
    </div>
  );
}

/** 밤하늘 머리말 — 머리말 그림(HERO_IMAGE)이 있으면 그림 아래쪽에 글자를 올리고, 없으면 달 그림을 작게 둔다 */
function Hero({ className }: { className?: string }) {
  return (
    <div className={className}>
      {!HERO_IMAGE && <MoonEmblem className="mx-auto w-[150px]" />}
      <p className="mt-1 text-sm font-semibold tracking-wide text-[#e8c47c]">{t('landing.heroEyebrow')}</p>
      <h1 className={cx('mt-1.5 font-serif font-semibold leading-[1.3]', HERO_IMAGE ? 'text-[30px] [text-shadow:0_2px_12px_rgba(6,11,36,0.8)]' : 'text-[26px]')}>
        {t('landing.heroTitle')
          .split('\n')
          .map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
      </h1>
      <p className="sky-text-2 mt-2.5 text-[15px] leading-relaxed">{t('landing.heroSubtitle')}</p>
    </div>
  );
}

/** '이렇게 풀어 드려요' — 계산 → 구조 분석 → 풀이·리포트 순서와 계산 방법 공개 화면 링크 */
function Steps() {
  const steps = ['calc', 'analyze', 'report'] as const;
  return (
    <section className="mt-10" aria-labelledby="landing-steps">
      <h2 id="landing-steps" className="text-lg font-semibold">
        {t('landing.sectionsPreviewTitle')}
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-ink-2">{t('landing.stepsBody')}</p>
      <ol className="mt-3 space-y-2">
        {steps.map((k, i) => (
          <li key={k} className="flex items-start gap-3 rounded-2xl border border-line bg-surface px-4 py-3.5">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-action text-sm font-bold text-on-action" aria-hidden>
              {i + 1}
            </span>
            <span>
              <strong className="block text-[15px]">{t(`landing.steps.${k}.title`)}</strong>
              <span className="mt-0.5 block text-sm leading-relaxed text-ink-2">{t(`landing.steps.${k}.body`)}</span>
            </span>
          </li>
        ))}
      </ol>
      <Link to="/accuracy" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-ink-2 hover:text-ink">
        {t('landing.accuracyLink')}
        <ChevronRight className="size-4 text-gold" aria-hidden />
      </Link>
    </section>
  );
}

/** 자주 묻는 질문 — 접고 펴는 목록. 답에 근거 화면이 있으면 링크를 붙인다 */
const FAQ: { key: string; link?: { to: string; label: string } }[] = [
  { key: 'price', link: { to: '/store', label: t('my.productInfo') } },
  { key: 'accuracy', link: { to: '/accuracy', label: t('landing.accuracyLink') } },
  { key: 'timeUnknown' },
  { key: 'lunar' },
  { key: 'privacy', link: { to: '/legal/privacy', label: t('my.privacy') } },
  { key: 'refund', link: { to: '/legal/refund', label: t('landing.refundLink') } },
];

function Faq() {
  return (
    <section className="mt-10" aria-labelledby="landing-faq">
      <h2 id="landing-faq" className="text-lg font-semibold">
        {t('landing.faqTitle')}
      </h2>
      <div className="mt-3 divide-y divide-line rounded-2xl border border-line bg-surface">
        {FAQ.map(({ key, link }) => (
          <details key={key} className="group px-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
              {t(`landing.faq.${key}.q`)}
              <ChevronDown className="size-5 shrink-0 text-ink-3 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="pb-4 text-sm leading-relaxed text-ink-2">
              <p>{t(`landing.faq.${key}.a`)}</p>
              {link && (
                <Link to={link.to} className="mt-2 inline-flex items-center gap-0.5 font-semibold text-ink-2 underline underline-offset-2 hover:text-ink">
                  {link.label}
                </Link>
              )}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}

/** 첫 화면 위쪽 버튼 — 회원이면 내 운세로, 아니면 로그인·회원가입. 늘 밤하늘 위라 색을 고정한다 */
function AuthButtons() {
  const user = useSession((s) => s.user);
  const pill = 'inline-flex h-9 items-center rounded-full px-4 text-sm font-semibold';
  if (isMember(user)) {
    return (
      <Link to="/today" className={cx(pill, 'border border-[#e8c47c]/60 bg-[#060b24]/55 text-[#f4ecd9] backdrop-blur-sm')}>
        내 운세
      </Link>
    );
  }
  return (
    <div className="flex items-center gap-1.5">
      <Link to="/login" className={cx(pill, 'bg-[#060b24]/55 px-3.5 text-[#f4ecd9] backdrop-blur-sm')}>
        로그인
      </Link>
      <Link to="/signup" className={cx(pill, 'bg-[#e8c47c] text-[#060b24]')}>
        회원가입
      </Link>
    </div>
  );
}
