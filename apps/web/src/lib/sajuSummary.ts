import type { PillarDetail, SajuChart } from '@saju/core';
import type { ReadingDto } from '@saju/shared';
import { ELEMENT_META, ELEMENT_ORDER, POSITION_LABEL, dotDate, pad2 } from './format';

/**
 * '사주 요약' — 결과 화면의 계산값과 항목별 한 줄 요약을 한 장으로 모은다.
 * 화면(SummaryPage)과 '텍스트 복사'가 같은 데이터를 쓴다.
 */

export interface SummaryRow {
  label: string;
  text: string;
  /** '한눈에 보는 나'의 줄이 나온 사주의 근거(서버 값). 텍스트 복사에만 쓰고 화면에는 그리지 않는다 */
  basis?: string;
}

export interface SummaryDaeun {
  startAge: number;
  startYear: number;
  hanja: string;
  hangul: string;
  stemTenGod: string;
  branchTenGod: string;
  current: boolean;
}

export interface SajuSummary {
  name: string;
  /** 생년월일·성별·띠·일주 */
  profile: SummaryRow[];
  /** 시·일·월·년 순서. 시간을 모르면 시주는 null */
  pillars: { label: string; pillar: PillarDetail | null }[];
  /** 오행·강약·용신·십성·신살·합충·공망 */
  analysis: SummaryRow[];
  daeun: { headline: string; periods: SummaryDaeun[] };
  /** 재물·연애·직업·건강·대운·올해 — 풀이 화면의 한 줄 요약(성격은 '한눈에 보는 나'에 있다) */
  topics: SummaryRow[];
  /** 한눈에 보는 나(행운 포인트 포함) */
  keyPoints: SummaryRow[];
}

const POS_ORDER = ['hour', 'day', 'month', 'year'] as const;

/** 풀이 화면의 섹션 key → 요약에 쓸 이름. 순서도 이 표를 따른다 */
const TOPIC_LABEL: [key: string | RegExp, label: string][] = [
  ['wealth', '재물운'],
  ['love', '연애·결혼운'],
  ['career', '일과 적성'],
  ['health', '건강'],
  ['tenGods', '나를 움직이는 힘'],
  ['shinsal', '신살'],
  ['daeun', '10년 흐름(대운)'],
  [/^year\d{4}$/, ''],
];

const elName = (e: keyof typeof ELEMENT_META) => `${ELEMENT_META[e].name}(${ELEMENT_META[e].hanja})`;
const genderKo = (g: string) => (g === 'female' ? '여성' : '남성');
export function buildSajuSummary(reading: ReadingDto, name: string, now = new Date()): SajuSummary {
  const c: SajuChart = reading.chart;
  const input = c.input;
  const birth = `${input.calendar === 'lunar' ? `음력${input.isLeapMonth ? '(윤달)' : ''}` : '양력'} ${dotDate(input.year, input.month, input.day)}`;
  const time = c.hourKnown ? `${pad2(input.hour!)}:${pad2(input.minute ?? 0)}` : '태어난 시간 모름';
  const solar = input.calendar === 'lunar' ? ` (양력 ${dotDate(c.solarDate.year, c.solarDate.month, c.solarDate.day)})` : '';
  const corrected = c.hourKnown && c.correctedTime && c.correctionMinutes !== 0 ? ` · 계산에 쓴 시각 ${pad2(c.correctedTime.hour)}:${pad2(c.correctedTime.minute)}` : '';

  const profile: SummaryRow[] = [
    { label: '생년월일시', text: `${birth}${solar} ${time}${corrected}` },
    { label: '성별·띠', text: `${genderKo(input.gender)} · ${c.zodiac.animal}띠` },
    { label: '일주', text: `${c.pillars.day.ganzhi.hangul}(${c.pillars.day.ganzhi.hanja})일주 · ${reading.dayPillarTitle}` },
  ];

  const pillars = POS_ORDER.map((p) => ({ label: `${POSITION_LABEL[p]}주`, pillar: c.pillars[p] }));

  // 십성은 많은 순으로 세 개까지
  const tenGods = Object.entries(c.tenGodCount)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k, n]) => `${k} ${n}`)
    .join(' · ');
  const s = c.strength;
  const parts = [s.deukryeong && '득령', s.deukji && '득지', s.deukse && '득세'].filter(Boolean).join('·');
  const analysis: SummaryRow[] = [
    { label: '일간', text: `${c.dayMaster.hangul}${ELEMENT_META[c.dayMaster.element].name}(${c.dayMaster.hanja}) · ${c.dayMaster.yinYang === 'yang' ? '양' : '음'}의 ${ELEMENT_META[c.dayMaster.element].name}` },
    { label: '오행 글자 수', text: ELEMENT_ORDER.map((e) => `${ELEMENT_META[e].name} ${c.elements.count[e]}`).join(' · ') },
    { label: '일간의 강약', text: `${s.level}(${s.score}점, 달달사주 기준)${parts ? ` · ${parts}` : ''}` },
    { label: '용신', text: `${elName(c.yongsin.yongsin)} · 희신 ${elName(c.yongsin.heesin)} · 기신 ${elName(c.yongsin.gisin)}` },
    { label: '많은 십성', text: tenGods || '없음' },
    { label: '신살', text: c.shinsal.length ? c.shinsal.map((x) => `${x.name}(${x.positions.map((p) => POSITION_LABEL[p]).join('·')})`).join(', ') : '없음' },
    { label: '합·충', text: c.relations.length ? c.relations.map((r) => r.label).join(', ') : '없음' },
    { label: '공망', text: c.gongmang.join('') },
  ];

  const kstYear = new Date(now.getTime() + 9 * 3_600_000).getUTCFullYear();
  const age = kstYear - c.solarDate.year;
  const periods: SummaryDaeun[] = c.daeun.periods.map((p) => ({
    startAge: p.startAge,
    startYear: p.startYear,
    hanja: p.ganzhi.hanja,
    hangul: p.ganzhi.hangul,
    stemTenGod: p.stemTenGod,
    branchTenGod: p.branchTenGod,
    current: age >= p.startAge && age <= p.endAge,
  }));
  const daeun = {
    headline: `대운수 ${c.daeun.startAge} · ${c.daeun.direction === 'forward' ? '순행' : '역행'} (만 ${c.daeun.startAge}세부터 10년마다 바뀜)`,
    periods,
  };

  const topics: SummaryRow[] = [];
  for (const [key, label] of TOPIC_LABEL) {
    const sec = reading.sections.find((x) => (typeof key === 'string' ? x.key === key : key.test(x.key)));
    if (!sec?.summary) continue;
    topics.push({ label: label || sec.title, text: sec.summary });
  }

  return { name, profile, pillars, analysis, daeun, topics, keyPoints: reading.keyPoints ?? [] };
}

/** 메모장이나 다른 AI 대화창에 붙여 넣기 좋은 글 */
export function summaryToText(s: SajuSummary): string {
  const lines: string[] = [`[${s.name} 사주 요약 · 달달사주]`, ''];
  for (const r of s.profile) lines.push(`${r.label}: ${r.text}`);

  lines.push('', '■ 사주 원국 (시주 · 일주 · 월주 · 년주)');
  const cell = (f: (p: PillarDetail) => string) => s.pillars.map(({ pillar }) => (pillar ? f(pillar) : '모름')).join(' | ');
  lines.push(`천간: ${cell((p) => `${p.stem.hanja}(${p.stem.hangul}${ELEMENT_META[p.stem.element].name})`)}`);
  lines.push(`지지: ${cell((p) => `${p.branch.hanja}(${p.branch.hangul}${ELEMENT_META[p.branch.element].name})`)}`);
  lines.push(`천간 십성: ${cell((p) => p.stem.tenGod)}`);
  lines.push(`지지 십성: ${cell((p) => p.branch.tenGod)}`);
  lines.push(`지장간: ${cell((p) => p.branch.hiddenStems.map((h) => h.hanja).join(''))}`);
  lines.push(`12운성: ${cell((p) => p.branch.twelveStage)}`);
  lines.push(`납음: ${cell((p) => p.napeum.name)}`);

  lines.push('', '■ 분석');
  for (const r of s.analysis) lines.push(`${r.label}: ${r.text}`);

  lines.push('', `■ 대운: ${s.daeun.headline}`);
  lines.push(s.daeun.periods.map((p) => `${p.startAge}세 ${p.hanja}${p.current ? '(지금)' : ''}`).join(' · '));

  if (s.keyPoints.length) {
    lines.push('', '■ 한눈에 보는 나');
    // 근거가 있으면 괄호로 붙인다 — 다른 AI 가 어느 글자에서 나온 풀이인지 알 수 있게
    for (const r of s.keyPoints) lines.push(r.basis ? `${r.label}: ${r.text} (${r.basis})` : `${r.label}: ${r.text}`);
  }
  if (s.topics.length) {
    lines.push('', '■ 분야별 한 줄 요약');
    for (const r of s.topics) lines.push(`${r.label}: ${r.text}`);
  }
  lines.push('', '※ 강약 점수와 용신은 달달사주의 억부 중심 간이 계산이에요.');
  return lines.join('\n');
}

/** 'AI에 물어볼 글'의 첫 줄 — 다른 AI 가 간지를 다시 세우다 틀리지 않게 */
export const AI_PROMPT_INSTRUCTION = '아래는 달달사주 만세력으로 계산한 사주 데이터예요. 간지를 새로 계산하지 말고 이 값을 그대로 써서 풀이해 주세요.';

const yinYangKo = (y: 'yang' | 'yin') => (y === 'yang' ? '양' : '음');

/**
 * 다른 AI 대화창에 붙여 넣을 구조화된 사주 데이터 — 원국·오행 개수·강약·용신·대운·계산 기준.
 * 이름·생년월일·출생 시각은 넣지 않는다(사용자 클립보드라도 개인정보를 줄인다). 대운은 시작 나이와 지금 대운 표시만 둔다
 * (시작 연도를 넣으면 출생 연도가 드러난다). 화면(사주 요약)에 이미 있는 계산값만 쓴다.
 */
export function chartToAiPrompt(c: SajuChart, now = new Date()): string {
  const el = (e: keyof typeof ELEMENT_META) => `${ELEMENT_META[e].name}(${ELEMENT_META[e].hanja})`;
  const lines: string[] = [AI_PROMPT_INSTRUCTION, '이름과 생년월일은 개인정보라 넣지 않았어요. 생년월일을 추정해 사주를 다시 세우지 말고 아래 값만 기준으로 삼아 주세요.', ''];

  lines.push('[기본]');
  lines.push(`성별: ${genderKo(c.input.gender)} (대운 방향과 배우자성 판단에 씀)`);
  lines.push(`일간(나): ${c.dayMaster.hanja}(${c.dayMaster.hangul}) · ${yinYangKo(c.dayMaster.yinYang)}의 ${el(c.dayMaster.element)}`);

  lines.push('', '[사주 원국] 시주 · 일주 · 월주 · 년주 순서. 십성은 일간 기준, 지지의 십성은 지장간 본기 기준');
  for (const p of POS_ORDER) {
    const d = c.pillars[p];
    const label = `${POSITION_LABEL[p]}주`;
    if (!d) {
      lines.push(`${label}: 없음 (태어난 시간을 몰라 시주 없이 여섯 글자로 계산)`);
      continue;
    }
    const stem = `천간 ${d.stem.hanja}(${d.stem.hangul}) ${yinYangKo(d.stem.yinYang)}${ELEMENT_META[d.stem.element].name} ${d.stem.tenGod === '일간' ? '일간(나)' : d.stem.tenGod}`;
    const branch = `지지 ${d.branch.hanja}(${d.branch.hangul}) ${yinYangKo(d.branch.yinYang)}${ELEMENT_META[d.branch.element].name} ${d.branch.tenGod}`;
    lines.push(`${label} ${d.ganzhi.hanja}(${d.ganzhi.hangul}): ${stem} / ${branch} / 지장간 ${d.branch.hiddenStems.map((h) => h.hanja).join('')} / 12운성(일간 기준) ${d.branch.twelveStage}`);
  }

  lines.push('', '[오행 개수] 여덟 글자를 단순히 센 값(지장간·계절 미반영)');
  lines.push(ELEMENT_ORDER.map((e) => `${el(e)} ${c.elements.count[e]}`).join(' · '));

  const s = c.strength;
  const parts = [s.deukryeong && '득령', s.deukji && '득지', s.deukse && '득세'].filter(Boolean).join('·');
  lines.push('', '[일간의 강약] 달달사주 기준 점수(0~100, 클수록 신강)');
  lines.push(`${s.level} ${s.score}점${parts ? ` · ${parts}` : ''}`);

  lines.push('', '[용신] 억부 중심의 간이 계산(조후·격국 미반영)');
  lines.push(`용신 ${el(c.yongsin.yongsin)} · 희신 ${el(c.yongsin.heesin)} · 기신 ${el(c.yongsin.gisin)}`);

  lines.push('', '[합·충·신살·공망]');
  lines.push(`합·충: ${c.relations.length ? c.relations.map((r) => r.label).join(', ') : '없음'}`);
  lines.push(`신살: ${c.shinsal.length ? c.shinsal.map((x) => `${x.name}(${x.positions.map((p) => POSITION_LABEL[p]).join('·')})`).join(', ') : '없음'}`);
  lines.push(`공망: ${c.gongmang.join('')}`);

  const age = new Date(now.getTime() + 9 * 3_600_000).getUTCFullYear() - c.solarDate.year;
  lines.push('', `[대운] ${c.daeun.direction === 'forward' ? '순행' : '역행'} · 대운수 ${c.daeun.startAge} (만 ${c.daeun.startAge}세부터 10년마다 바뀜, 나이는 만 나이)`);
  for (const p of c.daeun.periods) {
    const current = age >= p.startAge && age <= p.endAge;
    lines.push(`${p.startAge}세~: ${p.ganzhi.hanja}(${p.ganzhi.hangul}) · 천간 ${p.stemTenGod} · 지지 ${p.branchTenGod}${current ? ' ← 지금' : ''}`);
  }

  const i = c.input;
  const correction =
    !c.hourKnown
      ? '태어난 시간 모름: 시주 없이 계산하고, 년주·월주·대운은 생일 정오 기준'
      : `${i.timeCorrection === 'lmt' ? '경도 보정(지방평균태양시)' : i.timeCorrection === 'trueSolar' ? '경도와 균시차 보정(진태양시)' : '보정 없음(시계 시각 그대로)'}${c.correctionMinutes !== 0 ? ` · 기록된 시각보다 ${Math.abs(c.correctionMinutes)}분 ${c.correctionMinutes < 0 ? '이른' : '늦은'} 시각으로 시주를 정함(서머타임·옛 표준시 차이가 있으면 포함)` : ''}`;
  lines.push('', '[계산 기준]');
  lines.push('년주는 입춘, 월주는 12절의 절입 시각 기준(음력 달·설날 기준 아님)');
  lines.push(`시간 보정: ${correction}`);
  lines.push(`자시 규칙: ${i.ziHourRule === 'midnight' ? '야자시(밤 11시~자정 출생은 일주를 그날로, 시주 천간만 다음 날 기준)' : '통자시(밤 11시부터 다음 날 일주)'}`);
  lines.push('대운수: 출생부터 절입까지 날수 ÷ 3, 반올림');
  return lines.join('\n');
}
