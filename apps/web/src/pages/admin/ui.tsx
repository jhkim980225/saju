/**
 * 관리자 화면 공용 조각 — 숫자 카드, 표, 쪽 넘김, 상태 표시, 집계 기준 시각·새로 고침, 기간 고르기, 관리자 로그인 칸
 */
import { ADMIN_STATS_DAYS, type AdminOrderRowDto, type AdminStatsDays } from '@saju/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Copy, RefreshCw } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from '@/components/Toast';
import { Badge, Button, Card, Field, Segmented, TextInput, cx } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { useSession } from '@/lib/session';

export const STATUS_LABEL: Record<AdminOrderRowDto['status'], string> = { pending: '결제 대기', paid: '결제 완료', failed: '실패', canceled: '취소', refunded: '환불' };
export const num = (n: number) => n.toLocaleString('ko-KR');
export const when = (t: number | null | undefined) => (t ? new Date(t).toLocaleString('ko-KR', { year: '2-digit', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');
/** 시:분 — 집계 기준 시각 표시 */
export const hhmm = (t: number) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
/** 전체 가운데 차지하는 몫(%) — 전체가 0 이면 '-' */
export const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '-');

export function AdminTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold text-ink">{children}</h1>
      {right}
    </div>
  );
}

/** 새로 고침 버튼 — 화면 제목 오른쪽에 둔다 */
export function RefreshButton({ fetching, onRefresh }: { fetching: boolean; onRefresh: () => void }) {
  return (
    <Button size="sm" variant="ghost" onClick={onRefresh} loading={fetching} aria-label="새로 고침">
      <RefreshCw className="size-4" />
    </Button>
  );
}

/** 집계 기준 시각(받았을 때만)과 새로 고침 버튼 */
export function AsOfRefresh({ generatedAt, fetching, onRefresh }: { generatedAt: number | undefined; fetching: boolean; onRefresh: () => void }) {
  return (
    <div className="flex items-center gap-2 text-xs text-ink-3">
      {generatedAt !== undefined && <Badge>{hhmm(generatedAt)} 기준</Badge>}
      <RefreshButton fetching={fetching} onRefresh={onRefresh} />
    </div>
  );
}

/** 집계 기간(일) 고르기 */
export function DaysPicker({ name, days, onChange }: { name: string; days: AdminStatsDays; onChange: (days: AdminStatsDays) => void }) {
  return (
    <div className="mb-4 w-56">
      <Segmented name={name} value={String(days) as `${AdminStatsDays}`} onChange={(v) => onChange(Number(v) as AdminStatsDays)} options={ADMIN_STATS_DAYS.map((n) => ({ value: String(n) as `${AdminStatsDays}`, label: `${n}일` }))} />
    </div>
  );
}

/** 카드 머리 — 제목, 오른쪽 짧은 표시, 설명 */
export function CardHead({ title, right, desc }: { title: string; right?: string; desc: string }) {
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        {right && <p className="text-xs text-ink-3">{right}</p>}
      </div>
      <p className="mt-1 text-xs text-ink-3">{desc}</p>
    </>
  );
}

export function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-4 py-3">
      <p className="text-xs text-ink-3">{label}</p>
      <p className="tabular mt-1 text-xl font-bold">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-ink-3">{sub}</p>}
    </div>
  );
}

/** 표 — 첫 칸은 왼쪽, 나머지는 오른쪽 정렬이 기본. align 으로 칸마다 바꾼다 */
export function Table({ head, rows, align, empty }: { head: string[]; rows: ReactNode[][]; align?: ('l' | 'r')[]; empty?: string }) {
  if (rows.length === 0 && empty) return <p className="mt-3 text-sm text-ink-3">{empty}</p>;
  const side = (i: number) => ((align?.[i] ?? (i === 0 ? 'l' : 'r')) === 'l' ? 'text-left' : 'text-right');
  return (
    <div className="overflow-x-auto">
      <table className="tabular w-full text-sm">
        <thead>
          <tr className="border-b border-line text-xs text-ink-3">
            {head.map((h, i) => (
              <th key={h} className={cx('whitespace-nowrap px-2 py-2 font-medium', side(i))}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className="border-b border-line last:border-0 hover:bg-subtle/60">
              {r.map((c, i) => (
                <td key={i} className={cx('whitespace-nowrap px-2 py-2', side(i))}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** ID 전체를 보여 주고 눌러서 복사한다 */
export function IdText({ id, className }: { id: string; className?: string }) {
  return (
    <button
      type="button"
      title="눌러서 복사"
      aria-label={`${id} 복사`}
      onClick={() => void navigator.clipboard?.writeText(id).then(() => toast('복사했어요'), () => undefined)}
      className={cx('inline-flex items-center gap-1 font-mono text-xs text-ink-2 hover:text-ink', className)}
    >
      {id}
      <Copy className="size-3 shrink-0 opacity-50" aria-hidden />
    </button>
  );
}

export function StatusBadge({ status, refundRequested }: { status: AdminOrderRowDto['status']; refundRequested?: boolean }) {
  const tone = status === 'paid' ? 'bg-success/10 text-success' : status === 'refunded' || status === 'canceled' ? 'bg-danger/10 text-danger' : 'bg-subtle text-ink-3';
  return (
    <span className="inline-flex items-center gap-1">
      <span className={cx('rounded-full px-2 py-0.5 text-xs font-medium', tone)}>{STATUS_LABEL[status] ?? status}</span>
      {refundRequested && status === 'paid' && <span className="rounded-full bg-gold/15 px-2 py-0.5 text-xs font-medium text-gold">환불 요청</span>}
    </span>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const last = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-ink-3">
      <span className="tabular">
        전체 {num(total)}건 · {num(page)} / {num(last)}쪽
      </span>
      <div className="flex gap-2">
        <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          이전
        </Button>
        <Button size="sm" variant="ghost" disabled={page >= last} onClick={() => onPage(page + 1)}>
          다음
        </Button>
      </div>
    </div>
  );
}

/** 검색 칸 — 입력을 마치고 찾기를 눌렀을 때만 요청한다 */
export function SearchBox({ initial, placeholder, onSearch }: { initial: string; placeholder: string; onSearch: (q: string) => void }) {
  const [q, setQ] = useState(initial);
  return (
    <form
      role="search"
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(q.trim());
      }}
    >
      <TextInput aria-label="검색어" className="h-11" value={q} placeholder={placeholder} onChange={(e) => setQ(e.target.value)} />
      <Button type="submit" size="sm" className="h-11 shrink-0 px-5">
        찾기
      </Button>
    </form>
  );
}

/** 관리자 로그인 — 일반 로그인 화면(서비스 소개·소셜 버튼) 대신 이메일·비밀번호 칸만 둔다. 관리자 계정은 이메일 계정이다 */
export function AdminLogin({ signedInAsOther }: { signedInAsOther: boolean }) {
  const qc = useQueryClient();
  const setTokens = useSession((s) => s.setTokens);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const tokens = await api.login({ email, password });
      if (tokens.user.role !== 'admin') setError('관리자 계정이 아니에요. 관리자 이메일로 다시 로그인해 주세요.');
      setTokens(tokens);
      await qc.invalidateQueries();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="mx-auto mt-6 max-w-sm p-6">
      <h2 className="text-lg font-semibold text-ink">관리자 로그인</h2>
      {signedInAsOther && !error && <p className="mt-1 text-sm text-ink-3">지금 계정은 관리자 계정이 아니에요.</p>}
      <form onSubmit={submit} noValidate className="mt-5 space-y-4">
        <Field label="이메일" htmlFor="admin-email">
          <TextInput id="admin-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="비밀번호" htmlFor="admin-password">
          <TextInput id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" loading={busy} disabled={!email || !password}>
          로그인
        </Button>
      </form>
    </Card>
  );
}
