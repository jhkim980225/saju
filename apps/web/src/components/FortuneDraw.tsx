import type { ProfileDto } from '@saju/shared';
import { useQueryClient } from '@tanstack/react-query';
import { COUNSELOR_PERSONAS, FORTUNE_CATEGORY_LABEL } from '@saju/shared';
import { ChevronRight, Share2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { qk, useProfiles } from '@/hooks/queries';
import { api } from '@/lib/api';
import { draftProfileFields, sameBirth } from '@/lib/birth';
import { deviceDraft } from '@/lib/deviceDraft';
import { t } from '@/lib/copy';
import { todayKst } from '@/lib/format';
import { draftOwner, drawFromDaily, saveDraw, todaysDraw, type DrawRecord } from '@/lib/fortuneDraw';
import { counselorPath, counselorVars, type RoomEntry } from '@/lib/askChat';
import { useVisibleCounselors } from '@/lib/counselorVisibility';
import { IS_TOSS } from '@/lib/platform';
import { pickProfile } from '@/lib/freeFortune';
import { isMember, useSession } from '@/lib/session';
import { STORAGE_KEYS, storage } from '@/lib/storage';
import { BirthForm } from '@/pages/BirthFormPage';
import { BottomSheet } from './BottomSheet';
import { CounselorAvatar, fortuneCardBody } from './Counselor';
import { DRAW_IMAGE } from './productCards';
import { ShareSheet } from './ShareSheet';
import { cx } from './ui';

/** 흔들기·점대가 올라오는 시간(ms) — index.css 의 draw-shake·draw-rise 와 맞춘다. 사주가 없을 때는 짧게 흔든다 */
const SHAKE_MS = 900;
const SHORT_SHAKE_MS = 450;
const RISE_MS = 600;

type Phase = 'idle' | 'shaking' | 'rising' | 'open';

const reducedMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
// 회원은 계정에 저장한 사주만 쓴다 — 기기에 남은 입력값은 가입하지 않은 방문자·게스트에게만 쓴다(lib/deviceDraft.ts)
const readDraft = deviceDraft;

/** 지금 이 기기의 사람 — 저장해 둔 운세가 같은 사람의 것인지 가릴 때 쓴다 */
function currentOwner() {
  const draft = readDraft();
  return { userId: useSession.getState().user?.id ?? null, draft: draft ? draftOwner(draft.dto) : null };
}

/**
 * 첫 화면 '오늘의 운세 뽑기' — 점통(버튼)을 누르면 흔들린 뒤 점대 하나가 올라오고 오늘의 운세 요약 카드가 펼쳐진다.
 * - 저장한 사주(프로필) → 이 기기에 입력해 둔 생년월일 순서로 오늘의 운세(/fortune/daily)를 오늘의 운세 화면과 같은 쿼리 키로 불러
 *   점수·등급·한 줄·행운의 숫자·색·물건을 보여 주고, '운세 더보기'로 /today 에 넘긴다(캐시를 함께 쓴다).
 * - 로그인한 회원은 저장한 사주만 쓴다. 기기에 입력값이 남아 있어도 저장한 사주가 없으면 '사주가 없는' 것으로 본다.
 *   회원이 팝업에서 넣은 생년월일은 계정의 내 사주로 저장한 뒤 뽑는다(기기 입력값은 남기지 않는다).
 * - 사주가 없으면 짧게 흔든 뒤 그 자리에서 사주 입력 팝업을 연다(이때는 서버를 부르지 않는다). 팝업에서 생년월일을 넣고 누르면
 *   입력값을 이 기기에 저장하고(birthDraft) 팝업을 닫은 뒤 바로 점대를 뽑아 오늘의 운세 카드를 펼친다. 화면을 옮기지 않는다.
 * - 하루에 한 번: 같은 날(KST) 다시 누르면 저장해 둔 결과를 그대로 보여 주고, 화면을 다시 열어도 펼친 채로 보여 준다.
 * - prefers-reduced-motion 이면 흔들기·올라오기 없이 바로 결과를 보여 준다.
 * 머리말(남색 #060b24) 바로 아래에 붙도록 같은 남색 띠로 그리고, 그림의 남보라 바탕은 뒤쪽 원형 빛과 가장자리 흐림(mask)으로 섞는다.
 */
export function FortuneDraw({ className, inHero = false, onRegistered }: { className?: string; /** 입력 팝업에서 생년월일을 넣었을 때 */ onRegistered?: () => void; /** 첫 화면 머리말 인물 그림(진) 위에 얹을 때 — 남색 띠·뒤쪽 빛 없이 점통을 먼저, 제목을 그 아래에 둔다 */ inHero?: boolean }) {
  const titleId = useId();
  const hintId = useId();
  const qc = useQueryClient();
  const today = todayKst();
  const token = useSession((s) => s.accessToken);
  const profiles = useProfiles();
  const draft = readDraft();
  // 사주가 없다고 확실할 때만 안내를 띄운다(로그인했으면 프로필 목록을 받은 뒤에 판단)
  const noSaju = !draft && (!token || (profiles.isSuccess && !pickProfile(profiles.data)));
  const [record, setRecord] = useState<DrawRecord | null>(() => todaysDraw(today.iso, currentOwner()));
  const [phase, setPhase] = useState<Phase>(() => (record ? 'open' : 'idle'));
  const [shortShake, setShortShake] = useState(false);
  const [failed, setFailed] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  /** 사주가 없을 때 여는 입력 팝업 */
  const [formOpen, setFormOpen] = useState(false);
  /** 누를 때마다 늘려 달 효과(MoonBurst)를 key 로 다시 그린다. 0 이면 아직 안 누름 */
  const [burst, setBurst] = useState(0);
  const busy = phase === 'shaking' || phase === 'rising';
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /** 오늘의 운세 — 같은 사람의 오늘 결과가 저장돼 있으면 그대로, 아니면 새로 받는다. 사주가 없으면 null */
  async function resolve(): Promise<DrawRecord | null> {
    const date = today.iso;
    const { accessToken, user } = useSession.getState();
    const birth = readDraft();
    const saved = todaysDraw(date, currentOwner());
    // 저장한 사주 — 오늘의 운세 화면과 같은 사람 고르기(마지막으로 고른 프로필 → 대표 → 첫 번째)
    const list: ProfileDto[] = accessToken ? await qc.fetchQuery({ queryKey: qk.profiles, queryFn: api.profiles, staleTime: 60_000 }) : [];
    const profile = pickProfile(list);
    if (profile) {
      const owner = `${user?.id ?? ''}:${profile.id}`;
      if (saved?.kind === 'profile' && saved.owner === owner) return saved;
      const d = await qc.fetchQuery({ queryKey: ['daily', profile.id, date, user?.id], queryFn: () => api.dailyByProfile(profile.id, date), staleTime: 10 * 60_000 });
      if (!('headline' in d)) return null;
      return drawFromDaily(d, { date, kind: 'profile', owner, name: profile.name });
    }
    if (birth) {
      const owner = draftOwner(birth.dto);
      if (saved?.kind === 'draft' && saved.owner === owner) return saved;
      const d = await qc.fetchQuery({ queryKey: ['daily', 'draft', date, user?.id], queryFn: () => api.dailyByBirth(birth.dto, date, birth.form.name), staleTime: 10 * 60_000 });
      return drawFromDaily(d, { date, kind: 'draft', owner, name: birth.form.name ?? '' });
    }
    return null;
  }

  /** registered: 방금 팝업에서 사주를 넣었다 — 이 렌더의 noSaju 는 아직 예전 값이라 건너뛴다 */
  async function draw(registered = false) {
    if (busy) return;
    const calm = reducedMotion();
    if (!calm) setBurst((n) => n + 1);
    setFailed(false);
    // 사주가 없으면 짧게 흔든 뒤 입력 팝업을 연다
    if (noSaju && !registered) {
      setShortShake(true);
      setPhase('shaking');
      if (!calm) await wait(SHORT_SHAKE_MS);
      if (!alive.current) return;
      setPhase('idle');
      setFormOpen(true);
      return;
    }
    setShortShake(false);
    setPhase('shaking');
    let next: DrawRecord | null;
    try {
      [next] = await Promise.all([resolve(), calm ? Promise.resolve() : wait(SHAKE_MS)]);
    } catch {
      // 서버에 닿지 못하면 숫자를 지어내지 않고 다시 누를 수 있게 한다
      if (alive.current) {
        setFailed(true);
        setPhase(record ? 'open' : 'idle');
      }
      return;
    }
    if (!alive.current) return;
    if (!next) {
      setPhase('idle');
      setFormOpen(true);
      return;
    }
    saveDraw(next);
    setRecord(next);
    if (!calm) {
      setPhase('rising');
      await wait(RISE_MS);
      if (!alive.current) return;
    }
    setPhase('open');
  }

  const stickUp = phase === 'rising' || phase === 'open';
  return (
    <section aria-labelledby={titleId} className={cx('relative text-[#f4ecd9]', inHero ? 'pb-2' : 'overflow-hidden bg-[#060b24] pb-9 pt-3', className)}>
      <div className={cx('mx-auto flex max-w-xl flex-col px-5 text-center', inHero && '[&>h2]:order-2 [&>p]:order-3 [&>div]:order-4')}>
        {/* 제목·안내는 점통 뒤 원형 빛보다 위에 그린다. 머리말 안에서는 점통을 먼저 두고 제목을 아래로 내린다(order) */}
        <h2 id={titleId} className={cx('relative z-[1] font-serif font-semibold', inHero ? 'mt-4 text-[24px] [text-shadow:0_2px_12px_rgba(6,11,36,0.8)]' : 'text-[22px]')}>
          {t('fortuneDraw.title')}
        </h2>
        <p className="relative z-[1] mt-1.5 text-sm leading-relaxed text-[#c9c1ae]">{t(inHero ? 'fortuneDraw.heroSubtitle' : 'fortuneDraw.subtitle')}</p>

        <button
          type="button"
          onClick={() => void draw()}
          aria-label={t(record ? 'fortuneDraw.againLabel' : 'fortuneDraw.drawLabel')}
          aria-describedby={noSaju ? hintId : undefined}
          aria-busy={busy || undefined}
          data-phase={phase}
          className={cx('group relative mx-auto block aspect-[600/680] rounded-[40%] outline-offset-8 focus-visible:outline-2 focus-visible:outline-[#e8c47c]', inHero ? 'order-1 w-[170px]' : 'mt-10 w-[210px]')}
        >
          {/* 그림의 남보라 바탕(#2a2539)과 같은 색의 원형 빛 — 그림 네 모서리까지 같은 색으로 덮어 사각 가장자리가 남색 띠와 어긋나 보이지 않게.
              머리말 인물 그림 위에서는 빛 원이 그림을 가리므로 그리지 않는다 */}
          {!inHero && <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 size-[440px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,#2a2539_0%,#2a2539_76%,rgba(42,37,57,0)_100%)]" />}
          <span
            aria-hidden
            className={cx('absolute inset-0 block origin-bottom', phase === 'shaking' ? 'animate-draw-shake' : 'draw-jar-hover')}
            style={phase === 'shaking' && shortShake ? { animationDuration: `${SHORT_SHAKE_MS}ms` } : undefined}
          >
            {DRAW_IMAGE ? (
              <img
                src={DRAW_IMAGE}
                alt=""
                width={600}
                height={680}
                decoding="async"
                loading={inHero ? 'eager' : 'lazy'}
                className={cx(
                  'size-full object-contain transition-transform duration-150 group-active:scale-[0.98]',
                  // 머리말 인물 그림 위에서는 점통 그림의 남보라 바탕이 네모로 보이지 않도록 둥글고 좁게 지운다
                  inHero ? '[mask-image:radial-gradient(ellipse_50%_64%_at_50%_48%,#000_66%,transparent_100%),linear-gradient(to_bottom,transparent_0%,#000_14%)] [mask-composite:intersect]' : '[mask-image:radial-gradient(ellipse_62%_58%_at_50%_50%,#000_70%,transparent_100%)]',
                )}
              />
            ) : (
              <span className="absolute inset-x-[18%] inset-y-[22%] rounded-[30%] bg-[#141c4a]" />
            )}
          </span>
          {/* 뽑힌 점대 — 점통 입구(그림 높이의 30%) 아래는 가려 두고 위로 올린다. 일진 두 글자를 세로로 적는다. 모양은 index.css 의 draw-stick(그림 속 점대와 같은 나무·옻칠 끝·금띠).
              가림 상자 위쪽은 점대 둘레의 빛이 잘려 선으로 보이지 않게 넉넉히 둔다 */}
          <span aria-hidden className="pointer-events-none absolute inset-x-0 -top-[30%] h-[60%] overflow-hidden">
            <span
              className={cx(
                'draw-stick absolute bottom-0 left-1/2 flex h-[72%] w-[19px] -translate-x-1/2 flex-col items-center transition-none',
                stickUp ? 'translate-y-0' : 'translate-y-full',
                phase === 'rising' && 'animate-draw-rise',
              )}
            >
              <span className="draw-stick-tip h-[21%] w-full" />
              <span className="draw-stick-band h-[2px] w-full" />
              {record && <span className="mt-[5px] font-serif text-[11.5px] font-bold leading-[1.12] text-[#2b1a0c] [text-shadow:0_0.5px_0_rgba(255,236,200,0.55)] [writing-mode:vertical-rl]">{record.ganzhi.hanja}</span>}
            </span>
          </span>
          {burst > 0 && <MoonBurst key={burst} />}
        </button>

        {noSaju && (
          <p id={hintId} className="relative z-[1] order-3 mx-auto mt-3 max-w-[300px] text-[13px] leading-relaxed text-[#c9c1ae]">
            {t('fortuneDraw.noSajuHint')}
          </p>
        )}

        <div aria-live="polite" className="mt-5 text-left">
          {busy && !shortShake && <p className="sr-only">{t('fortuneDraw.drawing')}</p>}
          {failed && <p className="relative z-[1] text-center text-[13px] text-[#f0b8a8]">{t('fortuneDraw.error')}</p>}
          {phase === 'open' && record && <DrawCard record={record} onShare={() => setShareOpen(true)} />}
        </div>
      </div>
      {/* 사주 입력 팝업 — 넣고 나면 닫고 바로 뽑는다. 첫 화면 아래쪽 입력 폼과 id 가 겹치지 않게 접두어를 붙인다 */}
      <BottomSheet open={formOpen} onClose={() => setFormOpen(false)} title={t('fortuneDraw.formTitle')}>
        <p className="mb-4 text-sm leading-relaxed text-ink-2">{t('fortuneDraw.formBody')}</p>
        <BirthForm
          variant="embedded"
          idPrefix="draw-"
          submitText={t('fortuneDraw.formSubmit')}
          onAnonymousSubmit={(entered) => {
            setFormOpen(false);
            void (async () => {
              if (isMember(useSession.getState().user)) {
                // 회원 — 방금 넣은 값을 계정의 내 사주로 저장한다. 같은 출생 정보가 이미 있으면 다시 만들지 않는다
                try {
                  const list = await qc.fetchQuery({ queryKey: qk.profiles, queryFn: api.profiles, staleTime: 0 });
                  if (!list.some((p) => sameBirth(p.birth, entered.dto))) await api.createProfile({ ...draftProfileFields(entered.form.name, list), birth: entered.dto });
                  storage.remove(STORAGE_KEYS.birthDraft);
                  await qc.invalidateQueries({ queryKey: qk.profiles });
                } catch {
                  if (alive.current) setFailed(true);
                  return;
                }
              }
              if (!alive.current) return;
              onRegistered?.();
              void draw(true);
            })();
          }}
        />
      </BottomSheet>
      {/* 카드는 펼치는 애니메이션(transform) 안에 있으므로, 공유 시트는 카드 밖에 둔다 */}
      {record && (
        <ShareSheet
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          payload={{ title: t('share.kakaoToday.title', { headline: record.headline }), text: record.shareText, url: `${window.location.origin}/` }}
        />
      )}
    </section>
  );
}

/** 펼쳐지는 오늘의 운세 카드 — 한지색 바탕 */
function DrawCard({ record, onShare }: { record: DrawRecord; onShare: () => void }) {
  const [, month, day] = record.date.split('-').map(Number) as [number, number, number];
  const lucky = [
    { label: t('fortuneDraw.luckyNumber'), value: String(record.lucky.number) },
    { label: t('fortuneDraw.luckyColor'), value: record.lucky.color },
    { label: t('fortuneDraw.luckyItem'), value: record.lucky.item },
  ];
  return (
    <article className="animate-draw-unfold origin-top rounded-2xl bg-[#f6efdf] p-5 text-[#1b1d33] shadow-[0_14px_40px_rgba(0,0,0,0.35)]">
      <p className="text-xs font-semibold text-[#8a6a2f]">{t('fortuneDraw.dateLine', { month, day, hangul: record.ganzhi.hangul, hanja: record.ganzhi.hanja })}</p>
      <p className="mt-2 text-sm font-semibold text-[#5b5768]">{record.name ? t('fortuneDraw.personalLabel', { name: record.name }) : t('fortuneDraw.myLabel')}</p>

      <div className="mt-3 flex items-end justify-between gap-3 border-b border-[#e2d6bb] pb-4">
        <div>
          <p className="text-xs font-medium text-[#7a7686]">{t('fortuneDraw.scoreLabel')}</p>
          <p className="mt-0.5 font-serif leading-none" data-testid="draw-score">
            <span className="text-[44px] font-bold tabular-nums text-[#1b1d33]">{record.score}</span>
            <span className="ml-1 text-base font-semibold text-[#7a7686]">{t('fortuneDraw.scoreOutOf')}</span>
          </p>
        </div>
        <span className="mb-1 rounded-full bg-[#060b24] px-3.5 py-1.5 text-sm font-semibold text-[#e8c47c]">{record.gradeLabel}</span>
      </div>

      <p className="mt-4 font-serif text-[18px] font-semibold leading-[1.5]">{record.headline}</p>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        {lucky.map((x) => (
          <div key={x.label} className="rounded-xl bg-[#ece2c9] px-2 py-3">
            <dt className="text-[11px] font-medium text-[#7a6a4a]">{x.label}</dt>
            <dd className="mt-1 break-keep text-[15px] font-semibold leading-snug text-[#1b1d33]">{x.value}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-3 text-[12px] leading-relaxed text-[#7a7686]">{t('fortuneDraw.scoreNote')}</p>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" onClick={onShare} className="flex h-12 items-center justify-center gap-1.5 rounded-full border border-[#c9b98f] bg-transparent px-4 text-[15px] font-semibold text-[#1b1d33]">
          <Share2 className="size-4 text-[#8a6a2f]" aria-hidden />
          {t('fortuneDraw.share')}
        </button>
        <Link to="/today" className="flex h-12 items-center justify-center gap-1 rounded-full bg-[#060b24] px-4 text-[15px] font-semibold text-[#f4ecd9]">
          {t('fortuneDraw.more')}
          <ChevronRight className="size-4 text-[#e8c47c]" aria-hidden />
        </Link>
      </div>
      <p className="mt-3 text-center text-xs text-[#7a7686]">{t('fortuneDraw.onceADay')}</p>
      {/* 운세 → 상담: 고른 상담사 방으로(질문은 보내지 않는다). 토스 미니앱에는 AI 상담이 없다 */}
      {!IS_TOSS && <DrawCounselorLinks record={record} />}
    </article>
  );
}

/**
 * 운세 카드 아래 '이 운세로 상담하기' — 오늘의 운세 화면의 FortuneCounselorCard 처럼 상담사 넷을 말투 유형과 함께 보여 주고
 * 사용자가 고른 상담사 방으로 간다(상담사는 말투 유형으로 나뉘고 모두 모든 분야를 받는다). 질문은 보내지 않는다
 */
function DrawCounselorLinks({ record }: { record: DrawRecord }) {
  const label = record.field ? FORTUNE_CATEGORY_LABEL[record.field] : null;
  // 관리자가 숨긴 상담사는 뺀다(받지 못하면 넷 모두)
  const visible = useVisibleCounselors();
  return (
    <div data-draw-counselors className="mt-4 border-t border-[#e2d6bb] pt-4">
      <p className="text-[15px] font-semibold text-[#1b1d33]">{t('ask.fortuneCard.title')}</p>
      <p className="mt-0.5 text-[13px] leading-relaxed text-[#7a7686]">{fortuneCardBody(label)}</p>
      <ul className="mt-3 grid grid-cols-4 gap-1.5">
        {visible.map((c) => {
          const persona = COUNSELOR_PERSONAS[c];
          return (
            <li key={c}>
              <Link
                to={counselorPath(c, { fromToday: true })}
                // 들어온 경로는 운세 뽑기 — 주소는 오늘의 운세 카드와 같이 ?from=today(첫 추천 질문), 기록용 경로만 state 로 나눈다
                state={{ from: 'draw' } satisfies RoomEntry}
                data-draw-counselor={c}
                aria-label={t('ask.fortuneCard.drawLink', { ...counselorVars(c), style: persona.style })}
                className="flex flex-col items-center gap-1 rounded-xl py-2 hover:bg-[#efe5cf]"
              >
                <CounselorAvatar counselor={c} size="lg" />
                <span className="text-[14px] font-semibold text-[#1b1d33]">{persona.name}</span>
                <span className="text-[11px] text-[#7a7686]">{persona.style}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** 점대 개수만큼 사방으로 퍼지는 금빛 별가루 각도(도) */
const SPARK_ANGLES = [0, 40, 80, 120, 160, 200, 240, 280, 320];

/**
 * 점통을 누를 때 점통 위로 떠오르는 달 효과 — 금빛 초승달이 커지며 사라지고, 둥근 빛 고리와 별가루가 퍼진다.
 * 장식이라 화면 읽기에서는 숨기고, 움직임 줄이기 설정이면 그리지 않는다(draw 에서 burst 를 올리지 않음).
 */
function MoonBurst() {
  return (
    <span aria-hidden className="pointer-events-none absolute left-1/2 top-[22%] z-[2] block size-0">
      <span className="animate-moon-ring absolute left-0 top-0 block size-[150px] rounded-full border-2 border-[#e8c47c]/80 shadow-[0_0_24px_rgba(232,196,124,0.6),inset_0_0_18px_rgba(232,196,124,0.4)]" />
      <svg viewBox="0 0 64 64" className="animate-moon-burst absolute left-0 top-0 block size-[88px] drop-shadow-[0_0_14px_rgba(255,220,150,0.95)]">
        <defs>
          <radialGradient id="moon-burst-fill" cx="40%" cy="40%" r="70%">
            <stop offset="0%" stopColor="#fff6dc" />
            <stop offset="100%" stopColor="#e8c47c" />
          </radialGradient>
        </defs>
        <path d="M40 6a26 26 0 1 0 18 44A22 22 0 1 1 40 6z" fill="url(#moon-burst-fill)" />
      </svg>
      {SPARK_ANGLES.map((a, i) => (
        <span
          key={a}
          className="animate-moon-spark absolute left-0 top-0 block size-[7px] rounded-full bg-[#ffe7b0] shadow-[0_0_10px_3px_rgba(232,196,124,0.8)]"
          style={{ '--a': `${a}deg`, animationDelay: `${(i % 3) * 40}ms` } as React.CSSProperties}
        />
      ))}
    </span>
  );
}
