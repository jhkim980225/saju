# 유료 리포트 (리포트 5종 · 미니 리포트 · 2027 신년 패키지 · 보관함 · AI 다듬기)

> 기준일: 2026-11-26(신년운세 리포트 본문 재구성과 사주분석서 성격 장은 2026-12-24). `feat/cloudflare` 작업 트리의 코드를 기준으로 적었다. 이 문서는 [FEATURES.md](../FEATURES.md) §4(4.3 은 [fortune.md](fortune.md))와 §14 의 보관함 부분, §22 중 이 도메인 항목을 대체한다. 결제 흐름·환불 절차는 [payments.md](payments.md)에 있다.

## 목적

결제한 사람에게 긴 풀이 문서를 만들어 보관함에 남긴다. 분량은 쪽수가 아니라 공백을 뺀 글자 수로 관리한다. 평생 사주분석서는 1만 6천 자 이상, 궁합 리포트는 3천 3백 자 이상이고(`apps/api/test/report.test.ts` 의 하한), 신년운세 리포트는 평균 약 14,600자다(아래 「신년운세 리포트 본문」의 측정값). 인쇄했을 때의 쪽수는 재지 않았다. 본문은 규칙 기반 생성기가 몇 ms 안에 만들고, AI(Claude Haiku)는 그 초안의 문장만 다듬는다. 이렇게 나눈 이유는 두 가지다. 사용자가 결제 직후 기다리지 않고 바로 읽게 하려는 것과, AI 가 실패하거나 꺼져 있어도 산 문서가 항상 나오게 하려는 것이다. 한 번 만든 리포트는 저장해 두고 다시 쓰므로 AI 비용은 리포트당 처음 한 번만 든다([COSTS.md §2](../COSTS.md): 사주분석서 약 40원, 나머지 약 20원).

운영 상태: **운영 중**(그로블 웹 결제·AI 다듬기 켜짐). 인앱결제로 사는 경로는 앱 전용(출시 전)이다.

## 사용자 흐름

### 상품 (`apps/api/src/modules/commerce/catalog.ts` 한 곳에서 정의)

| 상품 ID | 이름 | 가격 | 함께 주는 질문권 | 지급 권한 | 제한 |
|---|---|---|---|---|---|
| `report_saju_mini` | 사주 미니 리포트 | 990원 | 없음 | `report:mini:<프로필>` | 저장한 사주마다 따로 구매(계정당 1회 제한은 2026-12-23 에 없앰) |
| `report_saju_lifetime` | 평생 사주분석서 | 9,900원 | 3회 | `report:lifetime:<프로필>` | |
| `report_newyear_2027` | 2027 신년운세 | 5,900원(기한 없음, 2026-11-26 결정으로 연말 인상 없음) | 없음 | `report:yearly:<프로필>:2027` | |
| `report_compat` | 사주 궁합 리포트 | 5,900원 | 없음 | `report:compatibility:<A>:<B>`(정렬), 상대가 없으면 1회권 | |
| `report_love` | 연애·결혼운 리포트 | 4,900원 | 없음 | `report:love:<프로필>` | |
| `report_career_wealth` | 재물·직업운 리포트 | 4,900원 | 없음 | `report:career_wealth:<프로필>` | |
| `bundle_newyear_2027` | 2027 신년 패키지 | 16,900원 | 10회 | 평생 + 2027 신년운세 + 궁합 1회권(`ticket:compatibility:<주문>`) | |

- "리포트 5종"은 보관함에 저장되는 `lifetime`·`yearly`·`compatibility`·`love`·`career_wealth` 다(`REPORT_TYPES`).
- **미니 리포트**는 문서가 아니라 결과·내 사주 화면의 재물·연애·직업 섹션을 여는 권한이다. 보관함에 아무것도 만들지 않는다. 저장한 사주마다 990원에 따로 살 수 있고 같은 사주로는 다시 살 수 없다(2026-12-23, 그전 이름은 '첫 사주 미니 리포트'이고 계정당 1회였다. [결정 기록](../decisions/2026-12-mini-per-person-and-relation-compat.md)). 잠금 범위는 [saju.md](saju.md).
- **관계별 미니 궁합**(`report_compat_mini`, 990원, 2026-12-23 추가)도 문서가 아니라 궁합 화면의 '궁합 핵심' 섹션 하나를 여는 권한(`report:compat_mini:<A>:<B>`)이다. 보관함에 아무것도 만들지 않고 결제 직후 미리 만들기 대상도 아니다. 규칙은 [compatibility.md](compatibility.md).
- 서버가 켜질 때 카탈로그를 DB 로 덮어쓰고(`ensureCatalog`, 해시가 바뀐 경우만), 카탈로그에서 뺀 상품은 지우지 않고 판매 중지한다.
- 가격은 고정이다(2026-11-26 결정). 정가 취소선·할인 배지·기한 있는 가격을 두지 않는다. 정가·할인 마감 칸은 2026-12-23 에 코드와 DB 에서 지웠다([payments.md](./payments.md)).
- **상품 설명 변경**(2026-12-24, 가격·상품 ID·지급 권한·구성은 그대로): `report_newyear_2027` 의 설명은 새 리포트의 구성을 그대로 늘어놓는다(그해의 글자가 내 사주의 자리와 맺는 관계, 분기별 흐름, 재물·애정·일·건강·학업의 달별 점수, 열두 달마다 해 볼 일과 미룰 일, 흐름이 좋은 날). `apps/api/test/catalog.test.ts` 가 이 설명을 쉼표로 나눈 구성 하나하나가 실제 리포트의 섹션에 있는지 대조하므로, 설명을 고치면 그 테스트의 대조표도 함께 고친다. `bundle_newyear_2027` 의 설명은 사주분석서(타고난 구조와 10년 흐름)와 신년운세(그해의 시기 판단)의 역할을 나누어 말하고, 열두 달의 점수와 달마다의 주제 한 줄은 두 문서에 함께 나온다고 밝힌다. `report_saju_lifetime` 의 설명에서는 근거 없는 쪽수 표현을 빼고 '한 문서에'로 바꿨다. 어느 설명에도 분량 숫자는 없다. 설명은 배포하면 `ensureCatalog` 가 DB 에 반영하고, 그로블 결제창에 적힌 설명은 따로 맞춰야 한다(확인 필요: 결제창 쪽 문구를 고쳤는지는 저장소로 확인할 수 없다).

### 사는 곳과 여는 곳

첫 화면(`/`)과 전체 운세(`/menu`) 위쪽의 그림 상품 카드 격자(`components/ProductCardGrid.tsx`, 2026-12-12 추가, 오늘의 운세 맨 아래 '이런 운세는 어때요?'에는 앞 네 장만)가 아래 '사는 곳'으로 바로 보낸다. 미니 리포트·평생 사주분석서 → 내 사주(`/saju`), 연애·결혼운·재물·직업운 → `/saju#topic-reports`(주제별 리포트 묶음으로 내려간다), 신년운세 → `/yearly`, 궁합 → `/compatibility`, 질문 타로 → `/tarot`, 택일 → `/taekil` 이다. 저장한 사주가 없으면 `/saju`·`/yearly` 가 사주 입력(`/profiles/new?save=1&relation=self&next=…`)으로 먼저 보낸다. 카드의 가격은 `GET /products` 에서 읽고, 목록이 오기 전이거나 그 상품이 없으면(그해 신년운세 판매 전 등) 가격 칸을 비운다. 할인·기한 표시는 없고, 신년운세 카드에만 'NEW' 표시를 붙인다. 격자 아래의 '카드 그림은 AI로 만들었어요.' 문구는 2026-12-15 에 뺐다(상점 아래쪽의 같은 안내도 함께 뺐다).

**무료 카드**(전체 운세 아래쪽, `FreeCardGrid`, 2026-12-15 추가): 오늘의 운세·그해 총운·궁합 점수·오늘의 타로·토정비결·꿈해몽 사전·띠·별자리 운세·좋은 날 고르기·만세력 9장을 3열 그림 카드로 보여 주고 카드마다 '무료' 표시를 붙인다. 이름은 그 화면에서 결제 없이 볼 수 있는 범위를 말하고, 가격은 적지 않는다. 유료 범위는 각 화면 아래의 결제 안내가 맡는다. 그림 9장(`assets/cards/free-<키>.webp`)이 모두 있어야 카드로 그리고(`freeCardArtReady()`), 한 장이라도 없으면 예전 아이콘 버튼 묶음(`MoreMenu`, '무엇을 볼까요?')을 그대로 쓴다. 2026-12-15 기준 그림이 아직 없어 운영 화면은 버튼 묶음이다. 그 아래 사주 기초·계산 방법과 검증 바로가기도 그림 두 장(`guide-<키>.webp`)이 모두 있으면 가로 그림 배너(`GuideBanners`)로, 없으면 예전 한 줄 바로가기로 그린다. 그림 규칙과 프롬프트는 [../FREE_CARD_ART.md](../FREE_CARD_ART.md). 첫 화면·오늘 화면의 '다른 운세 보기'는 바꾸지 않았다.

| 리포트 | 사는 곳 | 여는 곳 |
|---|---|---|
| 미니 리포트 | 결과·내 사주의 재물·연애·직업 잠금 섹션, `/store` | 결과·내 사주 화면 그대로 |
| 평생 사주분석서 | 잠금 섹션 결제 시트, 미니 리포트를 연 결과 화면의 직업 섹션 뒤 안내 카드, `/store`(`?product=report_saju_lifetime` 이면 이 상품을 먼저 골라 둔다) | 내 사주 화면의 '보고서 열기' 카드(`OpenReportCard`), `/my/reports` |
| 신년운세 | `/yearly/:profileId` 결제 시트(신년운세 + 패키지. 그 프로필의 평생 사주분석서를 가진 사람에게는 신년운세만, [fortune.md](fortune.md)), `/store` | `/yearly/:profileId` 의 열기 카드, `/my/reports` |
| 궁합 리포트 | `/compatibility` 결제 시트(궁합 리포트 + 패키지), `/store` | `/compatibility` 의 열기 카드, `/my/reports` |
| 연애·결혼운, 재물·직업운 | 내 사주·보관함의 주제별 리포트 카드(`TopicReportCards`), `/store`(2026-12-15 부터 묶음 없이 한 목록) | 같은 카드, `/my/reports` |
| 신년 패키지 | 위 결제 시트들, `/store` | 각 리포트 자리 |

1. 상점(`/store`)에서 프로필이 필요한 상품은 누구의 리포트인지 먼저 고른다. 고르는 창 위쪽에 상품 이름·가격과 '결제한 뒤에는 사람을 바꿀 수 없다'는 안내를 보여 주고, 각 프로필은 '이 사람으로 결제' 카드로, 아래에는 다른 사람 사주 추가 링크(`/profiles/new?save=1&next=/store`, 관계는 미리 고르지 않아 저장할 때 직접 고른다, [saju.md](saju.md) 「프로필」)를 둔다. 저장한 사주가 하나도 없는 회원은 웹에서 이 창 없이 바로 결제하고, 결제한 뒤 저장한 사주로 리포트가 열린다(2026-12-15, [payments.md](./payments.md) 「사주 없이 먼저 결제하기」). 앱 인앱결제와 토스 미니앱에서는 창의 '사주 추가하기' 버튼이 본인 사주 입력(`relation=self`)으로 보낸다. 주제별 리포트는 이미 산 프로필이면 결제 없이 바로 연다.
2. 결제가 확정되면 서버가 산 리포트를 미리 만들어 보관함에 넣는다(`prewarm`). 사용자가 '리포트 열기'를 누르면 `POST /reports` 가 저장본을 돌려주고 `/reports/:id` 로 간다.
3. `/reports/:id`(`ReportsPage.tsx`)는 규칙 기반 본문을 바로 보여 준다. 다듬는 중이면 'AI가 문장을 다듬고 있어요 n/전체' 진행률을 2초마다 `GET /reports/:id/progress` 로 받는다. 끝나면 최종본으로 바꾸되, 240px 넘게 내려 읽는 중이면 바로 바꾸지 않고 '바꿔 보기'를 띄운다.
4. 사주분석서·연애·재물 리포트 위에는 근거 표(원국·오행·대운)를 붙인다. 이 표는 저장본이 아니라 프로필로 원국을 다시 계산해(`POST /saju/chart`) 그린다. 사주분석서는 '타고난 사주'·'분야별 운' 같은 탭으로 묶는다.
5. 'PDF로 저장'은 웹은 브라우저 인쇄, 앱은 시스템 인쇄 화면이다. 다크 테마여도 밝은 테마로 인쇄하고 끝나면 되돌린다(`printAsPdf`).
6. **보관함**(`/my/reports`): 지금도 볼 권한이 남은 리포트와 상세가 열린 택일 결과([taekil.md](taekil.md))를 최신순으로 보여 준다. 아래에 프로필별 주제별 리포트 카드가 있다.

## 관련 파일

| 구분 | 경로 |
|---|---|
| 화면 | `apps/web/src/pages/ReportsPage.tsx`(보관함·본문, 견본 `SampleReportPage`), `apps/web/src/pages/reports/`(`printAsPdf.ts` 의 `printAsPdf`, `ReportAsideNav.tsx`, `ReportNotices.tsx`, `lifetimeTabs.ts`), `apps/web/src/pages/StorePage.tsx`, `apps/web/src/pages/MySajuPage.tsx`, `apps/web/src/pages/YearlyPage.tsx`, `apps/web/src/pages/CompatibilityPage.tsx` |
| 컴포넌트 | `apps/web/src/components/OpenReportCard.tsx`(`useOpenReport`), `apps/web/src/components/TopicReportCards.tsx`(`useOwnedTopicReports`), `apps/web/src/components/PaywallSheet.tsx`, `apps/web/src/components/ReadingView.tsx`, `apps/web/src/components/SampleReportLink.tsx` |
| 웹 로직 | `apps/web/src/hooks/usePurchase.ts`, `apps/web/src/native/`(앱 인쇄) |
| API | `apps/api/src/modules/reports/routes.ts`, `apps/api/src/modules/reports/service.ts`, `apps/api/src/modules/reports/polish.ts`(다듬기 작업 `startPolish`·`runPolish`·`resumeIfStalled`, `POLISH_LEASE_MS`, `POLISH_HEARTBEAT_MS`), `apps/api/src/modules/saju/routes.ts`(견본 `/saju/sample-report`) |
| 생성기 | `apps/api/src/modules/interpretation/report.ts`(`buildSajuAnalysis`, `buildCompatibilityReport`, `monthSections`. `buildYearlyReport` 는 다시 내보내기만 한다), `apps/api/src/modules/interpretation/yearlyReport.ts`(신년운세 리포트 조립기 `buildYearlyReport`), `apps/api/src/modules/interpretation/yearlyFacts.ts`(신년운세 사실 계산기 `yearlyFacts`), `apps/api/src/modules/interpretation/content/yearlyYear.ts`·`yearlyRelations.ts`·`yearlyAreas.ts`·`yearlyMonth.ts`·`yearlyMonthUp.ts`·`yearlyMonthDown.ts`(신년운세 전용 문안), `apps/api/src/modules/interpretation/reading.ts`(`personalityParagraphs`, 사주분석서 성격 장의 문단), `apps/api/src/modules/interpretation/loveReport.ts`, `apps/api/src/modules/interpretation/careerWealthReport.ts`, `apps/api/src/modules/interpretation/topicReportKit.ts`, `apps/api/src/modules/interpretation/verdicts.ts`, `apps/api/src/modules/interpretation/content/reportPlain.ts`, `apps/api/src/modules/interpretation/content/loveReport.ts`, `apps/api/src/modules/interpretation/content/careerWealthReport.ts` |
| AI | `apps/api/src/modules/ai/service.ts`(`enhanceSections`), `apps/api/src/modules/ai/polish.ts`(`polishSections`, `chunkSections`, `REPORT_CHUNK_CHARS`, `REPORT_CONCURRENCY`, `REPORT_GLOBAL_CONCURRENCY`), `apps/api/src/modules/ai/prompts.ts`(`REPORT_SYSTEM`), `apps/api/src/modules/interpretation/plainGuard.ts` |
| 작업 처리 | `apps/api/src/worker.ts`(`queue` 처리기), `apps/api/wrangler.jsonc`(`queues`), `apps/api/src/services.ts`(`setFulfilledListener` 로 `prewarm` 연결) |
| 권한·상품 | `apps/api/src/modules/commerce/catalog.ts`, `apps/api/src/modules/commerce/rules.ts`(`entitlementKeys`, `currentPrice`), `apps/api/src/modules/commerce/entitlements.ts`(`ownsAllGrants`, `redeemTicket`) |
| 데이터 | `apps/api/src/db/schema.ts`(`reports`), `apps/api/drizzle/0000_init.sql`(`reports_target_uq`) |
| 테스트 | `apps/api/test/report.test.ts`, `apps/api/test/yearly-overlap.test.ts`(신년운세 리포트의 품질 기준), `apps/api/test/yearly-facts.test.ts`(사실 계산기), `apps/api/test/report-polish.test.ts`, `apps/api/test/profile-report-fixes.test.ts`, `apps/api/test/report-consistency.test.ts`, `apps/api/test/topic-report.test.ts`, `apps/api/test/topic-report-api.test.ts`, `apps/api/test/plain-report.test.ts`, `apps/api/test/ai-failure.test.ts`, `apps/api/test/catalog.test.ts`, `e2e/report.spec.ts`, `e2e/topic-report.spec.ts`, `e2e/purchase.spec.ts` |


## 견본

`/reports/sample`(`SampleReportPage`, 2026-12-14)은 평생 사주분석서 견본을 로그인 없이 보여 준다. 9,900원을 내기 전에 받을 문서의 차례와 분량을 확인하게 하려는 것이다.

- 본문은 `GET /saju/sample-report` 가 예시 사주(1994년 5월 17일 양력 오전 9시 30분, 여성, 실제 사용자와 상관없는 임의의 날짜)로 실제 리포트와 같은 `buildSajuAnalysis` 를 돌려 만든다. 잠금이 없고, AI 다듬기는 하지 않는다(비용이 들지 않게). 응답에 원국(`chart`)이 함께 있어 근거 표도 실제 리포트와 같이 그린다. `Cache-Control: public, max-age=3600`.
- 화면은 `/reports/:id` 와 같은 컴포넌트(`ReportViewPage` 의 `sample`)다. 맨 위 배지·작성일 대신 '견본: 예시 사주로 만든 평생 사주분석서' 안내(누구의 사주인지, AI 다듬기를 거치지 않은 기본 본문이라는 점)를 두고, PDF 저장은 없다. 맨 아래 '내 사주로 받아 보기' 카드가 `/store?product=report_saju_lifetime` 으로 보낸다.
- 견본 링크(`SampleReportLink`, '평생 사주분석서 견본 보기')가 있는 곳은 [saju.md](saju.md) '평생 사주분석서로 넘어가는 안내'를 본다.
- 테스트: `apps/api/test/api.test.ts`(`GET /saju/sample-report`), `apps/web/src/pages/__tests__/StorePage.test.tsx`(상점의 견본 링크).
- 하지 않은 것: 신년운세 리포트의 견본(`type=yearly`)은 만들지 않았다. `GET /saju/sample-report` 는 평생 사주분석서 견본만 돌려준다.

## 리포트 본문

### 신년운세 리포트 본문 (2026-12-24 재구성)

신년운세 리포트는 평생 사주분석서의 '올해' 장과 다른 전용 조립기 `buildYearlyReport(chart, year, profileName)`(`interpretation/yearlyReport.ts`)가 만든다. 예전 리포트는 분석서의 열두 달(`report.ts` 의 `monthSections`)을 다시 실어, 분석서를 가진 사람에게는 사실상 같은 글이었다(바꾸기 전 측정으로 신년운세 글자의 평균 76.1%가 분석서와 같은 문장이었다. 출처는 `apps/api/test/yearly-overlap.test.ts` 의 머리 주석). 지금은 그해의 시기 판단 문서로, 사실 계산기 `yearlyFacts(chart, year)`(`interpretation/yearlyFacts.ts`)가 낸 값과 신년운세 전용 문안(`content/yearly*.ts`)으로 조립한다. 분석서의 조립기는 바꾸지 않았고, `report.ts` 는 신년운세 전용 문안과 계산기를 가져오지 않는다(`yearly-overlap.test.ts` 가 확인한다). 배경과 결정은 [유료 콘텐츠 품질 개선 결정 기록](../decisions/2026-12-paid-value-rebuild.md)에 있다.

연도는 인자로 받는다. 조립기와 문안에는 연도와 간지를 적지 않아 다음 해 상품이 같은 코드를 쓴다. 현재 시각에도 기대지 않아 같은 사주와 같은 연도면 언제 만들어도 같은 본문이 나온다.

**사실 계산기**(`yearlyFacts`)는 문장을 만들지 않고 값만 낸다. 세운(그해 간지)과 전년 세운의 평가, 세운이 원국 자리와 맺는 합·충·형·파·해·원진(`touches`), 세운의 십성 무리가 원국에 없는지 많은지(`groupMeets`. 0개와 3개 이상의 구분은 달달사주 자체 기준), 그해가 속한 대운과 등급 묶음, 열두 달의 사실(`months`: 월운 평가, 천간·지지 십성의 무리, 원국 자리와의 관계, 다섯 분야 순위, 시작일과 마지막 날, 흐름이 좋은 날 3개와 여유를 둘 날 2개), 분기 넷(`quarters`: 평균, 순위, 방향, 가장 높은 달, 앞서는 분야), 분야별 달 점수(`area`: 높은 세 달, 낮은 두 달, 총운보다 8점 이상 앞서는 달), 분야와 이어지는 달(`link`)이다. 달 평가는 사주분석서의 열두 달과, 날짜별 점수는 오늘의 운세와 같은 씨앗을 써서 화면마다 점수가 어긋나지 않는다(`yearly-facts.test.ts`).

**섹션 23개**(화면 순서. 순서와 key 는 `report.test.ts` 와 `yearly-overlap.test.ts` 가 고정한다)

| 순서 | key | 제목 | 담는 것과 재료 |
|---|---|---|---|
| 1 | `total` | {연도}년 한눈에 보기 | 한눈에 보기 여섯 줄(올해의 흐름, 흐름이 좋은 달, 속도를 조절할 달, 가장 힘이 실리는 구간, 나에게 필요한 것, 행운 포인트). 본문은 세운 천간·지지의 십성, 용신·희신·기신과 세운의 관계, 12운성(`YEAR_STAGE`), 원국에 없거나 많은 십성 무리(`YEAR_GROUP_MEETS`, 해당이 없으면 `YEAR_GROUP_SOME`), 전년 총운과의 비교(`YEAR_COMPARE`), 신살 문장 최대 2개다. 십성의 한 해 풀이는 공용 문안(`content/tenGods.ts`)을 쓰고, 등급이 낮은 해에는 낮은 쪽 문장을 쓴다 |
| 2 | `yearNatal` | 올해의 글자와 내 사주의 관계 | 세운의 두 글자가 원국 자리와 맺는 관계 최대 4건(`facts.touches`). 관계마다 사실 문장(조립기)과 자리 문안(`POSITION_RELATION`)을 잇는다. 관계가 없으면 `NO_RELATION`. 끝에 자리 풀이가 달달사주가 생활 장면으로 옮긴 것임을 밝히는 `RELATION_CAVEAT`. 이 key 는 저장본이 새 구성인지 가리는 표식이라 바꾸지 않는다 |
| 3 | `daeunContext` | 올해가 속한 대운 | 그해가 속한 대운의 기간과 천간 십성, 대운 등급과 세운 등급의 조합(`DAEUN_SEUN`, 3 × 3). 대운 평가는 사주분석서와 같은 `verdicts.ts` 를 쓴다 |
| 4 | `quarters` | 분기별 흐름 | 사주의 달 순서로 세 달씩 네 구간(2~4월, 5~7월, 8~10월, 11월~다음 해 1월)의 평균과 순위, 구간에서 가장 높은 달, 앞서는 분야, 일정 안내(`QUARTER_GUIDE`) |
| 5 | `timing` | 기회가 되는 달과 속도를 조절할 달 | 기회가 되는 달 최대 3개와 속도를 조절할 달 2개, 달마다 그렇게 본 근거 한 문장(`TIMING_REASON`: 용신·희신·기신 해당, 일주·월주와의 합이나 충, 천을귀인·공망, 12운성. 근거는 두 개까지 싣는다), 안내 문장(`TIMING_GUIDE`) |
| 6~10 | `wealth`·`love`·`career`·`health`·`study` | 재물운, 애정운, 일·사업운, 건강운, 학업·자기계발운 | 분야 점수와 한 줄 요약, 세운 십성으로 본 그 분야(점수 50 미만이면 `IN_LUCK_LOW`, 학업은 `STUDY_IN_LUCK`), 원국의 사실 한 문단(`AREA_NATAL`: 재물은 재성, 일은 관성, 학업은 인성의 개수와 놓인 자리, 애정은 일지에 놓인 십성의 무리, 건강은 일간의 강약), 열두 달 점수 줄, 높은 달(`AREA_HIGH` + `AREA_PUSH`), 낮은 달(`AREA_LOW` + `AREA_HOLD`), 총운보다 앞서는 달(`AREA_AHEAD`), 분야와 이어지는 달(`AREA_LINK`) |
| 11 | `months` | {연도}년 열두 달의 흐름 | 달을 절기로 나누는 기준, 열두 달 총운 점수 줄, 가장 높은 달과 낮은 달의 차이, 좋은 날을 고른 기준, 달 풀이를 읽는 법 |
| 12~23 | `month-1` ~ `month-12` | {달} · {등급} | 본문은 (1) 그달의 간지와 날짜 범위, 천간·지지의 십성, 총운 점수의 순위, 무리 조합 문안(`MONTH_PAIR`, 앞 달과 이어지면 `MONTH_PAIR_AGAIN`) (2) 원국 자리와의 관계 최대 2건(`POSITION_RELATION`) (3) 점수가 가장 높은 분야와 낮은 분야 (4) 12운성(`MONTH_STAGE`) (5) 용신·희신·기신 판정 (6) 신살 문장 순이다. 목록(`tips`)은 해 볼 일(`MONTH_AREA_UP`), 미룰 일(`MONTH_AREA_DOWN`), 흐름이 좋은 날 3개, 여유를 둘 날 2개의 네 줄이다. 한 줄 요약은 사주분석서의 열두 달과 같은 문구(`content/luck.ts` 의 `LUCK_CONTENT.month`)를 쓴다 |

날짜와 할 일을 목록(`tips`)에 두는 까닭은 AI 다듬기가 목록을 건드리지 않기 때문이다.

**문안 파일**(`apps/api/src/modules/interpretation/content/`. 개수는 2026-12-24 에 실제 파일의 문자열 항목을 세었고, 한 항목이 두 문장인 것도 한 개로 셌다. 모두 687개다)

| 파일 | 개수 | 내용 |
|---|---|---|
| `yearlyYear.ts` | 73 | `YEAR_STAGE` 12, `YEAR_GROUP_MEETS` 10, `YEAR_GROUP_SOME` 1, `DAEUN_SEUN` 9, `QUARTER_GUIDE` 12, `YEAR_COMPARE` 3, `TIMING_REASON` 20, `TIMING_GUIDE` 6 |
| `yearlyRelations.ts` | 97 | `POSITION_RELATION` 95(자리 넷 × 관계 다섯 종류, 조합마다 변형 3~8개. 일주의 합 8개, 월주의 합 7개처럼 한 권에 자주 나오는 조합일수록 많다), `NO_RELATION` 1, `RELATION_CAVEAT` 1 |
| `yearlyAreas.ts` | 135 | `IN_LUCK_LOW` 40(십성 10 × 네 분야), `STUDY_IN_LUCK` 20, `STUDY_YEAR_SUMMARY` 3, `AREA_HIGH`·`AREA_LOW`·`AREA_AHEAD` 각 5, `AREA_PUSH`·`AREA_HOLD` 각 15(분야마다 변형 3개), `AREA_LINK` 10, `AREA_NATAL` 17 |
| `yearlyMonth.ts` | 232 | `MONTH_PAIR` 150(천간 무리 5 × 지지 무리 5 × 높은 쪽·낮은 쪽 × 변형 3), `MONTH_PAIR_AGAIN` 10, `MONTH_STAGE` 72(12운성 12단계 × 높은 쪽·낮은 쪽 × 변형 3) |
| `yearlyMonthUp.ts` | 75 | `MONTH_AREA_UP`(분야 5 × 무리 5 × 변형 3) |
| `yearlyMonthDown.ts` | 75 | `MONTH_AREA_DOWN`(같은 짜임) |

`IN_LUCK_LOW` 는 무료 신년운세 화면의 분야 카드도 쓴다([fortune.md](fortune.md)). 나머지는 신년운세 리포트에만 쓴다.

**조립 규칙**(`yearlyReport.ts` 의 머리 주석이 기준이다)

- **사람별 변형 선택**: 변형이 여럿인 문안은 씨앗(`연도-출생 시각`)의 해시로 고른다(`variantOf`). 같은 입력이면 같은 본문이 나오고, 일간이 같아도 출생 시각이 다르면 다른 변형이 뽑힌다. 달의 조합 문안, 12운성 문안, 자리 문안, 할 일 문장, 분야의 할 일 문장이 모두 이 방식이다. 두 사람의 리포트가 같은 문장을 나눠 쓰는 비율을 낮추려는 것이다.
- **달 순위 문장**: 달 섹션의 첫 문장은 그달의 총운 점수가 열두 달 가운데 몇 번째인지를 함께 말한다. 위의 네 달은 높은 쪽에서('세 번째로 높아요'), 아래의 네 달은 낮은 쪽에서 세고, 가운데 달은 '중간 정도예요'라고만 한다. 열두 달 점수가 모두 같으면 '다른 달과 같아요'다.
- **분야별 문단 순서**: 다섯 분야가 같은 틀로 읽히지 않게 분야마다 문단 순서(`AREA_ORDER`)와 문장의 짜임이 다르다. 총운보다 앞서는 달은 그 분야 점수가 50점 이상이고 낮은 달로 꼽히지 않은 달만 싣는다. 건강의 '피로가 쌓이기 쉬운 달'은 일주·월주와 어긋나는 관계가 서로 다른 글자 쌍으로 두 건 이상인 달이고, 그런 달은 건강 점수가 높은 달에서 뺀다.
- **반복 방지**: 용어의 뜻은 화면 순서대로 처음 나오는 곳에만 붙인다. 같은 (자리, 관계 종류)의 자리 문안은 변형을 한 번씩만 쓰고, 한 섹션 안에서 같은 자리의 뜻풀이('일주는 … 자리여서')는 한 번만 한다. 합·충이 없는 달의 설명(`NO_RELATION`)은 한 권에 한 번만 쓴다. 같은 무리 조합이 바로 앞 달과 이어지면(해마다 2·3월과 8·9월) `MONTH_PAIR_AGAIN` 을, 떨어진 달에 다시 나오면 남은 변형을 쓴다. '해 볼 일'과 '미룰 일'은 이미 쓴 문장을 건너뛰고, 그 분야의 문장을 다 쓰면 다음 순위 분야로 넘어간다. 분야 섹션이 낮은 달로 꼽은 달에는 그 분야의 '해 볼 일'을, 높은 달로 꼽은 달에는 '미룰 일'을 권하지 않고, 서로 엇갈리는 두 문장(`TIP_CONFLICTS`)이 같은 달에 함께 나오지 않게 한다.
- **시기 정리와 달 섹션의 일치**: 시기 정리(`timing`)가 근거로 든 합·충은 그달의 섹션에도 나오게 한다(달 섹션은 관계를 두 건까지만 싣는다).
- **12월의 '다음 해'**: 열두 달은 절기 달이라 12월 섹션의 범위가 다음 해 1월 초에 끝난다. 범위와 그 안의 날짜에 '다음 해'를 붙인다. 열두 번째 섹션은 제목이 '{다음 연도}년 1월'이다.
- **대운 시작 전**: 그해가 첫 대운보다 앞이면 `daeunContext` 가 대운이 시작되기 전이라는 점과 첫 대운이 시작하는 나이·연도를 알린다. 이때는 대운과 세운의 조합 문안을 쓰지 않는다.
- **만 19세 미만**(대상 연도에서 태어난 해를 뺀 값이 19 미만): `total` 의 둘째 문단에 바꾸어 읽는 법(재물은 용돈과 물건을 다루는 습관, 애정은 친구와 가족 사이의 관계, 일은 학교생활과 맡은 역할)을 붙인다. 직장·금융·연애 장면의 문안(`ADULT_TIP` 에 걸리는 문장)은 다른 변형이 남아 있으면 건너뛴다. 시주의 '자녀와 아랫사람'은 '동생과 후배'로 바꿔 쓰고, 대운 문단은 학업 방식과 친구 관계, 집안 분위기로 읽는다.
- **만 65세 이상**(같은 계산으로 65 이상): `total` 의 둘째 문단에 일터를 떠났을 때 바꾸어 읽는 법을 붙이고, 직장·시험 장면의 문안(`WORK_TIP`)을 같은 방식으로 건너뛴다.
- **장면 거르기의 한계**: 고를 변형이 남지 않으면 그대로 쓴다. 십성의 한 해 풀이처럼 공용 문안에서 오는 문장은 바꾸지 못하므로 읽는 법 안내가 그 몫을 맡는다.
- **점수 차이 설명**: 한 해의 총운 점수와 열두 달 평균의 차이가 15점 이상이면 `months` 머리말에 두 점수를 따로 계산한다는 설명을 붙인다.
- **시간 모름**: 태어난 시간을 모르면 시주를 말하지 않고, 시주를 빼고 봤다고 한 번 알린다.

**측정값**(2026-12-24 구현 검토 단계의 최종 측정. 출생 정보 320건을 2027년과 2028년으로 각각 돌린 값이고, 글자 수는 공백 제외다. 출처는 작업 기록이며 저장소에는 `yearly-overlap.test.ts` 의 기준값(`LIMIT`)과 머리 주석으로 남는다. 테스트의 표본은 60건과 어린 사주 14건이라 값이 조금 다를 수 있다)

| 항목 | 2027년 | 2028년 | 테스트 기준(`LIMIT`) |
|---|---|---|---|
| 분량 평균 | 14,603자 | 14,590자 | 평균 15,000자 이하, 모든 표본 12,000자 이상 |
| 평생 사주분석서와 글자 그대로 같은 문장(글자 수 비율) | 평균 9.1%, 최대 10.7% | 평균 9.1%, 최대 10.8% | 평균 12% 이하, 최대 14% 이하 |
| 서로 다른 두 사람 사이의 같은 문장 | 평균 28.6%, 최대 48.7% | 평균 28.5%, 최대 47.2% | 평균 30% 이하, 최대 50% 이하 |

- 분석서와 지금 겹치는 것은 달의 한 줄 요약, 그해 한 줄 제목, 용어의 뜻, 신살 문장이다. 신년운세 재구성은 평생 사주분석서의 조립기를 건드리지 않아, 재구성 전후로 분석서의 출력이 글자 단위까지 같았다(같은 작업 기록의 확인 결과. 성격 장과 머리글의 변경은 별개 항목이고 아래에 적었다).
- 사람 사이 겹침은 기준(30%, 50%)에 여유가 작다. 일주가 같은 두 사람은 달의 십성과 12운성이 모두 같아 50%를 넘는 쌍이 있고, 테스트는 따로 상한(`LIMIT.sameDayPillarMax`)으로 묶는다.
- 재지 않은 것: AI 다듬기를 거친 뒤의 겹침, Worker 에서의 CPU 시간, 인쇄 쪽수. 조립 시간은 테스트가 리포트 한 건 평균 300ms 이하로 묶는다.
- 테스트: `yearly-overlap.test.ts`(겹침·분량·형식·나이별 안내·문안 형식·조립기 구조), `yearly-facts.test.ts`(사실 계산기), `report.test.ts`(섹션 순서, 9천 자 이상, 2028년으로도 같은 구성), `catalog.test.ts`(상품 설명과 섹션 대조), `profile-report-fixes.test.ts`(옛 저장본 갱신, `ownsLifetime`), `plain-report.test.ts`(한 권 안 반복과 문체).

**남은 한계**

- 달 섹션의 문단 순서가 열두 번 같아 틀이 보인다. 분야 섹션도 뒤 절반(달 점수, 높은 달, 낮은 달)이 같은 틀이다.
- 세운이 원국과 합·충을 이루지 않는 사람은 `yearNatal` 이 짧다.
- 미성년, 특히 유아의 사주는 읽는 법 안내에 크게 기댄다. 공용 십성 문안의 승진·결혼·급여 같은 장면이 그대로 나온다.
- 월주의 충·형 문안은 모두 직장 장면이다.
- 공용 문안이 한신·구신의 뜻을 풀어 주지 않는다.
- '미룰 일' 머리말 아래에 미루라는 말이 아니라 '…는 일은 줄이고 …하세요' 꼴의 문장이 놓여 머리말과 내용이 어긋나는 달이 있다(`MONTH_AREA_DOWN`).
- 태어난 시간을 모르면 원국의 자리가 셋이므로, 상품 설명과 화면 문구(`yearly.overlapNotice`, `yearly.openReportBody`)는 자리의 개수를 말하지 않는다(2026-12-24 에 '네 자리' 표현을 뺐다). 리포트 본문은 시주를 빼고 봤다는 사실을 밝힌다.

### 평생 사주분석서의 성격 장과 머리글 (2026-12-24)

사주분석서의 성격 장(`report.ts` 의 `personalitySection`)은 `reading.ts` 의 `personalityParagraphs(chart, name, 'report')` 가 만든 여섯 문단이다. 순서는 일간 세 문단, 일주 문단, 개인 문단(월지에 놓인 십성과 세력이 큰 십성 무리 둘. 일주 문단이 일지의 십성을 이미 말하므로 일지 부분을 뺀 문서용 변형), 보완할 점이다. 무료 화면의 '타고난 성격'은 일간 첫 문단(`FREE_DM_PARAGRAPHS` = 1), 개인 문단, 보완할 점만 보여 주므로 일간 둘째·셋째 문단과 일주 문단은 이 장에만 있다. 한눈에 보기의 머리글(`overview.summary`)은 무료 화면과 같은 일주 한 줄 요약(일주 60가지)으로 바뀌었다. 이미 만든 리포트는 이 변경만으로 다시 만들지 않는다. `refreshIfStale` 이 사주분석서를 다시 만드는 조건은 날짜 기준이 바뀌었을 때와 프로필 이름이 바뀌었을 때뿐이어서, 저장본은 그때까지 옛 글을 유지하고 다시 만들어질 때 새 구성이 된다(아래 「권한과 생성」). 무료 화면 쪽 규칙은 [saju.md](saju.md)에 있다.

## API / 데이터 모델

| 엔드포인트 | 인증 | 비고 |
|---|---|---|
| `POST /reports` | ✓ | 만들기 또는 저장본 돌려주기. 권한이 없으면 402 + `details.productId` |
| `GET /reports`, `GET /reports/:id` | ✓ | 보관함 목록·본문. 권한이 사라졌으면 목록에서 빠지고 본문은 402 |
| `GET /reports/:id/progress` | ✓ | `{ status, progress }` 만 돌려준다. 본문은 읽지 않는다 |
| `GET /saju/sample-report` | - | 평생 사주분석서 견본(위 「견본」). 저장하지 않고 요청마다 만든다 |

요청·응답 형식은 [API.md 「유료 리포트 · AI 상담」](../API.md)을 본다. `reports` 테이블의 `generator` 는 `'rule' | 'ai' | 'polishing'` 이고, 다듬기 진행률과 담당 기한은 `polish_done`·`polish_total`·`polish_lease_until` 컬럼에 둔다. 요청마다 다른 Worker 인스턴스가 받을 수 있어 메모리가 아니라 DB 에 둔 것이다([architecture.md §4.2](../architecture.md)). 택일(`type='taekil'`)도 같은 테이블을 다른 뜻으로 쓴다([taekil.md](taekil.md)).

## 비즈니스 규칙 & 엣지케이스

### 권한과 생성

- **권한 확인**: 종류마다 권한 키를 확인하고 없으면 402 와 필요한 상품 ID 를 준다(`lifetime` → `report_saju_lifetime`, `yearly` → `report_newyear_<연도>`(그 상품이 카탈로그에 없으면 402 대신 400), `compatibility` → `report_compat`, `love` → `report_love`, `career_wealth` → `report_career_wealth`). 사주분석서는 미니 권한으로는 열리지 않는다. 신년운세 연도는 요청에 없으면 `targetFortuneYear()`(KST 10월부터 다음 해)다.
- **궁합**: 이미 열린 조합이면 차감 없이 열고, 아니면 궁합 1회권을 먼저 쓴다. 같은 사람끼리는 400 이다([compatibility.md](compatibility.md)).
- **규칙 기반 즉시 저장**: 권한을 확인한 뒤 규칙 기반 본문을 만들어 바로 저장하고 응답한다. AI 가 켜져 있으면 `generator: 'polishing'` 으로 저장하고 다듬기를 맡긴다.
- **결제 직후 미리 만들기**(`prewarm`): 결제 확정(웹 승인·그로블 웹훅·인앱결제)의 지급 알림을 받아 산 리포트를 만든다. 미니 리포트와 궁합 1회권은 대상 문서가 정해지지 않아 건너뛴다. 궁합은 주문의 순서(`profileId` → `partnerProfileId`)대로 만든다. 실패해도 결제는 그대로이고 처음 열 때 다시 만든다.
- **재사용**: 같은 사용자·프로필·종류·연도·상대의 리포트는 하나만 저장한다(DB 유니크 인덱스 `reports_target_uq`, 택일 제외). 결제 직후 미리 만들기와 첫 열람이 겹쳐도 `ON CONFLICT DO NOTHING` 으로 하나만 남고, 진 쪽은 먼저 저장된 행을 쓴다. 다시 열면 저장본을 준다. 궁합은 A×B 와 B×A 를 같은 리포트로 찾는다. 유니크 인덱스는 순서를 그대로 쓰므로, 두 순서를 동시에 처음 만들면 저장 직후 ID 가 큰 쪽이 자기 행을 지우고 먼저 만든 행을 쓴다.
- **낡은 저장본 갱신**: 열 때(`POST /reports`, `GET /reports/:id`) 저장본이 지금과 맞지 않으면 같은 ID 로 새 본문을 만든다(`refreshIfStale`). 사주분석서·궁합·연애·재물 리포트는 만든 때와 지금의 KST 연도·대상 연도 가운데 하나라도 다를 때, 모든 종류는 지금 프로필 이름으로 만든 제목이 저장된 제목과 다를 때다. `createdAt` 이 지금으로 바뀌어 보관함 맨 위로 오고, AI 가 켜져 있으면 다시 다듬는다. 다듬는 중이거나 프로필을 지운 리포트는 바꾸지 않는다.
- **옛 구성의 신년운세 저장본**(2026-12-24): 신년운세 리포트는 연도가 정해진 문서라 날짜로는 다시 만들지 않지만, 저장된 본문에 key `yearNatal` 섹션이 없으면 2026-12 구성 변경 이전의 글로 보고 열 때 새 본문으로 바꾼다(`refreshIfStale` 의 `hasYearNatal`). 새로 만든 본문에 `yearNatal` 이 있을 때만 바꾸므로, 바꾼 뒤의 저장본은 표식을 갖게 되어 리포트마다 한 번만 일어난다. AI 다듬기는 섹션 key 를 유지하므로 다듬은 뒤에도 표식이 남는다. 이름 변경의 24시간 간격과 무관하게 바로 바꾸고, 리포트 ID·권한·주문·질문권 원장은 그대로다. 다른 갱신과 같이 `createdAt` 이 지금으로 바뀌고, AI 가 켜져 있으면 다듬기가 한 번 다시 돈다(기존 구매자의 리포트마다 다듬기 비용이 한 번 더 든다). 다듬는 중인 행과 프로필을 지운 리포트는 옛 글 그대로 둔다. 두 요청이 함께 열어도 `createdAt` 조건부 UPDATE 로 한 번만 바꾼다. 회귀 테스트: `profile-report-fixes.test.ts`('신년운세 저장본').
- **프로필 삭제 전 만들어 두기**: `DELETE /profiles/:id` 는 지우기 전에 그 프로필로 산 리포트(평생·주제별·신년운세, 그 프로필이 들어간 궁합) 가운데 아직 없는 것을 만든다(`materializeForProfile`). 실패해도 삭제는 진행한다.
- **사주 없이 먼저 결제한 리포트**(2026-12-15): 저장한 사주가 없는 회원이 결제한 리포트는 대상이 정해질 때까지 보관함에 나오지 않고, 보관함 위쪽에 사주를 입력하라는 안내가 나온다. 사주를 처음 저장하면 서버가 그 사주로 권한을 열고 지급 직후와 같이 미리 만든다([payments.md](./payments.md) '사주 없이 먼저 결제하기').
- **중복 구매 차단**: 이미 모든 권한을 가진 리포트를 다시 사려 하면 주문 단계에서 409(`ALREADY_OWNED`)다. 평생 사주분석서는 미니 리포트가 여는 섹션을 모두 열므로, 평생 권한이 있는 프로필의 미니 리포트 주문도 409 다. 1회권이 든 상품(패키지, 상대 없는 궁합)과 질문권 팩은 이 검사를 하지 않는다. 미니 리포트의 계정당 1회 제한은 2026-12-23 에 없앴다. 저장한 사주마다 따로 살 수 있고, 같은 사주로 다시 사는 것만 이 검사가 막는다. 같은 두 사람의 사주 궁합 리포트를 가진 조합의 관계별 미니 궁합 주문도 409 다([payments.md](payments.md)).
- **환불 뒤**: 권한이 사라지면 보관함 목록에서 빠지고 본문은 402 다. 저장된 행은 지우지 않는다.

### AI 다듬기

- **대기열**: Cloudflare Queue `dalbit-saju-jobs`(바인딩 `JOBS`, `max_batch_size` 1, `max_retries` 2)에 `{ kind: 'polish', reportId }` 를 보내고, Worker 의 `queue` 처리기가 `runPolish` 를 실행한다. Node 테스트에서는 같은 프로세스에서 바로 실행한다.
- **나누기**: 초안을 섹션 단위로 약 3,500자 덩어리로 묶는다(`REPORT_CHUNK_CHARS`). 덩어리 수가 진행률의 전체 값이다. 사주분석서는 7덩어리 안팎이다.
- **동시 호출**: 리포트 하나에서 10개(`REPORT_CONCURRENCY`), AI 서비스 인스턴스 전체에서 16개(`REPORT_GLOBAL_CONCURRENCY`)까지 보낸다. 16개는 Haiku 의 분당 출력 토큰 한도의 절반 아래로 맞춘 값이다. 예전에는 4개씩 나눠 보내 첫 생성이 1분 가까이 걸렸다.
- **모델**: `ANTHROPIC_MODEL`(기본 `claude-haiku-5-5`), 호출 제한 시간 120초, SDK 재시도 2회, 구조화 출력. 성별은 보내지 않는다(성 고정관념이 섞일 여지를 줄이려는 것이다).
- **담당 기한(lease)**: 맡을 때 5분(`POLISH_LEASE_MS`)으로 잡고, 덩어리 하나가 끝날 때마다 그리고 다듬는 동안 1분(`POLISH_HEARTBEAT_MS`)마다 늘린다. 덩어리 하나가 기한보다 오래 걸려도 살아 있는 작업의 기한은 지나지 않는다. 조건부 UPDATE 로 맡으므로 같은 리포트를 두 작업이 함께 다듬지 않는다. 기한이 지나도록 진행이 없으면(작업이 끊김) 다음 열람이나 진행률 조회 때 처음부터 다시 다듬고, 그사이 AI 키를 뺐으면 규칙 기반으로 마무리한다.
- **대기열 전송 실패**: `JOBS.send` 가 실패하면 로그를 남기고 담당 기한을 비운 채 규칙 기반 본문으로 정상 응답한다. 다음 진행률 조회나 열람이 바로 다시 맡긴다.
- **AI 실패 시 대체 동작**: 덩어리 하나가 실패하거나 거절되면 그 덩어리는 초안을 유지한다. 다듬은 섹션이 초안에 없던 용어·한자·'당신'·비유를 들이거나(`introducesJargon`, `introducesFigurative`), 두 겹 추측 표현('~기 쉽다고 봐요')을 늘리면 그 섹션만 초안을 쓴다. 다듬은 덩어리가 하나도 없거나 작업 자체가 실패하면 `generator: 'rule'` 로 마무리한다. 리포트 생성 실패로 자동 환불하지는 않는다.
- **로그**: 리포트마다 `[ai:report] n덩어리 중 m개 다듬음 · 걸린 초 · 출력 토큰` 을 남긴다. 탈퇴로 행이 지워졌으면 저장하지 않고 끝낸다.
- 문체 기준은 [PLAIN_KOREAN.md](../PLAIN_KOREAN.md), 설명 정확성 기준은 [ACCURACY_REVIEW.md](../ACCURACY_REVIEW.md)를 따른다.

- **이름 변경 반영 간격**: 프로필 이름만 바뀐 리포트는 마지막으로 만든 지 `RENAME_REBUILD_INTERVAL_MS`(24시간)가 지난 뒤 열람할 때 새 이름으로 다시 만든다. 이름을 반복해 바꿔 AI 다듬기를 계속 돌리는 것을 막기 위해서다(2026-11-30 보안 점검). 날짜 기준이 바뀐 경우는 바로 다시 만든다.

관련 결정: ['AI로 만들었어요' 그림 안내 제거](../decisions/2026-12-remove-ai-image-notice.md), [유료 콘텐츠 품질 개선](../decisions/2026-12-paid-value-rebuild.md)(신년운세 리포트 재구성, 사주분석서 성격 장)

## 주의사항 / 알려진 이슈

### 버그 의심 (모두 해결)

1. 해결(2026-11-26): **궁합 리포트를 순서를 바꿔 열면 두 번 만들던 문제**. 재사용 조회가 두 순서를 함께 찾고, 동시에 처음 만들면 ID 가 큰 쪽이 물러난다. 자세한 내용은 [compatibility.md](compatibility.md) 이슈 1.
2. 해결(2026-11-26): **담당 기한이 최악의 호출 시간보다 짧던 문제**. `runPolish` 가 다듬는 동안 1분(`POLISH_HEARTBEAT_MS`)마다 담당 기한을 5분 뒤로 다시 늘린다. 덩어리 하나가 제한 시간 120초에 재시도 2회로 6분 넘게 걸리거나 서버 전체 동시 상한(16)을 기다려도, 작업이 살아 있는 동안에는 기한이 지나지 않아 다른 요청이 처음부터 다시 맡지 않는다. 작업이 죽으면 늘리기도 멈추므로 5분 뒤에는 예전처럼 다시 맡는다. 회귀 테스트: `report-polish.test.ts`('담당 기한과 대기열').
3. 해결(2026-11-26): **대기열 전송이 실패하면 첫 요청이 500 이던 문제**. `startPolish` 가 `JOBS.send` 실패를 잡아 로그를 남기고 담당 기한을 비운 뒤, 규칙 기반 본문과 `status: 'polishing'` 으로 정상 응답한다. 화면이 2초 뒤 진행률을 물으면 기한이 비어 있으므로 바로 다시 맡긴다(5분을 기다리지 않는다). 결제 직후 미리 만들기도 같은 방식이라 결제에는 영향이 없다.
4. 해결(2026-11-26): **저장본이 만든 시점에 고정되던 문제**. 열 때(`POST /reports` 의 저장본 재사용, `GET /reports/:id`) 두 가지를 확인한다. 사주분석서·궁합·연애·재물 리포트는 만든 때와 지금의 날짜 기준(KST 연도와 대상 연도)이 다르면, 모든 종류는 지금 프로필 이름으로 만든 제목이 저장된 제목과 다르면 같은 행(같은 ID)을 새 본문으로 바꾸고 `createdAt` 을 지금으로 고친 뒤 다시 다듬는다(`refreshIfStale`). 신년운세는 연도가 정해진 문서라 날짜로는 다시 만들지 않는다. 다듬는 중인 행과 프로필을 지운 리포트는 그대로 둔다. 두 요청이 함께 열어도 `createdAt` 조건부 UPDATE 로 한 번만 바꾼다. 날짜 기준은 1년에 두 번(1월 1일, 10월 1일) 바뀌므로 AI 다듬기 비용도 리포트마다 그 횟수만큼 더 든다. 회귀 테스트: `profile-report-fixes.test.ts`('저장본 갱신').
5. 해결(2026-11-26): **삭제한 프로필의 리포트**(FEATURES §22 #14). 프로필을 지우기 직전에 그 프로필로 산 리포트 중 아직 만들지 않은 것을 먼저 만든다(`materializeForProfile`). 그래서 미리 만들기가 실패한 채 프로필을 지워도 산 리포트가 보관함에 남는다. 이렇게 만든 리포트는 다듬기 작업이 실행될 때 프로필이 없으면 규칙 기반 본문으로 마무리한다. 의도된 동작으로 유지: 지운 프로필의 리포트는 보관함에 '삭제된 프로필'로 남고 본문도 열리지만, 근거 표는 출생 정보를 지웠으므로 다시 계산하지 않고 빠진다.
6. 해결(2026-11-26): **진행률 조회가 가볍지 않던 문제**. `progress()` 가 본문(`content`)을 읽지 않고 권한 판정과 진행 칸만 읽는다. 끊긴 다듬기를 다시 맡길 때만 본문을 읽는다.
7. 해결(2026-11-26): **보관함 목록의 권한 확인이 행마다 따로 나가던 문제**. `list()` 가 사용자의 `report:` 권한 키 전체와 구독 여부를 한 번씩만 읽고, 리포트마다 메모리에서 판정한다(`viewKeys`). 리포트 수와 무관하게 조회 수가 일정하다.
8. 해결(2026-11-26): **평생 권한이 있어도 미니 리포트를 살 수 있던 문제**. 중복 구매 검사(`commerce/entitlements.ts` 의 `ownsAllGrants`)가 `report:mini:<프로필>` 을 `report:lifetime:<프로필>` 로도 가진 것으로 본다. 평생 사주분석서가 있는 프로필로 미니 리포트를 주문하면 409(`ALREADY_OWNED`)라 계정당 1회 기회를 쓰지 않는다. 다른 프로필에는 그대로 살 수 있다. 회귀 테스트: `profile-report-fixes.test.ts`('미니 리포트').

### 미완성·운영 확인 필요

9. 남김(운영 일정): **2028 상품 준비 기한**(FEATURES §22 #10). 2027-09-30 까지 `report_newyear_2028`·`bundle_newyear_2028` 을 넣어야 한다. 해결(2026-11-26): 웹의 `ReadingView`·`CompatibilityPage` 는 이제 `bundle_newyear_<targetFortuneYear()>` 를 넘기므로 화면은 고칠 것이 없다. 상품이 없는 연도의 신년운세 리포트 요청은 400 이다([fortune.md](fortune.md) 이슈 2). 할 일은 카탈로그(`apps/api/src/modules/commerce/catalog.ts`)에 두 상품을 넣고 그로블 결제창을 연결하는 것이다. 리포트의 조립기와 문안은 연도를 인자로 받고 연도·간지를 적지 않아 고칠 것이 없고, `yearly-overlap.test.ts` 와 `report.test.ts` 가 이미 2028년으로도 돈다. 상품 설명을 새로 쓰면 `catalog.test.ts` 의 설명 대조표는 2027년 상품만 보므로 2028년 상품의 대조를 더할지 정해야 한다.
10. 바뀜(2026-12-13): **구독 판정은 관리자 전체 이용에 쓰인다**(FEATURES §22 #11). `access`·`yearlyUnlocked`·`compatUnlocked`·`topicUnlocked`·`canView` 가 모두 `commerce.isPremium` 을 먼저 본다. 구독 상품이 없어 일반 사용자는 해당하지 않지만, 2026-12-13 부터 `role=admin` 계정은 `isPremium` 이 참이라 모든 리포트를 결제 없이 연다([payments.md](payments.md) 「관리자는 모든 기능을 연다」). 그래서 죽은 코드가 아니다. 남은 구독 잔재(기간 이용권 `premium_until`)는 PRD §2 의 "구독 안 함" 결정과 같아 동작 문제가 없다.
11. TODO: 확인 필요. 그로블 결제창 15개는 2026-11-25 에 모두 연결하고 가격을 대조했다고 기록돼 있지만(FEATURES §22 #9), 링크 목록은 시크릿(`GROBLE_PRODUCT_LINKS`)이라 문서에서 확인할 수 없고, 웹훅의 `content.id` 가 링크 ID 와 같은지는 첫 실결제로 확인해야 한다([PAYMENTS.md §3.5](../PAYMENTS.md)). 2026-12-23 에 더한 `report_compat_mini` 의 결제창은 운영자가 새로 만들어 연결해야 한다([LAUNCH_TODO.md](../LAUNCH_TODO.md) §3).
12. TODO: 확인 필요. 앱(인앱결제)에서 리포트 PDF 저장이 화면과 같게 나오는지는 실기기 확인 항목으로 남아 있다([QA.md §4](../QA.md)).
13. 참고: 다듬기 작업 전체의 실행 시간에는 따로 상한이 없다. 덩어리 하나는 제한 시간 120초·재시도 2회로 끝나지만, 서버 전체 동시 상한을 기다리는 시간이 길어지면 Queue 소비자의 실행 시간 한도(15분)에 닿을 수 있다. 그때는 작업이 끊기고 담당 기한 늘리기도 멈추므로, 5분 뒤 다음 열람이 처음부터 다시 맡는다.
14. TODO: 확인 필요. 신년운세 리포트의 분량이 평균 약 14,600자로 늘어 다듬기 덩어리 수와 AI 비용이 함께 늘었을 것이다. 위 「목적」의 '나머지 약 20원'은 재구성 전의 추정이고, 재구성 뒤의 덩어리 수와 비용은 실측하지 않았다([COSTS.md §2](../COSTS.md)).
