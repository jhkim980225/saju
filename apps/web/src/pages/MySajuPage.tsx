import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarRange, FileText, Plus } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Page } from '@/components/AppShell';
import { HeaderActions } from '@/components/HeaderActions';
import { ReadingView } from '@/components/ReadingView';
import { Chip, ErrorState, IconButton, PageHeader, Spinner, Button } from '@/components/ui';
import { useProfiles } from '@/hooks/queries';
import { SessionGateError, useSessionGate } from '@/hooks/useSessionGate';
import { api } from '@/lib/api';
import { targetFortuneYear } from '@/lib/format';
import { t } from '@/lib/copy';
import { useSession } from '@/lib/session';
import { STORAGE_KEYS, storage } from '@/lib/storage';
import { useGoBack } from '@/hooks/useGoBack';

/** 탭: 내 사주 — 대표(또는 선택한) 프로필의 풀이 */
export function MySajuPage() {
  const navigate = useNavigate();
  const goBack = useGoBack('/my');
  const params = useParams();
  const token = useSession((s) => s.accessToken);
  const user = useSession((s) => s.user);
  const gate = useSessionGate();
  const profiles = useProfiles();
  const list = profiles.data ?? [];
  const selectedId = params.profileId ?? storage.get(STORAGE_KEYS.activeProfile) ?? list[0]?.id;
  const profile = list.find((p) => p.id === selectedId) ?? list[0];

  const reading = useQuery({
    queryKey: ['reading', 'profile', profile?.id, user?.id],
    queryFn: () => api.reading({ profileId: profile!.id }),
    enabled: Boolean(profile && token),
  });

  const select = (id: string) => {
    storage.set(STORAGE_KEYS.activeProfile, id);
    navigate(`/saju/${id}`, { replace: true });
  };

  // 저장한 사주가 하나도 없으면 빈 안내를 보여 주지 않고 바로 사주 입력으로 보낸다(뒤로 가면 이 화면 전으로 돌아가게 replace)
  // 저장 직후처럼 예전 빈 목록이 남아 있을 수 있으므로, 특정 사주 주소로 들어왔거나 목록을 다시 받는 중에는 넘기지 않는다
  const noProfile = Boolean(profiles.data) && list.length === 0 && !profiles.isFetching && !params.profileId && !gate.failed;
  useEffect(() => {
    if (noProfile) navigate('/profiles/new?save=1&relation=self&next=/saju', { replace: true });
  }, [noProfile, navigate]);

  const isDetail = Boolean(params.profileId);
  return (
    <div className="min-h-page pb-10">
      <PageHeader
        left={
          isDetail ? (
            <IconButton label={t('common.back')} onClick={goBack}>
              <ArrowLeft className="size-6" />
            </IconButton>
          ) : undefined
        }
        title={profile ? t('result.title', { name: profile.name }) : t('tabs.mySaju')}
        width="wide"
        // 하단 탭 첫 화면(/saju)에만 머리말 버튼 묶음을 붙인다 — 사주 상세(/saju/:id)는 뒤로가기 화면이다
        actions={isDetail ? undefined : <HeaderActions />}
        right={
          <IconButton label={t('my.addProfile')} onClick={() => navigate('/profiles/new?save=1&next=/saju')}>
            <Plus className="size-6" />
          </IconButton>
        }
      />
      <Page width="wide">
        {gate.failed && <SessionGateError onRetry={gate.retry} />}
        {(profiles.isLoading || (!token && !profiles.data)) && <Spinner />}
        {(noProfile || (profiles.data && list.length === 0 && profiles.isFetching)) && <Spinner />}
        {list.length > 1 && (
          <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pt-2 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
            {list.map((p) => (
              <Chip key={p.id} active={p.id === profile?.id} onClick={() => select(p.id)}>
                {p.name} · {p.zodiac}띠
              </Chip>
            ))}
          </div>
        )}
        {profile && (
          <div className="mt-3 grid grid-cols-2 gap-2 lg:flex lg:gap-3">
            <Link to={`/yearly/${profile.id}`} className="flex items-center gap-2 rounded-2xl border border-line bg-surface p-3 text-sm font-semibold lg:h-11 lg:rounded-full lg:px-5 lg:py-0 lg:hover:bg-subtle">
              <CalendarRange className="size-5 text-ink-2" aria-hidden />
              {targetFortuneYear()} 신년운세
            </Link>
            <Link to="/my/reports" className="flex items-center gap-2 rounded-2xl border border-line bg-surface p-3 text-sm font-semibold lg:h-11 lg:rounded-full lg:px-5 lg:py-0 lg:hover:bg-subtle">
              <FileText className="size-5 text-ink-2" aria-hidden />
              내 리포트 보관함
            </Link>
          </div>
        )}
        {reading.isLoading && <Spinner />}
        {reading.error && <ErrorState title={t('error.server.title')} onRetry={() => reading.refetch()} />}
        {reading.data && profile && (
          <ReadingView
            reading={reading.data}
            name={profile.name}
            profileId={profile.id}
            editHref={`/profiles/${profile.id}/edit`}
            returnTo={`/saju/${profile.id}`}
            isPremiumUser={user?.isPremium}
            summaryHref={`/saju/${profile.id}/summary`}
          />
        )}
      </Page>
    </div>
  );
}
