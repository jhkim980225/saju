/**
 * 매일 저녁 질문권 — 매일 20:00 KST 에 회원에게 무상 질문권 1회를 준다(modules/dailyTicket/service.ts).
 * Worker 예약 실행(wrangler.jsonc triggers.crons "0 11 * * *" = 20:00 KST)이 src/worker.ts 의 scheduled 에서 부른다.
 * 로그·운영 알림에는 받은 회원 수만 남긴다.
 */
import type { Services } from '../services.js';

export async function runDailyTicket(services: Services) {
  const result = await services.dailyTicket.grant();
  console.info('[daily-ticket] 매일 저녁 질문권 지급 완료', result);
  // 다음 날 운영 하루 요약에 받은 회원 수가 나온다(modules/ops/service.ts)
  await services.ops.dailyTicketResult(result).catch((e: unknown) => console.warn('[daily-ticket] 지급 결과 집계 실패', e instanceof Error ? e.message : String(e)));
  // 일부 묶음을 지급하지 못했으면 운영자에게 알린다 — 같은 날 다시 실행하면 받지 못한 회원만 받는다
  if (result.failedChunks > 0) {
    await services.ops.alert(`⚠️ 매일 저녁 질문권 — 묶음 ${result.failedChunks}개를 지급하지 못했어요(지급 ${result.granted}명). Worker 로그의 [daily-ticket] 줄을 확인해 주세요.`);
  }
  return result;
}
