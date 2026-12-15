import { useState } from 'react';
import { Link } from 'react-router';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Page } from '@/components/AppShell';
import { BasicsDialog } from '@/components/BasicsDialog';
import { BottomSheet } from '@/components/BottomSheet';
import { FortuneDraw } from '@/components/FortuneDraw';
import { MoreMenu } from '@/components/MoreMenu';
import { FreeBanners, ProductCardGrid } from '@/components/ProductCardGrid';
import { HeaderActions } from '@/components/HeaderActions';
import { HERO_IMAGE } from '@/components/productCards';
import { MoonEmblem, Wordmark } from '@/components/Seal';
import { Button, cx } from '@/components/ui';
import { useProfiles } from '@/hooks/queries';
import { t } from '@/lib/copy';
import { pickProfile } from '@/lib/freeFortune';
import { bizInfoCheckUrl, footerBusinessLine } from '@/lib/legal';
import { STORAGE_KEYS, storage } from '@/lib/storage';
import { BirthForm } from './BirthFormPage';

const BIZ_LINE = footerBusinessLine();
const BIZ_CHECK_URL = bizInfoCheckUrl();
/** '무료로 내 사주 보기' 카드 id */
const FORM_ANCHOR = 'saju-form';

/**
 * 첫 화면 — PC 도 가운데 480px 모바일 틀이라 한 가지 배치만 쓴다(docs/decisions/2026-12-mobile-frame.md).
 * 위에서 아래로: 밤하늘 머리말(인물 '진' 그림 + 그 아래 오늘의 운세 뽑기 점통, 제목은 sr-only) → 그림 상품 카드 2열 격자 → 무료 배너 2개
 * → '무료로 내 사주 보기' 카드(버튼을 누르면 사주 입력 팝업) → 풀이 순서 설명 → 다른 운세 → 자주 묻는 질문 → 사업자 정보.
 */
export function LandingPage() {
  const [basics, setBasics] = useState(false);
  /** 점통 팝업에서 방금 생년월일을 넣었다 — 아래 카드를 바로 '내 사주 풀이 보기'로 바꾼다 */
  const [registered, setRegistered] = useState(false);
  return (
    <div className="min-h-page pb-12">
      <div className={cx('night-sky relative overflow-hidden', HERO_IMAGE ? 'pb-7' : 'pb-8')}>
        {HERO_IMAGE && (
          <>
            {/* 웹툰 표지처럼 인물(진) 그림을 머리말 전체에 깔고, 아래쪽은 그림 자체를 투명하게 지워 밤하늘 배경과 경계선 없이 이어지게 한다.
                위쪽만 남색을 살짝 덮어 로고·버튼을 읽기 쉽게 한다 */}
            <img src={HERO_IMAGE} alt="" fetchPriority="high" decoding="async" className="absolute inset-x-0 top-0 h-[520px] w-full object-cover object-[45%_15%] [mask-image:linear-gradient(to_bottom,#000_0%,#000_55%,transparent_100%)]" />
            <div aria-hidden className="absolute inset-x-0 top-0 h-[120px] bg-[linear-gradient(to_bottom,rgba(6,11,36,0.55),rgba(6,11,36,0))]" />
          </>
        )}
        <header className="safe-top relative">
          <div className="mx-auto flex h-14 max-w-xl items-center justify-between px-5">
            <Wordmark night />
            {/* 로그인·회원가입(회원은 내 운세)은 ☰ 마이페이지 패널 안으로 옮겼다 */}
            <HeaderActions variant="night" />
          </div>
        </header>
        {/* 머리말 문구와 '무료로 내 사주 보기' 버튼은 빼고(2026-12-13 운영자 요청), 인물(진) 그림 아래쪽에 오늘의 운세 뽑기 점통을 바로 얹는다.
            제목은 화면 읽기 프로그램과 검색용으로만 남긴다 */}
        <h1 className="sr-only">{t('landing.heroTitle')}</h1>
        {!HERO_IMAGE && <MoonEmblem className="relative mx-auto w-[150px]" />}
        <FortuneDraw inHero className={HERO_IMAGE ? 'pt-[290px]' : 'pt-4'} onRegistered={() => setRegistered(true)} />
        <div className="relative mt-1 flex flex-col items-center gap-2 px-5">
          <button type="button" onClick={() => setBasics(true)} className="inline-flex items-center gap-1 px-3 py-1.5 text-sm font-medium text-[#c9c1ae]">
            사주가 처음이라면 사주 기초부터 보기
            <ChevronRight className="size-4 text-[#e8c47c]" aria-hidden />
          </button>
        </div>
      </div>

      <Page width="wide">
        <ProductCardGrid className="mt-7" />
        <FreeBanners className="mt-9" />

        <SajuEntryCard registered={registered} />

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

/**
 * '무료로 내 사주 보기' 카드 — 2026-12-15 까지는 이 자리에 입력 폼 전체가 펼쳐져 있었다. 맨 위 점통이 팝업으로 입력을 받게 되면서
 * 버튼 하나로 줄였다(운영자 결정). 버튼을 누르면 같은 폼이 팝업으로 열리고, 넣으면 지금까지처럼 /confirm → /result 로 간다.
 * - 저장한 사주가 있으면(회원): '내 사주 풀이 보기' → /saju
 * - 이 기기에 입력해 둔 생년월일이 있으면: '내 사주 풀이 보기' → /result (다시 입력하지 않는다), 아래에 '다른 생년월일로 보기'(팝업)
 * - 둘 다 없으면: '내 사주 입력하기'(팝업)
 */
function SajuEntryCard({ registered }: { registered: boolean }) {
  const [open, setOpen] = useState(false);
  const profiles = useProfiles();
  const hasProfile = Boolean(profiles.data && pickProfile(profiles.data));
  // registered 가 바뀌면 다시 그려지며 저장소를 새로 읽는다
  const hasDraft = registered || Boolean(storage.getJSON(STORAGE_KEYS.birthDraft));
  const linkClass = 'flex h-14 w-full items-center justify-center rounded-full bg-action px-6 text-[17px] font-semibold text-on-action hover:opacity-85';
  return (
    <section id={FORM_ANCHOR} aria-labelledby="landing-form-title" className="mt-9 scroll-mt-4 rounded-3xl border border-line bg-surface p-5 shadow-[0_12px_40px_rgba(3,6,18,0.10)]">
      <h2 id="landing-form-title" className="text-lg font-semibold">
        {t('landing.formTitle')}
      </h2>
      <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{t(hasProfile ? 'landing.formBodyProfile' : hasDraft ? 'landing.formBodySaved' : 'landing.formBody')}</p>
      <div className="mt-4">
        {hasProfile ? (
          <Link to="/saju" className={linkClass}>
            {t('landing.formCtaSaved')}
          </Link>
        ) : hasDraft ? (
          <>
            <Link to="/result" className={linkClass}>
              {t('landing.formCtaSaved')}
            </Link>
            <button type="button" onClick={() => setOpen(true)} className="mx-auto mt-3 block min-h-11 px-3 text-sm font-medium text-ink-2 underline underline-offset-2">
              {t('landing.formOther')}
            </button>
          </>
        ) : (
          <Button block size="lg" onClick={() => setOpen(true)}>
            {t('landing.formCta')}
          </Button>
        )}
      </div>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={t('landing.formTitle')}>
        <BirthForm variant="embedded" />
      </BottomSheet>
    </section>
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
