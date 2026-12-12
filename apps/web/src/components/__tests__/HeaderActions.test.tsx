/**
 * 머리말 버튼 묶음(HeaderActions)과 마이페이지 패널(MyDrawer).
 * - 질문권 알약은 회원에게만(지갑 잔액, /store#credits), 게스트·로그아웃 상태에서는 숨긴다. ? 는 /support 로 간다.
 * - ☰ 로 패널을 열고 Esc·배경·닫기 버튼·패널 안 링크로 닫는다. 열린 동안 본문 스크롤을 잠그고 Tab 포커스를 패널 안에 가둔다.
 * - 게스트는 로그인·회원가입, 회원은 로그인 방법·이메일·로그아웃·회원탈퇴를 본다.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSession } from '@/lib/session';
import { HeaderActions } from '../HeaderActions';

const data = vi.hoisted(() => ({
  wallet: undefined as { credits: number } | undefined,
  profiles: undefined as unknown[] | undefined,
}));
const apiMocks = vi.hoisted(() => ({ logout: vi.fn(async () => undefined), unregisterPush: vi.fn(async () => undefined) }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return { ...real, api: { ...real.api, logout: apiMocks.logout, unregisterPush: apiMocks.unregisterPush } };
});
vi.mock('@/hooks/queries', () => ({
  useWallet: () => ({ data: data.wallet }),
  useProfiles: () => ({ data: data.profiles }),
}));

const member = { id: 'u1', provider: 'kakao', nickname: '서윤', email: 'seoyun@example.com', role: 'user', credits: 7 } as never;
const guest = { id: 'g1', provider: 'guest', nickname: '별빛1234', email: null, role: 'user', credits: 1 } as never;
const profile = { id: 'p1', name: '서윤', relation: 'self', isPrimary: true, zodiac: '돼지', birth: { calendar: 'solar', year: 1995, month: 3, day: 14 } };

/** 지금 경로를 화면에 적어 두는 도우미 — 링크를 눌렀을 때 어디로 갔는지 본다 */
function Where() {
  const { pathname, hash, state } = useLocation();
  return <p data-testid="where">{`${pathname}${hash}${state ? JSON.stringify(state) : ''}`}</p>;
}

function renderAt(path = '/today', node: ReactNode = <HeaderActions />) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="*"
            element={
              <>
                {node}
                <Where />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const openDrawer = () => {
  fireEvent.click(screen.getByRole('button', { name: '마이페이지 열기' }));
  return screen.getByRole('dialog', { name: '마이페이지' });
};

beforeEach(() => {
  data.wallet = undefined;
  data.profiles = undefined;
  useSession.setState({ accessToken: null, refreshToken: null, user: null });
});
afterEach(() => {
  cleanup();
  document.body.style.overflow = '';
});

describe('HeaderActions — 머리말 버튼', () => {
  it('로그아웃 상태: 질문권 알약 없이 문의하기(/support)와 마이페이지 열기 버튼만 있다', () => {
    renderAt();
    expect(screen.queryByRole('link', { name: /질문권/ })).toBeNull();
    expect(screen.getByRole('link', { name: '문의하기' }).getAttribute('href')).toBe('/support');
    const menu = screen.getByRole('button', { name: '마이페이지 열기' });
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    expect(menu.getAttribute('aria-haspopup')).toBe('dialog');
  });

  it('게스트 세션: 지갑이 있어도 질문권 알약을 숨긴다', () => {
    useSession.setState({ accessToken: 't', refreshToken: 'r', user: guest });
    data.wallet = { credits: 1 };
    renderAt();
    expect(screen.queryByRole('link', { name: /질문권/ })).toBeNull();
  });

  it('회원: 지갑의 질문권 수를 보여 주고 누르면 이용권 화면의 질문권 묶음으로 간다', () => {
    useSession.setState({ accessToken: 't', refreshToken: 'r', user: member });
    data.wallet = { credits: 7 };
    renderAt();
    const pill = screen.getByRole('link', { name: '질문권 7회, 질문권 사러 가기' });
    expect(pill.textContent).toBe('7');
    fireEvent.click(pill);
    expect(screen.getByTestId('where').textContent).toBe('/store#credits');
  });

  it('credits={false} 면 회원이어도 알약을 그리지 않는다(물어보기 화면)', () => {
    useSession.setState({ accessToken: 't', refreshToken: 'r', user: member });
    data.wallet = { credits: 7 };
    renderAt('/ask', <HeaderActions credits={false} />);
    expect(screen.queryByRole('link', { name: /질문권/ })).toBeNull();
    expect(screen.getByRole('button', { name: '마이페이지 열기' })).toBeTruthy();
  });
});

describe('MyDrawer — 마이페이지 패널', () => {
  it('열면 aria-expanded·본문 스크롤 잠금, Esc 로 닫으면 풀리고 ☰ 버튼으로 포커스가 돌아온다', () => {
    renderAt();
    const dialog = openDrawer();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const menu = screen.getByRole('button', { name: '마이페이지 열기' });
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    expect(menu.getAttribute('aria-controls')).toBe(dialog.id);
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(menu);
  });

  it('배경을 누르거나 닫기 버튼을 누르면 닫힌다', () => {
    renderAt();
    let dialog = openDrawer();
    // 배경(어두운 덮개)과 머리 닫기 버튼 두 곳이 '마이페이지 닫기'다 — 첫째가 배경
    fireEvent.click(within(dialog).getAllByRole('button', { name: '마이페이지 닫기' })[0]!);
    expect(screen.queryByRole('dialog')).toBeNull();

    dialog = openDrawer();
    fireEvent.click(within(dialog).getAllByRole('button', { name: '마이페이지 닫기' })[1]!);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Tab 포커스를 패널 안에 가둔다 — 마지막에서 Tab 이면 처음으로, 처음에서 Shift+Tab 이면 마지막으로', () => {
    renderAt();
    const dialog = openDrawer();
    const close = within(dialog).getAllByRole('button', { name: '마이페이지 닫기' })[1]!;
    const links = within(dialog).getAllByRole('link');
    const last = links[links.length - 1]!;
    last.focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('게스트: 로그인·회원가입(지금 화면으로 돌아오는 next), 사주 등록 안내, 메뉴와 약관 — 로그아웃·탈퇴는 없다', () => {
    renderAt('/compatibility');
    const dialog = openDrawer();
    expect(within(dialog).getByRole('link', { name: '로그인' }).getAttribute('href')).toBe('/login?next=%2Fcompatibility');
    expect(within(dialog).getByRole('link', { name: '회원가입' }).getAttribute('href')).toBe('/signup?next=%2Fcompatibility');
    expect(within(dialog).getByRole('link', { name: /내 사주 등록하기/ }).getAttribute('href')).toBe('/profiles/new?save=1&relation=self&next=/saju');
    const menu = within(dialog).getByRole('navigation', { name: '마이페이지 메뉴' });
    const hrefs = within(menu)
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/today', '/support', '/my/payments', '/my/reports', '/tarot/history', '/store', '/menu', '/my/settings']);
    expect(within(menu).getByRole('link', { name: '문의하기' }).getAttribute('href')).toBe('/support');
    const footer = within(dialog).getByRole('contentinfo', { name: '약관과 사업자 정보' });
    expect(within(footer).getByRole('link', { name: '이용약관' }).getAttribute('href')).toBe('/legal/terms');
    expect(within(footer).getByRole('link', { name: '개인정보 처리방침' }).getAttribute('href')).toBe('/legal/privacy');
    expect(within(dialog).queryByRole('button', { name: '로그아웃' })).toBeNull();
    expect(within(dialog).queryByRole('link', { name: '회원탈퇴' })).toBeNull();
    // 지갑이 없으면 질문권 칸도 없다(가짜 숫자를 그리지 않는다)
    expect(within(dialog).queryByText('AI 상담 질문권')).toBeNull();
  });

  it('회원: 로그인 방법·이메일, 대표 사주 바로 가기, 질문권 잔액과 사러 가기, 로그아웃·회원탈퇴(설정의 탈퇴 확인으로)', () => {
    useSession.setState({ accessToken: 't', refreshToken: 'r', user: member });
    data.wallet = { credits: 7 };
    data.profiles = [profile];
    renderAt();
    const dialog = openDrawer();
    expect(within(dialog).getByText('카카오 로그인')).toBeTruthy();
    expect(within(dialog).getByText('서윤님')).toBeTruthy();
    expect(within(dialog).getByText('seoyun@example.com')).toBeTruthy();
    expect(within(dialog).getByRole('link', { name: /서윤님의 사주/ }).getAttribute('href')).toBe('/saju/p1');
    expect(within(dialog).getByText('7회')).toBeTruthy();
    expect(within(dialog).getByRole('link', { name: '질문권 사러 가기' }).getAttribute('href')).toBe('/store#credits');
    expect(within(dialog).queryByRole('link', { name: '로그인' })).toBeNull();
    expect(within(dialog).getByRole('button', { name: '로그아웃' })).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('link', { name: '회원탈퇴' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('where').textContent).toBe('/my/settings{"confirmDelete":true}');
  });

  it('회원: 첫 화면에서 로그아웃하면 패널이 닫히고 세션이 지워진다(서버 refresh token 폐기)', async () => {
    useSession.setState({ accessToken: 't', refreshToken: 'r', user: member });
    data.wallet = { credits: 7 };
    renderAt('/');
    const dialog = openDrawer();
    fireEvent.click(within(dialog).getByRole('button', { name: '로그아웃' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(useSession.getState().user).toBeNull());
    expect(apiMocks.logout).toHaveBeenCalledWith('r');
    expect(screen.getByTestId('where').textContent).toBe('/');
  });

  it('패널 안 링크를 누르면 지금 화면과 같은 주소여도 닫힌다', () => {
    renderAt('/my/payments');
    const dialog = openDrawer();
    fireEvent.click(within(dialog).getByRole('link', { name: '결제 내역' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('where').textContent).toBe('/my/payments');
  });
});
