/**
 * 운영 알림·관리자 화면에 쓰는 이름과 숫자 표기 — 가입 방식, 결제 경로, AI 호출 종류, 금액·토큰 수.
 */
const PROVIDER_LABELS: Record<string, string> = {
  guest: '게스트',
  email: '이메일',
  kakao: '카카오',
  naver: '네이버',
  google: '구글',
  apple: '애플',
  toss: '토스',
};
const PAYMENT_LABELS: Record<string, string> = {
  groble: '웹(그로블)',
  toss: '웹(토스페이먼츠)',
  portone: '웹(포트원)',
  mock: '테스트 결제',
  iap_toss: '토스 미니앱',
  iap_apple: 'App Store',
  iap_google: 'Google Play',
};
export const AI_KIND_LABELS: Record<string, string> = { report: '리포트 다듬기', taekil: '택일 상세', chat: 'AI 상담', tarot: '타로 이야기', dream: 'AI 꿈풀이' };

export const providerLabel = (p: string) => PROVIDER_LABELS[p] ?? p;
export const paymentLabel = (p: string) => PAYMENT_LABELS[p] ?? p;
export const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
export const tokens = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : String(n));
