/** 출생 정보 — 사주·운세·궁합 요청이 함께 쓰는 생년월일시 입력 */
import { z } from 'zod';

export const birthInputSchema = z.object({
  calendar: z.enum(['solar', 'lunar']),
  year: z.number().int().min(1900).max(2100),
  month: z.number().int().min(1).max(12),
  day: z.number().int().min(1).max(31),
  isLeapMonth: z.boolean().optional().default(false),
  hour: z.number().int().min(0).max(23).nullable().optional(),
  minute: z.number().int().min(0).max(59).nullable().optional(),
  gender: z.enum(['male', 'female']),
  timeZone: z.string().min(1).max(64).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  timeCorrection: z.enum(['lmt', 'trueSolar', 'clock']).optional(),
  ziHourRule: z.enum(['nextDay', 'midnight']).optional(),
});
export type BirthInputDto = z.input<typeof birthInputSchema>;
