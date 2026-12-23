import { useEffect, useRef, useState } from 'react';

/** 움직임 줄이기 설정(prefers-reduced-motion)이 켜져 있거나 확인할 수 없는 환경(테스트)이면 true */
export function reducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * 스크롤 등장 효과 — 화면 아래에 있던 요소가 보이기 시작할 때 한 번 떠오른다(styles/index.css 의 [data-reveal]).
 * 처음부터 화면 안에 있는 요소, 움직임 줄이기 설정, IntersectionObserver 가 없는 환경에서는 아무것도 하지 않는다.
 * 인쇄할 때는 CSS 가 숨김을 풀어 준다
 */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined' || reducedMotion()) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    el.dataset.reveal = 'pending';
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        el.dataset.reveal = 'in';
        io.disconnect();
      },
      { rootMargin: '0px 0px -6% 0px' },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      delete el.dataset.reveal;
    };
  }, []);
  return ref;
}

/** 숫자가 0 에서 목표 값까지 올라가는 효과. 움직임 줄이기 설정이면 처음부터 목표 값이다 */
export function useCountUp(target: number, ms = 700): number {
  const [value, setValue] = useState(() => (reducedMotion() ? target : 0));
  useEffect(() => {
    if (reducedMotion()) {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      // 끝으로 갈수록 느려지게
      setValue(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}
