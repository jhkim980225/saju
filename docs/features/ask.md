# AI 상담 · 질문권 사용

> 기준일: 2026-12-16. 질문권 상품·원장·환불은 [payments.md](./payments.md)에서 다룬다. 이 문서는 질문권을 **쓰는** 규칙만 다룬다.

## 목적

저장한 사주(프로필)의 계산 결과를 근거로 AI 상담가가 사용자의 질문에 답한다. 질문 1개에 질문권 1회를 쓴다. 질문권 없이 묻는 길은 없고, 회원에게는 매일 20:00 KST 에 무상 질문권 1회를 준다(매일 저녁 질문권, 무상 잔액 2회까지 — 2026-12-15 에 예전의 '오늘의 무료 질문'을 이것으로 바꿨다). 같은 질문권을 AI 꿈풀이([dream.md](./dream.md))에서도 쓰므로, 차감·환급 규칙은 이 문서가 두 기능의 기준이다.

운영 상태는 **운영 중**(AI 켜짐)이다. 질문권이 한 번 묻는 데 드는 수보다 적을 때 보이는 보상형 광고 카드는 **앱 전용**이다.

## 사용자 흐름

1. 하단 탭 '물어보기'(`/ask`)와 첫 화면의 무료 배너 'AI 상담'으로 들어온다. 배너는 상담 자체가 무료라고 하지 않고, '무료 질문권' 표시와 함께 "회원은 매일 저녁 8시에 질문권 1회를 무료로 받아요."라고 안내한다(2026-12-15, 그 전에는 7일 연속 출석 보상을 안내했다. 출석 보상 안내는 오늘의 운세·마이 화면에 그대로 있다 — [attendance.md](./attendance.md)). 위쪽 전환(`AskSegment`)으로 타로(`/tarot`)와 오간다.
2. **상담사 목록**(`/ask`, 2026-12-16): 위에서부터 사주·타로 전환, 질문권 알약과 매일 저녁 질문권 안내, 상담 대상 칩('대화는 상담 대상마다, 상담사마다 따로 쌓여요'), 그 아래 상담사 네 줄(진·재·몽·도)이 있다. 줄마다 동그란 사진, 이름, 'AI 상담사', 분야, 마지막 메시지와 시각(오늘이면 '오후 3:35', 아니면 '12월 13일')을 보이고, 대화가 없으면 한 줄 소개를 보인다(`GET /chat/rooms`, 받지 못하면 한 줄 소개). 사주가 없어도 목록은 보이고 위에 입력 안내 카드가 뜬다. 줄을 누르면 그 상담사의 대화방(`/ask/:counselor`)으로 간다. 잘못된 상담사 키(물어보기에서 빠진 `yeon` 포함)는 `/ask` 로 보낸다. 상담사별 성격·말투는 아래 '상담사'.
   - 저장한 프로필이 있어야 질문할 수 있다. 대화는 프로필마다, 상담사마다 따로 쌓인다(2026-12-16 전의 대화는 모두 진의 방이다). 목록과 대화방에서 고른 상담 대상은 `activeProfile` 에 적으므로 오늘의 운세 화면의 대상도 같이 바뀐다. 처음 고르는 프로필은 마지막으로 쓴 프로필(`activeProfile`) → 대표 프로필 → 첫 프로필 순서다.
3. **대화방**(`/ask/:counselor`)은 메신저 대화방 형식이다(2026-12-13, 상담사별 방은 2026-12-16). 운영자가 참고로 본 다른 서비스 상담 화면의 **구조만** 따랐고 그림·문구·말투는 쓰지 않는다. 말투는 상담사마다 다르고(아래 '상담사'), 경력 같은 꾸민 설정을 두지 않으며 AI 상담이라는 점을 밝힌다.
   - **머리말**: 뒤로 가기(늘 `/ask` 목록으로), 상담사 동그란 사진(`components/Counselor.tsx` 의 `CounselorAvatar`, 그림이 없으면 달 아이콘), 이름, 부제 'AI 상담사 · 분야'(`ask.room.subtitle`), 질문권 알약, 오른쪽 ⋮ 상담 메뉴(맞춤 정보 바꾸기·이 대화 지우기). 화면 머리말의 ?·☰(`HeaderActions`)는 그대로다.
   - **이용 현황**(AI 가 켜져 있을 때만): '질문권 n' 알약(누르면 질문권 결제 시트, 게스트에게도 보인다)은 목록과 대화방 머리말에 있고, 매일 저녁 질문권 안내 한 줄은 목록에만 있다. 회원에게는 "매일 저녁 8시에 질문권 1회를 드려요. 무료로 받은 질문권은 2회까지 모여요."(`ask.dailyTicket.member`, 숫자는 `DAILY_TICKET_CREDITS`·`DAILY_TICKET_FREE_CAP`), 게스트에게는 "가입하면 매일 저녁 8시에 질문권 1회를 받아요."(`ask.dailyTicket.guest`, 가입 화면 `/signup?next=/ask` 로 가는 링크)를 보인다. 지갑을 받지 못하면 알약만 숨긴다. AI 가 꺼져 있으면 이 영역 대신 "질문권은 차감되지 않아요" 안내를 보인다. 예전의 '오늘 무료 n/1' 알약과 '로그인하면 매일 1회 무료' 알약은 2026-12-15 에 없앴다.
   - **말풍선**: KST 날짜 구분선(예: 12월 13일 일요일), 상담사 말풍선은 왼쪽에 작은 사진과 이름, 내 말풍선은 오른쪽. 말풍선 아래에 시각(오전 3:35)이 있고, 상담사 답에는 '복사' 버튼(클립보드에 복사한 뒤 짧게 알림)이 있다.
4. **먼저 건네는 인사**: 오늘 날짜 구분선 바로 아래에 상담사 말풍선으로 그 상담사의 말투로 인사한다. 그 프로필의 오늘의 운세(`GET /fortune/daily`, 오늘의 운세 화면과 같은 쿼리 키라 캐시를 함께 씀)에서 총운을 뺀 분야 가운데 점수가 가장 높은 분야(재물운·애정운·직장·사업운·건강운·학업운, 같으면 앞 분야)에 맞춘 문장이다(`ask.greeting.<상담사>.<분야>`, 어느 방이든 같은 분야로 인사한다). 운세를 받지 못하면 상담사별 일반 인사(`ask.greeting.<상담사>.fallback`)를 보인다. 화면에서만 그리고 서버에 저장하지 않으며 질문권을 쓰지 않는다.
5. **맞춤 질문 카드(처음 한 번)**: 인사 아래 상담사 카드가 세 가지를 차례로 묻는다(진행 막대 1/3~3/3). 요즘 곁에 있는 사람(`love`), 지금 하는 일(`work`), 요즘 가장 궁금한 것(`focus`)이고, 선택지는 `CHAT_CONTEXT_OPTIONS`·`CHAT_CONTEXT_LABEL` 이며 '말하고 싶지 않아요'(`private`)가 있다. 카드 아래에 '질문권을 쓰지 않아요 · 오른쪽 위 메뉴에서 언제든 바꿀 수 있어요'를 둔다.
   - 답은 이 기기에만 프로필마다 저장한다(`yd.chatContext`, `{ [profileId]: { love, work, focus, done } }`). 세 가지를 끝까지 답하면 카드를 다시 띄우지 않는다. ⋮ 메뉴의 '맞춤 정보 바꾸기'로 대화 끝에 카드를 다시 열어 고칠 수 있다.
   - 질문을 보낼 때 답한 칸만 `POST /chat` 의 `context` 로 함께 보낸다. 하나도 답하지 않았으면 보내지 않는다.
6. **입력창 위 영역**(하단 탭 위에 고정): 추천 질문 칩 가로 스크롤, '나 · 이름' 프로필 칩(누르면 프로필 고르기 시트), '+ 궁금한 사람 추가'(→ `/profiles/new?save=1&next=/ask/<상담사>`), '추천 질문'(분야별 질문 목록 시트 '분야별 추천 질문', `ask.popular.*`). 칩 순서는 ① 오늘의 운세에서 들어왔으면(`?from=today`) '오늘의 ○○운을 더 자세히 알고 싶어요'(`ask.fromToday.*`), ② 맞춤 정보의 '가장 궁금한 것'(`focus`)이 그 상담사의 분야이면 그 분야 질문(진은 모든 분야를 받는다), ③ 상담사별 질문(`ask.counselorQuestions.<상담사>.*`), ④ 진의 방에만 일반 추천 질문이다(`lib/askChat.ts` 의 `suggestionList`). 이용 수치를 근거로 한 목록이 아니므로 '인기'라고 부르지 않는다(2026-12-14). 칩과 시트의 질문은 누르면 바로 보낸다. 직접 질문은 최대 500자다. 입력창 아래에 '○○은/는 AI 상담사예요. 중요한 결정은 한 번 더 확인해 주세요.'(`ask.room.footnote`, 받침에 맞춰 진은·재는·몽은·도는)를 둔다. 대화방에서 사주 입력·사람 추가·결제로 나갔다가 돌아오는 주소는 그 방(`/ask/<상담사>`)이다.
7. 답이 오면 대화와 지갑(질문권 잔액)을 다시 받는다. 예전의 '오늘의 무료 질문을 썼어요' 알림은 없앴다(응답의 `usedFree`·`freeChatLeft` 도 없다).
8. 질문권이 모자라면 서버가 402 `INSUFFICIENT_CREDITS` 를 주고, 화면은 질문권 결제 시트(`chat_pack_10`, `chat_pack_30` 차례, 값싼 10회를 골라 둔다. 상점과 같은 규칙이고 꿈풀이도 같다)를 연다. 사주를 저장하지 않았으면 빈 화면에 '진에게 물어보려면 내 사주가 필요해요'(`ask.noProfileTitle`)와 입력 버튼을 보여 준다.
9. 앱에서는 질문권이 한 번 묻는 데 드는 수(`GET /config` 의 `ai.creditCost`, 서버 `AI_CHAT_CREDIT_COST`)보다 적으면 보상형 광고 카드가 보인다. 광고를 끝까지 보면 서버 콜백을 거쳐 무상 질문권 1회가 들어온다.
10. 마지막 사용자 질문에 자해·자살을 암시하는 말이 있으면 화면이 자살예방상담전화 109 안내를 띄운다. 판정 기준은 꿈풀이·타로 질문과 같은 공용 패턴(`CRISIS_PATTERN`)이다.
11. 대화가 있으면 아래쪽 '이 대화 지우기'(⋮ 메뉴에도 있음)로 지금 고른 프로필과 **이 상담사**가 나눈 대화를 지울 수 있다. 확인 시트를 거쳐 `DELETE /chat?profileId&counselor` 를 부른다. 다른 상담사의 방은 그대로다. 이미 쓴 질문권은 돌아오지 않는다.

## 관련 파일

| 구분 | 경로 |
|---|---|
| 라우트·서비스 | `apps/api/src/modules/chat/routes.ts`, `apps/api/src/modules/chat/service.ts`(`chartSummary`, `ruleBasedAnswer`, `createChatService`) |
| AI 호출 | `apps/api/src/modules/ai/service.ts`(`CHAT_COMMON`·`chatPersonaText`·`chatSystemBlocks`·`buildChatRequest`, `chat`, `chatContextText`, `AiFailure`, `isRefundableAiFailure`) |
| 매일 저녁 질문권 | `apps/api/src/modules/dailyTicket/service.ts`(`createDailyTicketService`, `grant`, `DAILY_TICKET_MEMO`, `DAILY_TICKET_REF`, `DAILY_TICKET_CHUNK`), `apps/api/src/jobs/dailyTicket.ts`(`runDailyTicket`), `apps/api/src/worker.ts`(`EVENING_TICKET_CRON`), `apps/api/wrangler.jsonc`(`triggers.crons` 의 `0 11 * * *`), `packages/shared/src/index.ts`(`DAILY_TICKET_CREDITS`, `DAILY_TICKET_FREE_CAP`) |
| 쓰지 않는 표 | `daily_free_chats`(`apps/api/drizzle/0015_daily_free_chat.sql`, `apps/api/src/db/schema.ts` 의 `dailyFreeChats`) — 예전 '오늘의 무료 질문' 기록. 새 행을 쓰지 않고 표만 남겼다(아래 「매일 저녁 질문권」) |
| AI 출력 문체 검사 | `apps/api/src/modules/ai/plainOutput.ts`(`cleanAiText`, `cleanAiParagraphs`) |
| 위기 표현 | `packages/shared/src/crisis.ts`(`CRISIS_PATTERN`, `CRISIS_LINE`) |
| 질문권 차감·환급 | `apps/api/src/modules/commerce/service.ts`(`consumeCredits`, `refundAiFailure`, `AI_REFUND_DAILY_LIMIT`) |
| 같은 요청 한 번만 처리 | `apps/api/src/lib/requestClaim.ts` |
| 보상형 광고 | `apps/api/src/modules/rewards/routes.ts`, `apps/api/src/modules/rewards/service.ts`, `apps/web/src/components/RewardedAdCard.tsx` |
| 요청 스키마 | `packages/shared/src/index.ts`(`chatSendSchema`, `chatContextSchema`, `CHAT_CONTEXT_OPTIONS`, `CHAT_CONTEXT_LABEL`, `requestIdSchema`) |
| 화면 | `apps/web/src/pages/AskPage.tsx`, `apps/web/src/components/AskChat.tsx`(상담사 사진·날짜 구분선·맞춤 질문 카드), `apps/web/src/lib/askChat.ts`(날짜·시각 표시, 맞춤 정보 저장, 가장 좋은 분야), `apps/web/src/components/AskSegment.tsx`, `apps/web/src/components/PaywallSheet.tsx`, `apps/web/src/lib/api.ts`(`chatSend`, `chatClear`) |
| 테스트 | `apps/api/test/daily-ticket.test.ts`(매일 저녁 질문권 지급), `apps/api/test/ask-chat.test.ts`(질문권 없으면 402·맞춤 정보·관리자), `apps/api/test/ai-failure.test.ts`, `apps/api/test/ai-chat-dream-fixes.test.ts`, `apps/api/test/idempotency.test.ts`, `apps/api/test/rewards.test.ts`, `apps/web/src/pages/__tests__/AskPage.test.tsx`, `apps/web/src/components/__tests__/Counselor.test.tsx`(상담사 넷의 그림·얼굴 자리), `e2e/ask.spec.ts` |

## API / 데이터 모델

- `GET /chat?profileId`, `POST /chat`, `DELETE /chat?profileId`(모두 인증 필요, 게스트 토큰 허용), `GET /wallet`. 요청·응답 형식은 [API.md 「유료 리포트 · AI 상담」](../API.md)을 본다. `DELETE /chat` 은 화면의 '대화 지우기'가 부른다.
- 보상형 광고: `GET /rewards/admob-ssv`(Google 서명), `GET /rewards/status`. [API.md 「보상형 광고 (앱)」](../API.md).
- 대화는 `chat_messages` 에 사용자 질문과 답을 한 줄씩 저장한다. 프로필 ID 에는 외래 키가 없으므로, 프로필을 지울 때 `profiles/service.ts` 의 `remove` 가 그 프로필의 대화를 같은 묶음에서 지운다.
- 질문권 원장(`credit_ledger`)의 차감 줄은 `ref_type` 으로 쓴 곳을 구분한다. 상담은 `chat`, 꿈풀이는 `dream` 이고 `ref_id` 는 질문(또는 꿈풀이) ID 다.
- `requestId` 를 보내면 `webhook_events` 에 `chat:<사용자 ID>:<요청 ID>` 행을 먼저 넣고, 처리가 끝나면 답변 ID 와 생성 방식만 적어 둔다.
- 매일 저녁 질문권은 표를 따로 두지 않고 질문권 원장(`credit_ledger`)에 `reason='bonus'`, `source='free'`, `channel='system'`, `memo='매일 저녁 질문권'`, `ref_type='daily_ticket'`, `ref_id=<지급한 KST 날짜>` 로 남긴다. 그날 이미 받았는지는 이 줄이 있는지로 판정한다. `GET /wallet` 의 `dailyFreeChat` 과 `POST /chat` 응답의 `usedFree`·`freeChatLeft` 는 2026-12-15 에 없앴다.
- 질문권 잔액은 `users.credits`(합계)·`users.paidCredits`(유상분)와 원장 `credit_ledger` 로 관리한다. 구조는 [payments.md](./payments.md)와 [../architecture.md](../architecture.md)를 본다.

## 비즈니스 규칙 & 엣지케이스

- **관리자는 모든 기능을 연다**(2026-12-13): `role=admin` 계정은 `commerce.isPremium` 이 늘 참이라 리포트·신년운세·궁합·유료 타로·택일 상세가 전부 열리고, `/auth/me` 의 `isPremium` 도 참이다(기간 `premiumUntil` 은 없음). AI 상담·꿈풀이는 `commerce.isAdmin` 이면 질문권을 쓰지 않는다(원장에 차감 줄이 남지 않음). 매일 저녁 질문권은 관리자도 회원이라 받지만, 쓰지 않으므로 무상 2회에서 멈춘다. 웹은 관리자에게 보상형 광고 카드를 띄우지 않고 마이에 '관리자 · 전체 이용' 배지를 단다. 운영 점검용이며 관리자 계정 비밀번호 관리가 곧 유료 콘텐츠 관리다. 테스트 `apps/api/test/ask-chat.test.ts` 「관리자는 모든 기능을 연다」.

### 매일 저녁 질문권(회원)

2026-12-15 운영자 결정으로 예전의 '오늘의 무료 질문'(회원이 KST 하루에 1번 질문권 없이 묻기, 자정에 초기화)을 없애고 이것으로 바꿨다([../decisions/2026-12-daily-evening-ticket.md](../decisions/2026-12-daily-evening-ticket.md)).

- **무엇을**: 매일 20:00 KST 에 회원에게 무상 질문권 `DAILY_TICKET_CREDITS`(1)회를 자동으로 준다. Cloudflare Cron 은 UTC 기준이라 `0 11 * * *` 이다(`wrangler.jsonc`, `worker.ts` 의 `EVENING_TICKET_CRON`).
- **누구에게**: 회원(`provider` 가 `guest` 가 아님)이고 탈퇴하지 않은 계정(`deleted_at` 없음). 게스트, 탈퇴한 회원, 로그인으로 회원에 합쳐진 게스트(게스트 행에 `deleted_at` 이 적힌다)는 받지 않는다. 관리자도 회원이라 받는다.
- **한도**: 무상 질문권 잔액(`credits - paid_credits`)이 `DAILY_TICKET_FREE_CAP`(2)회보다 적을 때만 준다. 그래서 이 지급으로는 무상분이 2회까지만 쌓인다. 유상 잔액은 세지 않는다(유상 30회·무상 0회인 회원도 받는다). 출석·광고·상품에 딸린 무상 질문권도 무상 잔액에 들어가므로, 그렇게 무상이 2회 이상인 날에는 받지 않는다.
- **하루 한 번(멱등)**: 원장에 `ref_type='daily_ticket'`, `ref_id=<그날 KST 날짜>` 줄이 있는 회원은 그날 다시 받지 않는다. 예약 실행이 같은 날 두 번 돌거나 동시에 돌아도 한 사람에게 하루 1회다. 날짜는 실행 시각의 KST 날짜다.
- **묶음 처리**: 대상 회원을 ID 순서로 `DAILY_TICKET_CHUNK`(500)명씩 읽고, 묶음마다 `atomic()` 한 번으로 지급한다(전제 확인 1 + 잔액 갱신 1 + 원장 넣기 1). 전제는 "이 묶음의 회원이 실행 시점에도 모두 대상(무상 잔액 2회 미만·오늘 지급 줄 없음)"이고, 그사이 누가 질문권을 받았거나 다른 실행이 먼저 지급했으면 묶음을 취소하고 그 묶음을 다시 읽는다. 잔액 갱신과 원장 줄이 늘 같은 사람들에게 함께 들어간다. D1 은 한 문장의 인자가 100개까지라 회원 ID 를 JSON 배열 인자 하나로 넘겨 `json_each` 로 푼다. 묶음마다 D1 문장 4개를 쓰므로 대상 회원이 약 12만 명을 넘기 전에 묶음 크기를 키운다.
- **쓰는 법**: 받은 질문권은 다른 무상 질문권과 같다. AI 상담과 AI 꿈풀이에서 쓰고, 유효기간이 없으며, 차감은 무상분부터, 서비스 쪽 장애·문체 검사 탈락이면 아래 환급 규칙대로 돌려받는다. 게스트 병합·탈퇴·환불 규칙도 다른 무상 질문권과 같다.
- **질문권 없이 묻는 길은 없다**: 회원도 게스트도 질문권이 모자라면 402 `INSUFFICIENT_CREDITS` 다. 서버의 `dailyFreeChat`·`useDailyFreeChat`·`restoreDailyFreeChat` 과 응답의 `usedFree`·`freeChatLeft`·`dailyFreeChat` 은 없앴다.
- **새로 가입한 회원**: 가입한 뒤 처음 오는 20:00 KST 에 첫 질문권을 받는다(19:50 에 가입하면 10분 뒤, 20:10 에 가입하면 다음 날 20:00). 가입 보너스(`SIGNUP_BONUS_CREDITS`)는 0 그대로다.
- **실행이 빠진 날**: 20:00 실행이 통째로 실패하면 그날 몫은 건너뛴다(다음 날 두 번 주지 않는다). 같은 날 안에 다시 실행하면 받지 못한 회원만 받는다. 일부 묶음만 실패하면 운영 알림이 간다([ops.md](./ops.md)).
- **기록**: 로그와 운영 집계에는 받은 회원 수만 남긴다. 다음 날 어제 요약에 "매일 저녁 질문권 · n명에게 1회씩 지급"으로 나온다.
- **쓰지 않는 표 `daily_free_chats`**: 예전 무료 질문 기록 표다. 새 행을 쓰지 않는다. 표를 지우는 마이그레이션은 만들지 않았다 — 배포와 운영 DB 적용 순서를 따로 맞춰야 하는 일을 만들지 않고, 운영에 남아 있는 행은 정리 작업(7일 지난 행)과 탈퇴 처리가 계속 지우게 하려는 것이다. 그래서 스키마 정의(`dailyFreeChats`)와 `ops.cleanup`·`users.deleteAccount` 의 삭제 문장은 남아 있다. 배포 뒤 7일이 지나면 표는 비게 된다.
- 비용: 회원 1명당 하루 최대 약 2원으로 예전과 같다([../COSTS.md §2](../COSTS.md)).
- 테스트: `apps/api/test/daily-ticket.test.ts`.

### 상담 맞춤 정보

- `POST /chat` 의 `context`(`love` 곁에 있는 사람, `work` 하는 일, `focus` 가장 궁금한 것, 모두 선택)는 화면이 기기에 프로필마다 저장해 두었다가 질문할 때 보낸다. 값은 `CHAT_CONTEXT_OPTIONS` 이고 `private` 은 '말하고 싶지 않아요'다.
- AI 에는 `[사용자가 알려 준 상황]` 아래 `CHAT_CONTEXT_LABEL` 의 문구로 짧게 넣는다(`chatContextText`). `private` 과 빈 값은 넣지 않는다. 사주 요약 뒤, 캐시 표시가 없는 블록에 두어 사주 요약까지의 캐시를 그대로 쓴다. 지시문은 이 상황을 참고만 하고 넘겨짚거나 사주 사실처럼 말하지 않게 한다.
- 규칙 기반 답변은 질문에 주제 낱말이 없을 때 `focus` 분야를 먼저 다룬다(연애·결혼 → 연애, 일·진로 → 직업, 돈·재물 → 재물, 건강 → 건강, 사람 관계 → 성격). 질문의 낱말이 있으면 그쪽이 먼저다.
- 이 정보는 서버에 저장하지 않고 로그·운영 알림에도 남기지 않는다.

### 질문권 차감

- 차감량은 `AI_CHAT_CREDIT_COST`(기본 1)다. AI 가 켜져 있고(`ANTHROPIC_API_KEY` 있음) 차감량이 0보다 클 때만 차감한다.
- **AI 를 부르기 전에 먼저 차감한다.** 동시 요청을 여러 개 보내 잔액보다 많은 AI 호출을 만드는 것을 막기 위해서다.
- **무상분부터 차감한다.** 유상분은 환불 대상이므로 최대한 남긴다. 무상분과 유상분이 한 질문에 섞여 쓰이면 원장에 두 줄로 남는다. 동시 차감으로 몫이 바뀌면 묶음 실행이 취소되고 다시 계산한다(모자라면 402).
- 질문권은 상품으로 산다: `chat_pack_10` 3,900원(10회), `chat_pack_30` 9,900원(30회). 평생 사주분석서(3회)·신년 패키지(10회)·유료 타로(1회 또는 3회)에도 딸려 온다. 가격과 지급은 [payments.md](./payments.md).
- 기준일 설정에서는 가입 보너스(`SIGNUP_BONUS_CREDITS`)가 0이라 게스트와 새 회원 모두 질문권 0으로 시작한다.

### AI 호출과 실패 처리

- 모델은 `ANTHROPIC_MODEL`(기본 `claude-haiku-5-5`)이다. 호출 하나의 제한 시간은 60초이고, SDK 가 실패한 호출을 최대 2번 다시 보낸다.
- 보내는 내용은 공통 지시문(`CHAT_COMMON`) + 상담사 문단(`chatPersonaText`) + `[상담 대상: 이름]` 과 사주 요약(원국·십신·오행 개수·강약·용신·희신·신살·현재 대운·오늘 날짜) + 같은 방(사용자·프로필·상담사)의 직전 대화 12개 + 새 질문이다. 세 system 블록에 모두 캐시 표시(`cache_control`)를 건다.
- 사주 요약의 오늘 날짜와 현재 대운은 KST 날짜(`todayInSeoul`)로 정한다.
- 답이 오면 문체 검사(`cleanAiText`)를 거친다. 괄호 속 한자 표기('경금(庚金)')는 괄호째 지우고, 그 밖의 한자·'당신'·비유·유아적인 표현(`plainGuard.ts` 의 목록)이 든 문장은 뺀다. 사용자가 직접 쓴 질문·이전 질문에 있는 표현은 허용한다. 명리학 용어는 처음 나올 때 뜻을 붙여 쓸 수 있으므로 막지 않는다. 빼야 할 문장이 3분의 1을 넘으면 답 전체를 쓰지 않는다(`filtered`).
- 시스템 지시문은 결론을 첫 문장에, 3~6문장, 마지막에 오늘 할 수 있는 한 가지를 쓰게 한다. 질병·법률·투자·도박은 일반적인 성향만 말하고 전문가 상담을 권하게 한다. 자해·자살 암시가 있으면 사주 이야기를 멈추고 109·1577-0199 를 안내하게 한다. 문체 규칙은 [../PLAIN_KOREAN.md](../PLAIN_KOREAN.md)와 같다.
- AI 결과는 세 가지로 나뉜다. 질문권 처리가 다르다.

| 결과 | 판정 | 답변 | 질문권 |
|---|---|---|---|
| 성공 | 글이 있는 응답 | AI 답변(`generator: ai`) | 차감 유지 |
| 거절(`refused`) | `stop_reason` 이 거절이거나 응답 글이 비어 있음 | 규칙 기반 답변 | **차감 유지**. 거절을 유도하는 질문으로 AI 를 공짜로 되풀이해 부르지 못하게 한다 |
| 장애(`unavailable`) | 네트워크·5xx·시간 초과·요청 한도·인증 오류 등 응답을 받지 못함 | 규칙 기반 답변 | **돌려준다**. 사용자마다 하루(KST) 5번까지(`AI_REFUND_DAILY_LIMIT`, 원장 `ref_type=ai_refund` 를 `ref_id` 단위로 센다, 상담·꿈풀이 합산). 넘으면 차감한 채로 둔다 |
| 문체 검사 탈락(`filtered`) | 응답은 왔지만 위 문체 검사에서 빼야 할 문장이 많음 | 규칙 기반 답변 | 장애와 같이 **돌려준다**(같은 하루 상한). 서비스 쪽 품질 문제라서다 |

- 이 환급 규칙(서비스 쪽 장애·문체 검사 탈락일 때만, 하루 5번까지)은 의도한 정책이다. 거절은 돌려주지 않는다.
- AI 가 꺼져 있으면(키 없음) 질문권을 쓰지 않고 규칙 기반 답변을 준다. 화면은 "질문권은 차감되지 않아요" 안내를 보인다.
- 환급은 **차감한 몫 그대로** 돌려준다. 같은 `ref_id` 로 차감한 원장 줄을 찾아 무상분은 무상으로, 유상분은 유상으로 되돌린다(환불할 수 있는 유상 잔액이 무상으로 바뀌지 않게). 같은 `ref_id` 는 한 번만 돌려준다.

### 규칙 기반 답변

- 질문의 낱말로 풀이 섹션을 고른다: 돈·재물·투자 → 재물, 연애·결혼·인연 → 연애, 직장·이직·진로 → 직업, 건강 → 건강, 대운·인생 → 대운, 성격·장점 → 성격, 그 밖에는 총평.
- 사용자에게 열람 권한이 없는 섹션은 쓰지 않는다. 잠긴 주제를 물으면 "전체 풀이를 열면 볼 수 있어요" 안내와 함께 공개된 성격 풀이로 답한다. 유료 본문이 상담으로 새어 나가지 않게 하려는 규칙이다.
- 마지막 문장은 용신 오행에 맞춘 오늘의 행동 한 가지다(`TODAY_ACTION`).
- 질문에 위기 표현(`CRISIS_PATTERN`)이 있으면 답변 맨 앞에 상담 전화 안내(`CRISIS_LINE`, 109)를 넣는다. AI 지시문의 위기 대응은 AI 답변에만 적용되므로 규칙 기반 답변에도 같은 안내를 넣는 것이다.

### 같은 요청 한 번만 처리

- 웹은 질문을 보낼 때마다 새 `requestId`(UUID)를 만든다. 같은 `requestId` 가 두 번 오면(응답 유실 뒤 재시도) 한 번만 차감하고 처음 답변을 그대로 돌려준다. 처리 중이면 409 `REQUEST_IN_PROGRESS` 다.
- 처리 중 오류가 나면 선점을 풀어 같은 요청 ID 로 다시 보낼 수 있게 한다.

### 대화 보관

- 질문은 AI 를 부르기 전에 저장하고, 답은 그 뒤에 저장한다. AI 가 실패해도 질문과 규칙 기반 답이 함께 남는다.
- 대화는 사용자가 지우기 전까지 기한 없이 남는다. 화면의 '대화 지우기'(`DELETE /chat`)는 그 프로필의 대화를 모두 지우고, 프로필을 지우면 그 프로필의 대화도 함께 지운다. 회원 탈퇴 때 모두 지우고, 게스트가 기존 계정으로 로그인하면 프로필과 함께 회원 계정으로 옮긴다(`users/service.ts` 의 `deleteAccount`, `mergeGuestInto`). 게스트의 무상 질문권도 함께 옮긴다.
- 대화 기록 조회(`GET /chat`)는 전체를 한 번에 돌려준다. AI 에는 최근 12개만 보낸다.

### 보상형 광고(앱 전용)

- AI 상담·AI 꿈풀이 화면에서 AI 가 켜져 있고 질문권이 한 번 쓰는 수(`ai.creditCost`) 미만이며 오늘 남은 보상이 있을 때만 앱에 카드가 보인다. 관리자 계정에는 두 화면 모두 띄우지 않는다. 웹에서는 그리지 않는다.
- 광고를 끝까지 보면 AdMob 이 서버 콜백(SSV)을 부르고, 서버가 Google 서명을 확인한 뒤 무상 질문권 1회(`REWARDED_AD_CREDITS`)를 준다. 하루(KST) 3회(`REWARDED_AD_DAILY_LIMIT`)이고 거래 ID 로 중복 지급을 막는다.
- 운영에서 허용 광고 단위(`ADMOB_REWARDED_AD_UNITS`)가 비어 있으면 지급하지 않는다. 앱은 시청 뒤 2·4·8초 간격으로 지갑을 다시 불러온다.

### 비용

- 건당 추정 비용은 약 2원이다(입력 6천·출력 1천 토큰). 매일 저녁 질문권은 회원 1명당 하루 1회라 하루 최대 약 2원이다. 근거는 [../COSTS.md §2](../COSTS.md).
- 질문을 보내면 분석 이벤트 `chat_sent` 를 남긴다. 분석은 키가 없어 꺼져 있다([ads-analytics.md](./ads-analytics.md)).

## 상담사

2026-12-13 부터 역할별 상담사를 두었고, 2026-12-16 부터 물어보기에서 상담사 넷(진·재·몽·도, 모두 남성)이 각자의 성격과 말투로 답한다([../decisions/2026-12-persona-counselors.md](../decisions/2026-12-persona-counselors.md)). 처음에는 연을 더한 다섯이었으나 같은 날 운영자 결정("우선 남성만")으로 연을 물어보기에서 뺐고, 연이 맡던 연애·관계는 진이 받는다. 연은 궁합 화면의 얼굴로만 남는다. 모두 실제 인물이 아닌 AI 상담사이고, 이름 옆에 'AI 상담사'라고 적는다. 나이·경력·자격·출신·후기 같은 꾸민 설정은 두지 않는다.

| 상담사 | 물어보기 분야 | 말투 | 다른 화면 |
|---|---|---|---|
| 진(眞) | 사주 전체, 시기, 연애와 관계 | '~습니다'체, 짧은 문장, 감탄 없음 | 첫 화면 머리말 그림 |
| 재(財, 재물) | 일·돈·현실 계획 | 친근한 반말, 이름 뒤 '님' | 없음 |
| 몽(夢, 꿈) | 마음·컨디션·쉬어 가기 | 느린 '~해요'체, 말줄임표 | 꿈해몽 사전(`/dream`) 소개 아래, AI 꿈풀이 — [dream.md](dream.md) |
| 도(道, 길) | 공부·진로·선택 | '~해요'와 '~죠', 선택지에 번호 | 없음 |
| 연(緣, 인연) | (물어보기에는 없음, 2026-12-16 에 뺌) | 리포트와 같은 설명체 | 궁합(`/compatibility`) 두 사람 고르기 카드 위 — [compatibility.md](compatibility.md) |
| 서 | (물어보기에는 없음) | 리포트와 같은 설명체 | 타로 홈(`/tarot`) 소개 아래, 결과의 AI 이야기 머리 — [tarot.md](tarot.md) |

### 페르소나 하네스

- **단일 정의**: `packages/shared/src/counselors.ts` 의 `COUNSELOR_PERSONAS` 에 상담사마다 이름, 분야(`specialty`), 한 줄 소개(`tagline`), 성격, 답을 짜는 순서, 말투(높임 단계·규칙·말버릇·예시 문장), 하지 않는 것, 어울리는 운세 분야(`fortuneFields`)와 맞춤 질문 분야(`focus`)를 둔다. API 지시문·문체 검사·웹 화면·테스트가 모두 이 정의를 쓴다.
- **지시문**: `apps/api/src/modules/ai/service.ts` 에서 공통 규칙(`CHAT_COMMON`, 상담용 문체 `CHAT_VOICE` 포함) + 상담사 문단(`chatPersonaText`)으로 조립한다(`chatSystemBlocks`·`chatSystemFor`, 요청 본문은 `buildChatRequest`). system 블록은 공통 → 상담사 → 사주 요약 순서이고 모두 캐시 표시가 있어, 공통 블록은 상담사 넷이 같은 캐시를 쓴다. 공통 규칙(사주 요약에 근거, 위기 안내, 의료·법률·투자 제한, 공포 조장 금지, AI 상담사라는 사실)은 상담사 문단과 부딪히면 공통 규칙이 이긴다. 질문에 대한 답은 첫 두 문장 안에 나와야 한다(몽은 상태 살피기로 시작하므로). 위기 표현이 있으면 말버릇을 멈추고 재도 존댓말을 쓴다.
- **문체 검사**(`ai/plainOutput.ts` 의 `chatAllowance`): 한자와 '당신'·'그대'·'귀하', 비유(FIGURATIVE)는 모든 상담사에게 계속 막는다. 상담 답에서는 반말 호칭 '너'도 막는다(사용자가 쓴 경우는 허용). 원래 검사에 어미·높임 단계·감탄·말줄임표 항목이 없어 반말·'아,'·'음,'·'…'는 통과한다. 유아적 표현(CHILDISH) 가운데 재의 '콕'만 재에게 풀었고('두근'은 연을 뺄 때 허용도 뺐다), 상담사의 말버릇·예시 문장에 든 표현도 허용한다. '그대로'·'귀하게'가 호칭으로 잡히던 오탐을 같이 고쳤다(꿈풀이·타로에도 적용).
- **규칙 기반 답**(AI 가 꺼졌거나 실패했을 때): 첫 문장·끝 문장·잠금 안내를 상담사 말투로 쓰고, 가운데 본문은 풀이 섹션 문장(해요체)을 그대로 쓴다. 그래서 재의 규칙 기반 답은 앞뒤만 반말이다.
- **평가 스크립트**: `npm run persona:eval -w @saju/api` 는 `ANTHROPIC_API_KEY` 가 있을 때만 상담사 4명 × 예시 질문 5개(20번 호출)를 실제 모델로 돌려, 높임 단계 일치, 한자·호칭, 경력 주장, 문장 수, 사주 요약에 없는 간지 언급, 문체 검사 결과, 캐시 읽기 토큰을 표로 보인다. `-- --only=jae,mong` 으로 일부만, `-- --show` 로 답 전문을 본다. 비용이 드므로 페르소나를 바꿨을 때만 돌린다.
- **테스트**: `apps/api/test/counselors.test.ts`(정의 필수 항목, 꾸민 설정 금지어, 상담사별 지시문, 방 분리, 그 방만 지우기, 상담사 없는 옛 요청은 진, rooms 응답, 상담사별 문체 검사), `apps/web/src/pages/__tests__/AskPage.test.tsx`(목록 네 줄, 방 라우팅·잘못된 키(`/ask/yeon` 포함), 상담사별 인사·받침, 전송에 상담사), `apps/web/src/components/__tests__/Counselor.test.tsx`(운세 카드의 상담사 고르기, 애정운은 진).

### 오늘의 운세에서 상담으로

- 오늘의 운세 화면(`/today`)의 분야별 운 바로 아래에 '이 운세로 상담하기' 카드(`components/Counselor.tsx` 의 `FortuneCounselorCard`, `ask.fortuneCard.*`)가 있다. 총운을 뺀 분야 가운데 점수가 가장 높은 분야로 `counselorForField` 가 고른 상담사(재물운·직장·사업운 → 재, 애정운 → 진, 건강운 → 몽, 학업운 → 도, 분야 점수가 없으면 진)의 사진·이름·분야, 그 상담사 말투의 한 줄, '○○에게 물어보기'(`/ask/<상담사>?from=today`), 질문권 안내를 보인다. 오늘 날짜를 볼 때만 보이고 토스 빌드에서는 숨긴다.
- 첫 화면 운세 뽑기 결과 카드 아래에도 '○○에게 이 운세로 상담하기' 링크가 있다([fortune.md](fortune.md)).
- 어디서도 질문을 자동으로 보내지 않는다(질문권이 든다). 대화방의 첫 추천 칩만 '오늘의 ○○운을 더 자세히 알고 싶어요'로 바뀐다.

### 화면 파일

- `apps/web/src/pages/AskPage.tsx`(목록 `AskPage`, 대화방 `AskRoomPage`), `components/AskChat.tsx`, `components/Counselor.tsx`(`CounselorAvatar`·`CounselorIntro`·`FortuneCounselorCard`, 얼굴 자리 `FACE`), `lib/askChat.ts`(`suggestionList`, `fortuneCounselor`, `counselorVars`, `counselorPath`). 그림은 `productCards.ts` 의 `COUNSELOR_IMAGES`(재·도는 그림이 없어 달 아이콘), 문구는 `ko.json` 의 `counselors.<키>`, `ask.list.*`, `ask.room.*`, `ask.greeting.<상담사>.*`, `ask.counselorQuestions.<상담사>.*`, `ask.fromToday.*`, `ask.fortuneCard.*`.
- 캐시 키는 `qk.chat(profileId, counselor)` 와 `qk.chatRooms(profileId)` 로 나눠 방끼리 섞이지 않는다. 화면도 메시지를 상담사로 한 번 더 거른다.
- 대화방 주소(`/ask/`)는 색인하지 않는다(`NOINDEX_PREFIXES`, [seo.md](seo.md)). 목록 `/ask` 는 색인한다.
- 그림 파일 규칙: [../COUNSELOR_ART.md](../COUNSELOR_ART.md).
- 궁합·타로·꿈해몽 화면의 상담사 소개는 얼굴과 이름일 뿐이고 답을 만드는 방식은 그대로다. AI 가 쓴 글이 아닌 규칙 기반 결과에는 '○○가 쓴 풀이' 같은 표시를 붙이지 않는다.

## 주의사항 / 알려진 이슈

1. 해결(2026-11-26): FEATURES.md §6 의 환급 서술을 코드에 맞췄다. 서비스 쪽 장애(`unavailable`)와 문체 검사 탈락(`filtered`)일 때만 하루 5번까지 돌려주고, 거절은 차감한 채로 둔다. 이 규칙은 의도한 동작이다.
2. 해결(2026-11-26): 상담 화면에 '대화 지우기'를 넣었다. `apps/web/src/lib/api.ts` 의 `chatClear` 가 `DELETE /chat` 을 부르고, 확인 시트를 거친 뒤 지금 고른 프로필의 대화를 지운다.
3. 해결(2026-11-26): 프로필을 지우면 `profiles/service.ts` 의 `remove` 가 그 프로필의 `chat_messages` 를 같은 묶음에서 지운다. 볼 수 없는 대화가 탈퇴 전까지 남지 않는다.
4. 해결(2026-11-26): `chartSummary` 의 오늘 날짜와 현재 대운을 KST 날짜(`todayInSeoul`)로 정한다. KST 0~9시에 하루 전 날짜나 전년도 대운이 AI 에 가지 않는다.
5. 해결(2026-11-26): 위기 표현 패턴을 `packages/shared/src/crisis.ts` 의 `CRISIS_PATTERN` 하나로 합쳐 상담·꿈풀이·타로 질문 화면이 같이 쓴다('목숨을 끊', '극단적 선택' 포함). 서버도 같은 패턴으로 판정해 규칙 기반 상담 답변 맨 앞에 상담 전화 안내를 넣는다.
6. 해결(2026-11-26): `consumeCredits` 가 `refType` 을 받는다. 꿈풀이 차감은 원장에 `ref_type='dream'`, 상담은 `chat` 으로 남는다.
7. 해결(2026-11-26): 장애 환급은 차감한 몫 그대로 돌려준다. 같은 `ref_id` 의 차감 원장을 찾아 유상분은 유상으로 되돌리므로 환불할 수 있는 유상 잔액이 무상으로 바뀌지 않는다. 같은 차감을 두 번 돌려주지 않고, 하루 상한은 `ref_id` 단위로 센다.
8. 해결(2026-11-26): 상담·꿈풀이·타로 이야기의 AI 출력에 문체 검사(`ai/plainOutput.ts`)를 적용한다. 한자·'당신'·비유·유아적인 표현이 든 문장을 빼고, 많이 빠지면 AI 답을 쓰지 않고 규칙 기반 결과를 준다(상담·꿈풀이는 질문권 환급). 초안이 없으므로 리포트처럼 '새로 들인 용어'를 막지는 않는다.
9. 해결(2026-11-26): `GET /config` 가 `ai.creditCost`(`AI_CHAT_CREDIT_COST`)를 내려 주고, 상담·꿈풀이 화면은 잔액이 이보다 적을 때 보상형 광고 카드를 보인다. 차감량을 2 이상으로 바꿔도 질문할 수 없는 잔액에서 카드가 보인다.
10. 변경(2026-12-15): 회원의 '오늘의 무료 질문'(하루 1번 질문권 없이 묻기)을 없애고 매일 20:00 KST 무상 질문권 1회 지급으로 바꿨다. 스키마 변경과 마이그레이션은 없다(`daily_free_chats` 표는 쓰지 않은 채 남긴다). 예약 실행이 하나 늘었으므로(`0 11 * * *`) 배포해야 켜진다.
