/**
 * 상담 이용 현황(/admin/counseling) — 상담사 넷(진·재·몽·도)의 질문·답의 종류·환급 집계와 들어온 경로.
 * 서버 GET /admin/counseling 이 관리자인지 다시 확인하고 개수만 돌려준다(대화 내용·이메일·이름 없음).
 * 말투와 정의는 페르소나 화면(/admin/personas)에서 본다.
 */
import { COUNSELOR_PERSONAS, type AdminCounselingDto, type AdminCounselingKindsDto, type AdminStatsDays, type ChatSource } from '@saju/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Card, ErrorState, Spinner } from '@/components/ui';
import { qk } from '@/hooks/queries';
import { api } from '@/lib/api';
import { AdminTitle, AsOfRefresh, DaysPicker, Stat, Table, num, pct } from './ui';

/** 들어온 경로 이름 — 서버의 CHAT_SOURCES 와 none(경로 모름) */
const SOURCE_LABEL: Record<ChatSource | 'none', string> = {
  list: '상담사 목록에서 고름',
  today: '오늘의 운세 카드',
  draw: '운세 뽑기 결과 링크',
  none: '경로 모름(주소로 바로 들어옴·기록 전)',
};

/** 종류를 아는 답 수 */
const known = (k: AdminCounselingKindsDto) => k.ai + k.rule + k.filtered + k.crisis;

function Counseling({ data }: { data: AdminCounselingDto }) {
  const s = data.summary;
  const answers = known(s.answers);
  return (
    <div className="space-y-4">
      <section aria-label={`최근 ${data.days}일 요약`}>
        <h2 className="mb-2 text-sm font-semibold text-ink-2">
          최근 {data.days}일 ({data.from} ~ {data.to})
        </h2>
        <div className="grid grid-cols-2 gap-2 a-sm:grid-cols-3 a-lg:grid-cols-5">
          <Stat label="상담 질문" value={num(s.questions)} sub="남아 있는 대화의 질문 수" />
          <Stat label="AI 답" value={s.aiRate === null ? '-' : `${Math.round(s.aiRate * 100)}%`} sub={`AI ${num(s.answers.ai)} · 그 밖 ${num(answers - s.answers.ai)}`} />
          <Stat label="문체 검사 탈락" value={num(s.answers.filtered)} sub="AI 답을 버리고 규칙 답으로 대신함" />
          <Stat label="질문권 환급" value={num(s.refunds)} sub="장애·문체 탈락, 하루 5번까지" />
          <Stat label="위기 안내" value={num(s.answers.crisis)} sub="109 안내를 한 답, 개수만" />
        </div>
        {s.answers.unrecorded > 0 && <p className="mt-2 text-xs text-ink-3">답의 종류를 기록하기 전(마이그레이션 0018 적용 전)의 답 {num(s.answers.unrecorded)}개는 AI 답 비율에서 뺐어요.</p>}
      </section>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">상담사별 이용</h2>
        <p className="mt-1 text-xs text-ink-3">어떤 상담사가 많이 쓰이는지, 어느 상담사의 답이 문체 검사에서 자주 잘리는지 봐요.</p>
        <Table
          head={['상담사', '말투 유형', '질문', '대화방', '회원 / 게스트', 'AI 답', '규칙 답', '문체 탈락', '위기 안내', '환급', '기록 전']}
          align={['l', 'l']}
          rows={data.counselors.map((r) => [
            <span key="n" className="font-semibold">
              {COUNSELOR_PERSONAS[r.counselor].name}
            </span>,
            COUNSELOR_PERSONAS[r.counselor].style,
            num(r.questions),
            num(r.rooms),
            `${num(r.members)} / ${num(r.guests)}`,
            `${num(r.answers.ai)} (${pct(r.answers.ai, known(r.answers))})`,
            num(r.answers.rule),
            <span key="f" className={r.answers.filtered > 0 ? 'font-semibold text-danger' : undefined}>
              {num(r.answers.filtered)}
            </span>,
            num(r.answers.crisis),
            num(r.refunds),
            num(r.answers.unrecorded),
          ])}
        />
        {s.refundsWithoutRoom > 0 && <p className="mt-2 text-xs text-ink-3">대화를 지워 상담사를 알 수 없는 환급 {num(s.refundsWithoutRoom)}건은 위 표에 들어가지 않고 요약의 환급에만 들어가요.</p>}
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">어디서 들어왔나</h2>
        <p className="mt-1 text-xs text-ink-3">상담사 대화방으로 들어온 경로별 질문 수예요. 경로는 질문을 보낼 때 함께 남기고, 기록을 시작하기 전(마이그레이션 0018 적용 전)의 질문은 경로 모름으로 세요.</p>
        <Table
          head={['들어온 곳', ...data.counselors.map((r) => COUNSELOR_PERSONAS[r.counselor].name), '합계']}
          rows={data.sources.map((row) => [SOURCE_LABEL[row.source], ...data.counselors.map((r) => num(row.byCounselor[r.counselor] ?? 0)), <b key="t">{num(row.total)}</b>])}
        />
      </Card>

      <p className="text-xs leading-relaxed text-ink-3">
        날짜는 한국 시간 기준이에요. 사용자가 지운 대화와 지운 사주의 대화는 셀 수 없어요(환급은 원장에 남아 요약에 들어가요). 위기 표현이 있는 질문의 답은 AI 답이든 규칙 답이든 위기 안내로 세요. 규칙 답은 AI 가 꺼졌거나 장애·거절로 답하지 못한 경우예요. 상담사의 말투와 지시문은{' '}
        <Link to="/admin/personas" className="underline">
          페르소나
        </Link>
        에서 봐요.
      </p>
    </div>
  );
}

export function AdminCounselingPage() {
  const [days, setDays] = useState<AdminStatsDays>(7);
  const q = useQuery({ queryKey: qk.adminCounseling(days), queryFn: () => api.adminCounseling(days), staleTime: 30_000 });
  return (
    <>
      <AdminTitle
        right={
          <AsOfRefresh generatedAt={q.data?.generatedAt} fetching={q.isFetching} onRefresh={() => void q.refetch()} />
        }
      >
        상담
      </AdminTitle>
      <p className="-mt-3 mb-4 text-sm text-ink-3">상담사 넷(진·재·몽·도)의 이용 현황이에요. 대화 내용은 보이지 않고 개수만 세요.</p>
      <DaysPicker name="admin-counseling-days" days={days} onChange={setDays} />
      {q.isLoading && <Spinner />}
      {q.isError && <ErrorState title="상담 집계를 불러오지 못했어요" body={q.error.message} onRetry={() => void q.refetch()} />}
      {q.data && <Counseling data={q.data} />}
    </>
  );
}
