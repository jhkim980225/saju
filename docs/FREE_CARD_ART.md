# 전체 운세 무료 카드·안내 배너 그림 — 만드는 법과 프롬프트

> 기준일: 2026-12-15. 카드 구성과 화면 동작은 [features/reports.md](features/reports.md) '사는 곳과 여는 곳', 상품 카드·상담사 그림 규칙은 [COUNSELOR_ART.md](COUNSELOR_ART.md)를 본다.

전체 운세(`/menu`) 아래쪽에 쓰는 그림 11장이다: 무료 카드 9장(세로)과 안내 배너 2장(가로, 사주 기초·계산 방법과 검증). 그림은 운영자가 드리미나로 만든다.

## 지금 상태

- **무료 카드**: 그림 9장이 모두 들어오기 전에는 예전 아이콘 버튼 묶음('무엇을 볼까요?')을 그대로 보여 준다(`freeCardArtReady()`).
- **안내 배너**: 그림 2장이 모두 들어오기 전에는 예전 한 줄 바로가기를 그대로 보여 준다(`guideBannerArtReady()`).
- 두 묶음은 따로 판정한다. 그림 없는 남색 칸이 여러 개 늘어선 화면을 운영에 내보내지 않으려는 것이다.
- 2026-12-23 기준으로 그림 파일(`free-*.webp`, `guide-*.webp`)은 아직 없다. 아래 파일을 넣고 배포하면 코드를 고치지 않아도 그림 카드로 바뀐다.
- 몇 장이 들어왔고 어느 파일이 빠졌는지는 관리자 콘텐츠 점검(`/admin/content`)의 '그림 준비 상태'에서 확인한다(배포된 번들 기준).

## 파일 규칙

| 종류 | 위치와 이름 | 크기 | 구도 |
|---|---|---|---|
| 무료 카드 9장 | `apps/web/src/assets/cards/free-<키>.webp` | 세로 3:4, 768×1024 | 주인공은 위쪽 60% 안. 아래 40%는 남색으로 덮이고 카드 이름이 올라간다. 왼쪽 위 모서리에는 '무료' 표시가 붙으므로 비워 둔다 |
| 안내 배너 2장 | `apps/web/src/assets/cards/guide-<키>.webp` | 가로 2:1, 1200×600 | 주인공은 오른쪽 절반. 왼쪽 절반은 흐리게 지워지고 그 위에 이름과 설명이 올라간다 |

- webp 품질 78~80, 장당 100KB 이하.
- 무료 카드는 화면에서 3열로 작게(폭 약 110px) 보이므로, 작은 소품 여러 개보다 큰 덩어리 하나가 잘 보인다.
- 상품 카드와 키가 겹치는 것(yearly·compat·tarot·taekil)이 있어 무료 카드는 이름 앞에 `free-` 를 붙인다.
- 원본(2000×2000 등)은 `apps/web/src/assets/cards/raw/`(커밋하지 않음)에 두고 저장소 루트의 sharp 로 줄인다. 카드는 `resize(768, 1024, { fit: 'cover', position: 'top' })`, 배너는 `resize(1200, 600, { fit: 'cover' })` 뒤에 `webp({ quality: 80 })`.
- 정사각형으로 뽑은 그림도 쓸 수 있다. 카드는 가운데 폭 3/4 을, 배너는 가운데 높이 1/2 을 잘라 쓰므로 주인공을 그 범위 안에 둔다.

## 공통 조건

화풍을 맞추려면 상품 카드 가운데 마음에 드는 그림 한 장을 참조 이미지로 같이 넣는다.

무료 카드(3:4) 프롬프트 앞에 붙이는 문장:

```
2D Korean webtoon style illustration, clean line art, soft cel shading, night scene with a deep navy sky (#060b24) and warm gold accents (#e8c47c), traditional Korean hanbok and props, main subject placed in the upper 60% of the frame, lower 40% fading into plain dark navy, top-left corner kept empty, 3:4 portrait, no text, no letters, no numbers, no logo, no watermark, fully clothed adults only, not resembling any real person, celebrity, or existing character.
```

안내 배너(2:1) 프롬프트 앞에 붙이는 문장:

```
2D Korean webtoon style illustration, clean line art, soft cel shading, night scene with a deep navy background (#060b24) and warm gold accents (#e8c47c), main subject placed on the right half of the frame, left half plain dark navy with nothing in it, 2:1 wide landscape, no text, no letters, no numbers, no logo, no watermark, not resembling any real person, celebrity, or existing character.
```

- 그림 안에 글자·숫자·한자를 넣지 않는다(이름은 화면이 붙인다).
- 인물은 성인이고 노출 없는 한복을 입는다. 실존 인물이나 다른 서비스의 캐릭터·그림을 닮지 않게 한다.

## 무료 카드 9장

카드 이름은 그 화면에서 결제 없이 볼 수 있는 범위를 말한다. 같은 화면으로 가는 상품 카드(신년운세·궁합·질문 타로·택일)가 바로 위에 있으므로 그 카드와 다른 장면을 쓴다.

| 파일 | 카드 이름 → 가는 곳 | 무료 범위 | 프롬프트(공통 조건 뒤에 붙임) |
|---|---|---|---|
| `free-today.webp` | 오늘의 운세 → `/today` | 전부 | `A cheerful young woman in a purple hanbok holding up a four-leaf clover in both hands, bright smile, a pale full moon behind her shoulder, small golden sparkles around the clover.` (지금 무료 배너 그림의 원본 `raw/today.webp` 를 3:4 로 잘라 써도 된다) |
| `free-yearly.webp` | 2027년 총운 → `/yearly` | 총운과 첫 두 달 | `The first sunrise of the new year rising over dark tiled hanok rooftops, a glowing golden sun on the horizon, a few magpies flying across the dawn sky, deep navy sky turning to warm gold near the sun.` |
| `free-compat.webp` | 궁합 점수 → `/compatibility` | 점수·등급·요약 | `A man and a woman in hanbok seen from behind, walking side by side under a large full moon, their sleeves almost touching, plum blossom branches framing the top, calm and warm mood.` |
| `free-tarot.webp` | 오늘의 타로 → `/tarot` | 오늘의 카드, 예·아니오 | `A single ornate card lying face down on a dark wooden table, its back decorated with a gold crescent moon and stars, a lit candle beside it casting a warm glow, a few gold star sparkles above.` |
| `free-tojeong.webp` | 토정비결 → `/tojeong` | 전부 | `An old Korean string-bound book lying open on a low wooden desk, a bundle of thin bamboo counting sticks in a brass cup beside it, a small oil lamp with a warm flame, night window with a crescent moon.` |
| `free-dream.webp` | 꿈해몽 사전 → `/dream` | 사전 전부(AI 꿈풀이는 질문권) | `A young person in hanbok sleeping peacefully with head resting on folded arms at a low table, soft glowing clouds and a few golden butterflies rising above them into a starry night sky with a crescent moon.` |
| `free-zodiac.webp` | 띠·별자리 운세 → `/zodiac` | 전부 | `A starry night sky filled with golden constellation lines, the dark silhouettes of a tiger, a rabbit and a dragon standing on a hill below looking up at the stars, a thin crescent moon.` |
| `free-taekil.webp` | 좋은 날 고르기 → `/taekil` | 날짜별 등급과 추천 3일 | `A paper wall calendar with empty grid cells hanging by a moonlit window, one cell marked with a single gold brush circle, a plum blossom branch crossing the window, an ink brush resting on the sill.` |
| `free-manse.webp` | 만세력 → `/manse` | 전부 | `A thick old almanac book open on a dark wooden desk, pages filled with faint abstract table lines, an ink brush and an inkstone beside it, a full moon visible through an open window.` |

토스 미니앱 빌드에는 타로가 없어 `free-tarot` 없이 8장으로 판정한다.

## 안내 배너 2장

| 파일 | 이름 → 가는 곳 | 프롬프트(공통 조건 뒤에 붙임) |
|---|---|---|
| `guide-basics.webp` | 사주 기초 → `/basics` | `A friendly young scholar in a navy hanbok sitting at a low desk on the right, gently pointing at an open book, four small glowing gold pillars of light floating above the pages, a warm paper lantern beside the desk.` |
| `guide-accuracy.webp` | 계산 방법과 검증 → `/accuracy` | `On the right, a brass armillary sphere and an old star chart scroll on a wooden desk, a calligraphy brush and a small abacus beside them, a clear night sky with a bright star and a crescent moon through the window.` |

## 넣은 뒤 확인

1. `npm run dev` 나 배포한 화면의 `/menu` 에서 9장(또는 2장)이 모두 그림 카드로 바뀌었는지 본다. 한 장이라도 빠지면 그 묶음 전체가 예전 모양으로 남는다.
2. 카드 이름이 그림의 밝은 부분과 겹쳐 읽기 어렵지 않은지, '무료' 표시가 얼굴을 가리지 않는지 본다.
3. 그림을 넣어 화면이 바뀌면 claude.ai 의 디자인 아티팩트도 갱신한다(`daldal-screens-sync` 스킬).

## AI 그림 표시

상품 카드 격자 아래의 '카드 그림은 AI로 만들었어요.'와 상점(`/store`) 아래쪽의 '상품 그림은 AI로 만들었어요.'는 2026-12-15 에 운영자 결정으로 모두 뺐다. 화면에 그림이 AI 생성물이라는 표시는 남아 있지 않다(AI 가 쓴 글의 표시와 약관 제8조의 생성형 AI 고지는 그대로다). 인공지능 기본법의 생성형 AI 결과물 표시 의무가 서비스 장식 그림에 어디까지 적용되는지는 확인하지 못했다([TAROT_ART.md](TAROT_ART.md) '웹툰 덱으로 교체 진행 중'에 적은 것과 같은 상태).

관련 결정: ['AI로 만들었어요' 그림 안내 제거](decisions/2026-12-remove-ai-image-notice.md)
