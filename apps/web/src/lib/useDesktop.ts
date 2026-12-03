import { useSyncExternalStore } from 'react';

/**
 * PC(lg, 1024px 이상) 화면인가.
 * 보통은 Tailwind 의 `lg:` 클래스로 PC 배치를 나누지만, PC 와 모바일에서 같은 블록을 다른 자리에 한 번만 그려야 할 때
 * (같은 문구가 두 번 생기면 화면 읽기 프로그램과 E2E 가 혼동한다) 이 훅으로 하나만 고른다.
 * 서버·첫 그림 값은 false(모바일)다.
 */
const DESKTOP_QUERY = '(min-width: 64rem)';

const subscribe = (onChange: () => void) => {
  const mq = typeof window !== 'undefined' ? window.matchMedia?.(DESKTOP_QUERY) : undefined;
  mq?.addEventListener('change', onChange);
  return () => mq?.removeEventListener('change', onChange);
};

const isDesktopNow = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.(DESKTOP_QUERY)?.matches);

export function useDesktop(): boolean {
  return useSyncExternalStore(subscribe, isDesktopNow, () => false);
}
