import type { DailyFortuneDto, ProfileDto } from '@saju/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { qk } from '@/hooks/queries';
import { api } from '@/lib/api';
import type { BirthDraft } from '@/lib/birth';
import { t } from '@/lib/copy';
import { todayKst } from '@/lib/format';
import { draftOwner, generalFortuneOf, saveDraw, todaysDraw, type DrawRecord } from '@/lib/fortuneDraw';
import { pickProfile } from '@/lib/freeFortune';
import { useSession } from '@/lib/session';
import { STORAGE_KEYS, storage } from '@/lib/storage';
import { DRAW_IMAGE } from './productCards';
import { cx } from './ui';

/** 첫 화면 입력 카드 위치 — LandingPage 의 FORM_ANCHOR 와 같다('무료로 내 사주 보기'와 같은 이동 방식) */
const FORM_HASH = '#saju-form';
/** 흔들기·점대가 올라오는 시간(ms) — index.css 의 draw-shake·draw-rise 와 맞춘다 */
const SHAKE_MS = 900;
const RISE_MS = 600;

type Phase = 'idle' | 'shaking' | 'rising' | 'open';

const reducedMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 지금 이 기기의 사람 — 저장해 둔 점괘가 같은 사람의 것인지 가릴 때 쓴다 */
function currentOwner() {
  const draft = storage.getJSON<BirthDraft>(STORAGE_KEYS.birthDraft);
  return { userId: useSession.getState().user?.id ?? null, draft: draft ? draftOwner(draft.dto) : null };
}

/**
 * 첫 화면 '오늘의 점괘 뽑기' — 점통(버튼)을 누르면 흔들린 뒤 점대 하나가 올라오고 점괘 카드가 펼쳐진다.
 * - 저장한 사주(프로필) → 이 기기에 입력해 둔 생년월일 → 사주 없음 순서로, 오늘의 운세 한 줄 또는 일진 점괘를 보여 준다(lib/fortuneDraw.ts).
 * - 서버 API 를 새로 쓰지 않는다. 사주가 있으면 오늘의 운세 화면과 같은 /fortune/daily 를 같은 쿼리 키로 불러 캐시를 함께 쓴다.
 * - 하루에 한 번: 같은 날(KST) 다시 누르면 저장해 둔 점괘를 그대로 보여 주고, 화면을 다시 열어도 펼친 채로 보여 준다.
 * - prefers-reduced-motion 이면 흔들기·올라오기 없이 바로 결과를 보여 준다.
 * 머리말(남색 #060b24) 바로 아래에 붙도록 같은 남색 띠로 그리고, 그림의 남보라 바탕은 뒤쪽 원형 빛과 가장자리 흐림(mask)으로 섞는다.
 */
export function FortuneDraw({ className }: { className?: string }) {
  const titleId = useId();
  const qc = useQueryClient();
  const today = todayKst();
  const [record, setRecord] = useState<DrawRecord | null>(() => todaysDraw(today.iso, currentOwner()));
  const [phase, setPhase] = useState<Phase>(() => (record ? 'open' : 'idle'));
  const busy = phase === 'shaking' || phase === 'rising';
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /** 오늘의 점괘 — 같은 사람의 오늘 점괘가 저장돼 있으면 그대로, 아니면 새로 고른다 */
  async function resolve(): Promise<DrawRecord> {
    const date = today.iso;
    const { accessToken, user } = useSession.getState();
    const draft = storage.getJSON<BirthDraft>(STORAGE_KEYS.birthDraft);
    const saved = todaysDraw(date, currentOwner());
    const fromDaily = (d: DailyFortuneDto, kind: DrawRecord['kind'], owner: string, name: string): DrawRecord => ({ date, kind, owner, ganzhi: d.dayPillar, headline: d.headline, name });
    try {
      // 저장한 사주 — 오늘의 운세 화면과 같은 사람 고르기(마지막으로 고른 프로필 → 대표 → 첫 번째)
      const list: ProfileDto[] = accessToken ? await qc.fetchQuery({ queryKey: qk.profiles, queryFn: api.profiles, staleTime: 60_000 }) : [];
      const profile = pickProfile(list);
      if (profile) {
        const owner = `${user?.id ?? ''}:${profile.id}`;
        if (saved?.kind === 'profile' && saved.owner === owner) return saved;
        const d = await qc.fetchQuery({ queryKey: ['daily', profile.id, date, user?.id], queryFn: () => api.dailyByProfile(profile.id, date), staleTime: 10 * 60_000 });
        if ('headline' in d) return fromDaily(d, 'profile', owner, profile.name);
      } else if (draft) {
        const owner = draftOwner(draft.dto);
        if (saved?.kind === 'draft' && saved.owner === owner) return saved;
        const d = await qc.fetchQuery({ queryKey: ['daily', 'draft', date, user?.id], queryFn: () => api.dailyByBirth(draft.dto, date, draft.form.name), staleTime: 10 * 60_000 });
        return fromDaily(d, 'draft', owner, draft.form.name ?? '');
      }
    } catch {
      // 서버에 닿지 못하면 사주 없이 보는 일진 점괘로 대신한다
    }
    if (saved?.kind === 'general') return saved;
    const g = await generalFortuneOf(date);
    return { date, kind: 'general', owner: 'general', ganzhi: g.ganzhi, headline: g.headline, basis: g.basis };
  }

  async function draw() {
    if (busy) return;
    const calm = reducedMotion();
    setPhase('shaking');
    try {
      const [next] = await Promise.all([resolve(), calm ? Promise.resolve() : wait(SHAKE_MS)]);
      saveDraw(next);
      if (!alive.current) return;
      setRecord(next);
      if (!calm) {
        setPhase('rising');
        await wait(RISE_MS);
        if (!alive.current) return;
      }
      setPhase('open');
    } catch {
      // 만세력 엔진을 불러오지 못한 경우(오프라인) — 다시 누를 수 있게 처음 상태로
      if (alive.current) setPhase(record ? 'open' : 'idle');
    }
  }

  const stickUp = phase === 'rising' || phase === 'open';
  return (
    <section aria-labelledby={titleId} className={cx('relative overflow-hidden bg-[#060b24] pb-9 pt-3 text-[#f4ecd9]', className)}>
      <div className="mx-auto max-w-xl px-5 text-center">
        {/* 제목·안내는 점통 뒤 원형 빛보다 위에 그린다 */}
        <h2 id={titleId} className="relative z-[1] font-serif text-[22px] font-semibold">
          {t('fortuneDraw.title')}
        </h2>
        <p className="relative z-[1] mt-1.5 text-sm leading-relaxed text-[#c9c1ae]">{t('fortuneDraw.subtitle')}</p>

        <button
          type="button"
          onClick={draw}
          aria-label={t(record ? 'fortuneDraw.againLabel' : 'fortuneDraw.drawLabel')}
          aria-busy={busy || undefined}
          data-phase={phase}
          className="group relative mx-auto mt-10 block aspect-[600/680] w-[210px] rounded-[40%] outline-offset-8 focus-visible:outline-2 focus-visible:outline-[#e8c47c]"
        >
          {/* 그림의 남보라 바탕(#2a2539)과 같은 색의 원형 빛 — 그림 네 모서리까지 같은 색으로 덮어 사각 가장자리가 남색 띠와 어긋나 보이지 않게 */}
          <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 size-[440px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,#2a2539_0%,#2a2539_76%,rgba(42,37,57,0)_100%)]" />
          <span aria-hidden className={cx('absolute inset-0 block origin-bottom', phase === 'shaking' && 'animate-draw-shake')}>
            {DRAW_IMAGE ? (
              <img
                src={DRAW_IMAGE}
                alt=""
                width={600}
                height={680}
                decoding="async"
                loading="lazy"
                className="size-full object-contain transition-transform duration-150 [mask-image:radial-gradient(ellipse_62%_58%_at_50%_50%,#000_70%,transparent_100%)] group-active:scale-[0.98]"
              />
            ) : (
              <span className="absolute inset-x-[18%] inset-y-[22%] rounded-[30%] bg-[#141c4a]" />
            )}
          </span>
          {/* 뽑힌 점대 — 점통 입구(그림 높이의 30%) 아래는 가려 두고 위로 올린다. 일진 두 글자를 세로로 적는다.
              가림 상자 위쪽은 점대 둘레의 빛이 잘려 선으로 보이지 않게 넉넉히 둔다 */}
          <span aria-hidden className="pointer-events-none absolute inset-x-0 -top-[30%] h-[60%] overflow-hidden">
            <span
              className={cx(
                'absolute bottom-0 left-1/2 flex h-[67%] w-[22px] -translate-x-1/2 flex-col items-center rounded-t-[6px] rounded-b-sm bg-[linear-gradient(to_right,#b8854a,#e9c690_45%,#c99a5c)] shadow-[0_0_18px_rgba(232,196,124,0.55)] transition-none',
                stickUp ? 'translate-y-0' : 'translate-y-full',
                phase === 'rising' && 'animate-draw-rise',
              )}
            >
              <span className="h-[22%] w-full rounded-t-[6px] bg-[#c3332a]" />
              {record && <span className="mt-1.5 font-serif text-[12px] font-bold leading-[1.15] text-[#3a2410] [writing-mode:vertical-rl]">{record.ganzhi.hanja}</span>}
            </span>
          </span>
        </button>

        <div aria-live="polite" className="mt-5 text-left">
          {busy && <p className="sr-only">{t('fortuneDraw.drawing')}</p>}
          {phase === 'open' && record && <DrawCard record={record} />}
        </div>
      </div>
    </section>
  );
}

/** 펼쳐지는 점괘 카드 — 한지색 바탕 */
function DrawCard({ record }: { record: DrawRecord }) {
  const [, month, day] = record.date.split('-').map(Number) as [number, number, number];
  const personal = record.kind !== 'general';
  return (
    <article className="animate-draw-unfold origin-top rounded-2xl bg-[#f6efdf] p-5 text-[#1b1d33] shadow-[0_14px_40px_rgba(0,0,0,0.35)]">
      <p className="text-xs font-semibold text-[#8a6a2f]">{t('fortuneDraw.dateLine', { month, day, hangul: record.ganzhi.hangul, hanja: record.ganzhi.hanja })}</p>
      <p className="mt-3 text-sm font-semibold text-[#5b5768]">{personal ? t('fortuneDraw.personalLabel', { name: record.name ?? '' }) : t('fortuneDraw.generalLabel')}</p>
      <p className="mt-1 font-serif text-[19px] font-semibold leading-[1.5]">{record.headline}</p>
      {personal ? (
        <>
          <p className="mt-3 text-[13px] leading-relaxed text-[#5b5768]">{t('fortuneDraw.personalNote')}</p>
          <Link to="/today" className="mt-4 flex h-12 items-center justify-center gap-1 rounded-full bg-[#060b24] px-5 text-[15px] font-semibold text-[#f4ecd9]">
            {t('fortuneDraw.personalCta')}
            <ChevronRight className="size-4 text-[#e8c47c]" aria-hidden />
          </Link>
        </>
      ) : (
        <>
          <p className="mt-3 text-[13px] leading-relaxed text-[#5b5768]">
            {t('fortuneDraw.iljinNote')} {record.basis}
          </p>
          <p className="mt-2 text-[13px] leading-relaxed text-[#5b5768]">{t('fortuneDraw.generalNote')}</p>
          <a href={FORM_HASH} className="mt-4 flex min-h-12 items-center justify-center gap-1 rounded-2xl bg-[#060b24] px-4 py-3 text-center text-[14px] font-semibold leading-snug text-[#f4ecd9]">
            {t('fortuneDraw.generalCta')}
            <ChevronDown className="size-4 shrink-0 text-[#e8c47c]" aria-hidden />
          </a>
        </>
      )}
      <p className="mt-3 text-center text-xs text-[#7a7686]">{t('fortuneDraw.onceADay')}</p>
    </article>
  );
}
