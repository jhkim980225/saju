import { ERROR_CODES } from '@saju/shared';

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, details?: unknown) => new AppError(400, ERROR_CODES.VALIDATION, message, details);
export const unauthorized = (message = '로그인이 필요해요.') => new AppError(401, ERROR_CODES.UNAUTHORIZED, message);
export const forbidden = (message = '권한이 없어요.') => new AppError(403, ERROR_CODES.FORBIDDEN, message);
export const notFound = (message = '대상을 찾을 수 없어요.') => new AppError(404, ERROR_CODES.NOT_FOUND, message);
export const conflict = (message: string, details?: unknown) => new AppError(409, ERROR_CODES.CONFLICT, message, details);
export const paymentRequired = (message: string, details?: unknown) => new AppError(402, ERROR_CODES.PAYMENT_REQUIRED, message, details);
export const insufficientCredits = (need: number, have: number) =>
  new AppError(402, ERROR_CODES.INSUFFICIENT_CREDITS, `질문권이 부족해요. (필요 ${need} / 보유 ${have})`, { need, have });
/** 보조사 '은/는' — 끝의 괄호 묶음(예: '푸시 알림(FCM)')은 건너뛰고 마지막 한글 글자의 받침으로 고른다. 한글로 끝나지 않으면 '은' */
const topicParticle = (word: string) => {
  const last = word.replace(/(\s*\([^()]*\))+\s*$/, '').trim().slice(-1);
  const c = last.charCodeAt(0);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 === 0 ? '는' : '은';
};

/**
 * 외부 API 키가 설정되지 않은 기능 호출.
 * 손님에게 보이는 문구라 환경 변수 이름을 넣지 않는다 — 이름은 details.envKeys 에만 남긴다.
 */
export const notConfigured = (feature: string, envKeys: string[]) =>
  new AppError(501, ERROR_CODES.NOT_CONFIGURED, `${feature}${topicParticle(feature)} 지금 이용할 수 없어요. 잠시 뒤에 다시 시도해 주세요.`, { envKeys });
