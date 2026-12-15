/**
 * 로그아웃 — 설정(/my/settings)과 마이페이지 패널(MyDrawer)이 같이 쓴다.
 * 이 기기의 푸시 토큰을 계정에서 해제하고, refresh token 을 서버에서 폐기한 뒤 세션·캐시와 이 기기에 남은 생년월일 입력값·오늘 뽑은 운세를 지우고 첫 화면으로 간다.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { api } from '@/lib/api';
import { clearDeviceSaju } from '@/lib/deviceDraft';
import { useSession } from '@/lib/session';
import { storage } from '@/lib/storage';

export function useLogout() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return useCallback(async () => {
    // 이 기기의 푸시 토큰을 계정에서 해제 (앱 계층이 저장한 "userId|platform|token")
    const mark = storage.get('yd.native.pushToken');
    const token = mark?.split('|').slice(2).join('|');
    if (token) {
      await api.unregisterPush(token).catch(() => undefined);
      storage.remove('yd.native.pushToken');
    }
    const { refreshToken, clear } = useSession.getState();
    if (refreshToken) await api.logout(refreshToken).catch(() => undefined);
    clear();
    clearDeviceSaju();
    qc.clear();
    navigate('/', { replace: true });
  }, [navigate, qc]);
}
