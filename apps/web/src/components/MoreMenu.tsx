import { TAEKIL_PRODUCT_ID } from '@saju/shared';
import { BookOpen, CalendarCheck, CalendarDays, ChevronRight, CloudMoon, GalleryVerticalEnd, GraduationCap, HeartHandshake, ScrollText, ShieldCheck, Star, Sun, type LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import { useProducts } from '@/hooks/queries';
import { t } from '@/lib/copy';
import { targetFortuneYear, won } from '@/lib/format';
import { IS_TOSS } from '@/lib/platform';
import { cx } from './ui';

/** 다른 운세 바로가기 — 첫 화면·오늘 탭에서 같은 버튼 묶음을 쓴다 */
const ITEMS: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/today', label: '오늘의 운세', icon: CalendarDays },
  { to: '/yearly', label: `${targetFortuneYear()} 신년운세`, icon: Sun },
  { to: '/compatibility', label: '궁합', icon: HeartHandshake },
  { to: '/tarot', label: '타로', icon: GalleryVerticalEnd },
  { to: '/tojeong', label: '토정비결', icon: ScrollText },
  { to: '/dream', label: '꿈해몽', icon: CloudMoon },
  { to: '/zodiac', label: '띠·별자리', icon: Star },
  { to: '/taekil', label: '좋은 날 고르기', icon: CalendarCheck },
  { to: '/manse', label: '만세력', icon: BookOpen },
];

/** 안내 화면 바로가기 한 줄 — 아이콘·이름·한 줄 설명 */
function GuideLink({ to, icon: Icon, name, desc, className }: { to: string; icon: LucideIcon; name: string; desc: string; className?: string }) {
  return (
    <Link to={to} className={cx('flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3.5 transition-colors hover:border-line-strong', className)}>
      <Icon className="size-6 shrink-0 text-gold" strokeWidth={1.5} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">{name}</span>
        <span className="block text-sm text-ink-2">{desc}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden />
    </Link>
  );
}

/** 사주가 처음인 사람을 위한 안내 화면(/basics) 바로가기 */
export function BasicsLink({ className }: { className?: string }) {
  return <GuideLink to="/basics" icon={GraduationCap} name="사주 기초" desc="사주가 처음이라면 여기부터 읽어 보세요" className={className} />;
}

/** 계산 방법·검증 결과 공개 화면(/accuracy) 바로가기 */
export function AccuracyLink({ className }: { className?: string }) {
  return <GuideLink to="/accuracy" icon={ShieldCheck} name={t('menu.items.accuracy.name')} desc={t('menu.items.accuracy.desc')} className={className} />;
}

export function MoreMenu({ title = '다른 운세 보기', exclude, className }: { title?: string; exclude?: string; className?: string }) {
  const titleId = useId();
  // 토스 미니앱 첫 버전에는 타로가 없다
  const items = ITEMS.filter((i) => i.to !== exclude && !(IS_TOSS && i.to === '/tarot'));
  const tiles = items.length % 3 === 0;
  return (
    <section className={className} aria-labelledby={titleId}>
      <h2 id={titleId} className="text-lg font-semibold">
        {title}
      </h2>
      {/* 3의 배수면 3칸 타일. 아니면 모바일은 2칸 목록형(4칸이면 '2027 신년운세'처럼 긴 이름이 두 줄로 꺾인다), 데스크톱은 한 줄 */}
      <ul className={cx('mt-3 grid gap-2', tiles ? 'grid-cols-3' : 'grid-cols-2 lg:grid-cols-8')}>
        {items.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <Link
              to={to}
              className={cx(
                'flex h-full items-center gap-2 rounded-2xl border border-line bg-surface transition-colors hover:border-line-strong',
                tiles ? 'flex-col px-2 py-4 text-center' : 'flex-row px-4 py-3 text-left lg:flex-col lg:px-2 lg:py-4 lg:text-center',
              )}
            >
              <Icon className="size-6 shrink-0 text-gold" strokeWidth={1.5} aria-hidden />
              <span className="text-[13px] font-medium leading-tight break-keep">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── PC 전체 운세(/menu) — 묶음별 4열 카드. 모바일 /menu 는 위 MoreMenu 를 그대로 쓴다 ── */

type TagKind = 'free' | 'paid' | 'mixed';
type DirectoryId = 'today' | 'zodiac' | 'horoscope' | 'tarotDaily' | 'saju' | 'yearly' | 'tojeong' | 'compatibility' | 'ask' | 'tarotAsk' | 'dream' | 'taekil' | 'manse' | 'basics' | 'accuracy';

/** 메뉴 하나 — 한자 한 글자, 주소. 이름·설명은 ko.json 의 menu.items.<id> */
const DIRECTORY_ITEMS: Record<DirectoryId, { to: string; glyph: string }> = {
  today: { to: '/today', glyph: '日' },
  zodiac: { to: '/zodiac', glyph: '支' },
  horoscope: { to: '/horoscope', glyph: '星' },
  tarotDaily: { to: '/tarot/daily', glyph: '牌' },
  saju: { to: '/saju', glyph: '命' },
  yearly: { to: '/yearly', glyph: '年' },
  tojeong: { to: '/tojeong', glyph: '卦' },
  compatibility: { to: '/compatibility', glyph: '合' },
  ask: { to: '/ask', glyph: '問' },
  tarotAsk: { to: '/tarot', glyph: '塔' },
  dream: { to: '/dream', glyph: '夢' },
  taekil: { to: '/taekil', glyph: '擇' },
  manse: { to: '/manse', glyph: '曆' },
  basics: { to: '/basics', glyph: '學' },
  accuracy: { to: '/accuracy', glyph: '驗' },
};

const DIRECTORY_GROUPS: { key: string; items: DirectoryId[] }[] = [
  { key: 'daily', items: ['today', 'zodiac', 'horoscope', 'tarotDaily'] },
  { key: 'saju', items: ['saju', 'yearly', 'tojeong', 'compatibility'] },
  { key: 'worry', items: ['ask', 'tarotAsk', 'dream', 'taekil'] },
  { key: 'browse', items: ['manse', 'basics', 'accuracy'] },
];

const TAG_STYLE: Record<TagKind, string> = {
  free: 'bg-wood-soft text-wood-ink',
  paid: 'bg-earth-soft text-earth-ink',
  mixed: 'bg-subtle text-ink-2',
};

/** 무료·유료 표시 — 가격은 서버 상품 목록(catalog.ts)에서 읽는다. 목록이 오기 전에는 가격 없이 적는다 */
function useDirectoryTags(): Record<DirectoryId, { kind: TagKind; text: string }> {
  const { data: products } = useProducts();
  const year = targetFortuneYear();
  const price = (id: string) => products?.find((p) => p.id === id)?.price;
  const tarotPrices = (products ?? []).filter((p) => p.id.startsWith('tarot_')).map((p) => p.price);
  const tarotMin = tarotPrices.length > 0 ? Math.min(...tarotPrices) : undefined;
  const yearly = price(`report_newyear_${year}`);
  const compat = price('report_compat');
  const taekil = price(TAEKIL_PRODUCT_ID);
  const free = { kind: 'free' as const, text: t('menu.tag.free') };
  const plus = (p: number | undefined, fallback: string) => ({ kind: 'mixed' as const, text: p ? t('menu.tag.freePlus', { price: won(p) }) : fallback });
  return {
    today: free,
    zodiac: free,
    horoscope: free,
    tarotDaily: free,
    saju: { kind: 'mixed', text: t('menu.tag.freeReport') },
    // 그해 신년운세 상품이 아직 없으면(판매 전) 무료 미리보기만 있다
    yearly: products && yearly === undefined ? free : plus(yearly, t('menu.tag.freeReport')),
    tojeong: free,
    compatibility: plus(compat, t('menu.tag.freeReport')),
    ask: { kind: 'paid', text: t('menu.tag.credits') },
    tarotAsk: { kind: 'mixed', text: tarotMin ? t('menu.tag.freeFrom', { price: won(tarotMin) }) : t('menu.tag.freeDetail') },
    dream: { kind: 'mixed', text: t('menu.tag.freeCredits') },
    taekil: plus(taekil, t('menu.tag.freeDetail')),
    manse: free,
    basics: free,
    accuracy: free,
  };
}

const itemName = (id: DirectoryId) => (id === 'yearly' ? t('menu.items.yearly.name', { year: targetFortuneYear() }) : t(`menu.items.${id}.name`));
// 토스 미니앱 첫 버전에는 타로가 없다
const visible = (id: DirectoryId) => !(IS_TOSS && (id === 'tarotDaily' || id === 'tarotAsk'));

/** 한자 한 글자 표시 */
function Glyph({ glyph, className }: { glyph: string; className?: string }) {
  return (
    <span className={cx('grid shrink-0 place-items-center rounded-xl bg-action font-serif font-bold text-on-action', className ?? 'size-11 text-[22px]')} aria-hidden>
      {glyph}
    </span>
  );
}

/** 전체 운세 PC 구성 — 매일 보는 운세 / 사주로 보는 운세 / 고민이 있을 때 / 찾아보기 */
export function FortuneDirectory({ className }: { className?: string }) {
  const tags = useDirectoryTags();
  return (
    <div className={cx('space-y-10', className)}>
      {DIRECTORY_GROUPS.map((g) => {
        const items = g.items.filter(visible);
        return (
          <section key={g.key} aria-labelledby={`menu-group-${g.key}`}>
            <h2 id={`menu-group-${g.key}`} className="text-xl font-bold">
              {t(`menu.groups.${g.key}`)}
            </h2>
            <ul className="mt-4 grid grid-cols-4 gap-4">
              {items.map((id) => {
                const { to, glyph } = DIRECTORY_ITEMS[id];
                const tag = tags[id];
                return (
                  <li key={id}>
                    <Link to={to} className="flex h-full min-h-[10.5rem] flex-col gap-2.5 rounded-3xl border border-line bg-surface p-[22px] transition-colors hover:border-line-strong">
                      <span className="flex items-center justify-between gap-2">
                        <Glyph glyph={glyph} />
                        <span className={cx('rounded-full px-2.5 py-1 text-xs font-semibold', TAG_STYLE[tag.kind])}>{tag.text}</span>
                      </span>
                      <span className="mt-1 text-[17px] font-bold">{itemName(id)}</span>
                      <span className="text-sm leading-relaxed text-ink-2 break-keep">{t(`menu.items.${id}.desc`)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** PC 오른쪽 보조 영역의 관련 메뉴 — 한자·이름·한 줄 설명 */
export function RelatedLinks({ ids, title, className }: { ids: DirectoryId[]; title?: string; className?: string }) {
  const titleId = useId();
  return (
    <section className={cx('rounded-3xl border border-line bg-surface p-6', className)} aria-labelledby={titleId}>
      <h2 id={titleId} className="text-[17px] font-bold">
        {title ?? t('menu.related')}
      </h2>
      <ul className="mt-3 divide-y divide-line">
        {ids.filter(visible).map((id) => {
          const { to, glyph } = DIRECTORY_ITEMS[id];
          return (
            <li key={id}>
              <Link to={to} className="group flex items-center gap-3 py-3">
                <Glyph glyph={glyph} className="size-9 text-lg" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold group-hover:text-gold">{itemName(id)}</span>
                  <span className="block truncate text-[13px] text-ink-3">{t(`menu.items.${id}.desc`)}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-ink-3" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
      <Link to="/menu" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-ink-2 hover:text-ink">
        {t('menu.all')}
        <ChevronRight className="size-4" aria-hidden />
      </Link>
    </section>
  );
}
