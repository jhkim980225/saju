# 궁합

> 기준일: 2026-12-24. `feat/cloudflare` 작업 트리의 코드를 기준으로 적었다. 이 문서는 [FEATURES.md](../FEATURES.md) §5 를 대체한다. 유료 궁합 리포트 본문(`/reports/:id`)의 생성·AI 다듬기 규칙은 [reports.md](reports.md)에 있다.

## 목적

저장한 두 사람의 사주로 궁합 점수와 요약을 무료로 보여 주고, 상세 풀이와 궁합 리포트를 유료(`report_compat` 5,900원, 또는 2027 신년 패키지의 궁합 1회권)로 연다. 2026-12-23 부터 두 사람의 관계 유형(연인·부부, 가족, 친구, 직장 동료, 상사, 최애·캐릭터)을 골라 볼 수 있고, 관계 유형에 맞춘 '궁합 핵심' 네 섹션(서로에게 어떤 사람인가, 말하고 듣는 방식, 함께 지낼 때의 속도, 의견이 갈릴 때와 해 볼 일 세 가지)은 관계별 미니 궁합(`report_compat_mini` 990원)으로 연다. 2026-12-24 에 궁합 핵심을 섹션 하나에서 네 섹션으로 다시 만들었고, 잠긴 응답에는 본문 미리보기 대신 사실 한 줄만 남긴다. 무료 화면과 궁합 핵심은 규칙 기반이며 AI 를 쓰지 않는다. 결정 기록: [../decisions/2026-12-mini-per-person-and-relation-compat.md](../decisions/2026-12-mini-per-person-and-relation-compat.md), [../decisions/2026-12-paid-value-rebuild.md](../decisions/2026-12-paid-value-rebuild.md).

운영 상태: **운영 중**. 궁합 초대 링크(아래 절)도 운영 중이다(마이그레이션 `0008_compat_invites.sql` 운영 D1 적용 확인, 2026-12-14). 관계 유형별 풀이와 관계별 미니 궁합(2026-12-23)도 운영에 배포했다. 2026-12-24 의 변경(궁합 핵심 네 섹션, 잠긴 응답의 사실 한 줄, 잠금 카드 규칙)은 `feat/cloudflare` 작업 트리에 있고 운영 배포 여부는 확인 필요다. 2026-12-24 기준으로 운영에는 미니 궁합의 그로블 결제창이 연결되어 있지 않아, 웹에서는 이 상품이 상점과 결제 시트에 나오지 않고 궁합 핵심 잠금 카드는 사주 궁합 리포트를 권한다(아래 「화면의 잠금 카드와 결제 시트」). 결제창 연결 상태는 운영 비밀 값이라 저장소로는 확인할 수 없고, 작업 기록에 따라 적었다.

## 사용자 흐름

1. 하단 탭 '궁합', 전체 운세 메뉴, 첫 화면·전체 운세의 '사주 궁합' 상품 카드, 결과 화면 링크에서 `/compatibility` 로 들어온다. 쿼리 `?a=&b=` 로 두 사람을 지정할 수 있다.
2. 첫 사람(`a`)은 쿼리가 없으면 대표 프로필(없으면 첫 프로필)이다. 상대(`b`)를 고르는 시트에서 프로필을 고르거나 새로 추가한다(관계 기본값 '연인'(`relation=lover`), `next=/compatibility`). 프로필이 하나도 없으면 본인 사주 추가로 안내한다.
3. 두 사람이 정해지면 `POST /compatibility` 로 점수·등급·한 줄·항목별 점수(성격·끌림·안정·보완)와 섹션을 받는다. 상대를 고르면 두 사람 고르기 카드 아래에 '어떤 관계로 볼까요?' 칩 6개(연인·부부, 가족, 친구, 직장 동료, 상사, 최애·캐릭터)가 나온다(`role="radiogroup"`, 2026-12-23). 처음에는 서버가 상대 사주의 관계에서 정한 유형(응답의 `lens`)이 골라져 있고, 칩을 누르면 고른 값을 주소의 `lens` 매개변수에 두고 결과를 다시 받는다. 점수·등급·항목별 점수는 두 사람의 사주만으로 정해지고 관계 유형에 따라 달라지지 않는다. 관계 유형은 '궁합 핵심' 네 섹션의 제목과 장면·대처 문장, 해 볼 일, 그리고 상세 섹션의 연애 문장을 바꾼다. 궁합 핵심의 근거가 되는 사실(일간의 십성 관계, 십성 무리, 일지 관계, 강약 차이)은 두 사람의 사주에서만 나오므로 관계 유형을 바꿔도 같다(아래 「관계 유형과 궁합 핵심」).
4. 잠긴 섹션은 제목, 한 줄 요약, '두 사람의 사주에서 확인한 사실' 상자(서버가 내려 준 사실 한 줄)와 잠금 카드로 그린다. 잠금 카드는 권하는 상품마다 첫 장만 크게 그리고 나머지는 한 줄 카드로 줄인다(아래 「화면의 잠금 카드와 결제 시트」).
   - **잠금 카드를 누르면**: 어느 잠금 카드든 먼저 지갑(`GET /wallet`)에서 궁합 1회권 수를 본다(`onUnlock`). 1회권이 있으면 "궁합 1회권 n장을 가지고 있어요. A × B 궁합에 1장을 쓰면 …" 확인 시트를 띄우고, '1회권 1장 쓰기'를 누르면 `POST /reports { type: 'compatibility' }` 가 1회권을 써서 두 사람 조합을 연다. 궁합 1회권은 궁합 핵심도 함께 연다. "궁합 1회권을 사용했어요" 알림을 띄운 뒤 화면을 다시 불러온다. 확인 뒤 1회권이 그사이 없어졌으면 402 가 오고 결제 시트를 연다.
   - **1회권이 없으면** 요청 없이 결제 시트를 연다. '궁합 핵심' 잠금 카드에서 열면 관계별 미니 궁합, 사주 궁합 리포트, 대상 연도의 신년 패키지(`bundle_newyear_<targetFortuneYear()>`)가 이 차례로 나오고 맨 앞 상품이 골라져 있다. 상세 궁합 잠금 카드와 PC 리포트 안내 카드에서 열면 사주 궁합 리포트와 신년 패키지만 나온다. 그해 패키지가 없거나 웹 결제창이 연결되지 않은 상품은 시트 목록에서 빠진다.
   - **미니 궁합을 웹에서 살 수 없는 상태**(지금 운영)에서는 '궁합 핵심' 잠금 카드의 버튼이 '사주 궁합 리포트 열기 · 5,900원'이고, 결제 시트에도 미니 궁합이 나오지 않는다.
5. 결제 뒤에는 `/compatibility?a=&b=` 로 돌아온다(관계 유형을 골랐으면 `&lens=` 도 함께). 잠긴 섹션이 하나도 없으면 '궁합 리포트 전체' 카드(`OpenReportCard`)가 붙고, 여기서 리포트를 연다.
6. 공유 버튼은 "우리 둘, 어디가 잘 맞을까요?" 문구와 `/compatibility` 링크를 보낸다(링크 문구에는 두 사람의 이름을 넣지 않는다). 생년월일은 넣지 않는다. 카카오톡 공유(`VITE_KAKAO_JS_KEY` 가 있는 웹 빌드에서만 보인다, 2026-12-09 에 켰다)·링크 복사·시스템 공유·이미지 저장이 된다. 이미지 저장은 두 사람의 이름(화면에 보이는 그대로)·점수·등급·한 줄 결론을 담은 1080×1920 궁합 카드를 만들고, 받은 사람은 `/compatibility?ref=card_compat` 로 들어온다([ads-analytics.md](ads-analytics.md) 공유).

7. 궁합 상담사는 '연'(緣, 인연. 붉은 실을 든 여성 그림, AI 상담사)이다. 두 사람 고르기 카드 맨 위에 동그란 사진·이름·'두 사람의 사주로 궁합을 풀어 드리는 AI 상담사'(`CounselorIntro`)를 둔다. 점수·풀이는 지금처럼 규칙 기반이고, 상담사는 화면의 얼굴과 이름이다. 첫 화면·전체 운세의 '사주 궁합' 상품 카드 그림(`assets/cards/compat.webp`)도 연 그림이다. 상담사 전체: [ask.md](ask.md) '상담사', 그림 규칙: [../COUNSELOR_ART.md](../COUNSELOR_ART.md).

## 관련 파일

| 구분 | 경로 |
|---|---|
| 화면 | `apps/web/src/pages/CompatibilityPage.tsx`(잠금 카드가 권하는 상품 `offerOf`, 1회권 확인 `onUnlock`, 결제 시트 설명 `describePaywall`), `apps/web/src/pages/compat/CategoryScores.tsx`(분야별 점수 목록), `apps/web/src/components/Counselor.tsx`(상담사 연) |
| 컴포넌트 | `apps/web/src/components/ReadingSection.tsx`(`ReadingSectionCard`: 사실 상자 `factLabel`, 한 줄 잠금 카드 `compactLock`·`compactToc`, 안내 문장 `lockBody`), `apps/web/src/components/PaywallSheet.tsx`(`describe`), `apps/web/src/components/OpenReportCard.tsx`(`OpenReportCard`, PC 리포트 안내 `ReportCtaCard`), `apps/web/src/components/ShareSheet.tsx`, `apps/web/src/lib/products.ts`(`isBuyable`, `isListed`) |
| API | `apps/api/src/modules/compatibility/routes.ts` |
| 문장 | `apps/api/src/modules/interpretation/reading.ts`(`buildCompatibilitySections`, `fillPeople`, `CompatOptions`, `COMPAT_GRADE_LABEL`), `apps/api/src/modules/interpretation/compatLens.ts`(궁합 핵심의 사실 판정과 조립: `lensFacts`, `lensLockFact`, `buildLensSections`), `apps/api/src/modules/interpretation/content/compatLens.ts`·`compatLensTalk.ts`·`compatLensPace.ts`·`compatLensClash.ts`(궁합 핵심 네 섹션의 문안), `apps/api/src/modules/interpretation/verdicts.ts`(`dominantGroup`) |
| 잠금 | `apps/api/src/modules/interpretation/lock.ts`(`lock`, `syncLockFacts`), `apps/api/src/modules/interpretation/lockFacts/yearlyCompat.ts`(상세 세 섹션의 사실 한 줄 `compatLockFact`, 요인이 나온 자리 `compatSourceOf`) |
| 권한 | `apps/api/src/modules/reports/service.ts`(`compatUnlocked`, `compatMiniUnlocked`, `create` 의 `compatibility` 분기), `apps/api/src/modules/commerce/rules.ts`(`compatKey`, `compatMiniKey`, `requiresPair`, `entitlementKeys`), `apps/api/src/modules/commerce/entitlements.ts`(`ownsAllGrants`, `redeemTicket`), `apps/api/src/modules/commerce/catalog.ts`(`report_compat`, `report_compat_mini`) |
| 계산 엔진 | `packages/saju-core/src/compatibility.ts`(`calculateCompatibility`) |
| 계약 | `packages/shared/src/compatibility.ts`(`compatibilityRequestSchema`, `CompatibilityDto`), `packages/shared/src/profile.ts`(`COMPAT_LENSES`, `COMPAT_LENS_LABEL`, `compatLensOf`) |
| 테스트 | `apps/api/test/compat-mini.test.ts`(관계 유형 정하기, 잠긴 응답의 모양, 미니 궁합 구매·잠금 규칙. 미니 궁합 7건), `apps/api/test/compat-lens-variety.test.ts`(궁합 핵심의 분량·다양성·유료 경계 측정, 19건), `apps/api/test/lock-boundary.test.ts`(잠긴 섹션에 허용 목록의 칸만 남는지), `apps/api/test/plain-daily-yearly.test.ts`(관계 유형별 섹션 순서와 잠금 상품), `apps/api/test/plain-tone.test.ts`(궁합 핵심 문안 파일의 문체 검사), `apps/web/src/pages/__tests__/CompatibilityPage.test.tsx`(잠금 카드·결제 시트·1회권 확인, 13건), `apps/web/src/pages/__tests__/StorePage.test.tsx`(상점에서 미니 궁합을 고르면 궁합 화면으로 보냄), `apps/api/test/api.test.ts`('비회원 궁합', '신년 패키지 → 신년운세 + 궁합 1회권 사용'), `apps/api/test/report-polish.test.ts`('신년 패키지 · 궁합 1회권'), `apps/api/test/profile-report-fixes.test.ts`('궁합 리포트: 두 사람 순서'), `e2e/compatibility.spec.ts` |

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
|---|---|---|---|
| 점수(100점 만점)·등급·한 줄, 항목별 점수 4개 | 공개 | 공개 | 공개 |
| 한눈에 보는 궁합(`summary`) | 공개. 긍정 요인 2개까지를 문장으로 쓴다 | 공개 | 공개 |
| 궁합 핵심의 첫 섹션(`lens`, 제목 예: '상사 궁합 핵심') | 제목, 관계 유형만 말하는 한 줄 요약, 목차 5줄, 사실 한 줄(`unlockProductId: report_compat_mini`) | 공개 | 공개 |
| 궁합 핵심의 나머지 세 섹션(`lensTalk`·`lensPace`·`lensClash`)과 해 볼 일 세 가지 | 응답에 없음 | 공개 | 공개 |
| 서로 끌리는 이유(연인·부부가 아니면 '잘 맞는 이유')·함께 조심할 점·더 좋은 관계를 위한 조언(`strengths`·`cautions`·`advice`) | 제목, 한 줄 요약, 목차, 사실 한 줄(`unlockProductId: report_compat`) | 무료와 같음 | 공개 |
| 근거(`result.factors`) | 긍정 요인 2개까지만 응답에 담는다 | 무료와 같음 | 전부 |
| 궁합 리포트 본문(`/reports/:id`) | 없음 | 없음 | 공개 |

- 근거를 2개로 자르는 이유는, 잠긴 섹션의 본문과 같은 내용이 근거 목록으로 새지 않게 하려는 것이다. 무료 요약에 쓴 긍정 요인과 같은 범위만 보낸다. 이 처리는 섹션 잠금과 별개로 `compatibility/routes.ts` 가 한다(아래 알려진 이슈 11번).
- 점수는 달달사주 자체 지표라고 화면에 한 번 밝힌다([PLAIN_KOREAN.md §4](../PLAIN_KOREAN.md)).
- 섹션 순서는 궁합 핵심이 잠겨 있으면 `summary`, `lens`, `strengths`, `cautions`, `advice` 다섯 개이고, 궁합 핵심이 열려 있으면 `summary`, `lens`, `lensTalk`, `lensPace`, `lensClash`, `strengths`, `cautions`, `advice` 여덟 개다. 응답의 `locked` 는 상세 궁합(뒤 세 섹션)이 잠겼는지만 말하고, 궁합 핵심의 잠금은 `lens` 섹션의 `locked` 로 본다.
- **미니 궁합과 궁합 리포트의 경계**: 미니 궁합(990원)은 궁합 화면의 궁합 핵심 네 섹션만 연다. 상세 세 섹션, 전체 근거 목록, 연인·부부 유형의 '서로의 연애 방식' 문장, 보관함에 저장되는 궁합 리포트 문서(`buildCompatibilityReport`)는 사주 궁합 리포트(5,900원)에만 있다. 궁합 리포트 권한은 궁합 핵심도 함께 열고, 그 조합에는 미니 궁합을 다시 살 수 없다. 궁합 핵심이 쓰는 사실 가운데 십성 무리와 강약 차이는 궁합 리포트 문서의 대화 방식·다툼 섹션과 같은 사실이어서, 판정 함수(`dominantGroup`)와 강약 경계를 문서와 같게 맞추고 문장은 따로 썼다. 궁합 핵심은 무료 화면의 점수·막대를 다시 말하지 않고, 무료 요약과 상세 궁합이 이미 쓰는 오행 보완과 용신 보완도 쓰지 않는다.

### 잠긴 응답의 모양 (2026-12-24)

잠긴 섹션은 `interpretation/lock.ts` 의 `lock()` 이 허용 목록으로 새로 만든다. 섹션을 펼쳐 복사하지 않으므로 유료 값이 무료 응답에 남지 않는다.

- **남는 칸**: `key`, `title`, `summary`, `paragraphs`(사실 한 줄 하나), `toc`, `lockFact`, `locked`, `unlockProductId` 다. `paragraphs` 에 `lockFact` 와 같은 문장을 넣는 까닭은 옛 웹·앱 번들이 `paragraphs` 만 그리기 때문이다.
- **지워지는 칸**: 본문 문단, 해 볼 일(`tips`), 근거 줄(`basis`), `points`, `keywords`, `score` 다. 예전의 '첫 문단 80자 미리보기'는 없다.
- **궁합 핵심**: 잠겨 있으면 서버가 `lens` 섹션 하나만 만들고(`buildLensSections` 의 `lockedOnly`), 나머지 세 섹션의 글은 만들지 않는다. `lens` 의 한 줄 요약은 관계 유형만 말하는 안내 문장이다(예: '상사 관계에서 서로에게 어떤 사람인지 풀어요'). 목차는 다섯 줄로, 앞 네 줄이 네 섹션의 제목이고 마지막 줄이 '두 사람의 사주에서 고른 해 볼 일 세 가지'다.
- **궁합 핵심의 사실 한 줄**(`lensLockFact`): 두 사람 일간의 십성 이름과 관계용 짧은 뜻(`TEN_GOD_SHORT`)만 담는다. 모양은 "김부장님은 서윤님에게 편관(나를 강하게 이끄는 자리), 서윤님은 김부장님에게 편재(내가 이끌고 다루는 자리)에 해당해요."와 같고, 해석과 권하는 일은 담지 않는다. 두 사람의 사주에서만 나오므로 관계 유형을 바꿔도 같은 문장이고, 본인이 뒤쪽이어도 같은 방향으로 쓴다. 이름이 없으면 '상대는 나에게 …, 나는 상대에게 …'로 쓴다. 궁합 핵심이 열리면 `lens` 섹션의 한 줄 요약이 이 문장(마침표 없음)이 된다.
- **상세 세 섹션의 사실 한 줄**(`compatLockFact`): `strengths` 는 잘 맞는 쪽으로 계산된 요인의 수와, 무료 요약이 소개하지 않은 요인이 나온 자리(일간, 일지, 띠, 오행 분포)를 말한다. `cautions` 는 조율이 필요한 쪽으로 계산된 요인의 수와 나온 자리를 말한다. `advice` 는 두 사람의 일간 이름을 말한다. 어떤 관계인지와 유료 본문의 문장은 넘기지 않는다. 목차는 `strengths`·`cautions` 가 2줄, `advice` 가 1줄(연인·부부이면 2줄)이다.
- 용어 뜻 붙이기(`defineSections`)가 끝난 뒤 `syncLockFacts` 가 `lockFact` 를 `paragraphs[0]` 과 같은 글로 맞춘다.
- 초대 궁합 결과는 잠긴 섹션을 응답에서 아예 빼므로 사실 한 줄도 내려가지 않는다(아래 「결과에 담는 것」).

### 관계 유형과 궁합 핵심 (2026-12-23, 2026-12-24 에 네 섹션으로 다시 만듦)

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
- **상세 섹션의 연애 문장**: 연인·부부가 아닌 유형에서는 `strengths` 의 끌림 문단과 `advice` 의 '서로의 연애 방식' 문장·목차를 빼고, `strengths` 제목을 '서로 끌리는 이유' 대신 '잘 맞는 이유'로 쓴다.
- **화면**: 고른 유형은 주소의 `lens` 매개변수에만 둔다(저장한 사주의 관계를 바꾸지 않는다). 주소에 값이 없으면 서버가 정한 유형이 골라진 것으로 보인다.

#### 네 섹션과 근거 사실

궁합 핵심은 두 사람의 사주에서 네 가지 사실을 판정하고(`compatLens.ts` 의 `lensFacts`), 사실마다 섹션 하나를 만든다(`buildLensSections`).

| 섹션(`key`) | 근거 사실 | 가짓수와 판정 |
|---|---|---|
| `lens` | 두 사람 일간의 십성 관계 | 10가지. 일간 오행의 관계 다섯 가지(같은 오행, 내가 상대를 생함, 내가 상대를 극함, 상대가 나를 극함, 상대가 나를 생함)에 두 일간의 음양이 같은지 다른지(십성의 편·정 구분)를 더한다 |
| `lensTalk` | 각자의 사주에서 세력이 가장 큰 십성 무리(비겁·식상·재성·관성·인성) | 무리는 `verdicts.ts` 의 `dominantGroup` 으로 정한다(글자 수가 아니라 자리에 가중치를 둔 세력). 두 무리의 거리는 같은 무리(`same`), 이웃해 생하는 관계(`near`), 건너뛰어 극하는 관계(`far`) 세 가지다 |
| `lensPace` | 두 사람 일지의 관계 | 9가지. 충, 육합, 원진, 형, 해·파, 반합, 같은 일지의 순서로 하나만 고르고, 어느 것도 아니면 일지 오행이 상생이거나 같은 경우(`gen`)와 상극인 경우(`ctl`)로 나눈다. 장면은 다섯 묶음으로 고른다: 육합·반합은 `bind`, 충은 `clash`, 형·해·파·원진은 `friction`, 같은 일지와 `gen` 은 `ease`, `ctl` 은 `gap` |
| `lensClash` | 두 사람 일간의 강약 차이(엔진의 강약 점수) | 5가지. 둘 다 59점 이상이면 `bothStrong`, 둘 다 42점 미만이면 `bothWeak`, 그 밖에는 12점 이상 차이로 `meStrong`·`otherStrong`, 나머지는 `even` 이다. 59점과 42점은 엔진의 신강·신약 경계와 같다 |

섹션 제목은 관계 유형마다 다르다. 첫 섹션은 '<관계 유형 이름> 궁합 핵심'이고, 나머지는 아래와 같다(`TALK_TITLE_FAN`, `PACE_TITLE`, `CLASH_TITLE`).

| 관계 유형 | `lensTalk` | `lensPace` | `lensClash` |
|---|---|---|---|
| 연인·부부 | 말하고 듣는 방식 | 함께 보내는 일상 | 다투었을 때 |
| 가족 | 말하고 듣는 방식 | 한집에서 지낼 때 | 집안일을 정할 때 |
| 친구 | 말하고 듣는 방식 | 함께 놀고 여행할 때 | 계획이 어긋날 때 |
| 직장 동료 | 말하고 듣는 방식 | 같이 일할 때의 속도 | 의견이 갈릴 때 |
| 상사 | 말하고 듣는 방식 | 보고와 일정 | 다른 의견을 낼 때 |
| 최애·캐릭터 | 말과 표현을 받아들이는 방식 | 좋아하는 마음의 속도 | 기대와 다를 때 |

#### 조립 방식

각 섹션은 사실을 말하는 문장, 그 사실을 관계 유형의 생활 장면으로 옮긴 문장, 대처를 권하는 문장의 차례로 조립한다. 사실 문장은 관계 유형이 함께 쓰고(최애·캐릭터 제외), 장면과 대처 문장은 관계 유형마다 따로 쓴다.

- **`lens`**: 문단은 세 개다. ① 두 사람의 역할과 음양에 따른 차이(`LENS_ROLE`, `LENS_POLARITY` 의 첫 칸. 용어 없이 쓴다), ② 십성 이름이 붙는 까닭과 그 십성일 때의 태도(`TEN_GOD_LINE`, `TEN_GOD_NAME`, `TEN_GOD_MEET`), ③ 이 관계에서 권하는 일(`LENS_ROLE`, `LENS_POLARITY` 의 둘째 칸)이다. 한 줄 요약은 잠금 카드의 사실 한 줄과 같은 십성 문장이다.
- **`lensTalk`**: 두 사람의 무리가 다르면 사람마다 한 문단(`TALK_STYLE`), 같으면 두 사람을 함께 말하는 한 문단(`TALK_STYLE_BOTH`)을 쓰고, 그 뒤에 거리에 따른 장면과 대처 한 문단(`TALK_PAIR`)을 붙인다.
- **`lensPace`**: 일지 관계의 사실(`PACE_FACT`), 장면, 대처(`PACE_SCENE`)의 세 문단이다. 일지가 육합이면서 형이나 해·파도 함께 있으면 사실 문장 뒤에 한 문장(`PACE_ALSO`)을 덧붙인다. '일지'의 자동 용어 풀이에는 '배우자 자리'라는 말이 들어 있어 상사·친구 유형에 맞지 않으므로, 사실 문장에서 '일지(태어난 날의 지지)'로 직접 풀어 쓴다.
- **`lensClash`**: 강약 차이의 사실(`POWER_FACT`), 장면, 대처(`CLASH_SCENE`)의 세 문단이다. 그 아래에 해 볼 일 세 가지(`tips`)가 붙는데, 역할(`LENS_TIP_ROLE`), 생활 장면(`LENS_TIP_PACE`), 강약 차이(`LENS_TIP_CLASH`)에서 하나씩 고른다. 해 볼 일은 이 섹션에만 있다. 상사 유형은 보는 쪽이 더 강한 경우에만 전용 사실 문장(`POWER_FACT_BOSS`)을 쓴다.
- **이음 문장**(`POWER_BRIDGE`): 첫 섹션은 극하는 쪽을 방향을 정하는 쪽으로 쓰고, 넷째 섹션은 일간이 더 강한 쪽을 결론을 먼저 내는 쪽으로 쓴다. 두 쪽이 서로 다른 사람이면(내가 상대를 극하는데 상대가 더 강함, 또는 상대가 나를 극하는데 내가 더 강함. `LensFacts.bridge`) 넷째 섹션 첫 문단의 사실 문장 뒤에 두 풀이를 이어 주는 문장을 붙인다. 표본 400쌍 가운데 31쌍이 여기에 해당했다.
- **최애·캐릭터 전용 문안**: 최애·캐릭터는 만난 적이 없는 상대이므로, 두 사람의 대화나 함께하는 생활을 전제하는 공통 문장을 쓰지 않고 보는 쪽 기준의 전용 문안을 쓴다(`TEN_GOD_LINE_FAN`, `TEN_GOD_MEET_FAN`, `TALK_STYLE_FAN_OTHER`, `TALK_STYLE_FAN_SAME`, `TALK_SUMMARY_FAN`, `PACE_FACT_FAN`, `PACE_ALSO_FAN`, `PACE_SUMMARY_FAN`, `POWER_FACT_FAN`, `POWER_SUMMARY_FAN`). 둘째 섹션의 제목과 목차의 첫 줄('나에게 어떤 사람으로 읽히는가'), 잠긴 상태의 한 줄 요약도 따로 둔다. 둘째 섹션은 무리가 같아도 보는 쪽 문단과 상대 문단을 따로 쓴다.
- **이름과 조사**: 글 안의 두 사람 이름에는 받침에 맞는 조사를 붙인다(`reading.ts` 의 `fillPeople`). 이름이 없으면 '나'와 '상대'로 부른다.
- **달달사주 기준 표시**: 일간의 십성 관계와 일지의 합·충·형·해·파·원진은 전통 명리학의 관계 이름이다. 이를 관계 유형별 역할과 생활 장면으로 풀이한 것, 십성 무리를 말하는 방식으로 읽는 것, 강약 점수와 그 차이의 풀이는 달달사주 기준이다. 섹션마다 근거 줄(`basis`)에 이 구분을 밝힌다(`LENS_BASIS_ROLE`, `TALK_BASIS`, `PACE_BASIS`, `POWER_BASIS`). 넷째 섹션의 근거 줄에는 태어난 시각을 모르는 사주가 끼면 "태어난 시각을 모르는 사주는 시주를 빼고 계산했어요"를, 최애·캐릭터 유형이면 "입력한 생년월일이 실제와 다르면 결과도 달라져요"(`LENS_FAN_NOTE`)를 덧붙인다.
- 조립이 끝난 섹션은 상세 섹션과 함께 같은 문장 지우기(`dedupeSentences`)와 용어 뜻 붙이기(`defineSections`)를 거친다.

#### 문안 파일과 개수

문안은 `apps/api/src/modules/interpretation/content/` 의 네 파일에 있고 모두 문체 검사(`plain-tone.test.ts`) 대상이다. 아래 개수는 `compat-lens-variety.test.ts` 가 고정한 문자열 수다. 최애·캐릭터 전용 묶음, 섹션 제목, 한 줄 요약, 근거 줄은 이 수에 들어 있지 않다.

| 파일 | 섹션 | 문안 묶음과 문자열 수 |
|---|---|---|
| `compatLens.ts` | `lens` | `LENS_ROLE` 60, `LENS_POLARITY` 24, `LENS_TIP_ROLE` 30, `TEN_GOD_SHORT` 10, `TEN_GOD_LINE` 5, `TEN_GOD_MEET` 10 |
| `compatLensTalk.ts` | `lensTalk` | `TALK_STYLE` 5, `TALK_STYLE_BOTH` 5, `TALK_PAIR` 36 |
| `compatLensPace.ts` | `lensPace` | `PACE_FACT` 9, `PACE_SCENE` 60, `LENS_TIP_PACE` 30 |
| `compatLensClash.ts` | `lensClash` | `POWER_FACT` 5, `CLASH_SCENE` 60, `LENS_TIP_CLASH` 30 |

#### 측정값

`apps/api/test/compat-lens-variety.test.ts`(19건)가 분량·다양성·유료 경계를 기준값으로 고정한다. 표본은 고정 시드로 만든 1960~2009년생 400쌍(태어난 시각 모름이 낀 쌍 139쌍)에 관계 유형 여섯 가지를 모두 돌린 것이다. 아래 실측값은 2026-12-24 에 `COMPAT_VARIETY_REPORT=1 npx vitest run test/compat-lens-variety.test.ts` 로 출력한 값이다.

| 성질 | 실측 | 테스트 기준 |
|---|---|---|
| 네 섹션의 문단과 해 볼 일 글자 수, 유형별 평균 | 1,312자(친구) ~ 1,436자(최애·캐릭터) | 유형마다 1,250자 이상 |
| 같은 값, 유형별 최소 | 1,202자(친구) ~ 1,332자(최애·캐릭터) | 유형마다 1,150자 이상 |
| 이름을 지운 본문 가짓수(400쌍) | 유형마다 374가지 | 유형마다 330가지 이상 |
| 같은 두 사람을 다른 유형으로 볼 때의 문장 겹침(유형 쌍 15개 평균) | 34.6% | 38% 이하 |
| 유형 쌍 하나의 겹침 가운데 최대 | 46.7%(최애·캐릭터를 뺀 유형끼리. 사실 문장을 함께 쓴다), 최애·캐릭터와는 11.2% | 50% 이하 |
| 장면·대처 문장이 유형 사이에 같은 것 | 0건 | 0건 |
| 잠긴 `lens` 의 사실 한 줄 가짓수(400쌍) | 20가지(십성 10가지 × 이름 순서 2가지) | 16가지 이상 |
| 사실 한 줄의 최대 길이 | `lens` 65자, 상세 세 섹션 142자 | `lens` 90자 이하, 나머지 220자 이하 |

섹션별 평균 글자 수는 연인·부부 유형에서 `lens` 379자, `lensTalk` 343자, `lensPace` 268자, `lensClash`(해 볼 일 포함) 340자였다. 같은 테스트가 잠긴 응답에 궁합 핵심 본문의 문장이 한 건도 없는지, 미니 궁합만 가진 상태의 네 섹션이 궁합 리포트를 가진 상태와 글자까지 같은지, 최애·캐릭터 유형에 실제 대화나 함께 지내는 것을 전제하는 표현이 없는지도 확인한다.

### 화면의 잠금 카드와 결제 시트 (2026-12-24)

- **사실 상자**: 잠긴 섹션에 `lockFact` 가 있으면 `ReadingSectionCard` 가 본문 미리보기 대신 사실 한 줄을 상자로 그린다. 라벨은 '두 사람의 사주에서 확인한 사실'(`paywall.factLabelCompat`)이다.
- **권하는 상품**(`CompatibilityPage.tsx` 의 `offerOf`): 궁합 핵심 잠금 카드는 미니 궁합을 지금 살 수 있으면(`lib/products.ts` 의 `isBuyable`) 미니 궁합을, 살 수 없으면 사주 궁합 리포트를 권한다. 상세 세 섹션의 잠금 카드는 늘 사주 궁합 리포트를 권한다.
- **큰 카드는 상품마다 첫 장만**: 같은 상품을 권하는 잠금 카드는 읽는 순서의 첫 장만 크게 그리고(잠금 안내, 목차, 가격이 적힌 버튼. 궁합 핵심 카드의 버튼에는 상품 이름도 적는다), 나머지는 안내 문장과 '전체 풀이 열기' 링크만 있는 한 줄 카드로 줄인다(`compactLock`).
  - 미니 궁합을 살 수 있으면 큰 카드가 두 장이다. 궁합 핵심 한 장('관계별 미니 궁합 열기 · 990원')과 상세 궁합의 첫 섹션 한 장이고, 나머지 두 섹션은 한 줄 카드다. 이때 한 줄 카드에는 목차를 붙이지 않는다.
  - 미니 궁합을 살 수 없으면 모든 잠금 카드가 사주 궁합 리포트를 권하므로 큰 카드는 궁합 핵심 한 장('사주 궁합 리포트 열기 · 5,900원')뿐이다. 나머지 세 섹션은 한 줄 카드이고, 줄어든 섹션의 목차가 사라지지 않게 서버가 내려 준 목차를 한 줄 카드 아래에 이어 붙인다(`compactToc`). 화면과 결제 시트에 '관계별 미니 궁합'과 '990원'은 나오지 않는다.
  - 미니 궁합만 가진 사용자는 궁합 핵심 네 섹션이 열려 있고, 상세 궁합의 첫 잠금 카드가 사주 궁합 리포트를 권한다.
- **잠금 안내 문장**(`lockBody`): 궁합 핵심 카드는 미니 궁합을 권할 때 "두 사람의 사주로 본 <관계 유형> 관계 풀이 네 가지와 해 볼 일 세 가지를 이어서 읽을 수 있어요."(`compatibility.mini.lockBody`), 사주 궁합 리포트를 권할 때 "궁합 핵심은 사주 궁합 리포트를 열면 함께 읽을 수 있어요."(`compatibility.mini.lockBodyFull`)를 쓴다.
- **결제 시트의 설명은 고른 상품을 따른다**(`describePaywall`, `PaywallSheet` 의 `describe`): 미니 궁합을 고르면 제목이 '관계별 미니 궁합'이 되고, 혜택 세 줄(이 화면에서 바로 열림, 관계 유형을 바꿔도 열린 채임, 보관함 문서와 올해·내년 흐름은 사주 궁합 리포트에 있음)이 나온다. 다른 상품을 고르면 소제목이 `compatibility.sheetSubtitleFull` 로 바뀐다.
- **미니 궁합 시트의 소제목은 서버 목차를 따른다**: 섹션 제목이 관계 유형마다 다르므로, 서버가 내려 준 `lens` 섹션 목차의 앞 네 줄(네 섹션의 제목)을 ' · '로 이어 쓴다. 목차가 없거나 다섯 줄 미만인 옛 응답, 관계 유형을 막 바꿔 앞 유형의 응답이 아직 보이는 동안에는 고정 문구(`compatibility.mini.sheetSubtitle`, 최애·캐릭터는 `compatibility.mini.sheetSubtitleFan`)를 쓴다.
- **시트 후보**: 결제 시트는 후보를 `isBuyable` 로 거르므로 웹 결제창이 연결되지 않은 상품은 목록에 나오지 않고 기본 선택이 되지 않는다. 시트를 닫았다 다시 열면 선택이 그때 후보의 첫 상품으로 돌아간다.


### 권한과 1회권

- **잠금 해제 조건**: 로그인한 사용자가 두 사람 모두 **프로필 ID** 로 요청하고, 그 조합의 권한이 있거나 `commerce.isPremium` 이 참(관리자 계정 등, [ask.md](ask.md) 「관리자는 모든 기능을 연다」)일 때만 풀린다. 한쪽이라도 `birth` 로 보내면 산 사람이라도 언제나 잠긴 응답이다. 웹 화면은 저장한 프로필만 쓴다.
- **궁합 핵심이 열리는 조건**(`compatMiniUnlocked`): 위 조건으로 상세 궁합이 열렸거나(같은 두 사람의 궁합 리포트 권한, 관리자 계정), 그 조합의 미니 궁합 권한(`report:compat_mini:<a>:<b>`)이 있을 때다. 권한은 두 사람 조합에 걸리므로 관계 유형을 바꿔 봐도 열린 채이고, 다른 조합은 잠긴 채다. 미니 궁합 권한만으로는 상세 섹션과 근거 목록, 궁합 리포트가 열리지 않는다.
- **미니 궁합을 사는 규칙**: 두 사람을 정해야만 살 수 있다(`requiresPair`). 주문에 두 사람이 없거나 같은 사람이면 400 이고, 남의 사주면 주문할 수 없다. 사주 없이 먼저 결제하거나 1회권으로 맡아 두는 경로가 없다. 같은 조합의 미니 궁합이나 사주 궁합 리포트 권한을 이미 가졌으면 409 `ALREADY_OWNED` 다(`ownsAllGrants`). 이 검사는 권한 행만 보므로 관리자 계정은 궁합 핵심이 이미 열려 있어도 주문이 거절되지 않는다. 계정당 구매 한도는 없고 두 사람 조합마다 따로 산다. 저장되는 리포트(보관함 문서)와 결제 직후 미리 만들기는 없다.
- **상점에서 고르면**: 웹 결제창이 연결된 상태에서는 상점 목록에 나오지만, 고르면 결제하지 않고 "관계별 미니 궁합은 궁합 화면에서 두 사람을 고른 뒤 살 수 있어요" 안내와 함께 `/compatibility` 로 보낸다(`StorePage.tsx`). 결제창이 연결되지 않은 상태의 웹에서는 상점 목록에도 나오지 않는다(`isListed`).
- **결제창 연결**: 웹 결제는 그로블 결제창이 `GROBLE_PRODUCT_LINKS` 에 연결돼 있어야 한다. 그로블 설정은 있는데 이 상품의 결제창만 연결되지 않았으면 서버가 상품 응답에 `webCheckout: false` 를 내려 주고(`commerce/service.ts` 의 `productDto`), 웹은 이 상품을 상점·결제 시트·잠금 카드에서 권하지 않는다. 목업 결제나 결제사를 설정하지 않은 환경에서는 `true` 다. 앱(인앱결제)과 토스 빌드는 이 값을 보지 않는다. 연결 전에 주문을 직접 보내면 501 `NOT_CONFIGURED` 이고 `details.reason` 이 `CHECKOUT_NOT_LINKED` 다([payments.md](payments.md) 알려진 이슈 21번). 2026-12-24 기준 운영은 연결 전 상태다(운영 설정이라 저장소로는 확인할 수 없다).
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
3. 목록의 연결 전 초대는 '링크 보기'(이 탭에서 만든 링크면 그대로, 아니면 '링크 다시 만들기'. 다시 만들면 전 링크는 열리지 않으므로 확인을 받는다)와 '지우기'. 연결되면 상대가 적은 이름(없으면 '상대')과 '결과 보기'. 받은 사람이 공유를 그만두면 '공유가 끝난 초대'로 남고 결과는 열리지 않는다.

**받은 사람**(게스트 가능)

1. `/invite/<토큰>` 을 열면 토큰을 이 기기 저장소(`yd.inviteToken`)로 옮기고 주소를 `/invite` 로 바꾼다(사주 입력·로그인을 다녀와도 이어서 받고, 주소의 토큰이 기록·분석 도구에 남지 않는다).
2. 초대한 분 이름(없으면 '달달사주 회원이 궁합을 보자고 초대했어요'), 설명, "상대의 생년월일과 사주 원국은 두 사람 모두에게 보이지 않아요" 안내를 보인다.
3. 저장한 사주가 있으면 고르고(하나뿐이거나 방금 입력했으면 미리 선택), 없으면 '내 생년월일 입력하기' → 기존 사주 입력 화면(`/profiles/new?save=1&relation=self&next=/invite?picked=new`, 게스트 세션 자동 생성) → 돌아온다. 사주는 받은 사람의 계정에 저장된다(받은 사람 본인 데이터).
4. '초대한 분 화면에 보일 내 이름(선택, 20자)'은 비워 두면 '상대'로 보인다. 동의 문구와 '(필수) 위 내용에 동의해요' 체크가 있어야 '궁합 보기'가 눌린다. 서버도 `consent: true` 가 없으면 400 이다.
5. 받으면 토큰을 지우고 결과 화면으로 간다. 결과 화면에는 '공유 그만두기', '내 사주 보기', 게스트면 "가입하면 계정으로 이어져요"와 '가입하고 이어 보기'가 있다.
6. 같은 링크를 다시 열면 연결한 본인은 '궁합 결과 보기', 초대한 본인은 '내가 보낸 초대예요', 다른 사람은 '이미 다른 분이 연결한 초대예요'(초대한 분 이름도 숨김), 공유가 끝났거나 기간이 지났으면 그 안내를 보인다.

### 결과에 담는 것

결과는 볼 때마다 서버가 양쪽 사주로 계산한다(`calculateCompatibility`, `buildCompatibilitySections`). 초대 궁합은 관계 유형을 고르지 않는다. 늘 `romance` 로, 모든 유료 섹션을 잠근 채 만들고(`INVITE_VIEW`) 잠긴 섹션은 응답에서 뺀다. 궁합 핵심의 사실 한 줄(두 사람 일간의 십성)도 잠긴 섹션에 실려 있으므로 초대 결과에는 내려가지 않는다. 보는 사람이 `a`(내 사주 이름), 상대가 `b`(상대가 적은 이름, 없으면 '상대')다.

| 담는 것 | 빼는 것 |
|---|---|
| 점수·등급·항목별 점수 4개, 등급 이름, 한 줄 평, 무료 섹션('한눈에 보는 궁합') | 두 사람의 `chart`·`dayPillar`·`zodiac`(일반 궁합 응답 `CompatibilityDto` 의 a·b), 근거 목록 `factors`, 섹션의 `basis`(일간 글자가 들어 있다), 잠긴 섹션 전체(제목·요약·목차·사실 한 줄 포함)·`unlockProductId`·`toc`, 두 사람의 프로필 ID·생년월일·시각 |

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
8. 운영자 할 일(2026-12-23, 2026-12-24 보완): 관계별 미니 궁합의 그로블 990원 결제창을 만들어 `GROBLE_PRODUCT_LINKS` 에 연결해야 운영에서 살 수 있다([../LAUNCH_TODO.md](../LAUNCH_TODO.md) §3). 연결하기 전에는 웹에서 이 상품이 상점과 결제 시트에 나오지 않고, 궁합 핵심 잠금 카드가 사주 궁합 리포트(5,900원)를 권한다. 연결하면 서버가 `webCheckout` 을 `true` 로 내려 주므로 화면 코드를 고치지 않아도 미니 궁합이 다시 나타난다. 그로블 결제창의 상품 설명을 새 카탈로그 설명(네 가지 풀이와 해 볼 일 세 가지)에 맞추는 일도 운영자 몫이다.
9. 확인 필요(2026-12-23, 2026-12-24 보완): 관계 유형과 미니 궁합을 넣으면서 `e2e/compatibility.spec.ts`·`purchase.spec.ts`·`profile-relation.spec.ts` 의 시나리오를 고쳤고, 2026-12-24 에 잠긴 카드 네 장과 사실 상자에 맞춰 단정을 다시 맞췄지만 E2E 는 실행하지 않았다([../QA.md](../QA.md)). 네 섹션 카드의 길이, 긴 한 줄 요약의 줄바꿈, PC 배치처럼 브라우저에서 보이는 모습도 확인하지 않았다.
10. 해결(2026-12-24): **'궁합 핵심' 잠금 카드가 1회권 확인 없이 결제 시트를 열던 문제**. 이제 어느 잠금 카드를 눌러도 먼저 궁합 1회권 수를 보고, 1회권이 있으면 확인 시트를 띄운다(`CompatibilityPage.tsx` 의 `onUnlock`). 궁합 1회권은 궁합 핵심도 함께 열기 때문이다. 회귀 테스트: `apps/web/src/pages/__tests__/CompatibilityPage.test.tsx`.
11. 알려진 한계(2026-12-24, 이번 작업에서 바꾸지 않음): **궁합의 요인 원자료는 섹션 잠금과 무관하게 응답에 들어 있다**. `lock()` 은 `sections` 만 다루고, `CompatibilityDto.result`(점수, 등급, 항목별 점수, 요인 목록)와 `a`·`b` 의 `chart`(두 사람의 원국 전체)는 잠금 상태와 관계없이 내려간다. 요인 목록은 상세 궁합이 잠겨 있을 때 `compatibility/routes.ts` 가 긍정 요인 2개로 자르지만, 남은 요인의 `key`·`category`·`weight`·`label` 은 그대로 실린다. 궁합 핵심이 쓰는 사실(일간, 일지, 강약 점수)도 `chart` 에 들어 있으므로, 응답을 직접 읽으면 유료 글의 근거가 되는 값은 계산할 수 있다. 유료로 파는 것은 풀이 글이고 그 글은 잠긴 응답에 없다. 원자료까지 가릴지는 정하지 않았다.
12. 문안 검토 거리(2026-12-24): **이름이 없을 때 '상대'가 두 뜻으로 섞인다**. 이름이 없으면 두 번째 사람을 '상대'로 부르는데(비회원 생년월일 요청), 궁합 핵심 문안에는 '서로 상대가 먼저 말을 걸기를 기다리다가'처럼 '서로의 상대방'이라는 일반적인 뜻의 '상대'도 있다. 그래서 한 글 안에서 '상대'가 두 번째 사람을 가리키기도 하고 두 사람 각자의 상대방을 가리키기도 한다. 조사와 '내가' 처리는 코드가 하고 테스트(`compat-lens-variety.test.ts` 의 이름 없는 표본)가 어색한 꼴을 잡지만, 뜻이 섞이는 것은 사람이 읽어 고쳐야 한다. 웹 화면은 저장한 프로필만 쓰므로 이름이 없는 경우는 웹 밖의 요청에서만 생긴다.
13. 확인 필요(2026-12-24): **PC 보조 영역의 리포트 안내 카드**(`ReportCtaCard`)는 상세 궁합이 잠겨 있으면 PC 화면 오른쪽에 늘 나오고, '큰 잠금 카드는 상품마다 첫 장만' 규칙의 대상이 아니다. 그래서 미니 궁합을 살 수 없는 상태의 PC 화면에서는 궁합 핵심의 큰 잠금 카드와 이 카드가 같은 사주 궁합 리포트를 함께 권한다. 이 카드의 버튼은 가격을 적을지를 `purchasable` 만으로 정하고 `isBuyable` 을 쓰지 않는다. 그대로 둘지 줄일지는 기록에 없다.
14. 운영자 확인 거리(2026-12-24): 잠금 카드에 십성 이름과 짧은 뜻 한 줄을 무료로 보여 주기로 했다. 짧은 뜻('나를 강하게 이끄는 자리' 등)은 뜻풀이이지만 약한 해석으로 읽힐 수 있어 무료 범위가 조금 넓어진다. 990원 미니 궁합의 기존 판매 건이 있었는지는 확인하지 못했다. 있었다면 그 조합의 궁합 핵심은 새 본문으로 다시 계산되어 보이고, 예전의 '잘 맞는 점'·'조심할 점' 문단은 없어졌다.
