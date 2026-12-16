/**
 * Cloudflare Worker 진입점 — 웹(정적 파일)과 API 를 한 Worker 로 낸다(wrangler.jsonc).
 *  - fetch: /api/*·/health 는 이 코드가 먼저 받는다(assets.run_worker_first). 나머지 주소는 정적 파일(apps/web/dist)이고,
 *    정적 파일에 없을 때만 이 코드로 와서 화면 주소는 index.html, 파일 주소는 404 를 낸다(assetFallback)
 *  - scheduled: 매일 08:00 KST 오늘의 운세 푸시·운영 하루 요약, 매일 20:00 KST 회원 무상 질문권 지급, 10분마다 결제 확인 지연·묶음 알림 정리
 *  - queue: 리포트 AI 다듬기(응답 뒤 작업)
 */
import { buildApp, type App } from './app.js';
import { withBackground } from './lib/alert.js';
import { loadConfig } from './config/env.js';
import { d1Db } from './db/client.js';
import { ensureCatalog } from './db/seed.js';
import { runDailyPush } from './jobs/dailyPush.js';
import { runDailyTicket } from './jobs/dailyTicket.js';
import type { CronRunResult } from './modules/adminOps/service.js';
import type { DailyTicketResult } from './modules/dailyTicket/service.js';
import type { BackgroundJob } from './modules/reports/service.js';
import type { CronJobName } from '@saju/shared';
import type { Services } from './services.js';

export interface Env {
  DB: D1Database;
  JOBS: Queue<BackgroundJob>;
  RATE_LIMIT_API?: RateLimit;
  RATE_LIMIT_AUTH?: RateLimit;
  RATE_LIMIT_SESSION?: RateLimit;
  RATE_LIMIT_ADMIN?: RateLimit;
  /** 토스 파트너 API 용 mTLS 인증서 바인딩(wrangler.jsonc mtls_certificates). 없으면 토스 기능은 꺼진다 */
  TOSS_MTLS?: Fetcher;
  /**
   * Cloudflare Email Service 발송 바인딩(wrangler.jsonc send_email). MAIL_FROM 도 있어야 메일이 켜진다 —
   * 발신 도메인을 Email Sending 에 등록하기 전에는 MAIL_FROM 을 넣지 않아 꺼진 채로 둔다(docs/ENV_KEYS.md)
   */
  EMAIL?: SendEmail;
  /** wrangler.jsonc vars(운영 'production'), 로컬은 .env 의 값 */
  NODE_ENV?: string;
  /** 웹 정적 파일(apps/web/dist). 테스트처럼 바인딩이 없으면 API 만 낸다 */
  ASSETS?: Fetcher;
}

/** 확장자가 있는 주소(파일 요청) — 없는 파일이면 화면 HTML 이 아니라 404 를 낸다 */
const FILE_PATH = /\/[^/]+\.[a-z0-9]{1,8}$/i;

/**
 * 정적 파일에 없는 주소 — wrangler.jsonc 의 not_found_handling 이 none 이라 이 코드로 온다.
 * 코드 조각(/assets/*)이나 파일 주소면 캐시하지 않는 404 를 낸다. 예전처럼 첫 화면 HTML 을 200 으로 내면
 * _headers 의 /assets/* 1년 캐시가 붙어, 배포 도중 아직 퍼지지 않은 조각을 요청한 브라우저가 HTML 을 1년 동안 JS 자리에 저장했다.
 * 화면 주소(사전 렌더링하지 않은 /my, /result 등)는 첫 화면 index.html 을 내 SPA 라우터가 그리게 한다
 */
async function assetFallback(request: Request, assets: Fetcher, url: URL): Promise<Response> {
  if (url.pathname.startsWith('/assets/') || FILE_PATH.test(url.pathname) || (request.method !== 'GET' && request.method !== 'HEAD')) {
    return new Response('Not Found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
  }
  const index = await assets.fetch(new Request(new URL('/', url), { method: request.method, headers: request.headers }));
  const res = new Response(index.body, index);
  res.headers.set('cache-control', 'no-cache');
  return res;
}

/** 매일 08:00 KST(23:00 UTC) 예약 실행 — wrangler.jsonc triggers.crons 와 같은 글이어야 한다 */
const DAILY_CRON = '0 23 * * *';
/** 매일 20:00 KST(11:00 UTC) 예약 실행 — 회원에게 무상 질문권 1회(jobs/dailyTicket.ts). wrangler.jsonc triggers.crons 와 같은 글이어야 한다 */
const EVENING_TICKET_CRON = '0 11 * * *';

/**
 * 예약 작업 하나 — 실패해도 다음 작업은 이어서 한다(실패는 [scheduled] <이름> 실패 로그).
 * 실행마다 예약 실행 기록(cron_runs) 한 줄을 남겨 관리자 운영 상태(/admin/ops)가 본다. 기록이 실패해도 예약 작업은 막지 않는다(modules/adminOps track).
 * summarize 를 주면 작업 결과 수치(숫자·날짜만)도 함께 남긴다
 */
async function run<T>(services: Services, name: CronJobName, task: () => Promise<T>, summarize?: (value: T) => CronRunResult) {
  await services.adminOps.track(name, task, summarize);
}

/** 인스턴스(isolate)마다 한 번 조립한다 — env 는 인스턴스 안에서 같다 */
let instance: { app: App; ready: Promise<void> } | undefined;

function boot(env: Env) {
  if (instance) return instance;
  // vars·시크릿은 문자열 바인딩으로 들어온다 — D1·Queue 같은 객체 바인딩은 빼고 설정으로 읽는다
  const vars = Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => typeof e[1] === 'string'));
  const config = loadConfig({ ...vars, __SKIP_ENV_FILE: '1' });
  const db = d1Db(env.DB);
  const app = buildApp({
    config,
    db,
    deps: {
      startJob: async (job) => {
        await env.JOBS.send(job);
      },
      tossFetch: env.TOSS_MTLS ? (input, init) => env.TOSS_MTLS!.fetch(input, init) : undefined,
      sendEmail: env.EMAIL ? (message) => env.EMAIL!.send(message) : undefined,
    },
    // 요청 수 제한은 운영에서만 — 로컬(wrangler dev)·E2E 는 한 IP 에서 계정을 잔뜩 만든다
    rateLimiters: config.isProd ? { general: env.RATE_LIMIT_API, auth: env.RATE_LIMIT_AUTH, session: env.RATE_LIMIT_SESSION, admin: env.RATE_LIMIT_ADMIN } : {},
  });
  const ready = ensureCatalog(db).catch((error: unknown) => {
    instance = undefined; // 다음 요청에서 다시 시도
    throw error;
  });
  instance = { app, ready };
  return instance;
}

export default {
  async fetch(request, env, ctx) {
    // 운영 도메인의 평문 HTTP 요청은 HTTPS 로 돌려보낸다(308: 메서드·본문 유지). 정적 화면은 이 코드를 거치지 않으므로
    // Cloudflare 대시보드의 'Always Use HTTPS' 도 켜 둔다(docs/DEPLOY.md).
    // 운영(NODE_ENV=production)에서만 한다: wrangler dev 는 로컬 요청의 주소를 routes 의 운영 도메인(http://daldalsaju.com)으로 바꿔 넘기므로,
    // 주소만 보고 판단하면 로컬 개발·E2E 의 모든 API 요청이 308 로 돌아간다
    const url = new URL(request.url);
    if (env.NODE_ENV === 'production' && url.protocol === 'http:' && /(^|\.)daldalsaju\.com$/.test(url.hostname)) {
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 308);
    }
    // run_worker_first(/api/*, /health) 밖의 요청은 정적 파일에 없을 때만 여기로 온다
    if (env.ASSETS && !url.pathname.startsWith('/api/') && url.pathname !== '/health') return assetFallback(request, env.ASSETS, url);
    const { app, ready } = boot(env);
    await ready;
    return app.fetch(request, env, ctx);
  },

  async scheduled(controller, env, ctx) {
    const { app, ready } = boot(env);
    await ready;
    const { config, services } = app.ctx;
    await withBackground(
      (task) => ctx.waitUntil(task),
      async () => {
        // 매일 20:00 KST — 회원에게 무상 질문권 1회. 같은 날 다시 실행돼도 한 사람에게 하루 1회다(원장의 그날 지급 줄로 판정)
        if (controller.cron === EVENING_TICKET_CRON) {
          // 대상 회원·지급·건너뜀을 실행 기록에 남겨 관리자 질문권 화면(/admin/credits)의 '저녁 8시 지급 기록'이 읽는다
          const summary = (r: DailyTicketResult): CronRunResult => ({ date: r.date, members: r.members, granted: r.granted, skipped: r.skipped, already: r.already, failedChunks: r.failedChunks });
          await run(services, '매일 저녁 질문권', () => runDailyTicket(services), summary);
          return;
        }
        // 10분마다 — 결제 확인 지연, 끝난 묶음 창의 'N건 더' 알림. 23:00·11:00 UTC 에는 예약이 따로 함께 실행되므로 하루 작업 쪽에서는 하지 않는다
        if (controller.cron !== DAILY_CRON) {
          await run(services, '결제 확인 지연', () => services.ops.checkPendingPayments());
          await run(services, '묶음 알림 정리', () => services.ops.flushWindows());
          return;
        }
        await run(services, '운영 하루 요약', () => services.ops.sendDailySummary());
        await run(services, '운영 집계 정리', () => services.ops.cleanup());
        if (config.features.push && config.DAILY_PUSH_ENABLED) await run(services, '오늘의 운세 푸시', () => runDailyPush(services));
        // 토스 인앱 결제에는 환불 알림이 없다 — 하루 한 번 최근 주문의 환불 여부를 다시 확인한다
        if (services.tossIap.enabled()) await run(services, '토스 환불 확인', async () => console.info('[toss] 환불 확인', await services.tossIap.syncRefunds()));
      },
    );
  },

  async queue(batch, env, ctx) {
    const { app, ready } = boot(env);
    await ready;
    await withBackground(
      (task) => ctx.waitUntil(task),
      async () => {
        for (const message of batch.messages) {
          // 다듬기는 실패해도 규칙 기반 본문으로 마무리하고 끝난다 — 다시 보낼 일이 없다
          if (message.body.kind === 'polish') await app.ctx.services.reports.runPolish(message.body.reportId);
          message.ack();
        }
      },
    );
  },
} satisfies ExportedHandler<Env, BackgroundJob>;
