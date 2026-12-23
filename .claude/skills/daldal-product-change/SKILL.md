---
name: daldal-product-change
description: 달달사주 유료 상품을 추가·수정·삭제할 때(이름·설명·가격·지급 권한·질문권 수·구매 한도·배지·스토어 상품 ID) 함께 바꿔야 하는 곳과 지켜야 할 가격 원칙. catalog.ts 를 건드리거나 "상품 추가", "가격 바꿔", "상품 설명 수정", "신년운세 2028", "질문권 팩", "결제창 연결" 같은 요청이 오면 반드시 이 스킬을 먼저 읽는다. 결제창 링크·문서·화면 테스트가 한꺼번에 어긋나기 쉬운 작업이다.
---

# 상품·가격 바꾸기

상품의 기준은 서버의 `apps/api/src/modules/commerce/catalog.ts` 하나다. 서버가 기동하거나 마이그레이션할 때 DB 에 upsert 되고, 웹은 `/api/v1/products` 응답으로 상품을 그린다. 금액을 웹에서 정하거나 웹에서 가리는 방식으로 만들지 않는다.

## 먼저 지킬 원칙(운영자 결정)

- **가격은 고정이다.** 정가 취소선, 할인 배지, 기한 있는 가격을 쓰지 않는다. 가격 인상도 하지 않는다(2027 신년운세도 5,900원). 정가·할인 마감 필드는 타입과 DB 에서 지웠으니 다시 만들지 않는다.
- **근거 없는 배지 금지.** '인기'·'추천'·'베스트'처럼 판매 수치 근거가 없는 배지를 달지 않는다. 지금은 배지가 달린 상품이 없다(마지막으로 남았던 사실 정보 배지 '계정당 1회'는 2026-12-23 에 미니 리포트의 구매 한도와 함께 없앴다).
- **크레딧(가상 화폐) 제도는 없다.** 리포트는 상품별로 결제하고, AI 상담·꿈풀이만 질문권을 쓴다.
- **구독 상품은 없다.** `type: 'subscription'` 을 새로 만들지 않는다.
- 결정 기록: `docs/decisions/2026-11-fixed-prices-no-discount.md`, `2026-12-no-credit-currency.md`, `2026-10-one-time-products-only.md`.

이 원칙과 충돌하는 요청이면 구현하기 전에 운영자에게 충돌을 알리고 확인받는다.

## 함께 바꿀 곳

| 위치 | 할 일 |
|---|---|
| `apps/api/src/modules/commerce/catalog.ts` | 상품 항목. `grants` 템플릿 규칙은 파일 머리 주석을 따른다. `perUserLimit` 이 있는 상품은 `atomic()` 구매 한도 guard 를 거친다(2026-12-23 부터 한도가 있는 상품은 없고 장치만 남아 있다). 두 사람을 정해야만 사는 상품(`report:compat_mini`)은 `requiresPair` 로 주문 단계에서 막는다 |
| 그로블 결제창 + 비밀 값 `GROBLE_PRODUCT_LINKS` | 그로블은 결제창마다 가격이 고정이다. 새 상품이나 가격 변경은 운영자가 그로블에서 결제창을 새로 만들고, `상품ID=링크` 를 비밀 값에 추가해야 한다. 연결 안 된 상품은 주문 때 501 이다. **그로블의 기존 상품·정산·쿠폰 설정은 건드리지 않고, 판매자 화면도 열지 않는다.** 운영자 할 일로 보고에 적는다 |
| 그로블 결제창 설명 | 상품 설명을 바꾸면 결제창 설명 문구도 맞춰야 할 수 있다. 운영자 할 일로 적는다 |
| `apps/api/src/modules/commerce/tossCatalog.ts` | 토스 미니앱(보류) 상품 연결. 새 상품이면 연결 여부를 정한다 |
| `iosProductId`·`androidProductId` | 형식 `com.daldalsaju.*` / 상품 ID. 스토어 등록은 운영자 몫 |
| `apps/web/src/components/productCards.ts` | 첫 화면 상품 카드 그림 키. 새 카드면 `assets/cards/<키>.webp`(세로 3:4) |
| `apps/web/src/i18n/ko.json` | 잠금 버튼(`paywall.ctaProduct`)·결제 시트·상점 문구에 상품 이름이나 가격이 들어간 곳 |
| 잠금 범위 | 리포트 상품이면 서버 `buildBasicReading`(`modules/interpretation/reading.ts`)과 `reports` 서비스가 어느 섹션을 여는지 맞춘다. 유료 범위는 서버에서 잘라 응답한다 |
| 테스트 | `apps/api/test/commerce-rules.test.ts`·`api.test.ts`·`groble.test.ts`, 웹 `StorePage.test.tsx`, E2E `e2e/store.spec.ts`·`purchase.spec.ts`. 상품 ID·가격·개수를 문자열로 검사하는 곳을 `grep -rn "<상품ID>\|<가격>"` 으로 찾는다 |
| 문서 | `docs/PRD.md` §3 상품표, `docs/features/payments.md`, 리포트면 `docs/features/reports.md`, 궁합 상품이면 `docs/features/compatibility.md`, `docs/PAYMENTS.md` 상품 표, `docs/COSTS.md` 상품별 마진, `docs/API.md` |

## 신년운세 해마다 추가

신년운세는 연도별 상품(`report_newyear_<YYYY>`, grant `report:yearly:<YYYY>`)이다. 2027년분만 있고, **2027-09-30 까지 2028년 상품과 그로블 결제창을 추가**해야 한다(`docs/features/reports.md`). 가격은 그대로 5,900원이다.

## 확인 순서

1. 위 표에서 해당 줄을 모두 고친다.
2. `npm run typecheck && npm test`, 그리고 `npx playwright test e2e/store.spec.ts e2e/purchase.spec.ts`.
3. `daldal-release` 스킬로 커밋·배포한다.
4. 운영에서 `curl -s https://daldalsaju.com/api/v1/products` 로 이름·가격·설명을 확인한다.
5. 상점·결제 시트 화면이 바뀌었으므로 `daldal-screens-sync` 스킬로 디자인 아티팩트를 갱신한다.
6. 보고에 운영자 할 일(그로블 결제창 생성·링크 비밀 값 추가·결제창 설명·스토어 상품 등록)을 따로 적는다.
