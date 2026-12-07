# 신년운세 선물하기

> 기준일: 2026-12-03. `feat/cloudflare` 작업 트리 기준. 결제·환불 공통 규칙은 [payments.md](./payments.md), 신년운세 리포트는 [reports.md](./reports.md), 약관 문구는 [legal.md](./legal.md).

## 목적

설날(2027-02-06) 전 "부모님·친구에게 신년운세 선물" 수요를 잡고, 받는 사람을 새 사용자로 들인다. 산 사람이 2027 신년운세를 웹에서 결제하면 선물 링크가 생기고, 받는 사람은 링크를 열어 자기 생년월일로 신년운세 전체를 받는다(가입 없이도 받고, 가입하면 이어진다).

| 기능 | 운영 상태 |
|---|---|
| 웹(그로블) 선물하기 · 선물 받기 · 보낸 선물 | 코드 완료, 운영 반영 전(마이그레이션 `0007_gifts.sql` 적용 필요) |
| 앱(인앱결제) · 토스 미니앱 | 제공하지 않음(진입점 숨김, 서버도 앱 출처의 선물 주문 거절) |

결정(2026-12, 사용자): 가격은 `report_newyear_2027` 과 같은 5,900원이고 그로블 결제창도 기존 상품 링크를 그대로 쓴다(새 그로블 상품·쿠폰·정산 설정 없음). 받기 전에는 기존 청약 철회·환불 규정대로 환불, 받은 뒤에는 열람이 시작된 것으로 보아 환불 제한. 웹에서만 판다.

## 사용자 흐름

| 화면 | 주소 | 들어오는 곳 |
|---|---|---|
| 선물하기 시트 | `/yearly/:profileId` 오른쪽 '부모님·친구에게 선물하기' 카드, `/store` 의 2027 신년운세 '선물하기' 버튼 | `GiftSheet` |
| 결제 완료(선물 링크) | `/payments/success` | 선물 주문의 결제 확인 |
| 보낸 선물 | `/my`, `/my/reports` 의 '보낸 선물' 카드 | 보낸 선물이 있을 때만 |
| 선물 받기 | `/gift/:token` → `/gift` | 받은 링크(하단 탭 없는 집중 화면) |

**산 사람**

1. 신년운세 화면이나 상점에서 '선물하기'를 누르면 시트가 열린다. 받는 분 호칭(선택, 20자), 메시지(선택, 100자, 한 줄), 보내는 사람 이름(선택, 20자)을 적는다. 보내는 사람 이름은 닉네임으로 미리 채우되, 이메일 가입의 기본 닉네임(이메일 앞부분)이면 비워 둔다. 프로필은 고르지 않는다.
2. 결제 버튼은 일반 구매와 같은 `usePurchase` 다. 게스트면 로그인으로 보내고(`next` 에 `gift=1`·`gift=<상품>` 을 붙여 돌아오면 시트를 다시 연다), 회원이면 `POST /orders { productId, gift }` → 그로블 결제창(같은 링크) → `/payments/success`.
3. 결제가 확정되면 결제 완료 화면이 '선물 결제가 끝났어요'와 선물 링크를 바로 만들어 보여 준다. 링크 복사, 링크 보내기(공용 공유 시트: 카카오톡은 `VITE_KAKAO_JS_KEY` 가 있을 때만, 그 밖에는 시스템 공유·링크 복사), 링크 다시 만들기. '확인'은 원래 화면으로(시트를 다시 여는 표시는 지운다).
4. 마이·보관함의 '보낸 선물'에서 상태(받기 전·받음·환불됨·기간 지남)와 기한을 보고, 받기 전이면 '선물 링크 보내기'로 링크를 다시 보거나 만든다. 결제 내역에는 '선물' 표시가 붙는다.

**받는 사람**

1. `/gift/<토큰>` 을 열면 토큰을 이 기기 저장소(`yd.giftToken`)로 옮기고 주소를 `/gift` 로 바꾼다. 사주 입력·가입 화면을 다녀와도 이어서 받고, 주소의 토큰이 화면 기록·분석 도구에 남지 않는다.
2. 보낸 사람 이름(없으면 '달달사주 회원이 보낸 선물'), 받는 분 호칭, 메시지, 상품 설명, 기한을 보인다. 메시지는 React 기본 이스케이프로 글자 그대로 보인다.
3. 저장한 사주가 있으면 고르고(하나뿐이거나 방금 입력했으면 미리 선택), 없으면 '내 생년월일 입력하기' → 기존 사주 입력 화면(`/profiles/new?save=1&next=/gift?picked=new`, 게스트 세션 자동 생성) → 돌아와서 '선물 받기'.
4. 회원은 바로 `/yearly/:profileId?year=2027` 로 간다. 게스트는 '선물을 받았어요'와 "가입하면 계정으로 그대로 이어져요" 안내, '2027 신년운세 보기'·'가입하고 이어 보기' 버튼을 보인다.
5. 받은 본인이 링크를 다시 열면 '받은 선물'과 신년운세 보기 버튼, 다른 사람이 열면 '이미 받은 선물이에요'(메시지 숨김), 환불된 선물·기간이 지난 선물은 받을 수 없다는 안내를 보인다. 기간이 지난 선물은 "환불은 보낸 분이 문의처로"라고 안내한다(문의처는 `SUPPORT_EMAIL` → `VITE_BIZ_EMAIL` 순서, 없으면 '서비스 안의 문의 안내').

## 관련 파일

| 구분 | 경로 |
|---|---|
| 계약 | `packages/shared/src/gift.ts`(`giftOptionSchema`, `giftLookupSchema`, `giftRedeemSchema`, DTO, `GIFT_TTL_DAYS`), `packages/shared/src/index.ts`(`orderCreateSchema.gift`, `OrderDto.gift`, `ProductDto.giftable`) |
| API | `apps/api/src/modules/gifts/service.ts`, `apps/api/src/modules/gifts/routes.ts`, `apps/api/src/modules/commerce/service.ts`(`isGiftOrder`, `fulfill` 의 선물 분기, `revokeOrder`·`releaseEntitlements`, `createOrder` 의 `gift`, `refund` 의 `GIFT_REDEEMED`), `apps/api/src/modules/commerce/catalog.ts`(`giftable`, `isGiftable`), `apps/api/src/modules/users/service.ts`(게스트 병합·탈퇴), `apps/api/src/modules/config/routes.ts`(`features.gift`) |
| 데이터 | `apps/api/src/db/schema.ts`(`gifts`), `apps/api/drizzle/0007_gifts.sql` |
| 웹 | `apps/web/src/lib/gift.ts`, `apps/web/src/components/GiftSheet.tsx`, `apps/web/src/components/GiftLinkPanel.tsx`(`GiftOrderLink`), `apps/web/src/components/SentGifts.tsx`, `apps/web/src/pages/GiftPage.tsx`, `YearlyPage.tsx`, `StorePage.tsx`, `PaymentResultPages.tsx`, `MyPage.tsx`, `ReportsPage.tsx`, `PaymentsPage.tsx`, `lib/payments/index.ts`, `hooks/usePurchase.ts`, `lib/analytics.ts`(토큰 가림), `lib/pageMeta.ts`(noindex) |
| 테스트 | `apps/api/test/gift.test.ts`(libSQL·`TEST_D1=1`), `apps/web/src/lib/__tests__/gift.test.ts`, `apps/web/src/pages/__tests__/GiftPage.test.tsx`, `e2e/gift.spec.ts` |

## API / 데이터 모델

요청·응답은 [../API.md](../API.md) 「선물하기」와 「커머스」의 `POST /orders`.

**`gifts`**(주문당 한 행, `gifts_order_uq`): `id`, `order_id`, `buyer_user_id`, `product_id`, `grants`(결제 시점 상품 grants 복사, 예 `["report:yearly:2027"]`), `token_hash`(SHA-256, 유니크, 링크를 만들기 전 null), `sender_label`, `recipient_label`, `message`, `status`(`pending`·`redeemed`·`refunded`), `expires_at`(결제 확정 + 90일), `redeemed_by_user_id`, `redeemed_profile_id`, `redeemed_at`, `created_at`, `updated_at`. 기간이 지난 `pending` 은 화면·API 에서 `expired` 로 보인다(DB 값은 그대로).

**주문**: 선물 주문은 `orders.metadata` 에 `gift: true` 를 두고 대상(`profileId` 등)을 저장하지 않는다. 호칭·메시지·보내는 사람 이름은 결제 전까지만 `metadata` 에 있다가 결제 확정 묶음에서 `gifts` 로 옮기고 주문에서는 지운다(결제 기록은 탈퇴 뒤 5년 남기 때문). 컬럼 추가는 없다.

**권한**: 받으면 받은 사람의 `entitlements` 에 `report:yearly:<받은 프로필>:<연도>` 를 `order_id = 선물 주문` 으로 넣는다. 그래서 환불 회수(`revokeOrder`)가 기존 방식 그대로 이 행을 지운다.

## 비즈니스 규칙 & 엣지케이스

**주문(`createOrder` 의 `gift`)**

- 회원만(게스트 403 `LOGIN_REQUIRED`). 선물할 수 있는 상품(`catalog.ts` 의 `giftable`, 지금은 `report_newyear_2027` 만)이 아니면 400.
- 요청 `Origin` 이 Capacitor 앱(`capacitor://localhost`, `http(s)://localhost`)이면 403 `GIFT_WEB_ONLY`("선물하기는 지금 이용할 수 없어요" — 앱 안에서 외부 결제를 안내하지 않는다). 인앱결제·토스 결제 스키마에는 선물 옵션이 없다.
- 이미 가진 콘텐츠 검사(`ALREADY_OWNED`)는 하지 않는다(받는 사람이 정해지지 않았다). 내 신년운세가 있어도 선물은 산다.
- 그로블 진행 중 결제 판정(`PAYMENT_IN_PROGRESS`)은 호칭·메시지·보내는 사람 이름까지 같아야 같은 결제로 본다. 엄마·아빠에게 따로 보내는 선물은 다른 주문이다.
- 가격·결제창·금액 검증·웹훅 처리는 일반 주문과 같다(가격 고정, 서버 카탈로그 금액).

**결제 확정(`settle` → `fulfill`)**: 산 사람에게 권한·질문권을 주지 않고 같은 `atomic` 묶음에서 선물 행을 만든다(`onConflictDoNothing`, 주문 유니크). 지급 알림(리포트 미리 만들기)은 받을 때 보낸다.

**링크**: 32바이트 난수(base64url 43자). DB 에는 해시만 있어 서버가 같은 링크를 다시 보여 줄 수 없다. 그래서 웹은 방금 만든 링크를 그 탭의 `sessionStorage` 에만 기억하고, 잃어버렸으면 '링크 다시 만들기'로 새 토큰을 만든다(전 링크는 404, 확인을 받는다). 받기 전(`pending`·기간 안)일 때만 만든다. 토큰은 API 요청 본문으로만 보내고(요청 로그·URL 에 남지 않게), `/gifts/lookup`·`/gifts/redeem` 은 접속 IP 당 60초 10회로 제한한다. 분석 도구에는 `/gift/_` 로 가린 주소만 보내고 Meta·카카오 픽셀 PageView 는 보내지 않는다. `/gift` 는 noindex·robots Disallow.

**받기(`redeem`)**: 로그인 또는 게스트 토큰 필요, 내 프로필만(남의 것 400). 같은 사주로 이미 그 연도 신년운세가 있으면 409 `ALREADY_OWNED`(선물은 그대로 남아 다른 사주로 받을 수 있다). `atomic` guard 가 실행 시점에 "선물이 대기·같은 토큰·기한 전", "주문이 paid", "같은 권한 없음"을 다시 확인하므로 여러 사람·여러 사주로 동시에 받아도 한 번만 지급되고, 링크 다시 만들기·환불과 겹쳐도 어긋나지 않는다. 받은 본인이 다시 부르면 처음 결과를 돌려준다. 산 사람이 자기 다른 사주로 받는 것도 막지 않는다.

**환불**

| 경우 | 처리 |
|---|---|
| 받기 전, 그로블 판매자 화면에서 환불 | `payment.refunded` 웹훅 → `revokeOrder` → 선물 `refunded`, 링크로 받기 409 `GIFT_REFUNDED` |
| 받기 전, 관리자 API(토스·포트원·mock) | 결제 취소 후 같은 회수. 그로블 주문은 기존대로 400(판매자 화면에서 환불) |
| 받은 뒤, 관리자 API | 409 `GIFT_REDEEMED` — 열람이 시작된 콘텐츠라 환불하지 않는다(약관 제5조 ⑦) |
| 받은 뒤, 운영자가 그로블에서 환불(장애 등 예외) | 웹훅이 받은 사람의 권한을 지우고 선물 `refunded`. 회수는 권한 행 주인 기준으로 '같은 키를 주는 다른 유효 주문'을 찾는다(받은 사람이 따로 산 신년 패키지가 있으면 그 주문으로 넘긴다) |
| 기간(90일)이 지나도록 받지 않음 | 받기 불가. 환불은 보낸 사람이 문의처로 요청(운영자가 그로블에서 환불) |

**계정**: 게스트로 받은 뒤 같은 기기에서 가입하면 같은 계정으로 전환되어 그대로 남는다. 기존 회원으로 로그인하면 게스트 병합(`mergeGuestInto`)이 받은 권한(회원이 같은 키를 이미 가졌으면 회원 것을 남김)과 선물의 받은 사람을 회원으로 옮긴다. 산 사람이 탈퇴하면 선물의 호칭·메시지·보내는 사람 이름과 결제 전 선물 주문의 같은 값을 지우고, 받기 전 선물은 그대로 받을 수 있다.

**개인정보**: 호칭·메시지는 사용자가 쓴 글이라 로그·운영 알림에 넣지 않는다(테스트가 console 출력을 확인한다). 공개 정보에는 산 사람의 이메일·계정 ID 가 없다. 처리방침 1번 ③에 선물 호칭·메시지를 적었다.

## 운영 반영 전 할 일

1. `npm run db:migrate:remote -w @saju/api` 로 `0007_gifts.sql` 을 운영 D1 에 적용한 뒤 배포한다(새 테이블과 인덱스만 만든다).
2. 그로블 설정은 바꾸지 않는다. 선물 주문도 `report_newyear_2027` 의 기존 결제창·같은 금액을 쓴다.
3. 배포 뒤 mock 이 아닌 운영에서 소액 확인이 필요하면 실제 결제 1건 → 받기 → 그로블 환불은 받기 전 단계에서 확인한다.

## 주의사항 / 알려진 이슈

1. 2028 신년운세 상품을 추가할 때(2027-09-30 까지) 선물로도 팔려면 카탈로그에 `giftable: true` 를 함께 넣는다. 받는 사람의 신년운세 연도는 선물 행의 `grants` 를 따른다.
2. 링크는 받을 사람만 알아야 한다. 링크를 가진 사람은 누구나 받을 수 있다(본인 확인 없음). 잘못 보냈으면 받기 전 '링크 다시 만들기'로 전 링크를 끊는다.
3. 앱 출처 판정은 `Origin` 헤더 기준이다. 앱 화면에는 진입점이 없어 정상 경로로는 오지 않는다.
