import { useNavigate } from 'react-router';

/** 이 앱 안에서 이동한 기록이 있는지 — 라우터가 history.state.idx 에 적는 순번이 0 보다 크면 있다 */
export function hasAppHistory(): boolean {
  return ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0;
}

/**
 * 화면 위쪽 뒤로가기 버튼용. 앱 안 이동 기록이 있으면 한 칸 뒤로, 없으면(링크·검색으로 바로 들어온 경우) fallback 화면으로 간다.
 * navigate(-1) 만 쓰면 바로 들어온 화면에서 버튼을 눌러도 아무 일이 일어나지 않거나 사이트 밖으로 나간다.
 */
export function useGoBack(fallback = '/today') {
  const navigate = useNavigate();
  return () => {
    if (hasAppHistory()) navigate(-1);
    else navigate(fallback, { replace: true });
  };
}
