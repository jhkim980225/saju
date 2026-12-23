import { SOCIAL_PROVIDERS, type SocialProvider } from '@saju/shared';
import { useState } from 'react';
import { useConfig } from '@/hooks/queries';
import { friendlyMessage } from '@/lib/api';
import { lastLogin, startSocial } from '@/lib/socialLogin';

const SOCIAL_LABEL: Record<SocialProvider, string> = { kakao: '카카오로 계속하기', naver: '네이버로 계속하기', google: 'Google로 계속하기', apple: 'Apple로 계속하기' };
const SOCIAL_STYLE: Record<SocialProvider, string> = {
  kakao: 'bg-[#FEE500] text-[#191919]',
  naver: 'bg-[#03C75A] text-white',
  google: 'border border-line-strong bg-surface text-ink',
  apple: 'bg-black text-white',
};

/**
 * 제공자 로고 — 각 사의 로그인 버튼 가이드(네이버·카카오 검수, 구글 브랜딩 가이드)는 버튼에 공식 로고를 함께 두도록 한다.
 * Apple 은 로고 없이 문구만 두었다(Apple 로고 가이드에 맞춘 이미지가 필요해 키 발급 때 함께 넣는다).
 */
const SOCIAL_ICON: Partial<Record<SocialProvider, React.ReactNode>> = {
  naver: (
    <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden>
      <path d="M16.273 12.845 7.376 0H0v24h7.726V11.156L16.624 24H24V0h-7.727v12.845z" />
    </svg>
  ),
  kakao: (
    <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden>
      <path d="M12 3C6.48 3 2 6.58 2 11c0 2.85 1.86 5.35 4.66 6.76-.15.53-.96 3.41-.99 3.63 0 0-.02.17.09.24.11.06.24.01.24.01.32-.04 3.7-2.42 4.28-2.83.56.08 1.13.12 1.72.12 5.52 0 10-3.58 10-8S17.52 3 12 3z" />
    </svg>
  ),
  google: (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.29 14.29A7.2 7.2 0 0 1 4.91 12c0-.8.14-1.57.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4.01-3.1z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75z" />
    </svg>
  ),
};

/** 이 기기에서 지난번에 쓴 로그인 방법 — 버튼 오른쪽 끝에 붙인다 */
export function RecentBadge() {
  return <span className="absolute right-4 rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold text-surface">최근 로그인</span>;
}

/** 운영에 키가 들어간 소셜 로그인만 — 키가 없는 제공자의 버튼은 누르면 실패하므로 그리지 않는다 */
export function useSocialProviders(): SocialProvider[] {
  const config = useConfig();
  return SOCIAL_PROVIDERS.filter((p) => config.data?.socialLogin[p]);
}

/** 소셜 로그인 버튼 묶음 — 켜진 제공자가 없으면 그리지 않는다 */
export function SocialButtons({ next }: { next: string }) {
  const [error, setError] = useState<string | null>(null);
  const enabled = useSocialProviders();
  if (enabled.length === 0) return null;
  const last = lastLogin();
  const start = async (p: SocialProvider) => {
    setError(null);
    try {
      await startSocial(p, next);
    } catch (e) {
      setError(friendlyMessage(e, '로그인을 시작하지 못했어요'));
    }
  };
  return (
    <div className="space-y-2">
      {enabled.map((p) => (
        <button key={p} type="button" onClick={() => start(p)} className={`relative flex h-13 w-full items-center justify-center rounded-full text-[15px] font-semibold ${SOCIAL_STYLE[p]}`}>
          {SOCIAL_ICON[p] && <span className="absolute left-6 flex items-center">{SOCIAL_ICON[p]}</span>}
          {SOCIAL_LABEL[p]}
          {last === p && <RecentBadge />}
        </button>
      ))}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
