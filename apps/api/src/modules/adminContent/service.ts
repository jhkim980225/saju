/**
 * 관리자 콘텐츠 점검 — 판매 중인 상품과 그로블 결제창 연결, 마감이 있는 일(웹 /admin/content).
 * 그림 준비 상태는 그림 파일이 웹 번들에만 있어 웹이 직접 계산한다.
 * 결제창 링크 주소는 응답·로그에 넣지 않고 연결 여부만 돌려준다.
 */
import { ADMIN_DEADLINE_SOON_DAYS, type AdminContentDeadlineDto, type AdminContentDto, type AdminContentProductDto } from '@saju/shared';
import type { AppConfig } from '../../config/env.js';
import { CATALOG, type CatalogItem } from '../commerce/catalog.js';
import { parseGrobleProductLinks } from '../commerce/providers/groble.js';

const DAY_MS = 86_400_000;
const KST_OFFSET_MS = 9 * 3_600_000;

/** 시각 → KST 날짜(YYYY-MM-DD) */
export const kstDate = (t: number) => new Date(t + KST_OFFSET_MS).toISOString().slice(0, 10);

/** 오늘(KST 날짜)부터 기한(YYYY-MM-DD)까지 남은 날 수 — 기한 날이면 0, 지났으면 음수 */
export const daysBetween = (today: string, due: string) => Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS);

interface Deadline {
  id: string;
  title: string;
  /** 기한(KST 날짜). 날짜가 없는 일이면 null 이고 dueLabel 을 보인다 */
  dueDate: string | null;
  dueLabel?: string;
  source: string;
  /** 완료 판정 — 없으면 늘 남은 일 */
  done?: (catalog: CatalogItem[]) => boolean;
  note?: (catalog: CatalogItem[]) => string | null;
}

/**
 * 마감이 있는 일 — 저장소 문서(CLAUDE.md, docs/LAUNCH_TODO.md, docs/PRD.md)에 기한이 적힌 것만 둔다.
 * 이 목록 하나를 콘텐츠 점검(/admin/content)과 대시보드 '확인할 일'(GET /admin/todo, modules/adminOps)이 함께 쓴다
 */
const DEADLINES: Deadline[] = [
  {
    // 신년운세 대상 연도는 KST 10월부터 다음 해로 넘어간다(docs/features/reports.md)
    id: 'newyear_2028',
    title: '2028 신년운세 상품·결제창 추가',
    dueDate: '2027-09-30',
    source: 'CLAUDE.md, docs/LAUNCH_TODO.md',
    done: (catalog) => catalog.some((p) => p.id === 'report_newyear_2028'),
    note: (catalog) =>
      catalog.some((p) => p.id === 'report_newyear_2028')
        ? 'catalog.ts 에 report_newyear_2028 이 있어요. 결제창 연결은 위 상품 표에서 확인해 주세요.'
        : 'report_newyear_2028·bundle_newyear_2028 을 catalog.ts 에 더하고 그로블 결제창 링크를 비밀 값에 넣어야 해요.',
  },
  {
    // LAUNCH_TODO: 2027년 거래가 50회를 넘으면 2028년부터 신고 의무 — 2027년 거래 수가 정해지는 날
    id: 'mail_order_report',
    title: '통신판매업 신고 여부 판단(2027년 거래 50회 기준)',
    dueDate: '2027-12-31',
    source: 'docs/LAUNCH_TODO.md',
    note: () => '2027년 거래가 50회를 넘으면 2028년 초에 신고하고 신고번호를 VITE_BIZ_* 에 더해요.',
  },
  {
    // PRD 출시 체크리스트: AI 생성물 표시(인공지능 기본법)와 AI 생성 이미지·풀이 고지 문구 법무 확인. 날짜가 없고 코드로 완료를 알 수 없다 —
    // 확인을 마치면 이 항목을 지운다
    id: 'ai_notice_legal',
    title: 'AI 생성 그림·풀이 고지 문구 법무 확인',
    dueDate: null,
    dueLabel: '출시 전',
    source: 'docs/PRD.md, docs/LAUNCH_TODO.md',
    note: () => '약관·처리방침 법무 검토 때 AI 생성물 표시(인공지능 기본법)와 함께 확인해요. 확인을 마치면 이 항목을 코드에서 지워요.',
  },
];

/** 마감 목록과 상태 — 오늘(KST 날짜) 기준. 콘텐츠 점검과 대시보드 '확인할 일'이 같이 쓴다 */
export function listDeadlines(today: string, catalog: CatalogItem[] = CATALOG): AdminContentDeadlineDto[] {
  return DEADLINES.map((d) => {
    const daysLeft = d.dueDate ? daysBetween(today, d.dueDate) : null;
    const done = d.done?.(catalog) ?? false;
    const status: AdminContentDeadlineDto['status'] = done
      ? 'done'
      : daysLeft === null
        ? 'open'
        : daysLeft < 0
          ? 'overdue'
          : daysLeft <= ADMIN_DEADLINE_SOON_DAYS
            ? 'soon'
            : 'upcoming';
    return {
      id: d.id,
      title: d.title,
      dueDate: d.dueDate,
      dueLabel: d.dueDate ?? d.dueLabel ?? '-',
      daysLeft,
      status,
      source: d.source,
      note: d.note?.(catalog) ?? null,
    };
  });
}

export function createAdminContentService(config: AppConfig, deps: { catalog?: CatalogItem[]; now?: () => number } = {}) {
  const catalog = deps.catalog ?? CATALOG;
  const now = deps.now ?? Date.now;

  /** 결제창이 연결된 상품 ID — 형식이 틀리면 연결 없음으로 보고 그 사실만 알린다(값은 로그에 남기지 않는다) */
  const linkedIds = (): { ids: Set<string>; invalid: boolean } => {
    try {
      return { ids: new Set(parseGrobleProductLinks(config.GROBLE_PRODUCT_LINKS).keys()), invalid: false };
    } catch {
      return { ids: new Set(), invalid: true };
    }
  };

  return {
    overview(): AdminContentDto {
      const today = kstDate(now());
      const links = linkedIds();
      const selling = catalog.filter((p) => !p.comingSoon);
      const products: AdminContentProductDto[] = selling.map((p) => {
        const grobleLinked = links.ids.has(p.id);
        return {
          productId: p.id,
          name: p.name,
          type: p.type,
          price: p.price,
          grobleLinked,
          iosProductId: p.iosProductId ?? null,
          androidProductId: p.androidProductId ?? null,
          status: grobleLinked ? 'ok' : 'no_checkout',
        };
      });
      const deadlines = listDeadlines(today, catalog);
      return {
        today,
        payments: {
          provider: config.PAYMENT_PROVIDER,
          grobleActive: config.PAYMENT_PROVIDER === 'groble',
          grobleConfigured: config.features.groble && !links.invalid,
          linkedCount: products.filter((p) => p.grobleLinked).length,
          linksInvalid: links.invalid,
        },
        products,
        deadlines,
      };
    },
  };
}

export type AdminContentService = ReturnType<typeof createAdminContentService>;
