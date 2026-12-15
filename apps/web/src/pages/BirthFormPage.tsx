import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, ChevronDown, Loader2, Search } from 'lucide-react';
import { Suspense, lazy, useEffect, useId, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import type { BirthInput } from '@saju/core';
import { PROFILE_RELATIONS, RELATION_LABEL, RELATION_LABEL_MAX, SELECTABLE_RELATIONS, relationText, type ProfileRelation } from '@saju/shared/profile';
import { Page } from '@/components/AppShell';
import { BottomSheet } from '@/components/BottomSheet';
import { BirthDateButton } from '@/components/BirthDatePicker';
import { BasicsLink } from '@/components/MoreMenu';
import { Button, Chip, Field, IconButton, PageHeader, Segmented, TextInput, cx } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { track } from '@/lib/analytics';
import { CITIES, EMPTY_FORM, HOUR_RANGES, REQUIRED_FIELDS, cityById, formatDateDigits, formatTimeDigits, previewInput, profileToForm, requiredProgress, validateBirthForm, type BirthDraft, type BirthFormState, type FormErrors } from '@/lib/birth';
import { t } from '@/lib/copy';
import { targetFortuneYear } from '@/lib/format';
import { ensureSession } from '@/lib/session';
import { STORAGE_KEYS, storage } from '@/lib/storage';

type Mode = 'anonymous' | 'create' | 'edit';
type BirthDto = NonNullable<ReturnType<typeof validateBirthForm>['dto']>;

// 만세력 미리보기는 계산 엔진이 커서 필요할 때만 불러온다
const loadPreview = () => import('@/components/ManseryeokPreview').then((m) => ({ default: m.ManseryeokPreview }));
const ManseryeokPreview = lazy(loadPreview);
const toEngineInput = (d: BirthDto): BirthInput => ({ ...d, hour: d.hour ?? null, minute: d.minute ?? null }) as BirthInput;

/** 사주 입력 화면(/input, 프로필 추가·수정) */
export function BirthFormPage() {
  const params = useParams();
  const [search] = useSearchParams();
  const editId = params.id;
  const mode: Mode = editId ? 'edit' : search.get('save') ? 'create' : 'anonymous';
  // 주소로 관계를 정해 주지 않은 사주 추가(다른 사람 추가)는 관계를 비워 두고 고르게 한다
  const param = search.get('relation');
  const initialRelation = PROFILE_RELATIONS.includes(param as ProfileRelation) ? (param as ProfileRelation) : mode === 'create' ? null : 'self';
  return <BirthForm variant="page" mode={mode} editId={editId} next={search.get('next')} initialRelation={initialRelation} />;
}

/**
 * 사주 입력 폼 — 다른 사주 서비스처럼 이름 → 성별 → 생년월일 → 시간 → 출생지 순서로 짧게.
 * - page: 입력 화면. 위에 제목·필수 항목 수, 아래에 고정 버튼
 * - embedded: 첫 화면에 바로 넣는 폼(비회원). 버튼이 폼 안에 있다
 * - banner: PC 오늘 화면(사주 입력 전)의 남색 배너 안에 넣는 짧은 폼 — 양력 생년월일·시간·성별만 받고,
 *   검증·저장은 다른 모드와 같은 submit 을 쓴다. 음력·출생지는 '내 사주 입력하기'(전체 입력 화면)로 보낸다
 * 팝업 안에 넣을 때(첫 화면 '오늘의 운세 뽑기'): variant='embedded' 에 idPrefix(같은 화면의 다른 폼과 id 가 겹치지 않게),
 * onAnonymousSubmit(입력값을 이 기기에 저장한 뒤 /confirm 으로 가지 않고 부른다), submitText(버튼 문구)를 준다
 */
export function BirthForm({
  variant,
  mode = 'anonymous',
  editId,
  next,
  initialRelation = 'self',
  idPrefix = '',
  onAnonymousSubmit,
  submitText,
}: {
  variant: 'page' | 'embedded' | 'banner';
  mode?: Mode;
  editId?: string;
  next?: string | null;
  initialRelation?: ProfileRelation | null;
  /** 입력 칸 id 앞에 붙이는 말 — 한 화면에 폼이 둘일 때 */
  idPrefix?: string;
  /** 익명 입력을 마쳤을 때 — 주면 /confirm 으로 가지 않는다 */
  onAnonymousSubmit?: (draft: BirthDraft) => void;
  /** 제출 버튼 문구(embedded) */
  submitText?: string;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [relation, setRelation] = useState<ProfileRelation | null>(initialRelation);
  /** '직접 입력'으로 적은 관계 이름 */
  const [relationLabel, setRelationLabel] = useState('');
  const [relationError, setRelationError] = useState<string | undefined>();

  const draft = storage.getJSON<BirthDraft & { remember?: boolean }>(STORAGE_KEYS.birthDraft);
  const [form, setForm] = useState<BirthFormState>(mode === 'anonymous' && draft?.remember ? draft.form : EMPTY_FORM);
  const [remember, setRemember] = useState(Boolean(draft?.remember));
  const [errors, setErrors] = useState<FormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [citySheet, setCitySheet] = useState(false);
  const [hourSheet, setHourSheet] = useState(false);
  /** 저장 전 확인 창에 보여 줄 입력값 */
  const [confirming, setConfirming] = useState<BirthDto | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const bannerId = useId();

  // 미리보기 코드는 화면을 열 때 미리 받아 둔다 — 날짜를 넣은 뒤에 받으면 표가 늦게 끼어들며 아래 버튼이 밀린다
  useEffect(() => {
    if (variant !== 'banner') void loadPreview();
  }, [variant]);

  const { data: editing } = useQuery({ queryKey: ['profile', editId], queryFn: () => api.profiles().then((l) => l.find((p) => p.id === editId) ?? null), enabled: mode === 'edit' });
  useEffect(() => {
    if (editing) {
      setForm(profileToForm(editing));
      setRelation(editing.relation);
      setRelationLabel(editing.relationLabel ?? '');
    }
  }, [editing]);

  const set = <K extends keyof BirthFormState>(k: K, v: BirthFormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  /** 달력에서 고른 날짜 — 숫자 8자리로 넣고 날짜 오류 안내를 지운다 */
  const pickDate = (digits: string) => {
    set('date', digits);
    setErrors((p) => ({ ...p, date: undefined }));
  };
  const progress = requiredProgress(form);
  const city = cityById(form.cityId);
  const page = variant === 'page';

  const onBlurValidate = (field: keyof FormErrors) => {
    const { errors: e } = validateBirthForm(form);
    setErrors((prev) => ({ ...prev, [field]: e[field] }));
  };

  /** 저장(프로필 추가·수정) — 확인 창에서 '맞아요'를 누른 뒤에 부른다 */
  const save = async (dto: BirthDto) => {
    if (!relation) return;
    setConfirming(null);
    setBusy(true);
    try {
      await ensureSession();
      const label = relation === 'other' ? relationLabel.trim() || null : null;
      const name = form.name.trim() || (relation === 'self' ? t('common.me') : relationText({ relation, relationLabel: label }));
      const profile =
        mode === 'edit' && editId
          ? await api.updateProfile(editId, { name, relation, relationLabel: label, birth: dto })
          : await api.createProfile({ name, relation, relationLabel: label, birth: dto });
      // 풀이·오늘·신년·궁합 등 이 프로필로 계산된 모든 화면을 다시 불러오도록 전체 무효화
      await qc.invalidateQueries();
      navigate(next ?? `/saju/${profile.id}`, { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : t('form.errors.generic'));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { errors: errs, dto } = validateBirthForm(form);
    setErrors(errs);
    setServerError(null);
    const noRelation = mode !== 'anonymous' && !relation;
    setRelationError(noRelation ? '관계를 골라 주세요.' : undefined);
    if (!dto || noRelation) return;
    track('birth_submitted', { mode, calendar: dto.calendar, timeKnown: dto.hour !== null, from: variant });
    if (mode === 'anonymous') {
      storage.setJSON(STORAGE_KEYS.birthDraft, { form, dto, remember });
      if (onAnonymousSubmit) onAnonymousSubmit({ form, dto });
      else navigate('/confirm');
      return;
    }
    // 저장하기 전에 입력한 내용을 한 번 더 보여 준다(익명 흐름은 /confirm 화면이 같은 일을 한다)
    setConfirming(dto);
  };

  // 만세력 미리보기 — 생년월일이 맞게 들어오면 바로 계산해 보여 준다(배너 폼은 자리가 좁아 빼고)
  const previewKey = JSON.stringify([form.calendar, form.date, form.isLeapMonth, form.time, form.timeUnknown, form.cityId, form.timeCorrection, form.ziHourRule]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const preview = useMemo(() => {
    const d = previewInput(form);
    return d ? toEngineInput(d as BirthDto) : null;
  }, [previewKey]);

  const title = mode === 'edit' ? '사주 정보 수정' : mode === 'create' ? '사주 추가하기' : t('form.title');
  const submitLabel = variant === 'banner' ? t('today.pc.bannerCta') : mode === 'anonymous' ? (page ? t('form.submit') : (submitText ?? '무료 사주 보기')) : t('common.save');

  const fields = (
    <form id={`${idPrefix}birth-form`} onSubmit={submit} noValidate className={page ? 'mt-6 space-y-6 lg:mt-0' : 'space-y-5'}>
      {mode !== 'anonymous' && (
        <Field label="관계" error={relationError}>
          <div className="flex flex-wrap gap-2">
            {/* 예전 값(연인·배우자, 가족)으로 저장된 사주를 고칠 때만 그 칩을 함께 보여 준다 */}
            {[...SELECTABLE_RELATIONS, ...(relation && !(SELECTABLE_RELATIONS as readonly string[]).includes(relation) ? [relation] : [])].map((r) => (
              <Chip
                key={r}
                active={relation === r}
                onClick={() => {
                  setRelation(r);
                  setRelationError(undefined);
                }}
              >
                {r === 'other' ? '직접 입력' : RELATION_LABEL[r]}
              </Chip>
            ))}
          </div>
          {relation === 'other' && (
            <TextInput
              className="mt-3"
              aria-label="관계 직접 입력"
              value={relationLabel}
              maxLength={RELATION_LABEL_MAX}
              placeholder="예) 사촌, 선배, 직장 상사"
              onChange={(e) => setRelationLabel(e.target.value)}
            />
          )}
        </Field>
      )}

      <Field label={t('form.name.label')} error={errors.name} htmlFor={`${idPrefix}name`}>
        <TextInput id={`${idPrefix}name`} value={form.name} maxLength={12} placeholder={t('form.name.placeholder')} onChange={(e) => set('name', e.target.value)} onBlur={() => onBlurValidate('name')} invalid={Boolean(errors.name)} />
      </Field>

      <Field label={t('form.gender.label')} required error={errors.gender}>
        <Segmented
          name={t('form.gender.label')}
          value={form.gender}
          onChange={(v) => {
            set('gender', v);
            setErrors((p) => ({ ...p, gender: undefined }));
          }}
          options={[
            { value: 'female', label: t('form.gender.female') },
            { value: 'male', label: t('form.gender.male') },
          ]}
        />
      </Field>

      <Field label="생년월일" required error={errors.date} htmlFor={`${idPrefix}birthDate`}>
        <Segmented
          name={t('form.calendar.label')}
          value={form.calendar}
          onChange={(v) => setForm((f) => ({ ...f, calendar: v, isLeapMonth: v === 'solar' ? false : f.isLeapMonth }))}
          options={[
            { value: 'solar', label: t('form.calendar.solar') },
            { value: 'lunar', label: t('form.calendar.lunar') },
          ]}
        />
        <div className="relative">
          <TextInput
            id={`${idPrefix}birthDate`}
            inputMode="numeric"
            pattern="[0-9.]*"
            autoComplete="bday"
            placeholder={t('form.birthDate.placeholder')}
            value={formatDateDigits(form.date)}
            onChange={(e) => set('date', e.target.value.replace(/\D/g, '').slice(0, 8))}
            onBlur={() => onBlurValidate('date')}
            invalid={Boolean(errors.date)}
            className="pr-14"
          />
          {/* 숫자를 입력하거나 달력에서 고른다 */}
          <BirthDateButton className="absolute right-1 top-1" value={form.date} calendar={form.calendar} onPick={pickDate} />
        </div>
        {form.calendar === 'lunar' && (
          <label className="flex items-center gap-2 text-[15px]">
            <input type="checkbox" className="size-5 accent-[var(--action)]" checked={form.isLeapMonth} onChange={(e) => set('isLeapMonth', e.target.checked)} />
            {t('form.calendar.leapMonth')}
          </label>
        )}
      </Field>

      <Field label={t('form.birthTime.label')} required error={errors.time} helper={form.timeUnknown ? t('form.birthTime.unknownHelper') : undefined} htmlFor={`${idPrefix}birthTime`}>
        {!form.timeUnknown && (
          <TextInput
            id={`${idPrefix}birthTime`}
            inputMode="numeric"
            placeholder={t('form.birthTime.placeholder')}
            value={form.time}
            onChange={(e) => set('time', formatTimeDigits(e.target.value))}
            onBlur={() => onBlurValidate('time')}
            invalid={Boolean(errors.time)}
          />
        )}
        <div className="flex gap-2">
          <Chip onClick={() => setHourSheet(true)}>{t('form.birthTime.pickRange')}</Chip>
          <Chip
            active={form.timeUnknown}
            onClick={() => {
              setForm((f) => ({ ...f, timeUnknown: !f.timeUnknown }));
              setErrors((p) => ({ ...p, time: undefined }));
            }}
          >
            {t('form.birthTime.unknown')}
          </Chip>
        </div>
      </Field>

      {variant !== 'banner' && preview && (
        <Suspense fallback={<div className="h-[184px]" aria-hidden />}>
          <ManseryeokPreview input={preview} />
        </Suspense>
      )}

      <Field label={t('form.birthPlace.label')} helper={t('form.birthPlace.fieldHelper')}>
        <button type="button" onClick={() => setCitySheet(true)} className="flex h-13 w-full items-center justify-between rounded-xl border border-line-strong bg-surface px-4 text-left text-base">
          {city.name}
          <ChevronDown className="size-5 text-ink-3" aria-hidden />
        </button>
      </Field>

      {page && (
        <div>
          <button type="button" onClick={() => setAdvanced((v) => !v)} aria-expanded={advanced} className="flex items-center gap-1 text-[15px] font-medium text-ink-2">
            <ChevronDown className={cx('size-4 transition-transform', advanced && 'rotate-180')} aria-hidden />
            {t('form.advanced.toggle')} <span className="text-sm text-ink-3">({t('form.advanced.toggleHint')})</span>
          </button>
          {advanced && (
            <div className="mt-4 space-y-5 rounded-2xl bg-subtle p-4">
              <Field label={t('form.advanced.longitude')} helper={t('form.advanced.longitudeHelper')}>
                <Segmented
                  name={t('form.advanced.longitude')}
                  value={form.timeCorrection}
                  onChange={(v) => set('timeCorrection', v)}
                  options={[
                    { value: 'lmt', label: t('form.advanced.longitudeLmt') },
                    { value: 'trueSolar', label: t('form.advanced.longitudeTrueSolar') },
                    { value: 'clock', label: t('form.advanced.longitudeClock') },
                  ]}
                />
              </Field>
              <Field label={t('form.advanced.yajasi')} helper={t('form.advanced.yajasiHelper')}>
                <Segmented
                  name={t('form.advanced.yajasi')}
                  value={form.ziHourRule}
                  onChange={(v) => set('ziHourRule', v)}
                  options={[
                    { value: 'nextDay', label: t('form.advanced.yajasiNextDay') },
                    { value: 'midnight', label: t('form.advanced.yajasiMidnight') },
                  ]}
                />
              </Field>
            </div>
          )}
        </div>
      )}

      {page && mode === 'anonymous' && (
        <label className="flex items-center gap-2 text-[15px] text-ink-2">
          <input type="checkbox" className="size-5 accent-[var(--action)]" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          {t('form.remember')}
        </label>
      )}
      {serverError && (
        <p role="alert" className="rounded-xl bg-subtle p-3 text-sm text-danger">
          {serverError}
        </p>
      )}
      {!page && (
        <Button type="submit" block size="lg" loading={busy}>
          {submitLabel}
        </Button>
      )}
    </form>
  );

  const confirmRows = (d: BirthDto): [string, string][] => [
    ...(form.name.trim() ? [['이름', form.name.trim()] as [string, string]] : []),
    ['관계', relation ? relationText({ relation, relationLabel: relation === 'other' ? relationLabel.trim() || null : null }) : ''],
    ['생년월일', `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')} (${d.calendar === 'lunar' ? (d.isLeapMonth ? '음력, 윤달' : '음력') : '양력'})`],
    ['태어난 시간', d.hour === null || d.hour === undefined ? '모름' : `${String(d.hour).padStart(2, '0')}:${String(d.minute ?? 0).padStart(2, '0')}`],
    ['성별', d.gender === 'male' ? t('form.gender.male') : t('form.gender.female')],
    ['태어난 곳', city.name],
  ];

  const sheets = (
    <>
      <BottomSheet
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        title="입력하신 내용이 맞나요?"
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" block onClick={() => setConfirming(null)}>
              수정하기
            </Button>
            <Button block loading={busy} onClick={() => confirming && void save(confirming)}>
              맞아요
            </Button>
          </div>
        }
      >
        {confirming && (
          <div className="space-y-5">
            <dl className="space-y-2.5 text-[15px]">
              {confirmRows(confirming).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <dt className="text-ink-3">{k}</dt>
                  <dd className="text-right font-semibold text-ink">{v}</dd>
                </div>
              ))}
            </dl>
            <Suspense fallback={null}>
              <ManseryeokPreview input={toEngineInput(confirming)} />
            </Suspense>
            <p className="text-sm leading-relaxed text-ink-2">풀이와 운세가 모두 이 정보로 계산돼요. 생년월일과 태어난 시간을 한 번 더 확인해 주세요. 저장한 뒤에도 마이의 저장한 사주에서 고칠 수 있어요.</p>
          </div>
        )}
      </BottomSheet>
      <CitySheet open={citySheet} onClose={() => setCitySheet(false)} value={form.cityId} onPick={(id) => set('cityId', id)} />
      <BottomSheet open={hourSheet} onClose={() => setHourSheet(false)} title={t('form.birthTime.rangeSheetTitle')}>
        <p className="text-sm text-ink-2">{t('form.birthTime.rangeSheetHelper')}</p>
        <ul className="mt-3 divide-y divide-line">
          {HOUR_RANGES.map((h) => (
            <li key={h.key}>
              <button
                type="button"
                className="w-full py-3.5 text-left text-[15px]"
                onClick={() => {
                  setForm((f) => ({ ...f, time: h.time, timeUnknown: false }));
                  setErrors((p) => ({ ...p, time: undefined }));
                  setHourSheet(false);
                }}
              >
                {t(`form.birthTime.branches.${h.key}`)}
              </button>
            </li>
          ))}
        </ul>
      </BottomSheet>
    </>
  );

  if (variant === 'banner') {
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
      <form onSubmit={submit} noValidate className="flex flex-wrap items-start gap-3">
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
              onChange={(v) => {
                set('gender', v);
                setErrors((p) => ({ ...p, gender: undefined }));
              }}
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
            onChange={(e) => {
              const v = e.target.checked;
              setForm((f) => ({ ...f, timeUnknown: v }));
              setErrors((p) => ({ ...p, time: undefined }));
            }}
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

  if (!page) {
    return (
      <>
        {fields}
        {sheets}
      </>
    );
  }

  return (
    <div className="min-h-page pb-32 lg:pb-16">
      <PageHeader
        left={
          <IconButton label={t('common.back')} onClick={() => ((((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0 ? navigate(-1) : navigate('/today', { replace: true })))}>
            <ArrowLeft className="size-6" />
          </IconButton>
        }
        title={title}
        right={<span className="tabular text-sm text-ink-3">{t('form.progress', { current: progress, total: REQUIRED_FIELDS })}</span>}
        width="wide"
      />
      <Page width="wide">
        {/* PC: 가운데 폼 카드(7칸) + 옆 설명(5칸). 모바일은 한 줄로 그대로, 아래 버튼 막대는 화면 아래에 고정된다 */}
        <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-6 lg:pt-4">
          <div className="lg:col-span-7 lg:rounded-3xl lg:border lg:border-line lg:bg-surface lg:p-8">
            {next === '/yearly' && <p className="mt-2 text-[15px] text-ink-2 lg:mb-6 lg:mt-0">사주를 저장하면 바로 {targetFortuneYear()} 신년운세를 보여 드려요.</p>}
            {fields}
            <div className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-canvas lg:static lg:border-0 lg:bg-transparent">
              <div className="mx-auto max-w-xl px-5 py-3 lg:max-w-none lg:px-0 lg:pb-0 lg:pt-8">
                <Button type="submit" form={`${idPrefix}birth-form`} block size="lg" loading={busy} disabled={progress < REQUIRED_FIELDS} className="lg:h-[60px] lg:text-lg">
                  {submitLabel}
                </Button>
              </div>
            </div>
          </div>
          <FormGuide />
        </div>
      </Page>
      {sheets}
    </div>
  );
}

/** PC 입력 화면 오른쪽 — 입력 전에 자주 묻는 것(시간 모름·음력·정확도·개인정보)과 사주 기초 바로가기 */
function FormGuide() {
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
      <section className="rounded-3xl border border-line bg-surface p-7" aria-labelledby="form-guide-place">
        <h2 id="form-guide-place" className="text-lg font-bold">
          {t('form.birthPlace.label')}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">{t('form.birthPlace.helper')}</p>
      </section>
      <BasicsLink />
    </aside>
  );
}

function CitySheet({ open, onClose, value, onPick }: { open: boolean; onClose: () => void; value: string; onPick: (id: string) => void }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => CITIES.filter((c) => c.name.includes(q.trim())), [q]);
  return (
    <BottomSheet open={open} onClose={onClose} title={t('form.birthPlace.label')}>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 size-5 -translate-y-1/2 text-ink-3" aria-hidden />
        <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('form.birthPlace.placeholder')} className="pl-10" aria-label={t('form.birthPlace.placeholder')} />
      </div>
      {list.length === 0 && <p className="py-6 text-center text-sm text-ink-3">{t('form.birthPlace.searchEmpty')}</p>}
      <ul className="mt-2 divide-y divide-line">
        {list.map((c, i) => (
          <li key={c.id}>
            {c.abroad && !list[i - 1]?.abroad && <p className="pt-4 text-xs font-semibold text-ink-3">{t('form.birthPlace.abroad')}</p>}
            <button
              type="button"
              className={cx('flex w-full items-center justify-between py-3.5 text-left text-[15px]', c.id === value && 'font-semibold')}
              onClick={() => {
                onPick(c.id);
                onClose();
              }}
            >
              {c.name}
              <span className="tabular text-xs text-ink-3">
                {c.longitude.toFixed(2)}° {c.abroad ? `· ${c.timeZone}` : ''}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </BottomSheet>
  );
}
