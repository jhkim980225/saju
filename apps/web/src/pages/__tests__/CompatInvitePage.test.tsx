/**
 * 궁합 초대 화면 — /invite/:token 은 토큰을 저장소로 옮기고 /invite 로 바꾼다. 결과 공유에 동의해야 '궁합 보기'가 눌리고,
 * 받으면 토큰을 지우고 결과 화면으로 간다. 내 초대·이미 연결된 초대·공유 끝남·만료·없는 링크 안내.
 * 결과 화면은 잠긴 섹션·결제 버튼 없이 무료 결과만 보이고, 받은 사람은 공유를 그만둘 수 있다. API 는 vi.mock 으로 바꾼다.
 */
import type { CompatInvitePublicDto, CompatInviteResultDto, ProfileDto } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement as h } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/api';
import { currentInviteToken, forgetInviteToken, rememberInviteToken } from '../../lib/compatInvite';
import { useSession } from '../../lib/session';
import { CompatInviteResultPage, InvitePage, InviteTokenPage } from '../CompatInvitePage';

const m = vi.hoisted(() => ({
  compatInviteLookup: vi.fn(),
  acceptCompatInvite: vi.fn(),
  compatInviteResult: vi.fn(),
  revokeCompatInvite: vi.fn(),
  deleteCompatInvite: vi.fn(),
  profiles: vi.fn(),
}));
vi.mock('../../lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/api')>();
  return { ...actual, api: { ...actual.api, ...m } };
});
vi.mock('../../lib/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/session')>();
  return { ...actual, ensureSession: vi.fn(async () => undefined) };
});

const TOKEN = 'Q'.repeat(43);
const CONSENT = '입력한 생년월일로 계산한 궁합 결과(점수·풀이)가 초대한 사람에게도 보여요. 생년월일과 사주 원국은 보이지 않아요.';
const lookup = (over: Partial<CompatInvitePublicDto> = {}): CompatInvitePublicDto => ({
  inviterLabel: '지훈',
  status: 'pending',
  expiresAt: '2026-12-17T00:00:00.000Z',
  mine: false,
  acceptedInviteId: null,
  ...over,
});
const profile = (id: string, name: string): ProfileDto => ({
  id,
  name,
  relation: 'self',
  relationLabel: null,
  birth: { calendar: 'solar', year: 1993, month: 11, day: 27, gender: 'female', isLeapMonth: false, hour: 7, minute: 45, timeZone: 'Asia/Seoul', longitude: 126.978, timeCorrection: 'lmt', ziHourRule: 'nextDay' },
  cityName: null,
  isPrimary: true,
  dayPillar: '甲子',
  zodiac: '닭',
  createdAt: '2026-12-01T00:00:00.000Z',
});
const result = (over: Partial<CompatInviteResultDto> = {}): CompatInviteResultDto => ({
  inviteId: 'inv1',
  role: 'invitee',
  a: { name: '서윤' },
  b: { name: '지훈' },
  result: { score: 82, grade: 'good', categories: { personality: 70, romance: 80, stability: 75, complement: 66 } },
  gradeLabel: '잘 맞는 편',
  headline: '서로를 편하게 해 주는 사이예요',
  sections: [{ key: 'summary', title: '한눈에 보는 궁합', summary: '', paragraphs: ['두 사람의 일간이 서로 합을 이루는 사이예요.'] }],
  ...over,
});

function renderAt(url: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    h(
      QueryClientProvider,
      { client: qc },
      h(
        MemoryRouter,
        { initialEntries: [url] },
        h(
          Routes,
          null,
          h(Route, { path: '/invite/:token', element: h(InviteTokenPage) }),
          h(Route, { path: '/invite', element: h(InvitePage) }),
          h(Route, { path: '/compatibility/invites/:id', element: h(CompatInviteResultPage) }),
          h(Route, { path: '/compatibility', element: h('p', null, '궁합 화면') }),
          h(Route, { path: '/profiles/new', element: h('p', null, '사주 입력 화면') }),
        ),
      ),
    ),
  );
}

const guestUser = { id: 'g1', email: null, nickname: '게스트', provider: 'guest', role: 'user', credits: 0, marketingConsent: false, isPremium: false, premiumUntil: null, createdAt: '' } as const;

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset();
  m.profiles.mockResolvedValue([]);
  useSession.setState({ accessToken: null, user: null });
});
afterEach(() => {
  cleanup();
  forgetInviteToken();
  vi.restoreAllMocks();
});

describe('초대 받기 화면', () => {
  it('/invite/:token 은 토큰을 저장소로 옮기고 주소에서 뺀다. 사주가 없으면 생년월일 입력으로 보낸다', async () => {
    m.compatInviteLookup.mockResolvedValue(lookup());
    renderAt(`/invite/${TOKEN}`);
    expect(await screen.findByRole('heading', { name: '두 사람의 궁합을 함께 볼까요?' })).toBeInTheDocument();
    expect(currentInviteToken()).toBe(TOKEN);
    expect(m.compatInviteLookup).toHaveBeenCalledWith(TOKEN);
    expect(screen.getByText('지훈 님이 궁합을 보자고 초대했어요')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '내 생년월일 입력하기' }));
    expect(await screen.findByText('사주 입력 화면')).toBeInTheDocument();
  });

  it('결과 공유에 동의해야 궁합을 볼 수 있고, 받으면 토큰을 지우고 결과 화면으로 간다', async () => {
    rememberInviteToken(TOKEN);
    useSession.setState({ accessToken: 'guest-token', user: guestUser as never });
    m.compatInviteLookup.mockResolvedValue(lookup());
    m.profiles.mockResolvedValue([profile('p1', '서윤')]);
    m.acceptCompatInvite.mockResolvedValue({ inviteId: 'inv1' });
    m.compatInviteResult.mockResolvedValue(result());
    renderAt('/invite');
    const button = await screen.findByRole('button', { name: '궁합 보기' });
    expect(screen.getByRole('radio', { name: /서윤/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(CONSENT)).toBeInTheDocument();
    expect(button).toBeDisabled();
    await userEvent.type(screen.getByLabelText("초대한 분 화면에 보일 내 이름(선택)"), '서윤이');
    await userEvent.click(screen.getByRole('checkbox', { name: '(필수) 위 내용에 동의해요' }));
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(m.acceptCompatInvite).toHaveBeenCalledWith({ token: TOKEN, profileId: 'p1', inviteeLabel: '서윤이', consent: true });
    expect(currentInviteToken()).toBeNull();
    expect(await screen.findByText('82')).toBeInTheDocument();
  });

  it('서버가 거절하면(이미 다른 분이 연결) 안내를 보인다', async () => {
    rememberInviteToken(TOKEN);
    useSession.setState({ accessToken: 't', user: null });
    m.compatInviteLookup.mockResolvedValue(lookup());
    m.profiles.mockResolvedValue([profile('p1', '서윤')]);
    m.acceptCompatInvite.mockRejectedValue(new ApiError(409, 'CONFLICT', '이미 다른 분이 연결한 초대예요. 링크를 보낸 분께 새 링크를 받아 주세요.', { reason: 'INVITE_ALREADY_ACCEPTED' }));
    renderAt('/invite');
    await userEvent.click(await screen.findByRole('checkbox', { name: '(필수) 위 내용에 동의해요' }));
    await userEvent.click(screen.getByRole('button', { name: '궁합 보기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('이미 다른 분이 연결한 초대예요');
  });

  it('내가 보낸 초대·이미 연결한 초대', async () => {
    rememberInviteToken(TOKEN);
    m.compatInviteLookup.mockResolvedValue(lookup({ mine: true }));
    renderAt('/invite');
    expect(await screen.findByRole('heading', { name: '내가 보낸 초대예요.' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '궁합 보기' })).toBeNull();
    cleanup();
    m.compatInviteLookup.mockResolvedValue(lookup({ status: 'connected', acceptedInviteId: 'inv1' }));
    m.compatInviteResult.mockResolvedValue(result());
    useSession.setState({ accessToken: 't', user: null });
    renderAt('/invite');
    await userEvent.click(await screen.findByRole('button', { name: '궁합 결과 보기' }));
    expect(await screen.findByText('82')).toBeInTheDocument();
  });

  it('다른 분이 연결한 초대·공유가 끝난 초대·기간이 지난 초대·없는 링크', async () => {
    rememberInviteToken(TOKEN);
    m.compatInviteLookup.mockResolvedValue(lookup({ status: 'connected', inviterLabel: null }));
    renderAt('/invite');
    expect(await screen.findByRole('heading', { name: '이미 다른 분이 연결한 초대예요.' })).toBeInTheDocument();
    cleanup();
    m.compatInviteLookup.mockResolvedValue(lookup({ status: 'revoked', inviterLabel: null }));
    renderAt('/invite');
    expect(await screen.findByRole('heading', { name: '공유가 끝난 초대예요.' })).toBeInTheDocument();
    cleanup();
    m.compatInviteLookup.mockResolvedValue(lookup({ status: 'expired' }));
    renderAt('/invite');
    expect(await screen.findByRole('heading', { name: '연결할 수 있는 기간이 지난 초대예요.' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '궁합 보기' })).toBeNull();
    cleanup();
    m.compatInviteLookup.mockRejectedValue(new ApiError(404, 'NOT_FOUND', '초대를 찾을 수 없어요.'));
    renderAt('/invite');
    expect(await screen.findByText('초대를 찾을 수 없어요')).toBeInTheDocument();
    cleanup();
    forgetInviteToken();
    renderAt('/invite/잘린링크');
    expect(await screen.findByText('초대를 찾을 수 없어요')).toBeInTheDocument();
  });
});

describe('초대 결과 화면', () => {
  it('무료 결과만 보이고 결제 버튼은 없다. 받은 사람은 공유를 그만둘 수 있다', async () => {
    useSession.setState({ accessToken: 't', user: guestUser as never });
    m.compatInviteResult.mockResolvedValue(result());
    m.revokeCompatInvite.mockResolvedValue(undefined);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderAt('/compatibility/invites/inv1');
    expect(await screen.findByText('82')).toBeInTheDocument();
    expect(screen.getAllByText('서윤 × 지훈').length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: '한눈에 보는 궁합' })).toBeInTheDocument();
    expect(screen.getByText(/궁합 리포트는 두 사람의 생년월일을 모두 아는 경우/)).toBeInTheDocument();
    expect(screen.queryByText(/원 결제/)).toBeNull();
    expect(screen.queryByLabelText(/잠긴 내용이에요/)).toBeNull();
    expect(screen.getByText(/가입하지 않고 보고 있어요/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '공유 그만두기' }));
    expect(m.revokeCompatInvite).toHaveBeenCalledWith('inv1');
    expect(await screen.findByText('궁합 화면')).toBeInTheDocument();
  });

  it('초대한 사람은 초대를 지울 수 있고, 공유가 끝난 결과는 볼 수 없다는 안내', async () => {
    useSession.setState({ accessToken: 't', user: null });
    m.compatInviteResult.mockResolvedValue(result({ role: 'inviter', a: { name: '지훈' }, b: { name: '상대' } }));
    m.deleteCompatInvite.mockResolvedValue(undefined);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderAt('/compatibility/invites/inv1');
    await userEvent.click(await screen.findByRole('button', { name: '초대 지우기' }));
    expect(m.deleteCompatInvite).toHaveBeenCalledWith('inv1');
    cleanup();
    m.compatInviteResult.mockRejectedValue(new ApiError(404, 'NOT_FOUND', '볼 수 있는 궁합 결과가 없어요.'));
    renderAt('/compatibility/invites/inv1');
    expect(await screen.findByText('볼 수 있는 궁합 결과가 없어요')).toBeInTheDocument();
  });
});
