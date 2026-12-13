# 상담사 그림 — 파일 규칙

역할별 상담사 넷(진·연·서·몽)의 그림 규칙이다. 상담사가 어느 화면에 나오는지는 [features/ask.md](features/ask.md) '상담사'.

| 상담사 | 맡는 곳 | 그림 | 파일 |
|---|---|---|---|
| 진 | 사주로 묻기(물어보기), 첫 화면 | 달밤의 남성(첫 화면 머리말) | `apps/web/src/assets/cards/hero.webp` 를 같이 쓴다 |
| 연(緣, 인연) | 궁합 | 붉은 실을 든 한복 차림 여성 | `apps/web/src/assets/cards/counselor-yeon.webp` |
| 서 | 타로 | 타로 카드를 든 긴 머리 여성 | `apps/web/src/assets/cards/counselor-seo.webp` |
| 몽(夢, 꿈) | 꿈해몽 | 짧은 머리 남성 | `apps/web/src/assets/cards/counselor-mong.webp` |

## 파일 규칙

- 상담사 사진(연·서·몽): 정사각형 960×960 webp, 품질 80 안팎, 장당 100KB 이하. 인물은 위쪽 절반에 두고 배경은 밤하늘 남색 계열로 맞춘다.
- 원본(2000×2000 등)은 `apps/web/src/assets/cards/raw/`(커밋하지 않음)에 두고, 저장소 루트의 sharp 로 줄인다. 변환 방법은 `apps/web/scripts/convert-tarot.mjs` 와 같다(`resize(960, 960)` → `webp({ quality: 80 })`).
- 같은 그림을 상품 카드에도 쓴다: '사주 궁합' 카드(`compat.webp`)는 연, '질문 타로' 카드(`tarot.webp`)는 서. 상품 카드는 세로 3:4 768×1024 webp(품질 78)이고, 정사각형 원본에서 폭의 3/4 을 인물 가운데로 잘라 만든다([assets/cards/raw/README.md](../apps/web/src/assets/cards/raw/README.md)).
- 그림은 `apps/web/src/components/productCards.ts` 의 `COUNSELOR_IMAGES` 로 꺼낸다. 파일이 없는 상담사는 남색 원에 달 아이콘이 나온다.
- 상담사 사진은 이름 옆에 붙는 장식이라 빈 alt 로 두고(`aria-hidden`), 이름과 'AI 상담사' 소개는 글자로 쓴다.

## 원 안 얼굴 자리

`apps/web/src/components/Counselor.tsx` 의 `FACE` 에 그림마다 세 값을 둔다. 그림을 바꾸면 이 값도 다시 맞춘다.

- `scale`: 그림을 원 지름의 몇 배로 키울지(얼굴과 머리카락이 원의 70~80% 를 채우는 정도)
- `x`, `y`: 얼굴 가운데(대략 코 위쪽)의 그림 안 비율(0~1). 이 점을 원 가운데에 맞춘다.

| 상담사 | scale | x | y |
|---|---|---|---|
| 진 | 1.8 | 0.522 | 0.4 |
| 연 | 2.2 | 0.45 | 0.31 |
| 서 | 3 | 0.54 | 0.245 |
| 몽 | 2 | 0.46 | 0.28 |

값을 바꾼 뒤에는 모바일(390px) 화면에서 물어보기·타로·궁합·꿈해몽 머리말을 찍어 얼굴이 원 안에 들어오는지 본다.

## 운영 원칙

- 상담사는 실제 인물이 아닌 AI 상담사다. 화면 소개에 'AI 상담사'라고 적고, 지어낸 경력·후기·숫자를 붙이지 않는다.
- 그림은 생성 이미지이며 실존 인물·연예인·기존 작품 캐릭터를 닮지 않게 한다. 그림에 글자나 한자를 넣지 않는다(이름은 화면이 붙인다).
