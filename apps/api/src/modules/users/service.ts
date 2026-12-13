import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { SOCIAL_PROVIDER_LABEL, type LoginMethodsDto, type SocialProvider, type UserDto } from '@saju/shared';
import type { AppConfig } from '../../config/env.js';
import { atomic, type Unit } from '../../db/atomic.js';
import { isUniqueViolation, type Db } from '../../db/client.js';
import { attendance, chatMessages, dailyFreeChats, compatInvites, creditLedger, entitlements, inquiries, passwordResets, profiles, pushTokens, refreshTokens, reports, tarotReadings, userIdentities, users, webhookEvents, type User } from '../../db/schema.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { userEventsWhere } from '../../lib/requestClaim.js';
import { newId } from '../../lib/ids.js';
import { balanceNow } from '../commerce/service.js';
import type { OpsService } from '../ops/service.js';

const GUEST_NAMES = ['별빛', '새벽', '달무리', '은하', '노을', '바람', '구름', '햇살'];

export function createUserService(config: AppConfig, db: Db, ops?: Pick<OpsService, 'signup'>) {
  const get = async (id: string): Promise<User> => {
    const [u] = await db.select().from(users).where(eq(users.id, id));
    if (!u || u.deletedAt) throw notFound('사용자를 찾을 수 없어요.');
    return u;
  };

  const toDto = (u: User): UserDto => {
    const premium = u.premiumUntil !== null && u.premiumUntil > Date.now();
    // 관리자는 모든 유료 콘텐츠가 열려 있으므로(commerce.isPremium) 화면에도 전체 이용으로 알린다. 기간은 없다
    return {
      id: u.id,
      email: u.email,
      nickname: u.nickname,
      provider: u.provider as UserDto['provider'],
      role: u.role === 'admin' ? 'admin' : 'user',
      credits: u.credits,
      marketingConsent: u.marketingConsent,
      pushEnabled: u.pushEnabled,
      isPremium: premium || u.role === 'admin',
      premiumUntil: premium ? new Date(u.premiumUntil!).toISOString() : null,
      createdAt: new Date(u.createdAt).toISOString(),
    };
  };

  const grantSignupBonus = async (userId: string) => {
    if (config.SIGNUP_BONUS_CREDITS <= 0) return;
    const bonus = config.SIGNUP_BONUS_CREDITS;
    // 누적은 SQL 로, 원장의 잔액은 같은 묶음 안에서 갱신 직후 값을 읽어 적는다
    await db.batch([
      db
        .update(users)
        .set({ credits: sql`${users.credits} + ${bonus}` })
        .where(eq(users.id, userId)),
      db.insert(creditLedger).values({ id: newId(), userId, delta: bonus, reason: 'bonus', memo: '가입 축하 크레딧', balanceAfter: balanceNow(userId) }),
    ]);
  };

  const emailTakenError = () => conflict('이미 가입된 이메일이에요.');

  /**
   * 게스트 행을 회원으로 바꾼다 — 아직 게스트일 때만(실행 시점 확인). 바꿨으면 true.
   * 가입 버튼을 두 번 누르는 등 같은 게스트의 전환 요청이 겹쳐도 전환과 가입 보너스는 한 번이다
   */
  const convertGuest = async (guestId: string, patch: Partial<typeof users.$inferInsert>) =>
    (
      await db
        .update(users)
        .set({ ...patch, registeredAt: Date.now(), updatedAt: Date.now() })
        .where(and(eq(users.id, guestId), eq(users.provider, 'guest'), isNull(users.deletedAt)))
        .returning({ id: users.id })
    ).length === 1;

  /** 소셜 계정(제공자 + 제공자 사용자 ID)으로 이미 있는 회원 — 처음 가입한 방법(users)과 나중에 연결한 방법(user_identities)을 모두 본다 */
  const findSocial = async (provider: string, providerUserId: string) => {
    const [u] = await db.select().from(users).where(and(eq(users.provider, provider), eq(users.providerUserId, providerUserId)));
    if (u && !u.deletedAt) return u;
    const [link] = await db
      .select({ user: users })
      .from(userIdentities)
      .innerJoin(users, eq(users.id, userIdentities.userId))
      .where(and(eq(userIdentities.provider, provider), eq(userIdentities.providerUserId, providerUserId), isNull(users.deletedAt)));
    return link?.user;
  };

  /** 로그인 방법 이름 — 안내 문구용 */
  const methodLabel = (provider: string) => (provider === 'email' ? '이메일' : (SOCIAL_PROVIDER_LABEL[provider as SocialProvider] ?? provider));

  /**
   * 소셜 로그인으로 받은 이메일이 이미 다른 방법으로 가입한 회원의 것이면 새 계정을 만들지 않고 막는다.
   * 같은 사람의 계정이 로그인 방법마다 갈라지면 산 콘텐츠가 다른 계정에 남아 보이지 않기 때문이다.
   * 자동으로 합치지는 않는다(남이 내 이메일을 적은 소셜 계정으로 들어오는 것을 막는다) — 기존 방법으로 로그인한 뒤 마이에서 연결하게 안내한다
   */
  const assertEmailFree = async (email: string | null, provider: string) => {
    if (!email) return;
    const [owner] = await db.select({ provider: users.provider }).from(users).where(and(eq(users.email, email), isNull(users.deletedAt)));
    if (!owner) return;
    const existing = methodLabel(owner.provider);
    // 이메일·카카오·네이버·구글·Apple 은 모두 '로'가 붙는다
    throw conflict(`이 이메일은 이미 ${existing}로 가입돼 있어요. ${existing}로 로그인한 뒤 마이 > 설정 > 로그인 방법에서 ${methodLabel(provider)} 연결을 눌러 주세요.`, {
      reason: 'EMAIL_REGISTERED',
      provider: owner.provider,
    });
  };

  /**
   * 이미 있는 소셜 회원의 비어 있는 이메일을 제공자가 확인한 이메일로 채운다 — 카카오가 이메일 제공을 나중에 켠 경우처럼.
   * 다른 계정(살아 있는 회원)이 그 이메일을 쓰면 채우지 않고 넘어간다: 계정을 합치지 않으며, 로그인도 막지 않는다.
   * 확인과 저장 사이에 다른 가입이 끼어들면 이메일 유니크 위반이 나므로 그때도 넘어간다. 채웠으면 true
   */
  const fillEmail = async (userId: string, email: string): Promise<boolean> => {
    const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (owner) return false;
    try {
      const done = await db
        .update(users)
        .set({ email, updatedAt: Date.now() })
        .where(and(eq(users.id, userId), isNull(users.email), isNull(users.deletedAt)))
        .returning({ id: users.id });
      return done.length === 1;
    } catch (e) {
      if (isUniqueViolation(e)) return false;
      throw e;
    }
  };

  return {
    get,
    toDto,
    async isActive(id: string): Promise<boolean> {
      const [u] = await db.select({ deletedAt: users.deletedAt }).from(users).where(eq(users.id, id));
      return Boolean(u && !u.deletedAt);
    },
    async findByEmail(email: string): Promise<User | undefined> {
      const [u] = await db.select().from(users).where(and(eq(users.email, email.toLowerCase()), isNull(users.deletedAt)));
      return u;
    },
    /**
     * 게스트 시작 — 같은 기기 ID 의 게스트가 있으면 그 계정을 돌려준다.
     * 같은 기기의 첫 요청 두 개가 동시에 와도 부분 유니크 인덱스(users_guest_device_uq: 살아 있는 게스트의 device_id)가
     * 나중 저장을 건너뛰게 하므로, 저장하지 못했으면 먼저 만든 게스트를 돌려준다
     */
    async createGuest(deviceId?: string): Promise<User> {
      const sameDevice = (id: string) =>
        db
          .select()
          .from(users)
          .where(and(eq(users.deviceId, id), eq(users.provider, 'guest'), isNull(users.deletedAt)))
          .orderBy(asc(users.id));
      if (deviceId) {
        const [existing] = await sameDevice(deviceId);
        if (existing) return existing;
      }
      const id = newId();
      const nickname = `${GUEST_NAMES[Math.floor(Math.random() * GUEST_NAMES.length)]}${Math.floor(1000 + Math.random() * 9000)}`;
      const inserted = await db.insert(users).values({ id, nickname, provider: 'guest', deviceId: deviceId ?? null }).onConflictDoNothing().returning({ id: users.id });
      if (inserted.length === 0 && deviceId) {
        const [first] = await sameDevice(deviceId);
        if (first) return first;
      }
      return get(id);
    },
    /**
     * 이메일 가입. guestUserId 가 있으면 게스트 계정을 정회원으로 전환(데이터 유지).
     * claimVerification 이 있으면(메일이 켜져 이메일 인증을 거친 가입) 인증 토큰 소비와 사용자 생성·전환을 한 묶음(atomic)으로 실행해,
     * 같은 토큰으로 동시에 가입해도 한 번만 성공하고 email_verified_at 을 기록한다
     */
    async createEmailUser(input: {
      email: string;
      passwordHash: string;
      nickname?: string;
      marketingConsent?: boolean;
      guestUserId?: string;
      claimVerification?: (u: Unit) => Promise<void>;
    }): Promise<User> {
      const email = input.email.toLowerCase();
      const isTaken = async () => (await db.select({ id: users.id }).from(users).where(eq(users.email, email))).length > 0;
      if (await isTaken()) throw emailTakenError();
      const claim = input.claimVerification;
      if (claim) {
        try {
          const { id, converted } = await atomic(db, async (u) => {
            // 다시 실행될 때(다른 요청이 먼저 썼을 때) 같은 이메일로 이미 가입됐으면 409 로 알린다
            if (await isTaken()) throw emailTakenError();
            await claim(u);
            const t = Date.now();
            const profile = { email, passwordHash: input.passwordHash, provider: 'email', marketingConsent: input.marketingConsent ?? false, emailVerifiedAt: t, registeredAt: t, updatedAt: t };
            if (input.guestUserId) {
              const [guest] = await db.select().from(users).where(eq(users.id, input.guestUserId));
              if (guest && guest.provider === 'guest' && !guest.deletedAt) {
                // 게스트 전환은 한 번만 — 실행 시점에도 아직 게스트여야 한다
                u.expect(sql`exists (select 1 from ${users} where ${users.id} = ${guest.id} and ${users.provider} = 'guest' and ${users.deletedAt} is null)`);
                u.write(db.update(users).set({ ...profile, nickname: input.nickname ?? guest.nickname }).where(eq(users.id, guest.id)));
                return { id: guest.id, converted: true };
              }
            }
            const id = newId();
            u.write(db.insert(users).values({ id, ...profile, nickname: input.nickname ?? email.split('@')[0]!.slice(0, 20) }));
            return { id, converted: false };
          });
          await grantSignupBonus(id);
          ops?.signup({ provider: 'email', converted });
          return get(id);
        } catch (e) {
          // 같은 이메일로 다른 인증 토큰을 들고 동시에 가입한 경우 — 유니크 위반으로 묶음 전체(토큰 소비 포함)가 취소된다
          if (isUniqueViolation(e)) throw emailTakenError();
          throw e;
        }
      }
      try {
        if (input.guestUserId) {
          const [guest] = await db.select().from(users).where(eq(users.id, input.guestUserId));
          if (guest && guest.provider === 'guest' && !guest.deletedAt) {
            if (await convertGuest(guest.id, { email, passwordHash: input.passwordHash, provider: 'email', nickname: input.nickname ?? guest.nickname, marketingConsent: input.marketingConsent ?? false })) {
              await grantSignupBonus(guest.id);
              ops?.signup({ provider: 'email', converted: true });
              return get(guest.id);
            }
            // 다른 요청이 먼저 전환했다 — 같은 이메일이면 같은 가입이 두 번 들어온 것(두 번 누름)이라 409 로 알린다
            const [after] = await db.select({ email: users.email }).from(users).where(eq(users.id, guest.id));
            if (after?.email === email) throw emailTakenError();
          }
        }
        const id = newId();
        await db.insert(users).values({ id, email, passwordHash: input.passwordHash, nickname: input.nickname ?? email.split('@')[0]!.slice(0, 20), provider: 'email', marketingConsent: input.marketingConsent ?? false, registeredAt: Date.now() });
        await grantSignupBonus(id);
        ops?.signup({ provider: 'email', converted: false });
        return get(id);
      } catch (e) {
        // 같은 이메일로 동시에 가입한 경우 — 확인과 저장 사이에 다른 요청이 먼저 들어갔다
        if (isUniqueViolation(e)) throw emailTakenError();
        throw e;
      }
    },
    /** 소셜 로그인 사용자 찾기/생성 (게스트 전환 지원) */
    async upsertSocialUser(input: { provider: string; providerUserId: string; email: string | null; nickname: string | null; refreshToken?: string | null; guestUserId?: string }): Promise<{ user: User; created: boolean }> {
      const email = input.email?.toLowerCase() ?? null;
      const found = await findSocial(input.provider, input.providerUserId);
      if (found) {
        if (input.refreshToken) await db.update(users).set({ providerRefreshToken: input.refreshToken }).where(eq(users.id, found.id));
        const filled = email && !found.email ? await fillEmail(found.id, email) : false;
        return { user: filled ? await get(found.id) : found, created: false };
      }
      // 같은 이메일로 가입한 회원이 있으면 새 계정을 만들지 않고 그 방법으로 로그인하게 안내한다(assertEmailFree).
      // 탈퇴한 회원 행은 이메일을 비우므로 걸리지 않는다. 확인 뒤 겹쳐 들어온 가입이 있으면 이메일만 비우고 만든다(유니크 충돌 방지)
      await assertEmailFree(email, input.provider);
      const emailTaken = email ? (await db.select({ id: users.id }).from(users).where(eq(users.email, email))).length > 0 : false;
      const nickname = (input.nickname ?? email?.split('@')[0] ?? '사용자').slice(0, 20);
      if (input.guestUserId) {
        const [guest] = await db.select().from(users).where(eq(users.id, input.guestUserId));
        if (guest && guest.provider === 'guest' && !guest.deletedAt) {
          try {
            if (await convertGuest(guest.id, { provider: input.provider, providerUserId: input.providerUserId, providerRefreshToken: input.refreshToken ?? null, email: emailTaken ? null : email, nickname })) {
              await grantSignupBonus(guest.id);
              ops?.signup({ provider: input.provider, converted: true });
              return { user: await get(guest.id), created: true };
            }
          } catch (e) {
            if (!isUniqueViolation(e)) throw e;
          }
          // 같은 소셜 계정의 로그인이 겹쳐 다른 요청이 먼저 전환(또는 생성)했다 — 그 계정으로 로그인한다
          const again = await findSocial(input.provider, input.providerUserId);
          if (again) return { user: again, created: false };
        }
      }
      const id = newId();
      try {
        await db.insert(users).values({ id, provider: input.provider, providerUserId: input.providerUserId, providerRefreshToken: input.refreshToken ?? null, email: emailTaken ? null : email, nickname, registeredAt: Date.now() });
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
        // 같은 소셜 계정의 첫 로그인이 동시에 두 번 들어왔다 — 먼저 만든 계정으로 로그인한다(보너스도 그쪽에서 한 번)
        const again = await findSocial(input.provider, input.providerUserId);
        if (again) return { user: again, created: false };
        throw e;
      }
      await grantSignupBonus(id);
      ops?.signup({ provider: input.provider, converted: false });
      return { user: await get(id), created: true };
    },
    /** 로그인 방법 목록 — 가입한 방법 + 연결한 소셜 로그인 */
    async loginMethods(userId: string): Promise<LoginMethodsDto> {
      const u = await get(userId);
      const links = await db.select().from(userIdentities).where(eq(userIdentities.userId, userId)).orderBy(asc(userIdentities.createdAt));
      const methods: LoginMethodsDto['methods'] = [];
      if (u.provider === 'email' || u.provider in SOCIAL_PROVIDER_LABEL) methods.push({ provider: u.provider as 'email' | SocialProvider, primary: true, linkedAt: null });
      for (const l of links) methods.push({ provider: l.provider as SocialProvider, primary: false, linkedAt: new Date(l.createdAt).toISOString() });
      return { methods };
    },
    /**
     * 로그인한 회원에게 소셜 로그인을 하나 더 연결한다 — 그다음부터 그 소셜 로그인으로 들어와도 이 계정이 열린다.
     * 본인이 로그인한 상태에서 그 소셜 계정의 동의까지 마쳐야 하므로 안전하다. 다른 회원이 쓰는 소셜 계정은 연결하지 않는다
     */
    async linkIdentity(userId: string, input: { provider: SocialProvider; providerUserId: string; refreshToken?: string | null }): Promise<LoginMethodsDto> {
      const me = await get(userId);
      if (me.provider === 'guest' || me.provider === 'toss') throw badRequest('로그인한 회원만 로그인 방법을 연결할 수 있어요.');
      const label = methodLabel(input.provider);
      const owner = await findSocial(input.provider, input.providerUserId);
      if (owner && owner.id !== userId) {
        throw conflict(`이 ${label} 계정은 다른 달달사주 계정에서 쓰고 있어요. 그 계정으로 로그인해 확인해 주세요.`, { reason: 'IDENTITY_IN_USE', provider: input.provider });
      }
      if (!owner) {
        if (me.provider === input.provider) throw conflict(`이미 다른 ${label} 계정으로 가입했어요.`);
        const [mine] = await db.select({ id: userIdentities.id }).from(userIdentities).where(and(eq(userIdentities.userId, userId), eq(userIdentities.provider, input.provider)));
        if (mine) throw conflict(`이미 다른 ${label} 계정을 연결했어요. 연결을 해제한 뒤 다시 연결해 주세요.`);
        try {
          await db.insert(userIdentities).values({ id: newId(), userId, provider: input.provider, providerUserId: input.providerUserId, providerRefreshToken: input.refreshToken ?? null });
        } catch (e) {
          if (!isUniqueViolation(e)) throw e;
          // 같은 연결이 겹쳐 들어왔거나 그사이 다른 회원이 그 소셜 계정으로 가입했다 — 다시 확인한다
          const again = await findSocial(input.provider, input.providerUserId);
          if (again?.id !== userId) throw conflict(`이 ${label} 계정은 다른 달달사주 계정에서 쓰고 있어요. 그 계정으로 로그인해 확인해 주세요.`, { reason: 'IDENTITY_IN_USE', provider: input.provider });
        }
      }
      return this.loginMethods(userId);
    },
    /** 연결한 소셜 로그인 해제 — 처음 가입한 방법은 해제할 수 없다 */
    async unlinkIdentity(userId: string, provider: SocialProvider): Promise<LoginMethodsDto> {
      const removed = await db.delete(userIdentities).where(and(eq(userIdentities.userId, userId), eq(userIdentities.provider, provider))).returning({ id: userIdentities.id });
      if (removed.length === 0) {
        const me = await get(userId);
        if (me.provider === provider) throw badRequest('처음 가입한 로그인 방법은 해제할 수 없어요.');
        throw notFound('연결한 로그인 방법이 아니에요.');
      }
      return this.loginMethods(userId);
    },
    /** 연결한 소셜 로그인의 철회용 토큰(Apple) — 탈퇴 때 함께 철회한다 */
    async linkedRefreshTokens(userId: string): Promise<{ provider: string; token: string }[]> {
      const rows = await db.select({ provider: userIdentities.provider, token: userIdentities.providerRefreshToken }).from(userIdentities).where(eq(userIdentities.userId, userId));
      return rows.filter((r): r is { provider: string; token: string } => Boolean(r.token));
    },
    /**
     * 게스트 데이터(프로필·리포트·상담·타로 기록)를 기존 회원 계정으로 옮기고 게스트를 정리한다.
     * 게스트로 사주를 저장한 뒤 "이미 있는 계정"으로 로그인한 경우의 유실을 막는다.
     * 게스트는 결제할 수 없어서(commerce: LOGIN_REQUIRED) 주문·열람 권한·유상 질문권은 옮길 것이 없다.
     * 궁합 초대(보낸 초대·받아 연결한 초대)도 회원으로 옮긴다(docs/features/compatibility.md).
     * 출석 기록도 옮긴다(회원이 같은 날 출석했으면 회원 것을 남긴다, docs/features/attendance.md).
     * 게스트로 남긴 문의도 옮겨서 로그인한 계정의 문의 내역에서 답변을 볼 수 있게 한다(docs/features/support.md).
     * 무상 질문권(앱 보상형 광고 등)이 남아 있으면 회원 계정으로 넘기고 두 원장에 이동을 적는다.
     * 타로 기록은 (사용자, 날짜, 질문) 유니크라 회원이 같은 날 같은 질문을 이미 뽑았으면 그 한 건은 회원 것을 남긴다(OR IGNORE).
     */
    async mergeGuestInto(guestUserId: string | undefined, userId: string): Promise<number> {
      if (!guestUserId || guestUserId === userId) return 0;
      // 같은 게스트로 로그인이 겹쳐도(두 번 누름·두 탭) 옮기기는 한 번 — 게스트가 실행 시점에도 그대로(삭제 전, 질문권 그대로)여야 한다
      return atomic(db, async (u) => {
        const [guest] = await db.select().from(users).where(eq(users.id, guestUserId));
        if (!guest || guest.provider !== 'guest' || guest.deletedAt) return 0;
        u.expect(
          sql`exists (select 1 from ${users} where ${users.id} = ${guestUserId} and ${users.provider} = 'guest' and ${users.deletedAt} is null and ${users.credits} = ${guest.credits} and ${users.paidCredits} = ${guest.paidCredits})`,
        );
        const freeCredits = Math.max(0, guest.credits - guest.paidCredits);
        if (freeCredits > 0) {
          u.write(db.update(users).set({ credits: sql`${users.credits} - ${freeCredits}` }).where(eq(users.id, guestUserId)));
          u.write(db.insert(creditLedger).values({ id: newId(), userId: guestUserId, delta: -freeCredits, reason: 'admin', memo: '로그인한 회원 계정으로 이동', balanceAfter: balanceNow(guestUserId) }));
          u.write(db.update(users).set({ credits: sql`${users.credits} + ${freeCredits}` }).where(eq(users.id, userId)));
          u.write(db.insert(creditLedger).values({ id: newId(), userId, delta: freeCredits, reason: 'admin', memo: '게스트로 받은 질문권 이동', balanceAfter: balanceNow(userId) }));
        }
        const moved = (await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.userId, guestUserId))).length;
        u.write(db.update(profiles).set({ userId, isPrimary: false, updatedAt: Date.now() }).where(eq(profiles.userId, guestUserId)));
        u.write(db.update(reports).set({ userId }).where(eq(reports.userId, guestUserId)));
        u.write(db.update(chatMessages).set({ userId }).where(eq(chatMessages.userId, guestUserId)));
        // 회원이 같은 날 같은 질문을 이미 뽑은 게스트 리딩은 지우고(유니크 충돌), 나머지를 옮긴다.
        // (D1 의 batch 는 db.run(sql) 문을 받지 못해 'update or ignore' 대신 쿼리 빌더 두 문장으로 쓴다)
        u.write(
          db
            .delete(tarotReadings)
            .where(
              and(
                eq(tarotReadings.userId, guestUserId),
                sql`exists (select 1 from ${tarotReadings} as m where m.user_id = ${userId} and m.date_key = ${tarotReadings.dateKey} and m.question_key = ${tarotReadings.questionKey})`,
              ),
            ),
        );
        u.write(db.update(tarotReadings).set({ userId }).where(eq(tarotReadings.userId, guestUserId)));
        // 궁합 초대 — 게스트로 보낸 초대와 게스트로 받아 연결한 초대를 회원으로 옮긴다(사주도 함께 옮겨지므로 프로필 ID 는 그대로)
        u.write(db.update(compatInvites).set({ inviterUserId: userId, updatedAt: Date.now() }).where(eq(compatInvites.inviterUserId, guestUserId)));
        u.write(db.update(compatInvites).set({ inviteeUserId: userId, updatedAt: Date.now() }).where(eq(compatInvites.inviteeUserId, guestUserId)));
        // 출석 기록 — (사용자, 날짜) 유니크라 회원이 같은 날 출석한 게스트 행은 지우고(회원 것을 남긴다) 나머지를 옮긴다.
        // 게스트로 받은 출석 보상 질문권은 위의 무상 질문권 이동으로 넘어가고, 그 지급 원장은 게스트 쪽에 남는다
        u.write(
          db
            .delete(attendance)
            .where(and(eq(attendance.userId, guestUserId), sql`exists (select 1 from ${attendance} as m where m.user_id = ${userId} and m.date = ${attendance.date})`)),
        );
        u.write(db.update(attendance).set({ userId }).where(eq(attendance.userId, guestUserId)));
        // 문의 — 게스트로 남긴 문의를 회원 계정의 문의 내역으로 옮긴다(게스트는 결제하지 않으므로 이어 붙인 주문은 없다)
        u.write(db.update(inquiries).set({ userId }).where(eq(inquiries.userId, guestUserId)));
        u.write(db.delete(refreshTokens).where(eq(refreshTokens.userId, guestUserId)));
        u.write(db.update(users).set({ deviceId: null, deletedAt: Date.now(), nickname: '병합된 게스트', updatedAt: Date.now() }).where(eq(users.id, guestUserId)));
        return moved;
      });
    },
    async update(id: string, patch: { nickname?: string; marketingConsent?: boolean; pushEnabled?: boolean }): Promise<User> {
      await db.update(users).set({ ...patch, updatedAt: Date.now() }).where(eq(users.id, id));
      return get(id);
    },
    /**
     * 회원 탈퇴 — 개인정보(프로필·리포트·상담·타로 기록·문의·열람 권한·토큰)는 즉시 삭제하고, 주문/결제 기록과
     * 질문권 원장은 전자상거래법상 보존 의무(5년)를 위해 익명화된 사용자 행에 남긴다.
     */
    async deleteAccount(id: string) {
      await db.batch([
        db.delete(profiles).where(eq(profiles.userId, id)),
        db.delete(reports).where(eq(reports.userId, id)),
        db.delete(chatMessages).where(eq(chatMessages.userId, id)),
        // 타로 기록에는 사용자가 쓴 질문 글이 들어 있다
        db.delete(tarotReadings).where(eq(tarotReadings.userId, id)),
        db.delete(entitlements).where(eq(entitlements.userId, id)),
        db.delete(passwordResets).where(eq(passwordResets.userId, id)),
        db.delete(refreshTokens).where(eq(refreshTokens.userId, id)),
        // 연결한 소셜 로그인 — 남겨 두면 탈퇴한 뒤에도 그 소셜 계정으로 새로 가입할 수 없다
        db.delete(userIdentities).where(eq(userIdentities.userId, id)),
        db.delete(pushTokens).where(eq(pushTokens.userId, id)),
        db.delete(attendance).where(eq(attendance.userId, id)),
        db.delete(dailyFreeChats).where(eq(dailyFreeChats.userId, id)),
        // 문의(본문·연락받을 이메일) — 환불 요청 내역은 주문 기록(요청 시각·사유)에 남는다
        db.delete(inquiries).where(eq(inquiries.userId, id)),
        // 요청 ID 선점 기록(꿈풀이 결과·프로필 이름이 담긴다)과 토스 날짜 열기 기록 — lib/requestClaim.ts
        db.delete(webhookEvents).where(userEventsWhere(id)),
        // 궁합 초대 — 보낸 초대는 지우고(받은 사람 쪽 결과도 사라진다), 받아 연결한 초대는 공유를 그만둔 것으로 바꾼다
        db.delete(compatInvites).where(eq(compatInvites.inviterUserId, id)),
        db
          .update(compatInvites)
          .set({ status: 'revoked', inviteeUserId: null, inviteeProfileId: null, inviteeLabel: null, consentedAt: null, updatedAt: Date.now() })
          .where(eq(compatInvites.inviteeUserId, id)),
        db
          .update(users)
          .set({ email: null, passwordHash: null, providerUserId: null, providerRefreshToken: null, deviceId: null, nickname: '탈퇴한 사용자', deletedAt: Date.now(), updatedAt: Date.now() })
          .where(eq(users.id, id)),
      ]);
    },
  };
}

export type UserService = ReturnType<typeof createUserService>;
