# 계정 · 인증

## 목적

"결과 먼저, 가입은 나중에"를 지키면서 결제한 내역은 잃지 않게 하는 것이 목적이다. 처음 온 사용자는 가입 없이 게스트 계정으로 사주 저장·상담·타로를 쓰고, 결제하려는 순간에 회원으로 바꾼다. 결제를 회원에게만 허용하는 이유는 게스트 계정이 기기 ID 에 묶여 있어서 기기를 바꾸거나 저장소를 지우면 산 것을 되찾을 길이 없기 때문이다.

토큰은 `Authorization: Bearer` 로만 주고받고 쿠키는 쓰지 않는다. 같은 API 를 웹과 Capacitor 앱이 함께 쓰기 위해서다. 전체 흐름 속 위치는 [../architecture.md](../architecture.md) 「결과 먼저, 가입은 나중에」를 본다.

| 기능 | 운영 상태 (FEATURES.md §0.2 기준, 2026-11-25) |
|---|---|
| 게스트 · 이메일 가입·로그인 · 비밀번호 변경 · 탈퇴 · 로그인 실패 잠금 | 운영 중 |
| 소셜 로그인 4종(카카오·네이버·구글·Apple) | 운영은 카카오·네이버·구글 켜짐(2026-12-09). 네이버는 검수 전이라 멤버로 등록한 ID 만 로그인된다([../LAUNCH_TODO.md](../LAUNCH_TODO.md)). Apple 은 키가 없어 버튼이 보이지 않음 |
| 카카오 이메일 받기(`KAKAO_SCOPES`, `features.kakaoEmail`) | 코드 완료(2026-12-12). 운영은 꺼짐(닉네임만): 콘솔에서 비즈 앱 전환·이메일 동의항목을 켠 뒤 `KAKAO_SCOPES=profile_nickname,account_email` 을 넣으면 켜진다([../AUTH_PUSH.md](../AUTH_PUSH.md) 3-1) |
| 계정 연결(마이 > 설정 > 로그인 방법) · 같은 이메일 안내 · 최근 로그인 표시 | 운영 중(2026-12-09). 아래 「계정 연결」 |
| 비밀번호 재설정 메일(Cloudflare Email Service 또는 Resend) | 켜짐(2026-12-13). 발신 도메인 daldalsaju.com 을 Cloudflare Email Sending 에 등록하고 `MAIL_FROM` 을 넣었다. 그래서 이메일 가입에 인증번호 확인이 필수다 |
| 가입 이메일 인증(인증번호 6자리) | 운영 중(2026-12-13 메일을 켜면서 필수가 됐다). 메일이 꺼져 있던 동안은 이메일 가입이 인증 없이 됐다 |
| 관리자 계정 전체 이용 | 운영 중(2026-12-13). 아래 「관리자 계정」 |
| 앱의 토큰 보안 저장(Keychain·Keystore) · 앱 id_token 로그인 | 앱 전용(앱 출시 전) |
| 토스 로그인(`POST /auth/toss`) | 보류. [toss-miniapp.md](./toss-miniapp.md) |

## 사용자 흐름

| 화면 | 주소 | 들어오는 곳 |
|---|---|---|
| 로그인 · 가입 | `/login`, `/signup` | 머리말 ☰ 마이페이지 패널(첫 화면·하단 탭 첫 화면, `?next=` 지금 화면), 마이, 결제 시도(`?next=…&reason=purchase`) |
| 비밀번호 찾기 · 재설정 | `/password/forgot`, `/password/reset?token=` | 로그인 화면 링크, 메일 링크 |
| 소셜 로그인 복귀 | `/auth/callback/:provider` | 제공자 동의 화면 |
| 마이 | `/my` | 계정 요약·저장한 사주·내 활동 |
| 설정 | `/my/settings` | 마이 오른쪽 위 톱니바퀴, 내 활동의 '설정', 마이페이지 패널의 '설정'. 로그인 방법·비밀번호 변경(이메일 계정만 보임)·로그아웃·탈퇴 |

1. **게스트 시작**: 탭 화면에 들어오거나 저장·오늘의 운세처럼 서버 데이터가 필요해지면 웹의 `ensureSession()` 이 기기 ID(`crypto.randomUUID`, 저장소에 보관)로 `POST /auth/guest` 를 부른다. 같은 기기 ID 는 같은 게스트를 돌려받는다. 동시에 여러 곳에서 불러도 요청은 하나로 합치고, 서버도 같은 기기의 첫 요청이 겹쳐 게스트가 둘 생기면 먼저 만든 하나만 남긴다(「게스트 시작이 겹칠 때」).
2. **가입**: 게스트 토큰을 붙인 채 가입하면 그 게스트 행을 회원으로 바꾼다. 사용자 ID 가 그대로라 저장한 사주와 기록이 남는다. 메일이 켜져 있으면(`/config` 의 `auth.emailVerification`) 가입 화면에서 이메일을 넣고 "인증번호 받기" → 메일로 온 6자리 입력 → "확인" 으로 인증해야 가입 버튼이 켜진다(「가입 이메일 인증」). 소셜 로그인은 제공자가 검증한 이메일만 저장하므로 따로 인증하지 않는다.
3. **기존 계정으로 로그인**: 게스트 토큰을 붙인 채 이미 있는 계정으로 로그인하면 게스트 데이터를 그 계정으로 옮기고 게스트를 정리한다(`mergeGuestInto`).
4. **결제 시도**: 회원이 아니면 웹이 결제 전에 `/login?next=…&reason=purchase` 로 보내고, 로그인 뒤 원래 화면으로 돌아온다. 결제 규칙은 [payments.md](./payments.md).
5. **소셜 로그인(웹, code 방식)**: 웹이 8자 이상 난수 `state` 를 저장소에 두고 `GET /auth/oauth/:provider/authorize` 로 받은 주소로 이동한다. 콜백 화면은 돌아온 `state` 가 저장한 값과 같을 때만 `POST /auth/oauth/:provider/callback` 을 부른다(로그인 CSRF 방지). 로그인·가입 화면은 `/config` 의 `socialLogin` 이 켜진 제공자 버튼만 그린다. 켜진 제공자가 하나라도 있으면 소셜 버튼을 먼저 보여 주고, 이메일 칸은 '이메일로 로그인'·'이메일로 가입하기' 버튼을 눌러야 열린다(켜진 제공자가 없거나 설정을 못 읽으면 바로 보인다). 소셜 로그인은 처음이면 동의 체크 칸 없이 바로 가입되므로, 카드 맨 아래에 이용약관·개인정보 처리방침에 동의하는 것으로 본다는 안내를 둔다(`e2e/auth-entry.spec.ts`).
6. **소셜 로그인(앱, id_token 방식)**: iOS Sign in with Apple 이나 Google Sign-In SDK 가 받은 `idToken` 을 콜백 본문에 넣으면 서버는 코드 교환 없이 서명·`iss`·`aud`·`exp` 만 검증한다. 공용 스키마에서 `code` 가 필수라 SDK 의 authorizationCode 나 아무 문자열을 넣는다. 카카오·네이버 SDK 의 access token 방식은 서버가 받지 않는다. 이 방식의 Apple 로그인은 Apple refresh_token 을 받지 못한다(알려진 이슈 6번).
7. **Apple 웹 로그인**: 이름·이메일을 요청하면 Apple 이 결과를 form_post 로 보내므로 서버의 `POST /auth/oauth/apple/form-post` 가 받아 웹 콜백으로 302 한다. 이름은 최초 로그인 때 한 번만 온다.
8. **비밀번호 찾기·재설정**: 메일이 켜져 있으면 이메일을 받아 30분짜리 일회용 링크를 보낸다. 메일이 꺼져 있으면 웹은 폼 대신 문의 안내를 보여 준다. 문의처는 `SUPPORT_EMAIL` 다음 `VITE_BIZ_EMAIL` 순서로 고른다.
9. **비밀번호 변경**: 설정에서 현재 비밀번호를 확인한 뒤 바꾼다. 다른 기기의 로그인은 끊기고, 지금 기기는 응답으로 받은 새 토큰으로 이어진다.
10. **로그아웃·탈퇴**: 로그아웃은 푸시 토큰 해제와 refresh token 폐기 뒤 세션을 지운다(`hooks/useLogout.ts`, 설정 화면과 마이페이지 패널이 같이 쓴다). 로그아웃과 탈퇴는 이 기기에 남은 생년월일 입력값(`yd.birthDraft`)과 오늘 뽑은 운세 기록(`yd.fortuneDraw`)도 지운다(`clearDeviceSaju`, 2026-12-15). 토정비결에 넣은 생년월일·쓰던 타로 질문·상담 맞춤 정보·마지막으로 고른 사주·마지막 꿈풀이도 함께 지우고, 화면 테마·글자 크기·기기 식별값·최근 로그인 방법은 남긴다. 같은 기기를 다음에 쓰는 사람에게 앞사람의 운세가 보이지 않게 하려는 것이다. 탈퇴는 설정 화면 아래에서 하고, 마이페이지 패널의 '회원탈퇴'는 설정 화면으로 가면서 탈퇴 확인 창을 바로 연다(앱 심사 요건: [../APP_PORTING.md](../APP_PORTING.md) §11.2).

키 발급·콘솔 등록·Redirect URI 설정 절차는 옮기지 않는다. [../AUTH_PUSH.md](../AUTH_PUSH.md) §1~§4 와 [../ENV_KEYS.md](../ENV_KEYS.md) §4·§6 을 본다.

### 마이·설정 화면(2026-12-11 정리)

- 마이(`/my`): 계정 요약(이름·로그인 방법·질문권·출석 안내, 관리자는 '관리자 · 전체 이용' 배지), 저장한 사주(본인 사주가 없으면 목록 맨 위에 '나(본인)' 자리와 '등록하기' 버튼, `/profiles/new?save=1&relation=self&next=/my`), 질문권 칸과 출석 보상 안내는 회원에게만 보이고(2026-12-15, 로그인 전에는 로그인·가입 안내만), 내 활동(보관함·결제 내역·구매·타로 기록·전체 운세·관리자는 운영 통계·설정)만 둔다. 사주 기초·만세력·꿈해몽 같은 콘텐츠 메뉴는 전체 운세(`/menu`)에 있으므로 마이에서 뺐다.
- 설정(`/my/settings`, 마이 오른쪽 위 톱니바퀴): 화면 테마·글자 크기, 알림(앱만), 계정(로그인 방법·비밀번호 변경), 고객센터(문의하기 `/support`, 이메일), 약관·정책 네 문서, 로그아웃·탈퇴. 토스 미니앱에는 화면 테마·알림·로그인 방법·로그아웃·고객센터가 없다. 이동 상태(`state.confirmDelete`)를 받고 들어오면 탈퇴 확인 창을 바로 열고, 상태를 비워 새로고침 때 다시 열리지 않게 한다.

### 로그인 진입점 — 머리말 버튼과 마이페이지 패널(2026-12-13)

- 첫 화면(`/`) 머리말 오른쪽의 로그인·회원가입(회원은 '내 운세') 버튼을 없애고, 하단 탭 첫 화면들과 같은 버튼 묶음(`components/HeaderActions.tsx`)으로 바꿨다. 로그인·회원가입은 ☰ 로 여는 마이페이지 패널(`components/MyDrawer.tsx`) 맨 위에 있다. 경쟁 서비스(사주아이) 머리말의 구조만 참고했고 그림·문구·배색은 쓰지 않았다.
- 패널의 로그인 상태: 회원은 '카카오 로그인'처럼 로그인 방법, 이름, 이메일(있을 때). 게스트·로그아웃 상태는 안내 한 줄과 로그인·회원가입 버튼이고, 두 버튼은 `?next=` 로 지금 화면을 넘겨 로그인 뒤 돌아온다. 토스 미니앱은 토스 계정 안내만 보인다(로그인 화면이 없다).
- 회원일 때만 패널 아래에 로그아웃(토스 미니앱은 없음)·회원탈퇴가 있다. 화면 구성은 [saju.md](saju.md#마이페이지-패널)를 본다.

## 관련 파일

- 서버 라우트·서비스: `apps/api/src/modules/auth/routes.ts`, `apps/api/src/modules/auth/service.ts`(토큰 발급·회전, 재설정, 변경), `apps/api/src/modules/auth/emailVerification.ts`(가입 이메일 인증번호·토큰), `apps/api/src/modules/auth/oauth.ts`(제공자 4종), `apps/api/src/modules/auth/loginThrottle.ts`
- 사용자: `apps/api/src/modules/users/service.ts`(`createGuest`, `createEmailUser`, `upsertSocialUser`, `mergeGuestInto`, `deleteAccount`)
- 메일: `apps/api/src/modules/mail/service.ts`
- 토큰·비밀번호: `apps/api/src/lib/tokens.ts`, `apps/api/src/lib/password.ts`
- 인증 미들웨어와 요청 수 제한: `apps/api/src/app.ts`(`authenticate`, `optionalAuth`, `authLimit`), `apps/api/src/lib/http.ts`, `apps/api/wrangler.jsonc`(`ratelimits`)
- 스키마·마이그레이션: `apps/api/src/db/schema.ts`, `apps/api/drizzle/0001_login_failures.sql`, `apps/api/drizzle/0003_refresh_token_replaced_by.sql`, `apps/api/drizzle/0004_ops_alerts.sql`, `apps/api/drizzle/0005_guest_device_tarot_snapshot.sql`(게스트 기기 부분 유니크), `apps/api/drizzle/0006_email_verifications.sql`, `apps/api/drizzle/0012_remarkable_red_wolf.sql`(`user_identities`)
- 관리자 계정 전체 이용: `apps/api/src/modules/commerce/entitlements.ts`(`isPremium`, `isAdmin`), 테스트 `apps/api/test/ask-chat.test.ts`('관리자는 모든 기능을 연다')
- 토스 로그인(보류): `apps/api/src/modules/toss/auth.ts`
- 웹: `apps/web/src/lib/session.ts`, `apps/web/src/lib/api.ts`(401 재시도·refresh), `apps/web/src/pages/AuthPages.tsx`, `apps/web/src/pages/auth/`(`EmailVerifyField.tsx`·`SocialButtons.tsx`), `apps/web/src/pages/PasswordPages.tsx`, `apps/web/src/pages/MyPage.tsx`(계정 요약·저장한 사주·내 활동), `apps/web/src/pages/SettingsPage.tsx`(로그인 방법·비밀번호 변경·로그아웃·탈퇴), `apps/web/src/hooks/useLogout.ts`(로그아웃 공용), `apps/web/src/components/HeaderActions.tsx`·`MyDrawer.tsx`(머리말 버튼·마이페이지 패널), `apps/web/src/hooks/usePurchase.ts`
- 앱: `apps/web/src/native/storage.ts`(세션 보안 저장)
- 테스트: `apps/api/test/login-throttle.test.ts`, `password.test.ts`, `email-verification.test.ts`, `oauth-push.test.ts`(카카오 요청 범위 파싱·이메일 확인 표시 포함), `kakao-email.test.ts`(카카오 이메일 저장·채우기·충돌·관리자 표시), `account-link.test.ts`, `security.test.ts`, `idempotency.test.ts`, `concurrency.test.ts`(게스트 시작 경쟁 포함), `rate-limit.test.ts`, `mail-binding.test.ts`(Cloudflare Email Service 바인딩 길), `security-hardening.test.ts`, `toss-auth.test.ts`(토스 로그인, 보류), `apps/web/src/native/__tests__/storage.test.ts`, `apps/web/src/pages/__tests__/AuthPages.test.tsx`(가입 화면 인증 흐름), `apps/web/src/components/__tests__/HeaderActions.test.tsx`·`e2e/header-actions.spec.ts`(패널의 게스트·회원별 내용, 회원탈퇴 연결)

## API / 데이터 모델

요청·응답 형식은 [../API.md](../API.md) 「인증 · 회원」 표를 본다. 여기서는 데이터가 왜 그런 모양인지만 적는다.

- `users.provider`: `guest | email | kakao | naver | google | apple | toss`. 회원 판정은 `provider !== 'guest'` 다. `(provider, provider_user_id)` 와 `email` 은 유니크다.
- `users.role`: `user`(기본) 또는 `admin`. 코드에는 `admin` 으로 바꾸는 경로가 없어 가입·로그인으로는 생기지 않는다. access token 의 `role` 에도 들어가므로 바꾼 뒤에는 토큰을 새로 받아야 `/admin` API 가 열린다. 웹은 사용자 정보의 `role` 로 관리자 메뉴·배지를 고른다.
- `users.provider_refresh_token`: Apple 회원 탈퇴 때 토큰 철회에 쓰는 Apple refresh_token 이다.
- `users.registered_at`: 회원이 된 시각이다. 게스트는 null 이고, 게스트에서 전환하면 전환 시각이 들어간다. 운영 요약의 가입 수를 세는 데 쓴다.
- `users.email_verified_at`: 가입 때 인증번호 확인을 거친 시각이다. 메일이 꺼져 있을 때 가입한 계정, 소셜·게스트 계정은 null 이다.
- `users.deleted_at`: 탈퇴·병합으로 정리된 행이다. 행을 지우지 않는 이유는 주문과 질문권 원장이 이 행을 참조하기 때문이다.
- `user_identities`: 나중에 연결한 소셜 로그인(계정 연결). 처음 가입한 방법은 `users.provider`·`provider_user_id` 에 그대로 있다. `(provider, provider_user_id)` 는 유니크(한 소셜 계정은 한 회원에만), `(user_id, provider)` 도 유니크(회원은 제공자마다 하나)다. 탈퇴 때 지운다(회원 행을 지우지 않으므로 cascade 에 기대지 않는다).
- `refresh_tokens`: 원문 대신 SHA-256 해시만 저장한다. `replaced_by` 는 회전할 때 이어 받은 토큰 행 ID 로, 동시 갱신과 탈취를 구분하는 데 쓴다.
- `password_resets`: 토큰 해시, 만료 시각, 사용 시각을 둔다.
- `email_verifications`: 인증번호를 보낼 때마다 한 행. 정규화한 이메일의 SHA-256(`email_hash`), 인증번호의 HMAC-SHA256(`code_hash`, 서버 비밀 `JWT_ACCESS_SECRET` 과 행 ID 를 섞는다), 시도 횟수, 만료(발송 + 10분), 발송·인증 시각, 가입용 토큰의 SHA-256(`token_hash`, 유니크)과 만료(인증 + 30분), 사용 시각을 둔다. 이메일·인증번호·토큰 원문은 저장하지 않는다. 사용자와 연결하지 않으므로 탈퇴 때 지울 것이 없고, 매일 정리 작업이 인증번호와 토큰이 모두 만료되고 하루 지난 행을 지운다.
- `login_failures`: 이메일 원문 대신 정규화한 이메일의 SHA-256 을 키로 실패 횟수와 집계 창 시작 시각을 둔다.
- access token 은 HS256 JWT(`iss=saju-api`, `sub`, `role`, `provider`)이고 운영에서는 시크릿이 32자 이상이어야 기동한다.

## 비즈니스 규칙 & 엣지케이스

**입력 한도**: 이메일 120자, 비밀번호 8~72자, 닉네임 1~20자, 기기 ID 8~128자다. 게스트 닉네임은 '별빛1234' 같은 임의 값이다. 이미 있는 이메일로 가입하면 409 "이미 가입된 이메일이에요" 다. 가입 여부가 드러나지만 사용성을 위해 받아들였다([../SECURITY_REVIEW.md](../SECURITY_REVIEW.md) 운영 점검의 수용 항목).

**메일 발송**: `MAIL_FROM` 과 보내는 길 하나가 있어야 켜진다(`features.mail`). Worker 의 Cloudflare Email Service 바인딩(`EMAIL`, `wrangler.jsonc` 의 `send_email`)이 있으면 그 길로, 없으면 `RESEND_API_KEY` 로 Resend HTTPS API 를 쓴다. 바인딩은 문자열 설정이 아니라서 `buildApp` 이 주입된 `deps.sendEmail` 을 보고 `features.mail` 에 반영한다(`config/env.ts` 의 `withBindings`). Cloudflare 길에서는 `MAIL_FROM`(`달달사주 <no-reply@…>`)을 `{ email, name }` 으로 바꿔 보내고, 실패하면 오류의 `code`(`E_SENDER_NOT_VERIFIED` 등)만 남긴다. 받는 사람 주소는 오류·로그에 넣지 않는다. 꺼져 있을 때 501 `NOT_CONFIGURED` 의 `details.envKeys` 는 `['MAIL_FROM','EMAIL','RESEND_API_KEY']` 다. 켜는 절차는 [../ENV_KEYS.md](../ENV_KEYS.md) §6.

**가입 이메일 인증**: 메일(`features.mail`)이 켜져 있을 때만 필수다. 꺼져 있으면 인증 단계 없이 지금처럼 가입되고(보낸 토큰은 무시), 인증 API 두 개는 501 `NOT_CONFIGURED` 다. 메일 설정이 없는 환경(로컬, 2026-12-13 전의 운영)에서 아무도 가입하지 못하는 일을 막기 위해서다.

- 인증번호 보내기(`POST /auth/email/send-code`): 이미 가입된 이메일은 409 "이미 가입된 이메일이에요."(가입과 같은 문구, 가입 여부 노출은 가입과 같은 이유로 받아들인다). 번호는 `crypto` 난수로 000000~999999 를 고르게 뽑고(앞자리 0 허용) 10분 유효하다. 같은 이메일은 60초 간격, 1시간에 5번까지 보낼 수 있고 넘으면 429 와 `details.retryAfterSec` 를 준다. 간격·횟수 확인과 행 저장은 `atomic` 한 묶음이라 같은 이메일로 동시에 요청해도 한 통만 간다. 메일 발송이 실패하면 그 행을 지우고(횟수에 세지 않음) 502 를 준다.
- 인증번호 확인(`POST /auth/email/verify-code`): 그 이메일의 가장 최근 행만 본다. 새로 보내면 이전 번호는 쓸 수 없다. 비교 전에 시도 횟수를 조건부 갱신(`attempts < 5` 이고 더 최근 행이 없을 때만 +1)으로 먼저 세므로, 동시에 여러 번 보내도 한 번호로는 5번까지만 비교한다. 비교는 HMAC 끼리 상수 시간(`timingSafeEqual`)으로 한다. 틀리면 400 "인증번호가 맞지 않아요. N번 더 입력할 수 있어요."(`details.remainingAttempts`), 5번째로 틀리면 그 번호는 끝이고 새로 받아야 한다. 맞으면 32바이트 일회용 토큰을 만들어 해시만 저장하고 30분 동안 쓸 수 있게 돌려준다. 같은 번호로 다시 확인하면 토큰을 새로 만들고 이전 토큰은 쓸 수 없게 된다.
- 가입(`POST /auth/signup`): 메일이 켜져 있으면 `emailVerificationToken` 이 필수다. 없으면 400(`details.emailVerification='required'`), 다른 이메일의 토큰·만료·이미 쓴 토큰은 400(`details.emailVerification='invalid'`)이다. 토큰 소비(`used_at`)와 사용자 생성(또는 게스트 전환)을 `atomic` 한 묶음으로 실행하고 "토큰이 아직 안 쓰였고 만료 전"을 guard 로 확인한다. 같은 토큰으로 동시에 가입해도 한 번만 201 이고 나머지는 400 이나 409 다. 같은 이메일을 두 번 인증해 다른 토큰으로 동시에 가입하면 이메일 유니크 위반으로 한쪽 묶음 전체(토큰 소비 포함)가 취소되고 409 다. 인증을 거쳐 만든 계정에는 `users.email_verified_at` 을 적는다.
- 웹: 이메일 칸 옆 "인증번호 받기" → 인증번호 칸(숫자 키패드 `inputMode=numeric`, `autoComplete=one-time-code`) + "확인" + 남은 시간(10:00 부터) + "다시 받기"(60초 뒤 켜짐). 확인되면 이메일 칸을 잠그고 "인증됐어요" 를 보이며, "이메일 바꾸기" 로 처음부터 다시 한다. 인증 전에는 가입 버튼이 꺼져 있다. 서버가 `required`·`invalid` 로 거절하면 인증 칸을 처음 상태로 되돌린다(설정을 늦게 읽은 경우도 이 경로로 인증 칸이 나타난다). 오류는 서버 문구를 그대로 보여 준다.
- 로그·운영 알림에는 이메일·인증번호를 남기지 않는다(발송 실패 로그는 메일 주소처럼 보이는 글을 지운다).
- 테스트 환경에서는 인증 메일도 `mail.outbox` 에 쌓이고, 테스트는 본문에서 번호를 읽는다. 바인딩 길은 테스트가 넣은 가짜 send 함수를 부른 뒤 outbox 에도 쌓는다(`mail-binding.test.ts`). 만료·발송 간격은 시계를 돌리지 않고 행의 시각을 앞당겨 확인한다.

**게스트 시작이 겹칠 때**: 살아 있는 게스트의 `device_id` 에 부분 유니크 인덱스(`users_guest_device_uq`, `provider='guest' AND deleted_at IS NULL`)가 있다. 같은 기기의 첫 요청이 동시에 오면 나중 저장은 `ON CONFLICT DO NOTHING` 으로 건너뛰고, `createGuest` 가 먼저 만든 게스트를 돌려준다. 겹친 요청 모두가 같은 계정을 받는다. 게스트가 회원으로 전환되거나 병합·탈퇴되면 조건에서 빠지므로 같은 기기에서 새 게스트를 만들 수 있다.

**게스트 전환은 한 번만 일어난다**: `convertGuest` 는 "아직 게스트이고 삭제되지 않았을 때만" 조건부로 바꾸고, 바꿨을 때만 가입 보너스(`SIGNUP_BONUS_CREDITS`)를 준다. 가입 보너스는 설정값이 1 이상일 때 가입 즉시 그 수만큼 주는 무상 질문권이고, 2026-12-24 에 1로 켜기로 결정했으며 실제 값은 운영 설정을 따른다(저장소의 `wrangler.jsonc` 에는 아직 값이 없어 기본값 0이고 배포 때 바꾼다, [ask.md](ask.md) 「가입 보너스」). 가입 버튼을 두 번 눌러 요청이 겹치면 한쪽은 201, 다른 쪽은 409 다.

**소셜 계정과 이메일**: 같은 제공자·같은 사용자 ID 의 회원이 있으면 그 계정으로 로그인한다(처음 가입한 방법 `users` 와 연결한 방법 `user_identities` 를 모두 본다). 처음 보는 소셜 계정인데 받은 이메일로 이미 가입한 회원이 있으면 새 계정을 만들지 않고 409 `EMAIL_REGISTERED`(`details.provider` = 그 회원이 가입한 방법)로 "이 이메일은 이미 카카오로 가입돼 있어요. 카카오로 로그인한 뒤 마이 > 설정 > 로그인 방법에서 네이버 연결을 눌러 주세요" 같은 안내를 준다. 자동으로 합치지는 않는다: 남이 내 이메일을 적은 소셜 계정으로 내 계정에 들어오는 것을 막기 위해서다. 2026-12-09 전에는 이메일을 비운 새 계정을 만들어 같은 사람의 계정이 로그인 방법마다 갈라졌다. 이메일은 검증된 것만 저장한다(구글 `email_verified`, 카카오 `is_email_valid`·`is_email_verified` 가 둘 다 `true`, 빠졌거나 `false` 면 버린다). 카카오 이메일은 요청 범위(`KAKAO_SCOPES`, 기본 `profile_nickname`)에 `account_email` 이 있을 때(`features.kakaoEmail`)만 쓴다. 콘솔에 켜지 않은 동의항목을 요청하면 카카오가 `KOE205` 로 로그인을 막기 때문에 범위는 설정값으로 두고, 기본값은 비즈 앱이 아니어도 되는 닉네임만이다. **비어 있는 이메일 채우기**(2026-12-12): 이미 있는 소셜 회원(처음 가입한 방법이든 연결한 방법이든)이 검증된 이메일과 함께 다시 로그인하고 그 회원의 이메일이 비어 있으면 채운다. 카카오 이메일을 나중에 켜면 기존 카카오 회원의 이메일이 이렇게 채워진다. 그 이메일을 다른 계정이 쓰고 있으면(확인과 저장 사이에 다른 가입이 끼어들어 유니크 위반이 나는 경우 포함) 채우지 않고 로그인만 한다. 이미 이메일이 있으면 덮어쓰지 않는다. 새 계정과 달리 409 로 막지 않는 이유는 이미 그 소셜 계정의 주인이 확인된 회원이라 로그인을 막을 까닭이 없고, 합치지 않으므로 다른 계정에 들어갈 길도 생기지 않기 때문이다. 같은 소셜 계정의 첫 로그인이 동시에 두 번 오면 유니크 충돌이 난 쪽이 먼저 만든 계정으로 로그인한다. 소셜 로그인 실패는 401 "카카오 로그인에 실패했어요…" 형태이고 원인은 서버 로그에만 남긴다. 외부 호출 제한 시간은 10초다.

**계정 연결**(2026-12-09): 한 사람이 카카오·네이버·구글로 따로 들어와 계정이 갈라지면 산 콘텐츠가 다른 계정에 남아 보이지 않는다. 국내 서비스에서 흔한 방식대로 세 장치를 겹쳐 쓴다.

- 최근 로그인 표시: 웹이 이 기기에서 마지막으로 로그인한 방법(`yd.lastLogin`, `src/lib/socialLogin.ts`)을 기억해 로그인·가입 화면의 그 버튼에 '최근 로그인' 배지를 붙인다.
- 같은 이메일 안내: 위 「소셜 계정과 이메일」의 409 `EMAIL_REGISTERED`. 콜백 화면은 '이미 가입한 계정이 있어요'와 서버 안내, '로그인 화면으로' 버튼을 보여 준다. 카카오는 운영에서 아직 이메일을 받지 않으므로(비즈 앱 아님, `KAKAO_SCOPES` 기본값) 이 확인이 걸리지 않는다. 이메일을 켜면 카카오도 같은 규칙을 따른다.
- 로그인 방법 연결: 마이 > 설정 > 로그인 방법에서 로그인한 회원이 켜진 소셜 로그인을 '연결하기'로 붙인다. 그 소셜 동의를 거친 콜백(`yd.oauth` 의 `mode: 'link'`)이 `POST /auth/oauth/:provider/link` 를 부르고, 서버는 코드를 교환해 `user_identities` 에 넣는다. 그다음부터 그 소셜 로그인으로 들어와도 같은 계정이 열린다. 본인이 로그인한 상태에서 그 소셜 동의까지 마쳐야 하므로 이메일 자동 병합보다 안전하다.
- 규칙: 게스트·토스 계정은 연결할 수 없다(400). 다른 회원이 쓰는 소셜 계정은 409 `IDENTITY_IN_USE`, 같은 제공자의 두 번째 계정은 409 다(제공자마다 하나, `user_identities_user_provider_uq`). 같은 연결을 다시 하면 그대로 200 이다. 처음 가입한 방법은 해제할 수 없고(400), 연결한 방법은 '해제'(`DELETE /auth/identities/:provider`)로 뗀다. 탈퇴하면 연결도 지워 그 소셜 계정으로 새로 가입할 수 있다.
- 이미 갈라진 두 계정을 합치는 기능은 없다. 생기면 고객센터에서 수동으로 옮긴다.

**로그인 실패 잠금**: 같은 이메일로 15분 안에 10번 틀리면 창이 끝날 때까지 429 다. 비밀번호를 확인하기 전에 잠금부터 본다. 없는 이메일도 똑같이 세고, 계정이 없어도 더미 해시와 비교해 응답 시간으로 가입 여부가 드러나지 않게 한다. 성공하면 기록을 지운다. 이렇게 한 이유는 Cloudflare Rate Limiting 바인딩이 실측에서 매우 느슨했고(로그인 68회 실패가 막히지 않음) IP 를 바꾸면 피할 수 있기 때문이다.

의도된 동작: 남의 이메일로 일부러 10번 틀리면 그 계정을 15분 동안 잠글 수 있다. 잠금을 (이메일, IP) 단위로 바꾸면 IP 를 바꿔 가며 한 계정을 맞히는 공격을 막지 못하고, 이 서비스의 위험은 계정 탈취 쪽이 15분 로그인 불가보다 크다고 봐서 계정 단위를 유지한다. 잠겨도 이미 로그인한 기기의 세션은 그대로이고 15분 뒤 풀린다. 잠금 수는 바로 알리지 않고 하루 집계(`loginLocked` → `auth.locked`)로 세어 다음 날 어제 요약에 나온다([ops.md](ops.md)).

**로그인 전 입력값 옮기기(`adoptDeviceDraft`, 웹)**: 이메일 로그인·가입과 소셜 로그인 콜백이 끝난 직후, 이 기기에 생년월일 입력값(`yd.birthDraft`)이 있고 계정에 저장한 사주가 하나도 없으면 그 값을 내 사주(관계 '본인')로 저장한다. 결과를 먼저 보고 가입한 사람이 같은 생년월일을 다시 넣지 않게 하려는 것이다. 저장한 사주가 하나라도 있는 계정에는 더하지 않고, 저장에 실패해도 로그인은 그대로 끝낸다. 로그아웃 때 입력값을 지우므로 여기서 옮기는 값은 로그인하기 전에 이 기기에서 넣은 값이다([결정 기록](../decisions/2026-12-member-saved-saju-only.md)).

**게스트 병합(`mergeGuestInto`)**: 이메일·소셜·토스 로그인에서 기존 계정으로 들어올 때 실행한다.

- 옮기는 것: 프로필(대표 표시는 끈다), 리포트(택일 결과 포함), 상담 기록, 타로 기록, 무상 질문권이다. 질문권은 두 원장에 각각 이동 기록(`reason=admin`)을 남긴다.
- 타로 기록은 (사용자, 날짜, 질문) 유니크라 회원이 같은 날 같은 질문을 이미 뽑았으면 회원 것을 남기고 게스트 것은 지운다.
- 출석 기록([attendance.md](attendance.md))도 옮긴다(2026-12-15 부터 게스트는 출석하지 않으므로, 그전에 쌓인 게스트 행만 해당한다). (사용자, 날짜) 유니크라 회원이 같은 날 출석했으면 회원 것을 남기고 게스트 것은 지운다. 게스트로 받은 출석 보상 질문권은 무상 질문권 이동으로 넘어간다.
- 게스트로 남긴 문의([support.md](support.md))도 옮겨서 로그인한 계정의 문의 내역에서 답변을 볼 수 있게 한다.
- 게스트로 보낸 궁합 초대와 받아 연결한 초대도 회원으로 옮긴다([compatibility.md](compatibility.md)).
- 옮기지 않는 것: 주문·열람 권한·유상 질문권이다. 게스트는 결제할 수 없어서 옮길 것이 없다.
- 게스트 행은 기기 ID 를 비우고 '병합된 게스트'로 삭제 처리한다. 그래서 같은 기기의 다음 게스트는 새 계정이 된다.
- 전체를 `atomic` 하나로 묶고 "게스트가 아직 그대로이고 질문권 잔액도 읽은 값과 같다"를 실행 시점에 확인한다. 로그인이 겹쳐도 질문권이 두 번 옮겨지지 않는다.
- 함정: D1 batch 는 인자가 있는 `db.run(sql)` 을 실행하지 못한다. 타로 중복 정리를 `update or ignore` 원시 SQL 로 썼다가 운영에서 500 이 났고, 쿼리 빌더 두 문장(조건부 delete 다음 update)으로 바꿨다([../architecture.md](../architecture.md) 「D1 동시성」).

**토큰 수명과 회전**: access token 1시간, refresh token 30일이다(`ACCESS_TOKEN_TTL_SEC`, `REFRESH_TOKEN_TTL_DAYS`). refresh 는 쓸 때마다 새로 바꾼다. 이미 폐기된 refresh 가 다시 오면 탈취로 보고 그 사용자의 모든 세션을 끊는다. 단, 방금(30초 안, `REFRESH_REUSE_GRACE_MS`) 회전된 토큰이고 이어 받은 토큰이 아직 살아 있으면 두 탭의 동시 갱신이나 응답 유실로 보고 새 토큰을 준다. 로그아웃·비밀번호 변경으로 끊긴 세션은 이어 받은 토큰도 폐기돼 있어서 이 유예를 받지 못한다.

의도된 동작: 유예 안에서 회전된 토큰을 다시 쓰면 탈취로 판정하지 않고 토큰을 하나 더 주므로, 그 세션은 두 갈래로 계속 유효할 수 있다. 유예가 없으면 두 탭의 동시 갱신이나 응답 유실 한 번으로 사용자의 모든 세션이 끊긴다. 탈취한 토큰을 이 30초 안에, 원래 사용자의 회전 직후에 맞춰 써야만 이득을 보므로 위험이 작다고 보고 유예를 유지한다. 비밀번호를 바꾸거나 로그아웃하면 두 갈래 모두 끊긴다. 탈퇴했거나 병합된 계정의 access token 은 `authenticate` 가 바로 401 로 막는다.

**웹의 다중 탭**: 다른 탭이 토큰을 바꾸거나 로그아웃하면 `storage` 이벤트로 따라가고, 갱신 직전에 저장소를 다시 읽어 이미 회전된 토큰을 쓴다. 갱신 요청도 탭 안에서 하나로 합친다. 401 이 오면 refresh 로 한 번만 다시 시도하고, 갱신이 실패하면 세션을 지운다.

**앱의 토큰 저장**: 앱은 세션을 평문 Preferences 대신 iOS Keychain(`afterFirstUnlockThisDeviceOnly`, iCloud 동기화 없음)과 Android Keystore 로 암호화한 저장소에 둔다. 예전 평문 사본은 보안 저장소 기록이 성공한 뒤에만 지워서 업데이트로 로그아웃되지 않는다. 값이 바뀌면 남은 평문 사본도 지우는데, 회전 전 refresh 가 다음 실행에 쓰이면 재사용 탐지로 모든 세션이 끊기기 때문이다. 보안 저장소 오류는 "세션 없음"으로 처리해 다시 로그인하게 한다. 재설치하면 iOS Keychain 에 남은 세션도 버린다. 자세한 동작: [../APP_PORTING.md](../APP_PORTING.md) §0.3.

**비밀번호 재설정**:

- 메일이 켜져 있으면 가입 여부와 관계없이 200 을 준다. 이메일 계정(`provider=email`)일 때만 32바이트 토큰을 만들어 해시를 저장하고, 같은 사용자의 이전 미사용 링크는 지운다. 소셜·게스트 계정은 조용히 끝낸다.
- 메일 발송은 응답 뒤(`waitUntil`)에 한다. 계정이 있을 때만 발송 시간이 더해져 응답 시간으로 가입 여부가 드러나는 것을 막기 위해서다.
- 메일이 꺼져 있으면 501 `NOT_CONFIGURED` 다. 웹은 `/config` 의 `features.mail=false` 를 보고 폼 대신 문의 안내를 보여 준다.
- 링크는 30분 동안 한 번만 쓸 수 있다. 같은 링크가 동시에 두 번 쓰이지 않게 "아직 쓰지 않음"을 `atomic` 의 조건으로 확인한다. 만료·사용됨·탈퇴는 400 "링크가 만료됐거나 이미 사용됐습니다…" 다.
- 재설정에 성공하면 그 사용자의 refresh token 을 모두 폐기한다. 이미 발급된 access token 은 만료(최대 1시간)까지 유효하다.
- 테스트 환경에서는 메일을 보내지 않고 `mail.outbox` 에 쌓아 테스트가 본문에서 토큰을 읽는다.

**비밀번호 변경**: 이메일 계정만 된다(그 밖은 400). 현재 비밀번호가 틀리면 400 이다. 바꾸면 그 사용자의 refresh token 을 모두 폐기하고 지금 기기에 새 토큰을 준다. 웹은 응답의 토큰으로 세션을 바꾼다.

**회원 탈퇴**:

- Apple 로그인 회원이면(처음 가입한 방법이든 나중에 연결한 방법이든) 저장해 둔 Apple refresh_token 으로 토큰 철회를 먼저 요청한다. 철회가 실패해도 탈퇴는 진행한다.
- 한 batch 로 프로필, 리포트(택일 포함), 상담, 타로 기록(질문 글 포함), 열람 권한, 비밀번호 재설정 기록, refresh token, 연결한 로그인(`user_identities`), 푸시 토큰, 출석 기록, 예전 오늘의 무료 질문 기록(`daily_free_chats`, 2026-12-15 부터 새로 쌓이지 않는 표), 문의, 요청 ID 선점·토스 날짜 열기 기록, 보낸 궁합 초대를 지운다. 받아 연결한 궁합 초대는 공유를 그만둔 상태(`revoked`)로 바꾼다.
- 사용자 행은 이메일·비밀번호·소셜 ID·Apple 토큰·기기 ID 를 비우고 닉네임을 '탈퇴한 사용자'로 바꿔 남긴다.
- 주문·결제 기록과 질문권 원장은 전자상거래법 보존 의무(5년) 때문에 익명화된 행에 남긴다.

**요청 수 제한**: 운영 모드에서만 접속 IP 기준 60초 창으로 건다. 인증 경로(`/signup`, `/login`, `/password/*`, `/email/send-code`, `/email/verify-code`, `/toss`, 소셜 콜백 `/oauth/:provider/callback`, 로그인 방법 연결 `/oauth/:provider/link`, Apple `/oauth/apple/form-post`)는 10회(`authLimit`)다. 게스트 시작·토큰 갱신(`/auth/guest`, `/refresh`)은 비밀번호를 맞히는 경로가 아니라 세션 제한(`sessionLimit`, 60회)을 쓰고, 그 밖의 API 는 120회다. 이 제한은 느슨하므로 계정 단위 잠금이 실제 방어선이다.

**비밀번호 해시**: scrypt N=2^14 이다. OWASP 권장 N=2^17 은 한 번에 128MB 가 필요해 Workers isolate 한도를 넘는다. 파라미터가 해시 문자열에 함께 저장되므로 나중에 올려도 기존 해시는 그대로 검증된다.

**관리자 계정**(2026-12-13): `role=admin` 계정은 운영자가 모든 기능을 점검할 수 있게 결제 없이 모든 유료 콘텐츠(리포트·신년운세·궁합·타로 깊은 풀이·택일 상세)를 연다(`commerce.isPremium` 이 관리자면 참). AI 상담·AI 꿈풀이에서는 질문권을 쓰지 않고(`commerce.isAdmin`, 매일 저녁 질문권은 받지만 쓰지 않아 무상 2회에서 멈춘다), 화면은 보상형 광고 카드를 띄우지 않는다. `UserDto.isPremium` 도 참으로 내려가고 마이 화면은 '관리자 · 전체 이용' 배지를 보인다. 관리자 화면 규칙은 [ops.md](ops.md) 「관리자 화면」, 상담 쪽은 [ask.md](ask.md).

**AI**: 인증 기능은 AI 를 쓰지 않는다.

**재설정 메일 제한**: 같은 이메일로는 1시간에 3통까지만 보낸다(`createResetMailThrottle`, `login_failures` 표를 `reset:` 키로 같이 쓴다). 가입 여부와 관계없이 세고, 넘으면 조용히 보내지 않는다(응답은 같다). 로그인 이메일·비밀번호와 소셜 콜백의 code·state·id_token 에도 길이 상한이 있다(2026-11-30 보안 점검).

## 주의사항 / 알려진 이슈

1. 해결(2026-12-09): 카카오·네이버·구글 키를 넣어 소셜 버튼이 보인다. Apple 은 키가 없어 꺼져 있다(외부 작업: 키 발급, iOS 앱 출시 때).
2. 해결(2026-12-13): 메일을 켜서(`MAIL_FROM`, 발신 도메인 `daldalsaju.com`) 비밀번호 재설정 메일이 간다. 메일을 다시 끄면 `/password/forgot` 은 폼 대신 `SUPPORT_EMAIL` 문의 안내를 보여 준다([../ENV_KEYS.md](../ENV_KEYS.md) §6).
3. 해결(2026-11-26, 문서만): 비밀번호 변경 때 "현재 세션 유지"라고 적힌 API.md·AUTH_PUSH.md §5 를 코드에 맞게 "다른 기기의 로그인은 끊기고 지금 기기는 응답의 새 토큰으로 이어진다"로 고쳤다. 예전 FEATURES.md §13 의 설명은 이 문서로 옮겨지며 없어졌다.
4. 해결(2026-11-26, 문서만): AUTH_PUSH.md §5 를 코드에 맞게 고쳤다. 소셜·이메일·토스 로그인 모두 기존 계정으로 들어오면 `mergeGuestInto` 로 게스트 데이터를 옮기고, 게스트는 결제할 수 없다(403).
5. 해결(2026-11-26, 문서만): AUTH_PUSH.md §3-2 의 "라우트가 네이버에 `state` 를 넘기지 않는다"를 지금 동작(콜백 라우트가 `state: body.state` 를 넘긴다)으로 고쳤다. AUTH_PUSH.md §3-4 7번과 APP_PORTING.md 의 "Apple 탈퇴 토큰 철회는 서버 TODO" 는 웹 code 방식은 구현됐고 앱 id_token 방식만 남았다고 고쳤다.
6. iOS 앱 출시 전에 처리할 일(지금은 Apple 로그인 꺼짐): 앱의 Apple id_token 방식 로그인은 서버가 코드 교환을 하지 않아 Apple refresh_token 을 받지 못한다. 그래서 앱에서 Apple 로 가입한 회원이 탈퇴하면 토큰 철회가 실행되지 않는다(App Store 심사 5.1.1(v) 요건). id_token 과 함께 온 authorizationCode 를 번들 ID 를 client_id 로 교환해 refresh_token 을 저장하고, 탈퇴 때 같은 client_id 로 철회해야 한다. 운영에 `APPLE_*` 키가 없고 iOS 앱도 출시 전이라 2026-11-26 사용자 결정으로 지금은 고치지 않는다.
7. 의도된 동작: 계정 단위 잠금은 남의 이메일로 일부러 10번 틀려 그 계정을 15분 동안 잠글 수 있다. 유지하는 이유는 「로그인 실패 잠금」에 적었다.
8. 의도된 동작: refresh 30초 유예 안에서는 회전된 토큰을 다시 써도 탈취로 판정하지 않고 토큰을 하나 더 준다. 유지하는 이유는 「토큰 수명과 회전」에 적었다.
9. 해결(2026-11-26): 소셜 콜백(`/auth/oauth/:provider/callback`)과 Apple form-post 경로에 인증 경로용 요청 수 제한(`authLimit`)을 붙였다. 회귀 테스트: `rate-limit.test.ts`.
10. 해결(2026-11-26): 같은 기기의 첫 게스트 요청 두 개가 동시에 오면 게스트가 둘 생기던 경쟁을 고쳤다. 부분 유니크 인덱스 `users_guest_device_uq`(마이그레이션 0005)로 DB 가 하나만 남긴다(「게스트 시작이 겹칠 때」). 회귀 테스트: `concurrency.test.ts`.
11. 해결(2026-11-26): 쓰이지 않던 공용 스키마 `signupSchema.guestToken` 을 지웠다. 게스트 데이터를 이어받으려면 게스트 토큰을 `Authorization` 헤더에 붙인 채 가입한다.
12. 죽은 코드(이번에는 유지): `UserDto.premiumUntil` 과 마이 화면의 '플러스' 배지는 구독 상품이 없어 켜지지 않는다. `UserDto.isPremium` 은 2026-12-13 부터 관리자 계정에서만 참이다(「관리자 계정」). 여러 도메인에 걸쳐 있어 따로 정리한다(FEATURES.md §22.2 11번, 결제 쪽은 [payments.md](./payments.md)).
13. 게스트 모드의 한계: 공용 기기에서 가입 전에 저장한 게스트 데이터는 그 기기에 남는다([../SECURITY_REVIEW.md](../SECURITY_REVIEW.md) 15번).
14. 해결됨: 탈퇴 때 타로 기록·열람 권한·재설정 기록도 지운다. 기존 계정 로그인 때 타로 기록과 무상 질문권도 옮긴다(FEATURES.md §22.2 12·13번).
15. 운영자 할 일: Cloudflare 대시보드에서 최소 TLS 1.2 설정과 `/api/v1/auth/` IP 기준 WAF Rate limiting rule 추가를 권장했다. TODO: 확인 필요(적용 여부).
16. 2026-12-13 발신 도메인(`daldalsaju.com`)을 등록하고 `MAIL_FROM` 을 넣어(운영에는 `EMAIL` 바인딩이 이미 있다) 이메일 가입에 인증이 필수가 됐다. 메일이 가지 않으면 아무도 이메일로 가입하지 못하므로, 인증 메일이 오지 않는다는 문의가 오면 `npx wrangler tail` 의 `E_…` code 를 보고, 바로 못 고치면 `MAIL_FROM` 을 지워 끈다([../ENV_KEYS.md](../ENV_KEYS.md) §6). 받은편지함 도착·스팸함 여부는 운영자가 확인할 일로 남아 있다([../LAUNCH_TODO.md](../LAUNCH_TODO.md) 6절).
17. 의도된 동작: 메일이 꺼져 있던 동안 가입한 계정과 인증 기능 이전 계정은 `email_verified_at` 이 null 이다. 나중에 인증을 요구하는 기능은 없다.
18. 운영자 할 일(2026-12-12): 카카오 이메일은 코드만 준비됐다. 카카오 콘솔에서 비즈 앱 전환 → '카카오계정(이메일)' 필수 동의 → 카카오톡 채널 연결·동의 화면 채널 추가(선택)를 마친 **뒤에** `KAKAO_SCOPES=profile_nickname,account_email` 을 넣는다. 먼저 넣으면 카카오 로그인이 `KOE205` 로 막힌다([../AUTH_PUSH.md](../AUTH_PUSH.md) 3-1). 켜면 처음 보는 카카오 계정의 이메일이 이미 이메일·네이버·구글 회원의 것일 때 409 `EMAIL_REGISTERED` 안내가 나오기 시작한다. 소셜 회원의 이메일은 `email_verified_at` 을 적지 않는다(제공자가 확인한 주소라 따로 인증하지 않음).
