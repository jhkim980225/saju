/**
 * 리포트 AI 다듬기 작업 — 맡기기(startPolish)·작업 본체(runPolish)·끊긴 작업 다시 맡기기(resumeIfStalled).
 * 다듬기는 응답 뒤 작업(Worker 는 Queue, Node 는 같은 프로세스)으로 돌고, 요청마다 다른 인스턴스가 받으므로
 * 진행률과 담당 기한(lease)은 DB 에 둔다. 권한 확인·본문 만들기·저장본 재사용은 service.ts 가 맡는다.
 */
import { and, eq, isNull, lt, or } from 'drizzle-orm';
import type { ReadingSection } from '@saju/shared';
import type { Db } from '../../db/client.js';
import { reports, type Report } from '../../db/schema.js';
import { safeErrorText } from '../../lib/log.js';
import { polishChunkCount, type AiService } from '../ai/service.js';
import type { ProfileService } from '../profiles/service.js';

/** 응답 뒤에 이어 할 작업 — 맡긴 작업이 시작되면(Queue 는 보내지면) 끝난다 */
export type BackgroundJob = { kind: 'polish'; reportId: string };
export type StartJob = (job: BackgroundJob) => Promise<void>;

/**
 * 다듬기 담당 기한 — 덩어리 하나가 끝날 때마다, 그리고 다듬는 동안 POLISH_HEARTBEAT_MS 마다 늘린다.
 * 덩어리 하나는 제한 시간 120초에 재시도 2회라 기한보다 오래 걸릴 수 있으므로, 덩어리 완료만으로 늘리면
 * 살아 있는 작업의 기한이 지나 다른 요청이 처음부터 다시 맡는다(AI 비용 두 번). 그래서 작업이 살아 있는 동안 주기적으로 늘린다
 */
export const POLISH_LEASE_MS = 5 * 60_000;
/** 다듬는 동안 담당 기한을 늘리는 간격 — 기한(5분)보다 충분히 짧게 */
export const POLISH_HEARTBEAT_MS = 60_000;

export function createReportPolisher(db: Db, profiles: ProfileService, ai: AiService, startJob: StartJob) {
  const stillPolishing = (id: string) => and(eq(reports.id, id), eq(reports.generator, 'polishing'));

  /**
   * 다듬기 맡기기 — 담당 기한이 비었거나 지났을 때만 맡는다(조건부 UPDATE: 같은 리포트를 두 작업이 다듬지 않게).
   * 진행률 총량을 정해 두고 작업을 넘긴 뒤, 갱신된 행을 돌려준다. 끝나기를 기다리지는 않는다
   */
  const startPolish = async (r: Report): Promise<Report> => {
    const now = Date.now();
    const [claimed] = await db
      .update(reports)
      .set({ polishDone: 0, polishTotal: polishChunkCount(r.content as ReadingSection[]), polishLeaseUntil: now + POLISH_LEASE_MS })
      .where(and(stillPolishing(r.id), or(isNull(reports.polishLeaseUntil), lt(reports.polishLeaseUntil, now))))
      .returning();
    if (!claimed) return (await db.select().from(reports).where(eq(reports.id, r.id)))[0] ?? r;
    try {
      await startJob({ kind: 'polish', reportId: r.id });
    } catch (error) {
      // 대기열에 넣지 못했다 — 열람은 규칙 기반 본문으로 그대로 응답하고, 담당 기한을 비워 다음 열람·진행률 조회 때 다시 맡긴다
      console.error('[reports] 다듬기 작업을 맡기지 못함 — 다음 조회 때 다시 맡긴다', safeErrorText(error));
      await db.update(reports).set({ polishLeaseUntil: null }).where(stillPolishing(r.id));
      return { ...claimed, polishLeaseUntil: null };
    }
    return claimed;
  };

  /**
   * 다듬기 작업 본체(background) — 끝나면(실패해도) 같은 행을 최종본으로 바꾼다.
   * started 는 AI 호출을 건 직후 불린다(같은 프로세스에서 돌릴 때 호출이 나간 뒤 응답하게).
   */
  const runPolish = async (reportId: string, started?: () => void): Promise<void> => {
    const [r] = await db.select().from(reports).where(stillPolishing(reportId));
    if (!r) return;
    // 진행 기록은 순서대로 — 앞의 기록이 늦게 끝나 뒤의 기록을 덮지 않게
    let writes = Promise.resolve();
    const record = (done: number, total: number) => {
      writes = writes
        .then(async () => {
          await db.update(reports).set({ polishDone: done, polishTotal: total, polishLeaseUntil: Date.now() + POLISH_LEASE_MS }).where(stillPolishing(reportId));
        })
        .catch((error: unknown) => console.error('[reports] 다듬기 진행 기록 실패', safeErrorText(error)));
    };
    // 덩어리 하나가 오래 걸려도(제한 시간·재시도) 살아 있는 동안은 담당 기한을 늘린다 — 다른 요청이 같은 리포트를 다시 맡지 않게
    const heartbeat = setInterval(() => {
      writes = writes
        .then(async () => {
          await db.update(reports).set({ polishLeaseUntil: Date.now() + POLISH_LEASE_MS }).where(stillPolishing(reportId));
        })
        .catch((error: unknown) => console.error('[reports] 다듬기 담당 기한 연장 실패', safeErrorText(error)));
    }, POLISH_HEARTBEAT_MS);
    (heartbeat as { unref?: () => void }).unref?.();
    const finish = async (set: Partial<Pick<Report, 'content' | 'generator' | 'model'>>) => {
      clearInterval(heartbeat);
      await writes;
      try {
        // 다듬는 사이 탈퇴로 행이 지워졌을 수 있다 — 아직 다듬는 중인 행만 바꾼다
        await db.update(reports).set({ ...set, polishLeaseUntil: null }).where(stillPolishing(reportId));
      } catch (error) {
        console.error('[reports] 다듬은 본문 저장 실패', safeErrorText(error));
      }
    };
    let job: ReturnType<AiService['enhanceSections']>;
    try {
      // 프로필을 지웠으면 원국을 알 수 없다 — 규칙 기반 본문으로 마무리한다
      const chart = profiles.chartOf(await profiles.getOwned(r.userId, r.profileId));
      job = ai.enhanceSections({ title: r.title, chart, draft: r.content as ReadingSection[], onProgress: record });
    } catch (error) {
      job = Promise.reject(error);
    }
    started?.();
    try {
      const e = await job;
      await finish({ content: e.sections, generator: e.generator, model: e.model });
    } catch (error) {
      console.error('[reports] AI 다듬기 실패 — 규칙 기반 본문으로 마무리', safeErrorText(error));
      await finish({ generator: 'rule' });
    }
  };

  /** 끊긴 다듬기(담당 기한이 지나도록 진행 소식 없음)를 처음부터 다시 한다. 그 사이 AI 키를 뺐다면 규칙 기반으로 마무리 */
  const resumeIfStalled = async (r: Report): Promise<Report> => {
    if (r.generator !== 'polishing' || (r.polishLeaseUntil !== null && r.polishLeaseUntil >= Date.now())) return r;
    if (ai.enabled) return startPolish(r);
    await db.update(reports).set({ generator: 'rule', polishLeaseUntil: null }).where(eq(reports.id, r.id));
    return { ...r, generator: 'rule' };
  };

  return { startPolish, runPolish, resumeIfStalled };
}
