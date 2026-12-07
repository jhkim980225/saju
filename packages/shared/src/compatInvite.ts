/**
 * 궁합 초대 링크 — 초대한 사람이 자기 사주로 링크를 만들고, 받은 사람이 자기 생년월일로 연결하면 두 사람 모두 궁합 무료 결과를 본다.
 * 상대의 생년월일·태어난 시각·사주 원국은 어느 쪽에도 보내지 않는다(결과 DTO 에 그런 필드가 없다).
 * 요청 스키마와 응답 DTO. 문서: docs/features/compatibility.md 「궁합 초대 링크」
 */
import type { CompatibilityResult } from '@saju/core';
import { z } from 'zod';
import type { ReadingSection } from './index.js';

/** 호칭(초대한 사람 이름·받은 사람 이름) 최대 길이 */
export const COMPAT_INVITE_LABEL_MAX = 20;
/** 링크로 연결할 수 있는 기간(만든 때부터) — 연결한 뒤에는 기한 없이 볼 수 있다 */
export const COMPAT_INVITE_TTL_DAYS = 14;
/** 한 사람이 동시에 열어 둘 수 있는 대기 중 초대 수 */
export const COMPAT_INVITE_PENDING_MAX = 20;

/** 줄바꿈·제어 문자를 빈칸으로 바꾸고 앞뒤 빈칸을 지운다 — 한 줄 문구로만 보여 준다(선물하기와 같은 규칙) */
const oneLine = (max: number) =>
  z
    .string()
    .max(max * 2)
    .transform((s) => s.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s{2,}/g, ' ').trim())
    .refine((s) => [...s].length <= max, { message: `${max}자 이내로 입력해 주세요.` })
    .optional();

/** 초대 링크 토큰 — 32바이트 난수의 base64url(43자) */
export const compatInviteTokenSchema = z.string().min(32).max(100).regex(/^[A-Za-z0-9_-]+$/, '초대 링크가 올바르지 않아요.');

/** 초대 만들기(POST /compat-invites) */
export const compatInviteCreateSchema = z.object({
  /** 초대한 사람의 사주(내 프로필) */
  profileId: z.string().min(1).max(64),
  /** 받는 사람 화면에 보일 초대한 사람 이름(선택) — 없으면 이름 없이 보인다 */
  inviterLabel: oneLine(COMPAT_INVITE_LABEL_MAX),
});
export type CompatInviteCreateDto = z.input<typeof compatInviteCreateSchema>;

export const compatInviteLookupSchema = z.object({ token: compatInviteTokenSchema });

/** 초대 받기(POST /compat-invites/accept) — 결과 공유 동의가 있어야 한다 */
export const compatInviteAcceptSchema = z.object({
  token: compatInviteTokenSchema,
  /** 받은 사람 자신의 사주(내 프로필) */
  profileId: z.string().min(1).max(64),
  /** 초대한 사람 화면에 보일 받은 사람 이름(선택) — 없으면 '상대'로 보인다 */
  inviteeLabel: oneLine(COMPAT_INVITE_LABEL_MAX),
  /** "궁합 결과(점수·풀이)가 초대한 사람에게도 보여요. 생년월일과 사주 원국은 보이지 않아요." 동의 */
  consent: z.literal(true, { error: '궁합 결과를 함께 보는 것에 동의해 주세요.' }),
});
export type CompatInviteAcceptDto = z.input<typeof compatInviteAcceptSchema>;

/** pending 대기 · connected 연결됨 · revoked 받은 사람이 공유를 그만둠 · expired 연결하지 않은 채 기간이 지남 */
export type CompatInviteStatus = 'pending' | 'connected' | 'revoked' | 'expired';

/** 내 초대 목록의 한 줄(GET /compat-invites) */
export interface CompatInviteDto {
  id: string;
  /** inviter: 내가 보낸 초대 · invitee: 내가 받아 연결한 초대 */
  role: 'inviter' | 'invitee';
  status: CompatInviteStatus;
  /** 이 초대에 쓴 내 사주 이름(내 프로필이라 내게만 보인다). 사주를 지웠으면 null */
  myProfileName: string | null;
  /** 상대가 정한 이름 — 보낸 초대면 받은 사람이 적은 이름, 받은 초대면 초대한 사람이 적은 이름. 없으면 null */
  partnerLabel: string | null;
  /** 내가 적은 내 이름(상대 화면에 보이는 이름) */
  myLabel: string | null;
  expiresAt: string;
  createdAt: string;
  connectedAt: string | null;
}

export interface CompatInviteListDto {
  sent: CompatInviteDto[];
  received: CompatInviteDto[];
}

/** 초대 만들기·링크 다시 만들기 — 토큰 원문은 이 응답에만 있다(서버에는 해시만 남는다) */
export interface CompatInviteLinkDto {
  invite: CompatInviteDto;
  token: string;
  /** 웹 주소(PUBLIC_WEB_URL + /invite/<토큰>) */
  url: string;
}

/** 초대 링크로 보는 공개 정보(POST /compat-invites/lookup) — 초대한 사람의 계정·사주 정보는 없다 */
export interface CompatInvitePublicDto {
  inviterLabel: string | null;
  status: CompatInviteStatus;
  expiresAt: string;
  /** 지금 보는 사람이 초대한 사람인가 */
  mine: boolean;
  /** 지금 보는 사람이 이 초대를 받아 연결한 사람이면 초대 ID(결과 화면으로 이어 가기) */
  acceptedInviteId: string | null;
}

export interface CompatInviteAcceptResultDto {
  inviteId: string;
}

/**
 * 초대로 본 궁합 결과(GET /compat-invites/:id/result) — 보는 사람이 a(나), 상대가 b.
 * 일반 궁합 응답(CompatibilityDto)에서 원국(chart)·일주·띠 필드, 근거 목록(factors), 섹션의 근거 줄(basis), 잠긴 섹션을 뺐다.
 */
export interface CompatInviteResultDto {
  inviteId: string;
  role: 'inviter' | 'invitee';
  a: { name: string };
  b: { name: string };
  result: Pick<CompatibilityResult, 'score' | 'grade' | 'categories'>;
  gradeLabel: string;
  headline: string;
  /** 무료로 공개하는 섹션만(잠긴 섹션은 없다) */
  sections: ReadingSection[];
}
