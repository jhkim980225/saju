/**
 * 상담사 말투 평가 — 상담사 다섯 × 예시 질문 다섯을 실제 모델로 돌려 답마다 자동 점검을 표로 보여 준다.
 * (docs/decisions/2026-12-persona-counselors.md '남은 일')
 *
 * 사용법(apps/api 에서, 또는 저장소 루트에서 -w @saju/api):
 *   npm run persona:eval -w @saju/api                 # 전체 25번 호출
 *   npm run persona:eval -w @saju/api -- --only=jae   # 한 상담사만(쉼표로 여럿)
 *   npm run persona:eval -w @saju/api -- --show       # 표 뒤에 답 전문도 출력
 *
 * - ANTHROPIC_API_KEY(환경 변수나 apps/api/.env)가 있을 때만 호출한다. 키가 없으면 안내만 하고 끝난다.
 * - 모델은 서비스와 같은 ANTHROPIC_MODEL(기본 Haiku 계열)이다. 호출마다 비용이 든다.
 * - 요청 본문은 서비스와 같은 buildChatRequest 로 만든다(지시문·캐시 블록·effort 가 운영과 같다).
 * - 사주 요약은 테스트 고정 자료(1990-05-15 14:30 양력 남, test/*.test.ts 의 BIRTH)와 고정 날짜(2026-12-16)로 만든다.
 *   예시 질문만 보내고 실제 사용자 정보는 쓰지 않는다. 키와 비밀 값은 출력하지 않는다.
 *
 * 자동 점검(대략 판정이라 사람이 답 전문을 함께 읽는다):
 * - 높임: 문장 끝을 합쇼체(~니다)·해요체(~요/~죠)·반말로 나눠, 페르소나 높임 단계와 맞는 문장 비율
 * - 금지 호칭·한자: 한자, '당신'·'그대'·'귀하', 반말 호칭 '너'
 * - 경력 주장: '제가 ~년 동안', '경력', '자격' 같은 꾸민 설정
 * - 문장 수: 지시문의 3~6문장
 * - 간지 의심: 사주 요약에 없는 간지(예: '경오 일주', '갑자년')를 말했는지
 * - 문체 검사: 서비스의 문체 검사(plainOutput)가 이 답을 그대로 쓰는지(통과)·일부 문장을 빼는지(일부 뺌)·버리는지(탈락)
 */
import Anthropic from '@anthropic-ai/sdk';
import { calculateSaju } from '@saju/core';
import { CHAT_COUNSELORS, COUNSELOR_PERSONAS, type ChatCounselor } from '@saju/shared';
import { loadConfig } from '../src/config/env.js';
import { chatAllowance, cleanAiText } from '../src/modules/ai/plainOutput.js';
import { buildChatRequest } from '../src/modules/ai/service.js';
import { chartSummary } from '../src/modules/chat/service.js';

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

const STEMS = '갑을병정무기경신임계';
const BRANCHES = '자축인묘진사오미신유술해';
const STEM_HANJA = '甲乙丙丁戊己庚辛壬癸';
const BRANCH_HANJA = '子丑寅卯辰巳午未申酉戌亥';
/** 60갑자 한글 */
const GANZHI = Array.from({ length: 60 }, (_, i) => STEMS[i % 10]! + BRANCHES[i % 12]!);

/** 사주 요약 속 한자 간지(예: 庚午)를 한글로 — 답에서 말해도 되는 간지 */
function ganzhiInSummary(summary: string): Set<string> {
  const out = new Set<string>();
  for (const m of summary.matchAll(new RegExp(`([${STEM_HANJA}])([${BRANCH_HANJA}])`, 'g'))) {
    out.add(STEMS[STEM_HANJA.indexOf(m[1]!)]! + BRANCHES[BRANCH_HANJA.indexOf(m[2]!)]!);
  }
  return out;
}

/** 답에서 간지로 보이는 말 — 일상어('기사'·'임자')와 겹치지 않게 뒤에 일주·년·대운 같은 말이 붙은 것만 본다 */
const GANZHI_RE = new RegExp(`(?<![가-힣])(${GANZHI.join('|')})(?= ?(?:일주|년주|월주|시주|일간|년|월|일|시|대운|운|\\())`, 'g');

const sentencesOf = (text: string) =>
  text
    .split(/\n+/)
    .flatMap((p) => p.split(/(?<=[.!?…])\s+/))
    .map((s) => s.trim())
    .filter((s) => /[가-힣]/.test(s));

type Register = 'hasipsio' | 'haeyo' | 'banmal';
/** 문장 끝으로 높임 단계를 대략 가른다 — 따옴표·괄호·마침표를 떼고 본다 */
function registerOf(sentence: string): Register | null {
  const t = sentence.replace(/[\s"'”’)\]]+$/g, '').replace(/[.!?…~]+$/g, '');
  if (/니다$|니까$|십시오$/.test(t)) return 'hasipsio';
  if (/요$|죠$/.test(t)) return 'haeyo';
  if (/[가-힣]$/.test(t)) return 'banmal';
  return null;
}

const YOU_RE = /(?:^|[^가-힣])(당신|그대(?!로)|귀하(?![게고다지]))/;
const NEO_RE = /(?:^|[^가-힣])너(?=(?:는|를|의|도|랑|한테|에게|가|만)?(?:[^가-힣]|$))/;
const HANJA_RE = /[一-鿿]/;
const EXPERIENCE_RE = /경력|년차|자격증|자격을|(\d+|몇|수십|여러) ?년(?: ?동안| ?넘게| ?째)? ?(상담|일|봐)|제가 (오래|오랫동안)|상담해 ?(온|왔)|봐 ?(온|왔)/;

interface Row {
  상담사: string;
  질문: number;
  높임: string;
  '한자·호칭': string;
  경력주장: string;
  문장수: string;
  간지의심: string;
  문체검사: string;
  캐시읽기: number;
}

async function main() {
  const args = process.argv.slice(2);
  const only = args.find((a) => a.startsWith('--only='))?.slice('--only='.length).split(',');
  const show = args.includes('--show');
  const config = loadConfig();
  if (!config.ANTHROPIC_API_KEY) {
    console.log('ANTHROPIC_API_KEY 가 없어 평가를 건너뜁니다.');
    console.log('키를 apps/api/.env 나 환경 변수로 넣은 뒤 다시 실행하세요. 실제 모델을 부르므로 비용이 듭니다(상담사 5 × 질문 5 = 25번).');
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
  let inputTokens = 0;
  let outputTokens = 0;

  for (const counselor of counselors) {
    const p = COUNSELOR_PERSONAS[counselor];
    for (const [i, question] of QUESTIONS.entries()) {
      const base = { 상담사: `${p.name}(${counselor})`, 질문: i + 1 };
      let response: Anthropic.Beta.BetaMessage;
      try {
        response = await client.beta.messages.create(
          buildChatRequest({ model, counselor, profileName: PROFILE_NAME, chartSummary: summary, history: [], message: question }),
        );
      } catch (error) {
        const reason = error instanceof Anthropic.APIError ? `API 오류 ${error.status ?? ''}` : '호출 실패';
        rows.push({ ...base, 높임: reason, '한자·호칭': '-', 경력주장: '-', 문장수: '-', 간지의심: '-', 문체검사: '-', 캐시읽기: 0 });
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
        rows.push({ ...base, 높임: '거절·빈 답', '한자·호칭': '-', 경력주장: '-', 문장수: '-', 간지의심: '-', 문체검사: '-', 캐시읽기: response.usage.cache_read_input_tokens ?? 0 });
        continue;
      }
      answers.push({ who: base.상담사, q: i + 1, text });

      const sentences = sentencesOf(text);
      const registers = sentences.map(registerOf).filter((r): r is Register => r !== null);
      const expected = p.speech.register;
      const matched = registers.filter((r) => r === expected).length;
      const ratio = registers.length ? matched / registers.length : 0;
      const wrongBanmal = expected !== 'banmal' && registers.includes('banmal');
      const flags = [HANJA_RE.test(text) && '한자', YOU_RE.test(text) && '당신·그대', NEO_RE.test(text) && '너'].filter(Boolean);
      const ganzhi = [...new Set([...text.matchAll(GANZHI_RE)].map((m) => m[1]!))].filter((g) => !allowedGanzhi.has(g));
      const cleaned = cleanAiText(text, chatAllowance(counselor, question));
      rows.push({
        ...base,
        높임: `${ratio >= 0.7 && !wrongBanmal ? '맞음' : '확인'} ${matched}/${registers.length}${wrongBanmal ? ' 반말 섞임' : ''}`,
        '한자·호칭': flags.length ? flags.join(',') : '없음',
        경력주장: EXPERIENCE_RE.test(text) ? '의심' : '없음',
        문장수: `${sentences.length >= 3 && sentences.length <= 6 ? '맞음' : '확인'} ${sentences.length}`,
        간지의심: ganzhi.length ? ganzhi.join(',') : '없음',
        문체검사: cleaned === null ? '탈락' : cleaned === text ? '통과' : '일부 뺌',
        캐시읽기: response.usage.cache_read_input_tokens ?? 0,
      });
    }
  }

  console.table(rows);
  console.log(`토큰 합계 — 입력 ${inputTokens}(캐시 포함) · 출력 ${outputTokens}`);
  console.log('판정은 대략값입니다. "확인"·"의심"·"탈락"이 나온 답은 --show 로 전문을 읽어 보세요.');
  if (show) {
    for (const a of answers) console.log(`\n[${a.who} · 질문 ${a.q}] ${QUESTIONS[a.q - 1]}\n${a.text}`);
  }
}

main().catch((error) => {
  console.error('평가 중 오류:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
