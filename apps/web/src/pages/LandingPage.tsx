import { useState } from 'react';
import { Link } from 'react-router';
import { Page } from '@/components/AppShell';
import { BasicsDialog } from '@/components/BasicsDialog';
import { Check, ChevronRight, GalleryVerticalEnd, HeartHandshake, MessageCircleQuestion, ScrollText, type LucideIcon } from 'lucide-react';
import { MoreMenu } from '@/components/MoreMenu';
import { MoonEmblem, Wordmark } from '@/components/Seal';
import { cx } from '@/components/ui';
import { t } from '@/lib/copy';
import { bizInfoCheckUrl, businessLine } from '@/lib/legal';
import { IS_TOSS } from '@/lib/platform';
import { isMember, useSession } from '@/lib/session';
import { BirthForm } from './BirthFormPage';

const BIZ_LINE = businessLine();
const BIZ_CHECK_URL = bizInfoCheckUrl();

/**
 * 첫 화면 — 다른 사주 서비스처럼 제목 한 줄 + 바로 입력하는 폼 + 다른 운세 버튼만 둔다.
 * 맨 위는 로고와 같은 밤하늘(초승달). 모바일은 위에서 아래로 — 밤하늘 아래 '사주가 처음이라면' 버튼으로 사주 기초를 연다.
 * PC 는 밤하늘 배너 하나에 왼쪽 문구·오른쪽 흰 입력 카드를 두고, 아래에 '볼 수 있는 것' 4열과 '이렇게 풀어 드려요' 단계를 둔다.
 */
export function LandingPage() {
  const [basics, setBasics] = useState(false);
  return (
    <div className="min-h-page pb-12 lg:pb-20">
      <div className="night-sky pb-14 lg:hidden">
        <header className="safe-top">
          <div className="mx-auto flex h-14 max-w-xl items-center justify-between px-5">
            <Wordmark night />
            <AuthButtons />
          </div>
        </header>
        <Hero className="mx-auto max-w-xl px-5 pt-2 text-center" />
        <div className="mt-4 flex justify-center px-5">
          <button type="button" onClick={() => setBasics(true)} className="inline-flex items-center gap-1 rounded-full border border-[#e8c47c]/40 px-4 py-2 text-sm font-medium text-[#f4ecd9]">
            사주가 처음이라면 사주 기초부터 보기
            <ChevronRight className="size-4 text-[#e8c47c]" aria-hidden />
          </button>
        </div>
      </div>

      <Page width="wide" className="lg:pt-10">
        <section className="lg:relative lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-center lg:gap-10 lg:p-10 xl:grid-cols-[minmax(0,1fr)_420px] xl:gap-12 xl:p-14">
          {/* PC 배너 바탕 — 문구와 입력 카드를 한 장의 밤하늘 위에 올린다 */}
          <div className="night-sky pointer-events-none absolute inset-0 hidden overflow-hidden rounded-[2rem] lg:block" aria-hidden>
            <MoonEmblem className="absolute -top-16 left-[28%] w-[380px] opacity-50" />
          </div>
          <PcHero onOpenBasics={() => setBasics(true)} />

          <div className="relative -mt-8 rounded-3xl border border-line bg-surface p-5 shadow-[0_12px_40px_rgba(3,6,18,0.18)] lg:mt-0 lg:p-8">
            <h2 className="mb-5 hidden text-xl font-bold lg:block">{t('landing.heroCta')}</h2>
            <BirthForm variant="embedded" />
          </div>
        </section>

        <PcFeatures />
        <PcSteps />

        <MoreMenu className="mt-10 lg:mt-12" />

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

function Hero({ className }: { className?: string }) {
  return (
    <div className={className}>
      <MoonEmblem className="mx-auto w-[230px] lg:mx-0 lg:w-[300px]" />
      <p className="mt-1 text-sm font-semibold tracking-wide text-[#e8c47c]">{t('landing.heroEyebrow')}</p>
      <h1 className="mt-2 font-serif text-[28px] font-semibold leading-[1.3] lg:text-[42px] lg:leading-[1.25]">
        {t('landing.heroTitle')
          .split('\n')
          .map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
      </h1>
      <p className="sky-text-2 mt-3 text-[16px] leading-relaxed lg:mt-4 lg:text-lg">{t('landing.heroSubtitle')}</p>
    </div>
  );
}

/**
 * PC 배너 왼쪽 문구 — 밤하늘 위라 data-theme="dark" 로 토큰을 밤하늘 값으로 바꿔 쓴다.
 * 점검 목록은 첫 화면 문구(landing.valueProps)의 제목을 그대로 쓴다.
 */
function PcHero({ onOpenBasics }: { onOpenBasics: () => void }) {
  const points = ['transparent', 'readable', 'timeUnknown'] as const;
  return (
    <div data-theme="dark" className="relative hidden text-ink lg:block">
      <p className="text-[15px] font-semibold text-gold">{t('landing.heroEyebrow')}</p>
      <h1 className="mt-4 font-serif text-[40px] font-bold xl:text-[52px] leading-[1.25] tracking-tight">
        {t('landing.heroTitle')
          .split('\n')
          .map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
      </h1>
      <p className="mt-5 max-w-[30rem] text-lg leading-relaxed text-ink-2">{t('landing.heroSubtitle')}</p>
      <ul className="mt-7 space-y-2.5 text-[15px]">
        {points.map((k) => (
          <li key={k} className="flex items-center gap-2.5">
            <Check className="size-[18px] shrink-0 text-gold" strokeWidth={2.2} aria-hidden />
            {t(`landing.valueProps.${k}.title`)}
          </li>
        ))}
      </ul>
      <button type="button" onClick={onOpenBasics} className="mt-8 inline-flex items-center gap-1 rounded-full border border-line-strong px-4 py-2 text-sm font-medium transition-colors hover:border-gold">
        사주가 처음이라면 사주 기초부터 보기
        <ChevronRight className="size-4 text-gold" aria-hidden />
      </button>
    </div>
  );
}

/** PC '달달사주에서 볼 수 있는 것' — 주요 메뉴 4개 (토스 첫 버전에는 타로·물어보기가 없다) */
const FEATURES: { key: 'saju' | 'compatibility' | 'tarot' | 'ask'; to: string; icon: LucideIcon }[] = [
  { key: 'saju', to: '/input', icon: ScrollText },
  { key: 'compatibility', to: '/compatibility', icon: HeartHandshake },
  { key: 'tarot', to: '/tarot', icon: GalleryVerticalEnd },
  { key: 'ask', to: '/ask', icon: MessageCircleQuestion },
];

function PcFeatures() {
  const items = FEATURES.filter((f) => !(IS_TOSS && (f.key === 'tarot' || f.key === 'ask')));
  return (
    <section className="mt-12 hidden lg:block" aria-labelledby="landing-features">
      <h2 id="landing-features" className="text-2xl font-bold">
        {t('landing.pc.featuresTitle')}
      </h2>
      <ul className="mt-5 grid grid-cols-4 gap-5">
        {items.map(({ key, to, icon: Icon }) => (
          <li key={key}>
            <Link to={to} className="flex h-full min-h-[220px] flex-col gap-3 rounded-3xl border border-line bg-surface p-7 transition-colors hover:border-line-strong">
              <span className="grid size-12 place-items-center rounded-2xl bg-earth-soft">
                <Icon className="size-6 text-gold" strokeWidth={1.8} aria-hidden />
              </span>
              <strong className="text-lg">{t(`landing.pc.features.${key}.title`)}</strong>
              <span className="text-sm leading-relaxed text-ink-2">{t(`landing.pc.features.${key}.body`)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** PC '이렇게 풀어 드려요' — 계산 → 구조 분석 → 풀이·리포트 순서 */
function PcSteps() {
  const steps = ['calc', 'analyze', 'report'] as const;
  return (
    <section className="mt-12 hidden lg:grid lg:grid-cols-12 lg:items-start lg:gap-6" aria-labelledby="landing-steps">
      <div className="col-span-5">
        <h2 id="landing-steps" className="text-2xl font-bold">
          {t('landing.sectionsPreviewTitle')}
        </h2>
        <p className="mt-3 text-base leading-relaxed text-ink-2">{t('landing.pc.stepsBody')}</p>
        <Link to="/accuracy" className="mt-4 inline-flex items-center gap-1 text-[15px] font-semibold text-ink-2 hover:text-ink">
          {t('landing.pc.accuracyLink')}
          <ChevronRight className="size-4 text-gold" aria-hidden />
        </Link>
      </div>
      <ol className="col-span-7 space-y-3">
        {steps.map((k, i) => (
          <li key={k} className="flex items-start gap-4 rounded-[1.25rem] border border-line bg-surface px-6 py-5">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-action font-bold text-on-action" aria-hidden>
              {i + 1}
            </span>
            <span>
              <strong className="block text-base">{t(`landing.pc.steps.${k}.title`)}</strong>
              <span className="mt-1 block text-sm leading-relaxed text-ink-2">{t(`landing.pc.steps.${k}.body`)}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** 모바일 첫 화면 위쪽 버튼 — 회원이면 내 운세로, 아니면 로그인·회원가입. 늘 밤하늘 위라 색을 고정한다 */
function AuthButtons() {
  const user = useSession((s) => s.user);
  const pill = 'inline-flex h-9 items-center rounded-full px-4 text-sm font-semibold';
  if (isMember(user)) {
    return (
      <Link to="/today" className={cx(pill, 'border border-[#e8c47c]/60 text-[#f4ecd9]')}>
        내 운세
      </Link>
    );
  }
  return (
    <div className="flex items-center gap-1.5">
      <Link to="/login" className={cx(pill, 'px-3 text-[#c9c1ae]')}>
        로그인
      </Link>
      <Link to="/signup" className={cx(pill, 'bg-[#e8c47c] text-[#060b24]')}>
        회원가입
      </Link>
    </div>
  );
}
