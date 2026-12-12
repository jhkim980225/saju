/**
 * PC 배치를 쓸 화면인가 — 늘 false 다.
 * 서비스 화면은 PC 에서도 가운데 480px 모바일 틀 안에 모바일 배치 그대로 그린다(docs/decisions/2026-12-mobile-frame.md).
 * 틀 폭은 화면 폭과 상관없이 모바일이므로 matchMedia 로 화면 폭을 읽지 않는다.
 * 예전 PC 배치용 분기(desktop 일 때만 그리는 블록)는 효과가 없는 채로 남아 있고, 화면을 고칠 때 조금씩 지운다.
 */
export function useDesktop(): boolean {
  return false;
}
