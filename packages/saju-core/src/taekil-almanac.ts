/**
 * 택일(擇日)의 통서(通書) 계층 — 누구에게나 같은 그날의 성질.
 *
 * 건제12신(十二直), 황도·흑도(12천신), 천덕·월덕·천사일, 사리·사절일(절기 경계), 월기일, 손 없는 날, 귀기일, 윤달,
 * 팽조백기와, 날짜 문자열 검사·기간 만들기·월건 찾기 같은 날짜 유틸을 둔다.
 * 그날을 내 사주와 맞춰 점수로 바꾸는 일은 taekil.ts 가 한다.
 */
import { MONTH_JIE, ganzhiHangul, ganzhiHanja, mod } from './constants.js';
import type { LunarDate } from './calendar.js';
import { addDays, dayGanzhiIndex, isValidSolarDate, monthBoundaries, solarTermsOfYear, solarToLunar } from './calendar.js';
import { CHEONDEOK } from './shinsal.js';
import { woldeokStem } from './lookup.js';

/** 한 번에 볼 수 있는 기간(일) */
export const TAEKIL_MAX_RANGE_DAYS = 92;
/** 지원 날짜 — 음력 변환(KASI 데이터)이 2050년까지 */
export const TAEKIL_MIN_DATE = '1901-01-01';
export const TAEKIL_MAX_DATE = '2050-12-31';

// ---------------------------------------------------------------------------
// 통서(通書) 요소
// ---------------------------------------------------------------------------

export type DayOfficer = '건' | '제' | '만' | '평' | '정' | '집' | '파' | '위' | '성' | '수' | '개' | '폐';

/** 건제12신(建除十二神, 十二直) — 월건(月建)과 같은 지지의 날이 建, 이후 순서대로 */
export const DAY_OFFICERS: readonly { name: DayOfficer; hanja: string; meaning: string }[] = [
  { name: '건', hanja: '建', meaning: '세우고 시작하는 날' },
  { name: '제', hanja: '除', meaning: '묵은 것을 덜어 내는 날' },
  { name: '만', hanja: '滿', meaning: '가득 차는 날' },
  { name: '평', hanja: '平', meaning: '고르고 평평한 날' },
  { name: '정', hanja: '定', meaning: '자리를 정하는 날' },
  { name: '집', hanja: '執', meaning: '붙잡아 지키는 날' },
  { name: '파', hanja: '破', meaning: '깨지는 날(월파)' },
  { name: '위', hanja: '危', meaning: '높은 곳에 선 듯 조심하는 날' },
  { name: '성', hanja: '成', meaning: '이루어지는 날' },
  { name: '수', hanja: '收', meaning: '거두어들이는 날' },
  { name: '개', hanja: '開', meaning: '열리는 날' },
  { name: '폐', hanja: '閉', meaning: '닫히는 날' },
];

/** 일진 지지와 월건(절기 기준 월지)으로 건제12신 순번(0=建) */
export function dayOfficerIndex(dayBranch: number, monthBranch: number): number {
  return mod(dayBranch - monthBranch, 12);
}

/** 12천신(天神) — 황도(黃道) 6, 흑도(黑道) 6 */
export const TIAN_SHEN: readonly { name: string; hanja: string; yellow: boolean }[] = [
  { name: '청룡', hanja: '青龍', yellow: true },
  { name: '명당', hanja: '明堂', yellow: true },
  { name: '천형', hanja: '天刑', yellow: false },
  { name: '주작', hanja: '朱雀', yellow: false },
  { name: '금궤', hanja: '金匱', yellow: true },
  // 천덕(天德)황도 — 아래 천덕일(天德)과 헷갈리지 않게 다른 이름인 보광(寶光)으로 부른다
  { name: '보광', hanja: '天德', yellow: true },
  { name: '백호', hanja: '白虎', yellow: false },
  { name: '옥당', hanja: '玉堂', yellow: true },
  { name: '천뢰', hanja: '天牢', yellow: false },
  { name: '현무', hanja: '玄武', yellow: false },
  { name: '사명', hanja: '司命', yellow: true },
  { name: '구진', hanja: '勾陳', yellow: false },
];

/**
 * 청룡(青龍)이 드는 지지 — "寅申需加子, 卯酉却在寅, 辰戌龍位上, 巳亥午中尋, 子午臨申地, 丑未戌上行"
 * 寅申월 子, 卯酉월 寅, 辰戌월 辰, 巳亥월 午, 子午월 申, 丑未월 戌 = (월지 − 寅) × 2
 */
export function tianShenIndex(dayBranch: number, monthBranch: number): number {
  const qinglong = mod((monthBranch - 2) * 2, 12);
  return mod(dayBranch - qinglong, 12);
}

/** 황도시(黃道時) — 같은 12천신을 일진 지지 기준으로 시(時)에 돌린다. 길한 시지 6개 */
export function yellowHoursOf(dayBranch: number): number[] {
  return Array.from({ length: 12 }, (_, h) => h).filter((h) => TIAN_SHEN[tianShenIndex(h, dayBranch)]!.yellow);
}

/** 천사일(天赦日) — 봄(寅卯辰월) 戊寅, 여름(巳午未) 甲午, 가을(申酉戌) 戊申, 겨울(亥子丑) 甲子 */
function isCheonsa(monthBranch: number, stem: number, branch: number): boolean {
  const season = Math.floor(mod(monthBranch - 2, 12) / 3); // 0 봄 1 여름 2 가을 3 겨울
  const [s, b] = ([[4, 2], [0, 6], [4, 8], [0, 0]] as const)[season]!;
  return stem === s && branch === b;
}
/** 귀기일(歸忌日) — 맹월(寅申巳亥) 丑, 중월(子午卯酉) 寅, 계월(辰戌丑未) 子 */
function isGwigi(monthBranch: number, branch: number): boolean {
  const kind = mod(monthBranch - 2, 3); // 0 맹 1 중 2 계
  return branch === [1, 2, 0][kind];
}

/** 팽조백기(彭祖百忌) — 천간·지지별 금기 한 줄 */
export const PENGZU_STEM = ['甲不開倉', '乙不栽植', '丙不修竈', '丁不剃頭', '戊不受田', '己不破券', '庚不經絡', '辛不合醬', '壬不泱水', '癸不詞訟'] as const;
export const PENGZU_BRANCH = ['子不問卜', '丑不冠帶', '寅不祭祀', '卯不穿井', '辰不哭泣', '巳不遠行', '午不苫蓋', '未不服藥', '申不安床', '酉不會客', '戌不吃犬', '亥不嫁娶'] as const;

export type SonDirection = '동' | '남' | '서' | '북';
/** 손(損) — 음력 날짜 끝자리 1·2 동, 3·4 남, 5·6 서, 7·8 북, 9·0 은 손 없는 날 */
export function sonDirectionOf(lunarDay: number): SonDirection | null {
  const d = lunarDay % 10;
  if (d === 9 || d === 0) return null;
  return (['동', '남', '서', '북'] as const)[Math.floor((d - 1) / 2)]!;
}

/** 월기일(月忌日) — 음력 5·14·23일 */
export const WOLGI_DAYS: readonly number[] = [5, 14, 23];

// ---------------------------------------------------------------------------
// 날짜 유틸 (KST 기준)
// ---------------------------------------------------------------------------

export interface Ymd {
  year: number;
  month: number;
  day: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const ymdKey = (d: Ymd) => `${d.year}-${pad(d.month)}-${pad(d.day)}`;
const KST_MS = 9 * 3_600_000;
const kstKeyOf = (utcMs: number) => {
  const d = new Date(utcMs + KST_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

export class TaekilInputError extends Error {}

/** 'YYYY-MM-DD' → Ymd (형식·실재 날짜·지원 범위 검사) */
export function parseYmd(s: string): Ymd {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new TaekilInputError(`날짜 형식이 올바르지 않아요: ${s}`);
  const d = { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  if (!isValidSolarDate(d.year, d.month, d.day)) throw new TaekilInputError(`없는 날짜예요: ${s}`);
  if (s < TAEKIL_MIN_DATE || s > TAEKIL_MAX_DATE) throw new TaekilInputError(`${TAEKIL_MIN_DATE.slice(0, 4)}~${TAEKIL_MAX_DATE.slice(0, 4)}년 사이 날짜만 볼 수 있어요.`);
  return d;
}

/** 시작~끝(포함) 날짜 목록 — 최대 TAEKIL_MAX_RANGE_DAYS 일 */
export function taekilDateRange(from: string, to: string): Ymd[] {
  const a = parseYmd(from);
  parseYmd(to);
  if (to < from) throw new TaekilInputError('끝 날짜가 시작 날짜보다 빨라요.');
  const out: Ymd[] = [];
  for (let d = a; ymdKey(d) <= to; d = addDays(d, 1)) {
    out.push(d);
    if (out.length > TAEKIL_MAX_RANGE_DAYS) throw new TaekilInputError(`기간은 최대 ${TAEKIL_MAX_RANGE_DAYS}일(약 3개월)까지 볼 수 있어요.`);
  }
  return out;
}

/** 해마다 절기 표를 한 번만 만든다: KST 날짜 → 그날 드는 절기 이름 */
const termCache = new Map<number, Map<string, string>>();
function termsByDate(year: number): Map<string, string> {
  let m = termCache.get(year);
  if (!m) {
    m = new Map(solarTermsOfYear(year).map((t) => [kstKeyOf(t.utcMs), t.name]));
    termCache.set(year, m);
  }
  return m;
}
function termOn(d: Ymd): string | null {
  return termsByDate(d.year).get(ymdKey(d)) ?? null;
}

/**
 * 그날의 월건(月建) — 12절(입춘·경칩…)이 드는 날(KST 날짜)부터 새 달로 본다.
 * 그래서 절입일에는 건제12신이 전날과 같은 직(直)으로 한 번 겹친다(통서의 규칙과 같다).
 */
export function monthBranchOfDate(d: Ymd): number {
  const key = ymdKey(d);
  for (const sy of [d.year, d.year - 1]) {
    const b = monthBoundaries(sy);
    for (let i = 11; i >= 0; i--) {
      if (kstKeyOf(b[i]!.utcMs) <= key && key < kstKeyOf(b[i + 1]!.utcMs)) return MONTH_JIE[i]!.branch;
    }
  }
  throw new TaekilInputError(`월건을 찾지 못했어요: ${key}`);
}

// ---------------------------------------------------------------------------
// 그날의 통서 정보
// ---------------------------------------------------------------------------

export interface TaekilAlmanac {
  date: string;
  /** 0=일요일 */
  weekday: number;
  ganzhi: { index: number; stem: number; branch: number; hanja: string; hangul: string };
  /** 한국 음력(KASI) */
  lunar: LunarDate | null;
  /** 월건(절기 기준 월지) */
  monthBranch: number;
  officer: { index: number; name: DayOfficer; hanja: string };
  tianShen: { index: number; name: string; hanja: string; yellow: boolean };
  /** 손 없는 날(음력 9·10·19·20·29·30) */
  sonFree: boolean;
  /** 손이 머무는 방향 (손 없는 날은 null) */
  sonDirection: SonDirection | null;
  cheondeok: boolean;
  woldeok: boolean;
  cheonsa: boolean;
  /** 사리일(四離, 춘분·하지·추분·동지 전날) — 다음 날 드는 절기 이름 */
  sari: string | null;
  /** 사절일(四絶, 입춘·입하·입추·입동 전날) */
  sajeol: string | null;
  wolgi: boolean;
  gwigi: boolean;
  leapMonth: boolean;
  /** 이날 드는 24절기 */
  term: string | null;
  /** 이날 12절이 들어 월건이 바뀌는가 */
  monthStarts: boolean;
  pengzu: { stem: string; branch: string };
}

const SARI_TERMS = new Set(['춘분', '하지', '추분', '동지']);
const SAJEOL_TERMS = new Set(['입춘', '입하', '입추', '입동']);
const JIE_NAMES = new Set(MONTH_JIE.map((j) => j.hangul));

export function taekilAlmanac(d: Ymd): TaekilAlmanac {
  const date = ymdKey(d);
  const gz = dayGanzhiIndex(d.year, d.month, d.day);
  const stem = gz % 10;
  const branch = gz % 12;
  const monthBranch = monthBranchOfDate(d);
  const lunar = solarToLunar(d);
  const oi = dayOfficerIndex(branch, monthBranch);
  const ti = tianShenIndex(branch, monthBranch);
  const term = termOn(d);
  const nextTerm = termOn(addDays(d, 1));
  const cd = CHEONDEOK[monthBranch]!;
  const sonDirection = lunar ? sonDirectionOf(lunar.day) : null;
  return {
    date,
    weekday: new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay(),
    ganzhi: { index: gz, stem, branch, hanja: ganzhiHanja(stem, branch), hangul: ganzhiHangul(stem, branch) },
    lunar,
    monthBranch,
    officer: { index: oi, name: DAY_OFFICERS[oi]!.name, hanja: DAY_OFFICERS[oi]!.hanja },
    tianShen: { index: ti, ...TIAN_SHEN[ti]! },
    sonFree: lunar !== null && sonDirection === null,
    sonDirection,
    // 천덕 — 월지에 따라 일진의 천간(丁壬辛甲癸丙乙庚) 또는 지지(申亥寅巳)가 맞으면
    cheondeok: cd[0] === 's' ? cd[1] === stem : cd[1] === branch,
    woldeok: woldeokStem(monthBranch) === stem,
    cheonsa: isCheonsa(monthBranch, stem, branch),
    sari: nextTerm && SARI_TERMS.has(nextTerm) ? nextTerm : null,
    sajeol: nextTerm && SAJEOL_TERMS.has(nextTerm) ? nextTerm : null,
    wolgi: lunar !== null && WOLGI_DAYS.includes(lunar.day),
    gwigi: isGwigi(monthBranch, branch),
    leapMonth: lunar?.isLeapMonth ?? false,
    term,
    monthStarts: term !== null && JIE_NAMES.has(term),
    pengzu: { stem: PENGZU_STEM[stem]!, branch: PENGZU_BRANCH[branch]! },
  };
}
