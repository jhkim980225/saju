/** 출석 체크 (docs/features/attendance.md) */

/** 연속 출석 보상 주기(일) — 이 날수만큼 이어서 출석한 날에 무상 질문권을 준다 */
export const ATTENDANCE_CYCLE_DAYS = 7;
/** 한 주기를 채웠을 때 주는 무상 질문권 수 */
export const ATTENDANCE_REWARD_CREDITS = 1;

/** POST /attendance/check 응답 — 같은 날 다시 불러도 같은 출석을 돌려준다(firstCheckToday 만 false) */
export interface AttendanceDto {
  /** 출석한 KST 날짜 'YYYY-MM-DD' */
  date: string;
  /** 연속 출석 일수(오늘 포함) */
  streak: number;
  /** 이번 주기에서 오늘이 몇째 날인지(1~ATTENDANCE_CYCLE_DAYS) */
  cycleDay: number;
  cycleDays: number;
  /** 주기를 채우면 받는 질문권 수 */
  rewardCredits: number;
  /** 오늘 출석으로 받은 질문권 수(0이면 받지 않음) */
  rewardedToday: number;
  /** 주기를 채웠지만 이번 달 지급 상한에 걸려 주지 않았으면 'MONTHLY_CAP' */
  rewardSkipped: 'MONTHLY_CAP' | null;
  /** 이번 요청이 오늘의 첫 출석인가 — 지급 안내(토스트)는 이때만 띄운다 */
  firstCheckToday: boolean;
  /** 현재 질문권 잔액 */
  credits: number;
}
