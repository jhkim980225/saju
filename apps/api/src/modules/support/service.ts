/**
 * 문의하기(docs/features/support.md) — 사용자가 문의를 남기고 내 문의 내역에서 답변을 본다. 관리자는 목록에서 골라 답하고 상태를 바꾼다.
 *
 * - 게스트 토큰도 받는다. 게스트로 남긴 문의는 그 기기의 게스트 계정에 있고, 로그인하면 회원 계정으로 옮겨진다(users.mergeGuestInto).
 * - 한 계정이 짧은 시간에 많이 남기지 못하게 1시간 INQUIRY_HOURLY_MAX 건, 24시간 INQUIRY_DAILY_MAX 건으로 막는다.
 *   개수 확인과 쓰기는 atomic() 한 묶음이라 동시에 여러 번 보내도 한도를 넘지 않는다.
 * - 운영 알림은 '새 문의 1건(유형)'만 보낸다. 본문·이메일·이름은 알림과 로그에 넣지 않는다.
 * - 답변을 쓰면, 연락받을 이메일이 있고 메일이 켜져 있을 때 "답변이 등록됐다"는 안내 메일을 보낸다.
 *   이메일을 잘못 적었을 수 있어 답변 내용은 메일에 넣지 않고, 서비스의 문의 내역에서 보게 한다.
 */
import { and, count, desc, eq, gt, like, or, sql, type SQL } from 'drizzle-orm';
import {
  ADMIN_PAGE_SIZE,
  ERROR_CODES,
  INQUIRY_DAILY_MAX,
  INQUIRY_HOURLY_MAX,
  INQUIRY_PREVIEW_LENGTH,
  type AdminInquiryDetailDto,
  type AdminInquiryListDto,
  type AdminInquiryListQuery,
  type AdminInquiryRowDto,
  type InquiryDto,
  type InquiryStatus,
  type InquirySummaryDto,
  type InquiryType,
  type OrderStatus,
} from '@saju/shared';
import type { AppConfig } from '../../config/env.js';
import { atomic } from '../../db/atomic.js';
import type { Db } from '../../db/client.js';
import { inquiries, orders, users, type Inquiry } from '../../db/schema.js';
import { background } from '../../lib/alert.js';
import { AppError, badRequest, notFound } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';
import type { AdminService } from '../admin/service.js';
import type { MailService } from '../mail/service.js';
import type { OpsService } from '../ops/service.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** 목록에 보일 본문 앞부분 — 줄바꿈은 빈칸으로 */
export const previewOf = (body: string) => {
  const flat = body.replace(/\s+/g, ' ').trim();
  const chars = [...flat];
  return chars.length > INQUIRY_PREVIEW_LENGTH ? `${chars.slice(0, INQUIRY_PREVIEW_LENGTH).join('')}…` : flat;
};

const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());

/** 답변 등록 안내 메일 — 답변 내용은 넣지 않는다(이메일을 잘못 적었을 수 있다) */
export function buildInquiryAnsweredMail(link: string, appName: string): { subject: string; text: string } {
  return {
    subject: `${appName} 문의에 답변을 등록했습니다`,
    text: [
      `안녕하세요, ${appName}입니다.`,
      '',
      '남겨 주신 문의에 답변을 등록했습니다. 답변은 서비스의 문의하기 화면에서 확인할 수 있습니다.',
      '',
      link,
      '',
      '문의를 남긴 계정(로그인하지 않고 남겼다면 문의를 남긴 기기)으로 들어가야 답변이 보입니다.',
      '이 메일은 발신 전용입니다. 본인이 문의하지 않았다면 이 메일은 무시해도 됩니다.',
    ].join('\n'),
  };
}

export interface SupportDeps {
  /** 테스트용 시계 */
  now?: () => number;
}

export function createSupportService(
  config: Pick<AppConfig, 'APP_NAME' | 'PUBLIC_WEB_URL'>,
  db: Db,
  ops: OpsService,
  mail: MailService,
  admin: AdminService,
  deps: SupportDeps = {},
) {
  const now = deps.now ?? Date.now;

  const orderSummary = async (userId: string, orderId: string | null) => {
    if (!orderId) return null;
    const [o] = await db
      .select({ id: orders.id, orderName: orders.orderName, amount: orders.amount, status: orders.status })
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, userId)));
    return o ? { ...o, status: o.status as OrderStatus } : null;
  };

  const summaryDto = (r: Pick<Inquiry, 'id' | 'type' | 'status' | 'body' | 'createdAt' | 'answeredAt'>): InquirySummaryDto => ({
    id: r.id,
    type: r.type as InquiryType,
    status: r.status as InquiryStatus,
    preview: previewOf(r.body),
    createdAt: iso(r.createdAt)!,
    answeredAt: iso(r.answeredAt),
  });

  const mineDto = async (r: Inquiry): Promise<InquiryDto> => ({
    ...summaryDto(r),
    body: r.body,
    answer: r.answer,
    contactEmail: r.contactEmail,
    order: await orderSummary(r.userId, r.orderId),
    updatedAt: iso(r.updatedAt)!,
  });

  // ── 관리자 ─────────────────────────────────────────────
  const adminColumns = {
    id: inquiries.id,
    userId: inquiries.userId,
    userEmail: users.email,
    userNickname: users.nickname,
    userProvider: users.provider,
    type: inquiries.type,
    status: inquiries.status,
    body: inquiries.body,
    orderId: inquiries.orderId,
    createdAt: inquiries.createdAt,
    answeredAt: inquiries.answeredAt,
    updatedAt: inquiries.updatedAt,
  };
  type AdminRow = Omit<AdminInquiryRowDto, 'type' | 'status' | 'preview' | 'hasOrder'> & { type: string; status: string; body: string; orderId: string | null };
  const adminRowDto = ({ body, orderId, ...r }: AdminRow): AdminInquiryRowDto => ({
    ...r,
    type: r.type as InquiryType,
    status: r.status as InquiryStatus,
    preview: previewOf(body),
    hasOrder: orderId !== null,
  });

  const adminDetail = async (id: string): Promise<AdminInquiryDetailDto> => {
    const [row] = await db
      .select({ ...adminColumns, answer: inquiries.answer, contactEmail: inquiries.contactEmail })
      .from(inquiries)
      .leftJoin(users, eq(users.id, inquiries.userId))
      .where(eq(inquiries.id, id));
    if (!row) throw notFound('문의를 찾을 수 없어요.');
    const { answer, contactEmail, ...rest } = row;
    return { ...adminRowDto(rest), body: row.body, answer, contactEmail, order: row.orderId ? await admin.orderById(row.orderId) : null };
  };

  /** 답변 등록 안내 메일 — 실패해도 답변 저장은 그대로다. 로그에는 주소·오류 원문(주소가 섞일 수 있다)을 남기지 않는다 */
  const notifyAnswered = (to: string) => {
    if (!mail.enabled) return;
    const link = `${config.PUBLIC_WEB_URL.replace(/\/+$/, '')}/support`;
    background(
      mail.send({ to, ...buildInquiryAnsweredMail(link, config.APP_NAME) }).catch(() => {
        console.warn('[support] 답변 안내 메일을 보내지 못했어요');
      }),
    );
  };

  return {
    /** 문의 남기기 — 게스트도 된다. 관련 주문은 내 주문만 고를 수 있다 */
    async create(userId: string, input: { type: InquiryType; body: string; contactEmail?: string; orderId?: string }): Promise<InquiryDto> {
      if (input.orderId && !(await orderSummary(userId, input.orderId))) throw notFound('고른 결제 내역을 찾을 수 없어요.');
      const t = now();
      const id = newId();
      const recent = (since: number) => sql`(select count(*) from ${inquiries} where ${inquiries.userId} = ${userId} and ${inquiries.createdAt} > ${since})`;
      await atomic(db, async (u) => {
        const [user] = await db.select({ deletedAt: users.deletedAt }).from(users).where(eq(users.id, userId));
        if (!user || user.deletedAt) throw notFound('사용자를 찾을 수 없어요.');
        const [c] = await db
          .select({ day: count(), hour: sql<number>`coalesce(sum(case when ${inquiries.createdAt} > ${t - HOUR} then 1 else 0 end), 0)`.mapWith(Number) })
          .from(inquiries)
          .where(and(eq(inquiries.userId, userId), gt(inquiries.createdAt, t - DAY)));
        if ((c?.hour ?? 0) >= INQUIRY_HOURLY_MAX) throw new AppError(429, ERROR_CODES.RATE_LIMITED, `문의는 1시간에 ${INQUIRY_HOURLY_MAX}건까지 남길 수 있어요. 잠시 뒤 다시 남겨 주세요.`);
        if ((c?.day ?? 0) >= INQUIRY_DAILY_MAX) throw new AppError(429, ERROR_CODES.RATE_LIMITED, `문의는 하루에 ${INQUIRY_DAILY_MAX}건까지 남길 수 있어요. 내일 다시 남겨 주세요.`);
        // 판단한 뒤 다른 요청이 문의를 더 넣었으면 묶음을 취소하고 다시 센다
        u.expect(sql`${recent(t - HOUR)} < ${INQUIRY_HOURLY_MAX} and ${recent(t - DAY)} < ${INQUIRY_DAILY_MAX}`);
        u.write(
          db.insert(inquiries).values({
            id,
            userId,
            type: input.type,
            body: input.body,
            contactEmail: input.contactEmail ?? null,
            orderId: input.orderId ?? null,
            status: 'open',
            createdAt: t,
            updatedAt: t,
          }),
        );
      });
      ops.inquiry(input.type);
      const [row] = await db.select().from(inquiries).where(eq(inquiries.id, id));
      return mineDto(row!);
    },

    /** 내 문의 내역 — 최근 100건 */
    async listMine(userId: string): Promise<InquirySummaryDto[]> {
      const rows = await db
        .select({ id: inquiries.id, type: inquiries.type, status: inquiries.status, body: inquiries.body, createdAt: inquiries.createdAt, answeredAt: inquiries.answeredAt })
        .from(inquiries)
        .where(eq(inquiries.userId, userId))
        .orderBy(desc(inquiries.createdAt), desc(inquiries.id))
        .limit(100);
      return rows.map(summaryDto);
    },

    /** 내 문의 하나 — 남의 문의는 404 */
    async getMine(userId: string, id: string): Promise<InquiryDto> {
      const [row] = await db
        .select()
        .from(inquiries)
        .where(and(eq(inquiries.id, id), eq(inquiries.userId, userId)));
      if (!row) throw notFound('문의를 찾을 수 없어요.');
      return mineDto(row);
    },

    /** 관리자 목록 — 유형·상태로 거르고 회원 ID(앞부분)·회원 이메일·연락받을 이메일로 찾는다 */
    async adminList({ type, status, q, page }: AdminInquiryListQuery): Promise<AdminInquiryListDto> {
      const filters: (SQL | undefined)[] = [];
      if (type !== 'all') filters.push(eq(inquiries.type, type));
      if (status !== 'all') filters.push(eq(inquiries.status, status));
      if (q) filters.push(or(like(inquiries.userId, `${q}%`), like(users.email, `%${q}%`), like(inquiries.contactEmail, `%${q}%`)));
      const where = and(...filters);
      const [rows, [total], [open]] = await Promise.all([
        db
          .select(adminColumns)
          .from(inquiries)
          .leftJoin(users, eq(users.id, inquiries.userId))
          .where(where)
          .orderBy(desc(inquiries.createdAt), desc(inquiries.id))
          .limit(ADMIN_PAGE_SIZE)
          .offset((page - 1) * ADMIN_PAGE_SIZE),
        db.select({ n: count() }).from(inquiries).leftJoin(users, eq(users.id, inquiries.userId)).where(where),
        db.select({ n: count() }).from(inquiries).where(eq(inquiries.status, 'open')),
      ]);
      return { items: rows.map(adminRowDto), total: total?.n ?? 0, page, pageSize: ADMIN_PAGE_SIZE, openCount: open?.n ?? 0 };
    },

    adminDetail,

    /**
     * 답변 쓰기·상태 바꾸기. 답변을 쓰면 답변 시각을 새로 적고, 상태를 따로 고르지 않았으면 답변 완료가 된다.
     * 답변이 없는 문의를 답변 완료로 바꿀 수는 없다. 답변 내용이 바뀌었을 때만 안내 메일을 보낸다
     */
    async adminUpdate(id: string, input: { answer?: string; status?: InquiryStatus }): Promise<AdminInquiryDetailDto> {
      const [row] = await db.select().from(inquiries).where(eq(inquiries.id, id));
      if (!row) throw notFound('문의를 찾을 수 없어요.');
      const t = now();
      const answer = input.answer ?? row.answer;
      const status = input.status ?? (input.answer !== undefined ? 'answered' : row.status);
      if (status === 'answered' && !answer) throw badRequest('답변을 먼저 써 주세요.');
      const answerChanged = input.answer !== undefined && input.answer !== row.answer;
      await db
        .update(inquiries)
        .set({ status, updatedAt: t, ...(answerChanged ? { answer: input.answer, answeredAt: t } : {}) })
        .where(eq(inquiries.id, id));
      if (answerChanged && row.contactEmail) notifyAnswered(row.contactEmail);
      return adminDetail(id);
    },
  };
}

export type SupportService = ReturnType<typeof createSupportService>;
