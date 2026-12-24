# 사주 (입력 · 결과 · 내 사주 · 프로필 · 만세력 · 사주 기초)

> 기준일: 2026-11-26. `feat/cloudflare` 작업 트리의 코드를 기준으로 적었다. 이 문서는 [FEATURES.md](../FEATURES.md) §2·§10과 §22 중 이 도메인 항목을 대체한다.

## 목적

생년월일시를 받아 사주 원국을 계산하고, 규칙 기반 풀이를 무료 범위와 유료 범위로 나눠 보여 준다. 설계 원칙은 "결과 먼저, 가입은 나중에"다([architecture.md §4.1](../architecture.md)). 비회원도 입력만으로 결과를 끝까지 볼 수 있고, 저장하거나 결제하는 순간에만 게스트 세션과 프로필을 만든다. 저장한 사주(프로필)는 오늘의 운세·신년운세·궁합·리포트·상담이 모두 같은 ID 로 참조하는 기준 데이터다.

운영 상태는 이 문서의 모든 기능이 **운영 중**이다(로그인 없이 쓰는 만세력·사주 기초 포함). AI 는 쓰지 않는다.

## 사용자 흐름

1. **입력**: 웹은 첫 화면(`/`)의 그림 상품 카드·무료 배너 아래에 '무료로 내 사주 보기' 카드가 있다. 카드의 '내 사주 입력하기'를 누르면 입력 폼이 팝업(`BottomSheet`)으로 열리고, 넣으면 `/confirm` → `/result` 로 간다. 이 기기에 입력해 둔 생년월일(`birthDraft`)이 있으면 버튼이 '내 사주 풀이 보기'(`/result` 로 바로)로 바뀌고 아래에 '다른 생년월일로 보기'(팝업)를 둔다. 저장한 사주가 있는 회원은 '내 사주 풀이 보기'가 `/saju` 로 간다. 로그인한 회원에게는 기기 입력값을 쓰지 않으므로([결정 기록](../decisions/2026-12-member-saved-saju-only.md)), 저장한 사주가 없는 회원은 '내 사주 입력하기'가 사주 저장 화면(`/profiles/new?save=1&relation=self&next=/saju`)으로 간다. 2026-12-15 까지는 이 자리에 폼 전체가 펼쳐져 있었다([결정 기록](../decisions/2026-12-landing-form-popup.md)). 사주가 없을 때 머리말의 점통을 눌러도 같은 폼이 팝업으로 열리는데, 이쪽은 넣으면 그 자리에서 오늘의 운세를 보여 준다([fortune.md](fortune.md) 「오늘의 운세 뽑기」), 앱은 `/today` 로 바로 간다. `/input` 도 같은 폼이다. 순서는 이름 → 성별 → 생년월일 → 시간이며, 고급 설정에서 보정 방식과 자시 규칙을 고른다. "입력값 기억"을 체크하면 다음에 폼이 채워진다. 생년월일은 숫자 8자리로 입력하거나, 칸 오른쪽 달력 버튼(`components/BirthDatePicker.tsx`)으로 고른다. 달력은 연도·월을 목록에서 고르고 날짜를 누르는 방식이다(1920년~올해, 양력은 요일 달력이고 미래 날짜는 막는다, 음력은 1~30일만). 필수 항목은 생년월일·시간(또는 '시간을 몰라요')·성별 세 가지이고, 상단에 '필수 n/3' 으로 보인다. 태어난 곳은 묻지 않는다(2026-12-15 에 입력 칸과 도시 검색 시트를 없앰, [결정 기록](../decisions/2026-12-remove-birthplace.md)). 새로 넣는 사주는 모두 서울 시간대·경도(`Asia/Seoul`, 126.978)로 계산한다. 그 전에 다른 도시로 저장한 사주와 이 기기에 남아 있는 입력값은 그 도시를 그대로 쓴다: 폼 상태의 `cityId` 는 남아 있어 수정해 저장해도 바뀌지 않고, 계산 확인 화면과 저장 전 확인 창에는 서울이 아닐 때만 도시 이름이 보인다.
   - **만세력 미리보기**(`components/ManseryeokPreview.tsx`): 생년월일이 맞게 들어오면 태어난 시간 칸 아래에 시주·일주·월주·연주의 천간·지지를 오행 색으로 바로 보여 준다. 브라우저에서 서버와 같은 엔진(`@saju/core` `calculateSaju`)으로 계산하고, 시간을 모르거나 아직 덜 입력했으면 시주는 '-' 다. 성별이 비어 있으면 임시로 채워 계산한다(원국 여덟 글자는 성별과 무관). 엔진 코드는 따로 불러오되, 화면을 열 때 미리 받아 두고 자리를 확보해 표가 늦게 끼어들며 버튼이 밀리지 않게 한다. 배너 폼(`variant="banner"`, `TodayPage` 의 PC 전용 배너에만 쓰이는데 PC 도 모바일 틀로 보여 주므로 지금은 그려지지 않는다)에는 넣지 않는다.
   - **저장 전 확인 창**: 사주 추가·수정 폼(`/profiles/new`, `/profiles/:id/edit`, 임베드 폼)에서 저장을 누르면 「입력하신 내용이 맞나요?」 시트가 열려 이름·관계·생년월일(양력/음력·윤달)·태어난 시간·성별(예전에 서울이 아닌 도시로 저장한 사주는 태어난 곳도)과 만세력 미리보기를 보여 준다. '맞아요'를 눌러야 저장되고, '수정하기'는 폼으로 돌아간다. 비회원 첫 입력(익명 모드)은 원래 있던 `/confirm` 화면이 같은 역할을 한다.
2. **계산 확인**(`/confirm`): `POST /saju/chart` 로 음양력 변환, 요일, 보정 시각과 그 이유(경도 차이·서머타임)를 보여 준다. 생일에 절입이 있거나 절입 1시간 안에 태어났으면 엔진 경고를 쉬운 말로 바꿔 보여 준다(`plainWarning`).
3. **결과**(`/result`): 입력값은 브라우저 저장소(`STORAGE_KEYS.birthDraft`)에만 있고 서버에는 저장하지 않는다. `POST /saju/reading` 에 생년월일과 이름만 보낸다. 로딩 화면은 최소 1.5초 보여 준다(`MIN_LOADING_MS`).
4. **저장·결제**: 결과 화면에서 저장 버튼이나 결제를 누르면 게스트 세션을 만들고(`ensureSession`) 지금 계정의 프로필 목록을 받는다. 같은 출생 정보(이름을 넣었으면 이름까지)의 사주가 있으면 그 사주를 쓰고, 없으면 입력값을 새 프로필로 저장한 뒤 `/saju/:id` 로 옮긴다(`ResultPage` 의 `ensureProfile`). 새로 저장할 때 대표이거나 관계가 '본인'인 사주가 이미 있으면 관계 '기타'로, 없으면 '본인'으로 저장한다. 이름을 비웠으면 '나'(본인) 또는 '기타'가 이름이 된다. 결제는 회원만 가능하므로 게스트는 로그인 화면을 거쳐 돌아온다([payments.md](payments.md), [auth.md](auth.md)).
5. **내 사주**(`/saju`, `/saju/:profileId`): 하단 탭 '내 사주'. 마지막으로 고른 프로필(`STORAGE_KEYS.activeProfile`) → 목록 첫 번째 순서로 보여 주고, 프로필이 둘 이상이면 칩으로 바꾼다. 위에 신년운세 바로가기와 리포트 보관함 링크, 본문 아래에 '보고서 열기'·주제별 리포트 카드가 붙는다([reports.md](reports.md)). 저장한 사주가 하나도 없으면 빈 안내 대신 바로 사주 입력(`/profiles/new?save=1&relation=self&next=/saju`)으로 보낸다(replace 라 뒤로 가면 그 전 화면). 저장 직후 예전 빈 목록이 남아 있는 동안이나 `/saju/:profileId` 로 들어왔을 때는 보내지 않는다. 리포트 보관함의 빈 안내 버튼도 사주가 없으면 '내 사주 입력하기'로 바로 입력에 간다.
6. **사주 요약**(`/result/summary`, `/saju/:profileId/summary`): 결과·내 사주 화면의 '사주 요약' 카드에서 들어간다. 원국·분석(오행·강약·용신·십성·신살·합충·공망)·대운·분야별 한 줄·한눈에 보는 나를 한 장에 모으고 '텍스트로 복사'와 'AI에 물어볼 글로 복사'를 준다(아래 「AI에 물어볼 글」). 두 버튼은 인쇄에 찍히지 않는다(`print:hidden`). 풀이 화면과 같은 query key 를 써서 다시 계산하지 않는다.
7. **프로필 추가·수정**(`/profiles/new`, `/profiles/:id/edit`): 내 사주·마이·오늘·궁합의 추가 버튼과, 저장한 사주가 없을 때 마이페이지 패널의 '내 사주 등록하기'에서 들어간다. 저장하면 쿼리 캐시 전체를 무효화한다(아래 QA BUG-02).
8. **만세력**(`/manse`): 전체 운세 메뉴(첫 화면·오늘 화면의 '다른 운세 보기' 포함)에서 들어간다. 날짜를 고르면 양력·음력, 연주·월주·일주, 입춘 전이면 "아직 지난해 간지" 안내, 그해 24절기 시각(KST)을 보여 준다. 아래에 택일 바로가기 카드가 있고, 고른 날이 오늘 뒤면 그 날짜를 넘긴다([taekil.md](taekil.md)).
9. **사주 기초**(`/basics`): 천간·지지·일간·오행·십성·용신·대운 설명. 전체 운세 메뉴(`BasicsLink`), 사주 입력·계산 확인 화면 아래(`BasicsLink`), 풀이 화면의 용어 시트(`TermSheet`)에서 들어간다. 첫 화면 머리말의 '사주가 처음이라면 사주 기초부터 보기'와 사주표의 기초 버튼은 화면을 옮기지 않고 같은 본문을 팝업(`BasicsDialog`)으로 연다. 이 화면이 문체 기준의 기준 예시다([PLAIN_KOREAN.md](../PLAIN_KOREAN.md)). 본문 아래에 계산 방법 화면 바로가기(`AccuracyLink`)가 있다.
10. **계산 방법과 검증**(`/accuracy`, 제목 「달달사주는 이렇게 계산해요」): 계산 원칙(규칙 기반·결정론적, AI 는 간지를 계산하지 않음), 절기 기준 년·월주, 일주·시주, KASI 음력, 표준시 변경(1908~1911·1954~1961 UTC+8:30)과 서머타임, 출생지 경도 보정, 자시·시간 모름, 2026-12-02 독립 검증 결과, 다른 서비스와 결과가 다른 이유와 고급 설정에서 바꾸는 법, 계산 범위와 한계를 열 개 카드로 보여 준다. 검증 요약은 본문 위에 그린다(PC 도 같은 모바일 화면). 하단 탭이 있고 로그인 없이 보며, 사전 렌더링·sitemap 대상이다([seo.md](seo.md)). 들어오는 곳: 전체 운세의 사주 기초 바로가기 아래, 사주 기초 본문 아래. 검증 수치는 `apps/web/src/lib/accuracy.ts` 에 있고 [SAJU_ENGINE.md §4.1](../SAJU_ENGINE.md)과 같아야 한다.

## 관련 파일

| 구분 | 경로 |
|---|---|
| 머리말·마이페이지 패널 | `apps/web/src/components/HeaderActions.tsx`(질문권 알약·문의하기·☰), `apps/web/src/components/MyDrawer.tsx`(패널, `CREDITS_ANCHOR`), `apps/web/src/components/ui.tsx`(`PageHeader` 의 `actions`), `apps/web/src/hooks/useLogout.ts` |
| 화면 | `apps/web/src/pages/BirthFormPage.tsx`(`BirthForm`: 입력·추가·수정 공용), `apps/web/src/pages/birth/`(`BannerForm.tsx`·`FormGuide.tsx`·`Sheets.tsx`), `apps/web/src/pages/ConfirmPage.tsx`, `apps/web/src/pages/ResultPage.tsx`, `apps/web/src/pages/MySajuPage.tsx`, `apps/web/src/pages/SummaryPage.tsx`, `apps/web/src/pages/BasicsPage.tsx`, `apps/web/src/pages/AccuracyPage.tsx`, `apps/web/src/pages/MiscPages.tsx`(`MansePage`), `apps/web/src/pages/LandingPage.tsx` |
| 공통 본문 | `apps/web/src/components/ReadingView.tsx`(결과·내 사주 공용, 결제 시트 선택), `apps/web/src/components/ReadingSection.tsx`(`navLabel`, 잠금 카드, 사실 한 줄 상자), `apps/web/src/components/PaywallSheet.tsx`(결제 시트, 후보 판정), `apps/web/src/components/PillarTable.tsx`, `apps/web/src/components/ElementBars.tsx`, `apps/web/src/components/DaeunTimeline.tsx`, `apps/web/src/components/TermSheet.tsx`, `apps/web/src/components/BasicsDialog.tsx`, `apps/web/src/components/SampleReportLink.tsx`(견본 링크) |
| 웹 로직 | `apps/web/src/lib/birth.ts`(폼 검증·변환, 도시 목록, `sameBirth`·`draftProfileFields`), `apps/web/src/lib/sajuSummary.ts`(`buildSajuSummary`, `summaryToText`, `chartToAiPrompt`), `apps/web/src/lib/sajuBasics.ts`, `apps/web/src/lib/accuracy.ts`(계산 방법 화면 메타·검증 수치), `apps/web/src/lib/storage.ts`, `apps/web/src/lib/products.ts`(`isListed`, `isBuyable`: 상품 진열·판매 가능 판정) |
| API | `apps/api/src/modules/saju/routes.ts`(`resolveChart`, `dateQuery`, 만세력), `apps/api/src/modules/profiles/routes.ts`, `apps/api/src/modules/profiles/service.ts` |
| 풀이 생성 | `apps/api/src/modules/interpretation/reading.ts`(`buildBasicReading`, `personalityParagraphs`, `strengthDir`, `targetFortuneYear`), `apps/api/src/modules/interpretation/lock.ts`(`lock`, `syncLockFacts`), `apps/api/src/modules/interpretation/lockFacts/saju.ts`(`sajuLockFact`, `sajuLockToc`, `sajuLockKeyOf`), `apps/api/src/modules/interpretation/content/`(무료 성격 풀이 조각 `personalityFacts.ts`, 분야 요약 조각 `summaryFacts.ts` 포함), `apps/api/src/modules/interpretation/verdicts.ts`(`rankTenGodGroups`, `groupShare`) |
| 권한 판정 | `apps/api/src/modules/reports/service.ts`(`access`) |
| 계산 엔진 | `packages/saju-core/src/chart.ts`, `packages/saju-core/src/calendar.ts`, `packages/saju-core/src/basics.ts`, `packages/saju-core/src/elements.ts`, `packages/saju-core/src/shinsal.ts`, `packages/saju-core/src/relations.ts`, `packages/saju-core/src/luck.ts` |
| 계약 | `packages/shared/src/birth.ts`(`birthInputSchema`), `packages/shared/src/saju.ts`(`chartRequestSchema`), `packages/shared/src/profileSchemas.ts`(`profileCreateSchema`), `packages/shared/src/profile.ts`(관계 목록·고를 수 있는 관계·`relationText`) |
| 테스트 | `packages/saju-core/test/pillars.test.ts`, `packages/saju-core/test/analysis.test.ts`, `packages/saju-core/test/astro-crosscheck.test.ts`(astronomy-engine 독립 검증), `apps/web/src/lib/__tests__/aiPrompt.test.ts`(AI에 물어볼 글), `apps/api/test/api.test.ts`, `apps/api/test/profile-report-fixes.test.ts`, `apps/api/test/plain-reading.test.ts`, `apps/api/test/reading-variety.test.ts`(무료 풀이의 가짓수·분량·유료 경계), `apps/api/test/lock-core.test.ts`·`lock-boundary.test.ts`·`lock-facts-saju.test.ts`(잠금 함수, 잠긴 응답의 칸, 사실 한 줄), `apps/web/src/components/__tests__/ReadingSection.test.tsx`·`PaywallSheet.test.tsx`, `apps/web/src/pages/__tests__/ResultPage.test.tsx`, `apps/web/src/lib/__tests__/core.test.ts`, `apps/api/test/plain-tone.test.ts`, `e2e/onboarding.spec.ts`, `e2e/input-validation.spec.ts`, `e2e/profile-edit.spec.ts`, `e2e/summary.spec.ts`, `e2e/basics.spec.ts`, `e2e/content.spec.ts`(만세력), `apps/web/src/components/__tests__/HeaderActions.test.tsx`, `e2e/header-actions.spec.ts`(머리말 버튼·마이페이지 패널) |

## API / 데이터 모델

| 엔드포인트 | 인증 | 비고 |
|---|---|---|
| `POST /saju/chart` | opt | `birth` 또는 `profileId`. `profileId` 는 토큰이 있어야 하고 소유자만 |
| `POST /saju/reading` | opt | 권한에 따라 유료 섹션을 서버에서 잘라 보낸다 |
| `POST /saju/years?from&to` | opt | 연도별 세운 점수. 기본 범위는 올해(KST) −2 ~ +7, 최대 30년 |
| `GET /saju/manse?date=YYYY-MM-DD` | - | 날짜가 없으면 오늘(KST) |
| `GET /saju/sample-report` | - | 평생 사주분석서 견본(예시 사주, 잠금·AI 다듬기 없음). [reports.md](reports.md#견본) |
| `GET·POST /profiles`, `GET·PATCH·DELETE /profiles/:id` | ✓ | 게스트 토큰도 통과한다 |

요청·응답 형식은 [API.md 「프로필」「사주 · 운세 · 궁합」](../API.md), 계산 규칙(음양력·절기·보정·자시·대운·용신)은 [SAJU_ENGINE.md §1~§5](../SAJU_ENGINE.md)를 본다. 프로필은 `profiles` 테이블에 출생 정보를 그대로 저장하고, 원국은 저장하지 않고 요청마다 다시 계산한다(`chartOf`). 권한 키 모양은 [architecture.md §4.4](../architecture.md)를 본다.

## 비즈니스 규칙 & 엣지케이스

### 무료·유료 경계 (결과·내 사주 화면)

| 섹션 | 무료 | 미니 리포트(`report_saju_mini`, 990원) | 평생 사주분석서(`report_saju_lifetime`, 9,900원) |
|---|---|---|---|
| 한눈에 보는 나(성격·잘하는 것·조심할 것·필요한 것·행운 포인트) | 공개 | 공개 | 공개 |
| 총평·성격·오행·용신·신살 | 공개 | 공개 | 공개 |
| 재물·연애·직업 | 잠금 | 공개 | 공개 |
| 건강·십신·대운·올해(10월부터는 다음 해) 운세 | 잠금 | 잠금 | 공개 |

- **잠금 방식**(2026-12-24, [결정 기록](../decisions/2026-12-paid-value-rebuild.md)): 잠긴 섹션은 `lock()`(`interpretation/lock.ts`)이 허용 목록의 칸만 담아 새로 만든다. 남는 칸은 `key`, `title`, 한 줄 요약(`summary`), `paragraphs`, 목차(`toc`), 사실 한 줄(`lockFact`), `locked: true`, `unlockProductId` 여덟 개다. 본문, 근거 줄(`basis`), 점수(`score`), 키워드(`keywords`), 해 볼 일(`tips`)은 응답에 없다. 그전에는 본문 첫 문단을 80자까지 잘라 미리보기로 실었는데, 지금은 본문을 한 글자도 싣지 않는다. `paragraphs` 에는 사실 한 줄과 같은 문장 하나만 들어 있다(`paragraphs` 만 그리는 옛 웹·앱 번들을 위한 것이다). 서버가 자르므로 화면을 조작해도 본문을 볼 수 없다.
- **사실 한 줄**(`lockFact`): 본문 미리보기 대신 그 사주에서 계산한 사실을 한두 문장으로 보여 준다(`lockFacts/saju.ts` 의 `sajuLockFact`). 재료는 무료로 내려가는 원국에서 누구나 다시 셀 수 있는 값뿐이다. 달달사주가 환산한 등급과 점수, 해석, 조언은 유료 본문에만 두고, 무료 「타고난 성격」 섹션이 이미 말하는 일지 십성·월지 십성·세력이 큰 십성 무리·강약·용신도 되풀이하지 않는다. 십성을 세는 기준은 `chart.tenGodCount` 와 같다(일간은 빼고, 지지는 지장간 본기 기준이며, 태어난 시간을 모르면 시주가 없어 일간을 뺀 글자가 다섯이다). 용어 뜻이 붙기 전 길이는 120자 이하이고, 넘으면 둘째 문장을 뺀다. 용어 뜻은 화면 순서대로 처음 나오는 자리에 붙고(`defineTerms`), `syncLockFacts` 가 뜻이 붙은 뒤의 문장으로 `lockFact` 를 맞춘다.

  | 섹션 | 사실 한 줄의 재료 |
  |---|---|
  | 재물 | 재성이 어느 오행의 글자인지, 몇 개가 어느 기둥에 놓였는지(없으면 없다는 사실), 재물 풀이에서 함께 보는 식상·비겁의 개수 |
  | 연애 | 배우자성(남성은 재성, 여성은 관성)의 개수와 놓인 글자 자리, 배우자성과 생하는 관계인 무리(남성은 식상, 여성은 인성)의 개수 |
  | 직업 | 관성·식상·인성 세 무리의 개수, 그 가운데 가장 많은 무리가 놓인 기둥 |
  | 건강 | 일간의 오행과 그 오행의 글자 수(천간·지지별), 글자가 없는 오행이나 글자 수가 가장 적은 오행 |
  | 십성 | 일간을 뺀 글자가 십성 열 가지 가운데 몇 가지에 해당하는지, 가장 많은 십성과 놓인 기둥, 글자가 없는 십성 무리 |
  | 대운 | 지금 지나는 대운의 간지·나이·연도, 그 천간과 지지의 십성, 다음 대운으로 넘어가는 해(대운이 시작되기 전이면 첫 대운, 여덟 대운이 끝난 뒤면 지나온 대운) |
  | 올해(10월부터는 다음 해) 운세 | 대상 연도의 간지, 그 천간과 지지의 십성, 그해가 그 시점 대운의 몇 번째 해인지 |

  가상의 사주 400개로 센 서로 다른 문장 수는 재물 326, 연애 194, 직업 256, 건강 281, 십성 349, 대운 392, 그해 운세 386이고, 용어 뜻이 붙은 뒤의 길이는 실제 화면 순서로 최대 190자다(`apps/api/test/lock-facts-saju.test.ts` 머리 주석, 2026-12-24 실측). 같은 테스트가 길이 한도(뜻이 붙기 전 120자, 붙은 뒤 220자)와 무료 화면 글과의 겹침을 검사한다.
- **서버 목차**(`toc`): 잠금 카드의 「이어서 읽을 수 있는 내용」은 서버가 내려 준다(`sajuLockToc`). 항목은 2~4줄이고 그 사람의 본문에 실제로 들어가는 문단만 적는다. 예를 들어 재물 목차의 「재능을 수입으로 연결하는 방법」은 식상이 2개 이상일 때만, 십성 목차의 「없는 무리가 뜻하는 것」은 글자가 없는 무리가 있을 때만 나온다. 화면은 서버 목차를 먼저 쓰고, 목차가 없는 옛 응답에서만 `ReadingSection.tsx` 의 고정 목차(`TOC`)를 쓴다.
- **화면의 잠금 표시**: 잠긴 섹션은 제목과 한 줄 요약 아래에 사실 한 줄 상자(라벨 「내 사주에서 확인한 사실」, `paywall.factLabel`)를 그리고, 그 아래 잠금 카드에 안내 문장·목차·버튼을 둔다(`ReadingSectionCard`). `lockFact` 가 없는 옛 응답이면 받은 문단을 아래쪽이 흐려지게 그린다. 섹션 바로가기 칩은 잠긴 섹션에 자물쇠 아이콘을 붙인다(모바일과 PC 모두, 읽기 도구에는 「잠김」으로 읽힌다, `a11y.locked`).
- 잠긴 응답에 남는 칸과 유료 문장이 새지 않는지는 `apps/api/test/lock-boundary.test.ts`(사주·신년운세·궁합 화면별 11건)와 `apps/api/test/reading-variety.test.ts` 가 응답 JSON 으로 검사한다. 후자의 실측으로는 전체 공개 응답의 유료 섹션 문장 가운데 무료·미니 응답에 들어 있는 것이 0건이다(150건 표본의 문장 23,209개).
- 사주표(8글자, 전문가 보기의 지장간·12운성·납음·신살)와 오행 분포는 무료다.
- 사주 요약의 분야별 한 줄은 섹션 `summary` 를 그대로 쓰므로 잠긴 분야의 한 줄도 보인다. 의도된 동작이다. 재물·연애·직업의 한 줄을 만드는 규칙은 아래 「무료 풀이의 구성」에 있다.
- **결제 시트 구성**(`ReadingView` 의 `openPaywall`): 재물·연애·직업 잠금을 누르면 미니 리포트·평생 사주분석서·신년 패키지, 그 밖의 잠금을 누르면 평생 사주분석서·신년 패키지 차례로 보여 주고 맨 앞 상품을 골라 둔다. 누른 버튼에 적힌 상품이 늘 맨 앞이다(2026-12-13: 990원 버튼을 눌렀는데 9,900원 평생 사주분석서가 골라져 있어 모르고 큰 금액을 결제할 수 있던 문제를 고침). 신년 패키지는 대상 연도의 것(`bundle_newyear_<targetFortuneYear()>`)이고, 그해 상품이 카탈로그에 없으면 시트가 목록에서 뺀다.
- **잠금 카드 버튼**: '사주 미니 리포트 열기 · 990원', '평생 사주분석서 열기 · 9,900원'처럼 상품 이름과 가격을 함께 적는다(`paywall.ctaProduct`). 한 화면에 두 가격이 섞여 있어 무엇을 사는지 버튼에서 보이게 했다. 상품을 불러오기 전이거나 그 상품을 살 수 없으면 '전체 풀이 열기'(`paywall.ctaNoPrice`)만 적고, 결제 시트는 살 수 없는 상품을 빼고 보여 준다. 살 수 있는지는 잠금 버튼(`ReadingView` 의 `unlockProductOf`)과 결제 시트(`PaywallSheet` 의 후보)가 같은 함수 `isBuyable`(`apps/web/src/lib/products.ts`)로 판정한다(2026-12-24, 그전에는 버튼과 시트의 기준이 달랐다). `isBuyable` 은 서버가 살 수 있다고 내려 주고(`purchasable`), 출시 예정이 아니며(`comingSoon` 아님), 이 빌드에서 진열하는 상품(`isListed`)일 때 참이다. `isListed` 는 앱과 토스 미니앱에서는 늘 참이고, 웹에서는 그 상품의 결제창이 연결되지 않았을 때(`webCheckout: false`)만 거짓이다. 그래서 웹 결제창이 연결되지 않은 상품의 이름과 가격은 버튼에 적히지 않고 시트의 기본 선택도 되지 않는다. 계정당 구매 한도를 채운 상품도 같은 판정으로 빠지는데, 2026-12-23 부터 미니 리포트에 한도가 없어 지금 카탈로그에는 해당하는 상품이 없다. 결제 시트의 기본 소제목('8개 영역 · 대운 흐름 · 올해 월별 흐름')은 평생 사주분석서를 골랐을 때만 보인다.
- **권한 판정**(`reports.access`): `report:lifetime:<프로필>` 이 있으면 전체, `report:mini:<프로필>` 이 있으면 미니, 아니면 무료. 권한은 프로필 ID 에 걸리므로 비회원 결과(`birth` 로 요청)는 산 사람이라도 언제나 무료 범위다. 상품·가격 규칙은 [reports.md](reports.md).
- 미니 리포트는 저장한 사주마다 990원에 따로 살 수 있고(2026-12-23, 그전에는 계정당 1회), 권한은 프로필 하나에만 걸린다. 같은 사주로는 다시 살 수 없고, 평생 사주분석서가 있는 사주로도 살 수 없다(409 `ALREADY_OWNED`). 결과 화면을 여는 권한일 뿐 보관함에 문서를 만들지 않는다. 계정당 1회로 묶었던 이유(첫 결제 유도용 입문 상품, 여러 번 살 수 있으면 사주마다 990원씩 사는 편이 평생 사주분석서보다 싸져 상위 상품 판매가 줄 수 있다는 2026-12-14 점검)는 [decisions/2026-10-mini-report-once-per-account.md](../decisions/2026-10-mini-report-once-per-account.md)에, 그 제한을 없앤 결정은 [decisions/2026-12-mini-per-person-and-relation-compat.md](../decisions/2026-12-mini-per-person-and-relation-compat.md)에 있다.
- **평생 사주분석서로 넘어가는 안내**(2026-12-14): 9,900원을 낼 이유가 화면에서 보이지 않는다는 점검 결과에 따라 세 가지를 더했다.
  - 미니 리포트로 재물·연애·직업을 연 사람에게는 직업 섹션 바로 뒤에 '재물·연애·직업 다음은 10년 단위의 흐름이에요' 카드를 둔다(`paywall.lifetimeNextTitle`). 평생 사주분석서에만 있는 내용(건강·십성·대운·올해·내년 운세·열두 달 흐름)을 적고, 견본 링크와 '평생 사주분석서 열기 · 9,900원' 버튼이 있다(버튼은 `isBuyable` 일 때만). 분량을 쪽수로 적던 'A4 20쪽 안팎' 표현은 2026-12-24 에 이 카드(`paywall.lifetimeNextBody`)와 리포트 열기 카드(`result.lifetimeCardBody`·`result.lifetimeCardBodyPdf`)에서 뺐고, 지금은 '한 문서로 정리해 드려요', '한 권으로 정리했어요'라고만 적는다.
  - 잠긴 대운 섹션에도 모바일에서 대운 칸(`DaeunTimeline`, 시작 나이·두 글자·시기의 성격)을 보여 준다(`ReadingSectionCard` 의 `preview`). 대운 칸은 원국에서 바로 나오는 무료 정보이고 PC 는 원래 오른쪽 보조 영역에 늘 보였다. 대운마다의 풀이와 시기별 조언은 계속 잠겨 있다.
  - 결과 화면 맨 아래 '전체 풀이 열기' 버튼 아래, 결제 시트(평생 사주분석서나 그것이 든 신년 패키지를 골랐을 때), 상점(같은 조건, 결제 버튼 아래)에 견본 링크(`SampleReportLink`)를 둔다. 견본은 [reports.md](reports.md#견본).

### 무료 풀이의 구성 (2026-12-24)

무료 성격 풀이가 일간 10가지로만 갈려 같은 일간이면 글이 같던 문제를 고쳤다. 문장을 통째로 늘리지 않고 조각을 조립하며, 조각은 `content/personalityFacts.ts` 와 `content/summaryFacts.ts` 에 있다. 결정의 배경은 [결정 기록](../decisions/2026-12-paid-value-rebuild.md)에 있다.

- **머리글**(`headline`): 일주(60가지)의 한 줄 요약(`dayPillarContent(chart).summary`)이다. 그전에는 일간 기준이라 같은 일간이면 머리글이 같았다. 60일주에서 60가지가 나오고 가장 긴 것이 40자다.
- **한눈에 보는 나**(`keyPoints`): 다섯 줄마다 열쇠가 다르고, 줄마다 근거(`basis`)가 붙는다.

  | 줄 | 열쇠 | 근거 표기 |
  |---|---|---|
  | 성격 | 일간(`STEM_PLAIN` 의 `trait`, 10가지) | 일간 이름 |
  | 잘하는 것 | 월지에 놓인 십성(`KEY_GOOD_BY_MONTH`, 10가지) | 월지의 십성 |
  | 조심할 것 | 세력이 가장 큰 십성 무리 × 강약 방향 셋(`KEY_CAUTION`, 15가지) | 가장 큰 십성 무리와 강약 단계 |
  | 필요한 것 | 용신 오행 | 용신 |
  | 행운 포인트 | 용신 오행(`luckyPoint`) | 용신 |

  강약 방향(`strengthDir`)은 극신약·신약이 약함, 중화가 균형, 신강·극신강이 강함이다. 화면은 줄 아래에 근거를 작은 글씨로 보이고 카드 아래에 "십성 무리의 세력과 강약은 달달사주 기준"이라는 안내(`result.keyPointsBasisNote`)를 둔다. 사주 요약 화면의 '텍스트로 복사' 글에도 근거가 괄호로 붙는다(`summaryToText`).
- **타고난 성격 섹션**(`personalityParagraphs` 의 `free`): 일간 첫 문단 하나(`FREE_DM_PARAGRAPHS` = 1), 개인 문단, 보완할 점으로 이루어진다. 일간의 둘째·셋째 문단과 일주 문단은 평생 사주분석서의 성격 장에만 들어간다([reports.md](reports.md)).
  - 개인 문단(`personalFacts`)의 첫 문장은 일지(태어난 날의 지지)와 월지(태어난 달의 지지)에 놓인 십성을 각각 가까운 사이에서 보이는 태도와 일터에서 보이는 모습으로 잇는다(`TEN_GOD_FACE`). 두 십성이 같으면 한 문장으로 합친다. 둘째 문장은 세력이 큰 십성 무리 1위와 2위를 잇는다(`GROUP_LEAD`, `GROUP_NEXT`).
  - 일지·월지의 십성은 전통 명리학의 개념이고(지지의 십성은 지장간 본기 기준), 무리의 세력 순위(`rankTenGodGroups`: 자리별 가중 세력 순, 월지와 일지에 무게를 더 둔다)는 달달사주 기준이다. 그래서 둘째 문장이 '달달사주 기준으로'라고 밝힌다.
  - 세력 1위나 2위에 든 무리가 글자 수로는 0개인 사주에서는 세는 기준이 다르다는 문장(`GROUP_HIDDEN_NOTE`)이 문단 끝에 붙는다. 재물 요약과 잠금 카드는 글자 수로 말하기 때문이다. 1,200건 표본에서 11건이 이에 해당한다.
  - 근거 줄(`basis`)은 일간, 일주, 일지·월지의 십성, 일지의 12운성, 가장 큰 무리와 그다음 무리의 세력 비율(`groupShare`), 강약을 적는다.
- **분야 요약**(재물·연애·직업 섹션의 `summary`): 잠겨 있어도 보이는 한 줄이며 앞 조각과 뒤 조각을 이어 만든다.

  | 분야 | 앞 조각 | 뒤 조각 | 가짓수 |
  |---|---|---|---|
  | 재물 | 재성 개수: 0개, 1~2개, 3개 이상(`WEALTH_HEAD`) | 식상 2개 이상, 아니면 비겁 3개 이상, 둘 다 아님(`WEALTH_TAIL`) | 9 |
  | 연애 | 일지에 놓인 십성의 무리 다섯(`LOVE_HEAD`) | 배우자성 개수: 0개, 1~2개, 3개 이상(`LOVE_TAIL`) | 15 |
  | 직업 | 관성·식상·인성 가운데 2개 이상이면서 가장 많은 무리(`CAREER_HEAD`). 없으면 '일간의 기질로 보면' | 일간별 잘 맞는 일 세 가지 + '같은 일이 잘 맞아요' | 40 |

  한 줄의 길이는 재물·연애가 55자 이하, 직업이 70자 이하다.
- **태어난 시간을 모를 때**: 십성 무리의 세력과 강약을 여섯 글자로 계산한다. 시간을 넣으면 개인 문단과 '조심할 것' 줄이 달라질 수 있고, 성격 섹션의 근거 줄이 이 점을 알린다.
- **측정값**(`apps/api/test/reading-variety.test.ts` 머리 주석, 2026-12-24 실측, 고정 시드의 1960~2007년생 1,200건):
  - 성격 섹션 본문은 942가지(78.5%)이고 가장 흔한 글이 0.50%다. 같은 일간 두 사람의 성격 본문이 완전히 같은 비율은 0.53%다.
  - 한눈에 보는 나 다섯 줄의 조합은 563가지다. 요약에서 가장 흔한 값의 비율은 재물 30.0%, 연애 13.5%, 직업 6.33%다.
  - 분량(공백 제외)은 성격 본문 평균 407.7자, 화면 전체 평균 2,413자다. 잠긴 일곱 섹션에서 보이는 글(요약과 사실 한 줄)은 평균 765자다.
  - 같은 일간 두 사람의 화면 전체 문장 겹침은 평균 40.4%이고(다른 일간은 23.5%), 테스트가 45% 이하로 고정한다. 화면 전체에는 잠긴 섹션의 요약과 사실 한 줄이 포함된다.
- **목표에 못 미친 항목**: 설계 목표는 "같은 일간 두 사람의 무료 화면 문장 겹침 50% 이하"였는데, 무료 네 섹션과 머리글·한눈에 보는 나만 세는 방식으로는 50.9%다(고치기 전 61.2%). 오행·용신·신살 섹션의 개념 설명 문장과 성격 섹션의 일간 문단·보완할 점이 일간이 같으면 같기 때문이다(성격 섹션만 보면 문장의 80.9%가 같다). 이 값은 테스트가 단정하지 않고 실행할 때 출력만 한다.
- 보관함에 이미 저장된 평생 사주분석서는 이 변경만으로 다시 만들어지지 않는다. 저장본은 기준 연도가 바뀌었거나 프로필 이름이 바뀌었을 때 열면서 새로 만들어지고(`reports/service.ts` 의 `refreshIfStale`), 그때 새 구성의 성격 장이 들어간다([reports.md](reports.md)).

### 입력 검증

- 서버(`birthInputSchema`): 연도 1900~2100, 월 1~12, 일 1~31, 시·분은 비워도 된다(시간 모름 → 시주 없이 6글자). 성별 필수. 시간대·경도·보정 방식·자시 규칙은 선택이고 기본값은 `Asia/Seoul`, 126.978, `lmt`, `nextDay` 다.
- 실재하지 않는 날짜, 없는 윤달, 음력 범위 밖(1000~2050년 밖)은 엔진이 `SajuInputError` 로 거절하고 400 이 된다. 프로필 저장·수정도 저장 전에 같은 계산으로 검증한다.
- 웹 폼(`lib/birth.ts`)은 연도를 1900~2050 으로, 이름을 12자로 더 좁게 막는다. 서버는 프로필 이름 1~20자(앞뒤 공백 제거), 비회원 `name` 은 20자까지 받는다.
- 웹 폼에서 이름을 비우면 본인은 '나', 그 밖의 관계는 관계 이름으로 저장한다. 풀이는 '나'·'본인' 같은 이름을 부르지 않는다(서버 `displayName`).
- 화면에서는 해외 출생지를 넣을 수 없다(태어난 곳을 묻지 않음). 서버 스키마와 엔진은 시간대·경도를 그대로 받으므로, 예전에 해외 도시로 저장한 사주는 계속 그 값으로 계산한다. E2E 는 뉴욕으로 저장된 사주를 수정해도 시간대·경도가 유지되는지 확인한다(`e2e/profile-edit.spec.ts`).

### 프로필

- 한 계정에 50개까지 저장한다(`MAX_PROFILES`). 넘으면 400. 개수 확인과 저장은 `atomic()` 한 묶음이라 동시에 저장해도 넘지 않는다.
- **대표 프로필**: 새로 저장할 때 관계가 '본인'이거나 첫 프로필이면 대표가 되고, 기존 대표 표시는 같은 batch 안에서 끈다. 대표를 지우거나 `isPrimary: false` 로 바꾸면 남은 사주 가운데 관계가 '본인'인 사주, 없으면 가장 먼저 저장한 사주를 같은 batch 안에서 대표로 올린다. 사주가 하나뿐이면 대표를 끄는 요청은 무시한다. 목록과 `primary()` 는 대표 → 만든 순서로 정렬한다.
- **관계(2026-12-13)**: 사주 추가·수정 폼 맨 위에서 나 / 배우자 / 연인 / 부모 / 자녀 / 형제자매 / 친구 / 동료 / 상사 / 최애·캐릭터 / 직접 입력 가운데 하나를 고른다(`SELECTABLE_RELATIONS`). 상사(`boss`)와 최애·캐릭터(`character`)는 2026-12-23 에 더했다. 최애·캐릭터는 사용자가 생년월일을 직접 입력하고, 달달사주가 유명인·캐릭터 목록을 제공하지 않는다([결정 기록](../decisions/2026-12-mini-per-person-and-relation-compat.md)). '직접 입력'(`other`)을 고르면 관계 이름을 10자까지 적고 `relationLabel`(`profiles.relation_label`, 마이그레이션 0014)에 저장한다. 서버는 관계가 `other` 일 때만 이 이름을 남기고, 다른 관계로 바꾸면 비운다. 이름 없이 저장한 예전 `other` 는 '기타'로 보인다. 예전 값 `partner`(연인·배우자)·`family`(가족)는 그대로 유효하고, 그 값으로 저장된 사주를 고칠 때만 칩이 함께 보인다. 화면의 관계 이름은 `relationText()` 로 만든다. 본인·상대를 정해 주는 진입점(`relation=self`, 궁합 상대 추가 `relation=lover`)은 칩을 미리 고르고, '다른 사람 추가'(마이·내 사주·오늘·상점, 주소에 `relation` 없음)는 칩을 비워 두어 저장할 때 고르지 않았으면 '관계를 골라 주세요.'를 보여 준다. 궁합 점수는 관계에 따라 달라지지 않는다. 궁합 화면은 상대 사주의 관계에서 관계 유형의 기본값을 정하고(`compatLensOf`), 관계 유형에 따라 '궁합 핵심' 풀이가 달라진다([compatibility.md](compatibility.md)).
- **수정(PATCH)**: 보낸 필드만 바꾼다. 관계를 빼고 이름만 보내면 관계는 그대로다.
- **구매 뒤 출생 정보 수정 금지**: 그 프로필에 묶인 구매가 있으면 출생 정보를 바꾸는 PATCH 는 409 다. 묶인 구매는 `report:` 로 시작하고 그 프로필 ID 가 들어간 권한(궁합 `report:compatibility:<A>:<B>` 와 미니 궁합 `report:compat_mini:<A>:<B>` 는 두 사람 모두), 그리고 상세를 연 택일 결과(`taekil:reading:<결과 ID>`, 그 결과의 본인이나 상대가 이 프로필)다. 권한이 프로필 ID 에 묶여 있으므로, 출생 정보를 바꿔 다른 사람 풀이에 재사용하는 것을 막으려는 규칙이다. 이름·관계 수정과 삭제는 막지 않는다.
- **삭제**: 구매 여부로 막지 않는다. 지우기 전에 이 프로필로 산 리포트 중 아직 만들지 않은 것을 먼저 만들고, 리포트는 보관함에 '삭제된 프로필'로 남는다([reports.md](reports.md)).

### 마이페이지 패널

머리말 ☰(`HeaderActions`)로 여는 패널(`MyDrawer`)이다. 첫 화면(`/`)과 하단 탭 첫 화면들(`/today`, `/saju`, `/compatibility`, `/ask`, `/tarot`, `/my`, `/menu`)의 머리말에 같은 버튼 묶음이 있다. 사주 상세(`/saju/:profileId`)처럼 뒤로가기가 있는 하위 화면과 관리자 화면에는 없다. `PageHeader` 에 `actions` 를 주면 제목이 왼쪽으로 가고 오른쪽이 [기존 버튼][버튼 묶음] 차례가 된다. 기존 오른쪽 버튼은 그대로 둔다: 오늘의 사주 고르기(`서윤 ▾`), 내 사주의 사주 추가(+), 타로의 기록, 마이의 설정(톱니바퀴), 물어보기의 질문권 버튼(누르면 그 자리에서 사는 창. 그래서 물어보기는 머리말 알약을 그리지 않는다).

- **모양**: 모바일 틀(가운데 480px) 안에서 오른쪽에 붙어 밀려 나오고(폭 `min(88%, 380px)`, 280ms, 움직임 줄이기 설정이면 나타나기만), 왼쪽은 어두운 배경(`--scrim`)이다. 틀 안에 그리는 것은 `.fixed.inset-0` 틀 규칙 그대로다([결정 기록](../decisions/2026-12-mobile-frame.md)). 위에 제목 '마이페이지'와 닫기 버튼.
- **접근성**: `role="dialog"` `aria-modal`, 제목으로 이름을 붙인다. ☰ 버튼은 '마이페이지 열기', `aria-haspopup="dialog"`·`aria-expanded`·열렸을 때 `aria-controls`. Esc·배경 누르기·닫기 버튼으로 닫고, 열린 동안 본문 스크롤을 잠근다. Tab 은 패널 안에서만 돈다. 같은 화면에서 닫으면 ☰ 버튼으로 포커스가 돌아온다. 앱 뒤로가기(`yd:back`)·토스 뒤로가기(`useSheetHistory`)로도 닫힌다. 경로가 바뀌면 닫히고, 패널 안 링크는 지금 화면과 같은 주소여도 누르면 닫힌다.
- **내용(위에서부터)**: ① 로그인 상태 — 회원은 로그인 방법('카카오 로그인' 등)·이름·이메일, 게스트·로그아웃 상태는 로그인·회원가입 버튼(예전 첫 화면 머리말 버튼, `?next=` 지금 화면), 토스는 토스 계정 안내([auth.md](auth.md#로그인-진입점--머리말-버튼과-마이페이지-패널2026-12-13)). ② 저장한 사주 — 대표 사주(없으면 첫 사주) 바로 가기(`/saju/:id`)와 '관리'(`/my`), 하나도 없으면 등록 안내와 '내 사주 등록하기'(`/profiles/new?save=1&relation=self&next=/saju`). 세션이 있으면 목록을 받은 뒤에 그린다. ③ AI 상담 질문권 — 지갑 잔액(마이와 같은 `useWallet`, 게스트 세션도 지갑이 있으면 보인다)과 '질문권 사러 가기'(`/store#credits`). 지갑이 없거나 토스 미니앱이면 칸이 없다. ④ 메뉴 — 오늘의 운세(웹 하단 탭 첫 칸이 홈이라 여기에도 둔다), 문의하기(`/support`), 결제 내역, 내 리포트 보관함, 타로 기록(토스 제외), 이용권 · 리포트 구매(토스는 '리포트 구매'), 전체 운세, 설정. ⑤ 회원이면 로그아웃(토스 제외)·회원탈퇴(설정의 탈퇴 확인 창). ⑥ 남색 바닥글(테마와 관계없이 밤하늘 남색) — 이용약관·개인정보 처리방침·청약 철회·환불 규정, 값이 있으면 사업자정보 확인 링크와 사업자 정보 한 줄(첫 화면 바닥글과 같은 `VITE_BIZ_*`).
- **질문권 알약**: 회원(게스트 아님)이고 지갑을 받았고 토스 미니앱이 아닐 때만 보인다. 글자는 숫자만, 접근 가능한 이름은 '질문권 n회, 질문권 사러 가기'. 이용권 화면은 `#credits` 로 들어오면 상품 목록을 받은 뒤 목록의 첫 질문권 상품으로 스크롤한다(2026-12-15 부터 상점은 묶음 없이 한 목록이라 `CREDITS_ANCHOR` 는 첫 질문권 상품에 붙는다).
- 우리에게 없는 기능(선물하기·쿠폰 등록·재화 교환)과 가짜 숫자는 두지 않는다.

### 풀이의 결정성

- 문장은 무작위 없이 입력값의 해시로 고른다. 같은 입력이면 같은 날에는 항상 같은 풀이가 나온다.
- 대운 섹션은 요청 시각의 나이로, 연간 운세 섹션은 `targetFortuneYear()`(KST 10월부터 다음 해, `packages/shared/src/fortuneYear.ts`)로 정해지므로 날짜가 바뀌면 내용도 바뀐다.

### 서로 끌리는 상대(그림 카드)

- 결과·내 사주 화면에서 '연애·결혼운' 섹션 바로 아래에 붙는다. 잠금 여부와 관계없이 보인다(`IdealMatchCard`).
- 서버가 `ReadingDto.idealMatch` 로 일간과 천간합(갑기·을경·병신·정임·무계)을 이루는 천간의 이름·성향 제목·요약을 주고(`idealMatchOf`, 천간 인덱스 +5), 그림 속 인물은 사용자와 반대 성별이다. 남성 갑목이면 기토 여성 그림, 여성 기토면 갑목 남성 그림이다.
- 합 상대가 배우자성(남성은 재성, 여성은 관성)과 늘 같지는 않다. 양간 남성·음간 여성만 일치한다. 그래서 화면에서 '배우자'라고 부르지 않고, 달달사주 자체 표현이라고 밝힌다.
- 그림은 `apps/web/src/assets/match/<천간>-<성별>.webp` 20장이다. 천간 키는 `gap eul byeong jeong mu gi gyeong sin im gye`, 성별은 `male`·`female` 이다. 빌드할 때 `import.meta.glob` 으로 있는 파일만 묶고, 파일이 없는 조합은 카드를 그리지 않는다. 권장 크기는 768×1024(3:4) webp 다.

### AI에 물어볼 글 (사주 요약)

- `chartToAiPrompt(chart)` 가 만드는 글이다. 첫 줄은 "아래는 달달사주 만세력으로 계산한 사주 데이터예요. 간지를 새로 계산하지 말고 이 값을 그대로 써서 풀이해 주세요."(`AI_PROMPT_INSTRUCTION`)이고, 다음 줄에 생년월일로 사주를 다시 세우지 말라는 안내가 붙는다.
- 담는 것: 성별, 일간, 원국 네 기둥(천간·지지의 한자·읽기·음양·오행·십성, 지장간, 12운성), 오행 개수, 강약(단계·점수·득령/득지/득세, 달달사주 기준), 용신·희신·기신(억부 중심 간이 계산), 합·충·신살·공망, 대운(순행/역행, 대운수, 시작 나이·간지·십성, 지금 대운 표시), 계산 기준(입춘·절입 기준, 시간 보정 방식과 보정 분량, 자시 규칙, 대운수 계산법).
- 넣지 않는 것: 이름, 생년월일, 출생 시각, 대운 시작 연도(출생 연도가 드러난다). 원국과 대운 표가 있으면 풀이에 필요한 값은 모두 있고, 지금 대운은 '← 지금'으로 표시하므로 나이 없이도 현재 시기를 알 수 있다. 그해 세운은 받는 AI 가 그해 간지로 본다.
- 화면에 이미 받은 `ReadingDto.chart` 만 쓰고 서버에 요청하지 않는다.

### 만세력

- 날짜 범위는 1900-01-01 ~ 2100-12-31 이고, 없는 날짜는 400 이다. 음력은 2050년 뒤에는 `null` 이다.
- 연주·월주는 그날 **정오(KST), 보정 없음** 기준으로 계산한다. 절입이 그날 오후에 있으면 그날의 월주는 앞 달로 나온다. 입춘 전 안내도 같은 정오 기준이다.
- 로그인이 필요 없고 저장하지 않는다.

### 공유 (결과·내 사주)

결과·내 사주 화면 아래 '공유'는 공유 시트를 연다. 링크 공유는 무료 입력 화면(`/input`)으로 보내고 이름·일주·생년월일을 넣지 않는다. '이미지 저장'은 일간 유형 카드(1080×1920 PNG)를 만든다: 일간 한자, 'X목(X木) 유형', 일간 뜻 한 줄, 결과 머리글(`headline`, 2026-12-24 부터 일주 기준의 한 줄 요약), '한눈에 보는 나'의 성격 줄, 일주 이름·별칭. 이름·생년월일은 넣지 않고, 받은 사람은 첫 화면(`/?ref=card_saju`)으로 들어온다. 저장·공유 방식과 앱 제한은 [ads-analytics.md](ads-analytics.md) 공유에 있다.

## 주의사항 / 알려진 이슈

### 버그 의심 (모두 해결)

1. 해결(2026-11-26): **비회원 결과 저장 ID 재사용**. 예전에는 `ResultPage` 가 처음 저장한 프로필 ID 를 `localStorage['yd.savedDraftProfile']` 에 기억해 두고, 다른 생년월일을 새로 넣거나 계정이 바뀌어도 그 ID 로 이동·결제했다. 이제 기억해 둔 ID 를 쓰지 않는다. 저장·결제를 누르면 지금 계정의 프로필 목록을 새로 받아 같은 출생 정보(이름을 넣었으면 이름까지)의 사주를 찾아 쓰고, 없으면 새로 만든다. 남아 있던 `yd.savedDraftProfile` 값은 결과 화면을 열 때 지운다. 저장·결제를 연달아 눌러도 같은 화면에서는 하나만 만든다. 회귀 테스트: `apps/web/src/pages/__tests__/ResultPage.test.tsx`.
2. 해결(2026-11-26): **비회원 결과를 저장하면 대표 프로필이 바뀌던 문제**. 대표이거나 관계가 '본인'인 사주가 이미 있으면 관계 '기타'로 저장해 대표를 바꾸지 않는다. 사주가 하나도 없을 때만 '본인'으로 저장한다(`lib/birth.ts` 의 `draftProfileFields`, 테스트 `core.test.ts`).
3. 해결(2026-11-26): **PATCH 에서 관계를 빼면 '본인'으로 바뀌던 문제**. `profileUpdateSchema` 를 기본값이 없는 필드로 따로 만들었다. 생성 스키마만 `relation` 기본값 `'self'` 를 가진다. 회귀 테스트: `apps/api/test/profile-report-fixes.test.ts`.
4. 해결(2026-11-26): **대표 프로필이 비던 문제**. 대표를 지우거나 `isPrimary: false` 로 바꾸면 남은 사주 가운데 관계가 '본인'인 사주, 없으면 가장 먼저 저장한 사주를 같은 batch 안에서 대표로 올린다. 사주가 하나뿐이면 `isPrimary: false` 를 무시하고 대표로 둔다.
5. 해결(2026-11-26): **프로필 50개 제한이 원자적이지 않던 문제**. 저장을 `atomic()` 으로 바꾸고 "읽은 개수가 그대로인가"를 guard 로 다시 확인한다. 동시에 저장해도 50개를 넘지 않고, 대표가 둘이 되지 않는다(넘는 요청은 400).
6. 해결(2026-11-26): **`/saju/years` 의 기준 연도**. 기본 범위를 KST 날짜(`todayInSeoul()`)로 정한다. KST 1월 1일 0~9시에도 새해가 기준이다.

### 죽은 코드·미완성

7. 해결(2026-11-26): `STORAGE_KEYS.lastReading` 을 지웠다. 네이티브 저장소 테스트(`native.test.ts`)는 저장 어댑터 동작만 확인하는 예시 키로 문자열 `'yd.lastReading'` 을 그대로 쓴다.
8. 해결(2026-11-26): `ReadingView` 의 AI 배지와 AI 면책 줄(`reading.generator === 'ai'`)을 지웠다. 기본 풀이는 언제나 규칙 기반이라 보이지 않던 코드다. 바뀜(2026-12-13): '전체 풀이' 배지(`isPremiumUser`)와 `access()` 의 `isPremium` 분기는 원래 구독 잔재였지만, 지금은 관리자 계정(`role=admin`, `isPremium` 이 참)이 모든 섹션을 열고 배지를 보는 데 쓰인다([payments.md](payments.md) 「관리자는 모든 기능을 연다」). 일반 사용자에게는 구독 상품이 없어 해당하지 않는다.

### FEATURES.md 에서 옮긴 항목

9. 해결(2026-11-26): **산 리포트가 있는 프로필 삭제**. 지우기 전에 이 프로필로 산 리포트(평생·주제별·신년운세·궁합) 가운데 아직 만들지 않은 것을 먼저 만들어 보관함에 남긴다(`reports.materializeForProfile`). 결제 직후 미리 만들기가 실패한 채 지워도 산 리포트를 잃지 않는다. 의도된 동작으로 유지: 구매 여부로 삭제를 막지는 않는다. 삭제는 그 사람의 출생 정보를 지우는 일이라 막을 이유가 없다. 같은 까닭으로 사주분석서·연애·재물 리포트 위의 근거 표(원국·오행·대운)는 출생 정보가 없어 다시 계산하지 않고 빠진다. 리포트 본문은 저장본이라 그대로 열린다([reports.md](reports.md)).
10. 해결: 사주 결과 공유 링크는 무료 입력 화면(`/input`)으로 보낸다. 결과는 공유한 사람의 생년월일로만 열리기 때문이다(FEATURES §22 #18).
11. 문서만 고침(2026-11-26): 옛 FEATURES §2 는 내 사주 기본 프로필을 "대표 프로필"로 적었다. FEATURES.md 를 기능 문서로 나누면서 그 설명은 없어졌고, 이 문서 「사용자 흐름」 5번이 코드와 같다(마지막으로 고른 프로필 `activeProfile` → 목록 첫 번째, 목록은 대표가 맨 앞).

### QA 이력 (모두 해결, [QA.md §3](../QA.md))

- BUG-02: 사주 정보를 고친 뒤 예전 풀이가 보였다. 저장 뒤 `qc.invalidateQueries()` 로 전체 캐시를 무효화해 고쳤다(`profile-edit.spec.ts`).
- BUG-01: 결과 화면 섹션 바로가기에 빈 칩 4개가 있었다. `navLabel()` 로 모든 칩에 라벨을 붙였다.
- BUG-03: 10월부터 연간 운세 섹션이 다음 해인데 라벨이 "올해의 운세"였다. 다음 해면 "2027년 운세"처럼 연도를 붙인다.

### 문구 정확성

풀이 문구의 명리학 설명 기준(용신·신강약·오행 집계·대운 시작 나이 등을 "달달사주 기준"으로 밝히는 범위)은 [ACCURACY_REVIEW.md](../ACCURACY_REVIEW.md)와 [PLAIN_KOREAN.md §4](../PLAIN_KOREAN.md)를 따른다. 용신은 억부법 간이 판단이며 조후·격국은 반영하지 않는다([SAJU_ENGINE.md §5](../SAJU_ENGINE.md)).
