/**
 * 서비스 조립(간단한 DI). 라우트는 app.ctx.services 로 접근한다.
 */
import type { AppConfig } from './config/env.js';
import type { Db } from './db/client.js';
import { createAiService } from './modules/ai/service.js';
import { createAuthService } from './modules/auth/service.js';
import { createEmailVerificationService } from './modules/auth/emailVerification.js';
import { createOAuthService } from './modules/auth/oauth.js';
import { createChatService } from './modules/chat/service.js';
import { createGateways, type GatewayDeps } from './modules/commerce/providers/index.js';
import { createCommerceService } from './modules/commerce/service.js';
import { createCompatInviteService } from './modules/compatInvites/service.js';
import { createMailService, type SendEmail } from './modules/mail/service.js';
import { createAdminService } from './modules/admin/service.js';
import { createAdminCreditsService } from './modules/adminCredits/service.js';
import { createAdminContentService } from './modules/adminContent/service.js';
import { createOpsService } from './modules/ops/service.js';
import { createProfileService } from './modules/profiles/service.js';
import { createPushService } from './modules/push/service.js';
import { createReportService, type StartJob } from './modules/reports/service.js';
import { createRewardsService } from './modules/rewards/service.js';
import { createAttendanceService } from './modules/attendance/service.js';
import { createDailyTicketService } from './modules/dailyTicket/service.js';
import { createSupportService } from './modules/support/service.js';
import { createTarotService } from './modules/tarot/service.js';
import { createUserService } from './modules/users/service.js';
import { createTaekilService } from './modules/taekil/service.js';
import { createTossAuthService } from './modules/toss/auth.js';
import { createTossClient, type TossClient, type TossFetch } from './modules/toss/client.js';
import { createTossIapService } from './modules/commerce/tossIap.js';
import { createTossRewardsService } from './modules/rewards/toss.js';
import { createAdminOpsService } from './modules/adminOps/service.js';
import { createAdminMarketingService } from './modules/adminMarketing/service.js';
import { createAdminCounselingService } from './modules/adminCounseling/service.js';
import { createAdminPersonasService, createCounselorSettingsService } from './modules/adminPersonas/service.js';

/** 외부 의존성 주입 (생략 시 실제 값) */
export interface ServiceDeps {
  gateways?: GatewayDeps;
  /**
   * 응답 뒤에 이어 할 작업(리포트 다듬기) 맡기기 — Worker 는 Queue 로 보낸다(src/worker.ts).
   * 생략하면 같은 프로세스에서 바로 돌린다(테스트·Node): 작업이 시작되면(AI 호출이 나가면) 돌아온다
   */
  startJob?: StartJob;
  /** 토스 파트너 API 용 mTLS fetch(Worker 의 TOSS_MTLS 바인딩). 없으면 토스 기능은 꺼진다 */
  tossFetch?: TossFetch;
  /** 테스트용 — 토스 클라이언트 통째로 교체 */
  tossClient?: TossClient;
  /** 테스트용 — 소셜 로그인 외부 호출(토큰 교환·사용자 조회) 교체 */
  oauthFetch?: typeof fetch;
  /**
   * Cloudflare Email Service 발송(Worker 의 send_email 바인딩 EMAIL). 있으면 MAIL_FROM 과 함께 메일이 켜지고 Resend 대신 이 길로 보낸다.
   * 테스트는 가짜 함수를 넣는다
   */
  sendEmail?: SendEmail;
}

export function createServices(config: AppConfig, db: Db, deps: ServiceDeps = {}) {
  // 운영 알림·집계(가입·결제·환불·장애 알림, 하루 요약) — 다른 서비스가 사건을 알린다
  const ops = createOpsService(config, db);
  const admin = createAdminService(db);
  const adminCredits = createAdminCreditsService(db);
  // 관리자 콘텐츠 점검 — 판매 상품과 그로블 결제창 연결 여부, 마감이 있는 일
  const adminContent = createAdminContentService(config);
  const users = createUserService(config, db, ops);
  const mail = createMailService(config, deps.sendEmail ? { sendEmail: deps.sendEmail } : {});
  const auth = createAuthService(config, db, users, mail);
  // 가입 이메일 인증번호 — 메일이 켜져 있을 때만 이메일 가입에 필수
  const emailVerification = createEmailVerificationService(config, db, users, mail);
  const oauth = createOAuthService(config, deps.oauthFetch ? { fetch: deps.oauthFetch } : {});
  const profiles = createProfileService(db);
  const gateways = createGateways(config, deps.gateways);
  const commerce = createCommerceService(config, db, gateways, ops);
  const ai = createAiService(config, {
    onUsage: (kind, model, usage) => ops.aiUsage(kind, model, usage),
    onFailure: (kind, where) => ops.aiFailure(kind, where),
  });
  const startJob: StartJob =
    deps.startJob ??
    ((job) =>
      new Promise<void>((started) => {
        void reports.runPolish(job.reportId, started).finally(started);
      }));
  const reports = createReportService(db, profiles, commerce, ai, startJob);
  // 상담사 설정 — 관리자가 목록에서 숨긴 상담사는 새 질문을 받지 않는다(진은 끌 수 없다)
  const counselorSettings = createCounselorSettingsService(db);
  const chat = createChatService(config, db, profiles, commerce, ai, reports.access, counselorSettings.isVisible);
  // 관리자 상담 이용 현황과 페르소나(정의 보기·목록에 보이기·말투 점검 — 점검의 AI 사용량은 운영 집계에 'persona_eval' 로 남긴다)
  const adminCounseling = createAdminCounselingService(db);
  const adminPersonas = createAdminPersonasService(config, db, counselorSettings, { onUsage: (kind, model, usage) => ops.aiUsage(kind, model, usage) });
  const push = createPushService(config, db);
  const rewards = createRewardsService(config, db, commerce);
  // 출석 체크 — 7일 연속 출석에 무상 질문권(원장 memo '출석 보상', 광고 보상과 따로 센다)
  const attendance = createAttendanceService(db, commerce);
  // 매일 저녁 질문권 — 매일 20:00 KST 예약 실행이 회원에게 무상 질문권 1회(무상 잔액 2회 미만일 때만, 원장 ref_type 'daily_ticket')
  const dailyTicket = createDailyTicketService(db);
  // 문의하기 — 새 문의는 유형만 운영 알림으로, 답변이 달리면 연락받을 이메일로 안내 메일(메일이 켜져 있을 때)
  const support = createSupportService(config, db, ops, mail, admin);
  const tarot = createTarotService(config, db, profiles, commerce, ai);
  commerce.setReadingCheck(tarot.assertPurchasable);
  const taekil = createTaekilService(db, profiles, commerce, ai);
  commerce.setGrantReadingCheck('taekil:reading', taekil.assertPurchasable);
  // 결제가 확정되면 산 리포트를 바로 만들기 시작한다(처음 열 때 기다리지 않게)
  commerce.setFulfilledListener((e) => reports.prewarm(e));
  // 궁합 초대 링크 — 두 사람의 사주를 각자 계정에 둔 채 잇는다
  const compatInvites = createCompatInviteService(config, db, profiles);
  // 토스 미니앱(앱인토스) — mTLS 바인딩이 없으면 모두 '미설정'으로 동작한다
  const toss = deps.tossClient ?? createTossClient(config, deps.tossFetch);
  const tossAuth = createTossAuthService(config, toss, users);
  const tossIap = createTossIapService(config, db, commerce, toss);
  const tossRewards = createTossRewardsService(config, db, commerce, rewards, toss);
  // 관리자 운영 상태 — 예약 실행 기록(worker.ts run), 결제 웹훅 수신, 대시보드 '확인할 일'
  const adminOps = createAdminOpsService(db, { push: () => config.features.push && config.DAILY_PUSH_ENABLED, toss: () => tossIap.enabled() });
  // 관리자 마케팅 집계 — 신규 회원·가입 경로·첫 결제·궁합 초대·푸시·출석 숫자만
  const adminMarketing = createAdminMarketingService(db, { push: () => config.features.push && config.DAILY_PUSH_ENABLED });
  return { ops, admin, adminContent, adminCredits, adminOps, adminMarketing, adminCounseling, adminPersonas, counselorSettings, users, mail, auth, emailVerification, oauth, profiles, gateways, commerce, compatInvites, ai, reports, chat, push, rewards, attendance, dailyTicket, support, tarot, taekil, toss, tossAuth, tossIap, tossRewards };
}

export type Services = ReturnType<typeof createServices>;
