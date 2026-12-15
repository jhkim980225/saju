/**
 * 기기에 남은 생년월일 입력값 — 회원에게는 쓰지 않고, 로그인·가입 직후 저장한 사주가 없을 때만 내 사주로 옮기며, 로그아웃 때 지운다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adoptDeviceDraft, clearDeviceSaju, deviceDraft } from '../deviceDraft';
import { FORTUNE_DRAW_KEY } from '../fortuneDraw';
import { useSession } from '../session';
import { STORAGE_KEYS, storage } from '../storage';

const mocks = vi.hoisted(() => ({ profiles: vi.fn(), createProfile: vi.fn() }));
vi.mock('../api', async (orig) => {
  const real = await orig<typeof import('../api')>();
  return { ...real, api: { ...real.api, ...mocks } };
});

const draft = { form: { name: '하준' }, dto: { calendar: 'solar', year: 1990, month: 5, day: 1, gender: 'male' } };
const login = (provider: string) => useSession.setState({ accessToken: 't', refreshToken: 'r', user: { id: 'u1', provider } as never });

afterEach(() => {
  vi.clearAllMocks();
  storage.remove(STORAGE_KEYS.birthDraft);
  storage.remove(FORTUNE_DRAW_KEY);
  useSession.setState({ accessToken: null, refreshToken: null, user: null });
});

describe('deviceDraft', () => {
  it('가입하지 않은 방문자와 게스트에게는 기기 입력값을 쓰고, 회원에게는 쓰지 않는다', () => {
    expect(deviceDraft()).toBeNull();
    storage.setJSON(STORAGE_KEYS.birthDraft, draft);
    expect(deviceDraft()?.dto.year).toBe(1990);
    login('guest');
    expect(deviceDraft()?.dto.year).toBe(1990);
    login('email');
    expect(deviceDraft()).toBeNull();
    login('kakao');
    expect(deviceDraft()).toBeNull();
  });
});

describe('adoptDeviceDraft', () => {
  it('저장한 사주가 없는 계정이면 기기 입력값을 내 사주(본인)로 저장한다', async () => {
    storage.setJSON(STORAGE_KEYS.birthDraft, draft);
    mocks.profiles.mockResolvedValue([]);
    mocks.createProfile.mockResolvedValue({ id: 'p1' });
    await adoptDeviceDraft();
    expect(mocks.createProfile).toHaveBeenCalledWith({ name: '하준', relation: 'self', birth: draft.dto });
    // /result 로 돌아가는 흐름이 쓰므로 입력값은 남긴다
    expect(storage.getJSON(STORAGE_KEYS.birthDraft)).not.toBeNull();
  });

  it('이미 저장한 사주가 있는 계정에는 더하지 않는다', async () => {
    storage.setJSON(STORAGE_KEYS.birthDraft, draft);
    mocks.profiles.mockResolvedValue([{ id: 'p0', isPrimary: true, relation: 'self' }]);
    await adoptDeviceDraft();
    expect(mocks.createProfile).not.toHaveBeenCalled();
  });

  it('기기 입력값이 없으면 서버를 부르지 않고, 저장에 실패해도 오류를 던지지 않는다', async () => {
    await adoptDeviceDraft();
    expect(mocks.profiles).not.toHaveBeenCalled();
    storage.setJSON(STORAGE_KEYS.birthDraft, draft);
    mocks.profiles.mockRejectedValue(new Error('network'));
    await expect(adoptDeviceDraft()).resolves.toBeUndefined();
  });
});

describe('clearDeviceSaju', () => {
  it('생년월일 입력값·오늘 뽑은 운세·토정비결 생년월일·타로 질문·상담 맞춤 정보·고른 사주·마지막 꿈풀이를 지우고, 화면 설정은 남긴다', () => {
    const personal = [STORAGE_KEYS.birthDraft, FORTUNE_DRAW_KEY, 'yd.tojeongBirth', 'yd.tarotDraft', STORAGE_KEYS.chatContext, STORAGE_KEYS.activeProfile];
    for (const key of personal) storage.setJSON(key, { v: 1 });
    window.sessionStorage.setItem('yd.dreamLast', '{}');
    storage.set(STORAGE_KEYS.theme, 'light');
    clearDeviceSaju();
    for (const key of personal) expect(storage.get(key)).toBeNull();
    expect(window.sessionStorage.getItem('yd.dreamLast')).toBeNull();
    expect(storage.get(STORAGE_KEYS.theme)).toBe('light');
    storage.remove(STORAGE_KEYS.theme);
  });
});
