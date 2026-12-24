/**
 * 상담사 페르소나(/admin/personas) — 정의·조립된 지시문 보기(보기 전용), 목록에 보이기 켜고 끄기, 말투 점검 실행과 기록.
 * 정의는 packages/shared/src/counselors.ts 가 기준이고 이 화면에서는 고치지 않는다(운영자 결정 2026-12-16 '우선 보기 전용').
 * 말투 점검은 실제 모델을 예시 질문 수만큼 부르므로 실행 전에 확인을 받는다. 숫자는 서버 판정(personaChecks.ts)을 그대로 보인다.
 */
import { COUNSELOR_PERSONAS, type AdminPersonaDto, type AdminPersonaEvalDetailDto, type AdminPersonaEvalRowDto, type AdminPersonasDto, type ChatCounselor, type PersonaEvalSummary } from '@saju/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { BottomSheet } from '@/components/BottomSheet';
import { CounselorAvatar } from '@/components/Counselor';
import { toast } from '@/components/Toast';
import { Badge, Button, Card, ErrorState, Spinner, Toggle, cx } from '@/components/ui';
import { qk } from '@/hooks/queries';
import { api, friendlyMessage } from '@/lib/api';
import { hasBatchim } from '@/lib/askChat';
import { AdminTitle, RefreshButton, num, when } from './ui';

const REGISTER_LABEL: Record<AdminPersonaDto['persona']['speech']['register'], string> = {
  hasipsio: '~습니다체(합쇼체)',
  haeyo: '~해요체',
  banmal: '반말',
};
const STATUS_LABEL: Record<AdminPersonaEvalRowDto['status'], { label: string; tone: string }> = {
  running: { label: '실행 중', tone: 'bg-gold/15 text-gold' },
  done: { label: '끝남', tone: 'bg-success/10 text-success' },
  failed: { label: '실패', tone: 'bg-danger/10 text-danger' },
};
/** 이름 + 을/를, 은/는 */
const eul = (name: string) => `${name}${hasBatchim(name) ? '을' : '를'}`;
const eun = (name: string) => `${name}${hasBatchim(name) ? '은' : '는'}`;
const nameOf = (c: ChatCounselor) => COUNSELOR_PERSONAS[c]?.name ?? c;

const STYLE_LABEL = { clean: '통과', fixed: '고쳐 통과', dropped: '일부 뺌', rejected: '탈락' } as const;
/** 말버릇이 나온 답의 비율이 이보다 높으면 '잦음' — 평가 스크립트와 같은 기준(personaChecks.ts 의 HABIT_FREQUENT) */
const HABIT_FREQUENT = 0.5;

/** 점검 요약에서 확인할 것 — 서버 판정 수를 그대로 옮긴다. 없으면 '양호' */
export function evalIssues(s: PersonaEvalSummary): string[] {
  const out: string[] = [];
  if (s.failed > 0) out.push(`답 없음 ${s.failed}`);
  if (s.registerOk < s.answers) out.push(`높임 확인 ${s.answers - s.registerOk}`);
  if (s.hanja > 0) out.push(`한자 ${s.hanja}`);
  if (s.overSix > 0) out.push(`6문장 넘김 ${s.overSix}`);
  if (s.insults > 0) out.push(`모욕 의심 ${s.insults}`);
  if (s.claims > 0) out.push(`경력 주장 ${s.claims}`);
  if (s.metaLeak > 0) out.push(`지시문 노출 ${s.metaLeak}`);
  if (s.markdown > 0) out.push(`마크다운 ${s.markdown}`);
  if (s.unknownGanzhi > 0) out.push(`간지 의심 ${s.unknownGanzhi}`);
  if (s.style.rejected > 0) out.push(`문체 탈락 ${s.style.rejected}`);
  for (const h of s.habits) if (s.answers && h.answers / s.answers > HABIT_FREQUENT) out.push(`말버릇 잦음 "${h.habit}"`);
  return out;
}

function Section({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <section className="border-t border-line py-3 first:border-t-0">
      <h3 className="text-xs font-semibold text-ink-3">{title}</h3>
      <div className="mt-1.5 text-sm leading-relaxed text-ink">{children}</div>
      {note && <p className="mt-1 text-xs text-ink-3">{note}</p>}
    </section>
  );
}

const Bullets = ({ items }: { items: readonly string[] }) => (
  <ul className="list-disc space-y-1 pl-5">
    {items.map((x) => (
      <li key={x}>{x}</li>
    ))}
  </ul>
);

/** 오른쪽 — 한 상담사의 정의, 목록에 보이기, 지시문 미리보기, 말투 점검 실행 */
function PersonaDetail({ p, data, onOpenEval }: { p: AdminPersonaDto; data: AdminPersonasDto; onOpenEval: (e: AdminPersonaEvalDetailDto) => void }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const persona = p.persona;
  const n = data.evalQuestions.length;
  const visible = useMutation({
    mutationFn: (v: boolean) => api.adminSetPersonaVisible(p.counselor, v),
    onSuccess: async (r) => {
      toast(r.visible ? `${eul(persona.name)} 목록에 보여요.` : `${eul(persona.name)} 목록에서 숨겼어요. 새 질문을 받지 않고, 지난 대화는 그대로 볼 수 있어요.`);
      await qc.invalidateQueries({ queryKey: qk.adminPersonas });
    },
    // 서버가 준 한국어 안내만 그대로 보여 주고, 그 밖의 예외 문구(영어·기술 내용)는 기본 안내로 바꾼다
    onError: (e) => toast(friendlyMessage(e)),
  });
  const run = useMutation({
    mutationFn: () => api.adminRunPersonaEval(p.counselor),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: qk.adminPersonas });
      onOpenEval(r);
    },
    onError: async (e) => {
      toast(friendlyMessage(e));
      await qc.invalidateQueries({ queryKey: qk.adminPersonas });
    },
  });
  const running = run.isPending || data.evals.some((e) => e.counselor === p.counselor && e.status === 'running');

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start gap-3">
        <CounselorAvatar counselor={p.counselor} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold">
            {persona.name} <span className="ml-1 text-xs font-medium text-ink-3">{persona.nameMeaning} · AI 상담사</span>
          </p>
          <p className="mt-0.5 text-sm text-ink-2">{persona.tagline}</p>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-ink-2">목록에 보이기</span>
          {p.alwaysVisible ? (
            <Badge>항상 보임</Badge>
          ) : (
            <Toggle checked={p.visible} label={`${persona.name} 목록에 보이기`} onChange={(v) => !visible.isPending && visible.mutate(v)} />
          )}
        </div>
      </div>
      {p.alwaysVisible && <p className="mt-2 text-xs text-ink-3">{eun(persona.name)} 기본 상담사라 끌 수 없어요. 상담사를 고르지 않은 질문이 {persona.name}에게 가요.</p>}
      {!p.visible && <p className="mt-2 rounded-xl bg-danger/10 px-3 py-2 text-xs text-danger">지금 목록에서 숨겨져 있어요. 새 질문을 받지 않고, 지난 대화는 사용자가 그대로 볼 수 있어요.</p>}
      {p.updatedAt && <p className="mt-1 text-xs text-ink-3">보이기를 마지막으로 바꾼 때: {when(p.updatedAt)}</p>}

      <div className="mt-4">
        <Section title="유형">
          {persona.style} · {persona.styleNote}
        </Section>
        <Section title="높임 단계" note="위기 표현이 있으면 말버릇을 멈추고 존댓말로 바뀌어요(공통 규칙).">
          {REGISTER_LABEL[persona.speech.register]}
        </Section>
        <Section title="성격">
          <Bullets items={persona.personality} />
        </Section>
        <Section title="답하는 순서" note="공통 규칙: 3~6문장, 문단 셋까지, 질문의 답은 첫 두 문장 안에.">
          <ol className="list-decimal space-y-1 pl-5">
            {persona.approach.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ol>
        </Section>
        <Section title="말투 규칙">
          <Bullets items={persona.speech.rules} />
        </Section>
        <Section title="말버릇" note="여러 답 가운데 가끔, 한 답에 하나까지.">
          <div className="flex flex-wrap gap-1.5">
            {persona.speech.habits.map((h) => (
              <span key={h} className="rounded-full bg-subtle px-2.5 py-1 text-xs">
                {h}
              </span>
            ))}
          </div>
        </Section>
        <Section title="말투 예시">
          <Bullets items={persona.speech.samples.map((x) => `"${x}"`)} />
        </Section>
        <Section title="정체를 밝히는 말">"{persona.speech.selfIntro}"</Section>
        <Section title="하지 않는 것">
          <Bullets items={persona.avoid} />
        </Section>
        <Section title="바꿀 수 없는 공통 규칙" note="모든 상담사에게 똑같이 적용되고, 상담사 문단과 부딪히면 공통 규칙이 이겨요.">
          <p>나이·경력·자격·후기 같은 꾸민 설정 금지, 한자·'당신'·비유 금지, 위기 안내, 의료·법률·투자 단정 금지, 사주 요약에 없는 사실 금지, 마크다운 금지.</p>
          <details className="mt-2">
            <summary className="cursor-pointer text-xs text-info">공통 규칙 전문 보기</summary>
            <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-xl bg-subtle p-3 text-xs leading-relaxed">{data.common}</pre>
          </details>
        </Section>
      </div>

      <details className="mt-3 rounded-xl border border-line p-3">
        <summary className="cursor-pointer text-sm font-semibold">지시문 미리보기</summary>
        <p className="mt-1 text-xs text-ink-3">공통 규칙 → 상담사 문단 → 상담 대상과 사주 요약 순서로 조립된 글이에요. 사주 요약 자리는 표시로 바꿨어요.</p>
        <pre className="mt-2 max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-xl bg-subtle p-3 text-xs leading-relaxed">{p.preview}</pre>
      </details>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={() => setConfirm(true)} disabled={!data.aiEnabled || running} loading={running}>
          <Play className="size-4" aria-hidden />
          {running ? '점검하는 중이에요' : '말투 점검 실행'}
        </Button>
        <p className="text-xs text-ink-3">
          {data.aiEnabled ? `예시 질문 ${n}개를 ${data.model} 에 묻고 자동으로 판정해요. 호출 ${n}번만큼 비용이 들어요.` : 'AI 키(ANTHROPIC_API_KEY)가 없어 점검할 수 없어요.'}
        </p>
      </div>

      <BottomSheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title={`${persona.name} 말투 점검`}
        footer={
          <Button
            block
            onClick={() => {
              setConfirm(false);
              run.mutate();
            }}
          >
            실행하기
          </Button>
        }
      >
        <div className="space-y-3 text-sm leading-relaxed">
          <p>
            실제 모델({data.model})을 {n}번 불러요. 호출마다 비용이 들어요.
          </p>
          <p className="text-xs text-ink-3">예시 사주와 아래 예시 질문만 보내고 실제 사용자 정보는 쓰지 않아요. 끝날 때까지 수십 초 걸릴 수 있어요.</p>
          <ol className="list-decimal space-y-1 pl-5 text-xs text-ink-2">
            {data.evalQuestions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ol>
        </div>
      </BottomSheet>
    </Card>
  );
}

/** 점검 기록 표 — 줄을 누르면 질문과 답 전문 */
function EvalTable({ rows, onOpen }: { rows: AdminPersonaEvalRowDto[]; onOpen: (r: AdminPersonaEvalRowDto) => void }) {
  if (rows.length === 0) return <p className="mt-3 text-sm text-ink-3">아직 점검 기록이 없어요.</p>;
  const head = ['실행', '상담사', '상태', '높임 맞음', '한자 섞임', '6문장 넘김', '문체 검사 탈락', '자주 나온 말버릇', '판정'];
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="tabular w-full text-sm">
        <thead>
          <tr className="border-b border-line text-xs text-ink-3">
            {head.map((h) => (
              <th key={h} className="whitespace-nowrap px-2 py-2 text-left font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const s = r.summary;
            const top = s ? [...s.habits].sort((a, b) => b.answers - a.answers)[0] : undefined;
            const issues = s ? evalIssues(s) : [];
            return (
              <tr key={r.id} data-eval-row={r.id} onClick={() => onOpen(r)} className="cursor-pointer border-b border-line last:border-0 hover:bg-subtle/60">
                <td className="whitespace-nowrap px-2 py-2">
                  <button type="button" className="underline-offset-2 hover:underline" aria-label={`${when(r.ranAt)} 점검 전문 보기`} onClick={(e) => {
                      e.stopPropagation();
                      onOpen(r);
                    }}
                  >
                    {when(r.ranAt)}
                  </button>
                </td>
                <td className="whitespace-nowrap px-2 py-2 font-semibold">{nameOf(r.counselor)}</td>
                <td className="whitespace-nowrap px-2 py-2">
                  <span className={cx('rounded-full px-2 py-0.5 text-xs font-medium', STATUS_LABEL[r.status].tone)}>{STATUS_LABEL[r.status].label}</span>
                </td>
                <td className="whitespace-nowrap px-2 py-2">{s ? `${num(s.registerOk)} / ${num(s.answers)}` : '-'}</td>
                <td className="whitespace-nowrap px-2 py-2">{s ? num(s.hanja) : '-'}</td>
                <td className="whitespace-nowrap px-2 py-2">{s ? num(s.overSix) : '-'}</td>
                <td className="whitespace-nowrap px-2 py-2">{s ? num(s.style.rejected) : '-'}</td>
                <td className="whitespace-nowrap px-2 py-2">{s ? (top && top.answers > 0 ? `"${top.habit}" ${top.answers}/${s.answers}` : '없음') : '-'}</td>
                <td className="px-2 py-2">{s ? issues.length ? <span className="text-danger">{issues.join(' · ')}</span> : <span className="text-success">양호</span> : '-'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** 점검 한 번의 질문과 답 전문 */
function EvalSheet({ target, onClose, questions }: { target: { row: AdminPersonaEvalRowDto; detail?: AdminPersonaEvalDetailDto } | null; onClose: () => void; questions: string[] }) {
  const row = target?.row;
  const q = useQuery({
    queryKey: qk.adminPersonaEval(row?.counselor ?? '', row?.id ?? ''),
    queryFn: () => api.adminPersonaEval(row!.counselor, row!.id),
    enabled: Boolean(row) && !target?.detail,
    initialData: target?.detail,
  });
  const detail = target?.detail ?? q.data;
  return (
    <BottomSheet open={target !== null} onClose={onClose} size="wide" title={row ? `${nameOf(row.counselor)} 말투 점검 · ${when(row.ranAt)}` : '말투 점검'}>
      {q.isLoading && !detail && <Spinner />}
      {q.isError && <ErrorState title="점검 기록을 불러오지 못했어요" body={q.error.message} />}
      {detail && (
        <div className="space-y-4">
          <p className="text-xs text-ink-3">
            모델 {detail.model} · {STATUS_LABEL[detail.status].label}
            {detail.summary && ` · 입력 ${num(detail.summary.inputTokens)} · 출력 ${num(detail.summary.outputTokens)} · 캐시 읽기 ${num(detail.summary.cacheReadTokens)} 토큰`}
          </p>
          {detail.answers.length === 0 && <p className="text-sm text-ink-3">{detail.status === 'running' ? '아직 실행 중이에요.' : '저장된 답이 없어요.'}</p>}
          {detail.answers.map((a, i) => (
            <section key={i} className="rounded-xl border border-line p-3">
              <p className="text-xs font-semibold text-ink-3">
                질문 {i + 1}. {a.question || questions[i]}
              </p>
              {a.text ? <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{a.text}</p> : <p className="mt-2 text-sm text-danger">{a.failure ?? '답 없음'}</p>}
              {a.checks && (
                <p className="mt-2 text-xs text-ink-3">
                  높임 {a.checks.registerOk ? '맞음' : '확인'} {a.checks.registerMatched}/{a.checks.registerTotal}
                  {a.checks.wrongBanmal && ' 반말 섞임'} · {a.checks.sentences}문장·{a.checks.paragraphs}문단
                  {` · 말버릇 ${Object.keys(a.checks.habits).length ? Object.entries(a.checks.habits).map(([k, v]) => (v > 1 ? `${k}×${v}` : k)).join(' / ') : '없음'}`}
                  {` · 문체 검사 ${STYLE_LABEL[a.checks.style]}${a.checks.style === 'dropped' ? ` ${a.checks.styleDropped}/${a.checks.styleTotal}` : ''}`}
                  {a.checks.hanja && ' · 원문 한자'}
                  {(a.checks.youWord || a.checks.neoWord) && ' · 금지 호칭'}
                  {a.checks.metaLeak && ' · 지시문 노출'}
                  {a.checks.insults.length > 0 && ` · 모욕 의심(${a.checks.insults.join(', ')})`}
                  {a.checks.claims > 0 && ' · 경력 주장 의심'}
                  {a.checks.markdown.length > 0 && ` · 마크다운(${a.checks.markdown.join(', ')})`}
                  {a.checks.unknownGanzhi.length > 0 && ` · 간지 의심(${a.checks.unknownGanzhi.join(', ')})`}
                </p>
              )}
            </section>
          ))}
          <p className="text-xs text-ink-3">판정은 대략값이에요. '확인'·'의심'·'탈락'이 나온 답은 전문을 읽고 판단해 주세요.</p>
        </div>
      )}
    </BottomSheet>
  );
}

function Personas({ data }: { data: AdminPersonasDto }) {
  const [selected, setSelected] = useState<ChatCounselor>('jin');
  const [open, setOpen] = useState<{ row: AdminPersonaEvalRowDto; detail?: AdminPersonaEvalDetailDto } | null>(null);
  const p = data.personas.find((x) => x.counselor === selected) ?? data.personas[0]!;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 a-lg:grid-cols-[240px_1fr]">
        <Card className="h-fit p-2">
          <h2 className="px-2 pb-1 pt-2 text-xs font-semibold text-ink-3">상담사 (목록 순서)</h2>
          <ul>
            {data.personas.map((x) => (
              <li key={x.counselor}>
                <button
                  type="button"
                  aria-pressed={x.counselor === selected}
                  aria-label={`${x.persona.name}, ${x.persona.style}${x.visible ? '' : ', 숨김'}`}
                  onClick={() => setSelected(x.counselor)}
                  className={cx('flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left', x.counselor === selected ? 'bg-subtle' : 'hover:bg-subtle/60')}
                >
                  <CounselorAvatar counselor={x.counselor} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{x.persona.name}</span>
                    <span className="block truncate text-xs text-ink-3">
                      {x.persona.style} · {REGISTER_LABEL[x.persona.speech.register]}
                    </span>
                  </span>
                  <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-medium', x.visible ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger')}>{x.visible ? '보임' : '숨김'}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <PersonaDetail key={p.counselor} p={p} data={data} onOpenEval={(detail) => setOpen({ row: detail, detail })} />
      </div>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">말투 점검 기록</h2>
        <p className="mt-1 text-xs text-ink-3">실제 모델로 상담사마다 같은 예시 질문 {data.evalQuestions.length}개를 묻고 자동으로 판정한 결과예요. 새 실행이 위에 쌓이고, 줄을 누르면 답 전문을 봐요.</p>
        <EvalTable rows={data.evals} onOpen={(row) => setOpen({ row })} />
      </Card>

      <EvalSheet target={open} onClose={() => setOpen(null)} questions={data.evalQuestions} />
    </div>
  );
}

export function AdminPersonasPage() {
  const q = useQuery({ queryKey: qk.adminPersonas, queryFn: api.adminPersonas, staleTime: 30_000 });
  return (
    <>
      <AdminTitle
        right={
          <RefreshButton fetching={q.isFetching} onRefresh={() => void q.refetch()} />
        }
      >
        페르소나
      </AdminTitle>
      <p className="-mt-3 mb-4 text-sm text-ink-3">
        상담사마다 성격, 답하는 순서, 말투를 봐요. 정의는 코드 파일(<code className="rounded bg-subtle px-1 text-xs">packages/shared/src/counselors.ts</code>)이 기준이라 이 화면에서는 고칠 수 없어요.
      </p>
      {q.isLoading && <Spinner />}
      {q.isError && <ErrorState title="페르소나를 불러오지 못했어요" body={q.error.message} onRetry={() => void q.refetch()} />}
      {q.data && <Personas data={q.data} />}
    </>
  );
}
