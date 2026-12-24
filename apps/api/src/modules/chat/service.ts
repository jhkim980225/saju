/**
 * AI 사주 상담 — 질문권 1회 차감. AI 미설정 시 규칙 기반 답변(차감 없음)으로 대체한다.
 * 질문권 없이 묻는 길은 없다 — 예전의 '오늘의 무료 질문'은 2026-12-15 에 없애고, 회원에게 매일 20:00 KST 에 무상 질문권 1회를 주는
 * 것으로 바꿨다(modules/dailyTicket/service.ts). 그 질문권도 여기서는 다른 무상 질문권과 똑같이 차감·환급한다.
 * 상담 맞춤 정보(context)는 이번 답변에만 쓰고 저장·기록하지 않는다.
 * AI 가 답하지 못하면 규칙 기반 답변을 주고, 질문권은 서비스 쪽 장애(unavailable)나 문체 검사 탈락(filtered, ai/plainOutput.ts)일 때만
 * 돌려준다(하루 상한 안에서, 차감한 몫 그대로 — 유상분은 유상으로).
 * 거절(refused)은 질문 내용 탓이라 차감한 채로 둔다 — 거절을 유도하는 질문으로 AI 를 공짜로 되풀이해 부르지 못하게.
 * 질문에 자해·자살 암시(CRISIS_PATTERN, 꿈풀이와 같은 기준)가 있으면 규칙 기반 답변 맨 앞에 상담 전화 안내를 넣는다.
 * 상담사는 넷(진·재·몽·도, packages/shared/src/counselors.ts)이고 상담사마다 대화방이 따로다. 상담사를 고르지 않은 요청은 진의 방으로 간다.
 * AI 에 넘기는 이전 대화도 같은 방의 것만 쓴다 — 다른 상담사와 나눈 말이 섞이지 않게.
 */
import { and, asc, desc, eq } from 'drizzle-orm';
import { evaluateFortune, yearPillarOf, type Element, type SajuChart } from '@saju/core';
import {
  CHAT_COUNSELORS,
  CRISIS_LINE,
  CRISIS_PATTERN,
  COUNSELOR_PERSONAS,
  DEFAULT_CHAT_COUNSELOR,
  type ChatContextDto,
  type ChatCounselor,
  type ChatMessageDto,
  type ChatReplyDto,
  type ChatReplyKind,
  type ChatRoomDto,
  type ChatSource,
} from '@saju/shared';
import type { AppConfig } from '../../config/env.js';
import type { Db } from '../../db/client.js';
import { chatMessages } from '../../db/schema.js';
import { conflict } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import { createRequestClaims } from '../../lib/requestClaim.js';
import { isAiFailure, isRefundableAiFailure, type AiService } from '../ai/service.js';
import type { CommerceService } from '../commerce/service.js';
import { EL_NAME, buildBasicReading, dayMasterContent, dayPillarContent, josa, type ReadingAccess } from '../interpretation/reading.js';
import { GROUPS, groupCount } from '../interpretation/topicReportKit.js';
import { groupShare, rankTenGodGroups } from '../interpretation/verdicts.js';
import type { ProfileService } from '../profiles/service.js';
import { todayInSeoul } from '../saju/routes.js';

/**
 * AI 컨텍스트용 사주 요약 (근거 데이터).
 * 오늘 날짜와 현재 대운은 KST(한국 날짜) 기준이다 — 서버 시각(UTC)으로 정하면 KST 0~9시에 하루 전 날짜가,
 * 1월 1일 0~9시에 전년도 대운이 들어간다. today 는 테스트에서 날짜를 고정할 때만 넘긴다.
 * 시기 자료(십성 무리의 세력과 개수, 올해 세운, 다음 대운, 시간 모름)는 엔진이 계산한 값만 넣는다 — 운의 등급 낱말과 점수는 넣지 않는다
 * (AI 가 등급을 단정적인 예측으로 옮기지 않게). 세운은 다른 화면과 같이 달력 연도(today.year)의 연주다.
 * 간지는 기존 줄처럼 한자로 적는다 — ai/personaChecks.ts 의 ganzhiInSummary 가 이 요약의 한자 간지를 '말해도 되는 간지'로 읽는다.
 */
export function chartSummary(chart: SajuChart, today: { year: number; month: number; day: number } = todayInSeoul()): string {
  const p = chart.pillars;
  const pillars = [p.year, p.month, p.day, p.hour].map((x) => (x ? `${x.ganzhi.hanja}(${x.stem.tenGod}/${x.branch.tenGod})` : '시주 모름'));
  const now = today.year;
  const daeun = chart.daeun.periods.find((d) => now >= d.startYear && now <= d.endYear);
  // 다음 대운 — 대운이 아직 시작되지 않았으면 첫 대운, 마지막 대운이면 없음
  const nextDaeun = chart.daeun.periods.find((d) => d.startYear > now);
  const seun = evaluateFortune(chart, yearPillarOf(now), `year-${now}`).pillar;
  const share = groupShare(chart);
  const count = groupCount(chart);
  const [first, second] = rankTenGodGroups(chart);
  const pad = (n: number) => String(n).padStart(2, '0');
  return [
    `성별: ${chart.input.gender === 'male' ? '남' : '여'}, 양력 생일: ${chart.solarDate.year}-${chart.solarDate.month}-${chart.solarDate.day}`,
    `사주(년/월/일/시): ${pillars.join(' ')}`,
    ...(p.hour ? [] : ['태어난 시각 모름: 시주 없이 여섯 글자로 계산']),
    `일간: ${chart.dayMaster.hanja}(${EL_NAME[chart.dayMaster.element]}) — ${dayMasterContent(chart).title}`,
    `일주: ${p.day.ganzhi.hanja} — ${dayPillarContent(chart).title}`,
    `오행 개수: 목${chart.elements.count.wood} 화${chart.elements.count.fire} 토${chart.elements.count.earth} 금${chart.elements.count.metal} 수${chart.elements.count.water}`,
    `신강약: ${chart.strength.level}(${chart.strength.score}), 용신: ${EL_NAME[chart.yongsin.yongsin]}, 희신: ${EL_NAME[chart.yongsin.heesin]}`,
    `십성 무리 세력(달달사주 기준): 1위 ${first} ${share[first!]}%, 2위 ${second} ${share[second!]}%`,
    `십성 무리 개수(일간 제외, 지지는 본기): ${GROUPS.map((g) => `${g} ${count[g]}`).join(' ')}`,
    `신살: ${chart.shinsal.map((s) => s.name).join(', ') || '없음'}`,
    `대운: 만 ${chart.daeun.startAge}세 시작, 현재 대운 ${daeun ? `${daeun.ganzhi.hanja}(${daeun.startYear}~${daeun.endYear}, ${daeun.stemTenGod})` : '미시작'}${nextDaeun ? `, 다음 대운 ${nextDaeun.ganzhi.hanja}(${nextDaeun.startYear}~)` : ''}`,
    `올해 세운: ${seun.ganzhi.hanja}(천간 ${seun.stemTenGod}/지지 ${seun.branchTenGod})`,
    `오늘 날짜: ${today.year}-${pad(today.month)}-${pad(today.day)}`,
  ].join('\n');
}

/** 상담 맞춤 정보의 '가장 궁금한 것' → 규칙 기반 답변에서 먼저 다룰 풀이 섹션(질문에 주제 낱말이 없을 때) */
const FOCUS_SECTION: Record<Exclude<NonNullable<ChatContextDto['focus']>, 'private'>, string> = {
  love: 'love',
  work: 'career',
  money: 'wealth',
  health: 'health',
  relationship: 'personality',
};

const TOPICS: { keys: string[]; section: string }[] = [
  { keys: ['돈', '재물', '재테크', '투자', '월급', '부자', '수입'], section: 'wealth' },
  { keys: ['연애', '사랑', '결혼', '애인', '남친', '여친', '인연', '배우자', '썸'], section: 'love' },
  { keys: ['직장', '이직', '취업', '직업', '사업', '진로', '커리어', '승진', '회사'], section: 'career' },
  { keys: ['건강', '몸', '병', '아프'], section: 'health' },
  { keys: ['대운', '10년', '인생', '흐름'], section: 'daeun' },
  { keys: ['성격', '나는', '장점', '단점', '기질'], section: 'personality' },
];

/**
 * 규칙 기반 답변의 마지막 한 가지 — 용신(사주의 균형을 맞추는 데 가장 필요하다고 보는 오행)을 생활 속 행동으로.
 * 상담사의 높임 단계(counselors.ts speech.register)마다 같은 뜻을 그 말투로 둔다
 */
const TODAY_ACTION: Record<'hasipsio' | 'haeyo' | 'banmal', Record<Element, string>> = {
  hasipsio: {
    wood: '새로운 것을 하나 배우거나, 미뤄 둔 일을 작게라도 시작하시는 편이 낫습니다.',
    fire: '고마운 사람에게 고맙다는 말을 한마디 전하시는 편이 낫습니다.',
    earth: '정해진 시간에 자고 먹는 생활 리듬부터 지키시는 편이 낫습니다.',
    metal: '할 일 목록에서 덜 중요한 일 하나를 지우시는 편이 낫습니다.',
    water: '잠시 멈춰 생각을 글로 정리해 두시는 편이 낫습니다.',
  },
  haeyo: {
    wood: '새로운 것을 하나 배우거나, 미뤄 둔 일을 작게라도 시작해 보세요.',
    fire: '고마운 사람에게 고맙다는 말을 한마디 전하세요.',
    earth: '정해진 시간에 자고 먹는 생활 리듬부터 지키세요.',
    metal: '할 일 목록에서 덜 중요한 일 하나를 과감히 지우세요.',
    water: '잠시 멈춰 생각을 글로 정리해 두세요.',
  },
  banmal: {
    wood: '새로운 걸 하나 배우거나, 미뤄 둔 일을 작게라도 시작해.',
    fire: '고마운 사람한테 고맙다는 말을 한마디 전해.',
    earth: '정해진 시간에 자고 먹는 생활 리듬부터 지켜.',
    metal: '할 일 목록에서 덜 중요한 일 하나를 지워.',
    water: '잠깐 멈추고 생각을 글로 정리해 둬.',
  },
};

/**
 * 상담사별 규칙 기반 답의 앞뒤 문장 — AI 가 꺼졌거나 실패했을 때도 고른 상담사의 말투로 시작하고 끝나게 한다.
 * 가운데 본문은 풀이 섹션의 문장(해요체·설명체)을 그대로 옮긴다. 사주 사실은 넣지 않는다
 */
const RULE_VOICE: Record<ChatCounselor, { register: keyof typeof TODAY_ACTION; open: string | null; locked: (title: string) => string; close: string }> = {
  jin: {
    register: 'hasipsio',
    open: '결론부터 말씀드리겠습니다.',
    locked: (title) => `${title} 풀이는 전체 풀이를 열면 볼 수 있습니다. 여기서는 공개된 타고난 성격 풀이를 바탕으로 말씀드리겠습니다.`,
    close: '정리하면, 오늘 할 일은 한 가지입니다.',
  },
  jae: {
    register: 'banmal',
    open: '돌려 말하지 않을게. 사주에서 보이는 것부터 짚을게.',
    locked: (title) => `${title} 풀이는 전체 풀이를 열어야 볼 수 있어. 여기서는 공개된 타고난 성격 풀이로 답할게.`,
    close: '짚었으면 고칠 차례야. 오늘 바로 할 일은 하나야.',
  },
  mong: {
    register: 'haeyo',
    open: '음, 마음이 많이 쓰였겠어요. 사주에서 보이는 것부터 천천히 같이 살펴볼게요.',
    locked: (title) => `${title} 풀이는 전체 풀이를 열면 볼 수 있어요. 여기서는 공개된 타고난 성격 풀이를 바탕으로 답변드릴게요.`,
    close: '오늘은 이것 하나면 충분해요…',
  },
  do: {
    register: 'haeyo',
    open: '그렇다면, 사주에서 보이는 기질을 기준으로 장단점을 따져 볼게요.',
    locked: (title) => `${title} 풀이는 전체 풀이를 열면 볼 수 있어요. 여기서는 공개된 타고난 성격 풀이를 바탕으로 답변드릴게요.`,
    close: '오늘 확인할 일은 하나예요.',
  },};
/** 위기 표현이 있을 때의 앞뒤 문장 — 상담사와 상관없이 차분한 해요체, 말버릇 없이 */
const CRISIS_VOICE: (typeof RULE_VOICE)[ChatCounselor] = {
  register: 'haeyo',
  open: null,
  locked: (title) => `${title} 풀이는 전체 풀이를 열면 볼 수 있어요. 여기서는 공개된 타고난 성격 풀이를 바탕으로 답변드릴게요.`,
  close: '오늘 할 수 있는 작은 일을 하나 적어 둘게요.',
};
/** 채팅에는 없는 화면 위치('아래 …에서')를 가리키는 문장 — 풀이 섹션을 옮겨 쓸 때 뺀다 */
const POINTS_ELSEWHERE = /아래 ['「‘]|아래에서|위에서 본/;
const dropPointers = (p: string) =>
  p
    .split(/(?<=[.!?])\s+/)
    .filter((x) => !POINTS_ELSEWHERE.test(x))
    .join(' ');

/**
 * 규칙 기반 답변 — 사용자의 열람 권한(access) 안에서 공개된 섹션만 사용한다(유료 본문 우회 노출 방지).
 * 말투는 docs/PLAIN_KOREAN.md — 이름으로 부르고, 용어는 풀이 섹션의 표현(처음 나올 때 뜻을 붙인)을 그대로 쓴다.
 * 첫 문장·끝 문장과 잠금 안내는 상담사(counselor)의 말투로 쓴다(RULE_VOICE).
 */
export function ruleBasedAnswer(
  chart: SajuChart,
  message: string,
  access: ReadingAccess,
  name: string | null,
  focus?: ChatContextDto['focus'],
  counselor: ChatCounselor = DEFAULT_CHAT_COUNSELOR,
): string {
  // 위기 표현이 있으면(호출부가 상담 전화 안내를 맨 앞에 둔다) 말버릇으로 시작하지 않고, 반말 상담사도 해요체로 답한다
  const voice = CRISIS_PATTERN.test(message) ? CRISIS_VOICE : RULE_VOICE[counselor];
  const reading = buildBasicReading(chart, { access, name });
  // 질문의 낱말이 먼저, 주제 낱말이 없으면 사용자가 알려 준 '가장 궁금한 것'을 먼저 다룬다
  const focused = focus && focus !== 'private' ? FOCUS_SECTION[focus] : undefined;
  const topic = TOPICS.find((t) => t.keys.some((k) => message.includes(k)))?.section ?? focused ?? 'overview';
  const wanted = reading.sections.find((s) => s.key === topic);
  const sec = wanted && !wanted.locked ? wanted : (reading.sections.find((s) => s.key === 'personality' && !s.locked) ?? reading.sections[0]!);
  const lockedNote = wanted?.locked ? voice.locked(wanted.title) : null;
  const lead = sec.summary.trim() ? `${sec.summary.trim().replace(/[.!?]$/, '')}.` : null;
  return [
    ...(voice.open ? [voice.open] : []),
    ...(lockedNote ? [lockedNote] : []),
    ...(lead ? [lead] : []),
    ...sec.paragraphs.slice(0, 2).map(dropPointers).filter(Boolean),
    `${voice.close} ${TODAY_ACTION[voice.register][chart.yongsin.yongsin]}`,
  ].join('\n\n');
}

/** 대화방 목록에 보여 줄 마지막 메시지 길이(글자) */
const ROOM_PREVIEW_CHARS = 80;
/** 저장된 상담사 값 → 상담사(알 수 없는 값은 진 — 열 기본값과 같다) */
const counselorOf = (v: string): ChatCounselor => ((CHAT_COUNSELORS as readonly string[]).includes(v) ? (v as ChatCounselor) : DEFAULT_CHAT_COUNSELOR);

/**
 * 상담사 답의 종류(chat_messages.reply_kind, 관리자 상담 화면이 센다) — 위기 표현이 있는 질문의 답은 AI 답이든 규칙 기반 답이든 crisis,
 * 그 밖에는 AI 답·문체 검사 탈락으로 대신한 규칙 답·그 밖의 규칙 답(AI 꺼짐·장애·거절)
 */
export function replyKindOf(message: string, result: unknown, aiAnswered: boolean): ChatReplyKind {
  if (CRISIS_PATTERN.test(message)) return 'crisis';
  if (aiAnswered) return 'ai';
  return isAiFailure(result) && result.failed === 'filtered' ? 'filtered' : 'rule';
}

export function createChatService(
  config: AppConfig,
  db: Db,
  profiles: ProfileService,
  commerce: CommerceService,
  ai: AiService,
  access: (userId: string, profileId: string) => Promise<ReadingAccess>,
  /** 상담사가 목록에 보이는지(관리자 설정, modules/adminPersonas) — 숨긴 상담사에게는 새 질문을 받지 않는다. 없으면 모두 보임 */
  isVisible: (counselor: ChatCounselor) => Promise<boolean> = async () => true,
) {
  const toDto = (m: typeof chatMessages.$inferSelect): ChatMessageDto => ({
    id: m.id,
    role: m.role === 'assistant' ? 'assistant' : 'user',
    counselor: counselorOf(m.counselor),
    content: m.content,
    createdAt: new Date(m.createdAt).toISOString(),
  });
  /** 한 대화방(사용자·프로필·상담사)의 조건 */
  const inRoom = (userId: string, profileId: string, counselor: ChatCounselor) =>
    and(eq(chatMessages.userId, userId), eq(chatMessages.profileId, profileId), eq(chatMessages.counselor, counselor));
  const claims = createRequestClaims(db);
  type ChatClaim = { replyId: string; generator: ChatReplyDto['generator'] };
  /** 남은 질문권 */
  const creditsLeftOf = async (userId: string) => (await commerce.wallet(userId)).credits;
  const inProgress = () => conflict('같은 질문을 처리하고 있어요. 잠시 후 대화 내용을 다시 확인해 주세요.', { reason: 'REQUEST_IN_PROGRESS' });

  return {
    /** 한 상담사와 나눈 대화(상담사를 고르지 않으면 진의 방) */
    async history(userId: string, profileId: string, counselor: ChatCounselor = DEFAULT_CHAT_COUNSELOR): Promise<ChatMessageDto[]> {
      await profiles.getOwned(userId, profileId);
      return (await db.select().from(chatMessages).where(inRoom(userId, profileId, counselor)).orderBy(asc(chatMessages.createdAt), asc(chatMessages.id))).map(toDto);
    },

    /** 상담사별 대화방 목록 — 네 상담사 순서대로, 방마다 마지막 메시지(앞 80자)와 시각. 대화가 없는 방은 null */
    async rooms(userId: string, profileId: string): Promise<ChatRoomDto[]> {
      await profiles.getOwned(userId, profileId);
      return Promise.all(
        CHAT_COUNSELORS.map(async (counselor): Promise<ChatRoomDto> => {
          const [last] = await db
            .select({ content: chatMessages.content, createdAt: chatMessages.createdAt })
            .from(chatMessages)
            .where(inRoom(userId, profileId, counselor))
            .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
            .limit(1);
          return {
            counselor,
            lastMessage: last ? [...last.content].slice(0, ROOM_PREVIEW_CHARS).join('') : null,
            lastAt: last ? new Date(last.createdAt).toISOString() : null,
          };
        }),
      );
    },

    /**
     * 질문 보내기. requestId 가 있으면 같은 요청이 두 번 와도(응답 유실 뒤 재시도·두 번 누름) 한 번만 차감하고,
     * 두 번째 요청에는 처음 만든 답변을 그대로 돌려준다(처리 중이면 409)
     */
    async send(userId: string, input: { profileId: string; counselor?: ChatCounselor; message: string; requestId?: string; context?: ChatContextDto; source?: ChatSource }): Promise<ChatReplyDto> {
      const profile = await profiles.getOwned(userId, input.profileId);
      const counselor = input.counselor ?? DEFAULT_CHAT_COUNSELOR;
      // 관리자가 목록에서 숨긴 상담사 — 질문권을 쓰기 전에 거절한다(지난 대화는 history 로 계속 볼 수 있다)
      if (!(await isVisible(counselor))) {
        const name = COUNSELOR_PERSONAS[counselor].name;
        throw conflict(`지금은 ${josa(name, '과', '와')} 새로 상담할 수 없어요. 다른 상담사를 골라 주세요.`, { reason: 'COUNSELOR_HIDDEN' });
      }
      const source = input.source ?? null;
      if (!input.requestId) return this.answer(userId, profile, input.message, input.context, counselor, source);
      const claim = await claims.claim<ChatClaim>('chat', userId, input.requestId);
      if (!claim.claimed) {
        if (!claim.result) throw inProgress();
        const [reply] = await db.select().from(chatMessages).where(and(eq(chatMessages.id, claim.result.replyId), eq(chatMessages.userId, userId)));
        if (!reply) throw conflict('이미 처리한 질문이에요. 대화 내용을 확인해 주세요.', { reason: 'REQUEST_DONE' });
        // 처음 만든 답을 그대로 돌려준다 — 질문권을 다시 쓰지 않는다
        return { reply: toDto(reply), creditsLeft: await creditsLeftOf(userId), generator: claim.result.generator };
      }
      try {
        const out = await this.answer(userId, profile, input.message, input.context, counselor, source);
        await claims.complete(claim.key, { replyId: out.reply.id, generator: out.generator } satisfies ChatClaim);
        return out;
      } catch (e) {
        // 처리하지 못했으니 같은 요청 ID 로 다시 보낼 수 있게 선점을 푼다
        await claims.release(claim.key).catch(() => undefined);
        throw e;
      }
    },

    /** 질문권 차감 → 답변 생성 → 저장 (send 의 본체). 질문과 답은 그 상담사의 방에 저장한다 */
    async answer(
      userId: string,
      profile: Awaited<ReturnType<ProfileService['getOwned']>>,
      message: string,
      context?: ChatContextDto,
      counselor: ChatCounselor = DEFAULT_CHAT_COUNSELOR,
      /** 들어온 경로 — 질문 줄에 남긴다(관리자 상담 화면이 개수만 센다) */
      source: ChatSource | null = null,
    ): Promise<ChatReplyDto> {
      const chart = profiles.chartOf(profile);
      const cost = config.AI_CHAT_CREDIT_COST;
      const userMsgId = newId();
      // AI 호출 전에 먼저 차감(동시 요청으로 AI 비용을 부풀리는 것 방지) — 질문권이 모자라면 여기서 402.
      // 서비스 쪽 장애로 실패하면 차감한 몫 그대로 돌려준다
      // 관리자는 차감하지 않는다(운영 점검용 전체 이용)
      const charged = ai.enabled && cost > 0 && !(await commerce.isAdmin(userId));
      if (charged) await commerce.consumeCredits(userId, cost, 'AI 사주 상담', userMsgId, 'chat');
      // 이전 대화는 같은 방(이 상담사)의 것만 — 다른 상담사와 나눈 말을 이 상담사가 아는 것처럼 답하지 않게
      const history = (
        await db
          .select()
          .from(chatMessages)
          .where(inRoom(userId, profile.id, counselor))
          .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id))
      ).map((m) => ({ role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const), content: m.content }));

      const now = Date.now();
      await db.insert(chatMessages).values({ id: userMsgId, userId, profileId: profile.id, counselor, role: 'user', content: message, source, createdAt: now });

      const result = ai.enabled ? await ai.chat({ chart, profileName: profile.name, chartSummary: chartSummary(chart), counselor, history, message: message, context }) : null;
      const aiReply = result && !isAiFailure(result) ? result : null;
      // 규칙 기반 답변에는 AI 지시문의 위기 대응이 없으므로, 위기 표현이 보이면 상담 전화 안내를 맨 앞에 둔다
      const text = aiReply?.text ?? [...(CRISIS_PATTERN.test(message) ? [CRISIS_LINE] : []), ruleBasedAnswer(chart, message, await access(userId, profile.id), profile.name, context?.focus, counselor)].join('\n\n');
      const generator = aiReply ? 'ai' : 'rule';
      if (charged && isRefundableAiFailure(result)) await commerce.refundAiFailure(userId, cost, 'AI 상담 실패 환급', userMsgId);
      const creditsLeft = await creditsLeftOf(userId);

      const replyId = newId();
      const replyKind = replyKindOf(message, result, Boolean(aiReply));
      const [reply] = await db.insert(chatMessages).values({ id: replyId, userId, profileId: profile.id, counselor, role: 'assistant', content: text, replyKind, createdAt: now + 1 }).returning();
      return { reply: toDto(reply!), creditsLeft, generator };
    },

    /**
     * 한 상담사와 나눈 이 프로필의 대화를 지운다(화면의 '대화 지우기') — 다른 상담사의 방은 그대로 둔다.
     * 상담사를 고르지 않은 옛 요청은 진의 방만 지운다(옛 화면이 보던 대화가 진의 방이다).
     * 프로필을 지울 때는 그 프로필의 모든 방을 함께 지운다(profiles/service.ts)
     */
    async clear(userId: string, profileId: string, counselor: ChatCounselor = DEFAULT_CHAT_COUNSELOR) {
      await profiles.getOwned(userId, profileId);
      await db.delete(chatMessages).where(inRoom(userId, profileId, counselor));
    },
  };
}

export type ChatService = ReturnType<typeof createChatService>;
