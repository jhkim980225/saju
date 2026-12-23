# 결제 연동 가이드 (PAYMENTS)

- 작성: 결제팀
- 기준일: 2026-12-14 코드 대조 (2026-10-15 스토어 서버 알림·Apple 서명 체인 검증 추가, **웹 결제는 그로블로 결정** — §1.0·§3.5)
- 현재 상태: **웹은 그로블로 운영 중**입니다(2026-12-14 기준 상품 15개 결제창 연결, 2026-12-23 에 더한 16번째 상품 `report_compat_mini` 는 연결 확인 필요, 실결제 1건 확인, 환불 시험은 아직). 토스페이먼츠·포트원은 코드만 있는 대안이고, 앱 인앱결제(§1.3)는 서버 검증까지 구현돼 있지만 앱 출시가 보류라 스토어 키가 없습니다.
- 관련 문서: [`research/03-pricing-payments-ads.md`](research/03-pricing-payments-ads.md) (마케팅팀 가격·결제 리서치)
- 원칙: **키가 없으면 해당 결제 기능은 `NOT_CONFIGURED`(HTTP 501)로 응답**합니다. 키만 넣으면 실제 결제사와 연동됩니다.

| 구분 | 코드 |
|---|---|
| 게이트웨이 인터페이스 | `apps/api/src/modules/commerce/providers/types.ts` |
| **그로블 (웹, 사용 중)** | `apps/api/src/modules/commerce/providers/groble.ts` · 테스트 `apps/api/test/groble.test.ts` |
| 토스페이먼츠 (대안) | `apps/api/src/modules/commerce/providers/toss.ts` |
| 포트원 V2 (대안) | `apps/api/src/modules/commerce/providers/portone.ts` |
| Apple / Google 인앱결제 검증 | `apps/api/src/modules/commerce/providers/iap.ts` |
| Apple JWS 서명 검증 (x5c → Apple Root CA - G3) | `apps/api/src/modules/commerce/providers/appleJws.ts` |
| 스토어 서버 알림 (App Store Server Notifications V2 / Google RTDN) | `apps/api/src/modules/commerce/providers/storeNotifications.ts` |
| 목업 (개발용) | `apps/api/src/modules/commerce/providers/mock.ts` |
| 주문·승인·지급·환불 | `apps/api/src/modules/commerce/service.ts`, `routes.ts`. 지급·회수는 `core.ts`, 질문권 원장은 `credits.ts`, 권한은 `entitlements.ts`, 결제사 웹훅은 `webhooks.ts`·`webhookEvents.ts`, 앱 인앱결제는 `storeIap.ts`, 공용 규칙은 `rules.ts` |
| 어댑터 테스트 | `apps/api/test/payments.providers.test.ts` |
| 스토어 알림·Apple 체인 검증 테스트 | `apps/api/test/store-notifications.test.ts` (가짜 인증서 체인: `test/helpers/appleChain.ts`) |

---

## 1. 결제 흐름

### 1.0 웹 — 그로블 결제창 (`PAYMENT_PROVIDER=groble`)

2026-10-15 사용자 결정으로 웹 결제는 [그로블](https://www.groble.im)을 씁니다. 사업자 등록 없이 판매할 수 있는 링크형 디지털 콘텐츠 결제이고, PG 와 달리 **승인·취소·조회 API 가 없습니다.** 결제 확정은 서명된 웹훅으로만 합니다. 앱은 지금처럼 인앱결제(§1.3)를 씁니다 — 디지털 콘텐츠는 스토어 정책상 외부 결제를 쓸 수 없습니다.

```mermaid
sequenceDiagram
    autonumber
    participant W as 웹 프론트
    participant A as API 서버
    participant G as 그로블

    W->>A: POST /api/v1/orders { productId, profileId }
    A-->>W: checkout { redirectUrl: https://groble.im/payment/<결제창>?ref=saju-<주문 ID> }
    W->>G: 같은 탭으로 이동 (주문 ID 는 pendingCheckout 에 저장)
    G-->>G: 구매자 결제 (카드·간편결제)
    G->>A: POST /api/v1/payments/webhooks/groble — payment.completed (X-Groble-Signature)
    A->>A: 서명·시각(±5분) 검증 → sellerReference=saju-<주문 ID>, content.id=연결한 결제창, pricing.finalAmount=주문 금액 확인
    A->>A: 주문 paid + 지급, merchantUid 를 providerPaymentKey 로 저장
    G-->>W: 결제창의 '이동 페이지' /payments/success?provider=groble
    W->>A: GET /api/v1/orders/:id (2초 간격, 최대 90초)
    A-->>W: status: paid → 완료 화면
```

- **상품 연결:** 그로블은 결제창마다 가격이 고정이라, 우리 상품마다 결제창을 하나씩 만들고 `GROBLE_PRODUCT_LINKS` 에 `상품ID=결제 링크` 로 적습니다. 연결 안 된 상품은 주문을 만들지 않고 501 을 돌려줍니다.
- **가격 동기화:** 웹훅의 `pricing.finalAmount` 가 우리 주문 금액과 다르면 지급하지 않습니다(주문 `failed`, 사유 `WEBHOOK_AMOUNT_MISMATCH`). 그로블에서 쿠폰·할인을 켜거나, 우리 가격(`catalog.ts`)을 바꿀 때 그로블 가격을 같은 날 바꾸지 않으면 이렇게 됩니다. 지금은 날짜에 따라 가격이 바뀌는 상품(`saleEndsAt`)이 없습니다. 자동 취소 API 가 없으니 이때는 운영자가 그로블에서 환불합니다(주문에 `merchantUid` 가 남아 있음).
- **결제창 대조:** 다른 결제창으로 결제한 알림에 이 주문의 ref 를 붙여도 `content.id` 가 다르면 지급하지 않습니다(`WEBHOOK_PRODUCT_MISMATCH`). 웹훅의 `content.id` 가 결제 링크의 ID 와 다르면, 첫 테스트 결제의 실패 사유에 찍힌 값을 `상품ID=링크|콘텐츠ID` 로 적습니다.
- **환불:** 그로블 판매자 화면에서 환불하면 `payment.refunded` 웹훅이 와서 지급분을 회수합니다(이 알림에는 ref 가 없어 `merchantUid` 로 주문을 찾음). 관리자 환불 API(`/admin/orders/:id/refund`)는 그로블 주문에 400 으로 안내만 합니다. 그로블은 알림 순서를 보장하지 않아 **환불 알림이 결제 완료 알림보다 먼저** 올 수 있습니다 — 그때는 그 `merchantUid` 를 무효(`webhook_events` 의 `groble:voided:<merchantUid>`, 인앱결제와 같은 장치)로 표시해 두고, 뒤에 온 완료 알림은 지급하지 않고 주문을 `refunded`(`failureReason=REFUNDED_BEFORE_PAID`)로 닫습니다. **부분 환불**(`refund.partialRefund`)은 자동 회수하지 않고 로그만 남깁니다 — 질문권 팩 미사용분 환불처럼 얼마를 회수할지는 운영자가 정합니다.
- **기록만 하는 알림:** `payment.cancel_requested`(구매자 취소 요청, 판매자가 그로블에서 승인·반려), 정기결제 이벤트. ref 없이 링크로 바로 산 결제·모르는 주문도 200 으로 받고 로그만 남깁니다(재전송 방지).
- **개인정보:** `webhook_events` 에는 구매자 이름·이메일·전화·설문 답·카드번호를 지운 사본만 남깁니다.
- **응답 코드:** 서명 실패 400(그로블이 재전송하지 않음), 처리 오류 5xx(최대 7회 재전송, 약 44시간). `410` 은 그로블이 엔드포인트를 꺼 버리므로 쓰지 않습니다.
- **다른 서비스와 같은 그로블 계정 쓰기:** 멤버십은 판매자 계정 단위이고, 판매자 약관 제10조는 결제창을 붙인 외부 페이지 주소를 등록·유지하라고만 정합니다(서비스 수 제한 없음). 서비스마다 `GROBLE_REF_PREFIX`(예: `saju`, `shop`)를 다르게 두면 ref 가 `saju-<주문 ID>` 가 되고, 다른 접두어의 결제 알림은 건너뜁니다(기록만). 환불 알림은 `merchantUid` 로 자기 주문이 있을 때만 회수합니다. 그래서 웹훅 주소를 서비스마다 등록하든, 한 주소로 받아 모든 서비스 서버에 그대로 넘기든 같은 코드로 동작합니다. 판매자 이름·정산·세금계산서·환불 화면은 하나로 합쳐집니다.
- **지금 운영 구성(2026-11-25):** 그로블 웹훅 주소는 스토어당 하나라 같은 그로블 계정을 쓰는 청첩장 서비스 서버가 받습니다(주소는 그로블 연동 화면에서 확인). 청첩장 서버가 자기 결제가 아닌 알림을 본문·서명 헤더 그대로 `GROBLE_FORWARD_URL`(청첩장 Worker `wedding` 의 시크릿) = `https://daldalsaju.com/api/v1/payments/webhooks/groble` 로 넘깁니다. 두 서버는 **같은 `GROBLE_WEBHOOK_SECRET`** 을 씁니다 → 그로블에서 시크릿을 재발급하면 24시간 안에 두 Worker(`wedding`, `dalbit-saju`) 모두에 새 값을 넣어야 합니다. 달달사주가 실패(4xx·5xx)하면 청첩장 서버가 그로블에 502 를 돌려줘 그로블이 다시 보냅니다. 청첩장 디스코드 알림은 청첩장 결제와 테스트 발송에만 옵니다.

### 1.1 웹 — 토스페이먼츠 결제창 v2 (`PAYMENT_PROVIDER=toss`, 대안)

```mermaid
sequenceDiagram
    autonumber
    participant U as 사용자
    participant W as 웹 프론트
    participant A as API 서버
    participant T as 토스페이먼츠

    U->>W: 상품 선택
    W->>A: POST /api/v1/orders { productId, profileId }
    A-->>W: checkout { clientKey, orderId, amount, successUrl, failUrl }
    W->>T: TossPayments(clientKey).payment({ customerKey }).requestPayment({ method:"CARD", amount, orderId, ... })
    T-->>U: 결제창 (카드·간편결제 인증)
    T->>W: successUrl?paymentKey=…&orderId=…&amount=…
    W->>A: POST /api/v1/payments/confirm { provider:"toss", orderId, amount, paymentKey }
    A->>A: 요청 금액 = 주문 금액? (아니면 주문 failed)
    A->>T: POST /v1/payments/confirm (Basic 인증, Idempotency-Key)
    T-->>A: Payment { status: DONE, totalAmount, method, approvedAt }
    A->>A: totalAmount 재대조 → 주문 paid + 지급(열람권·질문권) 한 트랜잭션
    A-->>W: { order, granted, creditsBalance }
    Note over T,A: 이후 상태 변경(취소 등)은 웹훅 → 결제 재조회로 반영
```

- 결제창에서 취소·실패하면 `failUrl`로 돌아오고, 프론트가 `POST /api/v1/payments/fail { orderId, code, message }`를 호출합니다.
- 승인 응답이 유실(타임아웃)되거나 `ALREADY_PROCESSED_PAYMENT`가 오면, 서버가 `GET /v1/payments/{paymentKey}`로 실제 상태를 조회해 **승인 완료(DONE)이고 같은 주문이면 성공으로 처리**합니다. 돈은 빠졌는데 주문만 실패로 남는 상황을 막기 위한 것입니다.
- 가상계좌는 승인 시 `WAITING_FOR_DEPOSIT`로 끝나므로 지금은 지원하지 않습니다. 이 경우 서버가 발급된 계좌를 바로 취소하고 `PAYMENT_NOT_DONE`을 돌려줍니다.
  - 프론트는 결제창을 `method: 'CARD'`(카드·간편결제 통합창)로만 열기 때문에 가상계좌가 노출되지 않습니다.
  - 결제위젯으로 바꾸면 위젯 결제수단 설정에서 가상계좌를 꺼야 합니다.

### 1.2 웹 — 포트원 V2 (`PAYMENT_PROVIDER=portone`)

```mermaid
sequenceDiagram
    autonumber
    participant W as 웹 프론트
    participant A as API 서버
    participant P as 포트원 (+ KCP/나이스)

    W->>A: POST /api/v1/orders
    A-->>W: checkout { storeId, channelKey, orderId, amount }
    W->>P: PortOne.requestPayment({ storeId, channelKey, paymentId: orderId, totalAmount: amount, currency: "CURRENCY_KRW", ... })
    P-->>W: 결제 완료 (PC: Promise 결과 / 모바일: redirectUrl?paymentId=…)
    W->>A: POST /api/v1/payments/confirm { provider:"portone", orderId, amount, paymentKey: paymentId }
    A->>P: GET /payments/{paymentId}?storeId=… (Authorization: PortOne {API_SECRET})
    P-->>A: Payment { status, amount.total, method, paidAt }
    A->>A: status=PAID · amount.total=주문 금액 · paymentId=orderId 확인
    A->>A: 주문 paid + 지급
    A-->>W: { order, granted, creditsBalance }
```

- **프론트 규칙: `paymentId`를 주문 ID(`checkout.orderId`)와 같게 보냅니다.** 다른 값을 쓰려면 `customData: JSON.stringify({ orderId })`를 함께 넣어야 합니다. 이 규칙이 없으면 같은 금액의 다른 주문 결제건을 재사용해 상품을 받는 공격이 가능하므로, 서버는 일치하지 않으면 `ORDER_MISMATCH`로 거절합니다.
- 포트원은 결제사가 금액을 대조해 주지 않습니다. 그래서 `amount.total`이 주문 금액과 다르면 서버가 **즉시 결제를 취소**하고 `AMOUNT_MISMATCH`를 돌려줍니다.

### 1.3 앱 — StoreKit 2 / Play Billing

```mermaid
sequenceDiagram
    autonumber
    participant App as 앱 (iOS / Android)
    participant S as 스토어 (App Store / Google Play)
    participant A as API 서버

    App->>S: 구매 (StoreKit 2 product.purchase() / BillingClient.launchBillingFlow)
    S-->>App: iOS: Transaction(transactionId) / Android: Purchase(purchaseToken)
    App->>A: POST /api/v1/payments/iap/verify { platform, productId, receipt, profileId }
    alt iOS
        A->>S: GET /inApps/v1/transactions/{transactionId} (ES256 JWT) — 운영 404면 샌드박스 재시도
        S-->>A: signedTransactionInfo (JWS)
        A->>A: x5c 체인(Apple Root CA - G3)·ES256 서명 검증 → bundleId · environment · productId 대조, 환불(revocationDate) 여부 확인
    else Android
        A->>S: OAuth2 토큰 발급 (서비스 계정 RS256 JWT, 메모리 캐시)
        A->>S: GET purchases/products/{productId}/tokens/{token}
        S-->>A: ProductPurchase { purchaseState, orderId, purchaseTimeMillis }
        A->>A: purchaseState = 0 확인
    end
    A->>A: 주문 생성(provider iap_apple|iap_google, 거래 ID로 멱등) + 지급
    A-->>App: { order, granted, creditsBalance }
    App->>S: iOS: transaction.finish() / Android: consumeAsync()
```

- iOS `receipt`에는 StoreKit 2 `transactionId`(숫자 문자열)를 보냅니다. `jwsRepresentation`(signedTransaction)을 보내도 됩니다. 이때 서버는 그 안의 transactionId만 꺼내고(클라이언트 JWS 내용은 믿지 않음), 내용은 App Store Server API로 다시 받아 **서명 체인까지** 검증합니다.
- API 응답 JWS 의 `environment`는 응답한 엔드포인트(운영/샌드박스)와 같아야 합니다(`ENVIRONMENT_MISMATCH`). 조회할 환경은 `APPLE_IAP_ENVIRONMENTS`로 정합니다.
- 스토어에서 환불·취소되면 서버 알림(5.1)으로 지급분을 회수합니다. 앱이 검증하기 **전에** 환불된 구매는 표시해 두었다가 나중에 검증 요청이 와도 `402 { details.code: "REVOKED" }`로 거절합니다.
- Android `receipt`에는 `purchaseToken`을 보냅니다.
- **앱은 서버 검증이 성공한 뒤에만 `finish()` / `consumeAsync()`를 호출**해야 합니다. Google은 구매 후 3일 안에 확인(acknowledge 또는 consume)하지 않으면 **자동 환불**합니다.
- 같은 거래 ID로 다시 요청하면 지급 없이 기존 주문을 돌려줍니다. 다른 계정이 같은 거래를 쓰면 409로 막습니다.

### 1.4 프론트엔드 연동 (`apps/web`)

| 파일 | 역할 |
|---|---|
| `src/lib/payments/index.ts` | `startCheckout()` — 앱이면 인앱결제, 웹이면 주문 생성 → `pendingCheckout` 저장(localStorage) → provider별 결제창 호출. 그로블은 `checkout.redirectUrl` 로 같은 탭 이동, 409 `PAYMENT_IN_PROGRESS` 면 `/payments/success?resume=1` 로 보냄 |
| `src/lib/payments/providers.ts` | `openToss(c)` / `openPortOne(c)` — SDK 스크립트를 1회만 동적 로드하고 결제창을 연다 |
| `src/pages/PaymentResultPages.tsx` | `/payments/success`: 그로블은 `GET /api/v1/orders/:id` 를 2초 간격·최대 90초 조회, 그 밖은 쿼리 → `POST /api/v1/payments/confirm`. `/payments/fail`: `POST /api/v1/payments/fail` |
| `src/lib/payments/__tests__/` | `providers.test.ts`(스크립트 1회 로드, 파라미터 매핑, 포트원 리다이렉트, jsdom·가짜 SDK), `startCheckout.test.ts`, `iap.test.ts` |

**SDK 로드**

- 토스: `https://js.tosspayments.com/v2/standard`
- 포트원: `https://cdn.portone.io/v2/browser-sdk.js`
- `<script>`를 한 번만 붙이고, 동시에 호출해도 같은 로딩 Promise를 함께 씁니다.
- 로드 실패(네트워크, 광고 차단)나 15초 타임아웃이면 "결제 모듈을 불러오지 못했어요…" 오류를 던집니다. 다음 호출에서 다시 로드를 시도합니다.

**토스 (결제창, 리다이렉트 방식)**

- 클라이언트 키: 서버가 준 `checkout.clientKey`를 쓰고, 없으면 `VITE_TOSS_CLIENT_KEY`를 씁니다. 둘 다 없으면 한국어 오류를 던집니다.
- 호출: `TossPayments(clientKey).payment({ customerKey }).requestPayment(...)`
  - 인자: `{ method: 'CARD', amount: { currency: 'KRW', value }, orderId, orderName, successUrl, failUrl, customerEmail, customerName, card: { flowMode: 'DEFAULT' } }`
- 성공하면 토스가 `successUrl?paymentKey=…&orderId=…&amount=…`로, 실패·취소하면 `failUrl?code=…&message=…&orderId=…`로 보냅니다.
- 결제위젯(UI) 방식으로 바꾸는 방법은 `providers.ts` 주석에 적어 두었습니다. 결제 화면에 컨테이너 2개가 필요하고, 키도 위젯 키 쌍으로 바꿔야 합니다(4장).

**포트원 V2**

- 호출: `PortOne.requestPayment({ storeId, channelKey, paymentId: orderId, orderName, totalAmount, currency: 'CURRENCY_KRW', payMethod: 'CARD', redirectUrl: successUrl, customer })`
  - **`paymentId`는 반드시 주문 ID와 같아야 합니다**(서버 검증).
- 모바일: `redirectUrl?paymentId=…`(실패 시 `&code=…&message=…`)로 돌아옵니다. 결과 페이지는 `code`가 있으면 실패 페이지로 넘깁니다. `orderId`·`amount`·`provider`는 `pendingCheckout`에서 채웁니다.
- PC: 결과가 Promise로 옵니다.
  - `code`가 있으면 `failUrl?orderId=&code=&message=`로 이동합니다.
  - 없으면 `successUrl?paymentId=&orderId=&amount=&provider=portone`으로 이동합니다(`window.location.assign`).
  - amount와 provider를 같이 넘기므로 저장소가 없어도 승인할 수 있습니다. 금액은 서버가 다시 검증합니다.

**결과 페이지 쿼리 처리** (`PaymentSuccessPage`)

| 값 | 우선순위 |
|---|---|
| orderId | `orderId` → `paymentId` → `pendingCheckout.orderId` |
| paymentKey | `paymentKey`(토스) → `paymentId`(포트원) |
| provider | `provider` → `pendingCheckout.provider` → `paymentKey`가 있으면 toss, 없으면 portone |
| amount | `amount` → `pendingCheckout.amount` (서버가 주문 금액과 다시 대조) |

**인앱 브라우저 주의**

- 카카오톡, 인스타그램 등 인앱 브라우저에서는 앱카드·간편결제 앱 전환이 막힐 수 있습니다.
- 결제 후 다른 브라우저로 돌아가 `pendingCheckout`을 못 찾는 경우도 있습니다.
- 문제가 잦으면 결제 전에 외부 브라우저로 열도록 안내합니다(카카오톡: `kakaotalk://web/openExternal?url=…`).
- Capacitor 앱에서는 이 경로 대신 인앱결제(1.3)를 씁니다.

---

## 2. 서버 검증 규칙 요약

| 항목 | 토스페이먼츠 | 포트원 V2 | Apple | Google |
|---|---|---|---|---|
| 승인/검증 API | `POST /v1/payments/confirm` | `GET /payments/{paymentId}` | `GET /inApps/v1/transactions/{id}` | `GET …/purchases/products/{productId}/tokens/{token}` |
| 인증 | `Basic base64("{TOSS_SECRET_KEY}:")` | `PortOne {PORTONE_API_SECRET}` | ES256 JWT (kid, iss, aud=`appstoreconnect-v1`, bid, 30분) | OAuth2 JWT bearer (RS256) → Bearer 토큰 |
| 금액·상품 검증 | 토스가 orderId·amount 대조 + 서비스가 totalAmount 재대조 | status=PAID, amount.total, paymentId=orderId | x5c 체인·서명, bundleId, environment, productId, revocationDate | purchaseState=0, productId |
| 거래 ID | paymentKey | paymentId | transactionId | orderId (테스트 구매는 `TEST-{토큰 해시}`) |
| 취소 | `POST /v1/payments/{paymentKey}/cancel` + Idempotency-Key | `POST /payments/{paymentId}/cancel` | 스토어에서 처리 → Server Notifications V2 로 회수 | 스토어에서 처리 → RTDN 으로 회수 |
| 타임아웃 | 10초 (`AbortSignal.timeout`) | 10초 | 10초 | 10초 |

- 결제사 오류는 `GatewayError(message, code)`로 바뀌고, 서비스가 `402 PAYMENT_FAILED { details.code }`로 응답합니다. 토스는 `{ code, message }`를, 포트원은 `{ type, message }`를 그대로 씁니다.
- 통신 실패와 타임아웃은 `NETWORK_ERROR`("결제사와 통신에 실패했어요…")입니다.
- 이미 취소된 결제를 다시 취소하는 경우(`ALREADY_CANCELED_PAYMENT`, `PAYMENT_ALREADY_CANCELLED`)는 성공으로 봅니다. 그래서 환불 재시도가 안전합니다.

### 2.1 중복 알림·중복 결제 (멱등성)

그로블은 같은 ref 로 두 번 결제하는 것을 막지 않습니다(문서: sellerReference 는 멱등 키가 아님). 결제·환불 API 도 없어서 **결제창으로 보내기 전에** 우리 쪽에서 막습니다.

**결제 전 차단** (`createOrder`, `test/duplicate-payment.test.ts`)

| 경우 | 처리 |
|---|---|
| 같은 상품·같은 대상(프로필·리딩)의 미결 주문이 30분(`CHECKOUT_RESUME_WINDOW_MS`) 안에 있음 | 새 주문을 만들지 않고 409 `PAYMENT_IN_PROGRESS { orderId, amount, productId }`. 웹은 그 주문의 결제 확인 화면(`/payments/success?resume=1`)으로 보내 결제 확인을 기다리고, 사용자가 "결제하지 않았어요, 결제창 다시 열기"를 누르면 `resumeOrderId` 로 **같은 주문·같은 ref** 의 결제창을 다시 연다 |
| 두 탭에서 동시에 주문 | 주문을 넣은 뒤 다시 확인해 먼저 만든 하나만 남기고 나머지는 `canceled(DUPLICATE_CHECKOUT)` + 409 |
| 이미 가진 리포트·풀이를 같은 대상으로 다시 주문 | 409 `ALREADY_OWNED` (리포트에 덤으로 딸린 질문권은 따지지 않음. 질문권 팩·1회권이 든 묶음은 해당 없음) |
| 이어서 결제하려는 주문이 그사이 결제 확인됨 | 409 `ALREADY_PAID` → 화면이 완료로 바뀐다 |

**그래도 생긴 중복 결제** (브라우저 뒤로 가기로 그로블 결제창에 돌아가 다시 결제하는 경우 등, 우리가 막을 수 없는 경우)

| 경우 | 처리 |
|---|---|
| 질문권 팩을 같은 ref 로 한 번 더 결제 | 환불 대신 그 결제를 **새 주문으로 지급**(`metadata.repeatOf` = 원주문). 새 주문에 결제 키를 먼저 붙여(유니크) 같은 알림이 여러 번 와도 1회. 그 결제를 환불하면 새 주문만 회수 |
| 리포트 등 그 밖의 상품을 같은 ref 로 한 번 더 결제 | 지급하지 않고 `DUPLICATE_PAYMENT` 기록 + **운영 알림**(`OPS_ALERT_WEBHOOK_URL`) → 운영자가 그로블 판매자 화면에서 환불 |
| 같은 리포트를 서로 다른 두 주문으로 각각 결제 | 두 번째 주문은 `failed(ALREADY_OWNED)` + 기록 + 운영 알림 |
| 금액·결제창 불일치, 계정당 한도 초과 | 지급하지 않고 운영 알림 |

운영 알림에는 주문 ID·결제 키·금액만 넣고 이메일·연락처는 넣지 않습니다.

**알림 중복** (`test/idempotency.test.ts`, 진짜 D1 은 `TEST_D1=1`)

| 경우 | 처리 |
|---|---|
| 같은 웹훅이 여러 번(같은 이벤트 ID, 동시 포함) | `webhook_events` 기록 + 지급 묶음의 "주문이 아직 pending/failed" 확인으로 지급·원장은 1회 |
| 같은 결제의 웹훅이 이벤트 ID 만 다르게 재발송 | 위와 같음(주문 상태로 판정) |
| 환불 웹훅이 여러 번 | `revokeOrder` 가 paid 주문일 때만 바꿔 회수는 1회 |
| 결제 완료와 환불 웹훅이 동시에 | 지급 묶음이 실행 시점에 `<provider>:voided:<결제 키>` 가 없어야 실행되고, 환불 쪽은 표시를 남긴 뒤 그사이 지급됐으면 회수한다. 어느 순서로 겹쳐도 최종 결과는 `refunded`, 지급 없음 |
| 이미 지급된 주문에 다른 결제 키의 결제 완료 | 위 "그래도 생긴 중복 결제" 표. 기록은 `webhook_events` 의 `groble:duplicate:<merchantUid>`(`eventType=DUPLICATE_PAYMENT`, payload 에 주문 ID·금액·사유) |
| 지급된 주문에 금액이 다른 알림 | 주문을 실패로 덮어쓰지 않는다(위 중복 결제와 같게 처리) |

중복 결제 확인 쿼리: `npx wrangler d1 execute DB --remote --command "select id, payload, created_at from webhook_events where event_type = 'DUPLICATE_PAYMENT'"`

---

## 3. 가입·심사 체크리스트

### 3.0 공통 선행 조건 (PG 심사 공통)

- [ ] 사업자등록과 **통신판매업 신고**
- [ ] 사이트 하단 사업자 정보 표기: 상호, 대표자, 사업자등록번호, 통신판매업 신고번호, 주소, 연락처
- [ ] 이용약관, 개인정보처리방침, **환불 정책**
  - 디지털 콘텐츠 청약철회 제한 고지: "생성이 시작되면 원칙적으로 환불 불가, 장애 시 7일 이내 예외"
- [ ] 미성년자 결제 조항(법정대리인 동의·취소)
- [ ] 심사자가 볼 수 있는 상품·가격·결제 화면(테스트 키로 동작하는 상태)
- [ ] **업종과 상품 표기 방식**
  - 업종은 **'디지털 콘텐츠(리포트) 판매'**로 신청합니다. '상담·컨설팅'으로 신청하지 않습니다. 토스페이먼츠는 컨설팅 업종을 국가 자격증 보유 사업자로 한정합니다.
  - 질문권은 **'포인트 충전'이 아니라 "AI 상담 N회 이용권(서비스 이용료)"**으로 적습니다. 포인트 충전형은 KCP·스마트로·KPN·네이버페이에서 입점할 수 없고, 다른 곳도 충전 한도와 인증 강화가 붙습니다.

### 3.1 토스페이먼츠 (1순위)

- [ ] 토스페이먼츠 가입 → 상점 생성 → 전자결제 계약 신청(업종: 디지털 콘텐츠)
- [ ] 사주·운세 업종은 **심사를 거치면 입점 가능**합니다(포트원 헬프센터 기준). 반려되면 3.2(포트원 + KCP/나이스)로 전환합니다.
- [ ] 비용: 가입비 220,000원(최초 1회), 연관리비 110,000원, 카드 3.4%(일반 등급, VAT 별도), 계좌이체 2.0%(최저 200원)
- [ ] 결제 수단: 카드, 계좌이체, 간편결제(토스페이·카카오페이 등은 별도 계약)
  - **가상계좌는 끕니다**(현재 미지원).
  - 990원 미니 리포트는 카드·간편결제만 허용합니다(계좌이체 최저 수수료 200원).
- [ ] 연동 키를 발급받습니다. **현재 프론트는 결제창 방식이라 "API 개별 연동 키"**(`test_ck_`/`test_sk_`, 운영 `live_ck_`/`live_sk_`)가 필요합니다.
  - 결제위젯 연동 키(`gck`/`gsk`)는 결제위젯(UI) 방식 전용입니다.
  - 클라이언트 키와 시크릿 키는 **같은 종류의 쌍**이어야 합니다.
- [ ] 웹훅 등록(5장)
- [ ] (2차) 자동결제(빌링): 리스크 검토와 추가 계약이 필요하고 별도 MID를 받습니다. 정기 구독형만 허용됩니다.

### 3.2 포트원 V2 + NHN KCP 또는 나이스페이 (2순위)

- [ ] 포트원 관리자 콘솔 가입 → 상점 ID 확인
- [ ] PG 계약: **NHN KCP 또는 나이스페이**(선택: 카카오페이 채널). 포트원 경유 가입비 면제 패키지도 비교합니다.
- [ ] **사주·운세 입점 불가 PG: KG이니시스, 키움페이(다우데이타), 엑심베이, 네이버페이**. 채널로 추가하지 않습니다.
- [ ] KCP는 포인트 충전형이 불가하므로 질문권을 '이용권'으로 설계하고 설명합니다.
- [ ] 채널 키 발급(테스트 채널 → 실연동 채널)
- [ ] V2 API Secret 발급
- [ ] 웹훅 등록(V2, 2024-04-25 버전)과 웹훅 시크릿 확인(5장)

### 3.3 Apple App Store (iOS IAP)

- [ ] Apple Developer Program 가입, **유료 앱 계약(Paid Applications Agreement)**, 세금·은행 정보 입력. 계약이 없으면 IAP 상품이 조회되지 않습니다.
- [ ] **Small Business Program 가입**(연 수익 100만 달러 이하, 수수료 15%)
- [ ] IAP 상품 등록
  - 리포트·타로·택일·질문권 모두 **소모성**으로 등록합니다. 구독 상품은 없습니다.
  - 상품 ID는 `catalog.ts`의 `iosProductId`(예: `com.daldalsaju.report.mini`)와 같아야 합니다. 앱 번들 ID(`com.daldalsaju.app`)를 앞에 붙이는 형식이 아닙니다.
- [ ] IAP로 산 크레딧은 만료될 수 없습니다(3.1.1). 그래서 질문권은 유효기간이 없습니다.
- [ ] **가이드라인 4.3(b)**: 운세 앱은 '스팸 카테고리'입니다. 네이티브 기능(푸시, 위젯, 오프라인 만세력)을 넣고 심사 노트에 차별점을 적습니다. 웹뷰로 감싸기만 하면 안 됩니다.
- [ ] 한국 스토어에서는 앱 안에서 웹 결제로 안내하는 문구나 링크를 넣지 않습니다.
- [ ] App Store Server API 키 발급: App Store Connect → 사용자 및 액세스 → 통합 → 앱 내 구입 → Issuer ID, Key ID, `.p8` 파일(**한 번만 다운로드 가능**)
- [ ] **App Store Server Notifications V2 URL 등록** — 환불 회수용 (서버는 구현 완료, 5.1)
  - App Store Connect → 앱 → 앱 정보 → **App Store 서버 알림**
  - **프로덕션 서버 URL**과 **샌드박스 서버 URL** 모두 `https://{API 도메인}/api/v1/payments/iap/notifications/apple`, 버전은 **버전 2**
  - 스테이징 서버가 따로 있으면 샌드박스 URL 만 스테이징으로 두고, 스테이징은 `APPLE_IAP_ENVIRONMENTS=Sandbox`
  - 등록 후 테스트 알림: App Store Server API `POST /inApps/v1/notifications/test`(인앱 구매 키로 서명한 JWT) → 서버 로그에 `스토어 알림 처리 { type: "TEST" }`
  - (선택) 방화벽으로 막을 경우 Apple 알림 발신 대역 `17.0.0.0/8` 허용

### 3.4 Google Play (Android IAP)

- [ ] Play Console 결제 프로필(판매자 계정) 등록, 수수료 15%
- [ ] 인앱 상품 등록. 상품 ID는 우리 상품 ID(예: `report_saju_mini`) 그대로 쓰며 `catalog.ts`의 `androidProductId`와 같아야 합니다.
- [ ] Google Cloud 프로젝트에서 **Google Play Android Developer API**를 켭니다 → 서비스 계정을 만들고 JSON 키를 발급합니다.
- [ ] Play Console → 사용자 및 권한 → 서비스 계정 이메일 초대. 권한: **재무 데이터 보기**, **주문 및 구독 관리**
  - 권한이 반영되기까지 시간이 걸릴 수 있습니다(수 시간~하루). 그동안은 401/403이 납니다.
- [ ] 라이선스 테스터 등록(테스트 구매용)
- [ ] **실시간 개발자 알림(RTDN) 연결** — 환불·지불 거절 회수용 (서버는 구현 완료, 5.1)
  1. Google Cloud(서비스 계정과 같은 프로젝트 권장) → Pub/Sub → **토픽** 생성(예: `play-rtdn`)
  2. 토픽 권한에 `google-play-developer-notifications@system.gserviceaccount.com` 을 **Pub/Sub 게시자**로 추가
  3. 푸시 인증용 **서비스 계정** 생성(예: `rtdn-push@{프로젝트}.iam.gserviceaccount.com`, 역할 없음 — 토큰 발급용 신원)
     - 2021-04-08 이전에 만든 프로젝트면 Pub/Sub 서비스 에이전트 `service-{프로젝트 번호}@gcp-sa-pubsub.iam.gserviceaccount.com` 에 이 계정의 **서비스 계정 토큰 생성자** 역할을 줍니다.
     - 구독을 만드는 사람에게는 이 계정의 **서비스 계정 사용자**(`iam.serviceAccounts.actAs`) 권한이 필요합니다.
  4. 토픽에 **구독** 생성: 전송 유형 **푸시**, 엔드포인트 `https://{API 도메인}/api/v1/payments/iap/notifications/google`, **인증 사용** 체크 → 3번 서비스 계정 선택, 대상(audience)은 비워 두면 엔드포인트 URL 이 됩니다. 확인 기한 10초(기본), 메시지 보관 7일(기본, 최대 31일), 재시도 정책 **지수 백오프** 권장
  5. 서버 env: `GOOGLE_PLAY_RTDN_AUDIENCE`(4번 대상 — 비워 뒀다면 엔드포인트 URL 그대로), `GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT`(3번 이메일)
  6. Play Console → 수익 창출 설정(Monetization setup) → **실시간 개발자 알림**: 토픽 이름 `projects/{프로젝트 ID}/topics/play-rtdn`, 알림 내용은 **구독, 무효화된 구매, 모든 일회성 제품** → 저장 → **테스트 알림 보내기** → 서버 로그에 `스토어 알림 처리 { type: "TEST" }`
- [ ] 인앱 상품의 **다수량 구매(multi-quantity)는 켜지 않습니다.** 무효화 알림의 수량 일부 환불(`refundType=2`)도 주문 전체를 회수하기 때문입니다.
- [ ] 한국 대체결제(11%)는 이득이 없으므로 MVP에서는 쓰지 않습니다(리서치 2.7).

---

### 3.5 그로블 (웹 결제, 사용 중)

사업자 등록이 없어도 판매할 수 있습니다(그로블 공지 기준). 수수료는 문서마다 두 수치가 있습니다: PRD 는 'Pro 기본형 총 약 8.7%, 구독형 약 4.8% + 구독료(VAT 포함)'(출처 기록 없음), 외부 가이드는 일반결제 4.4% + VAT(= 4.84%)로 PRD 의 구독형 4.8% 와 같은 수준입니다. 그로블 공식 페이지에는 숫자가 없으므로 실제 값은 판매자 약관에서 확인해야 합니다.

현재 상태(2026-12-14): 결제창 15개를 만들어 `GROBLE_PRODUCT_LINKS` 에 모두 연결했고(2026-12-23 에 더한 16번째 상품 `report_compat_mini` 는 그 뒤에 생긴 상품이라 연결 확인 필요), 웹훅은 §1.0 「지금 운영 구성」처럼 받으며, 실결제 1건이 지급까지 확인됐습니다. 그로블에서 환불해 회수되는지(`payment.refunded`)는 아직 시험하지 않았습니다.

- [ ] 그로블 가입 → **판매자 정보 인증**(정산 받으려면 필요. 가입은 했고, 인증 완료 여부는 이 문서에서 확인하지 못함)
- [x] 우리 상품마다 **결제창** 만들기(내 스토어 → 결제창). 가격은 `catalog.ts` 판매가와 똑같이, **쿠폰·할인은 쓰지 않음**(금액이 다르면 지급하지 않음)
  - 결제창 설정 3단계: **진입 페이지**와 **이동 페이지** 모두 `{웹 도메인}/payments/success?provider=groble` (돌아온 화면이 주문 상태를 조회하며 기다림)
  - 각 결제창 링크를 `GROBLE_PRODUCT_LINKS` 에 `상품ID=링크` 로 적기. 타로·택일 같은 결과 열람 상품도 각각 하나씩
  - 결제창 16개(`catalog.ts` 기준, 이름은 카탈로그 상품명, 가격은 VAT 포함 판매가). 2026-12-14 까지 15개를 연결했습니다. 2026-12-23 에 더한 `report_compat_mini`(990원)는 결제창을 새로 만들고 `GROBLE_PRODUCT_LINKS` 에 `report_compat_mini=<링크>` 를 더해야 하며, 그 전에는 운영에서 이 상품 주문이 501 입니다(연결 여부 확인 필요):

    | 상품 ID | 상품명 | 가격 |
    |---|---|---:|
    | `report_saju_mini` | 사주 미니 리포트(2026-12-23 에 '첫 사주 미니 리포트'에서 이름을 바꿈) | 990원 |
    | `report_saju_lifetime` | 평생 사주분석서 | 9,900원 |
    | `report_newyear_2027` | 2027 신년운세 | 5,900원 (기한 없음) |
    | `report_compat` | 사주 궁합 리포트 | 5,900원 |
    | `report_compat_mini` | 관계별 미니 궁합 | 990원 |
    | `report_love` | 연애·결혼운 리포트 | 4,900원 |
    | `report_career_wealth` | 재물·직업운 리포트 | 4,900원 |
    | `bundle_newyear_2027` | 2027 신년 패키지 | 16,900원 |
    | `chat_pack_10` / `chat_pack_30` | AI 상담 질문권 10회 / 30회 | 3,900원 / 9,900원 |
    | `tarot_question_3` / `tarot_choice_3` | 질문 타로 3장 깊은 풀이 / 양자택일 타로 3장 깊은 풀이 | 각 990원 |
    | `tarot_love_5` / `tarot_compat_5` | 연애 속마음·재회 타로 5장 / 궁합 타로 5장 깊은 풀이 | 각 2,900원 |
    | `tarot_celtic_10` | 켈틱 크로스 10장 깊은 풀이 | 4,900원 |
    | `report_taekil` | 택일 상세 풀이 | 990원 |
- [x] 내 스토어 → **연동** → 웹훅: URL `https://{API 도메인}/api/v1/payments/webhooks/groble`, 이벤트 `payment.completed`·`payment.refunded`·`payment.cancel_requested` 선택 → 발급된 시크릿을 `GROBLE_WEBHOOK_SECRET` 에(한 번만 보여 줌). 운영은 청첩장 서버가 받아 넘겨 줌(§1.0)
- [ ] 연동 화면의 **테스트 발송** → 서버가 200(ref 없는 테스트는 기록만)
- [ ] **실결제 1건**(가장 싼 상품) → 웹 화면이 완료로 바뀌는지, 주문에 `merchantUid` 가 저장됐는지 확인 → 그로블에서 환불 → 주문 `refunded`·권한 회수 확인 (결제·지급까지는 확인, 환불 단계는 아직)
  - 이때 주문이 `failed` 이고 사유가 `WEBHOOK_PRODUCT_MISMATCH: <값> != <링크 ID>` 면, 웹훅의 `content.id` 가 링크 ID 와 다른 것 → `상품ID=링크|<값>` 으로 고침
- [ ] 우리 가격(`catalog.ts`)을 바꾸는 날 그로블 결제창 가격도 함께 바꾸기(지금은 날짜에 따라 가격이 바뀌는 상품이 없다)
- [ ] 환불 규정: 그로블은 구매 후 7일 안에 구매자가 취소를 요청하고 판매자가 승인·반려합니다. 우리 환불 정책(§7)과 같은 기준으로 처리합니다

---

## 4. 환경 변수

| 변수 | 용도 | 공개/비밀 | 발급처 | 형식·메모 |
|---|---|---|---|---|
| `PAYMENT_PROVIDER` | 웹 결제 게이트웨이 선택 | 서버 설정 | — | `mock`(기본) / `groble`(사용 중, `wrangler.jsonc` vars) / `toss` / `portone`. 운영에서 `mock`은 기동 실패 |
| `GROBLE_WEBHOOK_SECRET` | 그로블 웹훅 서명 검증(HMAC-SHA256) | **비밀** | 그로블 → 내 스토어 → **연동** → 웹훅 등록 시 발급(**한 번만 보여 줌**) | 재발급 뒤 24시간은 이전 서명도 함께 와서 교체 중에도 끊기지 않음 |
| `GROBLE_REF_PREFIX` | (선택) 다른 서비스와 그로블 계정을 같이 쓸 때 이 서비스의 ref 접두어 | 서버 설정 | 직접 정함 | 영숫자 1~16자. 서비스마다 다르게. 운영은 `saju`(`wrangler.jsonc` vars) |
| `GROBLE_PRODUCT_LINKS` | 우리 상품 ID → 그로블 결제창 링크 | 서버 설정 | 그로블 → 결제창 만들기 → 링크 복사 | `상품ID=https://groble.im/payment/<ID>` 를 콤마로. 웹훅 `content.id` 가 다르면 링크 뒤에 `\|콘텐츠ID` |
| `TOSS_CLIENT_KEY` | 결제창 초기화(주문 생성 응답으로 프론트에 전달) | 공개 | 토스페이먼츠 개발자센터 → API 키 → **API 개별 연동 키** | `test_ck_…` / `live_ck_…` (위젯 방식이면 `gck`) |
| `TOSS_SECRET_KEY` | 승인·취소·조회 | **비밀** | 같은 곳 | `test_sk_…` / `live_sk_…` (클라이언트 키와 같은 쌍) |
| `VITE_TOSS_CLIENT_KEY` | (웹, 선택) 서버가 clientKey를 주지 않을 때 쓰는 대체값 | 공개 | 위와 같음 | `apps/web/.env` |
| `TOSS_WEBHOOK_SECRET` | (사용 안 함) | — | — | 결제 상태 웹훅에는 서명이 없어 재조회로 검증 |
| `PORTONE_STORE_ID` | 상점 ID | 공개 | 포트원 콘솔 → 연동 정보 | `store-…` |
| `PORTONE_CHANNEL_KEY` | PG 채널(KCP, 나이스 등) | 공개 | 포트원 콘솔 → 결제 연동 → 채널 관리 | `channel-key-…` |
| `PORTONE_API_SECRET` | 결제 조회·취소 | **비밀** | 포트원 콘솔 → 연동 정보 → V2 API Secret | |
| `PORTONE_WEBHOOK_SECRET` | 웹훅 서명 검증(없으면 웹훅을 모두 거부) | **비밀** | 포트원 콘솔 → 웹훅 설정 | `whsec_…` (접두사가 없어도 동작) |
| `APPLE_IAP_ISSUER_ID` | App Store Server API 발급자 | 비밀 | App Store Connect → 사용자 및 액세스 → 통합 → 앱 내 구입 | UUID |
| `APPLE_IAP_KEY_ID` | API 키 ID (JWT `kid`) | 비밀 | 같은 곳 | 10자 영숫자 |
| `APPLE_IAP_PRIVATE_KEY` | `.p8` 서명 키 (ES256) | **비밀** | 같은 곳(1회 다운로드) | PKCS#8 PEM. 줄바꿈은 `\n` 이스케이프로 넣어도 됨 |
| `APPLE_BUNDLE_ID` | 번들 ID (JWT `bid`, 거래·알림 bundleId 대조) | 서버 설정 | Xcode / App Store Connect | `com.daldalsaju.app` |
| `APPLE_IAP_ENVIRONMENTS` | 받아들일 App Store 거래·알림 환경 | 서버 설정 | — | `Production,Sandbox`(기본). 스테이징은 `Sandbox`. 그 밖의 값은 기동 실패 |
| `GOOGLE_PLAY_PACKAGE_NAME` | 패키지명 (RTDN `packageName` 대조) | 서버 설정 | Play Console | `com.daldalsaju.app` |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Play Developer API 서비스 계정 | **비밀** | Google Cloud Console → IAM → 서비스 계정 → 키 | JSON 전체를 한 줄 문자열로 |
| `GOOGLE_PLAY_RTDN_AUDIENCE` | RTDN 푸시 OIDC 토큰의 `aud` | 서버 설정 | Pub/Sub 푸시 구독 → 인증 → 대상 | 비워 뒀다면 푸시 엔드포인트 URL |
| `GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT` | RTDN 푸시 OIDC 토큰의 `email` | 서버 설정 | Pub/Sub 푸시 구독 → 인증 → 서비스 계정 | `rtdn-push@{프로젝트}.iam.gserviceaccount.com` |

기능이 켜지는 조건(`config.features.*`):

- `groble`: WEBHOOK_SECRET과 PRODUCT_LINKS가 모두 있을 때(링크 형식이 틀리면 기동 실패)
- `toss`: CLIENT_KEY와 SECRET_KEY가 모두 있을 때
- `portone`: STORE_ID, CHANNEL_KEY, API_SECRET이 모두 있을 때
- `appleIap`: 4개 키가 모두 있을 때. **App Store Server Notifications V2 수신도 이 조건**을 따릅니다(알림 처리 자체는 bundleId 와 내장 루트 인증서만 씀).
- `googleIap`: 2개 키가 모두 있을 때
- `googleRtdn`: `googleIap` + `GOOGLE_PLAY_RTDN_AUDIENCE` + `GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT`

조건이 안 맞으면 알림 엔드포인트도 `501 NOT_CONFIGURED`(필요한 env 목록은 `details.envKeys`)를 돌려줍니다. 스토어는 2xx 가 아니면 재전송하므로, 키를 넣은 뒤 밀린 알림이 들어옵니다(Apple 최대 약 3일, Pub/Sub 은 메시지 보관 기간).

`apps/api/.env` 예시:

```dotenv
PAYMENT_PROVIDER=toss
TOSS_CLIENT_KEY=test_ck_xxxxxxxxxxxxxxxx
TOSS_SECRET_KEY=test_sk_xxxxxxxxxxxxxxxx

# PEM 은 한 줄로: 줄바꿈을 \n 으로
APPLE_IAP_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIGTAgEAMBMG...\n-----END PRIVATE KEY-----"

# JSON 은 작은따옴표로 감싸 그대로 넣는다 (private_key 안의 \n 은 JSON 이스케이프 그대로)
GOOGLE_PLAY_SERVICE_ACCOUNT_JSON='{"type":"service_account","client_email":"…@….iam.gserviceaccount.com","private_key":"-----BEGIN PRIVATE KEY-----\n…\n-----END PRIVATE KEY-----\n","private_key_id":"…"}'
```

---

## 5. 웹훅

| 결제사 | URL | 등록 위치 | 구독할 이벤트 | 검증 방식 |
|---|---|---|---|---|
| 그로블 (사용 중) | `https://{API 도메인}/api/v1/payments/webhooks/groble` | 내 스토어 → 연동 → 웹훅 (§3.5) | `payment.completed`, `payment.refunded`, `payment.cancel_requested` | `X-Groble-Signature` = HEX(HMAC-SHA256(시크릿, `{X-Groble-Timestamp}.{원문}`)), 시각 허용 오차 ±5분. 재발급 뒤 24시간은 `X-Groble-Signature-Previous` 도 인정. 조회 API 가 없어 재조회하지 않고 본문 금액·결제창을 주문과 대조(§1.0) |
| 토스페이먼츠 | `https://{API 도메인}/api/v1/payments/webhooks/toss` | 개발자센터 → 웹훅 | `PAYMENT_STATUS_CHANGED` (가상계좌를 켜면 `DEPOSIT_CALLBACK`도) | 서명 없음 → 본문의 paymentKey/orderId로 **결제 조회 API를 재조회**해 상태 결정. DEPOSIT_CALLBACK은 `secret`도 대조 |
| 포트원 V2 | `https://{API 도메인}/api/v1/payments/webhooks/portone` | 포트원 콘솔 → 웹훅 (V2, 버전 2024-04-25) | `Transaction.*` | **Standard Webhooks 서명**(`webhook-id`/`webhook-timestamp`/`webhook-signature`, HMAC-SHA256, 허용 오차 ±5분) 검증 후 결제 재조회 |

처리 규칙:

- 검증에 실패하면(위조, 서명 불일치, 존재하지 않는 결제) `400 웹훅 검증에 실패했어요`를 돌려줍니다.
- 결제사 조회 중 통신 오류가 나면 5xx를 돌려주고, 결제사가 재전송합니다.
- 중복은 `webhook_events.id = "{provider}:{event.id}"`로 거릅니다.
  - 토스의 이벤트 ID는 **재조회한 결제의** `paymentKey:status:lastTransactionKey`로 만듭니다. 위조 본문으로 앞으로 올 이벤트 ID를 선점하지 못하게 하려는 것입니다.
  - 포트원은 서명에 포함된 `webhook-id`를 씁니다.
- 주문 반영(`service.handleWebhook`)
  - `canceled`: paid 주문을 canceled로 바꾸고 **지급분을 회수**합니다. 결제사 관리자 화면에서 직접 취소한 경우도 포함됩니다.
  - `paid`: pending 또는 failed 주문을 paid로 **복구하고 지급**합니다. 승인 응답이 유실된 경우를 위한 것입니다.
  - `failed`: 기록만 합니다.
- 웹훅 라우트는 서명 검증을 위해 본문을 원문 문자열 그대로 받습니다(`routes.ts` 가 `c.req.text()` 로 읽어 `handleWebhook` 에 넘김). 프록시나 CDN이 본문을 변형하지 않게 설정합니다.

### 5.1 스토어 서버 알림 (App Store / Google Play)

인앱결제 환불은 스토어가 처리하므로(관리자 환불 API 는 IAP 주문을 거절), 스토어가 보내는 알림으로 지급분을 회수합니다.

| 스토어 | 등록할 URL | 등록 위치 | 검증 방식 | 멱등 키 |
|---|---|---|---|---|
| Apple | `https://{API 도메인}/api/v1/payments/iap/notifications/apple` | App Store Connect → 앱 정보 → App Store 서버 알림 (**버전 2**, 프로덕션·샌드박스 URL 둘 다) — 3.3 | `signedPayload` JWS 의 x5c 체인을 **내장 Apple Root CA - G3**(SHA-256 `63:34:3A:BF:…:91:79`)까지 검증, 중간·리프의 Apple 표식 OID(`1.2.840.113635.100.6.2.1` / `…6.11.1`), 유효기간, 리프 키 ES256 서명 → bundleId · environment 대조. 안의 `signedTransactionInfo`·`signedRenewalInfo`도 각각 같은 검증 | `notificationUUID` |
| Google | `https://{API 도메인}/api/v1/payments/iap/notifications/google` | Pub/Sub **푸시 구독**의 엔드포인트 (토픽은 Play Console → 실시간 개발자 알림) — 3.4 | `Authorization: Bearer` OIDC 토큰을 Google 공개키로 검증: iss `accounts.google.com`, aud = `GOOGLE_PLAY_RTDN_AUDIENCE`, email = `GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT`(email_verified). 그다음 `packageName` 대조 | Pub/Sub `messageId` |

알림별 처리 (`service.handleStoreNotification`):

| 알림 | 처리 |
|---|---|
| Apple `REFUND` | 주문(`iap_apple`, transactionId) `paid → refunded`, 권한 삭제 + 남은 유상 질문권 회수 — **관리자 환불과 같은 `revokeOrder`** (결제사 취소 호출만 없음) |
| Apple `REVOKE` | 가족 공유 해제. 같은 회수, 주문은 `canceled`. 소모성 상품은 가족 공유 대상이 아니라 거의 오지 않습니다 |
| Apple `REFUND_REVERSED` | 환불 철회. `refunded → paid`, 권한 재지급, 환불 때 회수했던 질문권만큼 되돌림(이미 써서 못 거둔 몫은 제외) |
| Apple `REFUND_DECLINED` | 기록만 (지급 유지) |
| Apple `CONSUMPTION_REQUEST` | 기록만 (`consumptionRequestReason` 저장) — 아래 참고 |
| Apple `ONE_TIME_CHARGE` | 기록만 (지급은 앱의 `/payments/iap/verify`) |
| Apple `TEST`, 구독 알림(`SUBSCRIBED`, `DID_RENEW`, `EXPIRED` …) | 기록만 (구독은 2차 출시) |
| Google `voidedPurchaseNotification` | 환불·지불 거절·취소로 무효화된 구매. 주문(`iap_google`, orderId — 테스트 구매는 `TEST-{토큰 해시}`) `paid → refunded` + 회수. `refundType=2`(수량 일부 환불)도 주문 전체 회수(다수량 판매 안 함) |
| Google `oneTimeProductNotification` 1 `PURCHASED` / 2 `CANCELED` | 기록만 (지급은 앱 검증 경로, CANCELED 는 대기 결제 취소라 지급된 적 없음) |
| Google `subscriptionNotification`, `testNotification` | 기록만 |
| 그 밖·모르는 유형 | 기록만 (`webhook_events.event_type`) |

응답·처리 규칙:

- 성공: `200 { ok, duplicate, type, applied }` — `applied`는 주문 상태를 실제로 바꿨는지입니다.
- 거부: Apple 위조·다른 앱·형식 오류는 `400`, Google 푸시 인증 실패는 `401`, Pub/Sub 메시지 형식이 아니면 `400`. **거부 사유는 응답에 넣지 않고** 서버 로그(`스토어 알림 거부 { reason }`)에만 남깁니다.
- 출처가 확인된 알림은 우리 주문이 없거나 모르는 유형이어도 `200`입니다(재전송해도 결과가 같음). Google 은 다른 패키지·깨진 `data`도 `200`(ack) — 실패로 응답하면 Pub/Sub 이 같은 메시지를 계속 보냅니다.
- Apple 알림의 환경이 `APPLE_IAP_ENVIRONMENTS`에 없으면(예: 스테이징에 운영 알림) 기록만 하고 `200`.
- 외부 API 를 부르지 않고 서명 검증과 DB 처리만 하므로 바로 응답합니다. DB 오류는 `500` → 스토어가 재전송하고, `processedAt`이 없는 이벤트는 다시 처리합니다.
- 회수는 `paid` 상태 조건부 UPDATE 입니다. 같은 환불의 알림이 UUID 를 바꿔 여러 번 오거나 관리자 환불·결제사 웹훅과 겹쳐도 **회수는 1회**.
- 앱이 검증하기 **전에** 환불된 거래는 `webhook_events.id = "{provider}:voided:{거래 ID}"`로 표시해 두고, 이후 `/payments/iap/verify`는 `402 REVOKED`로 거절합니다. `REFUND_REVERSED`가 오면 표시를 지웁니다.

**CONSUMPTION_REQUEST (소비 정보 요청)**

- 고객이 소모성 상품 환불을 요청하면 Apple 이 12시간 안에 소비 정보(`PUT /inApps/v1/transactions/consumption/{transactionId}`)를 보내 달라고 요청하는 알림입니다.
- **회신은 구현하지 않았습니다.** 회신 본문에는 고객이 소비 데이터 제공에 동의했다는 `customerConsented: true`가 필수인데, 앱에 그 동의를 받는 절차가 없습니다. 회신하지 않으면 Apple 이 우리 정보 없이 환불 여부를 정합니다(그 자체로 불이익은 없음).
- 구현하려면: 구매 화면에서 소비 데이터 제공 동의 → 동의 여부 저장 → 알림을 받으면 리포트 생성 여부·질문권 사용량으로 회신. 알림 기록(`webhook_events`)에 사유가 남아 있어 CS 확인은 지금도 가능합니다.

**Google 은 Pub/Sub 푸시를 택했습니다 (Voided Purchases API 정기 조회 대신)**

- 실시간: 환불 직후 몇 초 안에 회수해 환불받은 질문권으로 AI 상담(비용)을 계속 쓰지 못하게 합니다. 폴링은 주기만큼 늦습니다.
- 예약 실행이 필요 없음: 폴링은 Worker 예약 실행(Cron)을 하나 더 두고 한 번만 돌게 관리해야 합니다. 푸시는 일반 요청이라 어느 Worker 인스턴스가 받아도 됩니다.
- 장애 내성: 실패 응답·서버 다운 시 Pub/Sub 이 지수 백오프로 메시지 보관 기간(기본 7일, 최대 31일) 동안 재전송합니다.
- 폴링이 나은 점(수신 엔드포인트·인증 설정이 없고 30일 안의 무효화를 다시 훑을 수 있음)은 보관 기간을 넘는 장애·설정 실수 대비용 **정기 대조(reconciliation)**로 나중에 더할 수 있습니다. `iap.ts`의 서비스 계정 인증과 `handleStoreNotification`의 회수 경로를 그대로 쓰면 됩니다.

---

## 6. 로컬 검증 방법

### 6.1 단위 테스트 (외부 호출 없음)

```bash
cd apps/api
npx vitest run test/payments.providers.test.ts test/store-notifications.test.ts test/groble.test.ts
```

`fetch`를 모킹해 다음을 검증합니다.

- 그로블(`groble.test.ts`, 외부 호출이 없어 주문·지급 흐름까지): 서명·시각 검증, 링크 형식, ref 접두어, 금액·결제창 대조, 환불·순서 뒤바뀐 알림. 중복 결제·알림 중복은 `duplicate-payment.test.ts`, `idempotency.test.ts`
- 토스: 승인, 오류 코드 매핑, 타임아웃 복구, 취소, 웹훅 재조회
- 포트원: 승인, 금액·주문 검증, 웹훅 서명(정상, 위조, 시간 초과)
- Apple: JWT 서명, 응답 JWS 서명 체인 검증, bundleId·environment 검증, 샌드박스 재시도, `APPLE_IAP_ENVIRONMENTS`
- Google: 토큰 발급과 캐시, 구매 조회

`store-notifications.test.ts`는 테스트 안에서 만든 가짜 루트/중간/리프 체인(Apple 표식 OID 포함, `test/helpers/appleChain.ts`)을 신뢰 루트로 주입하고, Google 은 로컬 JWKS 를 주입합니다.

- Apple 체인 검증: 정상, 다른 루트, x5c 루트 바꿔치기, 만료 인증서, 서명 불일치·변조, 표식 OID 누락, x5c 장수·alg
- Apple 알림: bundleId·environment 불일치, 안쪽 JWS 위조, REFUND → 회수 / 중복 UUID / REFUND_REVERSED → 복구 / REVOKE / 검증 전 환불 / 모르는 유형 기록
- Google RTDN: 토큰 없음·다른 키·audience·발급자·서비스 계정·email_verified 거부(401), 무효화 → 회수, messageId 중복, 기록만 하는 알림들
- 키가 없으면 두 엔드포인트 모두 501

### 6.2 목업 (키 없이 화면 흐름 확인)

- `PAYMENT_PROVIDER=mock`(개발 기본값)으로 둡니다.
- 웹 승인 시 `paymentKey`가 `mock_fail`이면 실패를 흉내 냅니다.
- IAP는 `receipt: "mock:<임의ID>"`로 통과합니다. 해당 스토어 키가 없을 때만 목업이 쓰입니다.

### 6.3 토스페이먼츠 테스트 키

1. 개발자센터에 가입하면 사업자 계약 전에도 **테스트 키**를 받을 수 있습니다. API 키 메뉴에서 **API 개별 연동 키**(`test_ck_`/`test_sk_`)를 확인합니다.
2. `.env`에 `PAYMENT_PROVIDER=toss`, `TOSS_CLIENT_KEY`, `TOSS_SECRET_KEY`를 넣고 `npm run dev`로 실행합니다.
3. 웹에서 상품을 결제합니다. 테스트 결제창에서는 실제로 출금되지 않습니다. successUrl → `/payments/confirm` 순서로 진행되는지 확인합니다.
4. 지급 확인: `GET /api/v1/wallet`(질문권, 열람권), `GET /api/v1/orders`(status `paid`, method)
5. 환불 확인: 7장의 관리자 API를 호출합니다 → 개발자센터 결제 내역에서 취소를 확인합니다.
6. 웹훅을 로컬에서 받기: `cloudflared tunnel --url http://localhost:4000`(또는 ngrok)으로 공개 URL을 만듭니다 → 개발자센터 웹훅에 `{공개 URL}/api/v1/payments/webhooks/toss`를 등록합니다 → 결제를 취소한 뒤 `webhook_events` 테이블을 확인합니다.

### 6.4 포트원

1. 콘솔에서 **테스트 채널**을 추가합니다. 상점 ID, 채널 키, V2 API Secret, 웹훅 시크릿을 `.env`에 넣습니다.
2. 프론트에서 `paymentId: checkout.orderId`로 결제한 뒤 confirm을 호출합니다.
3. 서명된 웹훅을 손으로 보내 보기:

```bash
BODY='{"type":"Transaction.Cancelled","timestamp":"2026-10-12T00:00:00Z","data":{"paymentId":"ORD-…","storeId":"store-…"}}'
node -e '
const c=require("crypto"),[s,b]=process.argv.slice(1),id="msg_local_1",ts=Math.floor(Date.now()/1000);
const sig=c.createHmac("sha256",Buffer.from(s.replace(/^whsec_/,""),"base64")).update(`${id}.${ts}.${b}`).digest("base64");
console.log(`-H "webhook-id: ${id}" -H "webhook-timestamp: ${ts}" -H "webhook-signature: v1,${sig}"`)' "$PORTONE_WEBHOOK_SECRET" "$BODY"
# 출력된 헤더를 붙여서:
curl -X POST http://localhost:4000/api/v1/payments/webhooks/portone -H 'Content-Type: application/json' <헤더들> -d "$BODY"
```

### 6.5 Apple

- **Sandbox 테스터 계정**(App Store Connect → 사용자 및 액세스 → Sandbox)이나 TestFlight로 구매합니다. 서버는 운영 API에서 404가 나면 샌드박스 API를 자동으로 다시 조회합니다.
- Xcode의 **StoreKit Configuration 파일로 만든 로컬 거래는 Apple 서버에 없어서** 서버 검증이 404로 끝납니다. 이 경우는 목업 영수증을 씁니다. (Xcode 로컬 거래 JWS 는 Apple 루트로 서명되지 않아 서명 검증도 통과하지 못합니다.)
- 환불 알림 확인: 로컬 서버를 공개 URL 로 노출(6.3의 cloudflared)하고 App Store Connect 의 **샌드박스 서버 URL**을 `{공개 URL}/api/v1/payments/iap/notifications/apple`로 둡니다 → 테스트 알림(`POST /inApps/v1/notifications/test`)으로 연결 확인 → 샌드박스 구매 후 기기 설정의 샌드박스 계정에서 환불 요청하면 `REFUND` 알림이 옵니다. `webhook_events`에서 `iap_apple:{notificationUUID}`를 확인합니다.

### 6.6 Google

- 라이선스 테스터 계정으로 **내부 테스트 트랙** 빌드를 설치하고 테스트 카드로 구매합니다. 이렇게 얻은 purchaseToken으로 verify를 호출합니다.
- 테스트 구매에는 `orderId`가 없습니다. 이때 거래 ID는 `TEST-{구매 토큰 해시}`이고, `raw.purchaseType`은 0입니다.
- RTDN 확인: Play Console 실시간 개발자 알림 화면의 **테스트 알림 보내기** → 서버 로그 `스토어 알림 처리 { type: "TEST" }`. 401 이면 `GOOGLE_PLAY_RTDN_AUDIENCE`(구독의 대상)와 `GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT`(구독의 서비스 계정)가 구독 설정과 같은지 봅니다(거부 사유는 서버 로그 `스토어 알림 거부`). Play Console 주문 관리에서 테스트 구매를 환불하면 `VOIDED_PURCHASE`가 옵니다.

---

## 7. 환불 정책 연동 포인트

**API**: `POST /api/v1/admin/orders/:id/refund`

- 인증: `x-admin-token: {ADMIN_API_TOKEN}` 헤더, 또는 admin 역할 JWT
- 본문: `{ "reason": "고객 요청 환불(1~200자)" }`

```bash
curl -X POST http://localhost:4000/api/v1/admin/orders/ORD-20261012-ABCDEF123456/refund \
  -H "x-admin-token: $ADMIN_API_TOKEN" -H 'Content-Type: application/json' \
  -d '{"reason":"리포트 생성 실패로 자동 환불"}'
```

처리 순서(`service.refund`):

1. 주문이 `paid`인지 확인합니다.
2. 인앱결제 주문이면 거절합니다. 인앱결제 환불은 Apple과 Google이 처리하고, 스토어 서버 알림(5.1)이 아래 4번과 같은 `revokeOrder`로 회수합니다.
3. `gateway.cancel(전액)`으로 결제사 취소를 요청합니다.
4. 주문을 `refunded`로 바꾸고, 열람권을 삭제하고, 유상 질문권 중 남은 범위를 회수합니다. `paid`일 때만 조건부로 바꾸므로 웹훅·알림과 겹쳐도 회수는 1회입니다.

어댑터 동작:

- 토스는 `Idempotency-Key`를 붙여 같은 결제·같은 금액의 재시도가 이중 취소되지 않게 합니다.
- 토스와 포트원 모두 '이미 취소됨' 응답을 성공으로 봅니다. 그래서 관리자 API를 다시 호출해도 안전합니다.
- 부분 취소는 어댑터가 `amount`로 지원하지만, 서비스와 관리자 API는 아직 전액 환불만 합니다.

정책과 연결되는 지점:

- 리포트 생성 실패 시 자동 환불(리서치 5.5)은 **구현하지 않았습니다.** 결제가 확정되면 규칙 기반 본문을 바로 저장하고, AI 다듬기가 실패해도 규칙 기반 본문으로 마무리하므로 "생성 실패"로 상품이 비는 경우가 없습니다. 장애로 열람하지 못한 경우는 운영자가 관리자 환불 API(웹은 그로블 판매자 화면)로 처리합니다.
- 청약철회 제한 고지(생성 시작 후 원칙적 환불 불가, 장애 시 7일 이내 예외)는 약관과 결제 화면에 표시합니다.
- 질문권 환불은 **유상 미사용분만** 계산합니다. 무상분(`source=free`)은 환불 대상이 아닙니다.
- 사용자의 환불 요청: 결제 내역의 '환불 요청' 버튼이 `POST /api/v1/orders/:id/refund-request` 를 부릅니다. 바로 환불하지 않고 주문 `metadata` 에 요청 시각·사유를 적은 뒤 운영 알림을 보냅니다(그로블 주문은 "그로블 판매자 화면에서 환불", 그 밖은 "관리자 환불 API"로 안내). 요청할 수 있는 경우는 이용약관 제5조 기준으로 둘입니다: 구매 7일(`REFUND_UNOPENED_DAYS`) 안이고 열어 보지 않았으며 함께 받은 유상 질문권도 쓰지 않은 주문(질문권 팩은 기간 없이 쓰지 않았으면 됨), 같은 대상·같은 상품을 먼저 결제한 주문이 있는 나중 주문. 인앱결제 주문은 400 입니다.
- 무상 질문권 지급: `POST /api/v1/admin/users/:id/credits { amount(1~1000), memo }` (관리자 인증 같음).
- 관리자(role=admin) 계정은 결제 없이 모든 유료 콘텐츠가 열리고(`commerce/entitlements.ts` 의 `isPremium`), AI 상담·꿈풀이에서 질문권을 쓰지 않습니다(`isAdmin`). 운영 점검용이므로 결제 시험은 일반 계정으로 합니다.
- CS 환불은 관리자 API로 진행하는 것이 원칙입니다. 결제사 관리자 화면에서 직접 취소해도 웹훅으로 지급분이 회수되지만, **웹훅이 등록돼 있어야 합니다**.
- 인앱결제는 고객이 Apple(reportaproblem.apple.com)·Google Play 에 직접 환불을 요청합니다. 스토어 서버 알림이 등록돼 있어야 회수됩니다(3.3, 3.4).

---

## 8. 운영 전 확인 사항 / 알려진 제약

- [ ] 운영 키(`live_…`)로 교체했는지, 테스트 키가 운영에 남아 있지 않은지 확인합니다.
- [ ] 결제위젯이나 포트원 채널에서 **가상계좌를 꺼 둡니다**. 입금 완료 웹훅으로 지급하는 흐름이 아직 없습니다.
- [ ] 포트원 프론트가 `paymentId = orderId` 규칙을 지키는지 확인합니다.
- [ ] 앱이 서버 검증 후 `finish()` / `consumeAsync()`를 호출하는지 확인합니다. Google은 3일 안에 확인하지 않으면 자동 환불합니다.
- [ ] Apple 샌드박스 거래도 운영 서버에서 통과합니다(App Review 때문에 필요한 동작). `raw.environment`로 구분할 수 있습니다.
- [ ] 서버 시계를 NTP로 동기화합니다. 웹훅 ±5분 검증과 Apple·Google JWT, Apple 인증서 유효기간 판정에 영향을 줍니다.
- [ ] App Store Server Notifications V2 URL(3.3)과 RTDN Pub/Sub 푸시 구독(3.4)을 등록하고, 각각 테스트 알림이 `200`으로 처리되는지 확인합니다.
- 미구현 / TODO
  - Apple `CONSUMPTION_REQUEST` 소비 정보 회신: 고객 동의(`customerConsented`) 절차가 필요해 기록만 합니다(5.1).
  - Apple 인증서 온라인 폐기 확인(OCSP): Apple 공식 라이브러리의 선택 기능. 체인·OID·유효기간·서명만 확인합니다.
  - Google Voided Purchases API 정기 대조: Pub/Sub 보관 기간을 넘는 장애 대비용 선택 사항(5.1).
  - 내장 Apple Root CA - G3 는 2039-04-30 만료입니다. Apple 이 루트를 바꾸면 `appleJws.ts`의 인증서와 지문을 함께 교체합니다.
  - Google 구독 검증(`purchases.subscriptionsv2`): 구독은 2차 출시입니다. 구독 알림(Apple `DID_RENEW` 등, Google `subscriptionNotification`)도 지금은 기록만 합니다.
  - (해결됨) 웹훅 `paid` 복구 시 금액 대조: 모든 결제사의 복구 경로가 결제사가 확인한 금액·상품(결제창)을 주문과 대조하고, 다르면 지급하지 않고 결제를 취소합니다(`WEBHOOK_AMOUNT_MISMATCH`·`WEBHOOK_PRODUCT_MISMATCH`, `commerce/webhooks.ts` 의 handleWebhook).


---

## 토스페이먼츠 샌드박스 실연동 검증 (2026-10-12, 팀장)

토스페이먼츠 공식 샘플 저장소([tosspayments-sample](https://github.com/tosspayments/tosspayments-sample))에 공개된 **API 개별 연동 테스트 키 쌍**으로 실제 샌드박스와 연동해 확인했습니다. 테스트 환경이라 실제 출금은 없습니다. 키는 저장소에 넣지 않고 실행할 때만 따로 전달했습니다.

아래는 현재 구조(Cloudflare Worker 로컬 실행)에서 같은 시험을 다시 하는 방법입니다. 키는 별도 env 파일에 넣어 `--env-file` 로 넘기고(이때 `apps/api/.env` 대신 이 파일을 읽는다), 로컬 D1 은 개발용 데이터와 섞이지 않게 별도 폴더(`.wrangler/toss-sandbox`)를 씁니다. `.wrangler/` 는 git 에서 제외됩니다.

```bash
cd apps/api
mkdir -p .wrangler
cat > .wrangler/toss-sandbox.env <<'EOF'
PAYMENT_PROVIDER=toss
TOSS_CLIENT_KEY=test_ck_D5GePWvyJnrK0W0k6q8gLzN97Eoq
TOSS_SECRET_KEY=test_sk_zXLkKEypNArWmo50nX3lmeaxYG5R
EOF
node scripts/local.mjs --port 4000 --persist-to .wrangler/toss-sandbox --env-file .wrangler/toss-sandbox.env
# 다른 터미널: npm run dev:web → 상점에서 구매
```

| 확인 항목 | 결과 |
|---|---|
| `/config` 에 클라이언트 키 노출, 주문 생성(`provider: toss`, successUrl/failUrl) | ✅ |
| 웹 `openToss()` → 토스 SDK 로드 → **실제 샌드박스 결제창** 진입(`payment-gateway-sandbox.tosspayments.com`), 금액 3,900원·주문명·이메일 표시 | ✅ |
| 카드사 선택 → 할부 → 약관 동의 → **카드사 인증 페이지(신한카드 ACS)로 전환** | ✅ (카드사 실인증은 실물 카드 필요 — 미진행) |
| 서버 승인 API 실호출: 존재하지 않는 결제키로 `POST /payments/confirm` → 토스가 `NOT_FOUND_PAYMENT_SESSION` 응답 → 우리 API `402 PAYMENT_FAILED` + 토스 메시지 전달, 주문 `failed`, 지급 0 | ✅ (시크릿 키 Basic 인증 통과 = `UNAUTHORIZED_KEY` 아님) |

**운영 전 남은 확인**: 상점 계약 후 발급받은 본인 테스트 키로 카드 인증까지 완료하는 결제 1건, 웹훅 수신(공개 URL 필요), 부분 취소.
