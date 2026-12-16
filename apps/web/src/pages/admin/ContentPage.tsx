/**
 * 콘텐츠 점검(/admin/content) — 그림 준비 상태, 상품과 결제창 연결, 마감이 있는 일
 * - 그림 준비 상태: 그림 파일은 웹 번들에만 있어 웹이 직접 계산한다(contentArt.ts). 배포된 번들 기준이다.
 * - 상품과 결제창 연결·마감: 서버 GET /admin/content(관리자만). 결제창 링크 주소는 받지 않고 연결 여부만 받는다.
 */
import type { AdminContentDeadlineDto, AdminContentDto } from '@saju/shared';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { Button, Card, ErrorState, Spinner, cx } from '@/components/ui';
import { qk } from '@/hooks/queries';
import { api } from '@/lib/api';
import { won } from '@/lib/format';
import { artGroups, type ArtGroupStatus } from './contentArt';
import { AdminTitle, Table, num } from './ui';

type Tone = 'ok' | 'warn' | 'bad' | 'plain';
const TONE: Record<Tone, string> = {
  ok: 'bg-success/10 text-success',
  warn: 'bg-gold/15 text-gold',
  bad: 'bg-danger/10 text-danger',
  plain: 'bg-subtle text-ink-3',
};

function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={cx('whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', TONE[tone])}>{children}</span>;
}

function Section({ title, right, desc, children }: { title: string; right?: ReactNode; desc?: ReactNode; children: ReactNode }) {
  return (
    <Card as="section" className="p-4 a-lg:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold">{title}</h2>
        {right && <div className="text-xs text-ink-3">{right}</div>}
      </div>
      {desc && <div className="mt-1.5 mb-3 text-[13px] leading-relaxed text-ink-3">{desc}</div>}
      {children}
    </Card>
  );
}

/* ── 그림 준비 상태 ── */

function artStatus(g: ArtGroupStatus): { tone: Tone; text: string } {
  if (g.missing.length === 0) return { tone: 'ok', text: '모두 있음' };
  if (g.fallback === 'all' && !g.shownAsArt) return { tone: 'plain', text: `${g.fallbackText} 표시 중` };
  return { tone: 'warn', text: `${num(g.missing.length)}장 필요` };
}

function MissingList({ g }: { g: ArtGroupStatus }) {
  if (g.missing.length === 0) return <span className="text-ink-3">-</span>;
  return (
    <span className="block max-w-md whitespace-normal leading-relaxed">
      {g.missing.map((m, i) => (
        <span key={m.key}>
          {i > 0 && ', '}
          {m.label} <code className="text-xs text-ink-3">{m.file}</code>
        </span>
      ))}
    </span>
  );
}

function ArtSection() {
  const groups = useMemo(() => artGroups(), []);
  return (
    <Section
      title="그림 준비 상태"
      right="지금 열린 웹 번들 기준"
      desc={
        <>
          빠진 그림 자리는 상담사·상품 카드는 남색 바탕에 달 아이콘으로, 무료 카드·안내 배너는 9장(2장)이 모두 들어올 때까지 예전 모양으로 보여 줘요. 그림은
          <code className="mx-1 text-xs">apps/web/src/assets/cards/</code>에 넣고 배포하면 바뀌어요. 규칙은 docs/COUNSELOR_ART.md, docs/FREE_CARD_ART.md 에 있어요.
        </>
      }
    >
      <Table
        head={['묶음', '들어온 그림', '빠진 그림', '상태']}
        align={['l', 'r', 'l', 'l']}
        rows={groups.map((g) => {
          const s = artStatus(g);
          return [
            <span key="t" className="font-semibold text-ink">
              {g.title}
            </span>,
            `${num(g.present.length)} / ${num(g.total)}`,
            <MissingList key="m" g={g} />,
            <Pill key="s" tone={s.tone}>
              {s.text}
            </Pill>,
          ];
        })}
      />
    </Section>
  );
}

/* ── 상품과 결제창 연결 ── */

const PROVIDER_LABEL: Record<AdminContentDto['payments']['provider'], string> = { groble: '그로블', toss: '토스페이먼츠', portone: '포트원', mock: '개발용 가짜 결제(mock)' };

function PaymentsNotice({ p }: { p: AdminContentDto['payments'] }) {
  const notes: string[] = [];
  if (!p.grobleActive) notes.push(`지금 웹 결제사는 ${PROVIDER_LABEL[p.provider]}이고 그로블은 꺼져 있어요. 아래 결제창 연결은 그로블로 바꿨을 때의 상태예요.`);
  if (p.linksInvalid) notes.push('GROBLE_PRODUCT_LINKS 형식이 틀려 읽지 못했어요. 비밀 값을 `상품ID=https://groble.im/payment/<결제창 ID>` 형식으로 다시 넣어 주세요.');
  else if (p.grobleActive && !p.grobleConfigured) notes.push('그로블 웹훅 시크릿(GROBLE_WEBHOOK_SECRET)이나 결제창 링크(GROBLE_PRODUCT_LINKS)가 없어 웹 결제가 꺼져 있어요.');
  if (notes.length === 0) return null;
  return (
    <div role="status" className="mb-3 space-y-1 rounded-xl bg-gold/10 px-3 py-2 text-[13px] leading-relaxed text-ink-2">
      {notes.map((n) => (
        <p key={n}>{n}</p>
      ))}
    </div>
  );
}

function StoreIds({ ios, android }: { ios: string | null; android: string | null }) {
  if (!ios && !android) return <span className="text-ink-3">없음</span>;
  return (
    <span className="block font-mono text-xs leading-relaxed text-ink-2">
      <span className="block">iOS {ios ?? '없음'}</span>
      <span className="block">Android {android ?? '없음'}</span>
    </span>
  );
}

function ProductsSection({ data }: { data: AdminContentDto }) {
  const { products, payments } = data;
  return (
    <Section
      title="상품과 결제창 연결"
      right={`결제창 연결 ${num(payments.linkedCount)} / ${num(products.length)}`}
      desc="서버 상품 목록(catalog.ts)의 판매 중인 상품과 그로블 결제창 링크(GROBLE_PRODUCT_LINKS)를 대조해요. 결제창이 없는 상품은 웹에서 주문하면 501(NOT_CONFIGURED)로 막혀요. 가격은 서버 값 그대로이고 할인 표시는 없어요. 링크 주소는 보여 주지 않아요."
    >
      <PaymentsNotice p={payments} />
      <Table
        head={['상품', '가격', '그로블 결제창', '스토어 상품 ID', '상태']}
        align={['l', 'r', 'l', 'l', 'l']}
        rows={products.map((p) => [
          <span key="n" className="block">
            <span className="block font-semibold text-ink">{p.name}</span>
            <span className="block font-mono text-xs text-ink-3">{p.productId}</span>
          </span>,
          won(p.price),
          p.grobleLinked ? '연결됨' : <span className="text-danger">없음</span>,
          <StoreIds key="s" ios={p.iosProductId} android={p.androidProductId} />,
          <Pill key="st" tone={p.status === 'ok' ? 'ok' : 'bad'}>
            {p.status === 'ok' ? '정상' : '결제창 없음'}
          </Pill>,
        ])}
        empty="판매 중인 상품이 없어요."
      />
    </Section>
  );
}

/* ── 마감이 있는 일 ── */

function remaining(d: AdminContentDeadlineDto): string {
  if (d.status === 'done') return '-';
  if (d.daysLeft === 0) return '오늘까지';
  return d.daysLeft > 0 ? `${num(d.daysLeft)}일 남음` : `${num(-d.daysLeft)}일 지남`;
}

function deadlineStatus(d: AdminContentDeadlineDto): { tone: Tone; text: string } {
  if (d.status === 'done') return { tone: 'ok', text: '완료' };
  if (d.status === 'overdue') return { tone: 'bad', text: '기한 지남' };
  return d.daysLeft <= 60 ? { tone: 'warn', text: '곧 마감' } : { tone: 'plain', text: '남음' };
}

function DeadlinesSection({ data }: { data: AdminContentDto }) {
  return (
    <Section title="마감이 있는 일" right={`오늘 ${data.today} (한국 시간)`} desc="저장소 문서(CLAUDE.md, docs/LAUNCH_TODO.md)에 날짜가 적힌 일만 보여 줘요. 2028 신년운세는 catalog.ts 에 상품이 생기면 완료로 바뀌어요.">
      <Table
        head={['할 일', '기한', '남은 기간', '상태', '근거']}
        align={['l', 'l', 'r', 'l', 'l']}
        rows={data.deadlines.map((d) => {
          const s = deadlineStatus(d);
          return [
            <span key="t" className="block max-w-md whitespace-normal">
              <span className="block font-semibold text-ink">{d.title}</span>
              {d.note && <span className="mt-0.5 block text-xs leading-relaxed text-ink-3">{d.note}</span>}
            </span>,
            d.dueDate,
            remaining(d),
            <Pill key="s" tone={s.tone}>
              {s.text}
            </Pill>,
            <span key="src" className="text-xs text-ink-3">
              {d.source}
            </span>,
          ];
        })}
        empty="마감이 있는 일이 없어요."
      />
    </Section>
  );
}

export function AdminContentPage() {
  const content = useQuery({ queryKey: qk.adminContent, queryFn: api.adminContent, staleTime: 30_000 });
  return (
    <>
      <AdminTitle
        right={
          <Button size="sm" variant="ghost" onClick={() => void content.refetch()} loading={content.isFetching} aria-label="새로 고침">
            <RefreshCw className="size-4" />
          </Button>
        }
      >
        콘텐츠 점검
      </AdminTitle>
      <p className="-mt-3 mb-5 text-sm text-ink-2">그림 파일, 상품과 결제창 연결, 마감이 있는 일을 한 화면에서 확인해요. 그림은 배포된 번들을 기준으로 보여 주므로 새 그림을 넣으면 다음 배포 뒤에 바뀌어요.</p>
      <div className="space-y-4">
        <ArtSection />
        {content.isLoading && <Spinner />}
        {content.isError && <ErrorState title="점검 정보를 불러오지 못했어요" body={content.error.message} onRetry={() => void content.refetch()} />}
        {content.data && (
          <>
            <ProductsSection data={content.data} />
            <DeadlinesSection data={content.data} />
          </>
        )}
      </div>
    </>
  );
}
