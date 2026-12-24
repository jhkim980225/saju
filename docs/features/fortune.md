# 운세 (오늘의 운세 · 신년운세 화면)

> 기준일: 2026-11-26(이달의 흐름은 2026-12-03, 본문과 분야 점수 맞추기는 2026-12-13, 신년운세 화면의 잠금 카드·겹침 안내·판매 가능 판정은 2026-12-24). `feat/cloudflare` 작업 트리의 코드를 기준으로 적었다. 이 문서는 [FEATURES.md](../FEATURES.md) §3·§4.3과 §22 중 이 도메인 항목을 대체한다. 유료 신년운세 리포트(`/reports/:id`)와 상품 규칙은 [reports.md](reports.md)에 있다.

## 목적

매일 다시 들어올 이유를 주는 무료 콘텐츠(오늘의 운세)와, 유료 신년운세로 이어지는 무료 미리보기(신년운세 화면)를 제공한다. 둘 다 규칙 기반이며 AI 를 쓰지 않고, 결과를 저장하지 않는다. 점수와 등급은 달달사주 자체 지표라고 화면에 한 번 밝힌다([PLAIN_KOREAN.md §4](../PLAIN_KOREAN.md)).

| 기능 | 주소 | 무료/유료 | 운영 상태 |
|---|---|---|---|
| 오늘의 운세 | `/today` | 전부 무료 | 운영 중 |
| 오늘의 운세 푸시(매일 08:00 KST) | 앱 알림 | 무료 | 키 없어 꺼짐(앱 전용, [push.md](push.md)) |
| 신년운세 화면 | `/yearly`, `/yearly/:profileId` | 총운·분야 점수와 사실 한 줄·첫 두 달 무료, 나머지는 2027 신년운세(5,900원) 구매 | 운영 중 |
| 오늘의 운세 뽑기 | 첫 화면 `/` 머리말 안(인물 그림 아래) | 전부 무료, 로그인 불필요(사주가 있어야 결과가 나옴) | 2026-12-13 추가, 같은 날 일반 점괘를 빼고 내 사주 운세 요약으로 바꿈 |

## 사용자 흐름

### 오늘의 운세 (`/today`)

1. 하단 탭 '오늘', 앱의 시작 화면, 첫 화면(무료 배너 '오늘의 운세'와 아래 '다른 운세 보기')과 전체 운세 메뉴에서 들어온다.
2. 보여 줄 사람은 화면에서 고른 프로필 → 마지막으로 고른 프로필(`activeProfile`) → 대표 프로필 → 목록 첫 번째 순서로 정한다. 오른쪽 위 버튼으로 바꾸면 `activeProfile` 에 기억한다.
3. 프로필이 없고 비회원 입력값(`birthDraft`)만 있으면 그 생년월일로 `POST /fortune/daily` 를 부르고, "결과에서 저장하면 매일 바로 볼 수 있어요" 안내를 띄운다. 둘 다 없으면 프로필 추가로 안내한다. 로그인한 회원에게는 기기 입력값을 쓰지 않는다(`lib/deviceDraft.ts` 의 `deviceDraft()`, 2026-12-15, [결정 기록](../decisions/2026-12-member-saved-saju-only.md)): 저장한 사주가 없는 회원은 프로필 추가 안내를 본다.
4. 화면 구성(위에서 아래로, 2026-12-13 '하루를 길게 읽는' 구성으로 넓힘): 오늘의 한 줄·등급·총운 점수와 본문 → 한눈에 보는 오늘 → 출석 체크 → **오늘 들어오는 기운** → **분야별 운** → **이 운세로 상담하기**(오늘 날짜를 볼 때만, 토스 빌드 제외. 가장 좋은 분야를 짚고 상담사 넷(진·재·몽·도)을 한 줄씩 목록으로 놓아 사진, 이름, 'AI 상담사 · 말투 유형'(정리형·팩폭형·감성형·분석형), 그 상담사 말투로 쓴 한 줄(`ask.fortuneCard.line`)을 보여 주며, 사용자가 고른 상담사 대화방 `/ask/<상담사>?from=today` 로 보낸다(`components/Counselor.tsx` 의 `FortuneCounselorCard`. 2026-12-16 전에는 분야에 맞는 상담사 하나를 권했다). 관리자가 숨긴 상담사는 목록에서 빠지고(`useVisibleCounselors`, 설정을 받지 못하면 넷 모두), 그림이 아직 없는 재는 사진 자리에 달 아이콘이 나온다. 질문은 자동으로 보내지 않는다 — [ask.md](ask.md) '오늘의 운세에서 상담으로') → **오늘의 실천** → **오늘 뭐 먹지** → **가 보면 좋은 곳·도움이 되는 사람** → 이번 주 흐름(월~일 7칸) → 이달의 흐름(한 달 달력) → 오늘의 행운(색·숫자·방향·시간·물건) → 오늘 운세의 근거('오늘이 이런 이유'와 사주 근거) → **마지막 한마디** → 인피드 광고 자리(`home_infeed`, [ads-analytics.md](ads-analytics.md)) → 공유·신년운세(또는 입력) 버튼 → 전체 운세 메뉴 → **이런 운세는 어때요?**(상품 카드). 굵은 섹션의 내용은 API 가 규칙 기반으로 채우고(아래 「덧붙임 칸」), 모양은 아래와 같다. 섹션 제목은 `ko.json` 의 `today.sections` 에 있다. 접고 펼치는 기능은 없다.
   - 선택 칸(`energy`·`tips`·`meals`·`spot`·`helper`·`closing`, `DailyFortuneDto`)은 응답에 없으면 그 섹션을 그리지 않는다. 서버가 아직 채우지 않아도 화면이 깨지지 않는다(`DailySections.tsx`).
   - **오늘 들어오는 기운**(`energy`): 밤하늘 남색 카드. 작은 제목 '오늘 들어오는 기운' 아래 큰 제목이 `headline` 이다. 십성 다섯 묶음(나의 힘·표현과 활동·재물·일과 책임·배움과 도움)마다 오행 한자 원형 배지(木火土金水, 색은 `ELEMENT_META` 의 오행 색), 이름, 막대, 숫자를 둔다. 막대는 원국 글자 수(`base`)를 진한 색, 오늘 일진에서 더해지는 수(`today`)를 같은 오행 색의 빗금으로 잇고, 막대 최대값은 다섯 줄의 `base + today` 최댓값이다. 오른쪽에 `base` 와 `+today`(1 이상일 때만)를 적고, 막대마다 '재물, 토(土) 원국 2개, 오늘 더해지는 글자 2개' 같은 `aria-label` 을 붙인다(색만으로 전달하지 않는다). 아래에 범례(원국·오늘 더해짐)와 '원국 여덟 글자의 오행 수에 오늘 일진 두 글자를 더했어요' 설명을 둔다. 글자 수는 `base` 합계로 정한다(시주를 모르면 여섯).
   - **분야별 운**: 돈·연애·일·건강·공부마다 점수 원(점수 / 100, `aria-label` '돈 58점')과 문장을 나란히 놓은 카드다.
   - **오늘의 실천**(`tips`): 항목 이름(예: '1분 실천')과 문장 목록.
   - **오늘 뭐 먹지**(`meals`): 점심·저녁 메뉴와 고른 이유를 두 칸으로 놓고, 음식의 오행 배속은 달달사주 기준이라고 밝힌다.
   - **가 보면 좋은 곳**(`spot`)·**도움이 되는 사람**(`helper`): 짧은 카드 두 장을 나란히(하나만 있으면 한 장을 넓게).
   - **마지막 한마디**(`closing`): 한지색(#f6efdf) 카드 하나로 하루를 정리한다.
   - **이런 운세는 어때요?**: 첫 화면의 그림 상품 카드(`ProductCardGrid`)를 앞에서 네 장만(`limit={4}`) 보여 준다. 가격은 서버 상품 목록의 고정 가격 그대로다. 하단 탭에 가리지 않게 하는 여백은 `AppShell` 이 둔다.
5. 이번 주 흐름과 이달의 흐름은 한 달 치 점수·등급을 한 번에 받는 `POST /fortune/month` 로 채운다(쿼리 키 `['fortuneMonth', 프로필 ID 또는 'draft:<생년월일>', 'YYYY-MM', 사용자]`, 10분 캐시. 비회원 입력은 생년월일까지 키에 넣어 입력을 바꾸면 새로 받는다). 이번 주가 두 달에 걸치면 두 달을 받고, 달력이 같은 달을 보면 캐시를 함께 쓴다. 칸을 누르면 그날 운세로 바뀌고, 그날 본문만 `/fortune/daily` 로 받는다.
6. **이달의 흐름**(`FortuneMonthCalendar`): 일요일부터 시작하는 한 달 달력이다. 날짜 칸마다 등급을 색과 기호(◎ 아주 좋은 날 · ○ 좋은 날 · · 무난한 날 · △ 조심할 날 · ▽ 쉬어 가는 날)로 함께 보여 주고 총운 점수를 적는다. 아래에 기호 범례가 있다. 오늘은 날짜 숫자를 진한 원으로 감싸 표시하고, 고른 날은 테두리를 두른다(`aria-pressed`). 칸의 `title` 은 그날의 한 줄이다. 칸을 누르면 이번 주 흐름 칸과 같이 그날 운세로 바꾸고(토스 미니앱은 `useFutureDayGate` 를 거친다), 본문이 달력 위에 있으므로 화면 맨 위로 올린다. 이전·다음 달 버튼은 지난달~다음 달 안에서만 움직인다. 비회원 입력(`birthDraft`)도 같은 방식으로 동작한다.
7. **출석 체크**: 이 화면을 열면 하루에 한 번 자동으로 출석하고(`POST /attendance/check`, 버튼 없음), 운세 본문이 보이면 출석 카드(7칸 도장·연속 일수·보상 안내)를 한눈에 보는 오늘 아래·오늘 들어오는 기운 위에 둔다. 7일 연속이면 무상 질문권 1회다. 규칙은 [attendance.md](attendance.md).
8. 토스 미니앱에서는 내일 이후 날짜를 보상형 광고로 열게 한다(`useFutureDayGate`, 보류 상태, [toss-miniapp.md](toss-miniapp.md)). 웹·앱에서는 그대로 통과한다.
9. PC 도 모바일 화면을 가운데 480px 틀에 그대로 보여 준다([decisions/2026-12-mobile-frame.md](../decisions/2026-12-mobile-frame.md)). 예전 PC 전용 배치(프로필이 없을 때의 입력 배너·오늘의 일진·띠별 운세 묶음, 8칸 + 4칸 2단)는 코드에 남아 있지만 그려지지 않는다(`useDesktop()` 이 늘 false).

### 오늘의 운세 뽑기 (첫 화면)

첫 화면에서 손이 가게 만드는 장치다(경쟁 서비스의 Fortune Catcher 를 참고했지만 그림·문구·캐릭터는 따로 만들었다). 2026-12-13 부터는 머리말 안으로 들어가, 대표 인물 '진'(머리말 그림 `hero.webp`)의 가슴께에 점통이 놓이고 그 아래에 제목·안내가 온다(`FortuneDraw` 의 `inHero`). 머리말의 문구와 '무료로 내 사주 보기' 버튼은 점통과 역할이 겹쳐 뺐다(제목 h1 은 sr-only 로만 남김). 머리말 안에서는 안내가 '점통을 누르면 진이 내 사주로 오늘의 운세를 뽑아 드려요.'(`fortuneDraw.heroSubtitle`)이고, 점통 뒤 원형 빛 없이 그림 가장자리만 타원·위쪽 선형 mask 로 지워 인물 그림 위에 겹친다. 점통을 누르면 내 사주로 본 오늘의 운세 요약이 나오고 '운세 더보기'로 오늘의 운세 화면에 넘어간다. 앱은 `/` 가 `/today` 로 가므로 사실상 웹·토스 미니앱 전용이다.

1. 제목 '오늘의 운세 뽑기'와 안내 '점통을 누르면 내 사주로 본 오늘의 운세가 나와요.', 가운데 점통 그림(`assets/cards/draw.webp`, `productCards.ts` 의 `DRAW_IMAGE`)이 버튼이다. 버튼 이름은 '점통을 흔들어 오늘의 운세 뽑기'(뽑은 뒤에는 '… 오늘 뽑은 운세 다시 보기')다.
   - 마우스가 있는 기기에서 점통에 마우스를 올리거나 키보드로 초점을 주면 점통이 좌우로 살랑살랑 흔들린다(`draw-jar-hover`, `draw-wobble`). 누를 때마다 점통 위로 금빛 초승달이 떠오르며 사라지고 빛 고리와 별가루가 퍼진다(`MoonBurst`, `moon-burst`·`moon-ring`·`moon-spark`, 약 1초). 움직임 줄이기 설정이면 둘 다 없다.
2. **저장한 사주(프로필)나 이 기기에 입력해 둔 생년월일(`birthDraft`, 가입하지 않은 방문자·게스트만)이 있으면**: 누르면 점통이 0.9초 흔들린 뒤 점대 하나가 0.6초 동안 위로 올라오고(점대는 점통 그림 속 점대와 같은 모양으로 그린다: 끝이 둥근 가는 나무 막대, 검붉은 옻칠 끝, 금띠, 먹선 테두리. `index.css` 의 `draw-stick`. 2026-12-15 에 넓적한 금색 네모와 번지는 금빛을 바꿈. 점대에 오늘 일진 한자 두 글자), 결과 카드가 펼쳐진다. 결과 영역은 `aria-live="polite"` 다.
   - 사람 고르기는 오늘의 운세 화면과 같다(마지막으로 고른 프로필 → 대표 → 첫 번째, 프로필이 없으면 `birthDraft`. 회원은 프로필만 본다). 프로필은 `GET /fortune/daily`, 입력값은 `POST /fortune/daily` 를 오늘 화면과 같은 쿼리 키(`['daily', 프로필 ID 또는 'draft', 날짜, 사용자]`)로 불러 '운세 더보기'로 넘어가면 캐시를 함께 쓴다. 새 서버 API 는 없고 AI 도 쓰지 않는다.
   - 결과 카드(한지색 #f6efdf): 날짜·일진 한 줄, '서윤님의 오늘'(이름이 없으면 '내 사주로 본 오늘'), 오늘의 점수(`evaluation.scores.total` 을 '72 / 100' 처럼 크게)와 등급 이름(`gradeLabel`), 한 줄(`headline`), 세 칸(행운의 숫자 `lucky.number` · 행운의 색 `lucky.color` · 행운의 물건 `lucky.item`), 점수·등급이 달달사주 자체 기준이라는 안내([PLAIN_KOREAN.md §4](../PLAIN_KOREAN.md)), 버튼 두 개('공유하기' → 공유 시트 `ShareSheet`, 문구는 `shareText` 와 사이트 주소 / '운세 더보기' → `/today`).
   - 서버에 닿지 못하면 숫자를 만들지 않고 '오늘의 운세를 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.'를 띄운 채 처음 상태로 돌아간다.
3. **사주가 없으면**(로그인 전 방문자 대부분, 또는 로그인했지만 프로필이 없음. 회원은 기기에 입력값이 남아 있어도 프로필이 없으면 여기에 해당한다. 회원이 팝업에서 넣은 생년월일은 `POST /profiles` 로 계정의 내 사주로 저장한 뒤 그 프로필로 뽑고, 기기 입력값은 남기지 않는다): 점통 아래에 '생년월일을 넣으면 내 사주로 본 오늘의 운세를 뽑을 수 있어요. 점통을 누르면 입력 창이 열려요.' 안내를 두고(버튼의 `aria-describedby`), 누르면 0.45초 짧게 흔든 뒤 그 자리에서 사주 입력 팝업('내 사주 입력하기', `BottomSheet` 안의 `BirthForm`)을 연다. 팝업에서 생년월일을 넣고 '오늘의 운세 보기'를 누르면 입력값을 이 기기에 저장하고(`birthDraft`) 팝업을 닫은 뒤, 화면을 옮기지 않고 바로 점대를 뽑아 오늘의 운세 카드를 펼친다(2026-12-15 운영자 요청. 그 전에는 첫 화면 아래쪽 입력 카드로 스크롤했다). 이 길은 입력 확인 화면(`/confirm`)을 거치지 않는다. 팝업을 열기 전에는 프로필 조회도, 게스트 세션 생성도 하지 않는다. 첫 화면 아래쪽 '무료로 내 사주 보기' 카드도 같은 폼을 팝업으로 열므로, 점통 팝업 폼의 입력 칸 id 에는 `draw-` 를 붙여 구분한다(`idPrefix`). 점통 팝업에서 넣고 나면 그 카드의 버튼이 바로 '내 사주 풀이 보기'로 바뀐다(`onRegistered`). 폼 안의 '시간대로 고르기'처럼 시트가 겹쳐 열리면 ESC·뒤로가기는 맨 위 시트만 닫는다.
   - 결과 카드 아래에 '이 운세로 상담하기' 영역이 있다. 그날 가장 좋은 분야를 한 줄로 짚고("오늘은 학업운이 가장 높아요. 말투가 맞는 상담사를 골라 이 운세를 이어서 물어보세요.", 예전에 저장한 결과처럼 분야가 없으면 분야 없이), 상담사 넷(진 정리형·재 팩폭형·몽 감성형·도 분석형)의 사진·이름·말투 유형을 네 칸으로 보인다(`FortuneDraw.tsx` 의 `DrawCounselorLinks`. 관리자가 숨긴 상담사는 빠지고, 그림이 없는 재는 달 아이콘이다. 토스 빌드에서는 이 영역을 그리지 않는다). 누른 상담사의 대화방(`/ask/<상담사>?from=today`)으로 가고, 들어온 경로가 운세 뽑기라는 것은 주소가 아니라 이동 state(`from: 'draw'`)로 넘긴다. 2026-12-16 전에는 가장 좋은 분야를 맡은 상담사 하나만 권했다([ask.md](ask.md) '오늘의 운세에서 상담으로').
4. `prefers-reduced-motion` 이면 흔들기·올라오기 없이 바로 결과를 보여 주거나 입력 팝업을 연다(CSS 도 같은 조건에서 애니메이션을 끈다).
5. **하루에 한 번**: 뽑은 결과를 `yd.fortuneDraw` 에 `{ v: 2, date, kind, owner, name, ganzhi, score, gradeLabel, headline, lucky: { number, color, item }, shareText, field }`(`field` 는 총운을 뺀 가장 좋은 분야로 2026-12-16 에 더했다. 저장 형식 버전은 그대로이고, `field` 가 없는 예전 기록은 분야를 짚지 않는 안내 문장을 쓴다) 로 저장한다. 같은 날(KST) 다시 누르거나 화면을 새로 열면 같은 결과를 보여 준다(새로 열면 카드를 펼친 채로). 날짜가 바뀌면 새로 뽑는다. 저장한 사주의 결과는 같은 사용자(`owner` 의 사용자 ID)에게만, 입력해 둔 생년월일의 결과는 같은 입력일 때만 다시 보여 준다(다른 사람이 로그인한 기기에서 남의 운세가 보이지 않게). `v` 가 없는 예전 형식(일진 일반 점괘)은 무시하고 새로 뽑는다.

### 신년운세 화면 (`/yearly`, `/yearly/:profileId`)

1. `/yearly`(메뉴의 신년운세 버튼)는 마지막으로 고른 프로필 → 대표 프로필 → 첫 번째 프로필로 넘기고, 프로필이 없으면 프로필 추가 화면(`next=/yearly`)으로 보낸다(`YearlyEntryPage`).
2. 내 사주·오늘 화면의 "2027 신년운세" 바로가기와 첫 화면·전체 운세의 신년운세 상품 카드(`/yearly`)로도 들어온다. 연도는 `?year=` 가 없으면 `targetFortuneYear()` 다.
3. 총운·키포인트·분야 섹션(재물운·애정운·직장·사업운·건강운)·열두 달 흐름을 보여 준다.
4. **잠긴 분야 카드**(2026-12-24): 제목과 한 줄 요약 아래에 '내 사주에서 확인한 사실' 상자(`paywall.factLabel`)가 서버가 내려 준 사실 한 줄(`lockFact`)을 보여 주고, 그 아래에 잠금 카드가 온다. 본문을 잘라 흐리게 보여 주던 미리보기는 없다. 첫 잠긴 분야만 큰 잠금 카드(서버가 준 목차 세 줄과 가격이 적힌 버튼)이고, 그다음 분야부터는 한 줄 잠금 카드다(`ReadingSectionCard` 의 `compactLock`). 응답에는 분야 점수(`score`)도 남아 있지만 `ReadingSectionCard` 는 잠긴 섹션의 점수 막대를 그리지 않는다(아래 이슈 9).
5. **결제 시트**: 잠금 카드나 아래 버튼('{연도} 신년운세 전체 보기 · 가격')을 누르면 결제 시트(`PaywallSheet`)를 연다. 후보는 그해 신년운세와 그해 신년 패키지이고, 소제목은 리포트의 구성을 늘어놓은 `yearly.paywallSubtitle` 이다.
6. **겹침 안내**(2026-12-24): 응답의 `ownsLifetime` 이 true 이면(이 프로필의 평생 사주분석서를 가진 사람) 잠긴 화면의 아래 버튼 위와 결제 시트 안에 안내(`yearly.overlapNotice`, `role="note"`)를 보여 준다. 열두 달의 점수와 달마다의 주제 한 줄은 분석서에도 들어 있다는 점과, 신년운세에서 새로 읽는 것(올해의 글자와 내 사주의 관계, 분기별 흐름, 분야별로 힘이 실리는 달, 달마다 해 볼 일과 미룰 일, 흐름이 좋은 날)을 결제 전에 알린다. 이때 결제 시트의 후보에서 분석서가 든 신년 패키지를 빼고 신년운세 하나만 둔다. `ownsLifetime` 칸이 없는 옛 응답과 false 는 안내 없이 두 후보를 보여 준다. 이미 신년운세를 연 사람에게는 안내가 없다.
7. **살 수 없는 해와 상품**: 판정은 상점·결제 시트와 같은 `isBuyable`(`apps/web/src/lib/products.ts`: 구매 가능하고, 준비 중이 아니며, 웹에서는 결제창이 연결된 상품)이다.
   - 그해 신년운세와 패키지가 상품 목록에 둘 다 없으면(지난해·먼 미래의 `?year=`) 잠금을 눌러도 결제 시트를 열지 않고 안내를 토스트로 띄우며, 아래 버튼 자리에 같은 안내와 판매 중인 해로 가는 링크를 둔다. 안내는 대상 연도이면 "아직 판매를 시작하지 않았어요"(`yearly.notOnSaleYet`), 그 밖의 해이면 "판매하지 않아요"(`yearly.notForSale`)다.
   - 후보는 있는데 지금 살 수 있는 것이 하나도 없으면(결제창이 연결되지 않은 경우 등) 빈 결제 시트를 여는 대신 '지금 구매할 수 있는 상품이 없어요'(`store.payNone`)를 토스트와 아래 버튼 자리의 한 줄로 보여 준다. 분석서를 가진 사람은 후보가 신년운세 하나뿐이므로, 신년운세만 살 수 없어도 이 안내가 나온다.
   - 신년운세 단품만 살 수 없고 패키지는 살 수 있으면 아래 버튼('전체 보기', `yearly.ctaNoPrice`)과 큰 잠금 카드의 버튼('전체 풀이 열기', `paywall.ctaNoPrice`)에 가격을 적지 않고 결제 시트에는 살 수 있는 후보만 나온다. 버튼에 적는 가격은 지금 살 수 있는 신년운세 단품의 서버 가격이다.
8. 산 뒤에는 잠금이 모두 풀리고 '신년운세 리포트 열기' 카드(설명 `yearly.openReportBody`)가 붙는다. 리포트 본문은 [reports.md](reports.md) 「신년운세 리포트 본문」에 있다. 신년운세 리포트의 견본 링크는 없다(견본은 만들지 않았다).
9. 이 화면의 문구는 `ko.json` 의 `yearly.*` 키에 있다(2026-12-24 에 `YearlyPage.tsx` 안에 적혀 있던 제목·총운 배지·점수 안내·열두 달 안내·판매 안내·버튼 문구를 옮겼다).

## 관련 파일

| 구분 | 경로 |
|---|---|
| 화면 | `apps/web/src/pages/TodayPage.tsx`, `apps/web/src/pages/today/`(`TodayIntro.tsx`·`WeekFlowCard.tsx`), `apps/web/src/pages/YearlyPage.tsx`(`YearlyEntryPage`, `YearlyPage`), `apps/web/src/i18n/ko.json`(`yearly.*`) |
| 오늘의 운세 뽑기 | `apps/web/src/components/FortuneDraw.tsx`(첫 화면 `LandingPage.tsx` 머리말 안에 `inHero` 로 넣는다), `apps/web/src/lib/fortuneDraw.ts`(결과 카드 값 고르기·하루 한 번 저장), `apps/web/src/styles/index.css`(`draw-shake`·`draw-rise`·`draw-unfold`·`draw-wobble`·`moon-burst`·`moon-ring`·`moon-spark`), 테스트 `apps/web/src/lib/__tests__/fortuneDraw.test.ts`, `apps/web/src/components/__tests__/FortuneDraw.test.tsx`, `e2e/fortune-draw.spec.ts` |
| 컴포넌트 | `apps/web/src/components/DailySections.tsx`(오늘 들어오는 기운·분야별 운·실천·식사·장소·사람·마지막 한마디), `apps/web/src/components/ProductCardGrid.tsx`(`limit`), `apps/web/src/components/AttendanceCard.tsx`(출석 카드·자동 출석, [attendance.md](attendance.md)), `apps/web/src/components/FortuneMonthCalendar.tsx`(이달의 흐름 달력, 날짜 계산은 `lib/taekil.ts` 의 `monthGrid`·`shiftMonth` 를 함께 쓴다), `apps/web/src/components/KeyPointsCard.tsx`, `apps/web/src/components/ReadingSection.tsx`, `apps/web/src/components/PaywallSheet.tsx`, `apps/web/src/components/OpenReportCard.tsx`, `apps/web/src/components/ShareSheet.tsx`, `apps/web/src/components/AdSlot.tsx`, `apps/web/src/components/MoreMenu.tsx` |
| 웹 로직 | `apps/web/src/lib/products.ts`(`isBuyable`, `isListed`), `apps/web/src/lib/format.ts`(`targetFortuneYear` 다시 내보내기, `todayKst`, `weekdayOf`), `packages/shared/src/fortuneYear.ts`(`targetFortuneYear`·`kstYear` 정의), `apps/web/src/lib/tossBridge.ts`(`useFutureDayGate`) |
| API | `apps/api/src/modules/fortune/routes.ts`, `apps/api/src/modules/fortune/service.ts`(`buildFortuneMonth`, `assertMonthInRange`), `packages/shared/src/fortune.ts`(`fortuneMonthRequestSchema`, `FORTUNE_MONTH_SPAN`, `FortuneMonthDto`), `apps/api/src/modules/saju/routes.ts`(`dateQuery`, `todayInSeoul`) |
| 생성기 | `apps/api/src/modules/interpretation/reading.ts`(`buildDailyFortune`, `dailyExtras`, `buildYearlyFortune`, `monthSummaries`, `targetFortuneYear`), `apps/api/src/modules/interpretation/content/dailyExtras.ts`(덧붙임 칸 문구), `apps/api/src/modules/interpretation/content/fortuneTemplates.ts`, `apps/api/src/modules/interpretation/content/plainFortune.ts`, `apps/api/src/modules/interpretation/content/luck.ts`, `apps/api/src/modules/interpretation/content/yearlyAreas.ts`(`IN_LUCK_LOW`, 점수 50 미만인 분야의 본문) |
| 잠금 | `apps/api/src/modules/interpretation/lock.ts`(`lock`, `syncLockFacts`), `apps/api/src/modules/interpretation/lockFacts/yearlyCompat.ts`(`yearlyLockFact`, `yearlyTouchOf`, `yearlyNatalOf`, `yearlyRankOf`) |
| 권한 | `apps/api/src/modules/reports/service.ts`(`yearlyUnlocked`, `lifetimeOwned`) |
| 계산 엔진 | `packages/saju-core/src/fortune.ts`(운 평가), `packages/saju-core/src/luck.ts`(세운·월운·일진) |
| 푸시 | `apps/api/src/jobs/dailyPush.ts` |
| 테스트 | `apps/api/test/profile-report-fixes.test.ts`(상품 없는 연도, `ownsLifetime`), `apps/api/test/lock-core.test.ts`(`keep: ['score']`), `apps/api/test/lock-boundary.test.ts`(잠긴 분야의 응답에 점수와 사실 한 줄만 남는지), `apps/api/test/lock-facts-yearly-compat.test.ts`(사실 한 줄), `apps/web/src/pages/__tests__/YearlyPage.test.tsx`(겹침 안내, 결제 시트 후보, 살 수 있는 후보가 없을 때), `apps/web/src/lib/__tests__/core.test.ts`(대상 연도 경계), `apps/api/test/plain-daily-yearly.test.ts`, `apps/api/test/daily-extras.test.ts`(덧붙임 칸), `apps/api/test/daily-consistency.test.ts`(한눈에 보는 오늘·분야 점수·본문이 어긋나지 않는지, 48명 × 120일), `packages/saju-core/test/analysis.test.ts`('운세 평가'), `apps/api/test/plain-fortune.test.ts`, `apps/api/test/api.test.ts`('오늘의 운세'), `apps/api/test/fortune-month.test.ts`(이달의 흐름), `apps/web/src/pages/__tests__/TodayMonthFlow.test.tsx`, `apps/web/src/pages/__tests__/TodayDailySections.test.tsx`(선택 칸이 있을 때·없을 때), `e2e/today.spec.ts`, `e2e/content.spec.ts`(신년운세) |

## API / 데이터 모델

| 엔드포인트 | 인증 | 비고 |
|---|---|---|
| `GET /fortune/daily?profileId&date` | ✓ | `profileId` 가 없으면 대표 프로필. 프로필이 하나도 없으면 `{ needsProfile: true }` |
| `POST /fortune/daily` | - | 비회원 `{ birth, date?, name? }`. `name` 이 있으면 "서윤님," 하고 부른다 |
| `POST /fortune/month` | 선택 | 이달의 흐름 `{ profileId \| birth, year, month }`. `profileId` 는 로그인 필요(없으면 401, 남의 프로필은 404). 날마다 `{ date, score, grade, gradeLabel, headline }` |
| `GET /fortune/yearly?profileId&year` | ✓ | `year` 가 없으면 `targetFortuneYear()`. 응답에 `ownsLifetime`(이 프로필의 평생 사주분석서 권한 보유 여부)이 항상 실린다 |

요청·응답 형식은 [API.md 「사주 · 운세 · 궁합」](../API.md), 운 평가 방법(용신 적합도·12운성·합충·신살로 점수 10~98)은 [SAJU_ENGINE.md §3](../SAJU_ENGINE.md)을 본다. 저장하는 테이블은 없다.

## 비즈니스 규칙 & 엣지케이스

### 오늘의 운세

- **날짜**: KST 기준 `YYYY-MM-DD`, 1900~2100 의 실재하는 날짜만 받는다(`dateQuery`). 없으면 오늘(KST)이다.
- **결정성**: 문장은 `날짜|출생 UTC 시각` 을 씨앗으로 고른다. 같은 사람·같은 날짜면 언제 열어도 같은 문장이 나온다. 그래서 캐시나 저장이 필요 없다.
- **무료 범위**: 전부 무료다. 잠금 섹션이 없다.
- **덧붙임 칸**(`buildDailyFortune` 안의 `dailyExtras`, 문구는 `content/dailyExtras.ts`). 모두 규칙 기반이고 `pick(후보, '<씨앗>|<칸>')` 로 골라 같은 사람·같은 날이면 늘 같다. 이달의 흐름이 날마다 같은 함수를 부르므로 글자 세기와 고르기만 한다.
  - `energy`(오늘 들어오는 기운): `base` 는 원국 글자를 오행별로 센 값(`chart.elements.count` — 일간 포함, 시간을 모르면 시주를 뺀 여섯 글자), `today` 는 오늘 일진의 천간 오행 +1·지지 오행 +1(같은 오행이면 +2)이다. 오행을 일간 기준 십성 묶음으로 바꿔 비겁(같은 오행, '나의 힘')·식상(일간이 생함, '표현과 활동')·재성(일간이 극함, '재물')·관성(일간을 극함, '일과 책임')·인성(일간을 생함, '배움과 도움') 순서로 보낸다. 머리말은 일진 천간의 십성 묶음을 앞세운다("오늘은 '재물' 기운이 가장 크게 들어와요"). 천간과 지지가 같은 묶음이면 "일진 두 글자가 모두 '…' 기운이라, 이 기운이 특히 크게 들어와요"라고 쓴다. 오행 개수 집계와 같이 지장간·계절은 반영하지 않는다.
  - `tips`: '1분 실천'(일진 천간의 십성 묶음별, 무난한 날 이상과 조심할 날·쉬어 가는 날을 나눠 1분 안에 끝나는 행동)과 '오늘의 마음가짐'(등급별).
  - `meals`: 점심·저녁. 행운 오행(`evaluation.lucky.element`, 용신)의 전통 배속(목: 푸른색·신맛, 화: 붉은색·쓴맛, 토: 노란색·단맛, 금: 흰색·매운맛, 수: 검은색·짠맛)에 맞춘 평범한 한국 음식이고, 근거에 그 배속을 밝힌다. 건강·치료 효과는 말하지 않는다.
  - `spot`: 행운 오행의 성질(목: 나무·숲, 화: 볕·밝음, 토: 너른 땅·흙, 금: 정돈·바위, 수: 물가)에 맞춘 장소와 이유.
  - `helper`: 행운 오행을 일간 기준 십성 묶음으로 바꿔 그 묶음이 가리키는 사람(비겁: 오래된 친구·동료, 식상: 후배·생각을 나누는 사람, 재성: 실속을 챙기는 사람, 관성: 원칙이 분명한 사람·상사, 인성: 조언해 주는 윗사람)을 고른다. 이유의 첫 문장이 묶음 이름과 뜻을 밝힌다.
  - `closing`: 등급별 한 문장 + 일진 천간의 십성 묶음별(오늘 조언과 이어지는) 한 문장, 모두 두 문장이다.
  - 문구는 화면에 이름 없이 보일 수 있어 '님'을 쓰지 않는다. 문체 검사(`plain-tone.test.ts`)와 화면 글 검사(`plain-daily-yearly.test.ts`)가 이 칸도 본다.
- **본문과 '한눈에 보는 오늘'·분야 점수 맞추기**(2026-12-13, `reading.ts` 의 `alignDaily`, 표는 `content/plainFortune.ts` 의 `DAILY_LEAD_DOMAINS`·`DAILY_HIGHLIGHT_DOMAINS`·`DAILY_GRADE_TEXT_DOMAIN`). 같은 사람·같은 날의 문장이 서로 반대로 말하지 않게 한다.
  1. 본문(`why` — 첫 문단과 하이라이트 문장 최대 2개)이 분야(돈·연애·일·건강·공부)를 좋게 말하는지 조심하라고 말하는지 모은다. 첫 문단은 조심할 날·쉬어 가는 날(lineLow)이거나 천간이 기신이면 그 기운의 분야를 조심 쪽으로, 그 밖에는 좋게 본다(예: 정재 → 돈, 정관 → 일, 정인 → 공부). 하이라이트는 문장마다 정한 방향과 분야를 쓴다(원진 → 연애 조심, 지지 기신 → 건강 조심, 문창 → 공부 좋음 등). 한 분야에 두 말이 다 있으면 조심 쪽으로 본다.
  2. 조심하라고 한 분야의 점수는 69 이하(높음 구간 아님), 좋다고 한 분야는 50 이상(낮음 구간 아님)으로 맞춘다. 총운 점수·등급은 바꾸지 않는다(이달의 흐름과 같은 값 유지).
  3. **잘 풀리는 일**은 조심하라고 하지 않은 분야 가운데 점수가 가장 높은 것이고, 조심하라고 한 분야는 그보다 1점 이상 낮게 맞춘다(분야별 운 카드의 1등과 같다). 문장은 점수 구간을 따른다: 높음(70 이상) '돈 관리나 거래가 순조로운 편이에요' 같은 `CATEGORY_PLAIN.good`, 보통(50~69) '돈은 큰 기복 없이 무난한 편이에요', 낮음이거나 고를 분야가 없으면 '두드러지게 앞서는 분야는 없어요. …'. 예전에는 50점만 넘으면 '순조로운 편'이라고 했다.
  4. **조심할 일**은 좋다고 하지 않은 분야 가운데 점수가 가장 낮은 것(잘 풀리는 일 제외)이고, 좋다고 한 분야는 그보다 높게 맞춘다. 그 분야도 70점 이상이면 분야 주의 문장을 쓰지 않고, 본문에 조심하라는 말이 없고 조심할 날·쉬어 가는 날이 아닐 때만 '크게 조심할 일은 없어요', 아니면 '결정은 한 번 더 확인한 뒤에 내리세요'다.
  5. 등급별 한 줄(`headline`)·본문(`message`) 후보 가운데 분야를 말하는 문장(낱말로 찾음)이 위와 반대 방향이면 빼고 고른다(예: 돈이 잘 풀리는 일인 날의 '돈을 쓰기 전에 한 번 더 생각해 보세요', 건강이 조심할 일인 날의 '몸과 마음이 가볍고').
  - 엔진(`packages/saju-core/src/fortune.ts`)도 고쳤다: 운의 글자가 기신이면 그 글자의 십신이 주던 분야 가산점(재성 → 재물·남성 애정, 관성 → 직장·여성 애정, 인성 → 직장·학업, 식상 → 재물·직장·학업)을 주지 않는다. 감점은 그대로다. 신약한 사주에 기신인 재성이 들어오는 날 재물 점수가 오르던 것이 모순의 뿌리였다.
  - 본문 문장(`TEN_GOD_PLAIN.line`·`lineLow`, `FORTUNE_TEMPLATES.highlights`·`dailyHeadline`·`dailyMessage`)을 고치면 위 표도 같이 고친다. `daily-consistency.test.ts` 는 표와 별도로 본문 낱말('빠듯', '서운함', '기본 컨디션' 등)로도 잘 풀리는 일을 검사한다.
- AI 비용은 0원이다([COSTS.md §2](../COSTS.md)).
- 화면 제목의 요일은 `weekdayOf()` 로 구해 브라우저 시간대와 무관하다(QA BUG-04 해결).

### 이달의 흐름

- **계산**: 새 해석 규칙이 없다. 서버가 그달 1일~말일에 `buildDailyFortune` 을 날마다 불러 총운 점수(`evaluation.scores.total`)·등급(`evaluation.grade`, 오늘의 운세 등급 5단계)·등급 이름·한 줄(`headline`)만 남긴다. 그래서 같은 날의 `/fortune/daily` 와 값이 항상 같다(회귀 테스트 `fortune-month.test.ts`). AI 는 쓰지 않는다.
- **볼 수 있는 달**: KST 오늘이 속한 달의 앞뒤 `FORTUNE_MONTH_SPAN`(1)달, 곧 지난달~다음 달이다. 그 밖은 400 "이달의 흐름은 지난달부터 다음 달까지 볼 수 있어요."다. 한 요청이 하는 계산을 31일로 묶어 두려는 제한이다. 웹은 같은 상수로 이전·다음 버튼을 막는다.
- **무료 범위**: 오늘의 운세와 같이 전부 무료다. 저장하지 않고, 요청 수 제한은 일반 API 한도(IP 60초 120회)를 함께 쓴다.
- 한 달 요청의 서버 처리 시간은 하루 요청과 비슷하다(로컬 측정 약 0.2초, 대부분 요청 처리 공통 비용).

### 신년운세 화면의 무료 범위

| 범위 | 무료 | `report:yearly:<프로필>:<연도>` 권한이 있을 때 |
|---|---|---|
| 총운 섹션, 키포인트(올해의 기운·잘 풀리는 일·조심할 것·해 볼 일), 그해 이름·등급·총운 점수 | 공개 | 공개 |
| 재물·애정·직장·건강 섹션 | 제목·한 줄 요약·점수·사실 한 줄·목차 세 줄. 본문·근거 줄은 응답에 없다 | 공개 |
| 열두 달 흐름 | 첫 두 달(寅월·卯월, 양력 2·3월 무렵)만. 나머지 열 달은 점수 0·요약 빈 값으로 잘라 보낸다 | 공개 |

신년운세의 **잘 풀리는 일**도 오늘의 운세와 같은 점수 구간을 쓴다(2026-12-13): 네 분야 중 1등 점수가 70 이상이면 '일과 직장이 가장 순조로운 편이에요', 50~69 이면 '일과 직장이 큰 기복 없이 무난한 편이에요', 50 아래면 '두드러지게 앞서는 분야는 없어요'. 예전에는 50점만 넘으면 '가장 순조로운 편'이라고 했다. `plain-daily-yearly.test.ts` 가 60일주 × 3년으로 검사한다.

- **잠긴 분야의 응답**(2026-12-24, `reading.ts` 의 `buildYearlyFortune` 이 `lock()` 을 `keep: ['score']` 로 부른다): 잠긴 분야 섹션은 `key`·`title`·`summary`·`score`·`toc`·`lockFact`·`paragraphs`(사실 한 줄과 같은 문장 하나. `paragraphs` 만 그리는 옛 웹·앱 번들을 위한 것이다)·`locked`·`unlockProductId` 만 담는다. `lock()` 이 허용 목록으로 새 객체를 만들기 때문에 본문, 근거 줄(`basis`), 키워드, 해 볼 일은 무료 응답에 남지 않는다. 예전처럼 첫 문단을 80자까지 잘라 보내지 않는다. 점수는 원래 무료로 정해 둔 값이라 `keep` 으로 남긴다.
- **사실 한 줄**(`lockFacts/yearlyCompat.ts` 의 `yearlyLockFact`): 무료 화면에서 다시 셀 수 있는 값만 쓴다. 앞 문장은 원국에서 그 분야와 연결해 보는 값의 개수다(재물은 재성, 직장은 관성, 애정은 배우자성(전통적으로 남성은 재성, 여성은 관성), 건강은 일간과 같은 오행의 글자 수). 뒤 문장은 그해 간지의 두 글자 가운데 그 무리에 해당하는 글자가 있는지이고("2027년 정미년의 두 글자 가운데 지지 미가 재성에 해당해요."), 그해 글자에 없고 원국에는 있으면 그 글자가 놓인 기둥을 말한다. 풀이·조언, 달별 흐름, 합·충 같은 관계 용어와 운의 등급 낱말은 쓰지 않는다. 사실 한 줄은 잠겨 있을 때만 계산한다.
- **목차**(`reading.ts` 의 `YEAR_TOC`): 분야마다 세 줄이고 신년운세 리포트에 실제로 들어가는 구성을 적는다. 앞의 두 줄은 그 분야의 장이고 셋째 줄은 리포트의 다른 장이다(네 카드가 같은 줄을 되풀이하지 않게 카드마다 다르다).
- **열린 분야의 본문**: 분야 점수가 50 이상이면 그해 천간·지지 십성의 좋은 해 문장(`content/tenGods.ts` 의 `inLuck`)을, 50 미만이면 그 십성이 부담으로 나타나는 모습을 말하는 `IN_LUCK_LOW`(`content/yearlyAreas.ts`) 한 문단을 쓴다. 낮은 점수 옆에 좋은 해의 문장이 놓이지 않게 하려는 것이다.
- **`ownsLifetime`**: 요청한 프로필의 `report:lifetime:<프로필>` 권한이 있을 때만 true 다(`reports/service.ts` 의 `lifetimeOwned`. 신년 패키지로 받은 분석서 포함). 유료 범위 판정이 아니라 결제 전 안내용이어서 프리미엄·관리자 여부는 보지 않고, 다른 프로필의 분석서나 미니 리포트로는 true 가 되지 않는다. 상품이 없는 연도를 열어도 값은 같다. 회귀 테스트: `profile-report-fixes.test.ts`.
- 잠금 해제 조건은 그 연도의 권한 하나다(`yearlyUnlocked`). 사주분석서·패키지의 평생 권한은 신년운세 화면을 열지 않는다. 패키지는 신년운세 권한을 따로 함께 준다([reports.md](reports.md)).
- 열두 달은 절기 달(寅월 = 양력 2월 무렵)부터 다음 해 丑월(1월)까지이고, 마지막 달에는 "다음 해" 표시가 붙는다.

### 대상 연도 전환

- 대상 연도는 **KST 10월 1일부터 다음 해**다. 정의는 `packages/shared/src/fortuneYear.ts` 한 곳에 있고, 서버(`reading.ts`)와 웹(`lib/format.ts`)은 그것을 다시 내보낸다. 기준일(2026-11-26)에는 2027 이다.
- 이 규칙은 신년운세 화면 기본 연도, 내 사주·오늘 화면의 바로가기 문구, 결과 화면의 연간 운세 섹션, 유료 리포트의 기본 연도에 함께 쓰인다.
- 예전에는 웹이 `getFullYear() + 1` 을 써서 2027년 1월부터 판매 상품이 없는 2028 화면으로 넘어가는 문제가 있었다(QA BUG-05, 해결).
- 결제 시트의 상품 ID 는 `report_newyear_<연도>`, `bundle_newyear_<연도>` 로 연도에서 만든다. 결과·궁합 화면의 결제 시트도 신년 패키지를 `bundle_newyear_<targetFortuneYear()>` 로 만든다. 카탈로그에는 2027년분만 있으므로 그 밖의 연도에서는 살 수 있는 상품이 없고, 신년운세 화면은 결제 시트 대신 안내를 보여 주며 서버는 그 연도의 리포트 요청에 400 을 준다(아래 이슈 1·2). 상품이 목록에 있어도 지금 살 수 없는 경우(결제창 미연결 등)의 처리는 위 「신년운세 화면」 7번에 있다.

## 주의사항 / 알려진 이슈

1. **2028 상품 준비 기한**(FEATURES §22 #10, 남김: 운영 일정): 신년운세 상품은 2027년분만 있다. 대상 연도가 2027-10-01 에 2028 로 넘어가므로 **2027-09-30 까지** `report_newyear_2028`·`bundle_newyear_2028` 을 카탈로그(`apps/api/src/modules/commerce/catalog.ts`)에 넣고 그로블 결제창도 만들어야 한다. 화면의 결제 시트는 연도에서 상품 ID 를 만들므로 카탈로그만 넣으면 된다(웹의 `bundle_newyear_2027` 고정 값은 없앴다). 상품을 넣기 전까지 2028 화면은 무료 미리보기와 "아직 판매를 시작하지 않았어요" 안내만 보인다.
2. 해결(2026-11-26): **상품이 없는 연도 열람**. 웹과 서버는 여전히 `?year=`·`year` 를 1900~2100 안에서 받고 무료 미리보기를 연다. 다만 그해 신년운세·패키지 상품이 모두 없으면 신년운세 화면이 잠금을 눌러도 결제 시트를 열지 않고 "판매하지 않아요" 안내와 판매 중인 해로 가는 링크를 보여 준다. 서버는 그 연도의 `POST /reports { type: 'yearly' }` 에 없는 상품 ID 가 담긴 402 대신 400("2030년 신년운세는 판매하지 않아요.")을 준다. 회귀 테스트: `profile-report-fixes.test.ts`.
3. 해결(2026-11-26): **연도 규칙이 두 곳에 있던 문제**. `targetFortuneYear()` 와 `kstYear()` 를 `packages/shared/src/fortuneYear.ts`(`@saju/shared/fortune-year`, zod 없음) 한 곳에 두고, 웹 `lib/format.ts` 와 서버 `interpretation/reading.ts`·`report.ts` 는 그것을 다시 내보낸다. 경계 테스트: `apps/web/src/lib/__tests__/core.test.ts`.
4. 바꿈(2026-12-03): **이번 주 흐름은 요청 7번**이던 것을 이달의 흐름과 같은 `POST /fortune/month` 로 바꿨다. 예전에는 같은 주 7일의 전체 응답을 하루씩 따로 받아, 칸을 누르면 요청 없이 그날 운세를 보여 줬다. 지금은 화면을 열 때 오늘 본문 1번 + 한 달 1~2번(주가 두 달에 걸칠 때 2번)만 요청하고, 다른 날 칸을 누를 때 그날 본문을 1번 더 받는다. 한 달 달력을 같이 보여 주면서 날마다 요청하면 화면 하나에 30번이 넘게 되므로 이렇게 정했다.
5. 문서만 고침(2026-11-26): 옛 FEATURES §4.3 은 "`/yearly` 는 대표 프로필로 넘긴다"고 적었다. FEATURES.md 를 기능 문서로 나누면서 그 설명은 없어졌고, 이 문서 「신년운세 화면」 1번이 코드와 같다(마지막으로 고른 프로필 → 대표 → 첫 번째).
6. 남김(다른 영역): **푸시는 꺼져 있다**. 같은 오늘의 운세를 매일 08:00 KST 에 보내는 푸시는 FCM 키가 없어 동작하지 않는다(앱 전용). 자세한 내용은 [push.md](push.md).
7. QA 이력(모두 해결, [QA.md §3](../QA.md)): BUG-04(미주 시간대에서 요일이 하루 밀림), BUG-05(1월부터 신년운세 진입로가 다음 해로 넘어감), BUG-02(프로필 수정 뒤 오늘·신년 캐시가 남음).
8. 해결(2026-12-13): **잘 풀리는 일과 본문이 반대로 말함**. 1990-01-01 비회원, 2026-12-13(辛酉, 정재·정재가 모두 기신)에 잘 풀리는 일은 '돈 관리나 거래가 순조로운 편이에요', 본문은 '돈과 일을 꼼꼼히 따지느라 마음이 빠듯해지기 쉬워요 … 기신에 해당해'였다. 원인은 셋이었다: 잘 풀리는 일을 본문과 무관하게 점수 1등 분야로 골랐고, 50점(보통 구간)부터 '순조로운 편'이라고 했으며, 엔진이 기신인 재성에도 재물 가산점을 줬다. 위 「본문과 '한눈에 보는 오늘'·분야 점수 맞추기」로 고쳤다.
9. 확인 필요(2026-12-24): **잠긴 분야의 점수가 화면에 그려지지 않는다**. 서버는 잠긴 분야에도 점수를 남기지만(`keep: ['score']`), `ReadingSectionCard` 는 점수 막대를 열린 섹션에만 그린다(`apps/web/src/components/ReadingSection.tsx`). 그래서 잠긴 신년운세 화면에는 총운 점수만 보이고 분야 점수는 보이지 않는다. 사실 한 줄을 만드는 파일의 주석은 화면에 분야 점수가 보인다고 적고 있어 의도와 화면이 어긋난다. 잠긴 카드에 점수를 그릴지는 정해야 한다.
10. 바꿈(2026-12-24): **잠긴 분야의 80자 미리보기를 없앴다**. 본문 첫 문단을 잘라 보내던 방식을 사실 한 줄과 목차로 바꿨다. 유료 본문이 무료 응답에 조금도 실리지 않는다. 배경은 [유료 콘텐츠 품질 개선 결정 기록](../decisions/2026-12-paid-value-rebuild.md)에 있다.
