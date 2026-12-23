/**
 * @saju/shared — 프론트엔드·백엔드·모바일 앱이 공유하는 API 계약.
 * 요청 바디는 zod 스키마로 정의해 서버 검증과 클라이언트 폼 검증에 함께 사용한다.
 * 정의는 도메인별 파일에 두고, 이 파일은 다시 내보내기만 한다.
 */

// 공통 — API 버전, ID 칸, 오류 코드, 오행·운세 분야 이름
export * from './common.js';

// 출생 정보와 저장한 사주(프로필)
export * from './birth.js';
export { COMPAT_LENSES, COMPAT_LENS_LABEL, compatLensOf, type CompatLens } from './profile.js';
export { PROFILE_RELATIONS, RELATION_LABEL, RELATION_LABEL_MAX, SELECTABLE_RELATIONS, relationText, type ProfileRelation } from './profile.js';
export { kstYear, targetFortuneYear } from './fortuneYear.js';
export * from './profileSchemas.js';

// 인증
export * from './auth.js';

// 사주 / 해석
export type { SajuChart, FortuneEvaluation, FortuneScores, CompatibilityResult, DaeunInfo, YearLuck, MonthLuck } from '@saju/core';
export * from './saju.js';
export * from './fortune.js';
export * from './compatibility.js';
export * from './compatInvite.js';

// 리포트 (유료)
export * from './reports.js';

// AI 상담
export * from './chat.js';
export * from './counselors.js';
export { CRISIS_LINE, CRISIS_PATTERN } from './crisis.js';

// 커머스 — 상품 / 주문 / 결제 / 크레딧
export * from './commerce.js';

// 출석 체크 (docs/features/attendance.md)
export * from './attendance.js';

// 타로
export * from './tarot.js';

// 공개 설정(서버 주도 UI) / 광고 / 푸시
export * from './config.js';

// 토정비결 (무료 · 신년 시즌 콘텐츠)
export { TOJEONG_YEAR_MAX, TOJEONG_YEAR_MIN, parseTojeongYear, tojeongDefaultYear } from './tojeong.js';
export * from './tojeongSchemas.js';

// 띠별·별자리 운세 (무료 SEO 콘텐츠)
export * from './zodiac.js';

// 택일 (좋은 날 고르기)
export * from './taekil.js';

// 토스 미니앱(앱인토스) 전용 계약 — 로그인·인앱 결제·보상형 광고
export * from './toss.js';

// 관리자 통계(GET /admin/stats)와 회원·주문(GET /admin/users, /admin/orders)
export * from './admin.js';
// 문의하기(POST·GET /support/inquiries, 관리자 /admin/inquiries)
export * from './support.js';
// 관리자 질문권 집계(GET /admin/credits)
export * from './adminCredits.js';
// 관리자 운영 상태(GET /admin/ops)와 대시보드 '확인할 일'(GET /admin/todo)
export * from './adminOps.js';
// 관리자 콘텐츠 점검(GET /admin/content)
export * from './adminContent.js';
// 관리자 마케팅 집계(GET /admin/marketing)
export * from './adminMarketing.js';
// 관리자 상담(GET /admin/counseling)·페르소나(/admin/personas), 공개 상담사 목록(GET /chat/counselors)
export * from './adminCounseling.js';
