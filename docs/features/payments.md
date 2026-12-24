# 결제 · 상점 · 환불

## 목적

유료 리포트·풀이와 AI 상담 질문권을 팔고, 돈을 받은 만큼 정확히 한 번 지급하고, 환불되면 지급분을 거둬들이는 것이 목적이다. 결제사는 채널마다 다르다.

- 웹은 그로블 결제창을 쓴다. 사업자 등록 없이 판매할 수 있는 링크형 결제라서 골랐다(2026-10-15 결정). 대신 승인·취소·조회 API 가 없어 서명된 웹훅만으로 확정하고, 같은 링크로 두 번 결제하는 것을 그로블이 막지 않는다. 이 두 가지가 이 문서의 규칙 대부분을 만든다.
- 앱은 App Store·Google Play 인앱결제만 쓴다. 디지털 콘텐츠는 스토어 정책상 외부 결제를 쓸 수 없다.
- 토스페이먼츠·포트원 V2 는 대안 코드로 남겨 두었다. `PAYMENT_PROVIDER` 를 바꾸면 전환된다.

금액은 언제나 서버가 정한다. 클라이언트가 보낸 금액은 대조용일 뿐이고, 결제사가 확인해 준 금액을 다시 주문 금액과 맞춰 본다.

| 기능 | 운영 상태 (FEATURES.md §0.2 기준, 2026-11-25) |
|---|---|
| 웹 그로블 결제 · 상점 · 결제 시트 · 보관함 · 결제 내역 · 관리자 API | 운영 중(그로블 결제창 15개 연결, 2026-12-14 기준. 2026-12-23 에 더한 `report_compat_mini` 의 결제창 연결은 확인 필요. 연결되기 전에는 웹 상점과 결제 시트에 진열되지 않는다, 아래 「API / 데이터 모델」의 `webCheckout`) |
| App Store · Google Play 인앱결제와 스토어 환불 알림 | 앱 전용(앱 출시 전, 키 없음) |
| 토스페이먼츠 · 포트원 V2 | 대안 코드만 있음(운영에서 꺼짐) |
| mock 결제 | 개발 전용. 운영 모드에서 `PAYMENT_PROVIDER=mock` 이면 기동하지 않는다 |
| 운영 알림(`OPS_ALERT_WEBHOOK_URL`) | 켜짐(2026-11-26 운영 시크릿 목록에서 확인). 없으면 로그만 남는다 |
| 토스 미니앱 인앱결제 | 보류. [toss-miniapp.md](./toss-miniapp.md) |

결제사 가입·키 발급·결제창 만들기·스토어 심사 절차는 [../PAYMENTS.md](../PAYMENTS.md) §3·§4, 키 목록은 [../ENV_KEYS.md](../ENV_KEYS.md) §2, 수수료와 상품별 남는 돈은 [../COSTS.md](../COSTS.md) §3·§4를 본다(앱 15%. 웹 그로블 수수료는 문서에 4.84% 와 약 8.7% 두 값이 있고 가입한 요금제가 확인되지 않았다).

## 사용자 흐름

| 화면 | 주소 | 들어오는 곳 |
|---|---|---|
| 결제 시트 | 각 화면의 잠금 섹션·리포트 카드 | `PaywallSheet` |
| 상점 | `/store` | 마이, 결제 내역, 마이페이지 패널. 머리말 질문권 알약과 패널의 '질문권 사러 가기'는 `/store#credits` 로 와서 첫 질문권 상품(10회)을 골라 둔 채 그 줄로 스크롤한다 |
| 결제 확인 · 실패 | `/payments/success`, `/payments/fail` | 결제창 복귀, 진행 중인 결제 안내 |
| 리포트 보관함 | `/my/reports` | 마이, 내 사주, 마이페이지 패널 |
| 결제 내역 | `/my/payments` | 마이, 마이의 질문권 잔액, 마이페이지 패널 |

**웹(그로블)**

1. 구매 버튼을 누르면 회원인지 먼저 본다. 게스트면 `/login?next=…&reason=purchase` 로 보낸다([auth.md](./auth.md)). 리포트 상품은 누구의 리포트인지 프로필을 고른다.
2. `POST /orders` 가 주문을 만들고 그 상품의 그로블 결제창 링크에 `?ref=<접두어>-<주문 ID>` 를 붙여 돌려준다. 웹은 주문 ID·돌아갈 경로·대상을 저장소(`pendingCheckout`)에 적고 같은 탭에서 결제창으로 간다.
3. 결제창의 진입 페이지와 이동 페이지는 모두 `/payments/success?provider=groble` 이다. 돌아온 화면은 저장한 주문을 2초마다 최대 90초 동안 조회한다. 시간 안에 확정되지 않으면 '다시 확인'과 결제 내역 버튼을 보여 준다. 결제하지 않고 돌아온 사용자는 '결제하지 않고 돌아가기'로 나가고, 이때 주문은 `failed(USER_CANCEL)` 로 닫힌다(실제로 결제했다면 늦게 온 웹훅으로 그대로 지급된다).
4. 그로블이 `payment.completed` 웹훅을 보내면 서버가 검증한 뒤 지급하고, 화면이 완료로 바뀌어 원래 읽던 화면(`returnTo`)으로 돌아간다.
5. 결제 확인을 기다리다 구매 버튼을 다시 누르면 새 주문 대신 409 `PAYMENT_IN_PROGRESS` 를 받고 같은 주문의 확인 화면(`/payments/success?resume=1`)으로 간다. 거기서 "결제하지 않았어요, 결제창 다시 열기"를 누르면 같은 주문·같은 ref 로 결제창을 다시 연다.

**웹(토스·포트원 대안)**: 결제창 복귀 뒤 `/payments/success` 가 `POST /payments/confirm` 으로 서버 승인을 요청한다. 실패·취소는 `/payments/fail` 이 `POST /payments/fail` 로 기록한다.

**앱(인앱결제)**: 스토어 결제창을 띄우기 전에 `POST /payments/iap/check` 로 살 수 있는지 확인한다(판매 중지·출시 예정·한도 초과·이미 가진 콘텐츠·대상 오류면 결제를 시작하지 않는다). 스토어 구매 뒤 앱이 영수증(iOS transactionId, Android purchaseToken)을 `POST /payments/iap/verify` 로 보내고, 서버 검증이 성공한 뒤에만 `finish`·`consume` 한다. 서버가 지급을 거절하면 응답의 `details.finish` 를 따른다(아래 「인앱결제」). 앱은 결제마다 대상(프로필·리딩) 기록을 한 건씩 남기고(`yd.iapPendingTargets`, 영수증을 받으면 그 건에 붙인다), 검증 전에 앱이 꺼진 거래는 다음 실행·복귀 때 `recoverInAppPurchases` 가 그 기록으로 다시 검증한다. 앱 쪽 연결: [../APP_PORTING.md](../APP_PORTING.md) §7.

**상점 구성(2026-12-15 변경)**: 묶음 제목 없이 상품 전체를 한 목록에 진열한다(서버 목록 차례: 미니·평생·신년운세·궁합·관계별 미니 궁합·주제별 리포트 2종·신년 패키지·질문권 10회·30회). 그전에는 '사주 리포트'·'주제별 리포트'·'AI 상담 질문권' 세 묶음으로 나누고 묶음마다 결제 버튼을 두었는데, 운영자가 카테고리로 나누지 말고 상품을 그대로 진열하라고 결정했다. PC 에서도 화면 가운데의 모바일 틀 안에 같은 한 열 목록으로 보인다(모바일 틀 결정, [../decisions/2026-12-mobile-frame.md](../decisions/2026-12-mobile-frame.md)). 타로·택일 상품은 결과 하나를 여는 상품이라 상점에 나오지 않고 각 결과 화면의 결제 시트에서만 판다. 이미 산 주제별 리포트는 사람 고르기 창에서 그 프로필이 '구매함 · 리포트 열기'로 바뀌고, 계정당 한도(`perUserLimit`)를 다 쓴 상품은 '구매 완료'로 표시되어 고를 수 없다(2026-12-23 부터 한도가 있는 상품이 없어 지금은 이렇게 표시되는 상품이 없다). 관계별 미니 궁합은 두 사람을 정해야 살 수 있어서, 상점에서 고르고 결제 버튼을 누르면 결제하지 않고 안내(`store.compatMiniGuide`)와 함께 궁합 화면(`/compatibility`)으로 보낸다. 결제 시트는 "이용약관(제5조 청약 철회와 환불 포함)에 동의" 문구를 보여 준다([legal.md](./legal.md)).

**상점 구매 흐름(2026-12-13 변경)**: 상품마다 '구매하기' 버튼을 두지 않고, 상품을 세로 목록으로 보여 주고 하나를 골라(라디오) 결제 버튼 하나로 결제한다. 목록이 길어서 결제 버튼은 화면 아래쪽(하단 탭 막대 위)에 붙어 따라온다. 경쟁 서비스 충전 화면의 구조만 참고했고, 보너스 수량·BEST 배지처럼 할인이나 근거 없는 표시는 두지 않는다(서버 `badge` 는 그대로 보여 준다).
- 한 줄: 상품 그림(첫 화면 상품 카드와 같은 그림, 질문권은 AI 상담 배너 그림) · 이름 · 서버 배지 · 판매가, 오른쪽에 라디오 원. 고른 줄은 테두리가 강조되고 설명이 펼쳐진다. 가격은 판매가 하나뿐이다(정가 취소선·할인 마감 없음).
- 기본 선택: 목록에서 고를 수 있는 첫 상품(서버 목록 차례, 값싼 단품이 먼저). `/store#credits` 로 오면 첫 질문권 상품을 고른다. 주소에 `?product=<상품 ID>` 가 있으면(평생 사주분석서 견본의 '평생 사주분석서 고르러 가기' 등) 그 상품을 먼저 골라 둔다. 서버 배지를 기본으로 삼지 않는다(판매 근거 없는 '인기'·'가장 인기' 배지는 2026-12-13 에 뺐고, 마지막으로 남았던 '계정당 1회' 배지도 2026-12-23 에 없어져 지금은 배지가 달린 상품이 없다). 배지에는 '계정당 1회'처럼 추천이 아닌 것도 있을 수 있고, 비싼 상품을 미리 골라 두면 모르고 더 큰 금액을 결제할 수 있어서다. 고른 상품을 살 수 없게 되면(구매 완료) 고를 수 있는 첫 상품으로 돌아간다.
- 버튼: '<고른 상품 이름> 결제하기'. 바로 아래에 결제 전 약관 동의 문구(`TermsConsent`)를 둔다. 사주가 필요한 상품은 버튼을 누르면 사람 고르기 창(누구의 사주로 볼까요?)이 열리고, 질문권은 바로 결제창으로 간다. 저장한 사주가 하나도 없는 회원은 사람 고르기 창 없이 바로 결제한다(아래 「사주 없이 먼저 결제하기」). 고를 수 있는 상품이 없으면 버튼은 '지금 구매할 수 있는 상품이 없어요'로 비활성화된다. 평생 사주분석서(또는 그것이 든 신년 패키지)를 고르면 버튼과 약관 문구 아래에 견본 링크(`SampleReportLink`, [reports.md](./reports.md#견본))가 붙는다.
- 출시 예정(`comingSoon`)·구매 불가(`purchasable=false`) 상품은 목록에 흐리게 보이고 '준비 중'·'구매 완료'로 표시되며 고를 수 없다.
- 웹 결제창이 연결되지 않은 상품(`webCheckout: false`)은 웹의 상점 목록과 결제 시트 후보에 아예 나오지 않고 기본 선택에서도 빠진다(2026-12-24, `apps/web/src/lib/products.ts` 의 `isListed`·`isBuyable`). 지금 운영에서는 관계별 미니 궁합이 여기에 해당한다(결제창 연결 상태는 확인 필요). 앱(인앱결제)과 토스 빌드는 그로블을 쓰지 않으므로 이 값을 보지 않고 그대로 진열한다.
- 접근성: `role="radiogroup"`(이름 '상품 선택')과 `role="radio"`. Tab 은 고른 줄 하나에만 들어오고, 화살표(위·아래·왼쪽·오른쪽)·Home·End 로 고를 수 있는 줄 사이를 옮기며 바로 고른다(고를 수 없는 줄은 건너뛰고, 끝에서 처음으로 돈다). 다음 Tab 은 결제 버튼이다.
- 공통 컴포넌트 `components/ProductPicker.tsx` — 상점 목록과 결제 시트(`PaywallSheet`, 단품·패키지나 질문권 10회·30회처럼 후보가 여럿일 때)가 같은 목록을 쓴다. 결제 시트는 좁아서 그림을 빼고, 버튼은 시트 아래쪽의 '<가격> 결제하기' 그대로다. 결제 시트는 화면이 넘긴 상품 차례에서 살 수 있는 첫 상품을 골라 두고, 화면은 누른 버튼에 적힌 상품을 맨 앞에 넘긴다(사주 결과의 990원 잠금 버튼 → 미니 리포트, 물어보기의 질문권 시트 → 10회, [saju.md](./saju.md)·[ask.md](./ask.md)). 주제별 리포트 카드(`TopicReportCards`)는 주제마다 다른 설명·혜택을 보여 주는 카드이고 카드에서 그 상품 하나만 담은 결제 시트를 열므로 바꾸지 않았다.

### 사주 없이 먼저 결제하기 (2026-12-15)

저장한 사주가 하나도 없는 회원은 사주에 묶이는 리포트(미니·평생·신년운세·주제별 리포트·신년 패키지)를 대상 없이 먼저 결제하고, 결제한 뒤에 사주를 저장한다. 그전에는 상점의 사람 고르기 창에 '사주 추가하기' 버튼만 나와 결제하려던 사람이 입력 폼으로 보내졌다. 결정 기록: [../decisions/2026-12-pay-first-add-saju-later.md](../decisions/2026-12-pay-first-add-saju-later.md).

- 주문: `POST /orders` 에 `profileId` 가 없으면 서버가 저장한 사주 수를 세어 0일 때만 받는다(1개 이상이면 지금처럼 400). 주문 metadata 에 `pendingTarget: true` 를 적는다. 대상이 정해지지 않은 같은 상품을 다시 결제하려 하면 409 `PENDING_TARGET` 이다.
- 지급: 사주에 묶이는 권한은 `pending:<권한 템플릿>:<주문 ID>` 키(예: `pending:report:lifetime:ORD-…`)로 맡아 둔다. 리포트 열람 판정은 `report:` 로 시작하는 키만 보므로 리포트는 아직 열리지 않는다. 질문권과 궁합 1회권은 결제 즉시 준다. 궁합 리포트는 두 사람을 정하지 않고 사면 원래 궁합 1회권으로 지급하므로 대상 미정 주문으로 표시하지 않는다. 관계별 미니 궁합은 두 사람을 정해야만 주문할 수 있어(없으면 400) 이 흐름에 들어오지 않는다.
- 대상 정하기: 그 회원이 사주를 처음 저장하면(`POST /profiles`, 저장한 사주가 1개가 되는 순간) 서버가 방금 저장한 사주로 정한다(`commerce.assignPendingToFirstProfile`). `atomic` 한 묶음에서 권한 키를 실제 키(`report:lifetime:<프로필 ID>`)로 바꾸고 주문 metadata 에 `profileId` 를 적은 뒤, 지급 직후와 같이 리포트를 미리 만든다. 사주가 이미 둘 이상이면 자동으로 정하지 않고 화면에서 골라 `POST /orders/pending-targets/assign { profileId }` 로 정한다. 그 사주로 같은 리포트를 이미 가졌으면 409 `ALREADY_OWNED` 다.
- 주문 응답(`OrderDto`)의 `needsProfile` 이 대상 미정 주문을 알린다.
- 화면: 상점은 저장한 사주가 없는 회원에게 사람 고르기 창을 띄우지 않는다. 결제 완료 화면은 '내 사주 입력하기' 버튼으로 `/profiles/new?save=1&relation=self&next=/my/reports` 에 보낸다. 사주 입력 화면 위쪽에는 지금 저장하는 사주로 리포트가 열리고 저장한 뒤에는 사람을 바꿀 수 없다는 안내(`PendingSaveNotice`)가 나온다. 사주를 저장하지 않고 나간 회원에게는 마이·보관함·상점 위쪽에 '결제한 리포트를 열 사주를 정해 주세요' 안내(`PendingReportNotice`)가 계속 보이고, 사주가 이미 있으면 같은 안내에서 사주를 고른다.
- 환불: 권한 키를 주문 metadata 에서 다시 계산하므로 대상을 정하기 전(맡아 둔 `pending:` 키)과 정한 뒤(실제 키) 모두 기존 환불 처리가 그 주문의 권한을 지운다.
- 범위: 웹 결제창만이다. 앱 인앱결제와 토스 미니앱은 사주를 먼저 저장하는 기존 흐름을 유지한다. 로그인하지 않은 방문자는 로그인한 뒤 그 상품을 고른 상점(`/store?product=<상품 ID>`)으로 돌아온다.
- 테스트: `apps/api/test/pending-target.test.ts`, `e2e/pay-first.spec.ts`, `apps/web/src/pages/__tests__/StorePage.test.tsx`·`PaymentResultPages.test.tsx`.

## 관련 파일

- 상품·주문·지급·환불: `apps/api/src/modules/commerce/catalog.ts`, `apps/api/src/modules/commerce/service.ts`(주문·결제 승인·환불 요청, 모듈 밖에서 쓰는 이름을 내보냄), `apps/api/src/modules/commerce/routes.ts`. 같은 폴더의 `rules.ts`(공용 상수·규칙·권한 키), `core.ts`(결제 확정·지급·회수·환불 철회), `credits.ts`(질문권 원장), `entitlements.ts`(권한), `webhookEvents.ts`(웹훅·알림 이벤트 기록), `webhooks.ts`(결제사 웹훅), `storeIap.ts`(앱 인앱결제·스토어 서버 알림)
- 결제사: `apps/api/src/modules/commerce/providers/`(`groble.ts`, `toss.ts`, `portone.ts`, `mock.ts`, `iap.ts`, `appleJws.ts`, `storeNotifications.ts`, `types.ts`, `index.ts`)
- 토스 미니앱(보류): `apps/api/src/modules/commerce/tossIap.ts`, `apps/api/src/modules/commerce/tossCatalog.ts`
- 원자적 쓰기·시드: `apps/api/src/db/atomic.ts`, `apps/api/src/db/seed.ts`, `apps/api/src/db/schema.ts`
- 요청 ID 선점·운영 알림: `apps/api/src/lib/requestClaim.ts`, `apps/api/src/lib/alert.ts`, `apps/api/src/modules/ops/service.ts`(`checkPendingPayments`), `apps/api/src/worker.ts`(10분 예약 실행)
- 웹: `apps/web/src/lib/payments/index.ts`(`startCheckout`, `recoverInAppPurchases`), `apps/web/src/lib/payments/iapTargets.ts`(앱 결제 복구 대상 기록), `apps/web/src/lib/payments/providers.ts`, `apps/web/src/hooks/usePurchase.ts`, `apps/web/src/components/PaywallSheet.tsx`, `apps/web/src/components/ProductPicker.tsx`, `apps/web/src/pages/StorePage.tsx`, `apps/web/src/pages/PaymentResultPages.tsx`, `apps/web/src/pages/PaymentsPage.tsx`, `apps/web/src/pages/ReportsPage.tsx`
- 앱: `apps/web/src/native/purchases.ts`, `apps/web/src/native/index.ts`
- 테스트: `apps/api/test/commerce-rules.test.ts`(공유 권한 환불·한도 초과 상태·인앱결제 거절과 복구), `compat-mini.test.ts`(관계별 미니 궁합을 사는 규칙, 사주 미니 리포트를 사주마다 사는 규칙), `apps/api/test/groble.test.ts`, `payments.providers.test.ts`, `duplicate-payment.test.ts`, `idempotency.test.ts`, `store-notifications.test.ts`(가짜 인증서 체인 `test/helpers/appleChain.ts`), `toss-iap.test.ts`, `concurrency.test.ts`, `catalog.test.ts`, `security.test.ts`, `apps/web/src/lib/payments/__tests__/`(`iap.test.ts` 포함), `apps/web/src/pages/__tests__/PaymentResultPages.test.tsx`

## API / 데이터 모델

요청·응답 형식은 [../API.md](../API.md) 「커머스」 표를 본다.

**카탈로그**(`catalog.ts` 가 원본, 가격은 원·VAT 포함)

| 상품 ID | 가격 | 지급 권한 | 질문권 | 비고 |
|---|---:|---|---:|---|
| `report_saju_mini` | 990 | `report:mini:<프로필>` | 0 | 저장한 사주마다 따로 산다. 계정당 1회 제한(`perUserLimit=1`)과 배지는 2026-12-23 에 없앴다 |
| `report_saju_lifetime` | 9,900 | `report:lifetime:<프로필>` | 3 | |
| `report_newyear_2027` | 5,900 | `report:yearly:<프로필>:2027` | 0 | 기한 없이 같은 가격(2026-11-26 결정, 연말 인상 없음) |
| `report_compat` | 5,900 | `report:compatibility:<a>:<b>`(정렬) | 0 | 상대가 없으면 1회권 `ticket:compatibility:<주문>` |
| `report_compat_mini` | 990 | `report:compat_mini:<a>:<b>`(정렬, `compatMiniKey`) | 0 | 관계별 미니 궁합. 두 사람을 정해야만 산다(`requiresPair`, 1회권으로 맡아 두지 않음). 궁합 화면의 궁합 핵심 네 섹션(`lens`·`lensTalk`·`lensPace`·`lensClash`)을 열고 보관함 문서는 없다. 웹은 그로블 결제창이 연결돼야 진열한다(아래 `webCheckout`) |
| `report_love`, `report_career_wealth` | 각 4,900 | `report:<종류>:<프로필>` | 0 | |
| `bundle_newyear_2027` | 16,900 | 평생 + 2027 신년 + 궁합 1회권 | 10 | |
| `chat_pack_10`, `chat_pack_30` | 3,900 / 9,900 | 없음 | 10 / 30 | `credit_pack` |
| `tarot_question_3`, `tarot_choice_3` | 각 990 | `tarot:reading:<리딩>` | 1 | `readingId` 필수 |
| `tarot_love_5`, `tarot_compat_5` | 각 2,900 | `tarot:reading:<리딩>` | 1 | `readingId` 필수 |
| `tarot_celtic_10` | 4,900 | `tarot:reading:<리딩>` | 3 | `readingId` 필수 |
| `report_taekil` | 990 | `taekil:reading:<택일 결과>` | 0 | `readingId` 필수, 그 결과 하나만 열림 |

- 2026-12-23 부터 카탈로그에 구매 한도(`perUserLimit`)가 있는 상품과 배지(`badge`)가 달린 상품이 없다. 한도 장치(주문 생성과 인앱결제 전 확인의 한도 검사, `settleTx` 의 한도 guard, `PER_USER_LIMIT` 사유와 주문 상태)는 코드에 그대로 있다. 테스트 4개 파일(`commerce-rules`·`concurrency`·`security`·`toss-iap`)은 그 파일 안에서만 미니 리포트에 한도 1회를 걸어 이 장치를 검사한다. 아래 규칙에서 '한도'를 말하는 곳은 한도가 있는 상품에만 적용된다.
- 카탈로그는 Worker 인스턴스의 첫 요청 때 `app_meta.catalog_hash` 가 바뀌었을 때만 `products` 에 다시 넣는다. 카탈로그에서 뺀 상품은 지우지 않고 `active=false` 로 둔다(지난 주문이 참조한다).
- **웹 결제창 연결 여부(`webCheckout`, 2026-12-24)**: `GET /products` 의 상품마다 `webCheckout` 칸이 실린다. 판정은 `commerce/service.ts` 의 `productDto` 가 하며, 지금 쓰는 결제사가 설정돼 있고(`isConfigured()`) 링크형 결제사이며(`checkoutUrl` 이 있음) 그 상품의 결제창 연결(`productRef`)이 없을 때만 `false` 다. 목업 결제, 결제사 미설정 환경, 링크형이 아닌 결제사에서는 모두 `true` 다. 웹은 `apps/web/src/lib/products.ts` 의 `isListed`(앱·토스 빌드이거나 `webCheckout !== false`)로 진열을 정하고 `isBuyable`(`purchasable` 이고 `comingSoon` 이 아니며 `isListed`)로 살 수 있는지를 정한다. 상점, 상품 고르기 목록(`ProductPicker`), 결제 시트(`PaywallSheet`), 잠금 카드와 리포트 카드(`ReadingView`·`OpenReportCard`), 궁합·신년운세 화면이 같은 판정을 쓴다. 칸이 없는 옛 응답은 연결된 것으로 본다.
- **관계별 미니 궁합의 운영 상태(2026-12-24)**: 운영 비밀 값 `GROBLE_PRODUCT_LINKS` 에 `report_compat_mini` 의 결제창이 연결되지 않은 것으로 알고 있다(운영 값은 저장소에서 볼 수 없어 확인 필요). 연결 전에는 `webCheckout: false` 라서 웹 상점과 결제 시트에 '관계별 미니 궁합'과 990원이 나오지 않고, 궁합 화면의 궁합 핵심 잠금 카드는 사주 궁합 리포트(5,900원)로 안내한다([compatibility.md](./compatibility.md)). 주문을 직접 보내면 501 이다(아래 「비즈니스 규칙」). 결제창을 연결하면 코드 변경 없이 상점과 결제 시트에 나타난다.
- **상품 설명 일곱 건 변경(2026-12-24)**: `catalog.ts` 의 설명(`description`)만 바꿨고 이름·가격·상품 ID·지급 권한·질문권 수·스토어 상품 ID 는 그대로다. 근거 없는 분량 숫자는 어느 설명에도 없다. 결정 기록은 [../decisions/2026-12-paid-value-rebuild.md](../decisions/2026-12-paid-value-rebuild.md)다.

  | 상품 ID | 바뀐 내용 |
  |---|---|
  | `report_saju_lifetime` | 'A4 20쪽 안팎에 담았어요'를 '한 문서에 담았어요'로 바꿨다 |
  | `report_newyear_2027` | 'A4 10쪽' 표현을 빼고 실제 구성을 적었다: 2027년의 글자가 사주의 자리와 맺는 관계, 분기별 흐름, 재물·애정·일·건강·학업의 달별 점수, 열두 달마다 해 볼 일과 미룰 일, 흐름이 좋은 날 |
  | `bundle_newyear_2027` | 사주분석서(타고난 구조와 10년 흐름)와 신년운세(2027년의 시기 판단)가 다루는 범위를 나눠 적고, 열두 달의 점수와 달마다의 주제 한 줄은 두 문서에 함께 나온다는 점을 밝혔다 |
  | `report_compat_mini` | 궁합 핵심의 네 가지 풀이(서로에게 어떤 사람인지, 말하고 듣는 방식, 함께 지낼 때의 속도, 의견이 갈릴 때의 모습)와 바로 해 볼 수 있는 일 세 가지로 적었다 |
  | `tarot_question_3` | 자리의 뜻과 주제에 맞춘 풀이, 자리끼리 견주어 읽기를 더해 적었다 |
  | `tarot_love_5` | 다섯 자리의 뜻에 맞춘 풀이, 자리끼리 견주어 읽기, 지금 해 볼 수 있는 행동으로 적었다 |
  | `tarot_celtic_10` | 고른 고민 분야와 열 자리의 뜻에 맞춘 풀이, 자리끼리 견주어 읽는 다섯 쌍을 더해 적었다 |

  설명은 배포 뒤 Worker 인스턴스의 첫 요청 때 `db/seed.ts` 의 `ensureCatalog` 가 카탈로그 지문(`app_meta.catalog_hash`)을 비교해 `products` 에 반영한다. 그로블 결제창에 적힌 상품 설명은 운영자가 따로 맞춘다([../LAUNCH_TODO.md](../LAUNCH_TODO.md)).
- 상품별 화면·무료 범위는 [reports.md](./reports.md), [compatibility.md](./compatibility.md), [tarot.md](./tarot.md), [taekil.md](./taekil.md), 질문권 사용은 [ask.md](./ask.md)·[dream.md](./dream.md)를 본다.

**테이블**

- `orders`: 상태는 `pending | paid | failed | canceled | refunded` 다. `(provider, provider_payment_key)` 유니크가 같은 결제의 재사용을 막는다. `metadata` 에는 대상(`profileId`, `partnerProfileId`, `readingId`)과 결제 확인 화면 첫 조회 시각(`firstPolledAt`), 결제 확인 대기 표시(`awaitingAt`, `delayAlerted`), 반복 결제 표시(`repeatOf`), 대상 미정 표시(`pendingTarget`), 열어 봄 표시(`openedAt`), 환불 요청 시각·사유(`refundRequestedAt`, `refundReason`)가 들어간다.
- `entitlements`: `(user_id, key)` 유니크다. `order_id` 로 어느 주문이 준 권한인지 기록해 환불 때 그 주문분만 지운다. 두 주문이 같은 키를 주면(평생 사주분석서와 신년 패키지 등) 행은 먼저 지급한 주문 ID 로 하나만 남으므로, 그 주문을 회수할 때 같은 키를 주는 다른 `paid` 주문이 있으면 지우지 않고 그 주문 ID 로 넘긴다. 1회권은 사용할 때 실제 키로 바뀌며 원래 주문 ID 를 물려받는다.
- `credit_ledger`: `reason`(purchase·consume·refund·bonus·admin), `source`(paid·free), `channel`(web·ios·android·toss·system), `ref_type`·`ref_id`(주문 `order`, 상담 `chat`, 꿈풀이 `dream`, AI 장애 환급 `ai_refund`, 출석 보상 `attendance`)를 남긴다. 무상 지급의 종류는 아래 「질문권 원장」의 표처럼 `memo` 로도 가른다. `users.credits` 는 합계, `users.paid_credits` 는 유상분이다.
- `webhook_events`: 기본 키 하나로 여러 용도를 겸한다. `<결제사>:<이벤트 ID>`(웹훅·스토어 알림 중복 방지, `processed_at` 이 있어야 처리 완료), `<결제사>:voided:<결제 키>`(먼저 환불된 결제 표시), `<결제사>:duplicate:<결제 키>`(지급하지 않은 결제 기록, `event_type=DUPLICATE_PAYMENT`), `<결제사>:<이벤트 ID>#dup:<n>`(이미 처리한 이벤트를 다시 받은 표시, `event_type=DUPLICATE_EVENT`, 이벤트마다 5줄까지 남기고 30일 뒤 지운다, 2026-12-17, [ops.md](./ops.md) 「웹훅 중복 수신 표시」), `<종류>:<사용자>:<요청 ID>`(상담·꿈풀이 요청 ID 선점)다. 그로블 알림 사본에서는 구매자 이름·연락처·설문 답·카드번호를 지운다.

## 비즈니스 규칙 & 엣지케이스

- **관리자는 모든 기능을 연다**(2026-12-13): `role=admin` 계정은 `commerce.isPremium` 이 늘 참이라 리포트·신년운세·궁합·유료 타로·택일 상세가 전부 열리고, `/auth/me` 의 `isPremium` 도 참이다(기간 `premiumUntil` 은 없음). AI 상담·꿈풀이는 `commerce.isAdmin` 이면 질문권을 쓰지 않는다(원장에 차감 줄이 남지 않음). 웹은 관리자에게 보상형 광고 카드를 띄우지 않고 마이에 '관리자 · 전체 이용' 배지를 단다. 운영 점검용이며 관리자 계정 비밀번호 관리가 곧 유료 콘텐츠 관리다. 테스트 `apps/api/test/ask-chat.test.ts` 「관리자는 모든 기능을 연다」.

**주문 생성(`createOrder`)**

- 게스트는 403(`reason: LOGIN_REQUIRED`)이다. 웹은 403 을 받으면 로그인 화면으로 보낸다.
- 리포트 상품은 내 프로필이, 궁합은 상대도 내 프로필이어야 한다. 관계별 미니 궁합(`report_compat_mini`)은 두 사람(`profileId`·`partnerProfileId`)이 모두 있어야 하고, 하나라도 없거나 같은 사람이면 400 이다(`requiresPair`). 사주 없이 먼저 결제하거나 1회권으로 맡아 두는 경로가 없다. 타로·택일 상품은 내 결과 ID 이고 펼침 방식·상품이 맞아야 한다.
- 계정당 한도(`perUserLimit`)가 있는 상품에서 한도를 넘었으면 409 다(지금 카탈로그에는 한도가 있는 상품이 없다). 결제사가 설정되지 않았거나, 그로블 결제창이 연결되지 않은 상품은 주문을 만들기 전에 501 `NOT_CONFIGURED` 다. 결제창이 연결되지 않은 상품의 문구는 '<상품 이름>은/는 지금 결제할 수 없어요. 다른 상품을 고르거나 잠시 뒤에 다시 시도해 주세요.'이고 `details` 에 `envKeys` 와 `reason: 'CHECKOUT_NOT_LINKED'` 가 실린다(2026-12-24, `createOrder`). 결제사 미설정을 포함한 공통 501 문구(`lib/errors.ts` 의 `notConfigured`)도 '<기능>은/는 지금 이용할 수 없어요. 잠시 뒤에 다시 시도해 주세요.'로 바뀌어 손님에게 보이는 문구에 환경 변수 이름이 나오지 않고, 이름은 `details.envKeys` 에만 남는다. 웹은 미연결 상품을 `isListed` 로 먼저 걸러 주문을 보내지 않으며, 웹 코드에 `details.reason` 을 읽는 곳은 없다(2026-12-24 확인).
- 같은 대상으로 이미 가진 리포트·풀이는 409 `ALREADY_OWNED` 다(`ownsAllGrants`). 그 권한을 덮는 상위 권한을 가진 경우도 같다: 평생 사주분석서(`report:lifetime:<프로필>`)가 있는 사주의 미니 리포트, 같은 두 사람의 사주 궁합 리포트(`report:compatibility:<a>:<b>`)가 있는 조합의 관계별 미니 궁합이다. 사주 미니 리포트는 사주마다 따로 살 수 있고, 같은 사주로 다시 사는 것은 이 규칙이 막는다. 이 검사는 권한 행만 보므로 관리자 계정(권한 행 없이 모든 기능이 열림)에는 걸리지 않는다. 리포트에 덤으로 딸린 질문권은 따지지 않고, 질문권 팩과 1회권이 든 상품(신년 패키지·상대 없는 궁합)은 해당하지 않는다.
- 결제창 링크형 결제사(그로블)에서만, 같은 상품·같은 대상·같은 금액의 미결 주문이 30분(`CHECKOUT_RESUME_WINDOW_MS`) 안에 있으면 409 `PAYMENT_IN_PROGRESS { orderId, amount, productId }` 다. `resumeOrderId` 가 그 주문이면 같은 주문의 결제창을 다시 준다. 이어서 결제하려던 주문이 그사이 확정됐으면 409 `ALREADY_PAID` 다.
- 두 탭에서 동시에 주문하면 주문을 넣은 뒤 다시 조회해 가장 먼저 만든 것만 남기고 나머지는 `canceled(DUPLICATE_CHECKOUT)` 와 409 로 끝낸다.
- 가격은 고정이다(2026-11-26 사용자 결정). 어떤 상품에도 정가 취소선·할인 배지·기한 있는 가격을 두지 않는다. `apps/api/test/catalog.test.ts` 가 이를 검사한다.
- 금액은 `currentPrice` 이고 상품 가격(`products.price`) 그대로다. 정가(`listPrice`)와 할인 마감(`saleEndsAt`) 칸은 2026-12-23 에 타입·응답·DB(`0020`)에서 모두 지웠다. 날짜에 따라 가격이 바뀌는 장치가 없어 그로블 결제창 가격을 날짜에 맞춰 바꿀 일이 없다.

**지급(`settle`)**: 웹 승인·웹훅·인앱결제가 모두 이 함수를 지난다. `atomic` 하나에서 아래 조건을 실행 시점에 다시 확인하고, 하나라도 깨지면 batch 전체를 취소하고 처음부터 다시 판단한다([../architecture.md](../architecture.md) 「D1 동시성」).

- 주문이 아직 `pending` 이나 `failed` 다. 그래서 동시 승인·웹훅 경쟁에서도 지급은 정확히 1회다.
- 계정당 구매 횟수가 한도 미만이다(한도가 있는 상품만). 주문 생성 때만 확인하면 주문을 여러 개 만들어 우회할 수 있다.
- 이 결제 키의 무효 표시(`voided`)가 없다. 환불 알림이 완료 알림과 겹쳐도 환불된 결제를 지급하지 않는다.
- 통과하면 주문 `paid`, 권한 지급, 유상 질문권 적립(원장 `channel` 은 결제 채널)을 한 batch 로 쓴다. 토스 미니앱 결제는 리포트·타로에 딸린 질문권을 주지 않는다(질문권 팩은 준다).
- batch 가 끝난 뒤에만 결제 완료 운영 알림과 지급 알림을 보낸다. 지급 알림은 산 리포트를 미리 만드는 데 쓰이고([reports.md](./reports.md)), 실패해도 결제 응답을 깨지 않는다.

**웹 승인(토스·포트원)**: 요청 금액이 주문 금액과 다르면 주문을 `failed(AMOUNT_MISMATCH)` 로 두고 400 이다. 결제사 승인 뒤 확인된 금액이 다르면 결제를 취소한다. 결제사 오류는 402 `PAYMENT_FAILED { code }` 인데, 그사이 다른 요청이 확정했으면 완료로 응답한다. 한도 초과면 결제를 취소하고 409 `{ reason: PER_USER_LIMIT }` 다. 주문 상태는 모든 결제 경로에 공통인 규칙을 따른다: 결제사에서 결제를 취소했으면 `canceled(PER_USER_LIMIT)`, 취소하지 못해 돈이 결제된 채 남았으면 `failed(PER_USER_LIMIT)` 와 운영 알림이다(그로블 웹훅은 취소 API 가 없어 항상 `failed`, 인앱결제는 스토어 환불 대상이라 `failed`). 결제사별 검증(토스 재조회, 포트원 `paymentId = orderId` 규칙과 원화 확인, 가상계좌 미지원)은 [../PAYMENTS.md](../PAYMENTS.md) §1·§2·§5 를 본다.

**그로블 웹훅**

- 서명은 `HMAC-SHA256(secret, "{timestamp}.{원문}")` 이고 시각은 ±5분이다. 시크릿 교체 중 24시간은 이전 시크릿 서명도 받는다. 서명 실패는 400(그로블이 다시 보내지 않음), 처리 오류는 5xx(그로블이 최대 7회 다시 보냄)다. 410 은 그로블이 엔드포인트를 꺼 버리므로 쓰지 않는다.
- 같은 이벤트 ID 는 `processed_at` 기준으로 한 번만 처리한다. 처리를 마친 이벤트를 다시 받으면 처리하지 않고 중복 수신 표시(`DUPLICATE_EVENT`)만 남기며, 관리자 운영 상태 화면(`/admin/ops`)이 최근 웹훅을 처리함·중복·대상 미정·환불 필요·처리 안 됨으로 나눠 보여 준다([ops.md](./ops.md)). 처리 중 오류로 끝난 이벤트는 재전송 때 다시 처리한다. 이벤트 ID 만 바꿔 다시 온 같은 결제는 주문 상태로 걸러진다.
- `GROBLE_REF_PREFIX` 가 다른 결제 완료 알림은 같은 그로블 계정을 쓰는 다른 서비스의 것으로 보고 기록만 한다. ref 없이 링크로 바로 산 결제도 200 으로 받고 기록만 한다.
- `payment.completed` 가 미결 주문에 오면 다음 순서로 판정한다.
  1. 이 결제 키가 이미 환불 표시돼 있으면 지급하지 않고 `refunded(REFUNDED_BEFORE_PAID)` 로 닫는다. 그로블은 알림 순서를 보장하지 않는다.
  2. 금액(`pricing.finalAmount`)이나 결제창(`content.id`)이 다르면 `failed(WEBHOOK_AMOUNT_MISMATCH·WEBHOOK_PRODUCT_MISMATCH)` 와 운영 알림이다. 그로블에서 쿠폰·할인을 켜거나 우리 가격이 바뀐 날 결제창 가격을 같이 바꾸지 않으면 이렇게 된다.
  3. 다른 주문으로 이미 받은 콘텐츠면 `failed(ALREADY_OWNED)`, 기록, 운영 알림이다.
  4. 한도 초과면 결제 취소를 시도한다. 그로블은 취소 API 가 없어 `failed(PER_USER_LIMIT)` 와 운영 알림이다(취소에 성공하는 결제사라면 `canceled`, 위 「웹 승인」의 상태 규칙).
  5. 나머지는 지급한다. 결제 키(`merchantUid`)를 주문에 저장해 환불 알림과 연결한다.
- 이미 지급된 주문에 다른 결제 키의 `payment.completed` 가 오면 같은 링크로 한 번 더 결제한 것이다. 질문권 팩이고 금액·결제창이 같으면 그 결제를 새 주문(`metadata.repeatOf`)으로 지급한다. 새 주문에 결제 키를 먼저 붙여(유니크) 같은 알림이 여러 번 와도 1회다. 그 밖의 상품은 지급하지 않고 `DUPLICATE_PAYMENT` 기록과 운영 알림을 남긴다(결제 키마다 1회). 지급된 주문을 실패로 덮어쓰지 않는다.
- `payment.refunded` 에는 ref 가 없어 결제 키로 주문을 찾는다. 전액 환불이면 회수한다. 부분 환불은 회수할 양을 운영자가 정하도록 운영 알림만 보낸다. 주문을 못 찾았거나 아직 지급 전이면 결제 키에 무효 표시를 남기고, 표시 직전에 지급이 끝났으면 바로 회수한다. 어느 순서로 겹쳐도 최종 결과는 `refunded` 와 지급 없음이다.
- `payment.cancel_requested` 와 정기결제 이벤트는 판매자가 그로블에서 처리할 일이라 기록만 한다.
- 지금 운영 구성에서는 그로블 웹훅 주소가 스토어당 하나라 같은 계정을 쓰는 다른 서비스 서버가 먼저 받아, 자기 결제가 아닌 알림을 본문·서명 헤더 그대로 달달사주로 넘긴다. 두 Worker 가 같은 시크릿을 쓰므로 그로블에서 시크릿을 재발급하면 24시간 안에 두 Worker 모두 바꿔야 한다. 주소와 설정은 [../PAYMENTS.md](../PAYMENTS.md) §1.0 을 본다.

**인앱결제**

- 결제 전 확인(`POST /payments/iap/check`): 게스트 403, 검증 키 없음 501, 판매 중지(`active=false`)·출시 예정은 409 `NOT_FOR_SALE`, 계정당 한도 초과는 409 `PER_USER_LIMIT`, 같은 대상으로 이미 가진 콘텐츠는 409 `ALREADY_OWNED`, 대상 프로필·리딩 오류는 400 이다. 아직 결제 전이라 환불 안내는 붙이지 않는다.
- 검증(`POST /payments/iap/verify`): 게스트는 403 이다. 스토어 상품 ID 로 카탈로그 상품을 찾고 스토어 서버 API 로 영수증을 검증한다(Apple 은 x5c 체인을 내장 Apple Root CA - G3 까지 검증하고 bundleId·environment·productId·환불 여부를 대조한다). 결제는 이미 끝난 뒤라 이 거래의 주문이 있으면 대상 확인보다 먼저 그 주문의 최종 상태로 답한다. 지급했으면 200, 지급하지 않았으면 처음과 같은 거절이다. 다른 계정이 같은 거래를 쓰면 409 다.
- 처음 보는 거래는 대상을 확인한다. 리포트 상품인데 대상 프로필이 오지 않았으면(복구 때 대상 기록을 잃은 경우) 대표 프로필(없으면 가장 먼저 저장한 프로필)로 채우고, 저장한 사주가 없으면 400 이다. 이 400 에는 `finish` 가 없어 거래가 남고, 사주를 저장한 뒤 앱을 다시 열면 복구된다.
- 결제 전 확인과 같은 사유(판매 중지·한도 초과·이미 가진 콘텐츠)에 걸리면 주문을 `failed(<사유>)` 로 남기고 지급하지 않는다. 스토어 환불 알림이 먼저 온 거래는 402 `REVOKED` 다. 지급 단계에서 한도 초과·환불 표시가 확인돼도 같은 거절이 된다.
- 거절 응답의 `details` 는 `{ reason, finish }` 다(`REVOKED` 는 `code: 'REVOKED'` 도 있다). iOS 는 `finish=true` 다. 끝내지 않은 소모성 거래는 저절로 환불되지 않고 앱을 열 때마다 다시 검증되므로, 앱은 지급 없이 거래를 끝내고 메시지는 App Store 구매 내역에서 환불을 요청하라고 안내한다. 운영자에게도 거래마다 한 번 알린다(`iap_apple:duplicate:<거래 ID>`). Android 는 `finish=false` 다. 앱이 거래를 그대로 두면 Google 이 3일 안에 확인(acknowledge·consume)하지 않은 구매를 자동 환불하므로 메시지는 그렇게 안내한다. 이미 환불된 거래(`REVOKED`)는 두 플랫폼 모두 `finish=true` 다.
- 리딩 상품의 대상 리딩 ID 를 잃은 거래는 서버가 채울 수 없어 400 이 반복된다. 앱이 결제마다 대상 기록을 남기므로 저장소를 지운 경우에만 생긴다.

**스토어 환불 알림**: Apple `REFUND`·`REVOKE` 와 Google `voidedPurchaseNotification` 은 지급분을 회수하고 거래 ID 에 무효 표시를 남긴다. Apple `REFUND_REVERSED` 는 주문을 `paid` 로 되돌리고 권한과, 환불 때 회수했던 만큼의 질문권만 다시 준다. 그 밖의 유형과 우리 주문이 없는 알림은 기록만 하고 200 이다. 거부 사유는 응답에 넣지 않고 서버 로그에만 남긴다. 알림 ID(notificationUUID, Pub/Sub messageId)로 멱등이다. 알림별 처리표: [../PAYMENTS.md](../PAYMENTS.md) §5.1.

**환불과 회수**

| 결제 경로 | 환불하는 곳 | 지급분 회수 |
|---|---|---|
| 그로블 | 그로블 판매자 화면(환불 API 없음). 관리자 API 는 400 으로 거절한다 | 전액 `payment.refunded` 웹훅으로 자동. 부분 환불은 알림만 |
| 토스·포트원 | 관리자 API `POST /admin/orders/:id/refund` | 즉시 |
| 인앱결제 | 고객이 Apple·Google 에 요청. 관리자 API 는 400 으로 거절한다 | 스토어 알림으로 자동, 환불 철회 시 복구 |

- **고객 환불 요청**: 결제 내역(`/my/payments`)에서 환불을 요청할 수 있는 주문에만 '환불 요청' 버튼이 있다(인앱결제·토스 미니앱 주문은 없음). 요청할 수 있는 경우는 이용약관 제5조에 맞춘 두 가지다. ① 열어 보지 않음(`not_opened`): 구매 7일 안이고 콘텐츠를 열지 않았으며 함께 받은 유상 질문권도 쓰지 않았다. 질문권 팩은 기간 없이 쓰지 않았으면 된다(남은 유상 질문권이 팩의 수 이상). ② 두 번 결제(`duplicate`): 같은 대상으로 같은 상품을 먼저 결제한 주문이 있다(나중 주문만). 서버가 주문 목록에 `refundReasons` 로 지금 고를 수 있는 사유를 주고, 요청 때 다시 확인한다(맞지 않으면 409). 콘텐츠 오류·표시와 다른 내용(제5조 ④)은 버튼이 아니라 고객센터 이메일이나 문의하기의 '환불 요청'(`/support`, 관련 결제를 고를 수 있다, [support.md](./support.md))으로 받는다. 문의하기의 환불 요청은 주문 상태를 바꾸지 않는다. 사유를 고르면 `POST /orders/:id/refund-request` 가 주문 `metadata` 에 요청 시각·사유를 남기고 운영 알림(`🙋 환불 요청 · 상품 금액 · 사유 · 환불할 곳 · 주문 ID`)을 보낸다. 자유 글은 받지 않는다(알림에 개인정보가 섞이지 않게). 바로 환불하지는 않는다: 그로블은 환불 API 가 없어서 운영자가 위 표의 '환불하는 곳'에서 환불하고, 그러면 기존 회수 처리로 주문이 `refunded` 가 된다. 화면 상태는 요청 뒤 '환불 요청됨', 환불 뒤 '환불'이다.
- **열어 봄 표시**(`orders.metadata.openedAt`): 사용자가 산 콘텐츠를 실제로 받을 때 그 권한을 준 주문에 처음 한 번 남긴다(`commerce.markOpened`). 결과 화면 기본 풀이(`POST /saju/reading`)가 잠금 섹션을 열어 줄 때(평생 권한은 미니 권한도 함께), 리포트를 열 때(`POST /reports`, `GET /reports/:id`), 유료 타로·택일 상세를 볼 때다. 결제 직후 미리 만들기(prewarm)와 AI 상담의 사주 맥락은 열람이 아니다. 결제가 끝나면 결과 화면으로 돌아와 바로 열리므로 결과 화면 섹션을 여는 상품(미니·평생)은 대부분 결제 직후 열어 본 것이 된다. 기록을 시작하기 전에 결제된 콘텐츠 주문은 마이그레이션 `0011_orders_opened_backfill` 로 열어 본 것으로 두었다. 테스트: `apps/api/test/refund-request.test.ts`, `e2e/purchase.spec.ts`.

- 회수(`revokeOrder`)는 `paid` 주문일 때만 조건부로 바꾼다. 관리자 환불·결제사 웹훅·스토어 알림이 겹쳐도 회수는 1회다. 그 주문이 준 권한을 지우되, 같은 키를 주는 다른 `paid` 주문이 있으면 그 주문으로 넘긴다(넘겨받는 주문이 batch 실행 시점에도 `paid` 여야 하므로 두 주문이 동시에 환불되면 다시 판단해 둘 다 지운다). 넘겨받을 주문은 그 권한 행을 가진 사람의 주문에서만 찾는다. 지금은 권한을 늘 주문한 사람에게 주므로 주문한 사람의 주문과 같고, 다른 사람의 주문이 권한을 떠받치지 않게 하는 규칙이다(`apps/api/test/commerce-rules.test.ts`). 남은 유상 질문권에서 그 상품의 질문권 수만큼(남은 것보다 많으면 남은 만큼) 뺀다. 이미 쓴 질문권은 거두지 못한다.
- 관리자 환불에서 질문권 팩은 남은 유상 질문권 비율만큼만 부분 취소하고, 모두 썼으면 409 로 환불하지 않는다. 그 밖의 상품은 전액이다. 결제사 어댑터는 부분 취소를 지원하지만 서비스는 이 경우에만 쓴다.
- 환불된 리포트는 보관함에서 빠지고 열면 402 다([reports.md](./reports.md)).
- 리포트 생성 실패 시 자동 환불은 구현하지 않았다. 결제가 확정되면 규칙 기반 본문을 바로 저장하고 AI 다듬기가 실패해도 그 본문으로 마무리하므로 상품이 비는 경우가 없다. 장애로 열람하지 못한 경우는 운영자가 환불한다.
- 정책 문구(청약철회 제한, 장애 시 7일 이내 예외)는 약관이 정한다([legal.md](./legal.md)).

**질문권 원장**

- 쓸 때는 무상분부터 차감한다. 환불 대상인 유상분을 최대한 남기기 위해서다. 나눈 몫이 실행 시점에도 남아 있는지 `atomic` 조건으로 확인하므로 동시 차감으로 음수가 되지 않는다.
- 같은 요청 ID 의 상담·꿈풀이는 한 번만 차감한다(`requestClaim`). AI 장애 환급은 차감한 몫 그대로(유상분은 유상으로) 사용자당 하루(KST) 5번까지다. 자세한 규칙은 [ask.md](./ask.md)·[dream.md](./dream.md) 에 있다.
- 회원에게는 매일 20:00 KST 에 무상 질문권 1회를 준다(매일 저녁 질문권, 2026-12-15). 무상 잔액(`credits - paid_credits`)이 2회 미만일 때만 주고 유상 잔액은 세지 않는다. 다른 무상 지급과 같이 원장에 남으며, 그날 이미 받았는지를 원장의 `ref_type='daily_ticket'`·`ref_id=<KST 날짜>` 줄로 판정한다([ask.md](./ask.md) 「매일 저녁 질문권」). 예전의 '오늘의 무료 질문'(질문권 없이 하루 1번 묻기, 원장에 남지 않고 `daily_free_chats` 로 셈)은 없앴고 그 표는 쓰지 않은 채 남아 있다.
- 무상 지급은 관리자 지급, 가입 보너스(가입 즉시 `SIGNUP_BONUS_CREDITS` 회. 코드 기본값은 0이고 2026-12-24 에 1로 켜기로 결정해 `apps/api/wrangler.jsonc` 의 vars 에 1을 넣었다. 운영 반영은 배포 뒤 확인 필요, [결정 기록](../decisions/2026-12-paid-value-rebuild.md)), 앱 보상형 광고(하루 한도를 지급 batch 실행 시점에 확인, [ads-analytics.md](./ads-analytics.md)), 출석 보상(7일 연속 출석에 1회, [attendance.md](./attendance.md)), 매일 저녁 질문권(회원에게 매일 20:00 KST 1회), 게스트 병합 이동이다. 한도는 원장 행을 `memo`·`ref_type` 으로 세므로 종류끼리 서로 세지 않는다.

  | 종류 | `reason` | `source` | `memo` | `ref_type` · `ref_id` | 한도(원장 행으로 셈) |
  |---|---|---|---|---|---|
  | 구매 | `purchase` | paid | 상품 이름 | `order` · 주문 ID | - |
  | 사용(상담·꿈풀이) | `consume` | free 먼저, 그다음 paid | `AI 사주 상담`·`AI 꿈풀이` | `chat`·`dream` · 요청 ID | - |
  | 환불·결제 취소 회수 | `refund` | paid | `<상품 이름> 환불`·`결제 취소` | `order` · 주문 ID | - |
  | AI 장애 환급 | `bonus` | 차감한 몫 그대로 | `AI 상담 실패 환급`·`AI 꿈풀이 실패 환급` | `ai_refund` · 요청 ID | 하루(KST) 5번 |
  | 앱 보상형 광고·토스 광고 | `bonus` | free | `광고 보상` | 없음 | 하루(KST) `REWARDED_AD_DAILY_LIMIT`(3) |
  | 출석 보상 | `bonus` | free | `출석 보상` | `attendance` · 지급한 KST 날짜 | 최근 7일 1번, 한 달(KST) 5번 |
  | 매일 저녁 질문권 | `bonus` | free | `매일 저녁 질문권` | `daily_ticket` · 지급한 KST 날짜 | 회원마다 하루(KST) 1번, 무상 잔액 2회 미만일 때만 |
  | 관리자 지급 | `bonus` | free | 관리자가 적은 메모(기본 `운영 지급`) | 없음 | - |
  | 가입 보너스(2026-12-24 에 1로 켜기로 결정, `wrangler.jsonc` vars 의 `SIGNUP_BONUS_CREDITS`. 운영 반영은 배포 뒤 확인 필요) | `bonus` | free | `가입 축하 크레딧` | 없음 | 계정당 1번(새로 가입하거나 게스트가 회원으로 바뀔 때, `users.grantSignupBonus`) |
  | 게스트 병합 이동 | `admin` | free | `로그인한 회원 계정으로 이동`·`게스트로 받은 질문권 이동` | 없음 | - |
- 의도된 동작: 유상 질문권은 주문별이 아니라 계정 합계(`paid_credits`)로 관리한다. 팩 두 개를 산 뒤 하나를 환불하면 실제로 어느 팩을 썼는지와 관계없이 남은 유상분에서 그 팩의 질문권 수만큼(남은 것보다 많으면 남은 만큼) 뺀다. 질문권은 서로 구별되지 않는 같은 이용권이라 어느 팩의 것을 썼는지가 고객에게 의미가 없고, 주문별로 나누려면 원장 스키마와 차감 규칙 전체를 바꿔야 해서 합계 방식을 유지한다. 환불 때 이미 쓴 몫을 거두지 못하는 것도 같은 이유다.
- 질문권에는 유효기간이 없다. 인앱결제로 산 크레딧은 만료될 수 없다는 Apple 3.1.1 과 맞춘 것이다.
- 원장 잔액(`balance_after`)은 같은 batch 안에서 갱신 직후 사용자 행을 읽는 서브쿼리로 넣는다. drizzle 의 D1 batch 가 인자 있는 `db.run(sql)` 을 실행하지 못해서 생긴 방식이다.

**결제 확인 지연 감지**: 그로블 결제창의 진입 페이지도 결제 확인 화면이라 결제하지 않고 돌아온 사용자도 주문을 조회한다. 그래서 첫 조회 때는 `metadata.firstPolledAt` 만 남기고, 그 뒤 20초(`AWAITING_MARK_AFTER_MS`) 넘게 화면에 남아 다시 조회할 때(결제했다고 보고 기다리는 경우)에만 `metadata.awaitingAt` 을 남긴다. '결제하지 않고 돌아가기'를 누른 주문은 `failed(USER_CANCEL)` 이 되어 대상에서 빠진다. 10분마다 도는 예약 실행(`checkPendingPayments`)이 `awaitingAt` 뒤 30분이 지나도 `pending` 인 주문을 찾아 한 번(`delayAlerted`) 운영 알림을 보낸다. 결제했는데 웹훅이 오지 않은 경우를 운영자가 그로블 판매자 화면에서 확인하게 하려는 것이다.

**운영 알림**: 결제 완료, 환불·결제 취소 회수, 환불이 필요한 결제(중복 결제, 이미 가진 콘텐츠 재결제, 금액·결제창 불일치, 한도 초과, 결제사 자동 취소 실패), 지급하지 않은 App Store 결제(고객에게 Apple 환불 요청을 안내한 거래), 부분 환불, 결제 확인 지연, 웹훅 서명 검증 실패 때 나간다. 주문 ID·결제 키·금액만 넣고 이메일·연락처는 넣지 않는다. 알림 채널과 하루 요약은 [ops.md](./ops.md) 를 본다.

**관리자 API**: 결제에 쓰는 쓰기 API 는 `POST /admin/orders/:id/refund { reason(1~200자) }` 와 `POST /admin/users/:id/credits { amount(1~1000), memo }`(무상 지급) 두 개다. 관리자 화면(`/admin`)의 회원 상세가 이 두 API 를 부른다: 결제 완료 주문의 '환불' 버튼(그로블·인앱결제 주문은 버튼 대신 '그로블 판매자 화면에서 환불'·'스토어에서 환불' 안내)과 '무상 질문권 지급' 칸(메모 기본값 `운영 지급`). 조회 API(`GET /admin/stats`·`/admin/users`·`/admin/users/:id`·`/admin/orders`·`/admin/ops`·`/admin/todo`)와 화면 구성은 [ops.md](./ops.md) 「관리자 화면」, 문의 답변(`/admin/inquiries`)은 [support.md](./support.md), 상담·페르소나(`/admin/counseling`·`/admin/personas`)는 [ask.md](./ask.md), 마케팅 집계(`/admin/marketing`)는 [ads-analytics.md](./ads-analytics.md)를 본다. 아래 콘텐츠 점검(`GET /admin/content`)과 질문권 집계(`GET /admin/credits`)는 이 문서가 다룬다.

**관리자 콘텐츠 점검**(`/admin/content`, 2026-12-16, 2026-12-17 설계 보드와 맞춤): 화면 하나에 세 표를 둔다. 칸·문구는 관리자 설계 아티팩트의 콘텐츠 점검 보드와 같다.
- 상품과 결제창 연결(칸: 상품, 가격, 그로블 결제창, 스토어 상품 ID, 상태 / 오른쪽 위 '가격은 서버 값 그대로, 할인 표시 없음'): `GET /admin/content`(`modules/adminContent`)가 `catalog.ts` 의 판매 중인 상품(출시 예정 제외)마다 이름·가격·스토어 상품 ID 와 `GROBLE_PRODUCT_LINKS` 에 결제창이 있는지를 준다. 화면은 상품 이름만 보이고 상품 ID 는 마우스를 올리면 보인다. 상태는 '정상' 또는 '결제창 없음'(주문 때 501, 웹 상점과 결제 시트에 진열되지 않음)이다. 링크 주소·결제창 ID 는 응답에 넣지 않고 있다·없다만 준다. 웹 결제사가 그로블이 아니면(개발의 mock 등) 그 사실을, 비밀 값 형식이 틀리면 읽지 못했다는 사실만 화면 위쪽에 알린다.
- 마감이 있는 일(칸: 할 일, 기한, 남은 기간, 상태): 저장소 문서에 기한이 적힌 일만 서버가 둔다(`listDeadlines`). 2028 신년운세 상품·결제창 추가(2027-09-30, `report_newyear_2028` 이 catalog 에 생기면 완료), 통신판매업 신고 여부 판단(2027년 거래 50회 기준, 2027-12-31, [../LAUNCH_TODO.md](../LAUNCH_TODO.md)), AI 생성 그림·풀이 고지 문구 법무 확인(기한 '출시 전', [../PRD.md](../PRD.md) 출시 체크리스트 — 날짜가 없어 `dueDate` 는 null, `dueLabel` 이 '출시 전'이고, 코드로 완료를 알 수 없어 확인을 마치면 항목을 지운다)이다. 남은 날 수는 KST 날짜로 센다. 상태는 완료·예정(30일보다 더 남음)·곧 마감(30일 이내)·기한 지남·남음(날짜 없는 일)이다. 같은 목록을 대시보드 '확인할 일'이 함께 쓴다(기한 지난 일, 30일 이내 일, 다음 마감 하나를 띄운다, [ops.md](./ops.md) 「대시보드」).
- 그림 준비 상태(칸: 묶음, 들어온 그림, 빠진 그림, 상태 / 오른쪽 위 '<오늘 KST 날짜> 기준(지금 열린 번들)'): 그림 파일은 웹 번들에만 있어 웹이 계산한다(`apps/web/src/pages/admin/contentArt.ts`). 화면이 쓰는 `productCards.ts` 의 glob 결과 키만 보고 상담사 사진 6장(물어보기 진·재·몽·도, 궁합의 연, 타로의 서)·무료 카드(전체 운세) 9장·안내 배너 2장(사주 기초, 계산 방법)·상품 카드 8장의 기대 목록과 비교해 빠진 그림의 이름을 보여 준다(파일 이름은 마우스를 올리면 보이고, 묶음이 모두 빠졌으면 'N장 모두'). 상태는 모두 있음 / N장 필요 / 예전 버튼으로 표시 중·예전 한 줄로 표시 중(무료 카드·안내 배너는 묶음이 모두 들어올 때까지 예전 모양)이다. 배포된 번들 기준이라 그림을 넣으면 다음 배포 뒤에 바뀐다.
- 테스트: `apps/api/test/admin-content.test.ts`, `apps/web/src/pages/admin/__tests__/contentArt.test.ts`·`ContentPage.test.tsx`.

**관리자 질문권 집계**(`GET /admin/credits?days=7|14|30`, 웹 `/admin/credits` '질문권' 메뉴, 2026-12-16, 2026-12-17 설계 보드와 맞춤): 질문권 원장을 출처별로 묶어 보는 화면이다. 칸·문구는 관리자 설계 아티팩트의 질문권 보드와 같다. 집계만 돌려주고 이메일·이름·회원 ID 는 넣지 않는다. 기간은 관리자 통계와 같은 `ADMIN_STATS_DAYS` 이고 KST 날짜로 자른다. 코드: `apps/api/src/modules/adminCredits/`(`routes.ts`, `service.ts`), 계약 `packages/shared/src/adminCredits.ts`(`adminCreditsQuery`, `AdminCreditsDto`, `ADMIN_CREDIT_CATEGORIES`), 웹 `apps/web/src/pages/admin/CreditsPage.tsx`, 테스트 `apps/api/test/admin-credits.test.ts`·`apps/web/src/pages/admin/__tests__/CreditsPage.test.tsx`.

- **출처 구분**(위 「질문권 원장」 표의 값으로 위에서부터 맞춘다): 결제 `reason=purchase`(스토어 환불 철회로 되돌린 몫 포함) → 상담에 씀 `consume`+`ref_type=chat` → 꿈풀이에 씀 `consume`+`ref_type=dream`(둘 다 `ref_type` 이 빈 옛 줄은 memo `AI 사주 상담`·`AI 꿈풀이` 로) → 장애·문체 탈락 환급 `ref_type=ai_refund` → 결제 환불로 회수 `reason=refund` → 매일 저녁 질문권 `ref_type=daily_ticket` → 출석 보상 `ref_type=attendance` → 보상형 광고 `bonus`+memo `광고 보상` → 가입 보너스 `bonus`+memo `가입 축하 크레딧` → 게스트 병합 이동 `admin`+병합 memo 두 가지 → 관리자 지급 `bonus`+`ref_type` 없음(그 밖의 memo) → 나머지는 기타. 관리자가 memo 를 `광고 보상` 으로 적어 지급하면 광고로 세어진다.
- **줄마다**: 건수(같은 회원·같은 `ref_id`(없으면 줄 ID)는 한 건 — 상담 한 번을 무상·유상 두 줄로 차감한 경우), 증감 합, 그중 유상 증감 합. 화면 칸은 출처, 구분, 건수, 질문권, 원장 표시이고, 유상 증감은 질문권 칸 아래에 '유상 ±n' 으로 적는다(증감이 모두 유상이거나 유상이 없으면 적지 않는다). 화면은 0건인 가입 보너스·게스트 병합 이동·기타 줄을 숨긴다.
- **요약**: 지급 합계는 결제·저녁 질문권·출석·광고·관리자 지급·가입 보너스(환급·병합 이동·기타 제외)를 유상·무상으로 나눈다. 사용은 상담·꿈풀이, 환급은 `ai_refund`, 회수는 `reason=refund` 다. 잔액 합은 지금 탈퇴하지 않은 모든 계정(게스트 포함)의 `paid_credits` 와 `credits - paid_credits` 합이다.
- **저녁 질문권 건너뜀(요약 카드)**: '지금' 기준으로, 저녁 질문권 대상(게스트 아님·탈퇴 전) 가운데 무상 잔액이 `DAILY_TICKET_FREE_CAP` 이상인 회원 수(다음 실행에서 건너뛸 사람)다. 지난 날의 건너뜀은 아래 지급 기록에 있다.
- **저녁 8시 지급 기록**(칸: 날짜, 실행 시각, 대상 회원, 지급, 건너뜀, 결과 / 오른쪽 위 '건너뜀 = 무상 잔액이 상한 2회 이상인 회원'): 매일 저녁 질문권 예약 실행이 지급 전에 대상 회원(게스트·탈퇴 제외)·건너뛸 회원(무상 잔액이 상한 이상, 그날 이미 받은 회원은 빼고)·그날 이미 받은 회원 수를 세고, 지급 수와 함께 예약 실행 기록 `cron_runs.result`(마이그레이션 0019)에 남긴다([ops.md](./ops.md) 「예약 실행」). 화면은 날짜마다 그 기록을 쓴다 — 실행 시각은 `cron_runs` 의 시작 시각, 같은 날 여러 번 실행했으면 시각은 첫 실행, 지급은 합, 대상·건너뜀은 첫 실행 값, 성패는 마지막 실행이다.
  - 결과: 정상(`ok`, 지급 있음) · 정상(모두 상한)(`all_capped`, 실행은 정상이고 지급 0 — 대상이 모두 상한이었거나 이미 받음) · 일부 실패(`partial`, 지급하지 못한 묶음이 있음) · 실패(`failed`, 예약 실행이 실패로 끝남) · 실행 빠짐(`missed`, 예약 실행 기록을 남기기 시작한 뒤인데 그날 실행 기록도 지급도 없음) · 대기(`waiting`, 오늘이고 20:00 KST 실행 전, 15분 여유) · 제도 시작 전(`before_start`, 처음 지급한 날보다 앞) · 지급 없음(`none`, 실행 기록을 남기기 전이라 빠졌는지 모두 상한이었는지 가릴 수 없음).
  - 결과 수치를 남기기 전(0019 전) 날은 `ref_type=daily_ticket` 원장 줄 수(`ref_id` 날짜 기준)로 지급 수만 추정하고, 실행 시각은 실행 기록이 있으면 그 시각, 없으면 그날 첫 지급 시각이다. 대상 회원·건너뜀은 '-' 이고 결과 옆에 '기록 전'을 붙인다(`recorded: false`).
- **잔액 분포**: 회원(`registered_at` 있음, 탈퇴 제외)의 지금 잔액(유상+무상) 0·1·2·3~10·11 이상별 인원과 그중 `paid_credits > 0` 인원. 잔액 0 인 회원이 많으면 결제 시트 노출을 점검한다.
- `credit_ledger` 에는 `user_id` 인덱스만 있어 기간 집계는 원장 전체를 훑는다. 관리자만 부르는 화면이라 지금 규모에서는 그대로 두고, 원장이 수십만 줄을 넘으면 `created_at`·`ref_type` 인덱스를 검토한다. 모두 `x-admin-token` 헤더(SHA-256 다이제스트를 상수 시간 비교) 또는 `role=admin` 사용자의 토큰으로 인증한다(`lib/admin.ts` 의 `adminGuard`). 운영에서 `ADMIN_API_TOKEN` 이 32자보다 짧으면 그 토큰을 지워 토큰 인증을 끈다(관리자 계정 로그인은 그대로). 운영 모드에서 접속 IP 당 60초 60회(`RATE_LIMIT_ADMIN`)로 제한한다.

**보관함·결제 내역**: 보관함은 볼 권한이 남은 리포트와 상세가 열린 택일 결과를 최신순으로 보여 주고, 리포트 화면에서 PDF 로 저장한다. 결제 내역은 주문 목록(결제창을 열기만 한 `pending` 주문은 숨긴다. 주문마다 상품 이름·주문번호·결제일·금액·상태만 보여 주고 결제 대행사 이름은 보여 주지 않는다)과 질문권 원장(서버는 최근 100건을 주고 화면은 그 가운데 20건)을 보여 주고, 그 아래에 "열람한 리포트는 청약철회가 제한될 수 있고 환불 문의는 고객센터로" 안내를 둔다. 문의처는 `SUPPORT_EMAIL` 다음 `VITE_BIZ_EMAIL` 순서다.

**남용 방지(2026-11-30)**: 주문에는 상품에 필요한 대상(`profileId`·`partnerProfileId`·`readingId`)만 저장한다. 한 사용자가 24시간 안에 만든 미결제 주문(결제 대기·실패·취소)이 `MAX_UNPAID_ORDERS_PER_DAY`(30)건이면 새 주문은 429 다. ID 칸은 64자, 결제 실패 사유는 코드 100자·문구 200자까지 받는다. 설정하지 않은 결제사의 웹훅 경로는 검증 전에 404 를 준다. 결제 실패 화면은 주소의 문구를 보여 주지 않고, 주소에 주문 ID 가 있을 때만 실패 처리를 요청한다.

관련 결정: [미니 리포트를 사주마다 사게 하고 관계별 미니 궁합을 더함](../decisions/2026-12-mini-per-person-and-relation-compat.md), [상점은 묶음 없는 한 목록](../decisions/2026-12-store-single-list.md), [관리자 계정은 모든 기능을 열고 질문권을 차감하지 않음](../decisions/2026-12-admin-full-access.md), [유료 콘텐츠 품질 개선(결제창 미연결 상품 진열, 상품 설명, 가입 보너스)](../decisions/2026-12-paid-value-rebuild.md)

## 주의사항 / 알려진 이슈

1. 그로블 첫 실결제로 웹훅의 `content.id` 가 결제창 링크 ID 와 같은지 확인해야 한다. 다르면 주문이 `WEBHOOK_PRODUCT_MISMATCH` 로 실패하고, `상품ID=링크|콘텐츠ID` 로 고친다(외부 작업, FEATURES.md §22.1 9번).
2. 신년운세는 2027년 상품만 있다. 대상 연도가 KST 10월부터 다음 해로 넘어가므로 2027-09-30 까지 `report_newyear_2028`·`bundle_newyear_2028` 과 그로블 결제창을 추가해야 한다(외부 작업, FEATURES.md §22.2 10번).
3. 해결(2026-11-26): `report_newyear_2027` 의 2027-01-01 가격 인상(7,900원)을 없앴다. 사용자 결정으로 기한 없이 5,900원이고 카탈로그에서 `listPrice`·`saleEndsAt`·'얼리버드' 배지를 뺐다. 그래서 그로블 결제창 가격을 날짜에 맞춰 바꿀 일과 인상 전후 미결 주문의 금액 불일치가 없다. 날짜에 따라 가격이 오르는 다른 상품은 없다(`catalog.test.ts` 가 확인). 같은 날 사용자 결정으로 모든 상품의 `listPrice`(정가 취소선)와 할인성 배지도 뺐다. 가격은 고정이다.
4. 구독 잔재(이번에는 유지): 구독 상품이 없어 기간 이용권(`users.premium_until`)으로 플러스가 될 사용자가 없다. `fulfill` 의 구독 기간 분기와 마이 화면의 '플러스' 배지는 쓰이지 않는다. 다만 `commerce.isPremium` 과 리포트·타로·택일의 "권한 또는 `isPremium`" 판정은 2026-12-13 부터 관리자 계정 전체 이용(위 「관리자는 모든 기능을 연다」)에 쓰이므로 죽은 코드가 아니다. PRD §2 의 "구독 안 함" 결정과 같아 동작에는 문제가 없다(FEATURES.md §22.2 11번).
5. 운영 Worker 에 `ADMIN_API_TOKEN`·`OPS_ALERT_WEBHOOK_URL` 시크릿이 들어 있다(2026-11-26 `wrangler secret list` 로 이름만 확인). 토큰 길이가 32자 이상인지는 값을 보지 않아 확인하지 않았다(외부 작업, TODO: 확인 필요).
6. 해결(2026-11-26): 결제 내역의 실제 동작(`pending` 주문 숨김, 원장은 서버 100건 중 화면 20건)을 이 문서 「보관함·결제 내역」에 적었다. 예전 FEATURES.md §14 의 설명은 이 문서로 옮겨지며 없어졌다.
7. 해결(2026-11-26): 한도 초과로 지급하지 않은 주문의 상태를 모든 경로에서 같은 규칙으로 맞췄다. 결제사에서 결제를 취소했으면 `canceled(PER_USER_LIMIT)`, 취소하지 못해 결제가 남았으면 `failed(PER_USER_LIMIT)` 와 운영 알림이다. 토스·포트원 승인은 취소 결과에 따라 둘 중 하나가 되고(예전에는 취소 실패도 `canceled` 로 적었다), 그로블 웹훅과 인앱결제는 `failed` 다. SECURITY_REVIEW.md 7번도 고쳤다.
8. 해결(2026-11-26): 같은 권한 키를 두 주문이 줄 때(평생 사주분석서를 산 뒤 신년 패키지를 산 경우 등) 먼저 산 주문을 환불하면 다른 유효 주문의 권한까지 지워지던 문제를 고쳤다. `revokeOrder` 가 지우기 전에 같은 키를 주는 다른 `paid` 주문을 찾아 권한 행의 `order_id` 를 그 주문으로 넘긴다. 회귀 테스트: `commerce-rules.test.ts`.
9. 의도된 동작: 유상 질문권은 계정 합계(`paid_credits`)로 관리한다. 이유는 「질문권 원장」에 적었다.
10. 해결(2026-11-26): 인앱결제에 결제 전 확인(`POST /payments/iap/check`)을 더했고, 검증에도 판매 중지·출시 예정(`NOT_FOR_SALE`)과 이미 가진 콘텐츠(`ALREADY_OWNED`) 확인을 넣었다. 앱은 결제창을 띄우기 전에 확인한다.
11. 해결(2026-11-26): 인앱 거절 안내를 사실에 맞췄다. 거절 응답에 `details.finish` 를 넣어 iOS 는 지급 없이 거래를 끝내고 App Store 환불 요청을 안내하고(운영 알림도 보낸다), Android 는 거래를 그대로 둬 3일 안 자동 환불을 안내한다. 같은 거래를 다시 검증하면 예전에는 실패한 주문을 200 으로 돌려줘 앱이 Android 구매를 소모해 버릴 수 있었는데, 이제 같은 거절을 돌려준다. 대상 프로필을 잃은 복구는 대표 프로필로 채우고, 이미 처리한 거래는 대상 확인 없이 마무리한다.
12. 해결(2026-11-26): 앱의 끊긴 결제 복구 기록을 스토어 상품 ID 키(`yd.iapPendingProfiles`)에서 결제마다 한 건씩 쌓는 목록(`yd.iapPendingTargets`, `lib/payments/iapTargets.ts`)으로 바꿨다. 영수증을 받으면 그 건에 붙이고 복구는 영수증으로 찾으므로 같은 상품을 다른 프로필로 연달아 사다 끊겨도 덮어써지지 않는다. 예전 키는 복구 때 지운다.
13. 일부 해결(2026-11-26): 결제창에서 결제하지 않고 돌아와 바로 떠난 그로블 주문에는 결제 확인 지연 알림이 가지 않게 했다(첫 조회 뒤 20초 넘게 기다린 주문만 `awaitingAt`). '결제하지 않고 돌아가기'를 누르면 주문을 `failed(USER_CANCEL)` 로 닫는다. 남은 것: 결제 확인 화면을 띄워 둔 채 20초 넘게 머문 미결제 사용자에게는 여전히 알림이 간다. 아무 버튼도 누르지 않고 떠난 주문은 `pending` 으로 남는다(결제 알림이 늦게 올 수 있어 시간으로 닫지 않는다). 결제 내역은 `pending` 주문을 숨긴다.
14. 의도된 동작: 같은 그로블 계정을 쓰는 다른 서비스의 환불 알림도 넘어오면 우리 주문이 없어 결제 키에 무효 표시(`groble:voided:…`)만 남는다. 알림 순서가 뒤바뀐 우리 결제를 막으려면 주문이 없어도 표시해야 해서 남는 기록이다. 동작에는 영향이 없다.
15. 막을 수 없는 경우: 결제를 마친 뒤 브라우저 뒤로 가기로 그로블 결제창에 돌아가 다시 결제하는 것은 우리가 막지 못한다. 질문권 팩은 새 주문으로 지급하고, 그 밖의 상품은 운영 알림을 보고 운영자가 그로블에서 환불한다.
16. 해결(2026-11-26): 죽은 코드를 지웠다. 공용 스키마 `orderCreateSchema` 의 `couponCode`·`year` 와 주문 `metadata` 의 같은 값, 상점의 실행되지 않던 택일 상품 분기(`/taekil` 로 이동)를 뺐다.
17. 해결: architecture.md 「권한(entitlement)과 질문권」의 원장 `channel` 목록에 `toss` 가 들어가 있다(2026-11-26 확인).
18. 미구현(출시 뒤 검토): Apple `CONSUMPTION_REQUEST` 소비 정보 회신(고객 동의 절차가 없어 기록만), Apple 인증서 OCSP 폐기 확인, Google Voided Purchases API 정기 대조, Google Play 구매의 서버 측 acknowledge, Google 구독 검증. 내장 Apple Root CA - G3 는 2039-04-30 에 만료된다([../PAYMENTS.md](../PAYMENTS.md) §8, [../SECURITY_REVIEW.md](../SECURITY_REVIEW.md) 「남은 권장 사항」).
19. 토스 미니앱 결제는 환불 알림이 없어 Cron 이 하루 한 번 최근 주문의 환불 여부를 다시 확인한다. 보류 기능이라 [toss-miniapp.md](./toss-miniapp.md) 에서 다룬다.
20. 미구현(앱 출시 전에 고칠 것, 2026-12-23): 관계별 미니 궁합(`report_compat_mini`)은 앱 인앱결제로 살 수 없다. 스토어 상품 ID(iOS `com.daldalsaju.report.compatmini`, Android `report_compat_mini`)는 카탈로그에 있지만, 인앱결제 확인·검증(`iapVerifySchema`, `resolveIapTarget`)이 `profileId`·`readingId` 만 받고 상대(`partnerProfileId`)를 받지 않는다. 두 사람이 모두 있는지 보는 확인(`requiresPair`)도 웹 주문 생성(`createOrder`)에만 있다. 이대로 앱에서 결제하면 상대 자리가 빈 권한 키(`report:compat_mini:<프로필>:undefined`)가 지급되어 궁합 핵심이 열리지 않는다. 앱은 출시 전이라 지금 영향은 없다. 토스 미니앱 주문 의도에도 같은 확인이 없고, 토스 SKU 에는 연결하지 않았다([toss-miniapp.md](./toss-miniapp.md)). 2026-12-23 추가: 잘못된 권한 키가 지급되지 않도록 인앱결제 결제 전 확인(`resolveIapTarget`)과 토스 주문 의도(`createIntent`)가 이 상품을 400 으로 거절한다.
21. 운영자 할 일(2026-12-23): 관계별 미니 궁합의 그로블 990원 결제창을 새로 만들고 비밀 값 `GROBLE_PRODUCT_LINKS` 에 `report_compat_mini=<링크>` 를 더해야 한다. 그 전에는 운영에서 이 상품 주문이 501 `NOT_CONFIGURED` 다([../LAUNCH_TODO.md](../LAUNCH_TODO.md) §3). 2026-12-24 보완: 연결 전에는 상품 응답의 `webCheckout` 이 `false` 라서 웹 상점과 결제 시트에 진열되지 않고, 궁합 핵심 잠금 카드는 사주 궁합 리포트로 안내한다. 501 응답에는 `details.reason: 'CHECKOUT_NOT_LINKED'` 가 실리고 문구에 설정 이름이 나오지 않는다. 연결하면 코드 변경 없이 상점과 결제 시트에 나타나며, 그로블 결제창의 상품 설명도 새 카탈로그 설명에 맞춰야 한다. 운영의 연결 상태는 확인 필요다(관리자 콘텐츠 화면의 '결제창 없음' 표시로 볼 수 있다).
