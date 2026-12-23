# 운영 (알림 · 예약 실행 · 요청 처리 공통 규칙)

> 기준일: 2026-12-23. `feat/cloudflare` 작업 트리의 코드를 기준으로 적었다. 이 문서는 [FEATURES.md](../FEATURES.md) §0.3의 요청 수 제한·본문 크기·오류 형식 항목을 대체하고, [DEPLOY.md §4](../DEPLOY.md)의 운영 알림 설명을 코드 기준으로 보충한다. 시크릿 넣는 법, 배포, 백업·복구 명령은 DEPLOY.md 에 있다. 인증·세션 규칙은 [auth.md](auth.md), 결제 멱등성과 관리자 API 는 [payments.md](payments.md)에 있다.

## 목적

운영자 한 명이 서비스를 지킬 수 있게 한다. 평소에는 Discord 알림과 어제 요약으로 지켜보고, 고객 응대(환불·질문권 지급·문의 답변)는 관리자 화면(`/admin`)에서 한다.

- 돈과 장애에 관한 사건(가입, 결제, 환불, 부분 환불, 환불이 필요한 결제, 결제 확인 지연, 고객 환불 요청, AI 장애, 서버 오류, 결제 웹훅 검증 실패)과 새 문의(유형만)를 Discord 채널로 바로 알린다.
- 매일 08:00 KST 에 어제 하루의 수치를 한 메시지로 요약한다.
- 모든 요청에 같은 규칙(요청 수 제한, 본문 크기, 오류 형식, 로그의 개인정보 제거, 응답 뒤 작업)을 적용하고, 같은 요청이 두 번 와도 질문권을 두 번 쓰지 않게 한다.
- 개인정보가 담길 수 있는 처리 기록(요청 ID 선점, 광고 보상, 결제 웹훅, 로그인 실패 집계, 가입 이메일 인증, 출석, 예전 오늘의 무료 질문, 처리를 마친 문의)을 보관 기간이 지나면 지운다.

| 기능 | 운영 상태 |
|---|---|
| 운영 알림·어제 요약 | 운영 중. `OPS_ALERT_WEBHOOK_URL` 시크릿이 운영 Worker 에 들어 있다(2026-11-26 시크릿 이름 목록으로 확인). 없으면 로그(`[ops-alert]`)만 남는다 |
| 예약 실행(`0 23 * * *`, `*/10 * * * *`) | 운영 중 |
| 예약 실행(`0 11 * * *`, 매일 저녁 질문권) | 운영 중(2026-12-15 코드 반영, 그 뒤 배포됨. 2026-12-23 에 Worker 배포 목록에서 마지막 배포가 2026-12-19 임을 확인) |
| 예약 실행 기록·운영 상태 화면(`/admin/ops`)·대시보드 '확인할 일' | 운영 중(2026-12-16 코드 반영). 마이그레이션 0017 은 운영 D1 에 적용되어 있다(2026-12-23 `wrangler d1 migrations list DB --remote` 로 미적용 없음 확인) |
| 예약 실행 결과 수치(`cron_runs.result`)·웹훅 중복 수신 표시·마감 목록 공유(설계 보드와 맞춤) | 운영 중(2026-12-17 코드 반영). 마이그레이션 0019 도 운영 D1 에 적용되어 있다(2026-12-23 확인). 새 환경을 만들 때는 0019 를 적용한 뒤 배포해야 한다(0019 전에 배포하면 예약 실행 기록 쓰기가 실패하고, 예약 작업은 그대로 돈다) |
| 요청 수 제한 | 운영 중(운영 모드에서만) |
| 요청 ID 멱등(AI 상담·AI 꿈풀이) | 운영 중 |
| 서비스 공지(`SERVICE_NOTICES`) | 코드 있음. 운영 값은 비어 있다 |
| 로그(observability) | 운영 중 |

## 사용자 흐름

### 요청 하나가 처리되는 순서

1. Worker 는 `/api/*` 와 `/health` 만 코드로 받고, 나머지 주소는 정적 파일이 낸다([seo.md](seo.md)).
2. 인스턴스(isolate)마다 한 번 설정을 읽고(`loadConfig`) 앱을 조립한다. 첫 요청은 상품 카탈로그 시드(`ensureCatalog`)가 끝날 때까지 기다리고, 시드가 실패하면 다음 요청에서 다시 시도한다.
3. 미들웨어는 응답 뒤 작업 범위 설정(`withBackground`), 보안 헤더(`secureHeaders`), CORS, 본문 1MB 제한(넘으면 413), `/api/v1` 아래에서 IP 요청 수 제한(서버 간 호출 제외), 로그인 요청 응답의 캐시 금지 순서로 돈다. 인증·세션·관리자 경로는 라우트에서 제한을 덧붙인다.
4. 오류는 `app.onError` 가 받는다. `AppError` 는 그 상태와 코드로, 사주 입력 오류(`SajuInputError`)는 400 으로, 500 미만 `HTTPException` 은 그 상태로 답한다. 그 밖의 오류는 `[api] <메서드> <경로>` 로그(개인정보 제거)를 남기고 서버 오류 알림을 걸고, 내부 정보 없는 고정 문구로 500 을 준다. 형식은 `{ error: { code, message, details } }` 이고 코드 목록은 [API.md 머리말](../API.md)에 있다.
5. 처리 중 생긴 알림·집계는 `background()` 로 넘겨 응답을 보낸 뒤 그 요청의 `waitUntil` 안에서 끝낸다.

### 운영자가 받는 알림

| 알림 | 언제 | 할 일 |
|---|---|---|
| 새 회원 가입 | 이메일·소셜·토스 가입, 게스트에서 회원 전환. 게스트 시작과 중복 가입(409)은 알리지 않는다 | 없음 |
| 결제 완료 | 결제가 확정되어 지급했을 때(웹·인앱 모두). 같은 결제창으로 한 번 더 결제한 질문권 팩은 "새 주문으로 지급"을 덧붙인다 | 없음 |
| 환불·결제 취소 | 결제사·스토어·토스·관리자 API 로 환불되어 지급분을 회수했을 때. 관리자의 질문권 팩 부분 취소는 "주문 금액 중 돌려준 금액"으로 적는다 | 없음 |
| 부분 환불 | 결제사가 부분 환불을 알렸을 때. 자동으로 회수하지 않는다 | 회수할 질문권 확인 |
| 환불 필요 | 중복 결제, 이미 가진 콘텐츠 재결제, 금액·상품 불일치, 구매 한도 초과. 지급하지 않았다 | 결제사 판매자 화면에서 그 결제 환불 |
| 고객 환불 요청 | 고객이 결제 내역의 '환불 요청'을 눌렀을 때(주문마다 한 번). "🙋 환불 요청 · 상품 금액 · 사유 · 환불할 곳 · 주문"을 적는다([payments.md](payments.md)) | 그로블 판매자 화면(그로블 주문) 또는 관리자 환불 API 로 환불 |
| 결제 확인 지연 | 결제 확인 화면에 머물러 결제를 기다린 주문(`awaitingAt`)에 30분이 지나도 결제 알림이 오지 않았을 때 | 그로블에서 결제 여부 확인, 결제됐으면 웹훅 설정 점검 |
| 결제 웹훅 검증 실패 | 서명이 틀린 결제 알림을 거절했을 때(결제사별 30분 창에 1회) | 웹훅 시크릿이 결제사 설정과 같은지 확인 |
| AI 장애 | Anthropic 잔액 부족·키 오류·요청 한도·서버 장애(종류별 30분 창에 1회) | 잔액 부족이면 콘솔에서 충전 |
| 서버 오류 | 처리하지 못한 500(같은 메서드·경로는 5분 창에 1회) | 로그에서 원인 확인 |
| 같은 알림 N건 더 | 묶음 창이 끝난 뒤, 창 안에 같은 알림이 더 있었을 때. DB 장애 중 인스턴스 메모리로 센 창도 "DB 장애 중 이 인스턴스에서 센 수"로 보낸다 | 위와 같음 |
| 새 문의 | 문의하기(`/support`)로 문의가 들어왔을 때(건마다). "📮 새 문의 1건 · <유형>"만 적고 본문·이메일·이름·회원 ID 는 넣지 않는다([support.md](support.md)) | 관리자 화면의 문의 메뉴에서 읽고 답변 |
| 어제 요약 | 매일 08:00 KST | 없음 |
| 매일 저녁 질문권 일부 실패 | 20:00 KST 지급에서 지급하지 못한 묶음이 있을 때(그 실행에 1회). 묶음 수와 지급한 회원 수만 적는다 | `npx wrangler tail` 의 `[daily-ticket]` 로그에서 원인 확인. 같은 날 다시 실행하면 받지 못한 회원만 받는다 |
| 고객센터 새 메일 | 고객센터 Gmail 에 메일이 왔을 때(5분마다 확인, 건수만). 서버가 아니라 Gmail 계정의 Apps Script(`scripts/gmail-inbox-alert.gs`)가 보낸다 | Gmail 에서 읽고 답장. 환불 요청이면 그로블에서 환불 |

**고객센터 메일 알림 설치**: 고객센터 Gmail 계정으로 script.google.com 에 새 프로젝트를 만들어 `scripts/gmail-inbox-alert.gs` 를 붙여 넣고, 스크립트 속성 `DISCORD_WEBHOOK_URL` 에 Discord 웹훅 주소를 넣은 뒤 `install` 을 한 번 실행한다. 웹후크 주소는 저장소에 적지 않는다. 알림에는 보낸 사람·제목·본문을 넣지 않는다.

### 관리자 화면(`/admin`)

- 서비스의 하단 탭 대신 자체 틀(`pages/admin/AdminLayout.tsx`)을 쓴다. 서비스 화면은 PC 에서도 가운데 480px 모바일 틀이지만, 관리자 화면에 들어가면 `<html data-layout="wide">` 가 붙어 틀이 풀리고 화면 전체 폭을 쓴다(`App.tsx` RootLayout). 넓은 배치는 관리자 전용 폭 구간 `a-sm:`(640px)·`a-md:`(768px)·`a-lg:`(1024px)·`a-xl:`(1280px)으로만 나눈다(일반 `lg:` 등은 지워 두어 효과가 없다, [결정 기록](../decisions/2026-12-mobile-frame.md)). 1024px 이상은 왼쪽 사이드바(대시보드·회원·주문·문의·상담·페르소나·질문권·마케팅·운영 상태·콘텐츠 점검, 아래에 로그인한 관리자 이메일과 '서비스로 돌아가기'), 그보다 좁으면 위쪽 메뉴 줄이다.
- 관리자 계정(`role` admin)만 메뉴와 내용을 본다. 그 밖에는 '관리자 로그인' 칸(이메일·비밀번호만, 서비스 소개·소셜 버튼 없음)만 보인다. 관리자 계정은 이메일 계정이며, 관리자가 아닌 계정으로 로그인하면 "관리자 계정이 아니에요"를 알린다. 마이 '내 활동' 메뉴의 '운영 통계'도 관리자에게만 보인다.
- 관리자 계정은 서비스 화면에서도 결제 없이 모든 유료 콘텐츠를 열고, AI 상담·AI 꿈풀이에서 질문권을 쓰지 않는다(2026-12-13, 운영 점검용, [auth.md](auth.md) 「관리자 계정」).
- 모든 `/admin` API 는 서버가 관리자인지 다시 확인한다(`x-admin-token` 도 받는다, `lib/admin.ts`). 요청 수 제한은 IP 당 60초 60회(`RATE_LIMIT_ADMIN`)다.
- 검색에 노출하지 않는다(`NOINDEX_PREFIXES` 의 `/admin`, robots.txt Disallow).

**대시보드(`/admin`, `GET /admin/stats`)**
- 기간은 7·14·30일이다. 하루 집계(`ops_counters`)를 40일 보관하므로 그보다 길게 두지 않는다.
- 보여 주는 것: 오늘·기간 합계·누적 카드, 날짜별 매출·가입·새 방문 기기 막대(지표마다 따로), 상품별 판매, 가입 방식, 최근 주문 20건(회원 ID 를 누르면 회원 상세), 날짜별 표.
- 기준은 어제 요약과 같다. 매출·결제 수는 그날 결제된 주문(나중에 환불된 주문 포함), 환불은 실제로 회수한 날의 하루 집계, 새 방문 기기는 그날 생긴 계정 행(게스트 포함), AI 비용은 토큰×단가×환율 어림값이다.
- 기간 선택 아래 '확인할 일' 줄(`GET /admin/todo`, 늘 보인다): 답변 대기 문의 수(문의 화면의 답변 대기 필터로), 환불 요청 수(주문 화면의 환불 요청 필터로), 실패하거나 늦은 예약 실행 수(마지막 실행이 실패한 작업 + 지연된 작업, 운영 상태로), 마감(콘텐츠 점검으로). 0 인 항목은 회색, 1 이상은 빨간색이다. 불러오지 못해도 대시보드는 그대로 보인다.
  - 마감은 콘텐츠 점검의 '마감이 있는 일'과 같은 목록(`modules/adminContent/service.ts` 의 `listDeadlines`, 한 곳에만 둔다)에서 서버가 고른다: 날짜가 있고 끝나지 않은 일 가운데 기한 지난 일(빨강), 30일(`ADMIN_DEADLINE_SOON_DAYS`) 이내 일(금색), 그리고 다음 마감(아직 지나지 않은 가장 가까운 일) 하나. 남은 날은 KST 날짜로 센다. 날짜가 없는 일('출시 전')은 띄우지 않는다. 지금은 2028 신년운세 상품·결제창 추가(2027-09-30, [reports.md](reports.md))가 다음 마감이라 늘 보이고, `catalog.ts` 에 `report_newyear_2028` 이 생기면 완료로 빠진다.

**회원(`/admin/users`, `GET /admin/users`)**
- 구분(회원·게스트·탈퇴·전체)과 검색(회원 ID 앞부분, 이메일·닉네임 일부)으로 찾고 50명씩 넘긴다. 검색어·구분·쪽은 주소(`?q=&kind=&page=`)에 둔다.
- 한 줄: 회원 ID 전체, 이메일, 닉네임, 가입 방식, 질문권(유상), 저장한 사주 수, 결제(환불 제외 건수·금액), 가입 시각(게스트는 생성 시각), 상태(회원·게스트·관리자·탈퇴).

**회원 상세(`/admin/users/:id`, `GET /admin/users/:id`)**
- 계정 정보(가입 방식, 연결한 로그인, 처음 방문·가입·이메일 인증 시각, 마케팅 동의, 앱 알림), 질문권·결제·사주·누적 이용(상담·타로·리포트) 카드, 무상 질문권 지급(`POST /admin/users/:id/credits`), 주문 100건, 질문권 원장 100건, 이용 권한, 저장한 사주(이름·관계만, 생년월일은 넣지 않는다).
- 주문 환불: 결제 완료 주문에 '환불' 버튼이 있고 사유를 적어 `POST /admin/orders/:id/refund` 를 부른다. 그로블은 판매자 화면에서, 인앱결제는 스토어에서 환불하므로 버튼 대신 안내를 보인다(환불되면 웹훅·스토어 알림이 지급분을 회수한다).

**주문(`/admin/orders`, `GET /admin/orders`)**
- 상태(전체·결제 완료·환불 요청·결제 대기·실패·취소·환불)와 검색(주문 번호, 회원 ID, 회원 이메일 일부)으로 찾고 50건씩 넘긴다. 환불 요청은 결제 완료 주문 중 고객이 결제 내역에서 환불을 요청한 주문이다.

**문의(`/admin/inquiries`, `GET·PATCH /admin/inquiries/:id`)**
- 유형·상태로 거르고 회원 ID·이메일로 찾는다. 상세에서 본문·연락받을 이메일·관련 주문을 보고 답변을 쓰거나 상태(답변 대기·답변 완료·처리 완료)를 바꾼다. 규칙은 [support.md](support.md).

**운영 상태(`/admin/ops`, `GET /admin/ops`)**
- Discord 알림과 어제 요약으로 받던 운영 신호를 한 화면에서 본다. 기간은 대시보드와 같은 7·14·30일이다.
- 화면 배치·칸·문구는 관리자 설계 아티팩트(달달사주 관리자 화면 추가 설계)의 운영 상태 보드와 같다.
- 요약 카드: 기간 안 서버 오류 수(처리하지 못한 500 응답), AI 호출 수(상담·꿈풀이·타로·다듬기, 실패가 있으면 실패 수), AI 예상 비용(원, 어림값), 확인 대기 결제(결제 확인 화면에서 기다렸는데 아직 결제 알림이 오지 않은 기간 안 주문. 10분마다 다시 확인하고, 30분 넘긴 주문이 있으면 그 수), 로그인 잠금(지금 15분 창 안에서 10번 넘게 틀려 잠긴 계정(이메일) 수).
- 예약 실행: 칸은 일, 주기, 마지막 실행, 소요, 결과다. 오른쪽 위에 결과 칸 색 범례(초록 정상 · 회색 꺼짐 · 빨강 실패나 지연)가 있다. 기록하는 7가지 작업을 같은 크론에서 차례로 도는 것끼리 묶어 다섯 줄로 보인다 — 매일 저녁 질문권 / 운영 하루 요약 · 집계 정리 / 오늘의 운세 푸시 / 결제 확인 지연 · 묶음 알림 정리 / 토스 환불 확인(토스 결제가 꺼져 있으면 주기에 '토스 보류'). 묶은 줄의 마지막 실행은 둘 중 오래된 것, 소요는 합, 결과는 더 나쁜 것(실패 > 지연 > 기록 없음 > 정상 > 꺼짐)이다. 결과는 정상·실패(마지막 실행이 실패, 오류 이름 표시)·지연·꺼짐·기록 없음이고, 기간 안에 실패가 있었으면 결과 아래에 실패 횟수를 적는다. API(`cronJobs`)는 작업 일곱을 따로 낸다.
  - 지연: 마지막 실행 뒤로 10분 작업은 30분, 하루 작업은 25시간이 지났을 때. 한 번도 기록이 없는 작업은 기록을 처음 남긴 때부터 그만큼 지났을 때만 지연이다(배포 직후에는 '기록 없음').
  - 꺼짐: 오늘의 운세 푸시(FCM 키와 `DAILY_PUSH_ENABLED`)와 토스 환불 확인(토스 인앱 결제 설정)은 설정이 꺼져 있으면 실행하지 않으므로 지연으로 세지 않는다.
  - 주기·조건은 `modules/adminOps/service.ts` 의 `CRON_JOBS` 이고, 크론 글은 `wrangler.jsonc` 와 `worker.ts` 의 분기와 같아야 한다(테스트 `admin-ops.test.ts`).
- 결제 웹훅 최근 수신: `webhook_events` 에서 결제사·스토어 알림을 새것부터 30건(요청 ID 선점·광고 보상·먼저 온 환불 표시(`VOIDED`) 행은 뺀다). 칸은 받은 시각, 종류(그로블이 아닌 결제사면 결제사 이름을 아래에), 이어진 주문의 상품 이름, 금액, 처리, 주문이다. 저장된 웹훅 사본에서 주문을 찾을 단서(그로블 `merchantUid`, 토스페이먼츠·포트원 재조회 결과의 결제 키·주문 번호)와 금액만 읽고 구매자 정보는 읽지 않는다.
  - 처리 칸: 처리함(초록) · 중복(회색, 이미 처리한 이벤트를 다시 받음 — 아래 「웹훅 중복 수신 표시」) · 대상 미정(금색, 처리했지만 사주를 저장하기 전에 결제해 리포트 대상이 정해지지 않은 주문 — 그 주문에 `pending:` 권한이 남아 있음. 사주를 정하면 처리함으로 바뀐다) · 환불 필요(빨강, `DUPLICATE_PAYMENT` 표시 행: 같은 주문에 결제가 한 번 더 들어왔거나 이미 가진 콘텐츠를 다시 결제해 지급하지 않은 결제, [payments.md](payments.md)) · 처리 안 됨(빨강, 처리 중 오류로 끝나 재전송을 기다림).
  - 주문 칸: 이어진 주문이 있으면 '주문 화면으로'(대상 미정이면 '사주 저장 전 결제') 링크로 주문 화면 검색(`/admin/orders?q=<주문 번호>`)을 연다. 주문이 없으면 '주문 없음'.
- 날짜별 운영 지표: 칸은 날짜(MM-DD), 서버 오류, AI 호출, AI 예상 비용, 상담 답, 꿈풀이, 다듬기(리포트 다듬기+택일 상세)다. 하루 집계에서 읽고 비용은 대시보드와 같은 함수(`aiCostOf`)로 계산한다. API(`daily`)에는 AI 실패 수와 타로 이야기 호출 수도 있지만 표에는 넣지 않는다(실패 수는 요약 카드에 보인다).

**웹훅 중복 수신 표시**
- 결제 웹훅·스토어 알림은 이벤트 키(`<결제사>:<이벤트 ID>`)로 한 번만 처리한다(`commerce` 의 `alreadyProcessed`). 이미 처리를 마친 이벤트를 다시 받으면 처리하지 않고 표시 행 하나를 남긴다: id `<이벤트 키>#dup:<n>`, event_type `DUPLICATE_EVENT`, payload `{ of: <이벤트 키>, type: <이벤트 종류> }`, 받은 시각. 결제자 정보와 웹훅 본문은 담지 않는다.
- 한 이벤트에 5줄(`DUPLICATE_EVENT_MAX`)까지만 남기고, 정리 작업이 30일(`EVENT_RETENTION_MS.duplicate`) 지난 행을 지운다. 표시 행을 남기지 못해도(DB 오류) 웹훅 응답은 그대로 한다(`[commerce] 중복 수신 기록 실패` 경고만).
- 처리 중 오류로 끝난(처리 시각이 비어 있는) 이벤트를 다시 받는 것은 재시도라 중복으로 남기지 않고 다시 처리한다.
- 같은 대상의 중복 결제 표시(`DUPLICATE_PAYMENT`)와는 다르다 — 그것은 서로 다른 결제가 같은 주문에 들어온 경우다.

**질문권(`/admin/credits`, `GET /admin/credits`)**
- 질문권 원장 집계: 기간 안 지급·사용·환급·회수, 지금 잔액 합, 출처별 건수, 날짜별 매일 저녁 질문권 지급 결과, 잔액 구간별 인원. 집계만 내고 회원을 가리키는 값은 없다. 화면 배치·칸은 설계 보드(질문권)와 같고, 자세한 규칙은 [payments.md](payments.md) 「관리자 질문권 화면」, 응답 형식은 [API.md](../API.md) 「커머스」.
- 저녁 8시 지급 기록은 예약 실행 기록(`cron_runs`)의 시각과 결과 수치(대상 회원·지급·건너뜀)를 쓴다. 결과 수치는 마이그레이션 0019 뒤의 실행부터 남으므로, 그 전 날은 원장으로 지급 수만 추정하고 '기록 전'을 붙인다.

**마케팅(`/admin/marketing`, `GET /admin/marketing`)**
- 신규 회원·가입 경로·첫 결제 전환·일별 추이(새 게스트·신규 회원·첫 결제·궁합 초대)·궁합 초대·오늘의 운세 푸시·출석과 외부 도구(GA4·메타 픽셀·카카오 픽셀·카카오톡 공유·Cloudflare 방문 통계·웹 광고) 연결 상태. 집계 숫자만 내고 회원 목록·내보내기는 없다. 계산 방식과 화면은 [ads-analytics.md](ads-analytics.md) 「관리자 마케팅 화면」.

**콘텐츠 점검(`/admin/content`, `GET /admin/content`)**
- 판매 중인 상품의 결제창·스토어 상품 연결 상태, 마감이 있는 일, 그림 준비 상태(웹이 번들에서 계산). 화면 배치·칸은 설계 보드(콘텐츠 점검)와 같다. 응답 형식은 [API.md](../API.md) 「커머스」.
- 마감이 있는 일(`listDeadlines`, 대시보드 '확인할 일'과 같은 목록): 2028 신년운세 상품·결제창 추가(2027-09-30, 상품이 생기면 완료), 통신판매업 신고 여부 판단(2027-12-31), AI 생성 그림·풀이 고지 문구 법무 확인(기한 '출시 전', 날짜 없음 — 코드로 완료를 알 수 없어 확인을 마치면 항목을 지운다). 상태는 완료 · 예정(30일보다 더 남음) · 곧 마감(30일 이내) · 기한 지남 · 남음(날짜 없는 일)이다.

**상담(`/admin/counseling`, `GET /admin/counseling`)**
- 기간은 7·14·30일이다. 요약(질문, AI 답 비율, 문체 검사 탈락, 질문권 환급, 위기 안내), 상담사별 표(질문·대화방·회원/게스트·답의 종류·환급·기록 전), 들어온 경로(상담사 목록·오늘의 운세 카드·운세 뽑기 링크·경로 모름)×상담사 표. 개수만 내고 대화 내용·이메일·이름은 없다. 규칙은 [ask.md](ask.md) 「관리자 상담·페르소나 화면」.

**페르소나(`/admin/personas`, `GET·PATCH /admin/personas/:counselor`, `POST .../eval`)**
- 왼쪽 상담사 넷, 오른쪽 정의 항목과 공통 규칙, 조립된 지시문 미리보기(보기 전용, 정의는 `packages/shared/src/counselors.ts` 에서 고친다). 목록에 보이기를 켜고 끈다(진은 끌 수 없다).
- '말투 점검 실행'은 실제 모델을 예시 질문 수(지금 6번)만큼 부르므로 확인을 받고 실행한다. 토큰은 운영 집계에 `persona_eval` 종류로 들어가 대시보드·운영 상태의 AI 호출·비용에 더해진다(종류별 칸에는 따로 나오지 않는다). 점검 기록 표의 줄을 누르면 답 전문을 본다. 규칙은 [ask.md](ask.md) 「관리자 상담·페르소나 화면」.

**개인정보**
- 고객 문의 응대(환불·질문권 지급)에 필요한 만큼 회원 이메일·ID 를 관리자에게만 보여 준다. 생년월일과 AI 상담·꿈·타로 질문 내용은 어떤 관리자 응답에도 넣지 않는다. 사용자가 운영자에게 보낸 문의 본문·연락받을 이메일만 문의 응답에 들어간다. 응답은 `Cache-Control: no-store` 다.

### 예약 실행

| 크론(UTC) | 하는 일 |
|---|---|
| `*/10 * * * *` | 결제 확인 지연 확인, 끝난 묶음 창 정리('N건 더' 알림) |
| `0 23 * * *`(08:00 KST) | 어제 요약, 오래된 기록 정리(하루 집계·요청 ID 선점·광고 보상·결제 웹훅 기록·지난 로그인 실패 집계·가입 이메일 인증·출석·예전 오늘의 무료 질문·처리를 마친 문의·예약 실행 기록), 오늘의 운세 푸시(조건부, [push.md](push.md)), 토스 환불 확인(조건부, [toss-miniapp.md](toss-miniapp.md)) |
| `0 11 * * *`(20:00 KST) | 매일 저녁 질문권: 회원에게 무상 AI 상담 질문권 1회 지급(무상 잔액 2회 미만일 때만, 하루 한 번, [ask.md](ask.md) 「매일 저녁 질문권」) |

## 관련 파일

| 구분 | 경로 |
|---|---|
| 알림·집계·요약·정리 | `apps/api/src/modules/ops/service.ts`(`createOpsService`, `once`, `bump`, `refunded`, `partialRefund`, `inquiry`, `loginLocked`, `pushResult`, `dailyTicketResult`, `checkPendingPayments`, `flushWindows`, `cleanup`, `routeOf`), `apps/api/src/modules/ops/dailySummary.ts`(`dailySummaryText`), `apps/api/src/modules/ops/retention.ts`(`cleanupOldRecords`, `EVENT_RETENTION_MS`, `DAILY_FREE_CHAT_RETENTION_MS`), `apps/api/src/modules/ops/counters.ts`(하루 집계 읽기, `aiCostOf`, 단가표 `AI_PRICES`), `apps/api/src/modules/ops/labels.ts`(알림·관리자 화면에 쓰는 이름과 숫자 표기), `apps/api/src/lib/kst.ts`(KST 날짜 계산 `kstDate`) |
| 관리자 화면 | `apps/api/src/modules/ops/service.ts`(`stats`), `apps/api/src/modules/ops/stats.ts`(`adminStats`), `apps/api/src/modules/ops/routes.ts`(`GET /admin/stats`), `apps/api/src/modules/admin/`(회원·주문 조회), `apps/api/src/lib/admin.ts`(`adminGuard`), `apps/web/src/pages/admin/`(틀·대시보드·회원·회원 상세·주문·문의·운영 상태 `OpsPage.tsx`, 공용 조각 `ui.tsx`), 상담 `apps/api/src/modules/adminCounseling/`·페르소나 `apps/api/src/modules/adminPersonas/`(계약 `packages/shared/src/adminCounseling.ts`, 화면 `CounselingPage.tsx`·`PersonasPage.tsx`, 테스트 `apps/api/test/admin-counseling.test.ts`), 마케팅 `apps/api/src/modules/adminMarketing/`(계약 `packages/shared/src/adminMarketing.ts`, 화면 `MarketingPage.tsx`, 테스트 `apps/api/test/admin-marketing.test.ts`), 운영 상태·확인할 일 `apps/api/src/modules/adminOps/`(`CRON_JOBS`, `track`, `overview`, `todo`, `GET /admin/ops`·`GET /admin/todo`)와 계약 `packages/shared/src/adminOps.ts`, 문의 API `apps/api/src/modules/support/routes.ts`, 테스트 `apps/api/test/admin-stats.test.ts`·`e2e/admin.spec.ts` |
| 알림 전송·응답 뒤 작업 | `apps/api/src/lib/alert.ts`(`createOpsAlert` 는 전달 여부를 돌려준다, `withBackground`, `background`, `flushBackground`) |
| 요청 ID 선점 | `apps/api/src/lib/requestClaim.ts`(`createRequestClaims`, `userEventsWhere`, `REQUEST_CLAIM_PROVIDER`), 쓰는 곳 `apps/api/src/modules/chat/service.ts`(`send`), `apps/api/src/modules/dream/service.ts`(`interpret`), 탈퇴 때 지우는 곳 `apps/api/src/modules/users/service.ts`(`deleteAccount`) |
| 요청 수 제한·공용 미들웨어 | `apps/api/src/lib/http.ts`(`rateLimit`, `clientIp`, `RouteKit.sessionLimit`), `apps/api/src/app.ts`(`buildApp`, `RATE_LIMIT_EXEMPT`, `onError`), `apps/api/src/modules/auth/routes.ts`(경로별 제한) |
| 오류 | `apps/api/src/lib/errors.ts`, `apps/api/src/lib/validate.ts`(검증 오류 details 앞 20개) |
| 로그 개인정보 제거 | `apps/api/src/lib/log.ts`(`safeErrorText`) |
| 진입점·예약 실행 | `apps/api/src/worker.ts`(`scheduled`, `DAILY_CRON`, `EVENING_TICKET_CRON`, `boot`), `apps/api/wrangler.jsonc`(`triggers`, `ratelimits`, `observability`), `apps/api/src/jobs/dailyPush.ts`(08:00 KST 푸시), `apps/api/src/jobs/dailyTicket.ts`(20:00 KST 질문권 지급, `runDailyTicket`), `apps/api/src/modules/dailyTicket/service.ts`(`grant`) |
| 설정 검증·공지 | `apps/api/src/config/env.ts`(`loadConfig`, `OPS_ALERT_WEBHOOK_URL`, `SERVICE_NOTICES`), `apps/api/src/modules/config/routes.ts`(`notices`), `apps/web/src/components/NoticeBar.tsx` |
| 사건을 알리는 곳 | `apps/api/src/modules/users/service.ts`(가입), `apps/api/src/modules/commerce/core.ts`(결제·환불), `apps/api/src/modules/commerce/webhooks.ts`(부분 환불·환불 필요·웹훅 검증 실패), `apps/api/src/modules/commerce/service.ts`(환불 필요·고객 환불 요청), `apps/api/src/modules/support/service.ts`(새 문의), `apps/api/src/modules/ai/service.ts`(`aiFailureKind`, 택일 상세는 `taekil` 로 센다), `apps/api/src/modules/auth/loginThrottle.ts`(로그인 잠금), `apps/api/src/jobs/dailyPush.ts`(푸시 결과) |
| DB | `apps/api/src/db/schema.ts`(`opsCounters`, `users.registeredAt`, `webhookEvents`, `loginFailures`, `cronRuns`), `apps/api/drizzle/0004_ops_alerts.sql`, `apps/api/drizzle/0017_cron_runs.sql`, `apps/api/drizzle/0019_cron_run_result.sql`(`cron_runs.result`) |
| 웹 요청 ID | `apps/web/src/lib/api.ts`(`chatSend`), `apps/web/src/pages/ask/AskRoom.tsx`, `apps/web/src/pages/dream/DreamAskPage.tsx`, `apps/web/src/lib/uuid.ts` |
| 테스트 | `apps/api/test/ops-alerts.test.ts`, `idempotency.test.ts`, `duplicate-payment.test.ts`, `rate-limit.test.ts`, `admin-ops.test.ts`(운영 상태·예약 실행 기록·웹훅 중복 수신·대상 미정·확인할 일), `admin-content.test.ts`(마감 목록), `apps/web/src/pages/admin/__tests__/OpsPage.test.tsx`(운영 상태·확인할 일), `ContentPage.test.tsx` |

## API / 데이터 모델

- **`ops_counters`**(`key`, `value`, `note`, `updated_at`): 키가 `d:<KST 날짜>:<이름>` 이면 하루 집계, `b:<종류>:<창 끝 시각 ms>` 이면 묶음 창이다. 하루 집계 이름은 `server.error`, `ai.fail`, `ai.kind.<report|taekil|chat|tarot|dream|persona_eval>`, `ai.model.<모델>.<calls|in|out|cw|cr>`, `auth.locked`, `webhook.rejected`, `refund.count`, `refund.amount`, `refund.partial.count`, `refund.partial.amount`, `push.<users|skipped|sent|failed|removed>`, `ticket.daily`(매일 저녁 질문권을 받은 회원 수)다.
- **`users.registered_at`**(마이그레이션 0004): 회원 가입 또는 게스트 전환 시각. 기존 회원은 `created_at` 으로 채웠다(게스트에서 전환한 기존 회원은 전환 시각을 알 수 없다). 하루 요약의 가입·탈퇴·전체 회원 수가 이 값으로 회원을 가른다.
- **`orders.metadata`** 의 `firstPolledAt`(결제 확인 화면의 첫 조회), `awaitingAt`(화면에 머물러 다시 조회한 시각, 그로블처럼 결제창 링크 방식만), `delayAlerted`(지연 알림이 전달된 시각). 표시 규칙은 [payments.md](payments.md).
- **`webhook_events`**: 결제 웹훅·스토어 알림·환불 표시, 광고 보상(`admob:<거래 ID>`, `tossad:*`), 요청 ID 선점 행(`<chat|dream>:<사용자 ID>:<요청 ID>`, provider `app`)을 담는다. 보관 기간은 아래 "기록 정리"에 있다.
- **요청 ID**: `requestId` 는 영문·숫자·`_`·`-` 8~64자(`REQUEST_ID_PATTERN`)이고, 형식이 틀리면 400 이다.
- **`GET /config` 의 `notices`**: `SERVICE_NOTICES` 의 `[{ id, title, body }]`(최대 5개). 비어 있으면 빈 배열이다.

## 비즈니스 규칙 & 엣지케이스

**알림 내용과 전송**

- 알림에는 이메일·이름·연락처·생년월일·질문 내용을 넣지 않는다. 가입 방식, 상품, 금액, 결제사, 주문 번호, 결제 키, 전체 회원 수만 적는다.
- 형식은 Discord 웹훅의 `{"content": "..."}` POST 이고, 앞에 `[달달사주]` 를 붙이며 1,900자에서 자른다. 전송은 5초 제한이고 실패해도 예외를 던지지 않는다. 알림이 결제 처리를 깨면 안 되기 때문이다. 같은 글은 언제나 `[ops-alert]` 로그로도 남는다. 전송 함수는 전달 여부를 돌려주고(웹훅 주소가 없으면 로그만 남기고 전달한 것으로 본다), 결제 확인 지연이 이 값을 쓴다.
- 사용자 요청 중의 알림(가입, 결제 완료, 환불, 새 문의, 서버 오류, AI 장애)은 응답 뒤에 보낸다. 고객 환불 요청은 요청 안에서 보낸 뒤 응답한다. 웹훅·예약 실행 안의 알림(환불 필요, 부분 환불, 웹훅 검증 실패, 결제 확인 지연, 어제 요약)은 보낼 때까지 기다린다.

**묶음 창**

- 서버 오류는 5분, AI 장애와 웹훅 검증 실패는 30분 창이다. 창은 시계 기준으로 고정된 구간(5분·30분 단위)이다.
- 창마다 첫 건만 바로 보내고 나머지는 센다. 10분 예약 실행이 끝난 창을 찾아 "같은 알림 N건 더"를 보내고 행을 지운다. 그래서 'N건 더'는 창이 끝나고 최대 10분 뒤에 온다.
- DB 의 한 행을 올려 세므로 인스턴스가 여러 개여도 창마다 한 번이다. DB 를 쓸 수 없으면(그것 자체가 장애) 인스턴스 메모리로 대신 세고, 그 인스턴스의 `flushWindows` 가 끝난 메모리 창도 'N건 더'로 보낸다. DB 조회가 실패해도 메모리 창은 먼저 정리하고, 실패는 `[scheduled] 묶음 알림 정리 실패` 로그로 남는다.
- 서버 오류는 메서드와 경로로 묶는다. ID 모양의 경로 조각(UUID, 숫자 3개 이상이 이어진 조각, 숫자가 섞인 12자 이상 조각)만 `:id` 로 바꾼다. `/api/v1/compatibility` 처럼 숫자 없는 긴 고정 이름은 그대로 둔다.
- AI 장애 종류: 401·403 은 키 오류, 429 는 요청 한도, 400 중 "credit balance" 는 잔액 부족, 연결 실패와 5xx 는 서버 장애다. 그 밖의 400(요청 내용 탓)은 알리지 않는다.

**결제 확인 지연**: 결제 확인 화면이 대기 주문을 처음 조회하면 `firstPolledAt`, 화면에 머물러 다시 조회하면 `awaitingAt` 을 적는다(commerce `getOrder`, [payments.md](payments.md)). 10분 예약 실행이 `awaitingAt` 뒤 30분 넘게 `pending` 인 주문을 한 번에 최대 20건 묶어 한 알림으로 보내고, 알림이 전달된 뒤에만 주문마다 `delayAlerted` 를 표시한다. 전송이 실패하면 표시하지 않고 다음 실행(10분 뒤)에 다시 보낸다. 결제창만 열고 확인 화면에 머물지 않은 주문, '결제하지 않고 돌아가기'로 나가 실패 처리된 주문(`failed`), 이미 결제된 주문은 알리지 않는다.

**어제 요약**(매일 08:00 KST, 어제 = KST 0시부터 24시까지)

- 가입(가입 방식별)·탈퇴·전체 회원 수, 결제 건수·금액과 상품별 판매 수, 환불·취소 건수·금액(부분 환불은 따로), 타로·AI 꿈풀이·상담 답변·리포트 수, AI 호출 수(종류별)·입출력 토큰·예상 비용, 오늘의 운세 푸시 결과(발송한 날만), 매일 저녁 질문권을 받은 회원 수(지급이 있던 날만, 하루 집계 `ticket.daily`), 로그인 잠금·검증 실패 웹훅·서버 오류 수가 들어간다.
- 탈퇴는 어제 `deleted_at` 이 생긴 회원(`registered_at` 있음) 수다. 닉네임 글자에 기대지 않고, 로그인으로 합쳐져 정리된 게스트는 회원이 아니라서 빠진다.
- 환불·취소는 실제로 지급분을 회수할 때 센 하루 집계(`refund.count`·`refund.amount`)다. 금액은 돌려준 금액이라 관리자의 질문권 팩 부분 취소는 그 금액만 잡힌다. 결제사의 부분 환불 웹훅은 자동 회수하지 않으므로 "부분 환불 n건 금액(자동 회수 안 함)"으로 따로 적는다.
- 예상 비용은 모델별 토큰에 단가표(`AI_PRICES`, 100만 토큰당 Haiku $0.1/$0.5, Sonnet $2/$10, Opus $4/$20)를 곱하고, 캐시 쓰기는 입력의 1.25배, 캐시 읽기는 0.1배로 어림한다. 환율은 1,450원이다. 단가표에 없는 모델은 빼고 그 사실을 적는다. 단가 근거는 [COSTS.md](../COSTS.md).
- AI 호출은 리포트 다듬기·택일 상세·AI 상담·타로 이야기·AI 꿈풀이로 나눠 센다. 택일 상세는 리포트와 같은 다듬기 함수를 쓰지만 `taekil` 로 따로 센다.

**기록 정리**(매일 08:00 KST, `cleanup`)

| 기록 | 보관 | 이유 |
|---|---|---|
| 하루 집계(`ops_counters` 의 `d:`) | 40일 | 지난 요약 대조 |
| 묶음 창(`b:`) | 창이 끝나면 `flushWindows` 가 지운다 | |
| 요청 ID 선점(`webhook_events`, provider `app`) | 2일 | 재전송은 몇 초~몇 분 안에 온다. 꿈풀이 결과 전체와 프로필 이름이 담긴다 |
| 광고 보상(provider `admob`·`toss_ad`) | 30일 | 거래 ID 중복 차단. 토스 날짜 열기 기록은 당일에만 읽는다 |
| 결제 웹훅 중복 수신 표시(event_type `DUPLICATE_EVENT`) | 30일(`EVENT_RETENTION_MS.duplicate`) | 운영 상태의 최근 수신 목록에만 쓴다. 시각·종류·결제사만 담긴다 |
| 결제 웹훅·스토어 알림·환불 표시(그 밖의 provider) | 180일 | 늦은 재전송과 늦은 환불(카드 이의 제기 등)에도 같은 결제를 두 번 처리하지 않게 |
| 로그인 실패 집계(`login_failures`) | 집계 창 시작 뒤 1일 | 15분 창이 지난 행은 없는 것과 같다 |
| 가입 이메일 인증(`email_verifications`) | 인증번호와 가입용 토큰이 모두 만료되고 1일 | 만료된 행은 쓰이지 않는다([auth.md](auth.md)) |
| 출석 기록(`attendance`) | 날짜(KST)가 40일(`ATTENDANCE_RETENTION_MS`) 지난 행 | 연속 출석 판단에는 어제 행만 쓴다([attendance.md](attendance.md)) |
| 예전 오늘의 무료 질문 기록(`daily_free_chats`) | 날짜(KST)가 7일(`DAILY_FREE_CHAT_RETENTION_MS`) 지난 행 | 2026-12-15 에 기능을 없애 새 행이 쌓이지 않는다. 운영에 남은 행을 지우려고 정리를 그대로 둔다. 배포 7일 뒤에는 표가 빈다([ask.md](ask.md) 「매일 저녁 질문권」) |
| 처리를 마친 문의(`inquiries`, 상태 `answered`·`closed`) | 마지막으로 바뀐 때부터 3년(`INQUIRY_RETENTION_MS`). 답변 대기 문의는 지우지 않는다 | 전자상거래법의 소비자 불만·분쟁 처리 기록 보존 기간. 탈퇴하면 바로 지운다([support.md](support.md)) |
| 예약 실행 기록(`cron_runs`) | 시작한 때부터 90일(`CRON_RUN_RETENTION_MS`) | 운영 상태·질문권 화면은 30일까지만 본다. 결과 수치는 숫자·날짜뿐이라 개인정보는 담기지 않는다 |

**예약 실행**

- 23:00 UTC 와 11:00 UTC 에는 하루 크론과 `*/10` 크론이 함께 실행된다. 그래서 `*/10` 실행만 10분 작업을 하고, `0 23` 실행은 하루 작업(어제 요약·정리·푸시·토스 환불 확인)만, `0 11` 실행은 매일 저녁 질문권 지급만 한다. 가르는 값은 `worker.ts` 의 `DAILY_CRON`·`EVENING_TICKET_CRON` 이며 `wrangler.jsonc` 의 크론 글과 글자까지 같아야 한다(테스트 `apps/api/test/daily-ticket.test.ts`, `apps/api/test/api.test.ts`).
- 매일 저녁 질문권(`runDailyTicket`)은 지급 전에 대상 회원(게스트·탈퇴 제외)·건너뛸 회원(무상 잔액이 상한 2회 이상, 그날 이미 받은 회원은 빼고)·그날 이미 받은 회원 수를 세고, 지급한 회원 수와 함께 로그(`[daily-ticket]`)와 예약 실행 기록의 결과 수치에 남긴다(하루 집계에는 지급 수만). 같은 날 다시 실행돼도 원장의 그날 지급 줄(`ref_type='daily_ticket'`, `ref_id=<KST 날짜>`)로 걸러 한 사람에게 하루 1회다. 회원을 500명씩 묶어 처리하고, 한 묶음이 실패하면 다음 묶음을 이어서 한 뒤 운영 알림을 보낸다.
- 작업마다 `run()` 으로 감싸 하나가 실패해도 다음 작업을 한다. 실패는 `[scheduled] <작업 이름> 실패` 로그(오류 첫 줄, `safeErrorText`)로 남는다.
- `run()` 은 실행마다 `cron_runs` 에 한 줄(작업 이름, 시작·끝 시각, 성공 여부, 실패면 오류 이름과 짧은 메시지 200자, 결과를 돌려주는 작업이면 결과 수치 `result` JSON)을 남긴다(`adminOps.track`). 지금 결과 수치를 남기는 작업은 매일 저녁 질문권(`{ date, members, granted, skipped, already, failedChunks }`)뿐이다. 오류 글은 `safeErrorText` 로 SQL 본문과 값을 지운 첫 줄만 쓴다. 기록이 실패해도(DB 장애 등) 예약 작업은 이어서 하고 `[scheduled] <작업 이름> 실행 기록 실패` 로그만 남긴다. 조건이 꺼져 실행하지 않은 작업(푸시·토스 환불 확인)은 기록하지 않는다.
- 예약 실행 전체도 `withBackground` 로 감싸, 그 안에서 `background()` 로 넘긴 작업이 실행의 `waitUntil` 로 들어간다.

**응답 뒤 작업(waitUntil)**: Worker 는 응답을 보낸 뒤 `waitUntil` 로 받은 작업만 끝까지 돌리고, 다른 요청의 작업을 섞어 쓰는 것을 막는다. 그래서 요청마다 그 요청의 `waitUntil` 을 `AsyncLocalStorage` 에 두고 꺼내 쓴다. 요청 범위가 없는 테스트·Node 에서는 그냥 돌리고 `flushBackground()` 로 기다린다. 작업 오류는 `[background] 작업 실패` 로그만 남긴다. 비밀번호 재설정 메일도 응답 뒤에 보낸다([auth.md](auth.md)). 리포트 AI 다듬기는 `waitUntil` 이 아니라 Queue 로 돈다([reports.md](reports.md)).

**요청 멱등성(requestClaim)**

- 웹은 AI 상담·AI 꿈풀이를 보낼 때마다 새 `requestId` 를 만든다. 서버는 `<종류>:<사용자 ID>:<요청 ID>` 행을 `webhook_events` 에 먼저 넣은 요청만 처리한다.
- 같은 ID 가 다시 오면, 처리가 끝났으면 처음 결과(상담은 저장된 답변, 꿈풀이는 저장된 풀이)에 지금 잔액을 붙여 돌려주고 질문권을 다시 차감하지 않는다. 아직 처리 중이면 409 `REQUEST_IN_PROGRESS` 다.
- 처리 중 오류가 나면 선점 행을 지워 같은 ID 로 다시 보낼 수 있다. `requestId` 가 없는 요청은 이 장치 없이 처리한다(옛 클라이언트 호환).
- 선점 행은 2일 뒤 정리 작업이 지운다. 그래서 2일이 지난 같은 ID 는 새 요청으로 처리된다(웹은 보낼 때마다 새 ID 를 쓰므로 영향이 없다). 탈퇴하면 `deleteAccount` 가 같은 묶음 안에서 그 사용자의 선점 행과 토스 날짜 열기 기록(`userEventsWhere`)을 바로 지운다.
- 결제 웹훅·결제 승인·인앱결제 재검증·결제 시작 단계의 중복 차단(`PAYMENT_IN_PROGRESS`, `ALREADY_OWNED`)은 [payments.md](payments.md), refresh 토큰 재사용 유예·게스트 전환 경합은 [auth.md](auth.md), 광고 보상의 거래 ID 멱등과 하루 한도는 [ads-analytics.md](ads-analytics.md)에 있다. 점검 기록은 [SECURITY_REVIEW.md 멱등성 점검](../SECURITY_REVIEW.md).

**요청 수 제한**

- Cloudflare Rate Limiting 바인딩으로, 접속 IP(`cf-connecting-ip`) 기준 60초 창이며 운영 모드(`NODE_ENV=production`)에서만 켠다. 로컬·E2E 는 한 IP 에서 계정을 많이 만들기 때문이다.

| 바인딩 | 경로 | 한도 |
|---|---|---|
| `RATE_LIMIT_API` | `/api/v1` 전체. 결제 웹훅(`/payments/webhooks/*`), 스토어 알림(`/payments/iap/notifications/*`), AdMob SSV(`/rewards/admob-ssv`)는 뺀다 | 60초 120회 |
| `RATE_LIMIT_AUTH` | 가입·가입 이메일 인증번호 보내기·확인·로그인·소셜 로그인 콜백·로그인 방법 연결·Apple form-post·토스 로그인·비밀번호 찾기·재설정·변경. 궁합 초대 조회·받기(`invite` 키)와 문의 남기기(`support` 키)도 같은 바인딩을 따로 센다 | 60초 10회 |
| `RATE_LIMIT_SESSION` | 게스트 시작·토큰 갱신 | 60초 60회 |
| `RATE_LIMIT_ADMIN` | 관리자 경로 | 60초 60회 |

- 넘으면 429 `RATE_LIMITED` 다. `/health` 는 제한하지 않는다.
- 서버 간 호출(결제사·스토어·Google)은 한 IP 에서 몰려 오므로 IP 제한에서 뺀다. 이 경로들은 서명이나 재조회로 따로 검증한다.
- 게스트 시작과 토큰 갱신은 비밀번호를 맞히는 경로가 아니라서 인증 제한(10회) 대신 세션 제한(60회)을 받는다. 한 IP 를 여럿이 쓰는 곳(회사·학교)에서 막히지 않게 하려는 것이다.
- `namespace_id` 는 계정 안에서 겹치면 안 된다. 같은 계정의 다른 Worker 와 겹치면 횟수를 함께 센다.
- 이메일 로그인은 따로 이메일 해시 단위로 15분에 10회 실패하면 막는다([auth.md](auth.md)).
- 문의 남기기는 따로 계정 단위로 1시간 5건·24시간 10건을 DB 로 센다(동시 요청에도 넘지 않게 `atomic`, [support.md](support.md)).

**로그·설정**

- observability 를 켜 두었다. `npx wrangler tail` 이나 대시보드 Logs 에서 본다. 주요 접두어는 `[api]`, `[ops-alert]`, `[scheduled]`, `[background]`, `[push]`, `[rewards]`, `[toss]`, `[commerce]`, `[ai:<종류>]`, `[reports]`, `[config]`, `[support]` 다.
- 예상하지 못한 오류 로그는 `safeErrorText` 로 drizzle 오류의 SQL 본문과 `params`(이메일·생년월일·질문이 들어 있다)를 지우고, 원인의 이름·메시지와 스택 앞 5줄만 남긴다. 서버 오류 알림도 이 글의 첫 줄 200자를 쓴다.
- `Authorization` 헤더가 있는 요청의 응답은 따로 정하지 않았으면 `Cache-Control: private, no-store` 를 붙인다.
- 운영 모드는 JWT 시크릿이 32자 미만이거나 `PAYMENT_PROVIDER=mock` 이면 기동하지 않는다. `ADMIN_API_TOKEN` 이 32자 미만이면 서버 전체를 멈추지 않고 관리자 API 만 끈다.
- `OPS_ALERT_WEBHOOK_URL` 이 `https://` 로 시작하지 않으면 서버를 멈추지 않고 알림만 끄며 `[config]` 오류 로그를 남긴다(주소 값은 적지 않는다). 운영 모드에서 이 값이 없으면 기동할 때 `[config]` 경고 로그를 남긴다.
- `SERVICE_NOTICES` 형식이 틀리면 공지 없이 기동하고 `[config]` 오류 로그를 남긴다.

- 결제 웹훅 서명 실패 집계(`webhook.rejected`)는 같은 isolate 에서 10초에 한 번만 기록한다. 설정하지 않은 결제사 경로는 집계 전에 404 다. 가짜 요청을 쏟아부어도 D1 쓰기와 운영 알림이 늘지 않게 하기 위해서다(2026-11-30).
- Worker 는 운영 도메인의 평문 HTTP 요청을 HTTPS 로 308 리다이렉트한다. 정적 화면은 Worker 를 거치지 않으므로 Cloudflare 대시보드의 'Always Use HTTPS' 를 켜 둔다.

## 주의사항 / 알려진 이슈

1. **알림 웹훅이 빠지면 로그로만 남는다**: 운영에는 `OPS_ALERT_WEBHOOK_URL` 이 들어 있다(2026-11-25 가입 알림 도착, 2026-11-26 시크릿 목록 확인). 해결(2026-11-26): 운영 모드에서 이 값이 없으면 인스턴스가 설정을 읽을 때 `[config]` 경고 로그를 남긴다. 로그를 보지 않으면 여전히 알 수 없으므로 새 환경을 만들 때 [DEPLOY.md §4](../DEPLOY.md)의 확인 절차를 따른다.
2. 해결(2026-11-26): **웹훅 주소 값이 틀리면 API 전체가 멈추던 문제**. `OPS_ALERT_WEBHOOK_URL` 검증을 zod 스키마에서 빼고, `loadConfig` 가 `https://` 로 시작하지 않는 값을 버린 뒤 `[config]` 오류 로그만 남기게 했다. API·예약 실행은 그대로 돌고 알림은 로그로만 남는다.
3. 해결(2026-11-26): **하루 요약의 환불 금액이 실제와 다르던 문제**. 환불을 주문 상태로 세지 않고, 지급분을 회수할 때 `ops.refunded` 가 실제로 돌려준 금액(관리자의 질문권 팩 부분 취소는 `cancelAmount`)으로 하루 집계를 올린다. 결제사의 부분 환불 웹훅은 `ops.partialRefund` 가 알림과 함께 따로 세고, 요약에 "부분 환불 n건 금액(자동 회수 안 함)"으로 나온다. 이 집계는 2026-11-26 배포 뒤의 환불부터 잡힌다.
4. 해결(2026-11-26): **탈퇴 수를 닉네임 글자로 세던 문제**. 어제 `deleted_at` 이 생긴 회원(`registered_at` 있음)을 센다. 로그인으로 합쳐져 정리된 게스트는 `registered_at` 이 없어 빠진다. 탈퇴한 게스트는 회원이 아니므로 세지 않는다.
5. 해결(2026-11-26): **메모리로 센 창의 'N건 더'를 보내지 않던 문제**. 메모리 창에 알림 문구를 함께 두고, `flushWindows` 가 DB 창을 처리한 뒤(DB 조회가 실패해도) 끝난 메모리 창을 "DB 장애 중 이 인스턴스에서 센 수"로 알린다. 다른 인스턴스가 메모리로 센 수는 합치지 못한다.
6. 해결(2026-11-26): **결제 확인 지연이 전송 실패 때 다시 알리지 않던 문제**. 알림을 먼저 보내고, 전달됐을 때만 `delayAlerted` 를 표시한다. 전송이 실패하면 10분 뒤 다시 보낸다. 한 번에 20건만 보고 나머지는 다음 실행으로 넘기는 것은 그대로다. 결제하지 않고 돌아온 그로블 주문의 지연 알림은 commerce 쪽 표시 기준(`firstPolledAt`·`awaitingAt`, USER_CANCEL 실패 처리)과 맞물려 줄었다([payments.md](payments.md)).
7. 해결(2026-11-26): **요청 ID 선점 행이 기한 없이 남고 탈퇴에서도 남던 문제**. 정리 작업이 2일 지난 선점 행을 지우고, `deleteAccount` 가 같은 묶음 안에서 그 사용자의 `chat:`·`dream:` 선점 행과 토스 날짜 열기 기록을 지운다. 처리 중 Worker 가 끊겨 선점을 풀지 못한 ID 도 2일 뒤에는 풀린다(웹은 보낼 때마다 새 ID 를 쓰므로 다시 보내면 된다).
8. 해결(2026-11-26): **정리 작업이 없는 표가 있던 문제**. `cleanup` 이 위 "기록 정리" 표의 보관 기간대로 `webhook_events`(요청 ID 2일, 광고 보상 30일, 결제 웹훅·스토어 알림·환불 표시 180일)와 `login_failures`(1일)를 지운다. AdMob 보상 기록에는 사용자 ID·SSV 쿼리 전체 대신 광고 단위·보상량·시각만 남긴다([ads-analytics.md](ads-analytics.md)).
9. 해결(2026-11-26): **결제 웹훅·AdMob SSV 가 IP 요청 수 제한에 걸리고, 토큰 갱신·게스트 생성에 인증 10회 제한이 걸리던 문제**. 결제 웹훅·스토어 알림·AdMob SSV 를 `/api/v1` 전체 제한에서 빼고(`RATE_LIMIT_EXEMPT`), 게스트 시작·토큰 갱신은 새 바인딩 `RATE_LIMIT_SESSION`(60초 60회)으로 옮겼다. 새 바인딩은 다음 `wrangler deploy` 때 함께 만들어진다. 실제 호출 빈도는 운영 로그로 확인할 일로 남는다.
10. **Rate Limiting 바인딩은 느슨하다**: 2026-11-25 실측에서 한도 5회 시험 Worker 가 42회 중 3회만 막았다. 남김(외부 작업): 대시보드에서 `/api/v1/auth/` IP 기준 WAF 규칙을 추가하고 최소 TLS 를 1.2 로 올리는 것은 운영자가 Cloudflare 대시보드에서 할 일이다. 했는지 TODO: 확인 필요([SECURITY_REVIEW.md 운영 점검](../SECURITY_REVIEW.md)).
11. **AI 비용 어림의 한계**: 단가표가 코드 상수라 가격·모델이 바뀌면 손으로 고쳐야 한다. "AI 꿈풀이 n회"는 AI 가 성공한 꿈풀이 수라 규칙 기반 풀이는 빠진다. 토스 결제 금액은 추정 판매가다([toss-miniapp.md](toss-miniapp.md)). 해결(2026-11-26): 택일 상세 AI 가 `ai.kind.report` 로 섞여 세던 것은 `ai.kind.taekil` 로 나눴고, 요약의 AI 호출 줄에 종류별 수가 나온다.
12. 해결(2026-11-26): **경로 묶기가 긴 고정 이름도 `:id` 로 바꾸던 문제**. `routeOf` 가 UUID, 숫자 3개 이상이 이어진 조각, 숫자가 섞인 12자 이상 조각만 `:id` 로 바꾼다. `/api/v1/compatibility` 는 그대로 나온다.
13. 해결(2026-11-26): **푸시 발송 결과가 알림·요약에 없던 문제**. `runDailyPush` 가 결과를 `ops.pushResult` 로 하루 집계에 올리고, 다음 날 요약에 "오늘의 운세 푸시 · 대상·보냄·실패·지운 토큰·건너뜀" 줄이 나온다. 실패가 많을 때 바로 오는 알림은 없다.
