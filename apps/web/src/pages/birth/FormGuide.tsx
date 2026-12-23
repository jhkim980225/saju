import { BasicsLink } from '@/components/MoreMenu';
import { t } from '@/lib/copy';

/** PC 입력 화면 오른쪽 — 입력 전에 자주 묻는 것(시간 모름·음력·정확도·개인정보)과 사주 기초 바로가기 */
export function FormGuide() {
  const faq = ['timeUnknown', 'lunar', 'accuracy', 'privacy'] as const;
  return (
    <aside className="hidden lg:col-span-5 lg:block lg:space-y-4">
      <section className="rounded-3xl border border-line bg-surface p-7" aria-labelledby="form-guide-title">
        <h2 id="form-guide-title" className="text-lg font-bold">
          {t('landing.faqTitle')}
        </h2>
        <dl className="mt-4 space-y-4">
          {faq.map((k) => (
            <div key={k}>
              <dt className="text-[15px] font-semibold">{t(`landing.faq.${k}.q`)}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-ink-2">{t(`landing.faq.${k}.a`)}</dd>
            </div>
          ))}
        </dl>
      </section>
      <BasicsLink />
    </aside>
  );
}
