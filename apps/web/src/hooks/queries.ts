import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { IS_TOSS } from '@/lib/platform';
import { useSession } from '@/lib/session';

export const qk = {
  config: ['config'] as const,
  products: (uid?: string | null) => ['products', uid ?? 'anon'] as const,
  profiles: ['profiles'] as const,
  me: ['me'] as const,
  wallet: ['wallet'] as const,
  orders: ['orders'] as const,
  loginMethods: ['loginMethods'] as const,
  adminStats: (days: number) => ['adminStats', days] as const,
  adminCredits: (days: number) => ['admin', 'credits', days] as const,
  adminOps: (days: number) => ['admin', 'ops', days] as const,
  adminMarketing: ['admin', 'marketing'] as const,
  adminTodo: ['admin', 'todo'] as const,
  adminUsers: (q: object) => ['admin', 'users', q] as const,
  adminUser: (id: string) => ['admin', 'user', id] as const,
  adminOrders: (q: object) => ['admin', 'orders', q] as const,
  adminInquiries: (q: object) => ['admin', 'inquiries', q] as const,
  adminInquiry: (id: string) => ['admin', 'inquiry', id] as const,
  adminContent: ['admin', 'content'] as const,
  adminCounseling: (days: number) => ['admin', 'counseling', days] as const,
  adminPersonas: ['admin', 'personas'] as const,
  adminPersonaEval: (counselor: string, id: string) => ['admin', 'personaEval', counselor, id] as const,
  inquiries: ['inquiries'] as const,
  inquiry: (id: string) => ['inquiries', id] as const,
  reports: ['reports'] as const,
  reading: (key: string) => ['reading', key] as const,
  daily: (profileId: string | undefined, date: string) => ['daily', profileId ?? 'primary', date] as const,
  /** 상담사별 대화방 — ['chat', 프로필] 로 무효화하면 그 프로필의 모든 방이 함께 새로 받아진다 */
  chat: (profileId: string | undefined, counselor: string) => ['chat', profileId, counselor] as const,
  /** 상담사 목록의 대화방 요약 */
  chatRooms: (profileId: string | undefined) => ['chatRooms', profileId] as const,
};

export function useConfig() {
  return useQuery({ queryKey: qk.config, queryFn: api.config, staleTime: 5 * 60_000 });
}

export function useProducts() {
  const uid = useSession((s) => s.user?.id);
  return useQuery({ queryKey: qk.products(uid), queryFn: IS_TOSS ? () => import('@/toss/products').then((m) => m.tossProducts()) : api.products, staleTime: 60_000 });
}

export function useProfiles(enabled = true) {
  const token = useSession((s) => s.accessToken);
  return useQuery({ queryKey: qk.profiles, queryFn: api.profiles, enabled: enabled && Boolean(token) });
}

export function useWallet() {
  const token = useSession((s) => s.accessToken);
  return useQuery({ queryKey: qk.wallet, queryFn: api.wallet, enabled: Boolean(token) });
}
