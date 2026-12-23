import { useEffect, useState, type RefObject } from 'react';

/**
 * 하단 고정 입력 영역(추천 질문·상담 대상·입력창·안내)의 실제 높이 + 하단 탭까지의 거리.
 * 글꼴 크기·화면 폭·오류 문구에 따라 높이가 달라지므로 재서 대화 목록 아래 여백과 스크롤 기준으로 쓴다
 */
export function useDockHeight(composer: RefObject<HTMLElement | null>): number {
  const [dock, setDock] = useState(360);
  // 그릴 때마다 다시 잰다(입력 영역이 프로필을 받은 뒤에야 생긴다)
  useEffect(() => {
    const el = composer.current;
    if (!el) return;
    const measure = () => setDock(Math.ceil(window.innerHeight - el.getBoundingClientRect().top) + 16);
    measure();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  });
  return dock;
}
