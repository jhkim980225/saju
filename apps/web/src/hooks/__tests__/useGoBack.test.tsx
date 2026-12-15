/**
 * 화면 위쪽 뒤로가기 — 링크로 바로 들어온 화면(앱 안 이동 기록 없음)에서도 버튼이 동작해야 한다.
 * 기록이 없으면 fallback 화면으로, 있으면 한 칸 뒤로 간다.
 */
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, Link, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { useGoBack } from '../useGoBack';

function Target() {
  const goBack = useGoBack('/today');
  return (
    <button type="button" onClick={goBack}>
      뒤로
    </button>
  );
}

function renderApp() {
  return render(
    <BrowserRouter>
      <Routes>
        <Route path="/start" element={<Link to="/signup">가입 화면으로</Link>} />
        <Route path="/signup" element={<Target />} />
        <Route path="/today" element={<p>오늘 화면</p>} />
      </Routes>
    </BrowserRouter>,
  );
}

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe('useGoBack', () => {
  it('바로 들어온 화면에서는 fallback 화면으로 간다', async () => {
    window.history.replaceState(null, '', '/signup');
    renderApp();
    await userEvent.setup().click(screen.getByRole('button', { name: '뒤로' }));
    expect(await screen.findByText('오늘 화면')).toBeTruthy();
    // 기록을 쌓지 않고 바꿔 끼운다 — 브라우저 뒤로가기로 빈 화면에 돌아오지 않게
    expect((window.history.state as { idx?: number }).idx).toBe(0);
  });

  it('앱 안에서 이동해 온 화면에서는 한 칸 뒤로 간다', async () => {
    window.history.replaceState(null, '', '/start');
    renderApp();
    const user = userEvent.setup();
    await user.click(screen.getByRole('link', { name: '가입 화면으로' }));
    await user.click(await screen.findByRole('button', { name: '뒤로' }));
    expect(await screen.findByRole('link', { name: '가입 화면으로' })).toBeTruthy();
  });
});
