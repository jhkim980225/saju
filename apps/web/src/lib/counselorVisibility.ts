/**
 * 목록에 보이는 상담사 — 관리자가 /admin/personas 에서 숨긴 상담사를 상담사 목록·오늘의 운세 카드·운세 뽑기 카드에서 뺀다.
 * 서버 GET /chat/counselors(공개, 1분 캐시)를 한 번 받아 1분 동안 같이 쓴다. QueryClient 없이 쓰는 화면(운세 카드)이 있어
 * TanStack Query 대신 모듈 캐시와 useSyncExternalStore 로 둔다.
 * 받기 전이나 받지 못하면 네 상담사를 모두 보여 준다(숨긴 상담사에게 보낸 질문은 서버가 거절한다).
 */
import { COUNSELOR_ORDER, type ChatCounselor } from '@saju/shared';
import { useEffect, useSyncExternalStore } from 'react';
import { api } from './api';

const TTL_MS = 60_000;
let list: readonly ChatCounselor[] = COUNSELOR_ORDER;
let fetchedAt = 0;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function refresh() {
  if (inflight || Date.now() - fetchedAt < TTL_MS) return;
  inflight = api
    .chatCounselors()
    .then((res) => {
      const known = res.counselors.filter((c) => (COUNSELOR_ORDER as readonly string[]).includes(c));
      // 서버가 진을 늘 보이게 두므로 비는 일은 없지만, 비었으면 모두 보여 준다
      list = known.length ? COUNSELOR_ORDER.filter((c) => known.includes(c)) : COUNSELOR_ORDER;
    })
    .catch(() => {
      list = COUNSELOR_ORDER;
    })
    .finally(() => {
      fetchedAt = Date.now();
      inflight = null;
      for (const l of listeners) l();
    });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** 목록에 보이는 상담사(목록 순서) */
export function useVisibleCounselors(): readonly ChatCounselor[] {
  useEffect(refresh, []);
  return useSyncExternalStore(
    subscribe,
    () => list,
    () => list,
  );
}

/** 테스트용 — 캐시를 비운다 */
export function resetVisibleCounselors() {
  list = COUNSELOR_ORDER;
  fetchedAt = 0;
  inflight = null;
}
