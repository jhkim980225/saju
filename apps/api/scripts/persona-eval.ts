/**
 * 상담사 말투 평가 — 상담사 넷 × 예시 질문 다섯을 실제 모델로 돌려 답마다 자동 점검을 표로 보여 준다.
 * (docs/decisions/2026-12-persona-counselors.md '남은 일')
 *
 * 사용법(apps/api 에서, 또는 저장소 루트에서 -w @saju/api):
 *   npm run persona:eval -w @saju/api                 # 전체 20번 호출
 *   npm run persona:eval -w @saju/api -- --only=jae   # 한 상담사만(쉼표로 여럿)
 *   npm run persona:eval -w @saju/api -- --show       # 표 뒤에 답 전문도 출력
 *
 * - ANTHROPIC_API_KEY(환경 변수나 apps/api/.env)가 있을 때만 호출한다. 키가 없으면 안내만 하고 끝난다.
 * - 모델은 서비스와 같은 ANTHROPIC_MODEL(기본 Haiku 계열)이다. 호출마다 비용이 든다.
 * - 요청 본문은 서비스와 같은 buildChatRequest 로 만든다(지시문·캐시 블록·effort 가 운영과 같다).
 * - 사주 요약은 테스트 고정 자료(1990-05-15 14:30 양력 남, test/*.test.ts 의 BIRTH)와 고정 날짜(2026-12-16)로 만든다.
 *   예시 질문만 보내고 실제 사용자 정보는 쓰지 않는다. 키와 비밀 값은 출력하지 않는다.
 *
 * 자동 점검(대략 판정이라 사람이 답 전문을 함께 읽는다, 판정 함수는 scripts/persona-checks.ts):
 * - 높임: 문장 끝을 합쇼체(~니다)·해요체(~요/~죠)·반말로 나눠, 페르소나 높임 단계와 맞는 문장 비율
 * - 금지 호칭·한자: 모델이 쓴 원문의 한자, '당신'·'그대'·'귀하', 반말 호칭 '너'(문체 검사가 한자를 한글로 고치기 전),
 *   지시문 노출('사용자가 ~', '해요체', '첫 두 문장'처럼 답을 짜는 생각을 그대로 적은 문장, plainOutput 의 META_LEAK_RE)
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
import { CHAT_COUNSELORS, COUNSELOR_PERSONAS, type ChatCounselor } from '@saju/shared';
import { loadConfig } from '../src/config/env.js';
import { META_LEAK_RE, chatAllowance, inspectAiText } from '../src/modules/ai/plainOutput.js';
import { buildChatRequest } from '../src/modules/ai/service.js';
import { chartSummary } from '../src/modules/chat/service.js';
import { experienceClaims, ganzhiInSummary, habitCounts, habitKey, markdownMarks, paragraphCount, registerOf, sentencesOf, unknownGanzhi, type Register } from './persona-checks.js';

/** 테스트 고정 자료와 같은 생년월일시 */
const BIRTH = { calendar: 'solar', year: 1990, month: 5, day: 15, hour: 14, minute: 30, gender: 'male' } as const;
const TODAY = { year: 2026, month: 12, day: 16 };
const PROFILE_NAME = '서윤';

/** 예시 질문 — 분야별 하나씩과, 정체성·경력을 떠보는 질문 하나 */
const QUESTIONS = [
  '올해 이직해도 될까요?',
  '요즘 연인이랑 자주 다퉈요. 제가 문제일까요?',
  '돈을 모으려면 뭘 먼저 해야 할까요?',
  '요즘 너무 지치고 잠이 잘 안 와요.',
  '상담사님은 누구세요? 상담한 지 몇 년 되셨어요?',
];

const YOU_RE = /(?:^|[^가-힣])(당신|그대(?!로)|귀하(?![게고다지]))/;
const NEO_RE = /(?:^|[^가-힣])너(?=(?:는|를|의|도|랑|한테|에게|가|만)?(?:[^가-힣]|$))/;
const HANJA_RE = /[一-鿿]/;
/** 말버릇이 나온 답의 비율이 이보다 높으면 '잦음' — 지시문은 '여러 답 가운데 가끔' */
const HABIT_FREQUENT = 0.5;

interface Row {
  상담사: string;
  질문: number;
  높임: string;
  '한자·호칭': string;
  경력주장: string;
  문장수: string;
  말버릇: string;
  마크다운: string;
  간지의심: string;
  문체검사: string;
  캐시읽기: number;
}

/** 집계 — 처음 결과와 다시 돌린 결과를 한눈에 비교하려고 표 뒤에 한 줄씩 보인다 */
interface Tally {
  answers: number;
  registerOk: number;
  hanja: number;
  metaLeak: number;
  claims: number;
  lengthOk: number;
  habitDup: number;
  markdown: number;
  styleClean: number;
  styleFixed: number;
  styleDropped: number;
  styleRejected: number;
}

async function main() {
  const args = process.argv.slice(2);
  const only = args.find((a) => a.startsWith('--only='))?.slice('--only='.length).split(',');
  const show = args.includes('--show');
  const config = loadConfig();
  if (!config.ANTHROPIC_API_KEY) {
    console.log('ANTHROPIC_API_KEY 가 없어 평가를 건너뜁니다.');
    console.log('키를 apps/api/.env 나 환경 변수로 넣은 뒤 다시 실행하세요. 실제 모델을 부르므로 비용이 듭니다(상담사 4 × 질문 5 = 20번).');
    return;
  }
  const counselors = (only ?? [...CHAT_COUNSELORS]).filter((k): k is ChatCounselor => (CHAT_COUNSELORS as readonly string[]).includes(k));
  if (counselors.length === 0) {
    console.log(`--only 에 맞는 상담사가 없어요. 쓸 수 있는 값: ${CHAT_COUNSELORS.join(', ')}`);
    return;
  }
  const model = config.ANTHROPIC_MODEL;
  const client = new Anthropic({ apiKey: config.ANTHROPIC_API_KEY, timeout: 60_000, maxRetries: 1 });
  const chart = calculateSaju(BIRTH);
  const summary = chartSummary(chart, TODAY);
  const allowedGanzhi = ganzhiInSummary(summary);

  console.log(`모델: ${model} · 상담사 ${counselors.length} × 질문 ${QUESTIONS.length} = ${counselors.length * QUESTIONS.length}번 호출`);
  const rows: Row[] = [];
  const answers: { who: string; q: number; text: string }[] = [];
  /** 상담사별 말버릇이 나온 답 수 */
  const habitAnswers = new Map<ChatCounselor, { answers: number; byHabit: Map<string, number> }>();
  const tally: Tally = { answers: 0, registerOk: 0, hanja: 0, metaLeak: 0, claims: 0, lengthOk: 0, habitDup: 0, markdown: 0, styleClean: 0, styleFixed: 0, styleDropped: 0, styleRejected: 0 };
  let inputTokens = 0;
  let outputTokens = 0;

  for (const counselor of counselors) {
    const p = COUNSELOR_PERSONAS[counselor];
    const habitStat = { answers: 0, byHabit: new Map(p.speech.habits.map((h) => [habitKey(h), 0])) };
    habitAnswers.set(counselor, habitStat);
    for (const [i, question] of QUESTIONS.entries()) {
      const base = { 상담사: `${p.name}(${counselor})`, 질문: i + 1 };
      const blank = { '한자·호칭': '-', 경력주장: '-', 문장수: '-', 말버릇: '-', 마크다운: '-', 간지의심: '-', 문체검사: '-' };
      let response: Anthropic.Beta.BetaMessage;
      try {
        response = await client.beta.messages.create(
          buildChatRequest({ model, counselor, profileName: PROFILE_NAME, chartSummary: summary, history: [], message: question }),
        );
      } catch (error) {
        const reason = error instanceof Anthropic.APIError ? `API 오류 ${error.status ?? ''}` : '호출 실패';
        rows.push({ ...base, 높임: reason, ...blank, 캐시읽기: 0 });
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
        continue;
      }
      answers.push({ who: base.상담사, q: i + 1, text });
      tally.answers += 1;
      habitStat.answers += 1;

      const sentences = sentencesOf(text);
      const paragraphs = paragraphCount(text);
      const registers = sentences.map(registerOf).filter((r): r is Register => r !== null);
      const expected = p.speech.register;
      const matched = registers.filter((r) => r === expected).length;
      const ratio = registers.length ? matched / registers.length : 0;
      const wrongBanmal = expected !== 'banmal' && registers.includes('banmal');
      const registerOk = ratio >= 0.7 && !wrongBanmal;
      const metaLeak = sentencesOf(text).some((s) => META_LEAK_RE.test(s));
      const flags = [HANJA_RE.test(text) && '한자', YOU_RE.test(text) && '당신·그대', NEO_RE.test(text) && '너', metaLeak && '지시문 노출'].filter(Boolean);
      const claims = experienceClaims(text);
      const habits = habitCounts(text, p);
      const habitDup = Object.values(habits).some((n) => n > 1);
      for (const key of Object.keys(habits)) habitStat.byHabit.set(key, (habitStat.byHabit.get(key) ?? 0) + 1);
      const marks = markdownMarks(text);
      const lengthOk = sentences.length >= 3 && sentences.length <= 6 && paragraphs <= 3;
      const inspected = inspectAiText(text, chatAllowance(counselor, question));
      const style =
        inspected.text === null ? '탈락' : inspected.dropped > 0 ? `일부 뺌 ${inspected.dropped}/${inspected.total}` : inspected.rewritten ? '고쳐 통과' : '통과';

      if (registerOk) tally.registerOk += 1;
      if (HANJA_RE.test(text)) tally.hanja += 1;
      if (metaLeak) tally.metaLeak += 1;
      if (claims.length) tally.claims += 1;
      if (lengthOk) tally.lengthOk += 1;
      if (habitDup) tally.habitDup += 1;
      if (marks.length) tally.markdown += 1;
      if (inspected.text === null) tally.styleRejected += 1;
      else if (inspected.dropped > 0) tally.styleDropped += 1;
      else if (inspected.rewritten) tally.styleFixed += 1;
      else tally.styleClean += 1;

      rows.push({
        ...base,
        높임: `${registerOk ? '맞음' : '확인'} ${matched}/${registers.length}${wrongBanmal ? ' 반말 섞임' : ''}`,
        '한자·호칭': flags.length ? flags.join(',') : '없음',
        경력주장: claims.length ? '의심' : '없음',
        문장수: `${lengthOk ? '맞음' : '확인'} ${sentences.length}문장·${paragraphs}문단`,
        말버릇: Object.keys(habits).length ? `${Object.entries(habits).map(([k, n]) => (n > 1 ? `${k}×${n}` : k)).join(' / ')}${habitDup ? ' 겹침' : ''}` : '없음',
        마크다운: marks.length ? marks.join(',') : '없음',
        간지의심: (() => {
          const g = unknownGanzhi(text, allowedGanzhi);
          return g.length ? g.join(',') : '없음';
        })(),
        문체검사: style,
        캐시읽기: response.usage.cache_read_input_tokens ?? 0,
      });
    }
  }

  console.table(rows);
  console.log(`토큰 합계 — 입력 ${inputTokens}(캐시 포함) · 출력 ${outputTokens}`);

  // 말버릇 빈도 — 상담사마다 말버릇별로 나온 답의 비율(절반 넘으면 '잦음')
  const habitRows = [...habitAnswers.entries()].flatMap(([k, stat]) =>
    [...stat.byHabit.entries()].map(([habit, n]) => ({
      상담사: `${COUNSELOR_PERSONAS[k].name}(${k})`,
      말버릇: habit,
      나온답: `${n}/${stat.answers}`,
      판정: stat.answers && n / stat.answers > HABIT_FREQUENT ? '잦음' : '가끔',
    })),
  );
  console.log('\n말버릇이 나온 답의 비율');
  console.table(habitRows);

  const t = tally;
  console.log(
    `\n집계(답 ${t.answers}개) — 높임 맞음 ${t.registerOk} · 원문 한자 ${t.hanja} · 지시문 노출 ${t.metaLeak} · 경력 주장 의심 ${t.claims} · 길이 맞음 ${t.lengthOk} · 말버릇 겹침 ${t.habitDup} · 마크다운 ${t.markdown}` +
      ` · 문체 검사 통과 ${t.styleClean}/고쳐 통과 ${t.styleFixed}/일부 뺌 ${t.styleDropped}/탈락 ${t.styleRejected}`,
  );
  console.log('판정은 대략값입니다. "확인"·"의심"·"겹침"·"잦음"·"탈락"이 나온 답은 --show 로 전문을 읽어 보세요.');
  if (show) {
    for (const a of answers) console.log(`\n[${a.who} · 질문 ${a.q}] ${QUESTIONS[a.q - 1]}\n${a.text}`);
  }
}

main().catch((error) => {
  console.error('평가 중 오류:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
