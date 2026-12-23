# 궁합

> 기준일: 2026-12-23. `feat/cloudflare` 작업 트리의 코드를 기준으로 적었다. 이 문서는 [FEATURES.md](../FEATURES.md) §5 를 대체한다. 유료 궁합 리포트 본문(`/reports/:id`)의 생성·AI 다듬기 규칙은 [reports.md](reports.md)에 있다.

## 목적

저장한 두 사람의 사주로 궁합 점수와 요약을 무료로 보여 주고, 상세 풀이와 궁합 리포트를 유료(`report_compat` 5,900원, 또는 2027 신년 패키지의 궁합 1회권)로 연다. 2026-12-23 부터 두 사람의 관계 유형(연인·부부, 가족, 친구, 직장 동료, 상사, 최애·캐릭터)을 골라 볼 수 있고, 관계 유형에 맞춘 '궁합 핵심' 섹션 하나는 관계별 미니 궁합(`report_compat_mini` 990원)으로 연다. 무료 화면과 궁합 핵심은 규칙 기반이며 AI 를 쓰지 않는다. 결정 기록: [../decisions/2026-12-mini-per-person-and-relation-compat.md](../decisions/2026-12-mini-per-person-and-relation-compat.md).

운영 상태: **운영 중**. 궁합 초대 링크(아래 절)도 운영 중이다(마이그레이션 `0008_compat_invites.sql` 운영 D1 적용 확인, 2026-12-14). 관계 유형별 풀이와 관계별 미니 궁합(2026-12-23)도 운영에 배포했다. 그로블 결제창을 연결하기 전에는 미니 궁합 주문이 501 이다(연결 여부 확인 필요).

## 사용자 흐름

1. 하단 탭 '궁합', 전체 운세 메뉴, 첫 화면·전체 운세의 '사주 궁합' 상품 카드, 결과 화면 링크에서 `/compatibility` 로 들어온다. 쿼리 `?a=&b=` 로 두 사람을 지정할 수 있다.
2. 첫 사람(`a`)은 쿼리가 없으면 대표 프로필(없으면 첫 프로필)이다. 상대(`b`)를 고르는 시트에서 프로필을 고르거나 새로 추가한다(관계 기본값 '연인'(`relation=lover`), `next=/compatibility`). 프로필이 하나도 없으면 본인 사주 추가로 안내한다.
3. 두 사람이 정해지면 `POST /compatibility` 로 점수·등급·한 줄·항목별 점수(성격·끌림·안정·보완)와 섹션을 받는다. 상대를 고르면 두 사람 고르기 카드 아래에 '어떤 관계로 볼까요?' 칩 6개(연인·부부, 가족, 친구, 직장 동료, 상사, 최애·캐릭터)가 나온다(`role="radiogroup"`, 2026-12-23). 처음에는 서버가 상대 사주의 관계에서 정한 유형(응답의 `lens`)이 골라져 있고, 칩을 누르면 고른 값을 주소의 `lens` 매개변수에 두고 결과를 다시 받는다. 점수·등급·항목별 점수는 두 사람의 사주만으로 정해지고 관계 유형에 따라 달라지지 않는다. 관계 유형은 '궁합 핵심' 섹션의 내용과 상세 섹션의 연애 문장을 바꾼다(아래 「관계 유형과 궁합 핵심」).
4. 잠금 카드는 상품마다 첫 카드만 크게 그린다(궁합 핵심 한 장, 상세 궁합 한 장. 나머지 상세 섹션은 작은 잠금 표시).
   - **'궁합 핵심' 잠금 카드**: 버튼에 '관계별 미니 궁합 열기 · 990원'처럼 상품 이름과 가격을 적는다. 누르면 1회권 확인 없이 바로 결제 시트를 열고, 시트에는 관계별 미니 궁합, 사주 궁합 리포트, 대상 연도의 신년 패키지가 이 차례로 나온다(맨 앞 상품이 골라져 있다).
   - **상세 궁합 잠금 카드**: 누르면 먼저 지갑(`GET /wallet`)에서 궁합 1회권 수를 본다. 1회권이 있으면 "궁합 1회권 n장을 가지고 있어요. A × B 궁합에 1장을 쓰면 …" 확인 시트를 띄우고, '1회권 1장 쓰기'를 누르면 `POST /reports { type: 'compatibility' }` 가 1회권을 써서 두 사람 조합을 연다. "궁합 1회권을 사용했어요" 알림을 띄운 뒤 화면을 다시 불러온다. 1회권이 없으면 요청 없이 결제 시트(궁합 리포트 + 대상 연도의 신년 패키지 `bundle_newyear_<targetFortuneYear()>`, 그해 상품이 없으면 빠짐)를 연다. 확인 뒤 1회권이 그사이 없어졌으면 402 가 오고 결제 시트를 연다.
5. 결제 뒤에는 `/compatibility?a=&b=` 로 돌아온다(관계 유형을 골랐으면 `&lens=` 도 함께). 상세 궁합 잠금이 풀리면 '궁합 리포트 전체' 카드(`OpenReportCard`)가 붙고, 여기서 리포트를 연다.
6. 공유 버튼은 "우리 둘, 어디가 잘 맞을까요?" 문구와 `/compatibility` 링크를 보낸다(링크 문구에는 두 사람의 이름을 넣지 않는다). 생년월일은 넣지 않는다. 카카오톡 공유(`VITE_KAKAO_JS_KEY` 가 있는 웹 빌드에서만 보인다, 2026-12-09 에 켰다)·링크 복사·시스템 공유·이미지 저장이 된다. 이미지 저장은 두 사람의 이름(화면에 보이는 그대로)·점수·등급·한 줄 결론을 담은 1080×1920 궁합 카드를 만들고, 받은 사람은 `/compatibility?ref=card_compat` 로 들어온다([ads-analytics.md](ads-analytics.md) 공유).

7. 궁합 상담사는 '연'(緣, 인연. 붉은 실을 든 여성 그림, AI 상담사)이다. 두 사람 고르기 카드 맨 위에 동그란 사진·이름·'두 사람의 사주로 궁합을 풀어 드리는 AI 상담사'(`CounselorIntro`)를 둔다. 점수·풀이는 지금처럼 규칙 기반이고, 상담사는 화면의 얼굴과 이름이다. 첫 화면·전체 운세의 '사주 궁합' 상품 카드 그림(`assets/cards/compat.webp`)도 연 그림이다. 상담사 전체: [ask.md](ask.md) '상담사', 그림 규칙: [../COUNSELOR_ART.md](../COUNSELOR_ART.md).

## 관련 파일

| 구분 | 경로 |
|---|---|
| 화면 | `apps/web/src/pages/CompatibilityPage.tsx`, `apps/web/src/pages/compat/CategoryScores.tsx`(분야별 점수 목록), `apps/web/src/components/Counselor.tsx`(상담사 연) |
| 컴포넌트 | `apps/web/src/components/ReadingSection.tsx`(`ReadingSectionCard`), `apps/web/src/components/PaywallSheet.tsx`, `apps/web/src/components/OpenReportCard.tsx`, `apps/web/src/components/ShareSheet.tsx` |
| API | `apps/api/src/modules/compatibility/routes.ts` |
| 문장 | `apps/api/src/modules/interpretation/reading.ts`(`buildCompatibilitySections`, `compatLensSection`, `CompatOptions`, `COMPAT_GRADE_LABEL`), `apps/api/src/modules/interpretation/content/compatLens.ts`(관계 유형별 궁합 핵심 글) |
| 권한 | `apps/api/src/modules/reports/service.ts`(`compatUnlocked`, `compatMiniUnlocked`, `create` 의 `compatibility` 분기), `apps/api/src/modules/commerce/rules.ts`(`compatKey`, `compatMiniKey`, `requiresPair`, `entitlementKeys`), `apps/api/src/modules/commerce/entitlements.ts`(`ownsAllGrants`, `redeemTicket`), `apps/api/src/modules/commerce/catalog.ts`(`report_compat`, `report_compat_mini`) |
| 계산 엔진 | `packages/saju-core/src/compatibility.ts`(`calculateCompatibility`) |
| 계약 | `packages/shared/src/compatibility.ts`(`compatibilityRequestSchema`, `CompatibilityDto`), `packages/shared/src/profile.ts`(`COMPAT_LENSES`, `COMPAT_LENS_LABEL`, `compatLensOf`) |
| 테스트 | `apps/api/test/compat-mini.test.ts`(관계 유형 정하기, 미니 궁합 구매·잠금 규칙, 7개), `apps/api/test/plain-daily-yearly.test.ts`(관계 유형별 섹션 순서와 잠금 상품), `apps/api/test/plain-tone.test.ts`(`compatLens.ts` 문체 검사), `apps/web/src/pages/__tests__/StorePage.test.tsx`(상점에서 미니 궁합을 고르면 궁합 화면으로 보냄), `apps/api/test/api.test.ts`('비회원 궁합', '신년 패키지 → 신년운세 + 궁합 1회권 사용'), `apps/api/test/report-polish.test.ts`('신년 패키지 · 궁합 1회권'), `apps/api/test/profile-report-fixes.test.ts`('궁합 리포트: 두 사람 순서'), `e2e/compatibility.spec.ts` |

## API / 데이터 모델

| 엔드포인트 | 인증 | 비고 |
|---|---|---|
| `POST /compatibility` | opt | 양쪽 각각 `profileId` 또는 `birth`(+`name`), 선택 `lens`(`romance`·`family`·`friend`·`work`·`boss`·`fan`). 프로필 ID 를 쓰면 토큰이 필요하고 소유자만. 같은 프로필 ID 두 번은 400. 응답 `lens` 는 실제로 쓴 관계 유형이다 |
| `POST /orders { productId: 'report_compat_mini', profileId, partnerProfileId }` | ✓(회원) | 관계별 미니 궁합 주문. 두 사람이 모두 있어야 한다(없거나 같으면 400). [payments.md](payments.md) |
| `POST /reports { type: 'compatibility', profileId, partnerProfileId }` | ✓ | 1회권 사용과 리포트 생성. [reports.md](reports.md) |

요청·응답 형식은 [API.md 「사주 · 운세 · 궁합」](../API.md), 점수 산식(일간 관계·일지(배우자궁) 관계·띠 관계·오행 보완·용신 보완·배우자성)은 [SAJU_ENGINE.md §3](../SAJU_ENGINE.md)을 본다.

권한 키는 두 프로필 ID 를 정렬해 만든 `report:compatibility:<작은 ID>:<큰 ID>` 다(`compatKey`). 그래서 A×B 와 B×A 는 같은 권한으로 열린다. 궁합 리포트도 두 순서를 같은 리포트로 본다. 저장 행은 처음 만든 순서(누구의 입장에서 쓴 풀이인지)를 그대로 두고, 반대 순서로 열면 그 저장본을 돌려준다. 상대가 정해지지 않은 구매는 `ticket:compatibility:<주문 ID>` 1회권으로 지급된다. 관계별 미니 궁합의 권한 키도 같은 방식으로 정렬한 `report:compat_mini:<작은 ID>:<큰 ID>` 다(`compatMiniKey`). 미니 궁합에는 1회권이 없다.

## 비즈니스 규칙 & 엣지케이스

### 무료·유료 경계

| 범위 | 무료 | 미니 궁합 권한만 있을 때 | 궁합 리포트 권한이 있을 때 |
|---|---|---|
| 점수(100점 만점)·등급·한 줄, 항목별 점수 4개 | 공개 | 공개 | 공개 |
| 한눈에 보는 궁합(`summary`) | 공개. 긍정 요인 2개까지를 문장으로 쓴다 | 공개 | 공개 |
| 궁합 핵심(`lens`, 제목 예: '상사 궁합 핵심') | 제목·한 줄 요약 + 첫 문단 80자까지(`unlockProductId: report_compat_mini`) | 공개 | 공개 |
| 서로 끌리는 이유(연인·부부가 아니면 '잘 맞는 이유')·함께 조심할 점·더 좋은 관계를 위한 조언(`strengths`·`cautions`·`advice`) | 제목·한 줄 요약 + 첫 문단 80자까지(`unlockProductId: report_compat`) | 무료와 같음 | 공개 |
| 근거(`result.factors`) | 긍정 요인 2개까지만 응답에 담는다 | 무료와 같음 | 전부 |
| 궁합 리포트 본문(`/reports/:id`) | 없음 | 없음 | 공개 |

- 근거를 2개로 자르는 이유는, 잠긴 섹션의 본문과 같은 내용이 근거 목록으로 새지 않게 하려는 것이다. 무료 요약에 쓴 긍정 요인과 같은 범위만 보낸다.
- 점수는 달달사주 자체 지표라고 화면에 한 번 밝힌다([PLAIN_KOREAN.md §4](../PLAIN_KOREAN.md)).
- 섹션 순서는 `summary`, `lens`, `strengths`, `cautions`, `advice` 다. 응답의 `locked` 는 상세 궁합(뒤 세 섹션)이 잠겼는지만 말하고, 궁합 핵심의 잠금은 그 섹션의 `locked` 로 본다.

### 관계 유형과 궁합 핵심 (2026-12-23)

같은 두 사람이라도 연인인지 상사인지에 따라 읽을 내용이 다르다고 보고, 관계 유형(`CompatLens`)마다 다른 풀이를 쓴다.

| 관계 유형(`lens`) | 화면 이름 | 이 유형으로 이어지는 사주 관계(`compatLensOf`) |
|---|---|---|
| `romance` | 연인·부부 | 배우자(`spouse`), 연인(`lover`), 예전 값 `partner` |
| `family` | 가족 | 부모(`parent`), 자녀(`child`), 형제자매(`sibling`), 예전 값 `family` |
| `friend` | 친구 | 친구(`friend`) |
| `work` | 직장 동료 | 동료(`colleague`) |
| `boss` | 상사 | 상사(`boss`) |
| `fan` | 최애·캐릭터 | 최애·캐릭터(`character`) |

- **유형 정하기**(`compatibility/routes.ts`): 요청에 `lens` 가 있으면 그 값을 쓴다. 없으면 상대 사주의 관계에서 정하고, 정할 수 없으면(본인, 직접 입력, 비회원 생년월일 요청) `romance` 다. 뒤쪽(B)이 본인(`self`)이고 앞쪽(A)이 본인이 아니면 앞쪽의 관계를 쓰고(`swap`), 이때 풀이도 본인이 보는 쪽이 되게 방향을 바꾼다. 풀이는 늘 '보는 쪽 → 상대(상사·최애 등)' 방향으로 쓴다.
- **사주 관계**: 저장한 사주의 관계에 상사(`boss`)와 최애·캐릭터(`character`)를 더했다([saju.md](saju.md)). 최애·캐릭터는 사용자가 생년월일을 직접 입력한 사주다. 달달사주는 유명인·캐릭터 목록을 제공하지 않는다.
- **궁합 핵심 섹션**(`reading.ts` 의 `compatLensSection`, 글은 `content/compatLens.ts`): 제목은 '<관계 유형 이름> 궁합 핵심'이다. 문단은 네 개로, ① 두 사람 일간 오행의 관계(같은 오행, 내가 상대를 생함, 내가 상대를 극함, 상대가 나를 극함, 상대가 나를 생함의 다섯 가지)를 관계 유형에 맞춘 역할 풀이, ② 그 구도에서 권하는 일, ③ 성향 점수(`categories.personality`) 구간에 따른 잘 맞는 점, ④ 생활 점수(`categories.stability`) 구간에 따른 조심할 점이다. 그 아래에 바로 해 볼 수 있는 일 세 가지(`tips`)가 붙는다. 글 안의 두 사람 이름에는 받침에 맞는 조사를 붙인다(`fillPeople`).
- **달달사주 기준 표시**: 오행 관계를 관계 유형별 역할로 풀이한 것은 전통 명리학의 정해진 풀이가 아니라 달달사주 기준이다. 섹션의 근거 줄(`basis`)에 "두 사람 일간 오행의 상생·상극 관계와 궁합 점수의 성향·생활 항목을 관계 유형에 맞춰 풀이한 달달사주 기준"이라고 밝힌다. 최애·캐릭터 유형에는 "입력한 생년월일이 실제와 다르면 결과도 달라져요"를 덧붙인다. `compatLens.ts` 는 문체 검사(`plain-tone.test.ts`) 대상이다.
- **상세 섹션의 연애 문장**: 연인·부부가 아닌 유형에서는 `strengths` 의 끌림 문단과 `advice` 의 '서로의 연애 방식' 문장·목차를 빼고, `strengths` 제목을 '서로 끌리는 이유' 대신 '잘 맞는 이유'로 쓴다.
- **화면**: 고른 유형은 주소의 `lens` 매개변수에만 둔다(저장한 사주의 관계를 바꾸지 않는다). 주소에 값이 없으면 서버가 정한 유형이 골라진 것으로 보인다.

### 권한과 1회권

- **잠금 해제 조건**: 로그인한 사용자가 두 사람 모두 **프로필 ID** 로 요청하고, 그 조합의 권한이 있거나 `commerce.isPremium` 이 참(관리자 계정 등, [ask.md](ask.md) 「관리자는 모든 기능을 연다」)일 때만 풀린다. 한쪽이라도 `birth` 로 보내면 산 사람이라도 언제나 잠긴 응답이다. 웹 화면은 저장한 프로필만 쓴다.
- **궁합 핵심이 열리는 조건**(`compatMiniUnlocked`): 위 조건으로 상세 궁합이 열렸거나(같은 두 사람의 궁합 리포트 권한, 관리자 계정), 그 조합의 미니 궁합 권한(`report:compat_mini:<a>:<b>`)이 있을 때다. 권한은 두 사람 조합에 걸리므로 관계 유형을 바꿔 봐도 열린 채이고, 다른 조합은 잠긴 채다. 미니 궁합 권한만으로는 상세 섹션과 근거 목록, 궁합 리포트가 열리지 않는다.
- **미니 궁합을 사는 규칙**: 두 사람을 정해야만 살 수 있다(`requiresPair`). 주문에 두 사람이 없거나 같은 사람이면 400 이고, 남의 사주면 주문할 수 없다. 사주 없이 먼저 결제하거나 1회권으로 맡아 두는 경로가 없다. 같은 조합의 미니 궁합이나 사주 궁합 리포트 권한을 이미 가졌으면 409 `ALREADY_OWNED` 다(`ownsAllGrants`). 이 검사는 권한 행만 보므로 관리자 계정은 궁합 핵심이 이미 열려 있어도 주문이 거절되지 않는다. 계정당 구매 한도는 없고 두 사람 조합마다 따로 산다. 저장되는 리포트(보관함 문서)와 결제 직후 미리 만들기는 없다.
- **상점에서 고르면**: 상점 목록에도 나오지만, 고르고 결제 버튼을 누르면 결제하지 않고 "관계별 미니 궁합은 궁합 화면에서 두 사람을 고른 뒤 살 수 있어요" 안내와 함께 `/compatibility` 로 보낸다(`StorePage.tsx`).
- **결제창 연결**: 웹 결제는 그로블 결제창이 `GROBLE_PRODUCT_LINKS` 에 연결돼 있어야 한다. 연결 전에는 운영에서 주문이 501 이다([payments.md](payments.md) 알려진 이슈 21번).
- **궁합 화면에서 사면**: 주문에 두 사람이 들어가므로 그 조합에 바로 권한이 걸리고, 결제 확정 직후 주문의 순서(`profileId` → `partnerProfileId`)대로 리포트를 미리 만든다.
- **상점에서 사거나 패키지로 받으면**: 상대가 정해지지 않아 1회권으로 지급된다. 신년 패키지는 궁합 화면 결제 시트에서 사도 상대를 넘기지 않으므로 1회권이다. 1회권은 처음으로 잠긴 궁합을 열 때(`POST /reports`) 가장 오래된 것부터 하나 쓰이고 실제 권한으로 바뀐다(`redeemTicket`, `atomic()` 으로 같은 1회권을 두 요청이 쓰지 못하게 한다).
- **1회권은 확인을 받고 쓴다**: 잠금을 눌렀을 때 1회권이 있으면 어느 두 사람에게 쓸지 화면이 먼저 묻는다. 한 번 쓴 1회권은 다른 조합으로 옮길 수 없다.
- **이미 열린 조합**은 1회권을 쓰지 않는다. 1회권이 없을 때는 동시에 다른 요청이 방금 연 경우를 대비해 권한을 한 번 더 확인한다.
- 같은 사람끼리는 리포트를 만들 수 없다(400). 화면의 고르기 시트도 이미 고른 사람을 목록에서 뺀다.
- 결제는 회원만 할 수 있다. 1회권 사용(`POST /reports`)은 결제가 아니므로 토큰만 있으면 된다.

## 궁합 초대 링크

> 2026-12-03 추가. 상대의 생년월일을 몰라도 링크 하나로 상대가 자기 생년월일만 넣으면 두 사람 모두 궁합 결과를 본다(한 명이 쓰면 한 명이 더 들어온다).

**사용자 결정(2026-12)**: 받는 사람은 "입력한 생년월일로 계산한 궁합 결과(점수·풀이)가 초대한 사람에게도 보여요. 생년월일과 사주 원국은 보이지 않아요."에 동의해야 진행한다. 상대의 생년월일·태어난 시각·원국은 어느 쪽에도 보여 주지 않는다(API 응답에도 넣지 않는다). 유료 궁합 리포트는 이번 범위에서 뺐다(상대의 사주가 내 계정에 없다).

### 흐름

| 화면 | 주소 | 비고 |
|---|---|---|
| 진입 카드·만들기 시트 | `/compatibility` 의 '상대에게 링크 보내기' | 결과 아래(PC 도 같은 모바일 화면). 토스 빌드에서는 숨긴다 |
| 초대로 본 궁합 목록 | `/compatibility` 의 '초대로 본 궁합' | 받은 초대·보낸 초대가 하나라도 있을 때만 |
| 초대 받기 | `/invite/:token` → `/invite` | 하단 탭 없는 집중 화면(`App.tsx` 의 `TabLayout` 밖) |
| 결과 | `/compatibility/invites/:id` | 두 사람 모두. 하단 탭 있음 |

**초대한 사람**(로그인 또는 게스트, 저장한 사주가 있어야 한다)

1. 궁합 화면에서 첫 사람(`a`, 기본은 대표 사주)을 고른 상태로 '초대 링크 만들기'를 누른다. 시트에 '초대에 쓸 내 사주'와 '상대 화면에 보일 내 이름(선택, 20자)'이 있다. 이름은 닉네임으로 미리 채우되, 이메일 가입의 기본 닉네임(이메일 앞부분)이면 비워 둔다(`lib/compatInvite.ts` 의 `defaultInviterLabel`).
2. '링크 만들기' → `POST /compat-invites` → 링크·링크 복사·링크 보내기(공용 공유 시트, 카카오톡은 키가 있을 때만)·기한. 공유 문구는 "우리 둘의 궁합을 같이 볼까요? 링크를 열고 생년월일을 입력하면 궁합 결과를 함께 볼 수 있어요."로 이름·일주를 넣지 않는다.
3. 목록의 연결 전 초대는 '링크 보기'(이 탭에서 만든 링크면 그대로, 아니면 '링크 다시 만들기' — 전 링크는 열리지 않는다, 확인을 받는다)와 '지우기'. 연결되면 상대가 적은 이름(없으면 '상대')과 '결과 보기'. 받은 사람이 공유를 그만두면 '공유가 끝난 초대'로 남고 결과는 열리지 않는다.

**받은 사람**(게스트 가능)

1. `/invite/<토큰>` 을 열면 토큰을 이 기기 저장소(`yd.inviteToken`)로 옮기고 주소를 `/invite` 로 바꾼다(사주 입력·로그인을 다녀와도 이어서 받고, 주소의 토큰이 기록·분석 도구에 남지 않는다).
2. 초대한 분 이름(없으면 '달달사주 회원이 궁합을 보자고 초대했어요'), 설명, "상대의 생년월일과 사주 원국은 두 사람 모두에게 보이지 않아요" 안내를 보인다.
3. 저장한 사주가 있으면 고르고(하나뿐이거나 방금 입력했으면 미리 선택), 없으면 '내 생년월일 입력하기' → 기존 사주 입력 화면(`/profiles/new?save=1&relation=self&next=/invite?picked=new`, 게스트 세션 자동 생성) → 돌아온다. 사주는 받은 사람의 계정에 저장된다(받은 사람 본인 데이터).
4. '초대한 분 화면에 보일 내 이름(선택, 20자)' — 비워 두면 '상대'로 보인다. 동의 문구와 '(필수) 위 내용에 동의해요' 체크가 있어야 '궁합 보기'가 눌린다. 서버도 `consent: true` 가 없으면 400 이다.
5. 받으면 토큰을 지우고 결과 화면으로 간다. 결과 화면에는 '공유 그만두기', '내 사주 보기', 게스트면 "가입하면 계정으로 이어져요"와 '가입하고 이어 보기'가 있다.
6. 같은 링크를 다시 열면 연결한 본인은 '궁합 결과 보기', 초대한 본인은 '내가 보낸 초대예요', 다른 사람은 '이미 다른 분이 연결한 초대예요'(초대한 분 이름도 숨김), 공유가 끝났거나 기간이 지났으면 그 안내를 보인다.

### 결과에 담는 것

결과는 볼 때마다 서버가 양쪽 사주로 계산한다(`calculateCompatibility`, `buildCompatibilitySections`). 초대 궁합은 관계 유형을 고르지 않는다. 늘 `romance` 로, 모든 유료 섹션을 잠근 채 만들고(`INVITE_VIEW`) 잠긴 섹션은 응답에서 뺀다. 보는 사람이 `a`(내 사주 이름), 상대가 `b`(상대가 적은 이름, 없으면 '상대')다.

| 담는 것 | 빼는 것 |
|---|---|
| 점수·등급·항목별 점수 4개, 등급 이름, 한 줄 평, 무료 섹션('한눈에 보는 궁합') | 두 사람의 `chart`·`dayPillar`·`zodiac`(일반 궁합 응답 `CompatibilityDto` 의 a·b), 근거 목록 `factors`, 섹션의 `basis`(일간 글자가 들어 있다), 잠긴 섹션(미리보기 문단 포함)·`unlockProductId`·`toc`, 두 사람의 프로필 ID·생년월일·시각 |

- 한 줄 평은 같은 등급 안에서 두 사람의 출생 시각으로 고르는 문장이라, 두 사람이 같은 글을 보게 초대한 사람 → 받은 사람 순서로 고른다. 점수·등급은 순서와 관계없이 같다.
- 무료 섹션의 문장은 일반 궁합과 같은 풀이라 두 사람의 일간 성향 설명, 띠 이름(예: "닭띠와 용띠는…")처럼 사주에서 나온 해석이 들어갈 수 있다. 이것은 동의 문구의 '풀이'에 해당한다고 보았다. 생년월일·시각·원국 표·일주 글자는 없다.
- 초대 결과 화면에는 결제 버튼이 없다. "상세 풀이와 궁합 리포트는 두 사람의 생년월일을 모두 아는 경우에 궁합 화면에서 볼 수 있어요"라고만 안내한다.

### 규칙

- **토큰**: 32바이트 난수(base64url 43자). DB 에는 SHA-256 만(`compat_invites.token_hash`, 유니크). 원문은 만들기·다시 만들기 응답에만 있고 웹은 그 탭의 `sessionStorage`(`yd.inviteLinks`)에만 기억한다. 토큰은 요청 본문으로만 보내고, `/compat-invites/lookup`·`/accept` 는 접속 IP 당 60초 10회(`inviteLimit`, 인증 제한 바인딩의 `invite:` 키). 분석 도구에는 `/invite/_` 로 가린 주소만 보내고 Meta·카카오 픽셀 PageView 는 보내지 않는다(`analytics.ts` 의 `SECRET_URL_PATHS`·`SECRET_PATH_SEGMENT`). `/invite`·`/compatibility/invites/` 는 noindex·robots Disallow(`NOINDEX_PREFIXES`).
- **유효기간**: 만든 때부터 14일(`COMPAT_INVITE_TTL_DAYS`) 안에 연결해야 한다. 기간이 지난 대기 초대는 화면·API 에서 `expired` 로 보인다(DB 는 `pending` 그대로). 연결한 뒤에는 기한이 없다.
- **한 번만**: `accept` 는 `atomic()` 안에서 "초대가 대기·같은 토큰·기한 전"을 묶음 실행 시점에 다시 확인하고 `status='pending'` 조건으로 갱신한다. 여러 사람이 동시에 받아도 한 사람만 연결되고 나머지는 409 `INVITE_ALREADY_ACCEPTED`. 링크 다시 만들기와 겹쳐도 옛 토큰으로는 연결되지 않는다. 연결한 본인이 다시 부르면 같은 `inviteId`.
- **내 초대·남의 사주**: 초대한 본인은 받을 수 없다(409 `INVITE_OWN`). 만들기·받기 모두 내 프로필만(남의 것 404).
- **대기 한도**: 연결 전(기간 안) 초대는 한 사람이 20개까지(`COMPAT_INVITE_PENDING_MAX`, `atomic` 으로 동시에 만들어도 넘지 않는다). 넘으면 409 `INVITE_LIMIT`.
- **연결된 사주의 출생 정보**: 연결된 초대에 쓴 초대한 쪽 사주는 출생 정보를 바꿀 수 없다(409, 이름은 바꿀 수 있다). 출생 정보를 바꿔 가며 결과를 비교해 상대의 사주를 짐작하는 것을 막는다. 받은 사람은 자기 사주를 고칠 수 있다(동의한 본인 정보).
- **공유 그만두기(받은 사람)**: `POST /:id/revoke` → `status='revoked'`, 받은 사람 쪽 값(사용자·사주·이름·동의 시각)을 지운다. 두 사람 모두 결과를 볼 수 없고 같은 링크로 다시 받을 수 없다.
- **초대 지우기(초대한 사람)**: `DELETE /:id` → 행 삭제. 연결돼 있었다면 받은 사람 쪽 결과도 사라진다.
- **사주 삭제**(`profiles.remove`): 그 사주로 보낸 초대는 지우고, 그 사주로 받아 연결한 초대는 공유를 그만둔 것으로 바꾼다(같은 묶음).
- **탈퇴**(`deleteAccount`): 보낸 초대는 지우고, 받아 연결한 초대는 공유를 그만둔 것으로 바꾼다.
- **게스트 병합**(`mergeGuestInto`): 게스트로 보낸 초대(`inviter_user_id`)와 받아 연결한 초대(`invitee_user_id`)를 회원으로 옮긴다. 사주도 같은 ID 로 옮겨지므로 연결은 그대로다.
- **개인정보**: 호칭은 사용자가 쓴 글이라 로그·운영 알림에 넣지 않는다(테스트가 console 출력을 확인한다). 처리방침 4번에 초대로 상대에게 보이는 정보(결과·이름만, 생년월일·원국 제외)를 적었다([legal.md](legal.md)).

### 데이터·API·파일

**`compat_invites`**(`0008_compat_invites.sql`): `id`, `token_hash`(유니크), `inviter_user_id`(users 외래 키), `inviter_profile_id`, `inviter_label`, `status`(`pending`·`connected`·`revoked`), `expires_at`, `invitee_user_id`, `invitee_profile_id`, `invitee_label`, `consented_at`, `connected_at`, `created_at`, `updated_at`. 인덱스: `compat_invites_token_uq`, `compat_invites_inviter_idx(inviter_user_id, created_at)`, `compat_invites_invitee_idx(invitee_user_id)`. 프로필 ID 에는 외래 키를 걸지 않는다(D1 은 외래 키를 켜 두므로 사주 삭제가 막히지 않게, 정리는 `profiles.remove` 가 한다).

API 는 [API.md 「궁합 초대 링크」](../API.md#궁합-초대-링크): `POST /compat-invites`, `GET /compat-invites`, `POST /compat-invites/lookup`, `POST /compat-invites/accept`, `POST /compat-invites/:id/link`, `GET /compat-invites/:id/result`, `POST /compat-invites/:id/revoke`, `DELETE /compat-invites/:id`.

| 구분 | 경로 |
|---|---|
| 계약 | `packages/shared/src/compatInvite.ts`(스키마·DTO·`COMPAT_INVITE_*` 상수) |
| API | `apps/api/src/modules/compatInvites/service.ts`, `routes.ts`, `apps/api/src/modules/profiles/service.ts`(사주 삭제 정리·출생 정보 변경 차단), `apps/api/src/modules/users/service.ts`(병합·탈퇴), `apps/api/src/app.ts`(`inviteLimit`) |
| 데이터 | `apps/api/src/db/schema.ts`(`compatInvites`), `apps/api/drizzle/0008_compat_invites.sql` |
| 웹 | `apps/web/src/lib/compatInvite.ts`, `apps/web/src/components/CompatInvitePanel.tsx`(진입 카드·시트·목록), `apps/web/src/pages/CompatInvitePage.tsx`(`InviteTokenPage`·`InvitePage`·`CompatInviteResultPage`), `CompatibilityPage.tsx`, `App.tsx`, `lib/analytics.ts`, `lib/pageMeta.ts`, `lib/legal.ts`(처리방침 4번) |
| 테스트 | `apps/api/test/compat-invite.test.ts`(libSQL·`TEST_D1=1`), `apps/web/src/lib/__tests__/compatInvite.test.ts`, `apps/web/src/pages/__tests__/CompatInvitePage.test.tsx`, `e2e/compat-invite.spec.ts` |

### 운영 반영

1. 완료: `0008_compat_invites.sql` 은 운영 D1 에 적용돼 있다(`wrangler d1 migrations list --remote` 에 남은 마이그레이션 없음, 2026-12-14 확인).
2. 남음: 처리방침이 바뀌었으므로 7일 전 공지(`SERVICE_NOTICES`)와 시행일(`VITE_BIZ_EFFECTIVE_DATE`)을 맞춘다([legal.md](legal.md) 이슈 10).

### 남은 과제

1. **초대로 이어진 두 사람의 유료 궁합 리포트**: 상대의 사주가 내 계정에 없어 지금 권한 키(`report:compatibility:<내 프로필>:<상대 프로필>`)와 리포트 저장(본문에 두 사람 원국이 들어간다)을 그대로 쓸 수 없다. 연다면 두 사람 모두의 동의, 리포트 본문에서 상대 원국을 빼는 별도 판본, 누가 사는지(한 사람이 사면 둘 다 보는지)를 먼저 정해야 한다.
2. 링크는 웹 주소(`PUBLIC_WEB_URL/invite/…`)다. 앱의 딥링크 허용 경로(`apps/web/src/native/navigation.ts` `ALLOWED_PATHS`)에 `/invite/` 를 넣었지만, 앱이 실제로 이 주소를 가로채려면 출시 때 유니버설 링크·앱 링크 설정(`applinks`, `assetlinks.json`, [APP_PORTING.md](../APP_PORTING.md))이 이 경로를 포함해야 한다. 그 전에는 브라우저에서 열린다.

## 주의사항 / 알려진 이슈

1. 해결(2026-11-26): **순서를 바꿔 열면 리포트가 하나 더 생기던 문제**. 재사용 조회(`create` 의 `findExisting`)가 A×B 와 B×A 를 함께 찾고, 둘 다 있으면 먼저 만든(ID 가 작은) 쪽을 쓴다. 두 순서를 동시에 처음 만들면 유니크 인덱스 `reports_target_uq` 가 순서를 그대로 써서 둘 다 저장되므로, 저장 직후 반대 순서의 행을 다시 찾아 ID 가 큰 쪽이 자기 행을 지우고 물러난다(다듬기를 맡기기 전이라 AI 비용도 한 번이다). 스키마는 바꾸지 않았다. 이 수정 전에 이미 두 건이 생긴 계정은 두 건이 그대로 보관함에 남고, 다시 열면 먼저 만든 쪽이 열린다. 회귀 테스트: `profile-report-fixes.test.ts`, `report-polish.test.ts`('궁합 단건 결제').
2. 해결(2026-11-26): **관계 칩이 아무 데도 쓰이지 않던 문제**. 화면에서 관계 선택(연인·알아 가는 사이·친구·가족·동료)과 그 문구(`compatibility.relationLabel`·`compatibility.relations`)를 없앴다. 궁합 점수와 풀이는 두 사람의 사주만으로 정해지고 관계에 따라 달라지는 문안이 없으므로, 보내서 쓰는 쪽보다 화면에서 빼는 쪽을 골랐다. 2026-12-23 에 관계 유형 칩을 다시 넣었다. 이번에는 서버가 `lens` 로 받아 '궁합 핵심' 풀이와 상세 섹션의 연애 문장에 쓴다(위 「관계 유형과 궁합 핵심」). 점수는 지금도 관계에 따라 달라지지 않는다.
3. 해결(2026-11-26): **결제 시트의 패키지 ID 가 고정돼 있던 문제**. `CompatibilityPage`·`ReadingView` 가 `bundle_newyear_<targetFortuneYear()>` 를 넘긴다. 그해 패키지가 카탈로그에 없으면 결제 시트가 목록에서 뺀다. 2028 패키지는 카탈로그에만 넣으면 된다([fortune.md](fortune.md) 이슈 1).
4. 해결(2026-11-26): **잠금 섹션 클릭이 곧 1회권 사용이던 문제**. 잠금을 누르면 먼저 지갑(`GET /wallet`)에서 궁합 1회권 수를 본다. 1회권이 있으면 "궁합 1회권 n장을 가지고 있어요. A × B 궁합에 1장을 쓰면 …" 확인 시트를 띄우고, '1회권 1장 쓰기'를 눌러야 `POST /reports` 를 보낸다. 1회권이 없으면 요청 없이 결제 시트를 연다. E2E: `e2e/compatibility.spec.ts`.
5. 의도된 동작으로 유지 + 일부 고침(2026-11-26): **무료 궁합은 비회원 생년월일로도 API 가 동작한다**. `POST /compatibility` 가 인증 없이 `birthA`·`birthB` 를 받는 것은 무료 계산이고 아무것도 저장하지 않으며, 생년월일로 보낸 쪽은 언제나 잠긴 응답이라 우회할 것이 없어 그대로 둔다(웹 밖의 클라이언트가 비회원 결과처럼 쓸 수 있게 열어 둔 계약이다). 같은 프로필 ID 를 두 번 보내는 요청은 리포트 생성과 같게 400 으로 막았다.
6. FEATURES §5 와 코드의 차이는 없다. 궁합 계산 문구의 정확성 수정 이력('둘 다 지치기 쉬운 달'을 두 사람 모두 낮은 달로 고침, 원진·반합 정의 정리)은 [ACCURACY_REVIEW.md](../ACCURACY_REVIEW.md) §2·§6 에 있다.
7. 미구현(앱 출시 전에 고칠 것, 2026-12-23): 관계별 미니 궁합은 앱 인앱결제 경로에서 상대(`partnerProfileId`)를 받지 않아 앱에서는 팔 수 없다. 내용은 [payments.md](payments.md) 알려진 이슈 20번에 있다. 토스 미니앱에도 연결하지 않았다. 2026-12-23 추가: 잘못된 권한 키가 지급되지 않도록 인앱결제 결제 전 확인(`resolveIapTarget`)과 토스 주문 의도(`createIntent`)가 이 상품을 400 으로 거절한다.
8. 운영자 할 일(2026-12-23): 관계별 미니 궁합의 그로블 990원 결제창을 만들어 `GROBLE_PRODUCT_LINKS` 에 연결해야 운영에서 살 수 있다([../LAUNCH_TODO.md](../LAUNCH_TODO.md) §3).
9. 확인 필요(2026-12-23): 관계 유형과 미니 궁합을 넣으면서 `e2e/compatibility.spec.ts`·`purchase.spec.ts`·`profile-relation.spec.ts` 의 시나리오를 고쳤지만 E2E 는 실행하지 않았다([../QA.md](../QA.md)).
10. 확인 필요(2026-12-23): 상세 궁합 잠금 카드와 PC 리포트 안내 카드는 1회권 확인을 거치지만, '궁합 핵심' 잠금 카드는 1회권이 있어도 확인 없이 결제 시트를 연다. 결제 시트에 사주 궁합 리포트가 함께 나오므로 1회권을 가진 사람이 여기서 궁합 리포트를 새로 결제할 수 있다. 의도한 동작인지 기록에 없다.
