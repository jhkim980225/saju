# 환경 변수 · 외부 API 키 목록

> 모든 외부 연동은 **"키만 넣으면 동작"**하도록 껍데기가 구현되어 있습니다.
> 키가 비어 있으면 해당 기능은 **목업/규칙 기반으로 대체**되거나 `501 NOT_CONFIGURED`(필요한 키 이름은 응답의 `details.envKeys` 에 표시하고, 손님에게 보이는 메시지에는 넣지 않음)를 반환하므로, 키 없이도 전체 서비스를 로컬에서 실행·테스트할 수 있습니다.
>
> - 서버 키 — 로컬: `apps/api/.env` (예시: `apps/api/.env.example`). `wrangler dev` 가 이 파일을 읽어 `wrangler.jsonc` 의 `vars` 위에 덮어씁니다.
> - 서버 키 — 운영(Cloudflare Worker): 아래 표 "위치"의 구분대로 넣습니다. 설정 절차는 [`docs/DEPLOY.md`](./DEPLOY.md).
>   - `api·secret`: 비밀 값. `apps/api` 에서 `npx wrangler secret put 이름` 으로 넣습니다(저장소에 남지 않음).
>   - `api·vars`: 비밀이 아닌 설정. `apps/api/wrangler.jsonc` 의 `vars` 에 적습니다. 지금 들어 있는 값은 `NODE_ENV`·`APP_NAME`·`PUBLIC_WEB_URL`·`CORS_ORIGINS`·`PAYMENT_PROVIDER`·`GROBLE_REF_PREFIX`(`saju`)·`DAILY_PUSH_ENABLED`·`SIGNUP_BONUS_CREDITS`(`1`) 이고, 나머지는 기본값과 다르게 쓸 때만 추가합니다.
> - 프론트 공개 키: `apps/web/.env` (예시: `apps/web/.env.example`) — 웹 빌드(`npm run deploy`) 때 번들에 들어갑니다. **`VITE_` 로 시작하는 값은 브라우저에 노출**되므로 비밀 키를 절대 넣지 마세요.
> - 현재 어떤 연동이 켜져 있는지: `GET /api/v1/config` 의 `features`

## 1. 출시 전 반드시 설정 (운영 필수)

| 키 | 위치 | 용도 | 발급/설정 | 없으면 |
|---|---|---|---|---|
| `JWT_ACCESS_SECRET` | api·secret | 액세스 토큰 서명 | `openssl rand -base64 48` (32자 이상) | 개발용 기본값 사용, **운영에서는 기동 실패** |
| `JWT_REFRESH_SECRET` | api·secret | 리프레시 토큰 | 위와 동일(다른 값) | 위와 동일 |
| `PUBLIC_WEB_URL` | api·vars | 결제·소셜로그인 리다이렉트, 비밀번호 재설정 메일 링크의 기준 주소 | 운영 웹 도메인 (https) | `http://localhost:5173` |
| `PUBLIC_WEB_URL` | web 빌드 | 사전 렌더링(`apps/web/scripts/prerender.mts`)의 canonical·og·`sitemap.xml` 주소 기준. 배포 때 셸 환경 변수로 넘긴다(`PUBLIC_WEB_URL=https://도메인 npm run deploy`) | 운영 웹 도메인 (https) | `https://daldalsaju.com` |
| `CORS_ORIGINS` | api·vars | 허용 오리진. 웹은 Worker 와 같은 출처라 필요 없고 Capacitor 앱 때문에 둔다 | 웹 도메인 + `capacitor://localhost,https://localhost`(운영에는 `http://localhost` 를 넣지 않는다) | 로컬 기본값 |
| `PAYMENT_PROVIDER` | api·vars | 결제사 선택 | **`groble`**(2026-10-15 결정). 대안 `toss`·`portone` | `mock` — **운영에서는 기동 실패** |
| `VITE_API_BASE_URL` | web | API 주소. 웹은 같은 Worker 가 API 를 내므로 비워 둔다 | 앱 빌드는 운영 절대 주소 필수(`https://도메인/api/v1`) | 같은 출처 `/api/v1` |

## 2. 결제 (웹은 그로블 — 2026-10-15 사용자 결정. 토스·포트원 연동은 대안으로 남겨 둠)

| 키 | 위치 | 용도 | 발급처 | 없으면 |
|---|---|---|---|---|
| `GROBLE_WEBHOOK_SECRET` | api·secret | 그로블 웹훅 서명 검증 — 결제 완료·환불을 이걸로만 확정 | [그로블](https://www.groble.im) > 내 스토어 > 연동 > 웹훅 등록 시 발급(한 번만 보여 줌) | `/orders` 501 |
| `GROBLE_PRODUCT_LINKS` | api·secret | 우리 상품 ID → 그로블 결제창 링크(`상품ID=링크`, 콤마 구분). 결제창 가격 = `catalog.ts` 판매가 | 그로블 > 결제창 만들기 > 링크 복사 (`docs/PAYMENTS.md` §3.5) | `/orders` 501, 연결 안 된 상품만 501 |
| `GROBLE_REF_PREFIX` | api·vars | (선택) 한 그로블 계정을 다른 서비스와 같이 쓸 때 이 서비스의 ref 접두어 — 예 `saju` → ref `saju-<주문 ID>`, 다른 접두어 알림은 건너뜀 | 직접 정함(영숫자 1~16자, 서비스마다 다르게) | 접두어 없이 모든 알림을 이 서비스 것으로 봄 |
| `TOSS_CLIENT_KEY` | api·vars(+web `VITE_TOSS_CLIENT_KEY`) | 결제창 호출(공개 키 `gck_`/`ck_`) | [토스페이먼츠 개발자센터](https://developers.tosspayments.com) > API 키 | `/orders` 501 |
| `TOSS_SECRET_KEY` | api·secret | 결제 승인·취소(`gsk_`/`sk_`) | 위와 동일 | 승인 501 |
| `TOSS_WEBHOOK_SECRET` | api·secret | (예비) 토스 결제 웹훅은 서명이 없어 재조회로 검증 | — | 무관 |
| `PORTONE_STORE_ID` / `PORTONE_CHANNEL_KEY` | api·vars | 포트원 결제창 파라미터 | [포트원 콘솔](https://admin.portone.io) > 결제 연동 | 501 |
| `PORTONE_API_SECRET` | api·secret | 결제 조회·취소 | 포트원 콘솔 > V2 API Secret | 501 |
| `PORTONE_WEBHOOK_SECRET` | api·secret | 웹훅 서명 검증(`whsec_`) | 포트원 콘솔 > 웹훅 | 웹훅 무시 |
| `APPLE_IAP_ISSUER_ID` / `APPLE_IAP_KEY_ID` / `APPLE_IAP_PRIVATE_KEY` / `APPLE_BUNDLE_ID` | api·secret | iOS 인앱결제 검증(App Store Server API) + App Store Server Notifications V2 수신(환불 회수) | App Store Connect > 사용자 및 액세스 > 통합 > 인앱 구매 키 | iOS 결제·Apple 알림 501 |
| `APPLE_IAP_ENVIRONMENTS` | api·vars | 받아들일 App Store 거래·알림 환경(`Production,Sandbox`) | — (스테이징 서버는 `Sandbox`) | `Production,Sandbox` |
| `GOOGLE_PLAY_PACKAGE_NAME` / `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | api·secret | Android 인앱결제 검증(Play Developer API) | Google Cloud 서비스 계정 + Play Console API 액세스 권한 | Android 결제 501 |
| `GOOGLE_PLAY_RTDN_AUDIENCE` / `GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT` | api·vars | Google Play 실시간 개발자 알림(RTDN) Pub/Sub 푸시 인증 — OIDC 토큰의 audience·서비스 계정 이메일 대조 | Google Cloud > Pub/Sub > 푸시 구독의 인증 설정 (`docs/PAYMENTS.md` 3.4) | RTDN 501 (Google 환불이 자동 회수되지 않음) |

자세한 흐름·심사 체크리스트: [`docs/PAYMENTS.md`](./PAYMENTS.md)

> 💡 상점 계약 전에도 토스페이먼츠 공식 샘플의 **공개 테스트 키**로 샌드박스 결제창·승인 API 를 시험할 수 있습니다(실제 출금 없음). 실행 예시와 검증 결과는 `docs/PAYMENTS.md` 마지막 절. 운영에는 반드시 본인 상점 키를 사용하세요.

## 3. AI 해석 · 상담 (Anthropic Claude)

| 키 | 위치 | 용도 | 발급처 | 없으면 |
|---|---|---|---|---|
| `ANTHROPIC_API_KEY` | api·secret | 유료 리포트 문장 고도화, AI 상담 | [Claude Console](https://console.anthropic.com) > API Keys | 리포트는 **규칙 기반 풀이**, 상담은 **기본 답변(질문권 차감 없음)** |
| `ANTHROPIC_MODEL` | api·vars | 상담(채팅), 유료 리포트 다듬기, AI 꿈풀이 | 기본 `claude-haiku-5-5`(가장 저렴). 리포트는 규칙 기반 초안을 다듬는 일이라 Sonnet 과 차이가 거의 없었음(2026-10-13 비교) | 기본값 |
| `ANTHROPIC_MODEL_PREMIUM` | api·vars | 타로 '이어지는 이야기' | 기본 `claude-sonnet-5-5`. 카드끼리 엮어 읽는 품질이 Haiku 보다 나았음 | 기본값 |
| `AI_CHAT_CREDIT_COST` | api·vars | 상담·AI 꿈풀이 1회당 차감 질문권 | — | 1 |

## 4. 소셜 로그인

| 키 | 위치 | 발급처 | Redirect URI |
|---|---|---|---|
| `KAKAO_REST_API_KEY`, `KAKAO_CLIENT_SECRET`(선택) | api·secret | [카카오 디벨로퍼스](https://developers.kakao.com) | `{PUBLIC_WEB_URL}/auth/callback/kakao` |
| `KAKAO_SCOPES`(선택) | api·vars 또는 secret | 카카오 로그인 요청 범위(동의항목 ID, 쉼표·공백 구분). 비우면 `profile_nickname`(닉네임만). 비즈 앱 전환과 '카카오계정(이메일)' 동의항목을 켠 **뒤에만** `profile_nickname,account_email` 로 바꾼다. 콘솔에 켜지 않은 항목을 넣으면 카카오가 `KOE205` 로 로그인을 막는다. 동의항목 ID 꼴(영문 소문자·숫자·밑줄)이 아닌 값은 빼고 `[config]` 오류 로그를 남긴다. 운영은 아직 설정하지 않음 | — |
| `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET` | api·secret | [네이버 개발자센터](https://developers.naver.com) | `{PUBLIC_WEB_URL}/auth/callback/naver` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | api·secret | [Google Cloud Console](https://console.cloud.google.com) > OAuth 클라이언트 | `{PUBLIC_WEB_URL}/auth/callback/google` |
| `APPLE_CLIENT_ID`(Services ID), `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | api·secret | Apple Developer > Certificates, IDs & Profiles | Return URL: `{API}/api/v1/auth/oauth/apple/form-post` |

없으면 로그인 화면에 해당 버튼이 노출되지 않고, 이메일 로그인·게스트 모드로 동작합니다. 상세: [`docs/AUTH_PUSH.md`](./AUTH_PUSH.md)

## 5. 푸시 알림 (Firebase Cloud Messaging)

| 키 | 위치 | 용도 | 발급처 |
|---|---|---|---|
| `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY` | api·secret | 서버 발송(HTTP v1) | Firebase 콘솔 > 프로젝트 설정 > 서비스 계정 > 새 비공개 키 |
| `DAILY_PUSH_ENABLED` | api·vars | 매일 08:00 KST 오늘의 운세 발송 — Cron Trigger(`0 23 * * *`)가 이 값이 true 이고 FCM 키가 있을 때만 보낸다 | — |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_VAPID_KEY` | web | 웹 푸시 토큰 발급용 자리. 웹 푸시는 미구현이라 지금 웹 코드는 이 값을 읽지 않는다(`.env.example` 에 자리만 있음, [`AUTH_PUSH.md`](./AUTH_PUSH.md) 6-1) | Firebase 콘솔 > 웹 앱 / Cloud Messaging > 웹 푸시 인증서 |

## 6. 메일 — 비밀번호 재설정 · 가입 이메일 인증 (Cloudflare Email Service 또는 Resend)

보내는 길은 둘이다(`apps/api/src/modules/mail/service.ts`). **`MAIL_FROM` 이 있어야 켜지고**, 그다음 아래 순서로 고른다.

1. **Cloudflare Email Service(Email Sending)** — Worker 의 `send_email` 바인딩 `EMAIL`(`apps/api/wrangler.jsonc` 에 들어 있다). 바인딩 + `MAIL_FROM` 이면 켜지고 이 길로 보낸다. Workers 유료 요금제라 손님 주소로 보낼 수 있다(월 3,000통 포함).
2. **Resend HTTPS API** — 바인딩이 없고 `RESEND_API_KEY` + `MAIL_FROM` 이 있을 때.

바인딩은 이미 배포 설정에 있으므로 **운영에서 메일을 켜고 끄는 스위치는 `MAIL_FROM` 하나다**. 발신 도메인 등록 전에는 `MAIL_FROM` 을 넣지 않는다(메일이 켜지면 이메일 가입에 인증이 필수가 되는데, 메일이 가지 않으면 아무도 이메일로 가입하지 못한다). 운영은 2026-12-13 에 `daldalsaju.com` 을 발신 도메인으로 등록하고 `MAIL_FROM` 을 넣어 켰다([LAUNCH_TODO.md](./LAUNCH_TODO.md) §6).

| 키 | 위치 | 용도 | 발급처 | 없으면 |
|---|---|---|---|---|
| `MAIL_FROM` | api·secret(또는 vars) | 발신자. 예: `달달사주 <no-reply@daldalsaju.com>`. Cloudflare 길에서는 `{ email, name }` 으로 바꿔 보낸다(주소만 적으면 주소만). **넣으면 비밀번호 재설정 링크 메일과 가입 이메일 인증번호 메일이 켜지고, 이메일 가입에 인증번호 확인이 필수가 된다**(`GET /config` 의 `features.mail=true`, `auth.emailVerification=true`) | Cloudflare Email Sending(또는 Resend > Domains)에 **등록·인증한 발신 도메인**의 주소 | `POST /auth/password/forgot`·`/auth/email/send-code`·`/auth/email/verify-code` 501 `NOT_CONFIGURED`(`details.envKeys=['MAIL_FROM','EMAIL','RESEND_API_KEY']`), 웹 "비밀번호 찾기"는 **문의 안내**로 대체, 이메일 가입은 **인증 없이** 바로 된다 |
| `EMAIL` (바인딩) | api·wrangler.jsonc `send_email` | Cloudflare Email Service 발송(`env.EMAIL.send({ to, from, subject, text, html })`). 비밀 값이 아니라 배포 설정이다. 보낼 수 있는 발신 주소를 묶으려면 `allowed_sender_addresses` 를 더한다(지금은 묶지 않음) | Cloudflare 대시보드 > Compute > Email Service > Email Sending 에서 발신 도메인 등록 | Resend 길로 넘어간다(키가 없으면 위와 같이 꺼짐) |
| `RESEND_API_KEY` | api·secret | Resend 로 보낼 때만(`POST https://api.resend.com/emails`, 새 의존성 없이 fetch). `EMAIL` 바인딩이 있으면 쓰지 않는다 | [Resend](https://resend.com) > API Keys. Resend > Domains 에서 발신 도메인 인증(DNS: SPF·DKIM) | 바인딩이 없으면 메일 꺼짐 |
| `OPS_ALERT_WEBHOOK_URL` | api·secret | 운영 알림 웹훅(Discord 웹훅 주소 등, `{"content": "..."}` POST). 회원 가입, 결제 완료, 환불, **환불이 필요한 결제**(중복 결제·이미 가진 콘텐츠 재결제·금액 불일치·구매 한도 초과), 결제 확인 지연, AI 장애, 서버 오류, 웹훅 검증 실패를 바로 알리고 매일 08:00 KST 에 어제 요약을 보낸다(DEPLOY.md §4 운영 알림). 개인정보는 넣지 않는다. `https://` 로 시작하지 않는 값이면 서버를 멈추지 않고 알림만 끄며 `[config]` 오류 로그를 남긴다(주소는 로그에 적지 않는다) | Discord 채널 설정 → 연동 → 웹후크 → 새 웹후크 → URL 복사 | 로그(`[ops-alert]`)만 남김. 운영 모드면 기동 때 `[config]` 경고 로그 |
| `SUPPORT_EMAIL` | api·secret | 고객 문의 주소 — 메일 연동이 없을 때 "비밀번호 찾기" 화면에 "{주소}로 가입한 이메일을 적어 문의해 주세요" 안내, 결제 내역 화면과 약관·처리방침 본문의 문의처(사업자 이메일보다 먼저). `GET /config` 의 `supportEmail` | — | 주소 없이 '문의하기' 문구만, 약관은 `VITE_BIZ_EMAIL` 또는 "서비스 안의 문의 안내" |
| `SERVICE_NOTICES` | api·vars 또는 secret | 서비스 공지(약관·처리방침 변경 안내 등). JSON 배열 `[{"id":"…","title":"…","body":"…"}]`, 최대 5개. `GET /config` 의 `notices` 로 나가고 웹·앱 화면 위쪽에 뜬다(닫으면 그 기기에서 다시 안 뜸). 형식이 틀리면 공지 없이 기동하고 `[config]` 오류 로그 | 운영자가 직접 적는다 | 공지 없음 |

### Cloudflare Email Service 로 메일 켜기 (운영자)

1. Cloudflare 대시보드 > **Compute > Email Service > Email Sending > Onboard Domain** 에서 `daldalsaju.com` 을 고른다. 같은 계정의 DNS 존이라 발송에 필요한 DNS 레코드(SPF·DKIM 등)가 자동으로 추가된다. 화면에서 도메인 상태가 발송 가능으로 바뀌는지 본다.
2. DNS 에 기존 DMARC 레코드(`_dmarc` TXT)가 있으면 확인한다. DMARC 레코드는 하나만 있어야 하고, 정책(`p=`)이 새 발송을 막지 않는지 본다.
3. `MAIL_FROM` 을 넣는다. 끄고 켜기 쉬운 비밀 값을 권한다: `apps/api` 에서 `npx wrangler secret put MAIL_FROM` → `달달사주 <no-reply@daldalsaju.com>` 입력(넣으면 바로 새 버전이 배포된다). `wrangler.jsonc` 의 `vars` 에 적어도 되지만 그때는 커밋하고 `npm run deploy` 로 배포해야 한다.
4. 확인: `GET https://daldalsaju.com/api/v1/config` 의 `features.mail`·`auth.emailVerification` 이 `true` → 가입 화면에서 본인 메일로 인증번호를 받아 본다 → 비밀번호 찾기 메일도 받아 본다.
5. 메일이 오지 않으면 `npx wrangler tail dalbit-saju` 에서 `메일 발송 실패 (Cloudflare E_…)` 의 code 를 본다(받는 사람 주소는 로그에 남기지 않는다). `E_SENDER_NOT_VERIFIED`(발신 도메인 미등록·`MAIL_FROM` 도메인 불일치), `E_EMAIL_SENDING_NOT_READY`(도메인 준비 중), `E_RECIPIENT_PLAN_RESTRICTED`(요금제가 손님 주소 발송을 막음), `E_DAILY_LIMIT_EXCEEDED`(하루 한도). 바로 고칠 수 없으면 `npx wrangler secret delete MAIL_FROM` 으로 메일을 끈다(이메일 가입은 인증 없이, 비밀번호 찾기는 문의 안내로 돌아간다).

가입 인증 동작: 가입 화면에서 "인증번호 받기" → 6자리 숫자 메일(제목 `[달달사주] 가입 인증번호`, 10분 유효) → 확인하면 30분짜리 일회용 토큰 → 가입 요청에 토큰을 넣어야 가입된다. `MAIL_FROM` 을 넣기 전에 발신 도메인 등록·인증을 끝내 두어야 한다(인증 메일이 가지 않으면 아무도 이메일로 가입하지 못한다). 규칙: [`docs/features/auth.md`](./features/auth.md) 「가입 이메일 인증」.

재설정 동작: 가입 여부와 관계없이 200(계정 유무 비노출) → 이메일 계정이면 32바이트 토큰을 만들어 sha256 해시만 `password_resets` 에 저장(30분 만료, 1회 사용, 이전 미사용 링크는 무효화) → `{PUBLIC_WEB_URL}/password/reset?token=…` 링크 발송. 재설정에 성공하면 그 사용자의 refresh token 을 모두 폐기한다. 흐름 설명: [`docs/AUTH_PUSH.md`](./AUTH_PUSH.md) 5절.

## 7. 광고 · 분석 · 공유 (마케팅·광고팀)

| 키 | 위치 | 용도 | 발급처 |
|---|---|---|---|
| `ADS_ENABLED`, `ADS_PROVIDER` | api·vars | 서버 주도 광고 노출 on/off, `adsense`/`adfit`/`admob`/`none` | — |
| `VITE_ADSENSE_CLIENT_ID`, `VITE_ADSENSE_SLOT_RESULT_BOTTOM`, `VITE_ADSENSE_SLOT_HOME_INFEED` | web | 웹 배너 | Google AdSense |
| `VITE_ADFIT_UNIT_RESULT_BOTTOM`, `VITE_ADFIT_UNIT_HOME_INFEED` | web | 웹 배너(카카오) | 카카오 애드핏 |
| `VITE_ADSENSE_SLOT_CONTENT_MID`, `VITE_ADFIT_UNIT_CONTENT_MID` | web | SEO 콘텐츠(꿈해몽·띠별·별자리) 본문 중간·하단 `web_content_mid` | Google AdSense / 카카오 애드핏 |
| `VITE_ADMOB_UNIT_REWARDED_CHAT_IOS/_ANDROID`, `VITE_ADMOB_UNIT_BANNER_RESULT_IOS/_ANDROID` | web(`.env.app`, 앱 빌드) | 앱 보상형·배너 광고 단위(비우면 Google 테스트 단위) + AdMob **앱 ID** 는 Info.plist / AndroidManifest 에 (`docs/APP_PORTING.md`) | Google AdMob |
| `VITE_PUBLIC_WEB_URL`, `VITE_DEEPLINK_HOSTS`, `VITE_APP_URL_SCHEME` | web(`.env.app`) | 앱 소셜 로그인 콜백·딥링크 기준 웹 도메인 | — |
| `ADMOB_REWARDED_AD_UNITS` | api·vars | **우리 앱의** 보상형 광고 단위 ID 허용 목록(콤마 구분). 운영에서 비어 있으면 SSV 지급 거부(타 앱 광고 단위로 보상 탈취 방지) | AdMob 콘솔 > 광고 단위 |
| `REWARDED_AD_CREDITS`, `REWARDED_AD_DAILY_LIMIT` | api·vars | 보상형 광고 1회당 무상 질문권(기본 1) / 하루 한도(기본 3). AdMob 콘솔의 "서버 측 확인 URL"에 `{API}/api/v1/rewards/admob-ssv` 등록 | — (Google 공개키로 서명 검증, 별도 키 불필요) |
| `VITE_GA4_MEASUREMENT_ID` | web | 방문·유입 경로·전환 분석 | Google Analytics 4 |
| `VITE_CF_BEACON_TOKEN` | web | 쿠키 없는 방문 통계(`src/lib/analytics.ts` 가 SPA 모드 비콘을 넣는다). | Cloudflare Web Analytics([`ADS_ANALYTICS.md`](./ADS_ANALYTICS.md) §2.3.1) |
| `VITE_META_PIXEL_ID` | web | 메타 광고 전환 | Meta 이벤트 관리자 |
| `VITE_KAKAO_PIXEL_ID` | web | 카카오 광고 전환 | 카카오모먼트 |
| `VITE_KAKAO_JS_KEY` | web | 카카오톡 공유 | 카카오 디벨로퍼스 > 앱 > 플랫폼 키 > JavaScript 키 (+ 그 키의 JavaScript SDK 도메인 등록). CSP `form-action` 에 `https://*.kakao.com` 이 있어야 공유 창이 열린다(`public/_headers`) |
| `VITE_BIZ_NAME`·`VITE_BIZ_REPRESENTATIVE`·`VITE_BIZ_REG_NO`·`VITE_BIZ_MAIL_ORDER_NO`·`VITE_BIZ_ADDRESS`·`VITE_BIZ_EMAIL`·`VITE_BIZ_PHONE`·`VITE_BIZ_PRIVACY_OFFICER`·`VITE_BIZ_EFFECTIVE_DATE` | web | 약관·처리방침·첫 화면 하단의 사업자 정보와 문의처(`src/lib/legal.ts`). 비어 있는 항목은 빼고 보인다. 문의처는 서버 `SUPPORT_EMAIL` 이 있으면 그 값이 먼저다(약관 본문 포함). 토스 빌드도 같은 값을 쓰고, 토스에서만 다른 항목은 `.env.toss` 의 `VITE_TOSS_BIZ_*` 로 덮어쓴다 | 운영자가 직접 적는다. 공개 저장소에 올리지 않는 `apps/web/.env` 에만 둔다 |
| `VITE_ADMOB_TESTING` | web(`.env.app`) | `1`·`true` 면 광고 단위를 넣었어도 Google 테스트 단위를 쓴다(`src/native/env.ts`) | — |

광고 정책(노출 위치·금지 위치·프리미엄 제외): [`docs/ADS_ANALYTICS.md`](./ADS_ANALYTICS.md)

## 8. 운영 기타

| 키 | 위치 | 용도 | 기본값 |
|---|---|---|---|
| `ADMIN_API_TOKEN` | api·secret | 관리자 API(`x-admin-token` 헤더) — 환불, 질문권 지급 | 비어 있으면 관리자 계정(role=admin)만 |
| `SIGNUP_BONUS_CREDITS` | api·vars | 가입하면 바로 주는 무상 질문권 수(새로 가입하거나 게스트가 회원으로 바뀔 때 한 번). 2026-12-24 에 1로 켜기로 결정해 `apps/api/wrangler.jsonc` 의 vars 에 `"1"` 을 넣었다([결정 기록](./decisions/2026-12-paid-value-rebuild.md)). 운영 반영은 배포 뒤 확인 필요다. `GET /config` 의 `signupBonusCredits` 로 웹에 내려가 게스트 안내 문구에 쓰인다 | 0(코드 기본값. `wrangler.jsonc` 는 1) |
| `ACCESS_TOKEN_TTL_SEC` / `REFRESH_TOKEN_TTL_DAYS` | api·vars | 토큰 수명 | 3600 / 30 |
| `NODE_ENV` | api·vars | 운영 모드. `wrangler.jsonc` 는 `production`, 로컬 `apps/api/.env` 는 `development` 로 덮어쓴다. 운영 모드는 JWT 시크릿·결제사 설정을 검사하고 요청 수 제한을 켠다 | `development` |
| `APP_NAME` | api·vars | 서비스 이름 | `달달사주` |

**요청 수 제한**은 환경 변수가 아니라 `apps/api/wrangler.jsonc` 의 `ratelimits`(Cloudflare Rate Limiting 바인딩)에서 정한다. 접속 IP(`cf-connecting-ip`) 기준이고 운영 모드에서만 켜진다.

| 바인딩 | 대상 | 제한 |
|---|---|---|
| `RATE_LIMIT_API` | `/api/*` 전체. 결제 웹훅(`/payments/webhooks/*`)·스토어 알림(`/payments/iap/notifications/*`)·AdMob SSV(`/rewards/admob-ssv`)는 뺀다(서버 간 호출, 서명으로 따로 검증) | 60초에 120회 |
| `RATE_LIMIT_AUTH` | 가입·로그인·소셜 로그인 콜백·토스 로그인·비밀번호 찾기·재설정·변경·가입 이메일 인증번호(무차별 대입 방지). 같은 바인딩을 다른 키로 따로 세는 궁합 초대 조회·수락(`invite:`)과 문의 남기기(`support:`)도 각각 60초 10회 | 60초에 10회 |
| `RATE_LIMIT_SESSION` | 게스트 시작·토큰 갱신(한 IP 를 여럿이 쓰는 곳에서 막히지 않게) | 60초에 60회 |
| `RATE_LIMIT_ADMIN` | 관리자 API(`/admin/*`: 통계·회원·주문·문의 조회와 답변, 환불·질문권 지급) | 60초에 60회 |

DB 는 바인딩 `DB`(D1)로 연결되므로 주소 설정이 없다. Cloudflare 전환(2026-11) 때 `RATE_LIMIT_PER_MIN`·`AUTH_RATE_LIMIT_PER_MIN`·`TRUST_PROXY_HOPS`·`DATABASE_URL`·`PORT`·`HOST` 는 없앴다.

## 9. 토스 미니앱 (보류)

웹 출시 뒤로 미뤄 운영 Worker 에는 넣지 않았다. 켜지는 조건과 쓰임은 [`features/toss-miniapp.md`](./features/toss-miniapp.md).

| 키 | 위치 | 용도 |
|---|---|---|
| `TOSS_MTLS` (바인딩) | api·wrangler.jsonc `mtls_certificates` | 토스 서버 호출용 mTLS 인증서. 지금 `wrangler.jsonc` 에 없다 |
| `TOSS_API_BASE` | api·vars | 토스 API 주소(기본값 있음) |
| `TOSS_USER_KEY_SECRET` | api·secret | 토스 사용자 식별값(anonKey) HMAC 키. 운영에서 없으면 토스 로그인을 켜지 않는다 |
| `TOSS_IAP_SKUS` | api·secret 또는 vars | 토스 인앱결제 상품 연결(`상품ID=SKU`, 콤마 구분) |
| `TOSS_DEV_MOCK` | api·vars(개발 전용) | 운영 모드가 아닐 때 바인딩 없이 토스 연동을 모의로 켠다 |
| `VITE_TOSS_AD_REWARDED`, `VITE_TOSS_AD_BANNER_RESULT`, `VITE_TOSS_AD_BANNER_FEED` | web(토스 빌드) | 토스 광고 ID |
| `VITE_TOSS_BIZ_*` | web(`.env.toss`) | 토스에서만 다른 사업자 정보 항목(나머지는 `VITE_BIZ_*`) |
