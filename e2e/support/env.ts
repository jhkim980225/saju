/** E2E 포트·주소 — 개발 서버(API 4000 / Web 5173)와 겹치지 않게 분리 */
export const API_PORT = Number(process.env.E2E_API_PORT ?? 4100);
export const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5180);
export const API_ORIGIN = `http://localhost:${API_PORT}`;
export const WEB_ORIGIN = `http://localhost:${WEB_PORT}`;
export const API_BASE = `${API_ORIGIN}/api/v1`;
/** E2E 서버의 관리자 API 토큰(x-admin-token) — 테스트 전용 값. 문의 답변처럼 관리자만 하는 일을 API 로 준비할 때 쓴다 */
export const E2E_ADMIN_TOKEN = 'e2e-admin-token-not-a-secret-0123456789';
