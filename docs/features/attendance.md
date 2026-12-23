# 출석 체크 보상

> 기준일: 2026-12-23(2026-12-15 에 로그인한 회원만 출석하게 바꿈). `feat/cloudflare` 작업 트리의 코드를 기준으로 적었다.

## 목적

매일 다시 찾아오게 하는 장치다. 로그인한 회원이 오늘의 운세(`/today`)를 7일 연속으로 열면 무상 AI 상담 질문권 1회를 준다(2026-12-03 사용자 결정). 할인이 아니라 무상 질문권이므로 가격 고정 원칙([payments.md](payments.md))과 충돌하지 않는다. 과한 게임 요소(룰렛·랜덤 보상) 없이 7칸 도장과 연속 일수만 보여 준다.

| 기능 | 운영 상태 |
|---|---|
| 출석 기록·7일 연속 보상(웹·앱) | 운영 중(2026-12-14 운영 D1 마이그레이션 목록에서 `0009_attendance` 적용 확인) |
| 토스 미니앱 | 다루지 않음(토스 첫 버전에는 질문권이 없어 카드도 요청도 없다) |
| 출석 알림 푸시 | 범위 밖 |

## 사용자 흐름

0. **로그인한 회원만 출석한다**(2026-12-15 운영자 결정, [decisions/2026-12-attendance-members-only.md](../decisions/2026-12-attendance-members-only.md)). 가입하지 않은 방문자·게스트에게는 출석 카드가 없고 웹이 출석 요청도 보내지 않는다. 서버도 게스트 토큰의 출석 요청을 403 으로 거절한다.
1. 회원이 오늘의 운세 화면을 열면 웹이 세션을 확인한 뒤 `POST /attendance/check` 를 자동으로 부른다. 출석 버튼은 없다. 앱의 시작 화면도 `/today` 라서 앱을 열면 같은 방식으로 출석한다. 웹 첫 화면(`/`)의 '오늘의 운세 뽑기'는 운세 요약만 보여 주고 출석을 세지 않는다(출석 요청은 `TodayPage` 에서만 보낸다).
2. 사주를 저장하기 전(프로필 없음)에도 출석은 센다. 카드는 운세 본문이 보일 때만 그린다.
3. 출석 카드(`AttendanceCard`): 이번 주기 7칸 도장(출석한 날 체크, 오늘은 금색 테두리, 7일째 칸에는 선물 표시), "N일째 출석 중", 안내 한 줄("N일 더 이어서 출석하면 AI 상담 질문권 1회를 받아요." / "7일 연속 출석으로 AI 상담 질문권 1회를 받았어요." / 월 상한 안내), 규칙 한 줄. 그전에 게스트에게 덧붙이던 "로그인하면 출석과 받은 질문권이 계정에 함께 보관돼요." 줄은 없앴다(2026-12-15).
   - 자리: 운세 카드(오늘의 한 줄·한눈에 보는 오늘) 바로 아래, 하루를 길게 읽는 섹션(오늘 들어오는 기운·분야별 운·실천·식사·장소와 사람, [fortune.md](fortune.md)) 위. PC 도 같은 모바일 화면이다(`useDesktop()` 이 늘 false 라 PC 보조 영역 자리는 쓰이지 않는다)([decisions/2026-12-mobile-frame.md](../decisions/2026-12-mobile-frame.md)).
4. 7일째 첫 출석이면 "출석 보상으로 질문권 1회를 받았어요" 토스트를 띄우고 지갑·내 정보를 다시 불러온다. 같은 앱 실행에서 같은 사용자·날짜로 다시 열면 토스트는 띄우지 않고 카드 안내만 남는다.
5. 마이 화면 질문권 잔액 아래에 "오늘의 운세를 7일 연속으로 보면 질문권 1회를 무료로 받아요." 한 줄(오늘 화면으로 가는 링크)을 둔다. 그 위에는 매일 저녁 질문권 안내 한 줄(물어보기로 가는 링크, [ask.md](ask.md) 「매일 저녁 질문권」)이 있다(2026-12-15).

## 관련 파일

| 구분 | 경로 |
|---|---|
| API | `apps/api/src/modules/attendance/service.ts`(`check`, `ATTENDANCE_MEMO`, `ATTENDANCE_REF`, `ATTENDANCE_MONTHLY_CAP`, `shiftDate`, `cycleDayOf`), `apps/api/src/modules/attendance/routes.ts` |
| 지급 | `apps/api/src/modules/commerce/credits.ts`(`writeFreeCredits` — 다른 서비스의 atomic 묶음에 무상 지급을 넣는다) |
| 병합·탈퇴·정리 | `apps/api/src/modules/users/service.ts`(`mergeGuestInto`, `deleteAccount`), `apps/api/src/modules/ops/service.ts`(`cleanup`), `apps/api/src/modules/ops/retention.ts`(`cleanupOldRecords`, `ATTENDANCE_RETENTION_MS`), `apps/api/src/lib/kst.ts`(`kstDate`) |
| 스키마 | `apps/api/src/db/schema.ts`(`attendance`), `apps/api/drizzle/0009_attendance.sql` |
| 계약 | `packages/shared/src/attendance.ts`(`AttendanceDto`, `ATTENDANCE_CYCLE_DAYS`, `ATTENDANCE_REWARD_CREDITS`) |
| 웹 | `apps/web/src/components/AttendanceCard.tsx`(`useAttendance`, `AttendanceCard`), `apps/web/src/pages/TodayPage.tsx`, `apps/web/src/pages/MyPage.tsx`, `apps/web/src/lib/api.ts`(`attendanceCheck`), `apps/web/src/i18n/ko.json`(`attendance.*`) |
| 테스트 | `apps/api/test/attendance.test.ts`, `apps/web/src/components/__tests__/AttendanceCard.test.tsx`, `e2e/attendance.spec.ts` |

## API / 데이터 모델

| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| POST | `/attendance/check` | ✓(회원만, 게스트는 403) | 오늘(KST) 출석 → `AttendanceDto`. 같은 날 여러 번 불러도 한 번만 기록·지급하고 같은 출석을 돌려준다(`firstCheckToday` 만 false) |

`AttendanceDto`: `date`(KST `YYYY-MM-DD`), `streak`(연속 일수), `cycleDay`(이번 주기의 몇째 날 1~7), `cycleDays`(7), `rewardCredits`(1), `rewardedToday`(오늘 받은 질문권 수), `rewardSkipped`(`'MONTHLY_CAP'` 또는 null), `firstCheckToday`, `credits`(잔액).

**`attendance` 표** (마이그레이션 `0009_attendance`)

| 열 | 뜻 |
|---|---|
| `id` | UUIDv7 |
| `user_id` | 사용자(외래 키, 사용자 행 삭제 시 함께 삭제) |
| `date` | KST 날짜 `YYYY-MM-DD` |
| `streak` | 그날까지의 연속 출석 일수 |
| `reward_credits` | 그날 출석 보상으로 준 질문권 수(대부분 0) |
| `created_at` | epoch ms |

인덱스: `attendance_user_date_uq`(`user_id`, `date`) 유니크, `attendance_date_idx`(정리 작업용).

**사용자 표 컬럼(`streak`, `last_date`) 대신 출석 표를 고른 이유**

- 하루 1행 유니크 `(user_id, date)` 가 "같은 날 한 번"을 DB 가 직접 보장한다. 사용자 컬럼 방식은 `last_date` 비교를 guard 로 따로 걸어야 하고, 실수하면 같은 날 두 번 세어진다.
- 게스트 병합이 단순하다. 행을 옮기고 같은 날짜만 회원 것을 남기면 된다. 컬럼 방식은 두 계정의 연속 기록 가운데 무엇을 남길지 규칙이 따로 필요하다.
- 탈퇴·정리는 `DELETE` 한 줄이고, 사용자 행(결제 기록 보존을 위해 익명화만 하는 행)을 건드리지 않는다.
- 대가: 행이 쌓인다. 연속 판단에는 어제 행만 쓰므로 정리 작업이 40일 넘은 행을 지운다(사용자당 최대 약 40행).

**질문권 원장**: 지급은 `credit_ledger` 에 `reason='bonus'`, `source='free'`, `channel='system'`, `memo='출석 보상'`, `ref_type='attendance'`, `ref_id=<지급한 KST 날짜>` 로 남긴다. 광고 보상(`memo='광고 보상'`)과 memo 가 달라 광고 보상 하루 한도에 세이지 않는다.

## 비즈니스 규칙 & 엣지케이스

- **하루**: KST 0시 기준(`apps/api/src/lib/kst.ts` 의 `kstDate`). KST 23:59:59 와 다음 날 00:00:00 은 다른 날이고, UTC 자정(KST 09:00)은 같은 날이다.
- **연속 일수**: 어제(KST) 행이 있으면 어제 `streak + 1`, 없으면 1. 하루라도 빠지면 1부터 다시 센다.
- **주기**: `streak` 이 7의 배수인 날(7·14·21…일째)에 지급하고, 다음 날은 새 주기의 1일째다(`cycleDay = (streak - 1) % 7 + 1`). 연속 일수는 계속 늘어난다("14일째 출석 중").
- **같은 날 한 번**: `atomic()` 이 "오늘 행이 아직 없음"과 "어제 행의 연속 일수가 그대로"를 묶음 실행 시점에 다시 확인한다. 동시에 여러 요청이 와도 출석 1행·지급 1회이고, 늦은 요청은 다시 읽어 같은 출석을 돌려준다.
- **같은 주기에 한 번**: 오늘을 포함한 최근 7일 안에 출석 지급 원장(`ref_id` 날짜)이 없어야 준다. 정상 출석이면 7일에 한 번이라 걸리지 않고, 병합 등으로 연속 일수가 튄 경우를 막는다.
- **월 상한**: `ref_id` 가 이번 달(KST)인 출석 지급이 `ATTENDANCE_MONTHLY_CAP`(5)번 미만일 때만 준다. 걸리면 출석은 기록하고 `rewardSkipped: 'MONTHLY_CAP'` 로 안내한다. 정상 출석은 한 달에 최대 5번(1일이 7일째인 달)이라 이 상한은 이상한 경우의 안전장치다.
- 세 조건과 출석 행·잔액·원장 쓰기는 한 batch 다. 지급 쓰기는 커머스의 `writeFreeCredits` 를 써서 잔액(`credits = credits + 1`)과 원장 `balance_after` 를 기존 규칙대로 적는다.
- **게스트**: 출석하지 않는다(2026-12-15). `check` 가 사용자 행의 `provider` 를 읽어 `guest` 이면 403('출석 체크는 로그인한 뒤에 할 수 있어요.')으로 거절하고, 출석 행도 지급도 남기지 않는다. 그전에는 게스트도 출석하고 지급받았으므로 운영 DB 에는 게스트의 출석 행이 남아 있을 수 있다. 그 행은 로그인으로 기존 회원 계정에 합칠 때(`mergeGuestInto`) 회원으로 옮기고(같은 날짜는 회원 행을 남긴다), 받은 무상 질문권은 기존 규칙대로 회원 계정으로 넘어간다. 게스트를 회원으로 전환(가입)하면 같은 계정이라 그날부터 출석할 수 있고, 어제 행이 있으면 이어서 센다.
- **탈퇴**: 출석 행을 지운다. 지급 원장은 다른 원장과 같이 익명화한 사용자 행에 남는다.
- **정리**: 매일 08:00 KST `ops.cleanup` 이 40일(`ATTENDANCE_RETENTION_MS`)보다 오래된 날짜의 행을 지운다([ops.md](ops.md)).
- **관리자 집계**: 관리자 마케팅 화면(`/admin/marketing`)이 `attendance` 행으로 오늘·최근 7일 출석 수와 최근 30일 보상 지급 수를 숫자로만 보인다(`apps/api/src/modules/adminMarketing/service.ts`, [ads-analytics.md](ads-analytics.md)). 40일 넘은 행은 정리되므로 그보다 긴 기간은 셀 수 없다.
- 요청 수 제한은 일반 API 한도(IP 60초 120회)를 같이 쓴다. 웹은 사용자·날짜별로 한 번만 요청한다(TanStack Query 캐시).

## 주의사항 / 알려진 이슈

1. 해결(운영 반영): `apps/api/drizzle/0009_attendance.sql` 은 운영 D1 에 적용됐다(2026-12-14 `wrangler d1 migrations list --remote` 에 남은 마이그레이션 없음). 참고로 적용 전에 배포하면 `POST /attendance/check` 가 500 이고, 화면은 카드만 그리지 않는다(오늘의 운세는 그대로).
2. 해결(2026-12-15): **여러 게스트 계정**. 기기마다 게스트를 만들어 따로 출석하면 각자 보상을 받을 수 있었다. 로그인한 회원만 출석하게 바꾸면서 없어졌다.
3. **토스 미니앱**: 질문권이 없어 카드와 요청을 모두 끈다(`IS_TOSS`). 토스에 질문권을 넣을 때 다시 본다.
4. 화면을 연 채 KST 자정을 넘기면 다음에 오늘 화면을 열 때(날짜가 바뀐 쿼리 키) 새로 출석한다.
