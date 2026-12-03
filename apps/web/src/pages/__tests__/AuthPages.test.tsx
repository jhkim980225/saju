/**
 * 가입 화면의 이메일 인증 — 서버 설정(/config 의 auth.emailVerification)이 켜져 있을 때만 인증번호 받기·확인을 거쳐야 가입할 수 있다.
 * 꺼져 있으면(운영에 메일 키가 없을 때) 지금처럼 바로 가입된다. API 는 vi.mock 으로 바꾼다.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/api';
import { useSession } from '../../lib/session';
import { SignupPage } from '../AuthPages';

const cfg = vi.hoisted(() => ({ value: { socialLogin: { kakao: false, naver: false, google: false, apple: false }, auth: { emailVerification: false } } as unknown }));
vi.mock('@/hooks/queries', () => ({ useConfig: () => ({ data: cfg.value }) }));

const m = vi.hoisted(() => ({ signup: vi.fn(), sendEmailCode: vi.fn(), verifyEmailCode: vi.fn() }));
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, api: { ...actual.api, signup: m.signup, sendEmailCode: m.sendEmailCode, verifyEmailCode: m.verifyEmailCode } };
});

const TOKENS = {
  accessToken: 'access-token-0000000000',
  refreshToken: 'refresh-token-000000000',
  expiresIn: 3600,
  user: { id: 'u1', email: 'new@example.com', nickname: 'new', provider: 'email', role: 'user', credits: 0, marketingConsent: false, pushEnabled: true, isPremium: false, premiumUntil: null, createdAt: '2026-12-01T00:00:00.000Z' },
};

function setVerification(on: boolean) {
  cfg.value = { socialLogin: { kakao: false, naver: false, google: false, apple: false }, auth: { emailVerification: on } };
}

function renderSignup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    h(
      QueryClientProvider,
      { client: qc },
      h(MemoryRouter, { initialEntries: ['/signup?next=/done'] }, h(Routes, null, h(Route, { path: '/signup', element: h(SignupPage) }), h(Route, { path: '/done', element: h('p', null, '가입 완료 화면') }))),
    ),
  );
}

/** 이메일을 뺀 나머지 칸(비밀번호·확인·약관 동의)을 채운다 */
async function fillRest(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('비밀번호'), 'password123');
  await user.type(screen.getByLabelText('비밀번호 확인'), 'password123');
  await user.click(screen.getByRole('checkbox', { name: /이용약관/ }));
}
const submitButton = () => screen.getByRole('button', { name: '가입하고 계속하기' });

beforeEach(() => {
  m.signup.mockReset().mockResolvedValue(TOKENS);
  m.sendEmailCode.mockReset().mockResolvedValue({ ok: true, expiresInSec: 600, resendAfterSec: 60 });
  m.verifyEmailCode.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useSession.getState().clear();
});

// 칸을 여러 개 채우는 흐름이라 jsdom 에서 기본 5초를 넘길 수 있다
describe('가입 화면 — 이메일 인증이 꺼져 있을 때(메일 키 없음)', { timeout: 20_000 }, () => {
  it('인증번호 칸 없이 지금처럼 가입되고, 토큰을 보내지 않는다', async () => {
    setVerification(false);
    const user = userEvent.setup();
    renderSignup();
    expect(screen.queryByRole('button', { name: '인증번호 받기' })).toBeNull();
    await user.type(screen.getByLabelText('이메일'), 'new@example.com');
    await fillRest(user);
    expect(submitButton()).toBeEnabled();
    await user.click(submitButton());
    expect(await screen.findByText('가입 완료 화면')).toBeInTheDocument();
    expect(m.signup).toHaveBeenCalledTimes(1);
    expect(m.signup.mock.calls[0]![0]).not.toHaveProperty('emailVerificationToken');
    expect(m.sendEmailCode).not.toHaveBeenCalled();
  });

  it('서버가 인증을 요구하면(설정을 늦게 읽은 경우) 인증 칸을 보여 준다', async () => {
    setVerification(false);
    m.signup.mockRejectedValueOnce(new ApiError(400, 'VALIDATION_ERROR', '이메일 인증을 먼저 마쳐 주세요.', { emailVerification: 'required' }));
    const user = userEvent.setup();
    renderSignup();
    await user.type(screen.getByLabelText('이메일'), 'new@example.com');
    await fillRest(user);
    await user.click(submitButton());
    expect(await screen.findByText('이메일 인증을 먼저 마쳐 주세요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '인증번호 받기' })).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });
});

describe('가입 화면 — 이메일 인증이 켜져 있을 때', { timeout: 20_000 }, () => {
  it('인증번호를 받아 확인해야 가입할 수 있고, 가입 요청에 인증 토큰을 넣는다', async () => {
    setVerification(true);
    m.verifyEmailCode
      .mockRejectedValueOnce(new ApiError(400, 'VALIDATION_ERROR', '인증번호가 맞지 않아요. 4번 더 입력할 수 있어요.', { remainingAttempts: 4 }))
      .mockResolvedValueOnce({ emailVerificationToken: 'verified-token-0000000000', expiresInSec: 1800 });
    const user = userEvent.setup();
    renderSignup();

    const sendBtn = screen.getByRole('button', { name: '인증번호 받기' });
    expect(sendBtn).toBeDisabled();
    await user.type(screen.getByLabelText('이메일'), 'new@example.com');
    await fillRest(user);
    // 인증 전에는 가입 버튼이 꺼져 있다
    expect(submitButton()).toBeDisabled();
    expect(screen.getByText('이메일 인증을 마치면 가입할 수 있어요.')).toBeInTheDocument();

    await user.click(sendBtn);
    expect(m.sendEmailCode).toHaveBeenCalledWith('new@example.com');
    const codeInput = await screen.findByLabelText('인증번호');
    expect(codeInput).toHaveAttribute('inputmode', 'numeric');
    expect(codeInput).toHaveAttribute('autocomplete', 'one-time-code');
    expect(codeInput).toHaveFocus();
    expect(screen.getByText('10:00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^다시 받기 \(\d+초\)$/ })).toBeDisabled();

    // 숫자만, 6자리까지 받는다
    await user.type(codeInput, '12a3456789');
    expect(codeInput).toHaveValue('123456');
    await user.click(screen.getByRole('button', { name: '확인' }));
    // 서버의 안내를 그대로 보여 준다
    expect(await screen.findByRole('alert')).toHaveTextContent('인증번호가 맞지 않아요. 4번 더 입력할 수 있어요.');
    expect(submitButton()).toBeDisabled();

    await user.clear(codeInput);
    await user.type(codeInput, '654321');
    await user.click(screen.getByRole('button', { name: '확인' }));
    expect(await screen.findByText('인증됐어요')).toBeInTheDocument();
    expect(m.verifyEmailCode).toHaveBeenLastCalledWith({ email: 'new@example.com', code: '654321' });
    expect(screen.getByLabelText('이메일')).toHaveAttribute('readonly');
    expect(screen.queryByLabelText('인증번호')).toBeNull();
    expect(submitButton()).toBeEnabled();

    await user.click(submitButton());
    expect(await screen.findByText('가입 완료 화면')).toBeInTheDocument();
    expect(m.signup).toHaveBeenCalledWith(expect.objectContaining({ email: 'new@example.com', password: 'password123', emailVerificationToken: 'verified-token-0000000000' }));
  });

  it('"이메일 바꾸기"를 누르면 인증을 처음부터 다시 한다', async () => {
    setVerification(true);
    m.verifyEmailCode.mockResolvedValue({ emailVerificationToken: 'verified-token-0000000000', expiresInSec: 1800 });
    const user = userEvent.setup();
    renderSignup();
    await user.type(screen.getByLabelText('이메일'), 'first@example.com');
    await fillRest(user);
    await user.click(screen.getByRole('button', { name: '인증번호 받기' }));
    await user.type(await screen.findByLabelText('인증번호'), '123456');
    await user.click(screen.getByRole('button', { name: '확인' }));
    expect(await screen.findByText('인증됐어요')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '이메일 바꾸기' }));
    expect(screen.queryByText('인증됐어요')).toBeNull();
    expect(screen.getByLabelText('이메일')).not.toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: '인증번호 받기' })).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it('보내기 오류(이미 가입된 이메일 등)는 이메일 칸 아래에 서버 문구로 보여 준다', async () => {
    setVerification(true);
    m.sendEmailCode.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', '이미 가입된 이메일이에요.'));
    const user = userEvent.setup();
    renderSignup();
    await user.type(screen.getByLabelText('이메일'), 'taken@example.com');
    await user.click(screen.getByRole('button', { name: '인증번호 받기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('이미 가입된 이메일이에요.');
    expect(screen.queryByLabelText('인증번호')).toBeNull();
  });

  it('60초가 지나면 다시 받을 수 있고, 10분이 지나면 만료를 알린다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    setVerification(true);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderSignup();
    await user.type(screen.getByLabelText('이메일'), 'timer@example.com');
    await user.click(screen.getByRole('button', { name: '인증번호 받기' }));
    await screen.findByLabelText('인증번호');
    expect(screen.getByRole('button', { name: /^다시 받기 \(\d+초\)$/ })).toBeDisabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(61_000);
    });
    const resend = screen.getByRole('button', { name: '다시 받기' });
    expect(resend).toBeEnabled();
    await user.click(resend);
    expect(m.sendEmailCode).toHaveBeenCalledTimes(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000 + 1000);
    });
    expect(screen.getByText('인증번호가 만료됐어요. 다시 받아 주세요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '확인' })).toBeDisabled();
  });
});
