# 아키텍처

전체 구조, 요청과 데이터가 흐르는 길, 외부 연동을 정리한다. 기능별 규칙은 [features/](./features)에, 설계 결정의 배경은 [decisions/](./decisions)에 있다.

## 0. 용어

| 말 | 뜻 |
|---|---|
| 게스트 | 가입하지 않은 사용자. 앱·웹이 세션이 필요해지면 서버가 게스트 계정을 만들고 토큰을 준다(`POST /auth/guest`). 사주 저장·상담·타로는 게스트로도 쓸 수 있지만 결제는 회원만 할 수 있다 |
| 회원 | 이메일이나 소셜 계정으로 가입한 사용자. 코드에서는 `provider !== 'guest'` 인 사용자다(`apps/web/src/lib/session.ts`) |
| 프로필 | 저장한 사주 한 사람분(이름·관계·출생 정보). 한 계정에 여러 명을 저장한다 |
| 규칙 기반 | 미리 써 둔 문안과 계산 결과를 정해진 규칙으로 엮어 만든 글. AI 없이 만들어진다 |
| AI 다듬기 | 규칙 기반 초안을 Anthropic Claude 모델이 문장만 고쳐 쓰는 일. 초안에 없는 사주 사실은 넣지 않게 지시한다 |
| 권한 키(entitlement) | 결제로 열린 것을 기록한 문자열. 예: `report:lifetime:<프로필 ID>`. 모양은 §4.4 |
| 질문권 | AI 상담·AI 꿈풀이에 1회씩 쓰는 이용권. 유상(돈 주고 산 것)과 무상(보상·운영 지급)을 나눠 기록한다 |
| 잠금(locked) | 유료 섹션의 본문을 빼고 사실 한 줄과 목차만 남긴 상태. 서버가 허용 목록으로 다시 만들어 내려보낸다(§4.2) |

## 1. 한눈에 보기

```
                     ┌──────────────────────────── apps/web ─────────────────────────────┐
  브라우저 / PWA ──▶  │ React 19 + Vite 7 + Tailwind v4 + React Router 7 + TanStack Query │
  iOS / Android ───▶  │  ├─ src/native: Capacitor 계층(보안 저장소·푸시·IAP·광고·뒤로가기)   │
  토스 미니앱(보류) ─▶ │  └─ src/toss: 토스 앱 안에서 도는 별도 빌드                         │
                     └──────────────┬─────────────────────────────────────────────────────┘
                                    │ REST /api/v1 (JSON, Bearer JWT, 쿠키 미사용)
                     ┌──────────────▼──────────── apps/api ──────────────────────────────┐
                     │ Hono: 백그라운드 범위 · secureHeaders · CORS · 1MB 제한 · 요청 수 제한 │
                     │ modules: auth · users · profiles · saju · fortune · compatibility · │
                     │   reports · chat · tarot · dream · zodiac · tojeong · taekil ·     │
                     │   commerce · rewards · push · mail · ops · config · toss · support │
                     │   attendance · compatInvites · dailyTicket · admin · adminContent ·│
                     │   adminCounseling · adminCredits · adminMarketing · adminOps ·     │
                     │   adminPersonas                                                    │
                     │ interpretation(규칙 기반 해석·콘텐츠)   ai(Claude, 키 있을 때만)     │
                     │ Drizzle ── D1(SQLite) · Queues(리포트 다듬기) · Cron(요약·지연·푸시) │
                     └──────┬───────────────────────────┬────────────────────────────────┘
                            │                           │ 외부 연동(키 없으면 목업 또는 꺼짐)
          ┌─────────────────▼──────┐   그로블(웹 결제) · 토스페이먼츠·포트원(대안) · App Store/Play
          │ packages/saju-core      │   카카오·네이버·구글·Apple 로그인 · FCM · Anthropic · 메일
          │ 순수 TS 사주 계산 엔진   │   Discord(운영 알림) · 토스(미니앱, 보류)
          └─────────────────────────┘
          packages/shared: API 계약(zod 스키마 + DTO 타입), web 과 api 가 같이 쓴다
          운영: Cloudflare Worker `dalbit-saju` 하나가 웹 정적 파일과 API 를 https://daldalsaju.com 에서 낸다
```

| 계층 | 기술 | 선택 이유 |
|---|---|---|
| 모노레포 | npm workspaces | 추가 도구 없이 엔진·계약을 프론트, 백엔드, 앱이 함께 쓴다 |
| 계산 엔진 | TypeScript, lunar-javascript(절기), korean-lunar-calendar(KASI 음력) | 프레임워크와 무관해서 서버·브라우저·앱 어디서나 같은 결과가 나온다 |
| 백엔드 | Hono, Drizzle ORM, Cloudflare D1(SQLite), jose, zod | Workers 에서 도는 가벼운 프레임워크이고 타입이 안전하다. 개발은 `wrangler dev` 의 로컬 D1, 테스트는 libSQL 인메모리 SQLite 라 DB 설치가 필요 없다 |
| 운영 | Cloudflare Workers(정적 파일과 API 를 Worker 하나로), D1, Queues, Cron Triggers, Rate Limiting | 서버 관리가 없고 Workers Paid(월 $5) 플랜 안에서 돈다. 웹과 API 가 같은 출처다 ([결정 기록](./decisions/2026-11-cloudflare-workers-d1.md)) |
| 프론트 | React 19, Vite 7, Tailwind v4, React Router 7, TanStack Query, Zustand | 모바일 배치 하나만 쓰는 SPA 를 Capacitor 로 그대로 앱에 옮긴다. PC 에서도 가운데 480px 틀에 모바일 화면을 보여 주고, 관리자 화면만 넓게 쓴다 ([결정 기록](./decisions/2026-12-mobile-frame.md)) |
| 앱 | Capacitor 8 | 웹 코드를 다시 쓰고 IAP·푸시 같은 네이티브 기능만 더한다 ([APP_PORTING.md](./APP_PORTING.md)) |
| AI | Anthropic Claude(`@anthropic-ai/sdk`) | 키가 있을 때만 리포트 문장 다듬기·상담·꿈풀이·택일 상세 다듬기·유료 타로 이야기에 쓴다. 키가 없으면 규칙 기반으로만 동작한다 |

## 2. 디렉터리

```
packages/saju-core/src   계산 엔진. calendar(시간대·태양시·절기·음양력) → chart(원국) → basics·relations·shinsal·elements·luck
                         fortune(점수만, 문장은 만들지 않음) · compatibility · tojeong · zodiac · astro · taekil(통서·날짜 유틸은 taekil-almanac)
                         lookup 은 신살·운 평가·택일이 함께 쓰는 조견표다(내부 모듈, index.ts 에서 내보내지 않음)
packages/shared/src      zod 요청 스키마 + 응답 DTO. 도메인별 파일에 정의하고 index.ts 가 다시 내보낸다 (dream/ 은 꿈해몽 사전 데이터)
apps/api/src
  worker.ts              Worker 진입점: fetch · scheduled(Cron) · queue(리포트 다듬기)
  app.ts / services.ts   Hono 앱 조립, 서비스 조립(DI)
  config/env.ts          env 검증과 기능 플래그(features.*)
  db/                    schema · client(D1) · atomic(원자적 쓰기) · local(테스트용 libSQL·Miniflare) · seed(상품)
  lib/                   alert(운영 알림·백그라운드 작업) · requestClaim(요청 멱등성) · kst(KST 날짜 계산) · tokens · password · http · errors
  modules/<도메인>/       routes.ts(HTTP) + service.ts(규칙). interpretation/ 은 해석 생성기와 콘텐츠 문안
                         큰 모듈은 역할별 파일로 나눈다(commerce 는 모듈 밖에서 service.ts 가 내보내는 이름만 쓴다)
                         commerce(rules · core · credits · entitlements · webhookEvents · webhooks · storeIap) · ops(labels · counters · retention · stats · dailySummary)
                         ai(prompts 지시문 · polish 리포트 다듬기 묶음 처리) · reports(polish 다듬기 작업)
  jobs/                  dailyPush.ts(08:00 KST 오늘의 운세 푸시) · dailyTicket.ts(20:00 KST 매일 저녁 질문권)
apps/api/drizzle         마이그레이션 SQL(0000~0021)
apps/api/wrangler.jsonc  Worker 설정: 정적 파일 · D1 · Queue · Cron · 요청 수 제한 · vars
apps/web/src             pages(큰 화면의 조각은 pages/<화면>/, 관리자 공용 조각은 pages/admin/ui.tsx) · components · hooks · lib(api·session·payments·analytics·share·platform·legal) · native · toss · i18n/ko.json
apps/web/scripts         prerender.mts(SEO 사전 렌더링) · convert-tarot.mjs(타로 카드 변환) · 토스 빌드 점검·캡처 스크립트
apps/web/android, ios    Capacitor 네이티브 프로젝트
e2e/                     Playwright 시나리오
```

### 2.1 화면 효과 (웹 공통)

화면 전체에 걸리는 움직임은 `apps/web/src/styles/index.css` 의 '인터랙션 효과' 절과 `apps/web/src/lib/motion.ts` 에 모아 둔다(2026-12-23 추가).

| 효과 | 구현 |
|---|---|
| 누름 반응 | 버튼·카드 링크를 누르는 동안 0.97배로 줄어든다(전역 CSS, `scale` 속성) |
| 카드 떠오름 | 상품·무료 카드·배너(`data-card`·`data-free-card`·`data-banner`)에 마우스를 올리면 4px 올라간다(터치 기기 제외) |
| 스크롤 등장 | 풀이 섹션(`ReadingSectionCard`)이 화면 아래에서 보이기 시작할 때 한 번 떠오른다(`useReveal`, `data-reveal`) |
| 화면 전환 | 경로가 바뀌면 새 화면이 220ms 동안 옅게 나타난다(`App.tsx` RootLayout, 투명도만 바꿔 고정 요소가 흔들리지 않는다) |
| 숫자·막대 | 궁합 점수가 0 에서 올라가고(`CountUp`), 점수 막대(`ScoreBar`)가 왼쪽에서 자란다 |
| 상담 대화 | 새 말풍선이 아래에서 올라오고, 답을 기다리는 동안 점 세 개가 움직인다 |

`prefers-reduced-motion` 이면 모두 끈다. 스크롤 등장은 처음부터 화면 안에 있는 요소에는 걸지 않고, 인쇄할 때는 CSS 가 숨김을 푼다. 테스트(jsdom)처럼 `matchMedia` 가 없는 환경은 움직임을 줄인 것으로 본다.

## 3. 요청 처리 흐름

`apps/api/src/app.ts` 의 미들웨어는 아래 순서로 실행된다.

1. **백그라운드 범위**: 요청의 `executionCtx.waitUntil` 을 `withBackground` 로 감싼다. 운영 알림처럼 응답을 늦추면 안 되는 작업은 `background(task)` 로 넘기고, Worker 는 응답 뒤에도 그 작업을 끝까지 실행한다. 테스트·Node 에는 executionCtx 가 없어서 작업을 모아 두었다가 `flushBackground()` 로 기다린다.
2. `secureHeaders`, CORS(`CORS_ORIGINS`, Capacitor 앱 출처 포함), 본문 1MB 제한.
3. `/api/v1` 아래: 요청 수 제한(운영에서만, 접속 IP 기준 60초 창으로 일반 120회, 인증 10회, 게스트 시작·토큰 갱신 60회, 관리자 60회. 결제 웹훅·스토어 알림·AdMob SSV 는 IP 제한에서 뺀다). 로그인한 요청의 응답에는 `Cache-Control: private, no-store` 를 붙인다.
4. 라우트별 인증: `authenticate`(토큰 필수, 게스트 토큰도 통과) 또는 `optionalAuth`(있으면 사용). 탈퇴한 계정의 토큰은 401 이다.
5. 오류: `AppError` 는 `{ error: { code, message, details } }` 로 응답한다. 처리하지 못한 오류는 로그를 남기고 운영 알림(`ops.serverError`)을 보낸 뒤 500 을 돌려준다. 코드 목록은 [API.md](./API.md) 머리말에 있다.

Worker 의 `scheduled` 와 `queue` 도 같은 백그라운드 범위 안에서 돈다. 예약 실행 내용은 [features/ops.md](./features/ops.md)에 있다.

## 4. 핵심 데이터 흐름

### 4.1 결과 먼저, 가입은 나중에
1. 비회원: `/input` → `/confirm`(`POST /saju/chart` 로 음양력·보정 확인) → `/result`(`POST /saju/reading`, 생년월일만 전송).
2. 저장·오늘의 운세·결제 시점에 웹의 `ensureSession()` 이 기기 ID 로 게스트 계정을 만든다.
3. 가입이나 소셜 로그인 때 게스트 토큰을 같이 보내면 같은 계정으로 전환되어 저장한 사주가 유지된다. 이미 있는 계정으로 로그인하면 게스트 데이터를 그 계정으로 합친다.
4. 결제는 회원만 할 수 있다(구매 내역 보존). 게스트가 결제하려 하면 로그인 화면으로 보낸 뒤 원래 위치로 돌아온다.

자세한 규칙: [features/auth.md](./features/auth.md), 배경: [결정 기록](./decisions/2026-10-guest-first.md).

### 4.2 해석 생성
`SajuChart`(엔진)를 `interpretation/reading.ts` 가 콘텐츠(일간 10·일주 60·오행·십신·12운성·신살·강약·용신·운세 템플릿)와 엮어 `ReadingSection[]` 으로 만든다.
- 무료·유료 구분은 서버가 한다. 권한이 없으면 `interpretation/lock.ts` 의 `lock()` 이 섹션을 허용 목록(`key`, `title`, `summary`, `paragraphs`, `toc`, `lockFact`, `locked`, `unlockProductId`, 신년운세 분야만 `score`)으로 다시 만들어 보내므로 클라이언트에서 우회할 수 없다. 본문을 잘라 쓰는 미리보기는 없고, 무료 원국이나 무료 화면에서 다시 셀 수 있는 사실 한 줄(`lockFact`)만 싣는다. `ReadingSection` 에 새 칸이 생겨도 `lock()` 에 적지 않으면 잠긴 응답에 실리지 않는다(2026-12-24, 사주 풀이·신년운세·궁합·타로 공통).
- 문장 선택은 날짜·출생시각으로 만든 시드(`hashSeed`)에 따른 결정적 선택이라서, 같은 날 같은 사람은 항상 같은 운세를 받는다.
- 유료 리포트는 규칙 기반 본문(수 ms)을 바로 저장·응답하고, AI 키가 있으면 Queue 에서 문장을 다듬어 같은 행을 최종본으로 바꾼다. 진행률과 담당 기한(lease)은 DB 에 둔다. 자세한 규칙: [features/reports.md](./features/reports.md).

### 4.3 결제
```
웹:  상품 선택 → POST /orders (서버가 금액 결정, 주문 ID 발급) → 결제창(그로블, 개발은 mock)
       → 결제사 웹훅 또는 POST /payments/confirm → 금액 재검증 → 원자적 batch: 주문 paid + 지급
       → 원래 읽던 화면(returnTo)으로 복귀
앱:  스토어 결제 → POST /payments/iap/verify → 스토어 서버 API 검증 → 거래 ID 로 멱등 지급 → 앱이 finish/consume
환불: 결제사 웹훅·스토어 알림·관리자 API → 지급분 회수 + 운영 알림
```
결제 전 중복 차단, 웹훅 멱등 처리, 환불 규칙은 [features/payments.md](./features/payments.md), 결제사별 연동 절차는 [PAYMENTS.md](./PAYMENTS.md).

### 4.4 권한(entitlement)과 질문권
- 상품의 `grants` 템플릿이 지급할 때 실제 키로 바뀐다: `report:lifetime:<profileId>`, `report:mini:<profileId>`, `report:yearly:<profileId>:2027`, `report:compatibility:<a>:<b>`(정렬), `report:compat_mini:<a>:<b>`(정렬, 관계별 미니 궁합), `ticket:compatibility:<orderId>`(1회권, 사용할 때 실제 키로 교환).
- 관리자 계정(`role=admin`)은 권한 키 없이 모든 유료 콘텐츠를 열고(`commerce.isPremium`), AI 상담·꿈풀이에서 질문권을 쓰지 않는다(`commerce.isAdmin`, 2026-12-13, 운영 점검용).
- 질문권: `users.credits`(합계) + `users.paidCredits`(유상분) + `credit_ledger`(원장, source=paid/free, channel=web/ios/android/toss/system). 사용할 때는 무상분부터 차감해서 환불할 수 있는 유상분을 남긴다.

## 5. 데이터 모델 (Drizzle, `apps/api/src/db/schema.ts`)

`users` · `user_identities`(나중에 연결한 소셜 로그인, 계정 연결 — [features/auth.md](./features/auth.md)) · `refresh_tokens`(해시 저장, 회전·재사용 탐지) · `password_resets` · `email_verifications`(가입 이메일 인증번호, 이메일·번호·토큰은 해시만) · `profiles`(출생 정보, 관계 `relation` 과 '직접 입력' 관계 이름 `relation_label`(0014) — [features/saju.md](./features/saju.md)) · `products` · `orders` · `credit_ledger` · `entitlements` · `compat_invites`(궁합 초대 링크, 초대한 사람·사주와 받은 사람·사주를 잇는 행, 링크 토큰은 해시만, 두 사주는 각자의 계정에 두고 결과는 볼 때마다 계산 — [features/compatibility.md](./features/compatibility.md#궁합-초대-링크)) · `attendance`(출석 체크, 사용자·KST 날짜당 한 행, 그날까지의 연속 일수와 그날 준 출석 보상 질문권 수, 40일 뒤 정리 — [features/attendance.md](./features/attendance.md)) · `inquiries`(문의하기, 사용자·유형·본문·연락받을 이메일(선택)·관련 주문(선택)·상태·답변, 게스트 포함, 로그인하면 회원으로 옮기고 탈퇴하면 지우며 처리를 마친 문의는 3년 뒤 정리 — [features/support.md](./features/support.md)) · `daily_free_chats`(쓰지 않는 표: 예전의 회원 오늘의 무료 질문 기록. 2026-12-15 에 매일 저녁 질문권으로 바꾸면서 새 행을 쓰지 않고, 남은 행은 7일 뒤 정리된다. 표는 지우지 않았다 — [features/ask.md](./features/ask.md) 「매일 저녁 질문권」) · `reports` · `chat_messages`(상담사별 대화, 질문 줄의 들어온 경로 `source` 와 답 줄의 답 종류 `reply_kind`(0018) — [features/ask.md](./features/ask.md) 「관리자 상담·페르소나 화면」) · `counselor_settings`(물어보기 상담사의 목록에 보이기, 상담사마다 한 행, 행이 없으면 보임, 바꾼 시각·관리자 ID) · `persona_evals`(관리자 말투 점검 기록: 상담사·모델·상태·실행 시각·관리자 ID·판정 요약·질문과 답 전문, 예시 질문만 써서 사용자 정보 없음, 정리하지 않음) · `tarot_readings` · `push_tokens` · `webhook_events`(결제 웹훅·스토어 알림 처리 기록, 요청 ID 선점, 광고 보상 거래 ID, 표시 행 `VOIDED`·`DUPLICATE_PAYMENT`·`DUPLICATE_EVENT`(이미 처리한 이벤트의 중복 수신, 30일 보관) — [features/ops.md](./features/ops.md)) · `app_meta`(카탈로그 해시) · `login_failures`(로그인 실패 잠금) · `ops_counters`(운영 집계·알림 묶음 창) · `cron_runs`(예약 실행 기록, 작업마다 시작·끝 시각·성공 여부·짧은 오류 이름, 결과를 돌려주는 작업은 결과 수치 `result`(0019, 매일 저녁 질문권의 대상·지급·건너뜀), 90일 뒤 정리, 관리자 운영 상태·질문권 화면이 읽는다 — [features/ops.md](./features/ops.md)) · `atomic_guards`(원자적 쓰기의 조건 확인용, 행은 남지 않음)

- 금액은 원 단위 정수, 시각은 epoch ms(`integer`), JSON 은 `text`(drizzle json 모드)다. ID 는 시간순 UUIDv7(`lib/ids.ts`)이라 같은 ms 에 만든 행도 순서대로 정렬된다.
- `reports_target_uq`: 같은 대상(사람·종류·연도·상대)의 리포트는 하나만 만든다(택일 제외). 결제 직후 미리 만들기와 첫 열람이 겹쳐도 한 번만 생성된다.
- 탈퇴하면 프로필·리포트·상담·타로 기록·출석 기록·문의·토큰을 바로 지우고, 결제 기록은 익명화한 사용자 행에 5년 보존한다(전자상거래법).

### 5.1 D1 동시성
D1 에는 BEGIN…COMMIT 대화형 트랜잭션이 없다. 대신 `db.batch` 는 한 번에 실행되고 한 문장이라도 실패하면 전체가 취소된다. `db/atomic.ts` 의 `atomic()` 은 이 성질로 낙관적 동시성 제어를 한다.
- 먼저 읽고 판단한 뒤, 모든 쓰기를 batch 하나로 실행한다. 궁합 초대 받기("초대가 대기·같은 토큰·기한 전")와 초대 만들기("연결 전 초대 수가 그대로")도 이 방식이다.
- batch 맨 앞에 판단의 전제를 다시 확인하는 문장(guard)을 둔다. 예: "주문이 아직 pending", "무상 질문권이 n 이상", "오늘 출석 행 없음·최근 7일 출석 지급 없음·이번 달 출석 지급 5번 미만", "매일 저녁 질문권 묶음의 회원이 모두 아직 대상(무상 잔액 2회 미만·오늘 지급 줄 없음)", "사용자별 구매 횟수 < 한도", "1회권이 아직 있음", "재설정 토큰 미사용", "가입 인증 토큰 미사용·만료 전", "같은 이메일 인증번호 60초 안 발송 없음·1시간 5번 미만". guard 는 `insert into atomic_guards select null where (조건) is not 1` 이라서 조건이 깨졌으면 NOT NULL 위반으로 batch 전체가 취소되고, 처음부터 다시 실행한다(최대 12번, 넘으면 409).
- 잔액은 상대 SQL(`credits = credits + ?`)로 갱신하고, 원장의 `balance_after` 는 같은 batch 안의 서브쿼리로 계산한다.
- 중복 생성은 유니크 인덱스와 `ON CONFLICT DO NOTHING` 으로 막는다(`reports_target_uq`, `webhook_events`, 광고 보상).
- 함정: drizzle 의 D1 batch 는 인자가 있는 원시 문장 ``db.run(sql`…`)`` 을 실행하지 못한다(drizzle 버그). batch 에 넣는 쓰기는 쿼리 빌더(`insert … select(sql)`, 값에 SQL 서브쿼리를 넣는 `values`)로 쓴다.
- 여러 사용자를 한 번에 쓰는 묶음 지급(매일 저녁 질문권, `modules/dailyTicket/service.ts`)은 사용자 ID 를 `IN (?, ?, …)` 으로 넘기지 않는다. D1 은 한 문장의 인자가 100개까지라서, ID 목록을 JSON 배열 인자 하나로 넘기고 `json_each` 로 푼다. 전제 확인은 "묶음의 모든 사용자가 아직 대상"을 한 문장으로 세고, 잔액은 상대 SQL 로 올린 뒤 같은 batch 의 `insert … select` 가 갱신된 잔액을 원장에 적는다.
- 회귀 테스트: `apps/api/test/concurrency.test.ts`. 실제 D1 로 돌리려면 `TEST_D1=1 npm test -w @saju/api`(CI 가 이 방식으로 한 번 더 돈다).

### 5.2 마이그레이션과 시드
- 스키마를 바꾸면 `npm run db:generate -w @saju/api`(drizzle-kit, dialect sqlite)로 `drizzle/*.sql` 을 만든다. 운영 적용은 `npm run db:migrate:remote -w @saju/api`, 로컬은 `npm run dev` 가 기동 전에 자동 적용한다.
- 함정: 첫 마이그레이션의 식(expression) 유니크 인덱스 `reports_target_uq` 는 drizzle-kit 이 식을 잘못 감싸서 손으로 고쳤다. 다시 생성할 때 확인한다.
- 지운 표: `0007_gifts.sql` 은 신년운세 선물하기의 `gifts` 표와 인덱스를 만들었고, 기능을 걷어내면서 `0010_drop_gifts.sql` 에서 표를 지웠다(SQLite 는 표를 지우면 그 인덱스도 함께 지운다). 운영에 이미 적용한 0007 은 고치거나 지우지 않고, 0010 은 배포한 뒤에 적용한다([decisions/2026-12-remove-gift.md](./decisions/2026-12-remove-gift.md)).
- `0021_friendly_wasp.sql` 은 `tarot_readings.focus`(켈틱 크로스의 고민 분야) 열을 더한다. 배포 전에 운영 D1 에 적용해야 하고, 적용했는지는 확인 필요다([features/tarot.md](./features/tarot.md)).
- 상품 시드: Worker 인스턴스마다 첫 요청 때 `app_meta` 의 `catalog_hash` 와 카탈로그 해시를 비교해서, 바뀌었을 때만 `products` 를 다시 넣는다(`db/seed.ts`).

## 6. 외부 연동과 운영 설정 상태 (2026-12-14, 분석 줄은 2026-12-23 에 고침)

기능이 켜지는 조건은 `apps/api/src/config/env.ts` 의 `features` 와 `GET /config` 응답(`modules/config/routes.ts`)이다. 키 목록과 발급처는 [ENV_KEYS.md](./ENV_KEYS.md).

| 연동 | 쓰는 곳 | 상태 | 켜지는 조건 |
|---|---|---|---|
| Anthropic | 상담·꿈풀이·리포트 다듬기·택일 상세(`ANTHROPIC_MODEL`, 기본 Haiku), 유료 타로 이야기(`ANTHROPIC_MODEL_PREMIUM`, 기본 Sonnet) | 켜짐 | `ANTHROPIC_API_KEY` |
| 그로블 | 웹 결제 | 켜짐(`PAYMENT_PROVIDER=groble`) | `GROBLE_WEBHOOK_SECRET` + `GROBLE_PRODUCT_LINKS` |
| 토스페이먼츠·포트원 | 웹 결제 대안 | 코드만 있음 | `PAYMENT_PROVIDER` 변경 + 각 키 |
| App Store·Google Play | 앱 인앱결제, 스토어 환불 알림 | 앱 출시 전 | Apple 키 4종, Google 키 2종 |
| 카카오·네이버·구글·Apple | 소셜 로그인 | 카카오·구글 켜짐(2026-12-09, 카카오는 닉네임만, `KAKAO_SCOPES` 미설정), 네이버 켜짐(검수 전이라 등록한 ID 만 로그인), Apple 꺼짐 | 제공자별 키 |
| Cloudflare Email Service(또는 Resend) | 비밀번호 재설정 메일, 가입 이메일 인증번호(켜지면 이메일 가입에 인증 필수) | 켜짐(2026-12-13, 발신 도메인 daldalsaju.com, 이메일 가입은 인증번호 필수) | `MAIL_FROM` + send_email 바인딩 `EMAIL`(또는 `RESEND_API_KEY`) |
| FCM | 오늘의 운세 푸시(앱 전용) | 꺼짐(키 없음) | FCM 키 3종 + `DAILY_PUSH_ENABLED=true`(설정됨) |
| AdSense·애드핏·AdMob | 웹 광고, 앱 보상형 광고 | 꺼짐 | 서버 `ADS_ENABLED` + 웹 빌드 `VITE_*` 키 |
| GA4·Cloudflare Web Analytics·메타·카카오 픽셀 | 분석, 쿠키 없는 방문 통계 | GA4 만 켜짐(2026-12-23 측정 ID 를 넣어 배포). Cloudflare Web Analytics 는 토큰 발급이 남았고, 두 픽셀은 키가 없어 꺼짐 | `VITE_GA4_MEASUREMENT_ID`·`VITE_CF_BEACON_TOKEN`·`VITE_META_PIXEL_ID`·`VITE_KAKAO_PIXEL_ID` |
| 카카오톡 공유 | 공유 | 켜짐(2026-12-09) | 웹 빌드 `VITE_KAKAO_JS_KEY` |
| Discord 웹훅 | 운영 알림·어제 요약 | 켜짐 | `OPS_ALERT_WEBHOOK_URL` |
| 토스 | 미니앱 로그인·결제·광고 | 보류 | Worker 의 `TOSS_MTLS` 바인딩(`wrangler.jsonc` 에 없음) |

그 밖의 설정: 가입 보너스 질문권 `SIGNUP_BONUS_CREDITS` 는 2026-12-24 에 1로 켜기로 결정해 `wrangler.jsonc` 의 vars 에 1을 넣었고(코드 기본값은 0, 운영 반영은 배포 뒤 확인 필요, [decisions/2026-12-paid-value-rebuild.md](./decisions/2026-12-paid-value-rebuild.md)), 문의 이메일 `SUPPORT_EMAIL` 은 들어 있다(2026-12-11). 운영자가 할 일과 상태는 [LAUNCH_TODO.md](./LAUNCH_TODO.md).

키가 없을 때의 원칙: 결제는 mock(운영 모드에서는 기동 차단), AI 는 규칙 기반, 나머지는 `NOT_CONFIGURED` 응답이나 화면에서 숨김으로 처리한다. 그래서 키 없이도 전체 흐름을 개발·테스트할 수 있다.

## 7. 플랫폼별 빌드

| 대상 | 명령 | 차이 |
|---|---|---|
| 웹 | `npm run build`(`vite build` + `prerender`) | `apps/web/dist`. Worker 가 정적 파일로 낸다. SEO 는 [features/seo.md](./features/seo.md) |
| Android·iOS | `npm run build:app:android -w @saju/web` / `build:app:ios` | `vite build --mode app` + `cap sync`. 세션 토큰은 Keychain/Keystore(`src/native/storage.ts`), 결제는 IAP. 절차는 [APP_PORTING.md](./APP_PORTING.md) |
| 토스 미니앱 | `npm run build:toss -w @saju/web` | `--mode toss`, 출력 `dist-toss`, 진입점 `src/toss/entry.ts`. 보류 중이며 [features/toss-miniapp.md](./features/toss-miniapp.md) |

플랫폼 판정은 `apps/web/src/lib/platform.ts`, 앱 쪽 연결 지점은 `apps/web/src/native/` 에 모여 있다.

## 8. 운영 구성

- **배포**: Worker `dalbit-saju` 하나가 웹과 API 를 함께 낸다. 웹은 Workers Static Assets(`apps/web/dist`)이고, 정적 파일에 없는 주소는 `not_found_handling: none` 이라 Worker 코드로 와서 화면 주소는 `index.html`(SPA fallback), `/assets/*`·확장자가 있는 파일 주소는 캐시하지 않는 404 를 낸다(`worker.ts` 의 `assetFallback`). `html_handling: drop-trailing-slash` 로 사전 렌더링한 `<경로>/index.html` 을 `/경로` 로 낸다. `/api/*` 와 `/health` 만 Worker 코드가 먼저 받는다(`assets.run_worker_first`). 같은 출처라 웹에는 CORS 가 필요 없고, `CORS_ORIGINS` 는 Capacitor 앱을 위해 둔다. 절차는 [DEPLOY.md](./DEPLOY.md).
- **Worker 진입점**(`src/worker.ts`): `fetch`(Hono 앱), `scheduled`(Cron), `queue`(리포트 다듬기, 큐 `dalbit-saju-jobs`, `max_batch_size` 1).
- **Cron**: `*/10 * * * *` 결제 확인 지연·묶음 알림 정리, `0 23 * * *`(08:00 KST) 어제 요약·집계 정리·오늘의 운세 푸시·토스 환불 확인, `0 11 * * *`(20:00 KST) 매일 저녁 질문권(`jobs/dailyTicket.ts`). 08:00 과 20:00 실행은 10분 작업을 하지 않는다(같은 시각의 `*/10` 실행이 따로 돈다). 실행마다 `cron_runs` 에 기록을 남긴다. 자세한 내용은 [features/ops.md](./features/ops.md).
- **운영 모드**(`NODE_ENV=production`): JWT 시크릿(32자 이상)이 있고 `PAYMENT_PROVIDER` 가 mock 이 아니어야 기동한다.
- Smart Placement(D1 가까이에서 실행)와 observability(로그)를 켜 두었다. 로그는 `npx wrangler tail dalbit-saju` 나 대시보드에서 본다.
- **백업·복구**: D1 Time Travel(최근 30일), [DEPLOY.md](./DEPLOY.md) §4.

## 9. 보안 원칙

- 결제 금액은 서버가 정하고 검증한다. 클라이언트 금액은 믿지 않고, 결제사 응답 금액도 다시 확인한다.
- 유료 콘텐츠는 서버에서 잘라서 응답한다. 프로필·리포트·주문은 소유자를 확인한다.
- refresh token 은 SHA-256 해시로 저장하고, 회전하다가 재사용이 탐지되면 그 사용자의 모든 세션을 폐기한다.
- 비밀번호는 scrypt, JWT 는 HS256(운영 시크릿 32자 이상 강제)이다. 보안 헤더는 Hono secureHeaders 와 정적 파일용 `apps/web/public/_headers` 가 맡는다. 입력은 zod 로 검증한다.
- 로그인 실패가 쌓이면 계정을 잠근다(`modules/auth/loginThrottle.ts`).
- 웹훅은 결제사별로 서명이나 재조회로 검증하고, 이벤트 ID 로 멱등 처리한다. 같은 요청의 재전송은 요청 ID(`lib/requestClaim.ts`)로 한 번만 처리한다.
- 오류는 화면에 그대로 보일 수 있으므로 한국어 안내만 내보낸다.
  - API: 처리하지 못한 예외는 500 "일시적인 오류가 발생했어요…"이고 원인은 서버 로그와 운영 알림에만 남긴다. zod·Hono 의 영어 기본 문구는 한국어 안내로 바꾸고(`lib/validate.ts` 의 `GENERIC_INPUT_MESSAGE`), 404 문구에 요청 경로를 넣지 않는다. 회귀 테스트: `apps/api/test/error-messages.test.ts`.
  - 웹: 루트 라우트의 `errorElement`(`pages/RouteErrorPage.tsx`)가 React Router 기본 오류 화면(오류 내용과 스택이 보임) 대신 안내와 새로 고침 버튼을 보여 준다. 배포 뒤 지워진 코드 조각을 불러오다 난 오류면 30초에 한 번까지 자동으로 새로 고침한다. API 클라이언트는 JSON 이 아닌 응답(Cloudflare 오류 페이지 등)과 영어 문구를 상태 코드별 안내로 바꾸고, 화면은 `friendlyMessage()` 로 한국어 오류만 보여 준다. 회귀 테스트: `apps/web/src/lib/__tests__/errors.test.tsx`.
  - 정적 파일: 소스맵을 만들지 않고(`vite.config.ts`), 없는 경로는 내용을 드러내지 않는다. 화면 주소(`/.env`, `/.git/config` 처럼 확장자 꼴이 아닌 것 포함)는 앱 첫 화면 HTML, 없는 코드 조각(`/assets/*`)과 확장자가 있는 파일 주소는 캐시하지 않는 404 다.
- 점검 이력은 [SECURITY_REVIEW.md](./SECURITY_REVIEW.md).
