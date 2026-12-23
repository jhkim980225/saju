/**
 * 궁합 초대 링크(docs/features/compatibility.md 「궁합 초대 링크」).
 * - 초대한 사람(게스트 가능)이 자기 사주로 초대를 만들면 32바이트 난수 토큰을 주고 DB 에는 SHA-256 해시만 둔다.
 * - 받은 사람(게스트 가능)이 결과 공유에 동의하고 자기 사주로 받으면(accept) 두 사주가 이어진다. 한 번만(atomic + guard).
 * - 결과는 볼 때마다 양쪽 사주로 계산하고, 응답에는 점수·등급·한 줄 평·무료 섹션만 담는다.
 *   상대의 생년월일·태어난 시각·원국(일주·띠·차트)·근거 목록은 어느 쪽에도 보내지 않는다.
 * - 받은 사람은 언제든 공유를 그만둘 수 있고(revoke), 초대한 사람은 초대를 지울 수 있다(remove).
 * 호칭은 사용자가 쓴 글이라 로그·운영 알림에 넣지 않는다.
 */
import { calculateCompatibility } from '@saju/core';
import {
  COMPAT_INVITE_PENDING_MAX,
  COMPAT_INVITE_TTL_DAYS,
  type CompatInviteAcceptResultDto,
  type CompatInviteDto,
  type CompatInviteLinkDto,
  type CompatInviteListDto,
  type CompatInvitePublicDto,
  type CompatInviteResultDto,
  type CompatInviteStatus,
} from '@saju/shared';
import { and, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import type { AppConfig } from '../../config/env.js';
import { atomic } from '../../db/atomic.js';
import type { Db } from '../../db/client.js';
import { compatInvites, profiles, type CompatInvite, type Profile } from '../../db/schema.js';
import { conflict, notFound } from '../../lib/errors.js';
import { newId, randomToken } from '../../lib/ids.js';
import { hashToken } from '../../lib/tokens.js';
import { buildCompatibilitySections, type CompatOptions } from '../interpretation/reading.js';
import type { ProfileService } from '../profiles/service.js';

/** 초대 궁합은 점수와 한 줄 평만 쓴다 — 섹션은 잠긴 채로 만든다 */
const INVITE_VIEW: CompatOptions = { unlocked: false, lensUnlocked: false, lens: 'romance' };

const DAY = 86_400_000;

/** 초대의 지금 상태 — 연결할 수 있는 기간이 지난 대기 초대는 expired 로 보인다(DB 상태는 pending 그대로) */
export const compatInviteStatus = (i: Pick<CompatInvite, 'status' | 'expiresAt'>, now = Date.now()): CompatInviteStatus =>
  i.status === 'pending' && i.expiresAt <= now ? 'expired' : (i.status as CompatInviteStatus);

const iso = (ms: number | null) => (ms ? new Date(ms).toISOString() : null);

export function createCompatInviteService(config: AppConfig, db: Db, profileService: ProfileService) {
  const web = () => config.PUBLIC_WEB_URL.replace(/\/$/, '');
  const byToken = async (token: string) => (await db.select().from(compatInvites).where(eq(compatInvites.tokenHash, hashToken(token))))[0];
  const notFoundInvite = () => notFound('초대를 찾을 수 없어요. 받은 링크를 다시 확인해 주세요.');

  /** 내 사주 이름 — 이 사용자의 프로필만 찾는다(상대 사주의 이름은 보내지 않는다) */
  const ownNames = async (userId: string, ids: (string | null)[]) => {
    const list = [...new Set(ids.filter((x): x is string => Boolean(x)))];
    if (list.length === 0) return new Map<string, string>();
    const rows = await db.select({ id: profiles.id, name: profiles.name }).from(profiles).where(and(eq(profiles.userId, userId), inArray(profiles.id, list)));
    return new Map(rows.map((r) => [r.id, r.name]));
  };

  const toDto = (row: CompatInvite, userId: string, names: Map<string, string>): CompatInviteDto => {
    const inviter = row.inviterUserId === userId;
    const myProfileId = inviter ? row.inviterProfileId : row.inviteeProfileId;
    return {
      id: row.id,
      role: inviter ? 'inviter' : 'invitee',
      status: compatInviteStatus(row),
      myProfileName: (myProfileId && names.get(myProfileId)) ?? null,
      partnerLabel: inviter ? row.inviteeLabel : row.inviterLabel,
      myLabel: inviter ? row.inviterLabel : row.inviteeLabel,
      expiresAt: new Date(row.expiresAt).toISOString(),
      createdAt: new Date(row.createdAt).toISOString(),
      connectedAt: iso(row.connectedAt),
    };
  };

  /** 이 사람이 다른 사용자의 사주를 지금도 가지고 있는가 — 초대 행의 사용자와 프로필 주인이 같아야 한다 */
  const profileOf = async (userId: string | null, profileId: string | null): Promise<Profile | undefined> => {
    if (!userId || !profileId) return undefined;
    return (await db.select().from(profiles).where(and(eq(profiles.id, profileId), eq(profiles.userId, userId))))[0];
  };

  return {
    /**
     * 초대 만들기 — 내 사주로 새 초대와 링크를 만든다. 토큰 원문은 이 응답에만 있다.
     * 대기 중인 초대는 한 사람이 COMPAT_INVITE_PENDING_MAX 개까지(동시에 만들어도 넘지 않게 atomic)
     */
    async create(userId: string, profileId: string, inviterLabel: string | undefined): Promise<CompatInviteLinkDto> {
      const p = await profileService.getOwned(userId, profileId);
      const token = randomToken(32);
      const id = newId();
      const now = Date.now();
      await atomic(db, async (u) => {
        const pendingWhere = and(eq(compatInvites.inviterUserId, userId), eq(compatInvites.status, 'pending'), gt(compatInvites.expiresAt, now));
        const pending = (await db.select({ id: compatInvites.id }).from(compatInvites).where(pendingWhere)).length;
        if (pending >= COMPAT_INVITE_PENDING_MAX)
          throw conflict(`아직 연결되지 않은 초대가 ${COMPAT_INVITE_PENDING_MAX}개 있어요. 쓰지 않는 초대를 지운 뒤 다시 만들어 주세요.`, { reason: 'INVITE_LIMIT' });
        u.expect(sql`(select count(*) from ${compatInvites} where ${pendingWhere}) = ${pending}`);
        u.write(
          db.insert(compatInvites).values({
            id,
            tokenHash: hashToken(token),
            inviterUserId: userId,
            inviterProfileId: p.id,
            inviterLabel: inviterLabel || null,
            status: 'pending',
            expiresAt: now + COMPAT_INVITE_TTL_DAYS * DAY,
            createdAt: now,
            updatedAt: now,
          }),
        );
      });
      const [row] = await db.select().from(compatInvites).where(eq(compatInvites.id, id));
      return { invite: toDto(row!, userId, new Map([[p.id, p.name]])), token, url: `${web()}/invite/${token}` };
    },

    /** 링크 다시 만들기 — 연결 전(대기·기간 안)인 내 초대만. 전 링크는 더 이상 열리지 않는다 */
    async reissueLink(userId: string, id: string): Promise<CompatInviteLinkDto> {
      const [row] = await db.select().from(compatInvites).where(and(eq(compatInvites.id, id), eq(compatInvites.inviterUserId, userId)));
      if (!row) throw notFound('초대를 찾을 수 없어요.');
      const status = compatInviteStatus(row);
      if (status === 'connected') throw conflict('이미 연결된 초대라 링크를 다시 만들 수 없어요.', { reason: 'INVITE_ALREADY_ACCEPTED' });
      if (status === 'revoked') throw conflict('공유가 끝난 초대예요.', { reason: 'INVITE_REVOKED' });
      if (status === 'expired') throw conflict('연결할 수 있는 기간이 지난 초대예요. 새로 만들어 주세요.', { reason: 'INVITE_EXPIRED' });
      const token = randomToken(32);
      const updated = await db
        .update(compatInvites)
        .set({ tokenHash: hashToken(token), updatedAt: Date.now() })
        .where(and(eq(compatInvites.id, row.id), eq(compatInvites.status, 'pending')))
        .returning();
      if (updated.length === 0) throw conflict('이미 연결된 초대예요.', { reason: 'INVITE_ALREADY_ACCEPTED' });
      const names = await ownNames(userId, [row.inviterProfileId]);
      return { invite: toDto(updated[0]!, userId, names), token, url: `${web()}/invite/${token}` };
    },

    /** 내 초대 목록 — 보낸 초대(모든 상태, 최근 50개)와 받아서 연결한 초대(최근 50개) */
    async listMine(userId: string): Promise<CompatInviteListDto> {
      const sent = await db.select().from(compatInvites).where(eq(compatInvites.inviterUserId, userId)).orderBy(desc(compatInvites.createdAt), desc(compatInvites.id)).limit(50);
      const received = await db
        .select()
        .from(compatInvites)
        .where(and(eq(compatInvites.inviteeUserId, userId), eq(compatInvites.status, 'connected')))
        .orderBy(desc(compatInvites.connectedAt), desc(compatInvites.id))
        .limit(50);
      const names = await ownNames(userId, [
        ...sent.map((r) => (r.inviterUserId === userId ? r.inviterProfileId : null)),
        ...received.map((r) => (r.inviteeUserId === userId ? r.inviteeProfileId : null)),
      ]);
      return {
        sent: sent.map((r) => toDto(r, userId, names)),
        // 내가 나에게 보낸 초대(게스트 병합 등)는 보낸 쪽에만 둔다
        received: received.filter((r) => r.inviterUserId !== userId).map((r) => toDto(r, userId, names)),
      };
    },

    /**
     * 초대 링크로 보는 공개 정보 — 초대한 사람 이름·상태·기한만(계정·사주 정보는 없음).
     * 연결된 뒤에는 초대한 사람·받은 사람이 아니면 초대한 사람 이름도 보이지 않는다
     */
    async lookup(token: string, viewerId?: string): Promise<CompatInvitePublicDto> {
      const row = await byToken(token);
      if (!row) throw notFoundInvite();
      const status = compatInviteStatus(row);
      const mine = Boolean(viewerId) && row.inviterUserId === viewerId;
      const accepted = Boolean(viewerId) && status === 'connected' && row.inviteeUserId === viewerId;
      return {
        inviterLabel: status === 'pending' || mine || accepted ? row.inviterLabel : null,
        status,
        expiresAt: new Date(row.expiresAt).toISOString(),
        mine,
        acceptedInviteId: accepted ? row.id : null,
      };
    },

    /**
     * 초대 받기 — 받은 사람(게스트 가능)이 결과 공유에 동의하고 자기 사주로 연결한다(동의는 스키마가 확인한다).
     * 같은 링크를 여러 사람이 동시에 받아도 한 사람만 연결된다: 묶음 실행 시점에도 초대가 대기·같은 토큰·기한 전이어야 한다.
     * 이미 연결한 본인이 다시 부르면 같은 결과를 준다
     */
    async accept(userId: string, token: string, profileId: string, inviteeLabel: string | undefined): Promise<CompatInviteAcceptResultDto> {
      const tokenHash = hashToken(token);
      return atomic(db, async (u) => {
        const row = await byToken(token);
        if (!row) throw notFoundInvite();
        const status = compatInviteStatus(row);
        if (status === 'connected') {
          if (row.inviteeUserId === userId) return { inviteId: row.id };
          throw conflict('이미 다른 분이 연결한 초대예요. 링크를 보낸 분께 새 링크를 받아 주세요.', { reason: 'INVITE_ALREADY_ACCEPTED' });
        }
        if (status === 'revoked') throw conflict('공유가 끝난 초대예요.', { reason: 'INVITE_REVOKED' });
        if (status === 'expired') throw conflict('연결할 수 있는 기간이 지난 초대예요. 링크를 보낸 분께 새 링크를 받아 주세요.', { reason: 'INVITE_EXPIRED' });
        if (row.inviterUserId === userId) throw conflict('내가 보낸 초대예요. 궁합을 볼 상대에게 링크를 보내 주세요.', { reason: 'INVITE_OWN' });
        await profileService.getOwned(userId, profileId);
        const now = Date.now();
        u.expect(
          sql`exists (select 1 from ${compatInvites} where ${compatInvites.id} = ${row.id} and ${compatInvites.status} = 'pending' and ${compatInvites.tokenHash} = ${tokenHash} and ${compatInvites.expiresAt} > ${now})`,
        );
        u.write(
          db
            .update(compatInvites)
            .set({ status: 'connected', inviteeUserId: userId, inviteeProfileId: profileId, inviteeLabel: inviteeLabel || null, consentedAt: now, connectedAt: now, updatedAt: now })
            .where(and(eq(compatInvites.id, row.id), eq(compatInvites.status, 'pending'))),
        );
        return { inviteId: row.id };
      });
    },

    /**
     * 초대로 본 궁합 — 초대한 사람·받은 사람만, 연결된 동안만. 보는 사람이 a(나), 상대가 b.
     * 상대 이름은 상대가 적은 호칭(없으면 '상대'), 내 이름은 내 사주 이름. 무료 섹션만 주고 근거 줄(basis)은 뺀다(일간 글자가 들어 있다)
     */
    async result(userId: string, id: string): Promise<CompatInviteResultDto> {
      const [row] = await db.select().from(compatInvites).where(eq(compatInvites.id, id));
      const gone = () => notFound('볼 수 있는 궁합 결과가 없어요. 상대가 공유를 그만뒀거나 초대가 지워졌어요.');
      if (!row || (row.inviterUserId !== userId && row.inviteeUserId !== userId)) throw gone();
      if (row.status !== 'connected') throw gone();
      const inviterProfile = await profileOf(row.inviterUserId, row.inviterProfileId);
      const inviteeProfile = await profileOf(row.inviteeUserId, row.inviteeProfileId);
      if (!inviterProfile || !inviteeProfile) throw gone();
      const role = row.inviterUserId === userId ? 'inviter' : 'invitee';
      const [me, partner] = role === 'inviter' ? [inviterProfile, inviteeProfile] : [inviteeProfile, inviterProfile];
      const partnerName = (role === 'inviter' ? row.inviteeLabel : row.inviterLabel) || '상대';
      const meChart = profileService.chartOf(me);
      const partnerChart = profileService.chartOf(partner);
      const r = calculateCompatibility(meChart, partnerChart);
      const built = buildCompatibilitySections(meChart, partnerChart, r, { a: me.name, b: partnerName }, INVITE_VIEW);
      // 한 줄 평은 두 사람이 같은 글을 보게 초대한 사람 → 받은 사람 순서로 고른다
      const headline =
        role === 'inviter' ? built.headline : buildCompatibilitySections(partnerChart, meChart, calculateCompatibility(partnerChart, meChart), { a: partnerName, b: me.name }, INVITE_VIEW).headline;
      return {
        inviteId: row.id,
        role,
        a: { name: me.name },
        b: { name: partnerName },
        result: { score: r.score, grade: r.grade, categories: r.categories },
        gradeLabel: built.gradeLabel,
        headline,
        sections: built.sections.filter((s) => !s.locked).map(({ basis: _basis, unlockProductId: _p, toc: _t, ...s }) => s),
      };
    },

    /** 공유 그만두기(받은 사람) — 연결을 끊고 받은 사람 쪽 값(사용자·사주·이름)을 지운다. 초대한 사람에게서 결과가 사라진다 */
    async revoke(userId: string, id: string): Promise<void> {
      const now = Date.now();
      const done = await db
        .update(compatInvites)
        .set({ status: 'revoked', inviteeUserId: null, inviteeProfileId: null, inviteeLabel: null, consentedAt: null, updatedAt: now })
        .where(and(eq(compatInvites.id, id), eq(compatInvites.inviteeUserId, userId), eq(compatInvites.status, 'connected')))
        .returning({ id: compatInvites.id });
      if (done.length === 0) throw notFound('연결된 초대를 찾을 수 없어요.');
    },

    /** 초대 지우기(초대한 사람) — 행을 지운다. 연결돼 있었다면 받은 사람 쪽에서도 결과가 사라진다 */
    async remove(userId: string, id: string): Promise<void> {
      const done = await db
        .delete(compatInvites)
        .where(and(eq(compatInvites.id, id), eq(compatInvites.inviterUserId, userId)))
        .returning({ id: compatInvites.id });
      if (done.length === 0) throw notFound('초대를 찾을 수 없어요.');
    },
  };
}

export type CompatInviteService = ReturnType<typeof createCompatInviteService>;
