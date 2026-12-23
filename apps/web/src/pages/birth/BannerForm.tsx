import { ArrowRight, Loader2 } from 'lucide-react';
import { useId } from 'react';
import { BirthDateButton } from '@/components/BirthDatePicker';
import { Segmented, cx } from '@/components/ui';
import { formatDateDigits, formatTimeDigits, type BirthFormState, type FormErrors } from '@/lib/birth';
import { t } from '@/lib/copy';

/**
 * PC 오늘 화면(사주 입력 전)의 남색 배너 안에 넣는 짧은 폼 — 양력 생년월일·시간·성별만 받는다.
 * 상태와 검증·저장은 BirthForm(pages/BirthFormPage.tsx)이 맡고, 여기서는 칸만 그린다
 */
export function BannerForm({
  form,
  errors,
  serverError,
  busy,
  submitLabel,
  onSubmit,
  set,
  pickDate,
  pickGender,
  setTimeUnknown,
  onBlurValidate,
}: {
  form: BirthFormState;
  errors: FormErrors;
  serverError: string | null;
  busy: boolean;
  submitLabel: string;
  onSubmit: (e: React.FormEvent) => void;
  set: <K extends keyof BirthFormState>(k: K, v: BirthFormState[K]) => void;
  pickDate: (digits: string) => void;
  pickGender: (v: 'female' | 'male') => void;
  setTimeUnknown: (v: boolean) => void;
  onBlurValidate: (field: keyof FormErrors) => void;
}) {
  const bannerId = useId();
  // 늘 남색 배너 위 — 감싸는 쪽이 data-theme="dark" 를 붙여 토큰이 밤하늘 값으로 바뀐다
  const input = (invalid: boolean) =>
    cx('mt-1.5 h-13 w-full rounded-xl border bg-subtle px-4 text-base text-ink outline-none placeholder:text-ink-3 focus:border-focus', invalid ? 'border-danger' : 'border-line-strong');
  const err = (m?: string) =>
    m ? (
      <p role="alert" className="mt-1.5 text-[13px] text-danger">
        {m}
      </p>
    ) : null;
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-wrap items-start gap-3">
      <div className="min-w-0 flex-[1_1_180px]">
        <label htmlFor={`${bannerId}-date`} className="block text-[13px] font-medium text-ink-2">
          {t('form.calendar.label')} ({t('form.calendar.solar')})
        </label>
        <div className="relative">
          <input
            id={`${bannerId}-date`}
            inputMode="numeric"
            autoComplete="bday"
            placeholder={t('form.birthDate.placeholder')}
            value={formatDateDigits(form.date)}
            onChange={(e) => set('date', e.target.value.replace(/\D/g, '').slice(0, 8))}
            onBlur={() => onBlurValidate('date')}
            aria-invalid={Boolean(errors.date) || undefined}
            className={cx(input(Boolean(errors.date)), 'pr-14')}
          />
          <BirthDateButton className="absolute bottom-1 right-1" value={form.date} calendar="solar" onPick={pickDate} />
        </div>
        {err(errors.date)}
      </div>
      <div className="min-w-0 flex-[1_1_140px]">
        <label htmlFor={`${bannerId}-time`} className="block text-[13px] font-medium text-ink-2">
          {t('form.birthTime.label')}
        </label>
        <input
          id={`${bannerId}-time`}
          inputMode="numeric"
          placeholder={form.timeUnknown ? t('form.birthTime.unknown') : t('form.birthTime.placeholder')}
          disabled={form.timeUnknown}
          value={form.timeUnknown ? '' : form.time}
          onChange={(e) => set('time', formatTimeDigits(e.target.value))}
          onBlur={() => onBlurValidate('time')}
          aria-invalid={Boolean(errors.time) || undefined}
          className={cx(input(Boolean(errors.time)), 'disabled:opacity-60')}
        />
        {err(errors.time)}
      </div>
      <div className="min-w-0 flex-[0_0_168px]">
        <p className="block text-[13px] font-medium text-ink-2" aria-hidden>
          {t('form.gender.label')}
        </p>
        <div className="mt-1.5">
          <Segmented
            name={t('form.gender.label')}
            value={form.gender}
            onChange={pickGender}
            options={[
              { value: 'female', label: t('form.gender.female') },
              { value: 'male', label: t('form.gender.male') },
            ]}
          />
        </div>
        {err(errors.gender)}
      </div>
      <label className="flex w-full items-center gap-2 text-sm text-ink-2">
        <input
          type="checkbox"
          className="size-4 accent-[var(--action)]"
          checked={form.timeUnknown}
          onChange={(e) => setTimeUnknown(e.target.checked)}
        />
        {t('form.birthTime.unknown')}
      </label>
      {serverError && (
        <p role="alert" className="w-full rounded-xl bg-subtle p-3 text-sm text-danger">
          {serverError}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="mt-1 inline-flex h-[60px] w-full items-center justify-center gap-2.5 rounded-full bg-action px-7 text-lg font-bold text-on-action shadow-lg transition-[opacity,transform] duration-150 active:scale-[0.99] disabled:opacity-70"
      >
        {busy && <Loader2 className="size-5 animate-spin" aria-hidden />}
        {submitLabel}
        <ArrowRight className="size-5" strokeWidth={2.4} aria-hidden />
      </button>
    </form>
  );
}
