import type { z } from 'zod';
import { badRequest } from './errors.js';

/**
 * 응답에 담는 검증 오류 개수 상한 — 큰 배열 입력은 원소마다 오류가 생겨, 다 담으면 응답이 수십 MB 가 되고
 * Worker 메모리(128MB)를 다 쓸 수 있다(보안 점검 2026-11-25). 화면은 첫 오류 메시지만 쓴다.
 */
export const MAX_ISSUE_DETAILS = 20;

/** 스키마에 한국어 문구를 따로 쓰지 않은 검증 오류(zod 기본 영어 문구 "Invalid input: expected string…")를 바꿀 안내 */
export const GENERIC_INPUT_MESSAGE = '입력한 내용을 다시 확인해 주세요.';
const friendly = (message: string | undefined) => (message && /[가-힣]/.test(message) ? message : GENERIC_INPUT_MESSAGE);

/** zod 스키마로 요청 데이터 검증 — 실패 시 400 + 필드별 메시지(앞쪽 MAX_ISSUE_DETAILS 개). 영어 기본 문구는 한국어 안내로 바꾼다 */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    const details = r.error.issues.slice(0, MAX_ISSUE_DETAILS).map((i) => ({ path: i.path.slice(0, 5).join('.'), message: friendly(i.message) }));
    throw badRequest(friendly(first?.message), details);
  }
  return r.data;
}
