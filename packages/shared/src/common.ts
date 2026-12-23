/** 공통 — API 버전, ID 칸, 오류 응답과 오류 코드, 오행·운세 분야 이름 */
import { z } from 'zod';

export const API_VERSION = 'v1';

/** 서버가 만든 ID(UUIDv7·상품 ID 등)를 받는 칸 — 길이 제한이 없으면 큰 값이 주문 metadata 등에 그대로 저장돼 저장 공간을 고갈시킬 수 있다(보안 점검 2026-11-30) */
export const idString = z.string().max(64);

export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export const ERROR_CODES = {
  VALIDATION: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  PAYMENT_REQUIRED: 'PAYMENT_REQUIRED',
  INSUFFICIENT_CREDITS: 'INSUFFICIENT_CREDITS',
  NOT_CONFIGURED: 'NOT_CONFIGURED',
  PAYMENT_FAILED: 'PAYMENT_FAILED',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL: 'INTERNAL_ERROR',
} as const;

export const ELEMENT_LABEL = { wood: '목', fire: '화', earth: '토', metal: '금', water: '수' } as const;
export const FORTUNE_CATEGORY_LABEL = { total: '총운', wealth: '재물운', love: '애정운', career: '직장·사업운', health: '건강운', study: '학업운' } as const;
