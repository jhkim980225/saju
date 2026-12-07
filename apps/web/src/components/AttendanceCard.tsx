import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AttendanceDto } from '@saju/shared';
import { CalendarCheck, Check, Gift } from 'lucide-react';
import { useEffect } from 'react';
import { toast } from '@/components/Toast';
import { Card, cx } from '@/components/ui';
import { qk } from '@/hooks/queries';
import { api } from '@/lib/api';
import { t } from '@/lib/copy';
import { todayKst } from '@/lib/format';
import { IS_TOSS } from '@/lib/platform';
import { isMember, useSession } from '@/lib/session';

/** 이번 앱 실행에서 지급 안내를 띄운 출석(사용자·날짜) — 오늘 화면을 다시 열 때 같은 토스트를 또 띄우지 않는다 */
const announced = new Set<string>();

/**
 * 오늘(KST) 출석 — 오늘의 운세 화면을 열면 자동으로 부른다(버튼 없음). 서버가 같은 날 여러 번 불러도 한 번만 기록·지급하고,
 * 웹은 사용자·날짜별로 한 번만 요청한다. 토스 미니앱에는 질문권이 없어 부르지 않는다.
 * 7일째에 질문권을 받으면 토스트로 알리고 지갑·내 정보를 다시 불러온다.
 */
export function useAttendance(enabled: boolean) {
  const userId = useSession((s) => s.user?.id);
  const qc = useQueryClient();
  const date = todayKst().iso;
  const query = useQuery({
    queryKey: ['attendance', userId ?? 'anon', date],
    queryFn: api.attendanceCheck,
    enabled: enabled && Boolean(userId) && !IS_TOSS,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  const data = query.data;
  useEffect(() => {
    if (!data || !userId || !data.firstCheckToday || data.rewardedToday <= 0) return;
    const key = `${userId}:${data.date}`;
    if (announced.has(key)) return;
    announced.add(key);
    toast(t('attendance.rewardedToast', { credits: data.rewardedToday }));
    void qc.invalidateQueries({ queryKey: qk.wallet });
    void qc.invalidateQueries({ queryKey: qk.me });
  }, [data, userId, qc]);
  return query;
}

/** 출석 카드 — 이번 주기 7칸 도장(오늘 표시), 연속 일수, 보상 안내 */
export function AttendanceCard({ data, className }: { data: AttendanceDto; className?: string }) {
  const user = useSession((s) => s.user);
  const cells = Array.from({ length: data.cycleDays }, (_, i) => i + 1);
  const message =
    data.rewardedToday > 0
      ? t('attendance.rewarded', { credits: data.rewardedToday })
      : data.rewardSkipped === 'MONTHLY_CAP'
        ? t('attendance.monthlyCap')
        : t('attendance.remaining', { left: data.cycleDays - data.cycleDay, credits: data.rewardCredits });
  return (
    <Card as="section" className={cx('lg:p-7', className)}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <CalendarCheck className="size-4 text-gold" aria-hidden />
          {t('attendance.title')}
        </h3>
        <span className="tabular text-sm font-semibold text-ink-2">{t('attendance.streak', { days: data.streak })}</span>
      </div>
      <ol className="mt-4 grid grid-cols-7 gap-1 text-center">
        {cells.map((day) => {
          const done = day <= data.cycleDay;
          const today = day === data.cycleDay;
          const reward = day === data.cycleDays;
          const label = today ? 'stampToday' : done ? 'stampDone' : reward ? 'stampReward' : 'stampTodo';
          return (
            <li key={day} data-stamp={done ? 'done' : 'todo'} aria-current={today ? 'date' : undefined}>
              <span
                aria-hidden
                className={cx(
                  'mx-auto grid size-8 place-items-center rounded-full text-xs font-semibold lg:size-9',
                  done ? 'bg-action text-on-action' : 'border border-dashed border-line-strong text-ink-3',
                  today && 'ring-2 ring-gold ring-offset-2 ring-offset-surface',
                  reward && !done && 'text-gold',
                )}
              >
                {done ? <Check className="size-4" /> : reward ? <Gift className="size-4" /> : null}
              </span>
              <span aria-hidden className={cx('mt-1.5 block text-[11px]', today ? 'font-bold text-ink' : 'text-ink-3')}>
                {t('attendance.dayLabel', { day })}
              </span>
              <span className="sr-only">{t(`attendance.${label}`, { day })}</span>
            </li>
          );
        })}
      </ol>
      <p className={cx('mt-4 text-sm leading-relaxed', data.rewardedToday > 0 ? 'font-semibold text-ink' : 'text-ink-2')}>{message}</p>
      <p className="mt-1.5 text-xs leading-relaxed text-ink-3">{t('attendance.rule')}</p>
      {!isMember(user) && <p className="mt-1 text-xs leading-relaxed text-ink-3">{t('attendance.guestNote')}</p>}
    </Card>
  );
}
