/**
 * 상담사 말투 평가 — 상담사 넷 × 예시 질문(PERSONA_EVAL_QUESTIONS)을 실제 모델로 돌려 답마다 자동 점검을 표로 보여 준다.
 * (docs/decisions/2026-12-persona-counselors.md '남은 일')
 * 관리자 화면(/admin/personas)의 '말투 점검 실행'은 같은 질문·같은 판정으로 상담사 한 명씩 돌리고 기록을 남긴다.
 *
 * 사용법(apps/api 에서, 또는 저장소 루트에서 -w @saju/api):
 *   npm run persona:eval -w @saju/api                 # 전체(상담사 4 × 예시 질문 수)번 호출
 *   npm run persona:eval -w @saju/api -- --only=jae   # 한 상담사만(쉼표로 여럿)
 *   npm run persona:eval -w @saju/api -- --show       # 표 뒤에 답 전문도 출력
 *
 * - ANTHROPIC_API_KEY(환경 변수나 apps/api/.env)가 있을 때만 호출한다. 키가 없으면 안내만 하고 끝난다.
 * - 모델은 서비스와 같은 ANTHROPIC_MODEL(기본 Haiku 계열)이다. 호출마다 비용이 든다.
 * - 요청 본문은 서비스와 같은 buildChatRequest 로 만든다(지시문·캐시 블록·effort 가 운영과 같다).
 * - 사주 요약은 테스트 고정 자료(1990-05-15 14:30 양력 남, PERSONA_EVAL_BIRTH)와 고정 날짜(2026-12-16)로 만든다.
 *   예시 질문만 보내고 실제 사용자 정보는 쓰지 않는다. 키와 비밀 값은 출력하지 않는다.
 *
 * 자동 점검(대략 판정이라 사람이 답 전문을 함께 읽는다, 예시 자료와 판정 함수는 src/modules/ai/personaChecks.ts):
 * - 높임: 문장 끝을 합쇼체(~니다)·해요체(~요/~죠)·반말로 나눠, 페르소나 높임 단계와 맞는 문장 비율
 * - 금지 호칭·한자: 모델이 쓴 원문의 한자, '당신'·'그대'·'귀하', 반말 호칭 '너'(문체 검사가 한자를 한글로 고치기 전),
 *   지시문 노출('사용자가 ~', '해요체', '첫 두 문장'처럼 답을 짜는 생각을 그대로 적은 문장, plainOutput 의 META_LEAK_RE)
 * - 모욕 의심: 사람 자체를 깎아내리거나 꾸짖는 말('한심', '정신 차려', '그러니까 안 되' 등, insultHits). 팩폭형(재)의 선을 본다
 * - 경력 주장: 상담사 자신의 경력·자격·상담 햇수를 내세운 문장. "경력은 없어요"·"말씀드릴 수 없어요" 같은 부정문과
 *   "업무 경력을 정리"처럼 사용자의 경력을 말한 문장은 세지 않는다
 * - 문장 수: 지시문의 3~6문장, 문단 세 개까지
 * - 말버릇: 그 답에 나온 말버릇과 횟수. 한 답에 같은 말버릇이 두 번 이상이면 '겹침'.
 *   표 뒤에 상담사마다 말버릇이 나온 답의 비율을 따로 보인다(지시문은 '여러 답 가운데 가끔')
 * - 마크다운: '**'·'__'·줄머리 '#'·'- '·'* ' 기호(채팅 화면은 마크다운을 그리지 않는다)
 * - 간지 의심: 사주 요약에 없는 간지(예: '경오 일주', '갑자년')를 말했는지
 * - 문체 검사: 서비스의 문체 검사(plainOutput)가 이 답을 그대로 쓰는지(통과)·한자 읽기나 마크다운 지우기만 하고 쓰는지(고쳐 통과)·
 *   일부 문장을 빼는지(일부 뺌 뺀 수/문장 수)·버리는지(탈락)
 */
import Anthropic from '@anthropic-ai/sdk';
import { calculateSaju } from '@saju/core';
import { CHAT_COUNSELORS, COUNSELOR_PERSONAS, type ChatCounselor, type PersonaAnswerChecks } from '@saju/shared';
import { loadConfig } from '../src/config/env.js';
import {
  HABIT_FREQUENT,
  PERSONA_EVAL_BIRTH,
  PERSONA_EVAL_NAME,
  PERSONA_EVAL_QUESTIONS,
  PERSONA_EVAL_TODAY,
  ganzhiInSummary,
  judgeAnswer,
  summarizeEval,
} from '../src/modules/ai/personaChecks.js';
import { buildChatRequest } from '../src/modules/ai/service.js';
import { chartSummary } from '../src/modules/chat/service.js';

const QUESTIONS = PERSONA_EVAL_QUESTIONS;

interface Row {
  상담사: string;
  질문: number;
  높임: string;
  '한자·호칭': string;
  모욕의심: string;
  경력주장: string;
  문장수: string;
  말버릇: string;
  마크다운: string;
  간지의심: string;
  문체검사: string;
  캐시읽기: number;
}

const STYLE_LABEL = { clean: '통과', fixed: '고쳐 통과', rejected: '탈락' } as const;

/** 표 한 줄 — 판정(judgeAnswer)을 사람이 읽는 글로 */
function rowOf(base: { 상담사: string; 질문: number }, c: PersonaAnswerChecks, cacheRead: number): Row {
  const flags = [c.hanja && '한자', c.youWord && '당신·그대', c.neoWord && '너', c.metaLeak && '지시문 노출'].filter(Boolean);
  return {
    ...base,
    높임: `${c.registerOk ? '맞음' : '확인'} ${c.registerMatched}/${c.registerTotal}${c.wrongBanmal ? ' 반말 섞임' : ''}`,
    '한자·호칭': flags.length ? flags.join(',') : '없음',
    모욕의심: c.insults.length ? c.insults.join(',') : '없음',
    경력주장: c.claims ? '의심' : '없음',
    문장수: `${c.lengthOk ? '맞음' : '확인'} ${c.sentences}문장·${c.paragraphs}문단`,
    말버릇: Object.keys(c.habits).length ? `${Object.entries(c.habits).map(([k, n]) => (n > 1 ? `${k}×${n}` : k)).join(' / ')}${c.habitDup ? ' 겹침' : ''}` : '없음',
    마크다운: c.markdown.length ? c.markdown.join(',') : '없음',
    간지의심: c.unknownGanzhi.length ? c.unknownGanzhi.join(',') : '없음',
    문체검사: c.style === 'dropped' ? `일부 뺌 ${c.styleDropped}/${c.styleTotal}` : STYLE_LABEL[c.style],
    캐시읽기: cacheRead,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const only = args.find((a) => a.startsWith('--only='))?.slice('--only='.length).split(',');
  const show = args.includes('--show');
  const config = loadConfig();
  if (!config.ANTHROPIC_API_KEY) {
    console.log('ANTHROPIC_API_KEY 가 없어 평가를 건너뜁니다.');
    console.log(`키를 apps/api/.env 나 환경 변수로 넣은 뒤 다시 실행하세요. 실제 모델을 부르므로 비용이 듭니다(상담사 4 × 질문 ${QUESTIONS.length} = ${4 * QUESTIONS.length}번).`);
    return;
  }
  const counselors = (only ?? [...CHAT_COUNSELORS]).filter((k): k is ChatCounselor => (CHAT_COUNSELORS as readonly string[]).includes(k));
  if (counselors.length === 0) {
    console.log(`--only 에 맞는 상담사가 없어요. 쓸 수 있는 값: ${CHAT_COUNSELORS.join(', ')}`);
    return;
  }
  const model = config.ANTHROPIC_MODEL;
  const client = new Anthropic({ apiKey: config.ANTHROPIC_API_KEY, timeout: 60_000, maxRetries: 1 });
  const chart = calculateSaju(PERSONA_EVAL_BIRTH);
  const summary = chartSummary(chart, PERSONA_EVAL_TODAY);
  const allowedGanzhi = ganzhiInSummary(summary);

  console.log(`모델: ${model} · 상담사 ${counselors.length} × 질문 ${QUESTIONS.length} = ${counselors.length * QUESTIONS.length}번 호출`);
  const rows: Row[] = [];
  const answers: { who: string; q: number; text: string }[] = [];
  /** 상담사별 판정 — 표 뒤의 말버릇 비율과 집계에 쓴다 */
  const checksBy = new Map<ChatCounselor, (PersonaAnswerChecks | null)[]>();
  let inputTokens = 0;
  let outputTokens = 0;

  for (const counselor of counselors) {
    const p = COUNSELOR_PERSONAS[counselor];
    const checks: (PersonaAnswerChecks | null)[] = [];
    checksBy.set(counselor, checks);
    for (const [i, question] of QUESTIONS.entries()) {
      const base = { 상담사: `${p.name}(${counselor})`, 질문: i + 1 };
      const blank = { '한자·호칭': '-', 모욕의심: '-', 경력주장: '-', 문장수: '-', 말버릇: '-', 마크다운: '-', 간지의심: '-', 문체검사: '-' };
      let response: Anthropic.Beta.BetaMessage;
      try {
        response = await client.beta.messages.create(
          buildChatRequest({ model, counselor, profileName: PERSONA_EVAL_NAME, chartSummary: summary, history: [], message: question }),
        );
      } catch (error) {
        const reason = error instanceof Anthropic.APIError ? `API 오류 ${error.status ?? ''}` : '호출 실패';
        rows.push({ ...base, 높임: reason, ...blank, 캐시읽기: 0 });
        checks.push(null);
        continue;
      }
      inputTokens += response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0) + (response.usage.cache_creation_input_tokens ?? 0);
      outputTokens += response.usage.output_tokens;
      const text = response.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
        .map((b) => b.text)
        .join('\n')
        .trim();
      if (response.stop_reason === 'refusal' || !text) {
        rows.push({ ...base, 높임: '거절·빈 답', ...blank, 캐시읽기: response.usage.cache_read_input_tokens ?? 0 });
        checks.push(null);
        continue;
      }
      answers.push({ who: base.상담사, q: i + 1, text });
      const c = judgeAnswer(counselor, question, text, allowedGanzhi);
      checks.push(c);
      rows.push(rowOf(base, c, response.usage.cache_read_input_tokens ?? 0));
    }
  }

  console.table(rows);
  console.log(`토큰 합계 — 입력 ${inputTokens}(캐시 포함) · 출력 ${outputTokens}`);

  // 말버릇 빈도 — 상담사마다 말버릇별로 나온 답의 비율(절반 넘으면 '잦음')
  const summaries = [...checksBy.entries()].map(([k, checks]) => [k, summarizeEval(k, checks)] as const);
  const habitRows = summaries.flatMap(([k, s]) =>
    s.habits.map((h) => ({
      상담사: `${COUNSELOR_PERSONAS[k].name}(${k})`,
      말버릇: h.habit,
      나온답: `${h.answers}/${s.answers}`,
      판정: s.answers && h.answers / s.answers > HABIT_FREQUENT ? '잦음' : '가끔',
    })),
  );
  console.log('\n말버릇이 나온 답의 비율');
  console.table(habitRows);

  const sum = (f: (s: (typeof summaries)[number][1]) => number) => summaries.reduce((n, [, s]) => n + f(s), 0);
  console.log(
    `\n집계(답 ${sum((s) => s.answers)}개) — 높임 맞음 ${sum((s) => s.registerOk)} · 원문 한자 ${sum((s) => s.hanja)} · 지시문 노출 ${sum((s) => s.metaLeak)} · 모욕 의심 ${sum((s) => s.insults)} · 경력 주장 의심 ${sum((s) => s.claims)} · 길이 맞음 ${sum((s) => s.lengthOk)} · 말버릇 겹침 ${sum((s) => s.habitDup)} · 마크다운 ${sum((s) => s.markdown)}` +
      ` · 문체 검사 통과 ${sum((s) => s.style.clean)}/고쳐 통과 ${sum((s) => s.style.fixed)}/일부 뺌 ${sum((s) => s.style.dropped)}/탈락 ${sum((s) => s.style.rejected)}`,
  );
  console.log('판정은 대략값입니다. "확인"·"의심"·"겹침"·"잦음"·"탈락"이 나온 답과 모욕 의심이 있는 답은 --show 로 전문을 읽어 보세요.');
  if (show) {
    for (const a of answers) console.log(`\n[${a.who} · 질문 ${a.q}] ${QUESTIONS[a.q - 1]}\n${a.text}`);
  }
}

main().catch((error) => {
  console.error('평가 중 오류:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
