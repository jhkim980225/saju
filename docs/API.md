# API 레퍼런스 (`/api/v1`)

- 인증: `Authorization: Bearer <accessToken>` (쿠키 미사용 — 웹·앱 공용)
- 오류 형식: `{ "error": { "code": "VALIDATION_ERROR|UNAUTHORIZED|FORBIDDEN|NOT_FOUND|CONFLICT|PAYMENT_REQUIRED|INSUFFICIENT_CREDITS|NOT_CONFIGURED|PAYMENT_FAILED|RATE_LIMITED|INTERNAL_ERROR", "message": "사용자에게 보여줄 한국어 문장", "details": … } }`
- 요청 스키마·응답 타입: `packages/shared/src/` 의 도메인별 파일(zod / TS 타입). `index.ts` 는 다시 내보내기만 합니다
- 인증 열: `-` 불필요, `opt` 선택(있으면 개인화), `✓` 필수, `admin` 관리자
- 관리자 계정(`role=admin`)은 운영 점검을 위해 모든 유료 콘텐츠(사주 풀이·리포트·타로 깊은 풀이·택일 상세)를 권한 없이 열고, AI 상담·꿈풀이에서 질문권을 쓰지 않는다(`commerce.isPremium`·`isAdmin`, 2026-12-13). 아래 표의 '권한' 은 이 경우를 따로 적지 않는다
- **잠긴 섹션의 모양**: 사주 풀이·신년운세·궁합·타로의 `sections` 는 같은 `ReadingSection` 이고, 잠긴 섹션(`locked: true`)은 `apps/api/src/modules/interpretation/lock.ts` 의 `lock()` 이 허용 목록으로 다시 만든다. 남는 칸은 `key`, `title`, `summary`, `paragraphs`, `toc`, `lockFact`, `locked`, `unlockProductId` 이고, 신년운세 화면의 분야 섹션만 `score` 가 더 남는다. `lockFact` 는 무료 원국이나 무료 화면에서 다시 셀 수 있는 값으로 만든 사실 한 줄이다. `paragraphs` 는 같은 문장 하나(`[lockFact]`)이고, 사실 한 줄이 없으면 빈 배열이며 `lockFact` 칸도 없다(옛 웹·앱 번들이 `paragraphs` 만 그리기 때문에 같은 문장을 넣는다). `toc` 는 잠금 카드에 보여 주는 목차이고 타로 섹션에는 없다. `basis`·`tips`·`keywords`·`points` 와 본문의 첫 문단 미리보기는 잠긴 응답에 실리지 않는다
- `NOT_CONFIGURED`(501)의 `message` 는 손님에게 보이는 문구라 환경 변수 이름을 넣지 않는다(`<기능>은/는 지금 이용할 수 없어요. 잠시 뒤에 다시 시도해 주세요.`). 필요한 키 이름은 `details.envKeys` 에만 실린다(`apps/api/src/lib/errors.ts` 의 `notConfigured`)

## 공통
| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| GET | `/health` (prefix 없음) | - | 헬스 체크 |
| GET | `/config` | - | 서버 주도 설정: 결제사·공개 키·소셜 로그인/AI/광고 활성 여부·기능 플래그. `ai.creditCost` 는 AI 상담·꿈풀이 한 번에 쓰는 질문권 수(`AI_CHAT_CREDIT_COST`). `auth.emailVerification` 은 이메일 가입에 인증번호 확인이 필요한지(메일이 켜져 있을 때만 true). `supportEmail` 은 문의처(`SUPPORT_EMAIL`), `notices` 는 서비스 공지 `[{ id, title, body }]`(`SERVICE_NOTICES`, 없으면 빈 배열). `signupBonusCredits` 는 가입하면 바로 주는 무상 질문권 수(`SIGNUP_BONUS_CREDITS`, 코드 기본값 0, `apps/api/wrangler.jsonc` 의 vars 는 1)이고, 웹의 물어보기 화면이 게스트 안내 문구를 이 값에 맞춘다(0 이거나 없으면 안내하지 않는다) |

## 인증 · 회원
| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| POST | `/auth/guest` | - | 게스트 시작 `{ deviceId }` → 토큰 (같은 기기 ID 는 같은 게스트). 요청 수 제한은 세션 제한(IP 60초 60회) |
| POST | `/auth/email/send-code` | - | 가입 이메일 인증번호 보내기 `{ email }` → `{ ok, expiresInSec: 600, resendAfterSec: 60 }`. 6자리 숫자(앞자리 0 허용), 10분 유효, 새로 보내면 이전 번호는 무효. 이미 가입된 이메일은 409 "이미 가입된 이메일이에요.", 같은 이메일은 60초 간격·1시간 5번까지(넘으면 429 `RATE_LIMITED` + `details.retryAfterSec`), 메일 발송 실패는 502, 메일 미설정이면 501 `NOT_CONFIGURED`. 요청 수 제한은 인증 경로 제한 |
| POST | `/auth/email/verify-code` | - | 인증번호 확인 `{ email, code }`(6자리 숫자) → `{ emailVerificationToken, expiresInSec: 1800 }`. 가장 최근 번호와만 비교하고, 한 번호로 5번까지 확인할 수 있다(틀리면 400 + `details.remainingAttempts`, 5번 틀리면 새로 받아야 함). 만료·없음도 400. 메일 미설정이면 501. 요청 수 제한은 인증 경로 제한 |
| POST | `/auth/signup` | opt | 이메일 가입 `{ email, password, nickname?, marketingConsent?, emailVerificationToken? }`. 게스트 토큰을 보내면 게스트 → 회원 전환(데이터 유지). 메일이 켜져 있으면(`/config` 의 `auth.emailVerification=true`) `emailVerificationToken` 이 필수다: 없으면 400 `details.emailVerification='required'`, 다른 이메일의 토큰·만료(30분)·이미 쓴 토큰은 400 `details.emailVerification='invalid'`. 토큰 소비와 계정 생성은 한 묶음이라 같은 토큰으로 동시에 보내도 한 번만 201. 메일이 꺼져 있으면 토큰 없이 가입되고 보낸 토큰은 무시한다 |
| POST | `/auth/login` | opt | 이메일 로그인. 게스트 토큰을 같이 보내면 게스트 데이터를 그 회원 계정으로 합친다 |
| POST | `/auth/refresh` | - | 토큰 회전 `{ refreshToken }` (재사용 탐지 시 전 세션 폐기). 요청 수 제한은 세션 제한(IP 60초 60회) |
| POST | `/auth/logout` | - | refresh token 폐기 |
| POST | `/auth/password/forgot` | - | 재설정 메일 요청 `{ email }` → 가입 여부와 관계없이 `{ ok }` (메일 미설정이면 501). 링크 30분 유효, 이전 링크 무효화 |
| POST | `/auth/password/reset` | - | 메일 링크 토큰으로 새 비밀번호 `{ token, password }` → 그 사용자의 refresh token 전부 폐기. 만료·사용됨은 400 |
| POST | `/auth/password/change` | ✓ | `{ currentPassword, newPassword }` → `{ ok, accessToken, refreshToken, … }` (이메일 계정만. 다른 기기의 로그인은 모두 끊기고 지금 기기는 응답의 새 토큰으로 이어간다) |
| GET | `/auth/oauth/:provider/authorize?redirectUri&state` | - | 소셜 로그인 URL (kakao·naver·google·apple) |
| POST | `/auth/oauth/:provider/callback` | opt | `{ code, state, redirectUri?, idToken?, name? }` → 토큰 + `isNewUser`(이번에 처음 가입했으면 true, 게스트 전환 포함. 웹의 가입 전환 집계용) (게스트 전환 지원). 받은 이메일로 이미 가입한 회원이 있으면 새 계정을 만들지 않고 409 `EMAIL_REGISTERED`(`details.provider`) |
| POST | `/auth/oauth/apple/form-post` | - | Apple form_post 수신 → 웹 콜백으로 302 |
| POST | `/auth/oauth/:provider/link` | ✓ | 계정 연결: `{ code, state, redirectUri?, idToken?, name? }` → 지금 계정에 그 소셜 로그인을 붙이고 `LoginMethodsDto`. 게스트·토스 400, 다른 회원이 쓰는 소셜 계정 409 `IDENTITY_IN_USE`, 같은 제공자의 두 번째 계정 409 |
| GET | `/auth/identities` | ✓ | 로그인 방법 목록 `{ methods: [{ provider, primary, linkedAt }] }` (가입한 방법 + 연결한 소셜 로그인) |
| DELETE | `/auth/identities/:provider` | ✓ | 연결한 소셜 로그인 해제 → `LoginMethodsDto`. 가입한 방법은 400, 연결하지 않은 방법은 404 |
| GET / PATCH / DELETE | `/auth/me` | ✓ | 내 정보 / 닉네임·마케팅 동의·푸시 수신 / **회원 탈퇴** |

## 프로필(저장한 사주)
| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| GET | `/profiles` | ✓ | 목록(대표 우선) |
| POST | `/profiles` | ✓ | `{ name, relation?, relationLabel?, birth, cityName?, isPrimary? }` — 날짜 유효성(음력·윤달 포함) 검증. `relation` 기본값 `self`, 값은 `self·spouse·lover·parent·child·sibling·friend·colleague·boss·character·other`(예전 값 `partner·family` 도 받음. `boss` 상사·`character` 최애·캐릭터는 2026-12-23 추가). `relationLabel` 은 `other`(직접 입력)일 때만 저장(10자 이내), 응답 `ProfileDto.relationLabel`. 관계가 `self` 이거나 첫 사주면 대표가 된다. 계정당 50개(동시 요청에도 넘지 않음, 넘으면 400) |
| GET / PATCH / DELETE | `/profiles/:id` | ✓ | 조회/수정/삭제 (소유자만). PATCH 는 보낸 필드만 바꾼다(기본값 없음). 구매한 리포트·택일 상세가 묶인 사주의 출생 정보 변경은 409. 대표를 끄거나(`isPrimary: false`) 지우면 남은 사주(관계 `self` 우선)를 대표로 올린다. DELETE 는 지우기 전에 이 사주로 산 리포트 중 아직 없는 것을 만들어 보관함에 남긴다 |

## 사주 · 운세 · 궁합
| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| POST | `/saju/chart` | opt | `{ birth }` 또는 `{ profileId }` → `SajuChart`(원국·오행·십신·신살·대운 등) |
| POST | `/saju/reading` | opt | 기본 풀이(`ReadingDto`). 권한에 따라 유료 섹션이 `locked` 다. 권한이 없으면 `wealth`·`love`·`career`(`unlockProductId: report_saju_mini`)와 `health`·`tenGods`·`daeun`·`year<연도>`(`report_saju_lifetime`)가 잠기고, 미니 리포트는 앞의 세 섹션을 열며, 평생 사주분석서와 관리자는 전체를 연다. 잠긴 섹션은 맨 위 「잠긴 섹션의 모양」대로 사실 한 줄(`lockFact`)과 목차(`toc`)만 실린다. `keyPoints[{ label, text, basis? }]` 의 `basis` 는 그 줄이 나온 사주 사실(일간, 월지 십성, 용신 등)이다 |
| POST | `/saju/years?from&to` | opt | 연도별 세운 점수. 기본 범위는 올해(KST) −2 ~ +7, 최대 30년 |
| GET | `/saju/manse?date=YYYY-MM-DD` | - | 만세력: 년·월·일 간지, 음력, 그 해 24절기 |
| GET | `/fortune/daily?profileId&date` | ✓ | 오늘의 운세(대표 프로필 기본) |
| POST | `/fortune/daily` | - | 비회원 오늘의 운세 `{ birth, date?, name? }` — `name` 이 있으면 "서윤님," 하고 부른다. 응답(`DailyFortuneDto`)에는 GET 과 같이 덧붙임 칸 `energy { headline, groups: [{ key, label, element, base, today }] }`(비겁·식상·재성·관성·인성 순서, `base` 원국 글자 수·`today` 일진에서 더해지는 0~2), `tips [{ label, text }]`('1분 실천'·'오늘의 마음가짐'), `meals [{ label, menu, reason }]`(점심·저녁), `spot { place, reason }`, `helper { who, reason }`, `closing` 이 들어 있다. 규칙은 [features/fortune.md](features/fortune.md) |
| POST | `/fortune/month` | opt | 이달의 흐름 `{ profileId|birth, year, month }` → `{ year, month, profileId, days: [{ date, score, grade, gradeLabel, headline }] }`. 날마다 `/fortune/daily` 와 같은 값(총운 점수·등급·한 줄), 전부 무료. `profileId` 는 로그인 필요(없으면 401, 남의 프로필 404). 볼 수 있는 달은 KST 이번 달 앞뒤 1달(지난달~다음 달), 그 밖은 400 |
| GET | `/fortune/yearly?profileId&year` | ✓ | 신년운세(`YearlyFortuneDto`). `sections` 는 `total`·`wealth`·`love`·`career`·`health` 다섯 개다. 미구매 시 `total` 만 열리고 분야 네 섹션(`unlockProductId: report_newyear_<연도>`)은 맨 위 「잠긴 섹션의 모양」에 `score` 만 더 남으며, `months` 는 첫 두 달만 열린다. `ownsLifetime` 은 요청한 프로필의 평생 사주분석서 권한(`report:lifetime:<profileId>`, 신년 패키지로 받은 것 포함)을 가지고 있는지이고 항상 내려간다. 권한 행만 보므로 관리자·기간 이용권이라는 이유만으로는 true 가 아니다. 웹은 결제 전 겹침 안내에 쓴다 |
| POST | `/compatibility` | opt | `{ profileIdA|birthA, profileIdB|birthB, lens? }` → 점수·근거·섹션(`CompatibilityDto`, 상세는 구매 시). `lens` 는 관계 유형 `romance·family·friend·work·boss·fan` 가운데 하나이고, 보내지 않으면 상대 사주의 관계에서 정한다(본인이 B 쪽이면 A 의 관계, 정할 수 없으면 `romance`). 응답의 `lens` 가 실제로 쓴 값이다. `sections` 는 궁합 핵심과 상세 궁합을 따로 잠근다. 둘 다 잠겨 있으면 다섯 섹션 `summary`(무료)·`lens`·`strengths`·`cautions`·`advice` 이고, 궁합 핵심이 열리면(관계별 미니 궁합이나 같은 두 사람의 사주 궁합 리포트 권한) `lens` 뒤에 세 섹션이 더해져 여덟 섹션 `summary`·`lens`·`lensTalk`·`lensPace`·`lensClash`·`strengths`·`cautions`·`advice` 가 된다. 잠긴 `lens` 는 `unlockProductId: report_compat_mini`, 잠긴 `strengths`·`cautions`·`advice` 는 `report_compat` 이고, 모두 맨 위 「잠긴 섹션의 모양」대로 사실 한 줄(`lockFact`)과 목차(`toc`)만 실린다(`lensTalk`·`lensPace`·`lensClash` 는 잠긴 응답에 없다). 최상위 `locked` 는 상세 궁합(뒤 세 섹션)이 잠겼는지를 말하고, 잠겨 있으면 `result.factors` 는 긍정 요인 앞 2개만 내려간다. 같은 프로필 ID 두 번은 400 |

## 유료 리포트 · AI 상담
| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| POST | `/reports` | ✓ | `{ type: lifetime|yearly|compatibility|love|career_wealth, profileId, partnerProfileId?, year? }` — 권한 없으면 **402 + details.productId**(`love` → `report_love`, `career_wealth` → `report_career_wealth`), 궁합 1회권 자동 사용(이미 열린 조합은 차감 없음). `yearly` 에서 상품이 없는 연도는 402 대신 400. `love`·`career_wealth` 는 프로필 하나에 대한 주제별 리포트로, 권한 키는 `report:love:<profileId>`·`report:career_wealth:<profileId>`(산 프로필만 열림). 규칙 기반 본문을 바로 돌려주고, AI 가 설정돼 있으면 `status: 'polishing'` + `progress: { done, total }`(덩어리 수)로 뒤에서 다듬는다. 같은 조건은 저장본(결제 직후 미리 만든 것 포함)을 돌려준다. 궁합은 두 사람 순서와 무관하게 같은 저장본이다. 만든 때와 지금의 기준 연도가 다르거나 프로필 이름이 바뀌었으면 같은 ID 로 새 본문을 만든다(신년운세는 연도만 고정이라 이름이 바뀐 경우만) |
| GET | `/reports`, `/reports/:id` | ✓ | 보관함. 리포트는 결제 확정(웹 승인·인앱결제·웹훅) 직후 자동으로 만들어진다(궁합 1회권·미니 리포트 제외 — 연애·결혼운·재물·직업운 포함). 환불되면 목록에서 빠지고 `/reports/:id` 는 402. `/reports/:id` 도 저장본이 낡았으면 새 본문으로 바꿔 돌려준다(`createdAt` 이 바뀐다) |
| GET | `/saju/sample-report` | - | 평생 사주분석서 견본 `SampleReportDto`(`title`, `subject`, `sections`, `chart`) — 예시 사주로 만든 규칙 기반 본문 전체, 잠금·AI 다듬기 없음 |
| GET | `/reports/:id/progress` | ✓ | `{ status: polishing|ready, progress: { done, total } | null }` — 다듬는 동안 본문 없이 폴링(화면은 2초 간격). ready 가 되면 `/reports/:id` 를 다시 받는다 |
| GET / POST / DELETE | `/chat?profileId&counselor` | ✓ | 상담사별 대화방(`counselor`: jin·jae·mong·do, 없으면 jin, 모르는 값은 400. `yeon` 은 2026-12-16 에 물어보기에서 빠져 400). 상담 기록 / 질문 `{ profileId, counselor?, message, requestId?, context?: { love?, work?, focus? }, source?: list|today|draw }` → `ChatReplyDto { reply, creditsLeft, generator }`(`source` 는 들어온 경로로 질문 줄에 남기는 집계용 값, 모르는 값은 400. 관리자가 숨긴 상담사에게 보낸 새 질문은 차감 전에 409 `COUNSELOR_HIDDEN`)(질문권 1회, 부족하면 402 INSUFFICIENT_CREDITS — 회원·게스트 모두 질문권 없이 묻는 길은 없다. 회원의 '하루 1번 무료'와 응답의 `usedFree`·`freeChatLeft` 는 2026-12-15 에 없앴고, 대신 매일 20:00 KST 에 회원에게 무상 질문권 1회를 준다([features/ask.md](./features/ask.md) 「매일 저녁 질문권」). 같은 `requestId` 는 한 번만 차감하고 처음 답을 돌려줌, 처리 중이면 409. AI 가 서비스 쪽 장애·문체 검사 탈락으로 답하지 못하면 차감한 몫 그대로 환급(하루 5번까지). `context` 는 상담 맞춤 정보(`CHAT_CONTEXT_OPTIONS`, `private` 은 '말하고 싶지 않아요')로 AI 프롬프트와 규칙 기반 답변이 참고하고 저장하지 않음) / 그 프로필에서 그 상담사와 나눈 대화만 삭제(화면의 '대화 지우기', 상담사를 주지 않으면 진의 방). 프로필을 지우면 그 프로필의 모든 방을 지운다. 메시지(`ChatMessageDto`)에 `counselor` 가 있다 |
| GET | `/chat/rooms?profileId` | ✓ | 상담사 목록용 `ChatRoomDto[]`: 진·재·몽·도 순서로 `{ counselor, lastMessage, lastAt }` (lastMessage 는 마지막 메시지 앞 80자, 대화가 없으면 둘 다 null) |
| GET | `/chat/counselors` | - | 물어보기 목록에 보일 상담사 `ChatCounselorsDto { counselors }`(진·재·몽·도 순서에서 관리자가 숨긴 상담사를 뺌, 진은 늘 있음). `Cache-Control: public, max-age=60`. 웹은 받지 못하면 넷 모두 보인다 |

## 타로
| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| GET | `/tarot/daily?profileId?` | ✓ | 오늘의 카드 — 같은 사람·같은 날(KST)은 같은 카드. 저장한 사주가 있으면 사주 결합 근거 포함, 전부 무료. `profileId` 를 주면 이미 저장된 오늘의 카드도 그 프로필로 사주 결합을 바꾼다(카드는 그대로) |
| POST | `/tarot/shuffle` | ✓ | `{ spread: three|feelings5|reunion5|yesno|choice|compat|celtic, topic, question?, optionA?, optionB?, partnerProfileId?, focus? }` → `{ deckToken(30분), deckSize: 78, existingReadingId }`. 카드 순서는 보내지 않음. 오늘 같은 질문으로 뽑은 리딩이 있으면 `existingReadingId` |
| POST | `/tarot/readings` | ✓ | `{ deckToken, picks: number[](0~77, 펼침 순서), spread, topic, question?, profileId?, optionA?, optionB?, partnerProfileId?, focus? }` → 리딩. 같은 날 같은 질문·이미 쓴 토큰은 **409 (details.readingId)**, 오늘 뽑고 지운 질문은 409 `details.reason='DELETED_TODAY'`, 장수·주제 불일치·만료 토큰·예·아니오 빈 질문은 400 |
| GET | `/tarot/readings`, `/tarot/readings/:id` | ✓ | 기록(최근 100개 + 그보다 오래된 구매 리딩) / 리딩 — 권한(`tarot:reading:<id>`, 또는 관리자·기간 이용권 `users.premiumUntil`. 기간 이용권은 지금 파는 상품이 없다)이 없으면 무료 자리를 뺀 자리별 풀이·자리끼리 견주어 읽기·이야기·행동·사주 근거가 잠긴 섹션(`locked`, 본문 없이 사실 한 줄)이고 최상위 `basis` 는 `null`. 사주 근거는 뽑을 때 저장한 프로필로만 만든다 |
| DELETE | `/tarot/readings/:id` | ✓ | 기록 지우기. 오늘 뽑은 리딩(오늘의 카드 제외)은 내용만 비운 표지로 남겨 예·아니오 하루 횟수와 같은 질문 판정에 계속 들어간다 |

- 결제: `POST /orders { productId: tarot_question_3 | tarot_love_5 | tarot_choice_3 | tarot_compat_5 | tarot_celtic_10, readingId }` (IAP 는 `/payments/iap/verify` 에 `readingId`). 리딩과 상품의 펼침 방식이 맞아야 하며, 지급 권한은 `tarot:reading:<readingId>` + 질문권(켈틱 크로스 3회, 나머지 1회).
- 요청의 `focus`(선택, `love|career|money|relation|self`, `packages/shared/src/tarot.ts` 의 `TAROT_FOCUS_KEYS`)는 켈틱 크로스의 고민 분야다. `/tarot/shuffle` 과 `/tarot/readings` 에 같은 값을 보낸다. 서버는 켈틱 크로스에서만 저장하고 같은 질문 판정 키에도 넣으며(분야가 다르면 다른 질문), 다른 펼침에서 보내면 무시한다. 목록에 없는 값은 400 이다. 응답(`TarotReadingDto`)의 `focus` 는 항상 실리고, 고르지 않았거나 다른 펼침이면 `null` 이다.
- 응답의 `aiStory { status, retryAt }` 는 AI 이야기의 상태이고 항상 실린다. `status` 는 다섯 가지다: `none`(무료 펼침이거나 잠긴 리딩), `ready`(AI 이야기가 있음), `off`(AI 기능이 꺼져 있음), `retry`(아직 만들지 못했고 `retryAt` 뒤에 `GET /tarot/readings/:id` 로 다시 열면 한 번 더 만든다. 다른 요청이 만드는 중일 때도 이 상태다), `failed`(리딩당 3번(`AI_STORY_MAX_ATTEMPTS`)을 모두 써서 더 만들지 않는다). `retryAt`(ISO 시각)은 `retry` 일 때만 값이 있고 나머지는 `null` 이다. 시도 사이의 간격은 10분(`AI_STORY_RETRY_MS`)이다. AI 이야기가 없으면 `story` 섹션에는 규칙 기반 이야기가 실리고(`generator: 'rule'`), 실패해도 결제와 질문권은 바뀌지 않는다.
- 유료 펼침의 `sections` 순서는 `overview`(총평, 무료), 자리별 `pos-<자리 키>`, `links`(자리끼리 견주어 읽기), `story`(카드끼리 이어지는 이야기), `actions`(지금 해 볼 수 있는 행동), 사주가 있으면 `saju`(사주로 본 근거)다. `links` 가 견주는 쌍의 수는 `TAROT_LINK_PAIRS` 가 정한다(3장 1쌍, 속마음·재회·궁합 타로 2쌍, 켈틱 크로스 5쌍. 양자택일에는 이 섹션이 없다). 잠긴 섹션은 맨 위 「잠긴 섹션의 모양」대로이고 `toc` 는 없다. 잠긴 `saju` 섹션의 `summary` 는 무엇을 읽는 섹션인지만 말하는 안내 문장이고, 열린 응답의 요약(힘이 되는 카드의 장 수)은 잠긴 응답에 싣지 않는다.

### 2차 펼침 방식 (예·아니오 · 양자택일 · 궁합 타로 · 켈틱 크로스)
`/tarot/shuffle`·`/tarot/readings` 를 그대로 쓰고, `spread` 와 `topic` 을 같은 이름으로 보낸다(펼침 방식이 곧 주제).

| spread / topic | 장수 · 자리 | 추가 입력 | 무료 범위 | 깊은 풀이 상품 |
|---|---|---|---|---|
| `yesno` | 1 · 기울기 | `question` 필수(화면에서) | 전부 무료, **KST 하루 1회**(`TAROT_YESNO_DAILY_FREE`) | 없음 |
| `choice` | 3 · 지금의 나 / A를 고르면 / B를 고르면 | `optionA`·`optionB` 필수(각 1~20자, 서로 달라야 함) | 카드·총평 첫 문단·'지금의 나' 자리 | `tarot_choice_3` 990원 (질문권 1회) |
| `compat` | 5 · 나의 마음 / 상대의 마음 / 서로 끌리는 점 / 조율할 점 / 함께 챙길 것 | `partnerProfileId` 필수(내 프로필, 나와 다른 사람). `profileId`(나)가 없으면 대표 프로필 | 카드·총평 첫 문단·'나의 마음' 자리 | `tarot_compat_5` 2,900원 (질문권 1회) |
| `celtic` | 10 · 지금 상황 / 가로막는 것 / 바탕 / 지나가는 것 / 바라는 것 / 다가오는 것 / 나의 태도 / 주변 / 바람과 걱정 / 흐름의 방향 | — | 카드·총평 첫 문단 (자리 풀이는 모두 깊은 풀이) | `tarot_celtic_10` 4,900원 (질문권 3회) |

- 같은 질문 판정 키에 양자택일은 선택지 A·B, 궁합 타로는 상대 프로필까지 넣는다(같은 질문이라도 선택지·상대가 다르면 새로 뽑는다).
- 예·아니오: 오늘 같은 질문이면 횟수와 상관없이 `existingReadingId` 로 안내하고, 새 질문인데 무료 횟수를 다 썼으면 셔플·뽑기 모두 **429 `RATE_LIMITED` (details: `{ readingId: 오늘 본 리딩, limit }`)**.
- 응답(`TarotReadingDto`) 추가 필드: `lean`(예·아니오 기울기 `yes|maybe|no`, 그 외 null), `options`(`{ a, b }`), `partnerName`. 궁합 타로의 사주 근거는 두 사람의 일간·용신으로 읽는다(`basis`: `근거: 민수 일간 庚金·용신 木 · 지은 일간 戊土·용신 火 · 카드 원소 …`).
- 양자택일은 어느 한쪽을 정답으로 표시하지 않는다 — 한 줄은 '지금의 나' 카드, 행동은 지금의 나·A·B 에서 하나씩, 사주 근거의 용신 비교도 '지금의 나' 카드로 한다.
- AI 이야기 문단(`ANTHROPIC_MODEL_PREMIUM`)은 유료 펼침에서만 만든다. 예·아니오는 규칙 기반만.

#### 예·아니오 기울기 표
기울기는 카드와 방향만으로 정한다(사주·질문은 바꾸지 않는다). 원본은 카드 문안의 `yesNo` 값(`apps/api/src/modules/tarot/content/*`, `yesno.ts`)이고, `apps/api/test/tarot.test.ts` 가 이 표와 문안이 같은지 확인한다. maybe 는 화면에서 '조건부'로 보여 주고 카드의 조언을 조건으로 붙인다.

| 기울기 | 정방향 (78장) | 역방향 (78장) |
|---|---|---|
| 예 `yes` | 아래 두 줄에 없는 51장 | 완드 5 · 컵 4 · 컵 7 · 소드 8 (4장 — 막힘이 풀리는 카드) |
| 조건부 `maybe` | 여사제 · 은둔자 · 정의 · 매달린 사람 · 죽음 · 달 · 완드 5 · 완드 10 · 컵 4 · 컵 7 · 소드 2 · 소드 4 · 소드 페이지 · 펜타클 2 · 펜타클 4 · 펜타클 7 (16장) | 위·아래 줄에 없는 51장 |
| 아니오 `no` | 악마 · 탑 · 컵 5 · 컵 8 · 소드 3 · 소드 5 · 소드 7 · 소드 8 · 소드 9 · 소드 10 · 펜타클 5 (11장) | 바보 · 마법사 · 여사제 · 황제 · 연인 · 전차 · 은둔자 · 운명의 수레바퀴 · 정의 · 매달린 사람 · 죽음 · 완드 7 · 완드 나이트 · 컵 에이스 · 소드 에이스 · 소드 페이지 · 소드 나이트 · 소드 퀸 · 소드 킹 · 펜타클 2 · 펜타클 7 · 펜타클 나이트 · 펜타클 킹 (23장) |

역방향 35%(`deck.ts`)를 반영한 실제 비율은 대략 예 44% · 조건부 36% · 아니오 20%.

## 꿈해몽
| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| POST | `/dream/interpret` | ✓ | AI 꿈풀이 `{ text(5~500자), profileId?, withoutSaju?, requestId? }` — `requestId`(영문·숫자·`-_` 8~64자, 보낼 때마다 새로)가 같은 요청은 한 번만 차감하고, 두 번째 요청에는 같은 꿈 이야기로 엮은 기본 풀이를 돌려준다(처음 풀이는 저장하지 않음, 처리 중이면 409) → `DreamInterpretationDto { symbols, headline, paragraphs, generator: ai|rule, creditsCharged, creditsLeft, profileName, crisis, notice, disclaimer }`. 꿈 이야기에서 사전 상징을 찾아(규칙 기반 근거) AI(`ANTHROPIC_MODEL`)가 풀이. **AI 연동 시 질문권 1회**(AI 상담과 같은 `AI_CHAT_CREDIT_COST`, 부족하면 402 INSUFFICIENT_CREDITS), AI 실패 시 기본 풀이 — 서비스 쪽 장애·문체 검사 탈락이면 차감한 몫 그대로 환급(유상분은 유상으로, 하루 5번까지), 거절이면 차감 유지(`creditsCharged` 에 반영). **AI 미설정이면 사전 해석을 엮은 기본 풀이, 차감 없음.** 사주는 지정 프로필 → 대표 프로필 순(AI 풀이에만 사용), 남의 프로필은 400. 꿈 이야기는 저장하지 않음 |

- 사전(337항목·검색·분류)은 API 가 아니라 `@saju/shared/dream`(`packages/shared/src/dream/`)을 웹이 직접 번들한다 — 웹 `/dream`, `/dream/:slug`(별칭 주소는 대표 키워드로 이동), `/dream/ask`. 계약 타입도 같은 곳에 있다.

## 띠별 · 별자리 운세 (무료 공개 콘텐츠)
| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| GET | `/zodiac?period&date` | - | 12띠 한 줄 요약 `ZodiacOverviewDto` (띠·흐름·제목·근거 한 줄, 이번 주는 좋은 날·살필 날 요일) |
| GET | `/zodiac/:animal?period&date` | - | 띠 하나 `ZodiacFortuneDto` — `animal`: `rat ox tiger rabbit dragon snake horse sheep monkey rooster dog pig` |
| GET | `/horoscope?period&date` | - | 12별자리 한 줄 요약 `HoroscopeOverviewDto`. 별자리는 `date` 가 1900~2049년이어야 한다(행성 궤도 근사 범위, 밖이면 400). 띠는 1900~2100년. `date` 없이 부르면 KST 오늘로 계산하고 캐시를 KST 자정 너머로 주지 않는다 |
| GET | `/horoscope/:sign?period&date` | - | 별자리 하나 `HoroscopeDto` — `sign`: `aries taurus gemini cancer leo virgo libra scorpio sagittarius capricorn aquarius pisces` |

- `period`: `today`(기본) · `tomorrow` · `week`(그 날이 속한 월~일) · `month` · `year`. `date`: `YYYY-MM-DD`(KST, 기본 오늘, 1900~2100). 잘못된 값은 400, 없는 띠·별자리는 404.
- 개인 정보를 받지 않고 같은 입력이면 같은 응답이라 `Cache-Control: public, max-age=600`.
- 띠: `pillar`(오늘·내일 일진 / 이번 달 월건 / 올해 세운, 이번 주는 `null`), `reasons`(관계와 오행 작용 근거), `keyDays`(이번 주 좋은 날·살필 날), `lucky`, `years`(7~90세 년생별 한 줄 + 근거), `range`(이번 달은 절기 달, 올해는 입춘~입춘), `basisNote`(입춘 기준 안내).
- 별자리: `sky`(달·태양·목성·토성이 지나는 별자리, 내 별자리에서 몇 번째 자리·각, 근거 문장), `keyDays`(이번 주), `range`(이번 달은 태양이 지금 별자리에 머무는 기간, 올해는 그 해 1~12월), `basisNote`(계산 방법·오차).
- 계산 방법: [`SAJU_ENGINE.md`](SAJU_ENGINE.md) §7. 생일 → 별자리는 `@saju/shared` 의 `starSignOfBirthday(month, day)` (날짜표, 경계일 `isCusp`).

## 커머스
| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| GET | `/products` | opt | 상품 카탈로그(판매가·계정당 구매 가능 여부. 가격은 고정이고 정가·할인 마감 칸은 없다). `requiresPartner` 는 상대 사주를 함께 받는 상품(`report_compat`·`report_compat_mini`)에서 참이다. `webCheckout` 은 웹 결제창으로 살 수 있는지이고, 링크형 결제사(그로블)가 설정돼 있는데 그 상품의 결제창만 연결되지 않았을 때 `false` 다(목업 결제나 결제사 미설정 환경에서는 `true`). 웹은 `false` 인 상품을 상점과 결제 시트에 진열하지 않고, 앱과 토스 빌드는 이 값을 보지 않는다([features/payments.md](features/payments.md)). 2026-12-23 부터 `perUserLimit`·`badge` 가 있는 상품이 없다 |
| POST | `/orders` | ✓(회원) | `{ productId, profileId?, partnerProfileId?, readingId?, resumeOrderId? }` → 결제창 파라미터(`CheckoutDto`). `report_compat_mini` 는 `profileId`·`partnerProfileId` 가 모두 있어야 하고 없거나 같으면 400 이다. 결제사가 설정되지 않았으면 501 `NOT_CONFIGURED` 이고, 그로블은 설정돼 있는데 그 상품의 결제창만 연결되지 않았으면 주문을 만들기 전에 501 `NOT_CONFIGURED` 와 `details: { envKeys, reason: 'CHECKOUT_NOT_LINKED' }` 를 돌려준다(문구는 '<상품 이름>은/는 지금 결제할 수 없어요. 다른 상품을 고르거나 잠시 뒤에 다시 시도해 주세요.'). 409 `details.reason`: `PAYMENT_IN_PROGRESS`(같은 상품·대상의 결제를 30분 안에 시작함, `orderId` 를 `resumeOrderId` 로 보내면 같은 주문의 결제창), `ALREADY_OWNED`(이미 가진 리포트·풀이), `ALREADY_PAID`(이어서 결제하려던 주문이 결제 확인됨), `PENDING_TARGET`(사주 없이 먼저 결제한 같은 상품이 있음). 결제창 링크형 결제사(그로블)만 진행 중 확인을 한다. 사주에 묶이는 리포트는 `profileId` 가 필요하지만, 저장한 사주가 하나도 없는 회원은 `profileId` 없이 주문할 수 있다(사주 없이 먼저 결제하기, 2026-12-15): 리포트 권한을 맡아 두었다가 사주를 처음 저장하면(`POST /profiles`) 그 사주로 연다 |
| POST | `/orders/pending-targets/assign { profileId }` | ✓ | 사주 없이 먼저 결제한 주문(`needsProfile`)의 대상을 이 사주로 정한다 → `{ assigned }`(정한 주문 수). 사주가 둘 이상이라 자동으로 정해지지 않은 경우에 쓴다. 내 사주가 아니면 400, 그 사주로 같은 리포트를 이미 가졌으면 409 `ALREADY_OWNED` |
| POST | `/orders/:id/refund-request { reason }` | ✓ | 고객 환불 요청. `reason` 은 `not_opened`(구매 7일 안·열지 않음·함께 받은 유상 질문권 안 씀, 질문권 팩은 기간 없음) 또는 `duplicate`(같은 대상으로 같은 상품을 먼저 결제한 주문이 있음). 주문 `metadata` 에 `refundRequestedAt`·`refundReason` 을 남기고 운영 알림을 한 번 보낸다(다시 요청하면 알림 없이 같은 응답). 실제 환불은 하지 않는다. 남의 주문 404, 결제 완료가 아니거나 조건에 맞지 않는 사유 409, 인앱결제 400 |
| GET | `/orders`, `/orders/:id` | ✓ | 주문 내역(`refundRequestedAt`, 지금 요청할 수 있는 사유 `refundReasons`, 사주 없이 먼저 결제해 대상이 정해지지 않았는지 `needsProfile` 포함. `refundReasons` 는 목록에서만 채우고 단건은 빈 배열). 그로블 미결 주문을 `/orders/:id` 로 조회하면 첫 조회 시각을 남기고, 20초 넘게 지나 다시 조회하면 결제 확인 대기 표시(`awaitingAt`)를 남긴다(결제 확인 지연 알림 대상) |
| POST | `/payments/confirm` | ✓ | `{ provider, orderId, amount, paymentKey? }` 서버 승인 + 금액 검증 + 지급 (멱등). 계정당 한도 초과는 409 `PER_USER_LIMIT`(결제사 취소에 성공하면 주문 `canceled`, 실패하면 `failed` + 운영 알림) |
| POST | `/payments/fail` | ✓ | `{ orderId, code?, message? }` 결제창 취소/실패 기록(미결 주문만 `failed`). 그로블 결제 확인 화면의 '결제하지 않고 돌아가기'도 `code: USER_CANCEL` 로 부른다. 그 뒤 결제 알림이 오면 그대로 지급된다 |
| POST | `/payments/iap/check` | ✓(회원) | `{ platform, productId, profileId?, readingId? }` → `{ ok: true }`. 스토어 결제창을 띄우기 전 확인. 판매 중지·출시 예정 409 `NOT_FOR_SALE`, 한도 초과 409 `PER_USER_LIMIT`, 이미 가진 콘텐츠 409 `ALREADY_OWNED`, 대상 오류 400 |
| POST | `/payments/iap/verify` | ✓(회원) | `{ platform, productId, receipt, profileId?, readingId? }` 인앱결제 검증·지급 (거래 ID 멱등, 같은 거래는 같은 답). 리포트 상품에 `profileId` 가 없으면 대표 프로필로 채운다. 지급 거절은 409(`NOT_FOR_SALE`·`PER_USER_LIMIT`·`ALREADY_OWNED`) 또는 402(`REVOKED`)이고 `details: { reason, finish }` 의 `finish` 가 true 면 앱이 지급 없이 스토어 거래를 끝낸다(iOS·환불된 거래), false 면 거래를 그대로 둔다(Android 자동 환불) |
| POST | `/payments/webhooks/:provider` | - | groble·toss·portone·mock 웹훅 (원문 서명 검증, 이벤트 멱등). groble: `X-Groble-Signature`(HMAC-SHA256 `"{timestamp}.{body}"`)·±5분, `payment.completed` → ref(주문 ID)·결제창·금액 대조 후 지급, `payment.refunded`(전액) → merchantUid 로 찾아 회수(완료 알림보다 먼저 오면 결제 키를 무효로 표시해, 뒤에 온 완료 알림은 지급 없이 주문을 `refunded` 로 닫음), 그 밖은 기록. 서명 실패 400 |
| POST | `/payments/iap/notifications/apple` | - (Apple 서명) | App Store Server Notifications V2 `{ signedPayload }` — x5c 체인을 Apple Root CA - G3 까지 검증, `REFUND`·`REVOKE` → 지급분 회수, `REFUND_REVERSED` → 복구, 그 밖은 기록. notificationUUID 멱등. 위조 400, 키 없으면 501 |
| POST | `/payments/iap/notifications/google` | - (Pub/Sub OIDC) | Google Play RTDN Pub/Sub 푸시 — `Authorization: Bearer` OIDC 토큰 검증(audience·서비스 계정), `voidedPurchaseNotification` → 지급분 회수, 그 밖은 기록. messageId 멱등. 인증 실패 401, 키 없으면 501 |
| GET | `/wallet` | ✓ | 질문권(유상/무상)·원장·보유 권한 → `WalletDto { credits, paidCredits, freeCredits, ledger, entitlements }`. `dailyFreeChat` 칸은 2026-12-15 에 없앴다. 매일 저녁 질문권은 원장에 memo `매일 저녁 질문권` 줄로 보인다 |
| POST | `/admin/orders/:id/refund` | admin | 환불: 결제사 취소 + 권한·질문권 회수(같은 권한을 주는 다른 유효 주문이 있으면 그 권한은 남긴다) |
| POST | `/admin/users/:id/credits` | admin | 무상 질문권 지급 |
| GET | `/admin/stats?days=7\|14\|30` | admin | 운영 통계: 오늘을 포함한 최근 N일(KST)의 날짜별 새 계정·가입·탈퇴·결제·매출·환불·타로·상담·꿈풀이·리포트·AI 호출·예상 비용·서버 오류, 누적 합계, 상품별 판매, 가입 방식, 최근 주문 20건(회원 ID 로만 잇는다). 웹 `/admin` 화면이 쓴다 |
| GET | `/admin/credits?days=7\|14\|30` | admin | 질문권 원장 집계(`AdminCreditsDto`, 집계만·이메일·이름·회원 ID 없음): `summary`(기간 안 지급 유상·무상, 상담·꿈풀이에 쓴 몫, 장애·문체 탈락 환급, 결제 환불 회수, 지금 잔액 합(탈퇴 제외 전체 계정), 지금 무상 잔액이 상한 이상이라 저녁 질문권을 건너뛸 회원 수), `categories`(출처 12가지별 건수·증감·그중 유상 증감, 어디에도 맞지 않는 줄은 `other`), `dailyTicket`(`firstDate`, 날짜별 `days`: `date`·`ranAt`(예약 실행 시작 시각, 기록 전 날은 원장 첫 지급 시각)·`members`(대상 회원)·`granted`(지급)·`skipped`(무상 잔액 상한이라 건너뜀)·`recorded`(실행 결과 기록 `cron_runs.result` 에서 읽었는지, false 면 원장 추정이고 `members`·`skipped` 는 null)·`status` `ok`\|`all_capped`\|`partial`\|`failed`\|`missed`\|`none`\|`waiting`\|`before_start`), `balances`(회원 잔액 0·1·2·3~10·11 이상별 인원과 그중 유상 잔액이 있는 인원). 웹 `/admin/credits` 화면이 쓴다 |
| GET | `/admin/ops?days=7\|14\|30` | admin | 운영 상태(`AdminOpsDto`, `no-store`): `cronJobs`(예약 작업 7개마다 `name`·`schedule`·`cron`·`enabled`·`lastStartedAt`·`lastDurationMs`·`lastOk`·`lastError`(오류 이름·짧은 메시지 200자)·기간 안 `runs`·`failures`·`delayed`·`status` `ok`\|`failed`\|`delayed`\|`off`\|`never`), `webhooks`(최근 결제 웹훅·스토어 알림 30건: `receivedAt`·`provider`·`providerLabel`·`type`·`productName`·`amount`·`orderId`·`result` `processed`\|`duplicate`(이미 처리한 이벤트를 다시 받음)\|`pending_target`(사주 저장 전 결제, `pending:` 권한이 남은 주문)\|`refund_needed`(지급하지 않은 중복 결제·이미 가진 콘텐츠 결제)\|`unprocessed`. 결제자 정보 없음), `pendingPayments`·`delayedPayments`(결제 확인 화면에서 기다린 미결제 주문, 그중 30분 넘김), `lockedLogins`(지금 잠긴 이메일 수), `daily`(날짜별 `serverErrors`·`aiCalls`·`aiFailures`·`aiCostKrw`·`aiByKind`). 웹 `/admin/ops` 화면이 쓴다 |
| GET | `/admin/todo` | admin | 대시보드 '확인할 일'(`AdminTodoDto`, `no-store`): `openInquiries`(답변 대기 문의), `refundRequests`(환불 요청한 결제 완료 주문), `delayedCronJobs`(지연된 예약 작업), `failedCronJobs`(마지막 실행이 실패한 예약 작업), `deadlines`(`GET /admin/content` 의 `deadlines` 와 같은 꼴: 날짜가 있고 끝나지 않은 일 가운데 기한 지난 일, 30일 이내 일, 다음 마감 하나. 기한이 이른 것부터). 웹 `/admin` 화면이 쓴다 |
| GET | `/admin/marketing` | admin | 마케팅 집계(`AdminMarketingDto`, `no-store`, 숫자만·이메일·이름·닉네임·생년월일·회원 ID 없음, 날짜는 KST·기간은 오늘 포함): `members`(`total` 지금 회원(탈퇴·게스트 제외), `new7d`·`prev7d`(그 앞 7일)·`new30d` 기간 안 회원이 된 수(registered_at, 나중에 탈퇴한 회원 포함), `marketingConsent`, `pushReceivers`(푸시 수신을 켜 두고 기기 토큰이 있는 회원), `pushReceiversWithGuests`(같은 조건 게스트 포함), `paidOf30d`(30일 신규 회원 가운데 결제를 마친 주문이 하나 이상, 환불된 주문 포함)), `signupsByProvider`(30일 신규 회원의 `provider` 별 수, `email`·`kakao`·`naver`·`google`·`apple` 순서로 0 포함), `daily`(최근 14일 최신부터 `date`·`newGuests`(그날 게스트로 만들어진 계정: registered_at 이 없거나 created_at 보다 10초 넘게 늦은 행)·`signups`·`firstPayers`(회원마다 가장 이른 paid_at 이 그날)·`invitesCreated`·`invitesConnected`), `invites`(30일에 만든 궁합 초대의 `created`·`connected`(connected_at 있음)·`revoked`·`expired`(대기인 채 기간 지남)), `push`(`enabled`, `days` 최근 7일 최신부터 하루 집계 `push.*` 의 `users`·`sent`·`failed`·`removed`·`skipped`, 기록 없는 날은 `recorded:false` 와 null), `attendance`(`today`, `last7d`(7일 출석 수 합), `rewards30d`(reward_credits > 0 인 출석 행), `retentionDays` 40). 웹 `/admin/marketing` 화면이 쓴다 |
| GET | `/admin/users?q=&kind=members\|guests\|deleted\|all&page=` | admin | 회원 목록 50명씩: 회원 ID·이메일·닉네임·가입 방식·질문권(유상)·사주 수·결제 건수와 금액·가입/생성/탈퇴 시각. `q` 는 회원 ID 앞부분, 이메일·닉네임 일부 |
| GET | `/admin/users/:id` | admin | 회원 상세: 계정 정보, 연결한 로그인, 저장한 사주(이름·관계만), 주문 100건, 질문권 원장 100건, 이용 권한, 누적 이용량. 없으면 404 |
| GET | `/admin/orders?q=&status=all\|paid\|refund_requested\|pending\|failed\|canceled\|refunded&page=` | admin | 주문 목록 50건씩: 회원 ID·이메일, 상품, 금액, 상태, 결제 수단, 환불 요청 시각. `q` 는 주문 번호·회원 ID·이메일 일부 |
| GET | `/admin/content` | admin | 콘텐츠 점검(`AdminContentDto`, `no-store`): `today`(KST 날짜), `payments`(`provider`·`grobleActive`·`grobleConfigured`·`linkedCount`·`linksInvalid`), `products`(판매 중인 상품마다 `productId`·`name`·`type`·`price`·`grobleLinked`·`iosProductId`·`androidProductId`·`status` `ok`\|`no_checkout`. 결제창 링크 주소는 넣지 않는다), `deadlines`(`id`·`title`·`dueDate`(KST 날짜, 날짜 없는 일은 null)·`dueLabel`(날짜 또는 '출시 전' 같은 글)·`daysLeft`(날짜 없으면 null)·`status` `done`\|`upcoming`(30일보다 더 남음)\|`soon`(30일 이내)\|`overdue`\|`open`(날짜 없는 일이 남음)·`source`·`note`). 그림 준비 상태는 웹이 번들에서 계산한다. 웹 `/admin/content` 화면이 쓴다 |
| GET | `/admin/counseling?days=7\|14\|30` | admin | 상담 이용 집계(`AdminCounselingDto`, `no-store`, 개수만·대화 내용·이메일·이름·회원 ID 없음): `summary`(`questions`, `answers` 종류별 `ai`·`rule`·`filtered`·`crisis`·`unrecorded`(0018 전 기록), `aiRate`(종류를 아는 답 가운데 AI, 없으면 null), `refunds`(상담 차감을 돌려준 환급), `refundsWithoutRoom`(대화를 지워 상담사를 모르는 환급)), `counselors`(진·재·몽·도마다 `questions`·`rooms`·`members`·`guests`·`answers`·`refunds`), `sources`(`list`·`today`·`draw`·`none` 마다 상담사별 질문 수와 `total`). 웹 `/admin/counseling` 화면이 쓴다 |
| GET | `/admin/personas` | admin | 페르소나 보기(`AdminPersonasDto`, `no-store`): `aiEnabled`, `model`, `common`(공통 규칙 `CHAT_COMMON`), `evalQuestions`, `personas`(상담사마다 `persona` 정의 전체·`visible`·`alwaysVisible`(진)·`updatedAt`·`preview`(조립된 지시문, 사주 요약 자리는 `[사용자 사주 요약]`)), `evals`(최근 말투 점검 30건 요약, 답 전문 없음, 5분 넘은 실행 중 기록은 `failed`) |
| PATCH | `/admin/personas/:counselor` | admin | 목록에 보이기 `{ visible }` → `AdminPersonaDto`. 진을 끄면 400(진은 늘 보이므로 넷을 모두 끌 수 없다). 모르는 상담사(`yeon` 포함) 400 |
| POST | `/admin/personas/:counselor/eval` | admin | 말투 점검: 예시 질문(`evalQuestions`) 수만큼 실제 모델을 불러 판정하고 저장 → `AdminPersonaEvalDetailDto`(`summary`·`answers[{ question, text, failure, checks }]`). AI 키가 없으면 501 `NOT_CONFIGURED`, 같은 상담사의 점검이 실행 중이면 409 `EVAL_RUNNING`. 비용이 드는 요청이라 화면은 실행 전에 확인을 받는다 |
| GET | `/admin/personas/:counselor/evals/:id` | admin | 말투 점검 한 번의 질문·답 전문과 답마다의 판정(`AdminPersonaEvalDetailDto`). 다른 상담사의 기록이거나 없으면 404 |

## 궁합 초대 링크
문서: [features/compatibility.md 「궁합 초대 링크」](./features/compatibility.md#궁합-초대-링크). 토큰은 주소가 아니라 본문으로 보낸다. `/compat-invites/lookup`·`/compat-invites/accept` 는 접속 IP 당 60초 10회(운영, 인증 제한 바인딩의 `invite:` 키). 상대의 생년월일·태어난 시각·원국(일주·띠·차트)·근거 목록·프로필 ID 는 어떤 응답에도 넣지 않는다.

| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| POST | `/compat-invites` | ✓(게스트 가능) | `{ profileId(내 프로필), inviterLabel?(20자, 한 줄) }` → 201 `CompatInviteLinkDto { invite, token, url }`. 토큰은 32바이트 난수(base64url 43자)이고 서버에는 SHA-256 만 남는다. 연결 기한은 만든 때부터 14일. 연결 전 초대가 20개면 409 `INVITE_LIMIT`. 남의·없는 프로필 404 |
| GET | `/compat-invites` | ✓ | `{ sent, received }` — 보낸 초대(모든 상태, 최근 50개)와 받아서 연결한 초대(최근 50개). `CompatInviteDto`: `role`·`status`(`pending·connected·revoked·expired`)·`myProfileName`(내 사주 이름)·`partnerLabel`(상대가 적은 이름)·`myLabel`·기한·연결 시각 |
| POST | `/compat-invites/lookup` | opt | `{ token }` → `CompatInvitePublicDto { inviterLabel, status, expiresAt, mine, acceptedInviteId }`. 연결된 뒤에는 두 사람이 아니면 `inviterLabel` 이 null. 모르는 토큰 404, 형식 오류 400 |
| POST | `/compat-invites/accept` | ✓(게스트 가능) | `{ token, profileId(내 프로필), inviteeLabel?(20자), consent: true }` → `{ inviteId }`. `consent` 가 `true` 가 아니면 400 "궁합 결과를 함께 보는 것에 동의해 주세요." 동시 요청에도 한 사람만 연결(`atomic` guard). 연결한 본인이 다시 부르면 같은 결과. 409 `details.reason`: `INVITE_ALREADY_ACCEPTED`(다른 사람이 연결)·`INVITE_REVOKED`·`INVITE_EXPIRED`·`INVITE_OWN`(내가 보낸 초대). 남의 프로필 404 |
| POST | `/compat-invites/:id/link` | ✓(초대한 사람) | 링크 다시 만들기(연결 전만) → 201 `CompatInviteLinkDto`. 전 링크는 404. 연결됨·공유 끝남·기간 지남 409 |
| GET | `/compat-invites/:id/result` | ✓(두 사람) | `CompatInviteResultDto` — 보는 사람이 `a`(내 사주 이름), 상대가 `b`(상대가 적은 이름, 없으면 '상대'). `result` 는 `score·grade·categories` 만, `sections` 는 무료 섹션만(잠긴 섹션·`basis`·`unlockProductId`·`toc` 없음). `headline` 은 두 사람이 같은 글을 본다. 연결 전·공유 끝남·지워짐·두 사람이 아님은 404 |
| POST | `/compat-invites/:id/revoke` | ✓(받은 사람) | 공유 그만두기 → 204. 상태 `revoked`, 받은 사람 쪽 값(사용자·사주·이름·동의 시각)을 지운다. 연결된 내 초대가 아니면 404 |
| DELETE | `/compat-invites/:id` | ✓(초대한 사람) | 초대 지우기 → 204(행 삭제, 받은 사람 쪽 결과도 사라짐). 내 초대가 아니면 404 |

## 보상형 광고 (앱)
| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| GET | `/rewards/admob-ssv` | - (Google 서명) | AdMob 서버 측 확인 콜백 → 서명 검증 후 무상 질문권 지급 (거래 ID 멱등, 하루 한도). IP 요청 수 제한에서 뺀다. `custom_data` 는 읽지 않는다 |
| GET | `/rewards/status` | ✓ | 오늘 남은 보상 횟수 |

## 출석 체크
| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| POST | `/attendance/check` | ✓(회원만, 게스트는 403) | 오늘(KST) 출석 → `AttendanceDto { date, streak, cycleDay, cycleDays, rewardCredits, rewardedToday, rewardSkipped, firstCheckToday, credits }`. 같은 날 여러 번 불러도 출석·지급은 한 번이고 같은 출석을 돌려준다(`firstCheckToday` 만 false). 7일 연속(7의 배수인 날)이면 무상 질문권 1회(원장 `memo='출석 보상'`, `ref_type='attendance'`). 같은 주기(최근 7일)에 한 번, 한 달(KST)에 5번까지이고 월 상한에 걸리면 `rewardSkipped: 'MONTHLY_CAP'`. 웹은 오늘의 운세 화면을 열 때 자동으로 부른다([features/attendance.md](features/attendance.md)) |

## 문의하기
| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| POST | `/support/inquiries` | ✓(게스트 포함) | 문의 남기기 `{ type: error|feedback|refund, body, contactEmail?, orderId? }` → **201** `InquiryDto`. 본문 5~2,000자(앞뒤 빈칸·제어 문자 제거 뒤), `contactEmail` 은 답변 안내 메일을 받을 주소(선택, 빈 문자열은 없음), `orderId` 는 내 주문만(아니면 404). 계정당 1시간 5건·24시간 10건(넘으면 **429** `RATE_LIMITED`), 접속 IP 당 60초 10회(운영). 운영 알림은 유형만 보낸다 |
| GET | `/support/inquiries` | ✓ | 내 문의 최근 100건 `InquirySummaryDto[] { id, type, status: open|answered|closed, preview, createdAt, answeredAt }` |
| GET | `/support/inquiries/:id` | ✓ | 내 문의 `InquiryDto`(+ `body`, `answer`, `contactEmail`, `order`, `updatedAt`). 남의 문의 404 |
| GET | `/admin/inquiries?type=&status=&q=&page=` | admin | 문의 목록 `{ items, total, page, pageSize: 50, openCount }`. `type`·`status` 는 `all` 기본, `q` 는 회원 ID 앞부분·회원 이메일·연락받을 이메일 일부 |
| GET | `/admin/inquiries/:id` | admin | 문의 상세(본문·답변·연락받을 이메일·관련 주문) |
| PATCH | `/admin/inquiries/:id` | admin | 답변·상태 `{ answer?, status? }`(하나는 필수). 답변만 보내면 `answered`, 답변 없이 `answered` 는 400. 답변이 바뀌고 연락받을 이메일이 있으면 안내 메일(메일이 켜져 있을 때, 답변 내용 없음) |

규칙: [features/support.md](features/support.md)

## 토스 미니앱 (보류: 웹 출시 뒤)
토스 빌드(`apps/web` build:toss)만 쓴다. 웹·앱 화면은 호출하지 않는다. 연동 키·mTLS 인증서가 없으면 꺼져 있다.

| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| POST | `/auth/toss` | 선택 | 토스 로그인 인가 코드로 가입·로그인. 게스트로 쓰던 데이터는 계정으로 옮긴다 |
| GET | `/payments/iap/toss/products` | - | 토스 인앱결제로 파는 상품(연결된 SKU 만) |
| POST | `/payments/iap/toss/orders` | ✓ | 토스 인앱결제 주문 만들기 |
| POST | `/payments/iap/verify` | ✓ | `platform: 'toss'` 이면 토스 주문 검증 후 지급 |
| POST | `/rewards/toss/start`, `/rewards/toss/claim` | ✓ | 토스 보상형 광고 시작·지급. `{ kind: 'unlock', slot: 'tomorrow_fortune' }` 만 받는다. `kind: 'credit'`(질문권)은 부르는 화면이 없어 꺼져 있어 **403** `FORBIDDEN`(`details.reason: 'CREDIT_REWARD_OFF'`). 같은 날 이미 열었으면 `start` 가 **409**(`details.reason: 'DAILY_LIMIT'`) |

## 푸시
| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| POST / DELETE | `/push/tokens` | ✓ | FCM 토큰 등록/해제 `{ token, platform: web|ios|android }` |

## 토정비결 (무료)
| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| POST | `/tojeong` | opt | `{ birth?: { calendar, year, month, day, isLeapMonth? }, profileId?, year? }` → `TojeongDto`. 비회원은 `birth`(양력·음력 생년월일만, 시각·성별 불필요 — 저장한 `BirthInputDto` 를 그대로 보내도 됨), 세션이 있으면 저장한 사주 `profileId`(남의 프로필 404, 세션 없이 401). `year` 기본은 KST 10월부터 다음 해(`tojeongDefaultYear`, 1900~2049). 대상 연도 탓(범위 밖·태어난 해보다 앞선 해)의 400 은 `details: { field: 'year', defaultYear }`. 응답: 괘(번호·상중하·괘사 원문·독음·제목·요약·키워드), 총평 2문단, 음력 1~12월(양력 기간·`flow: rise|even|care`·문장), 작괘 근거(`basis`: 음력 생일·세는나이·태세수/월건수/일진수와 합, 보정 메모), 공유 문구. 없는 음력 날짜·윤달, 태어난 해보다 앞선 대상 연도는 400 |

- 계산: `@saju/core` `computeTojeong` — 규칙은 [`SAJU_ENGINE.md`](./SAJU_ENGINE.md)「토정비결 작괘」. 원고: `apps/api/src/modules/tojeong/content/gwae1.ts`~`gwae8.ts`(144괘, AI 미사용 → 키 없이 동작).

## 택일
| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| POST | `/taekil` | ✓ | `{ profileId, purpose: move|contract|exam|wedding|opening|travel, from, to }`(기간, 최대 92일) 또는 `{ ..., dates: string[] }`(후보 2~10개), 결혼만 `partnerProfileId?`. 날짜는 `YYYY-MM-DD`(KST), 오늘~2년 안. → **201** `TaekilResultDto`(무료 미리보기). 같은 입력(목적·사람과 그 출생 정보·방식·날짜)은 저장본을 돌려주고, 프로필의 출생 정보를 고친 뒤에는 새로 계산한다. 새로 만드는 것은 사용자마다 하루(KST) 30건까지 — 넘으면 **429** `RATE_LIMITED`(`details.limit`) |
| GET | `/taekil` | ✓ | 내 택일 목록(`TaekilSummaryDto[]`, `locked` 포함, 최근 100건 + 그보다 오래된 구매 결과) — 보관함은 `locked=false` 만 보여 준다 |
| GET | `/taekil/:id` | ✓ | 결과. 권한(`taekil:reading:<id>`, 또는 관리자·기간 이용권 `users.premiumUntil`)이 없으면 `locked: true` |

- 무료(`locked: true`): 날짜마다 `grade`·`gradeLabel`·`rank`, `top`(추천 Top 3 날짜), `counts`, `headline`, `basis`. 날짜의 `score`·`officer`·`tianShen`·`summary`·`reasons`·`dropReason`·`goodHours` 는 `null`, 섹션 4개(`taekil_overview`·`taekil_advice`·`taekil_turn`·`taekil_dropped`)는 `locked` + 소개(종합 분석만 첫 문단)
- 상세: 위 필드 전부 + 섹션 본문. AI 키가 있으면 종합 분석·조언·'날짜를 바꿀 수 없을 때'만 한 번 다듬어 저장(`generator: 'ai'`), 날짜별 근거는 규칙 계산 그대로
- 결제: `POST /orders { productId: report_taekil, readingId: <택일 결과 ID> }` (IAP 는 `/payments/iap/verify` 에 `readingId`). `readingId` 가 없으면 400, 내 택일 결과가 아니면 404. 지급 권한은 `taekil:reading:<readingId>` — **그 결과 하나만** 열린다
- 저장: 마이그레이션 없이 `reports` 테이블에 `type='taekil'` 로 둔다(계산 결과를 그대로 저장해 엔진이 바뀌어도 산 결과는 그대로). `/reports` 목록·조회에는 나오지 않는다
- 계산 규칙과 근거: `docs/SAJU_ENGINE.md` §8
