# 타로 카드 앞면을 웹툰풍 생성 그림 덱으로 바꾸기로 하고 78장을 한꺼번에 교체한다

- 날짜: 2026-12-13
- 상태: 진행 중 (프롬프트와 변환 스크립트만 준비했다. 2026-12-23 기준 배포된 카드 78장은 아직 1909년 원판 스캔이다)
- 관련 커밋:
  - `2da501c` 카드별 프롬프트([TAROT_PROMPTS.md](../TAROT_PROMPTS.md))와 변환 스크립트(`apps/web/scripts/convert-tarot.mjs`, `npm run tarot:convert -w @saju/web`)를 넣음
  - `43646ab` 원본 폴더(`apps/web/tarot-raw`)를 gitignore 하고 TAROT_ART.md 에 교체 절차, 한꺼번에 교체 원칙, AI 그림 표기 제안을 더함
  - `533d5ea` 타로 문서에 변환 스크립트 위치를 적고 문서 인덱스에 TAROT_PROMPTS.md 를 더함
- 관련 문서: [TAROT_ART.md](../TAROT_ART.md) '웹툰 덱으로 교체 진행 중', [TAROT_PROMPTS.md](../TAROT_PROMPTS.md), [features/tarot.md](../features/tarot.md), [2026-10-waite-smith-tarot-art.md](./2026-10-waite-smith-tarot-art.md), [2026-12-remove-ai-image-notice.md](./2026-12-remove-ai-image-notice.md)

## 맥락

타로 카드 앞면은 2026-10-21 부터 1909년 웨이트-스미스 원판 스캔이다([2026-10-waite-smith-tarot-art.md](./2026-10-waite-smith-tarot-art.md)). 2026-12-12 부터 첫 화면과 상품 카드에 밤하늘 남색과 금색의 한국 웹툰풍 그림을 쓰면서, 노란 판화풍인 원판 스캔이 화면 톤과 맞지 않게 되었다.

## 결정

- 운영자가 생성형 이미지 서비스(드리미나)로 웹툰풍 덱 78장을 직접 만들어 앞면을 바꾼다.
- 장면, 인물 수, 성별, 소품은 1909년 원판을 그대로 따른다. 카드 뜻 풀이와 그림 설명(`imagery`)이 원판 기준이기 때문이다. 원판의 나체 인물은 옷을 입히고 소드 3·10 같은 카드는 피 없이 상징적으로 그린다.
- 의상과 배경은 서양 타로의 판타지 의상과 소품으로 한다. 한복과 수묵 화풍은 쓰지 않는다.
- 78장을 한꺼번에 교체한다. 원본을 다 모을 때까지 변환 결과를 커밋하지 않는다.
- 원본은 `apps/web/tarot-raw/` 에 두고 커밋하지 않는다. 변환은 `convert-tarot.mjs` 가 11:19 영역을 잘라 484×836 webp 로 만든다. 카드 비율과 파일 이름은 그대로다.

## 근거

- 커밋 메시지(`43646ab`): "원판 스캔이 달달사주 톤과 맞지 않아 운영자가 드리미나로 새 덱을 만들기로 해서".
- 한복·수묵 화풍을 쓰지 않는 이유는 2026-10 에 수묵화 덱을 뺀 이유("너무 동양풍")가 되풀이되지 않게 하려는 것이다([TAROT_ART.md](../TAROT_ART.md)).
- 일부만 바꾸면 한 펼침(켈틱 크로스 10장 등)에 원판과 웹툰 그림이 섞인다.

## 결과와 영향

얻은 것:
- 교체가 끝나면 타로 화면의 그림이 첫 화면, 상품 카드, 상담사 그림과 같은 톤이 된다.

감수한 것:
- 2026-10 결정으로 얻은 '그림 사용권을 따로 확보할 필요가 없다'는 점이 달라진다. 생성 그림의 이용 조건은 이미지 서비스의 약관을 따른다. 약관 확인 여부는 기록에 없다. TODO: 확인 필요.
- `public/_headers` 가 `/tarot/cards/*` 를 하루 캐시하므로, 교체 직후 하루 동안은 이전에 카드를 본 브라우저에 원판과 새 그림이 섞여 보일 수 있다.
- 교체가 끝날 때까지 화면 톤과 카드 그림이 어긋난 상태가 이어진다.

남은 일:
- 78장 원본을 모아 변환하고 교체 커밋을 만든다. 교체 커밋에서 TAROT_ART.md 의 '앞면 78장' 절과 이력, `TarotCard.tsx` 머리 주석, `ko.json` 의 `tarot.result.imageryNote`·`tarot.about.art`(지금은 "1909년 … 원판" 문구), [features/tarot.md](../features/tarot.md) 를 함께 고친다. 교체가 끝나면 [2026-10-waite-smith-tarot-art.md](./2026-10-waite-smith-tarot-art.md) 의 상태도 '대체됨'으로 바꾼다.
- 생성 그림이라는 표기를 어디에 둘지 정한다. TAROT_ART.md 에는 표기 제안이 있지만, 2026-12-15 에 상품 그림의 AI 안내는 빼기로 했다([2026-12-remove-ai-image-notice.md](./2026-12-remove-ai-image-notice.md)). 인공지능 기본법의 표시 의무 적용 범위와 함께 교체 전에 확인한다. TODO: 확인 필요.
- AI 타로 이야기 지시문(`apps/api/src/modules/ai/service.ts` 의 `TAROT_SYSTEM`)은 "1909년 웨이트-스미스 덱의 전통적인 카드" 해석을 기준으로 한다. 장면 구성을 원판대로 유지하므로 지시문은 바꾸지 않는 것으로 본다.
