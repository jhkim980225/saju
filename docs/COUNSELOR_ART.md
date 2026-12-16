# 상담사 그림 — 파일 규칙

역할별 상담사 여섯(진·연·서·몽·재·도)의 그림 규칙이다. 물어보기(AI 상담)에서 고르는 상담사는 진·재·몽·도 넷(모두 남성)이고, 연은 궁합 화면에만, 서는 타로 화면에만 나온다([decisions/2026-12-persona-counselors.md](decisions/2026-12-persona-counselors.md)). 상담사가 어느 화면에 나오는지는 [features/ask.md](features/ask.md) '상담사'.

| 상담사 | 맡는 곳 | 그림 | 파일 |
|---|---|---|---|
| 진 | 물어보기(정리형), 첫 화면 | 달밤의 남성(첫 화면 머리말) | `apps/web/src/assets/cards/hero.webp` 를 같이 쓴다 |
| 연(緣, 인연) | 궁합(2026-12-16 에 물어보기에서 빠짐) | 붉은 실을 든 한복 차림 여성 | `apps/web/src/assets/cards/counselor-yeon.webp` |
| 서 | 타로 | 타로 카드를 든 긴 머리 여성 | `apps/web/src/assets/cards/counselor-seo.webp` |
| 몽(夢, 꿈) | 꿈해몽, 물어보기(감성형) | 짧은 머리 남성 | `apps/web/src/assets/cards/counselor-mong.webp` |
| 재(財, 재물) | 물어보기(팩폭형) | 짙은 갈색 머리, 와인색 저고리(아직 없음) | `apps/web/src/assets/cards/counselor-jae.webp` |
| 도(道, 길) | 물어보기(분석형) | 은회색 반묶음 머리, 안경, 상아·청록 도포(아직 없음) | `apps/web/src/assets/cards/counselor-do.webp` |

## 파일 규칙

- 상담사 사진(연·서·몽): 정사각형 960×960 webp, 품질 80 안팎, 장당 100KB 이하. 인물은 위쪽 절반에 두고 배경은 밤하늘 남색 계열로 맞춘다.
- 원본(2000×2000 등)은 `apps/web/src/assets/cards/raw/`(커밋하지 않음)에 두고, 저장소 루트의 sharp 로 줄인다. 변환 방법은 `apps/web/scripts/convert-tarot.mjs` 와 같다(`resize(960, 960)` → `webp({ quality: 80 })`).
- 같은 그림을 상품 카드에도 쓴다: '사주 궁합' 카드(`compat.webp`)는 연, '질문 타로' 카드(`tarot.webp`)는 서. 상품 카드는 세로 3:4 768×1024 webp(품질 78)이고, 정사각형 원본에서 폭의 3/4 을 인물 가운데로 잘라 만든다([assets/cards/raw/README.md](../apps/web/src/assets/cards/raw/README.md)).
- 그림은 `apps/web/src/components/productCards.ts` 의 `COUNSELOR_IMAGES` 로 꺼낸다. 파일이 없는 상담사는 남색 원에 달 아이콘이 나온다.
- 어떤 상담사 그림이 들어왔고 빠졌는지는 관리자 콘텐츠 점검(`/admin/content`)의 '그림 준비 상태'에서 확인한다(배포된 번들 기준).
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
| 재 | 2(임시) | 0.5(임시) | 0.3(임시) |
| 도 | 2(임시) | 0.5(임시) | 0.3(임시) |

값을 바꾼 뒤에는 모바일(390px) 화면에서 물어보기 목록·대화방, 타로·궁합·꿈해몽 머리말을 찍어 얼굴이 원 안에 들어오는지 본다.

## 운영 원칙

- 상담사는 실제 인물이 아닌 AI 상담사다. 화면 소개에 'AI 상담사'라고 적고, 지어낸 경력·후기·숫자를 붙이지 않는다.
- 그림은 생성 이미지이며 실존 인물·연예인·기존 작품 캐릭터를 닮지 않게 한다. 그림에 글자나 한자를 넣지 않는다(이름은 화면이 붙인다).

## 진 생성 프롬프트(드리미나)

진은 처음에 상품 카드 그림의 주인공으로 만들었고, 같은 인물을 첫 화면 머리말(`hero.webp`)과 물어보기 상담사 얼굴로 같이 쓴다(2026-12-12 운영자가 드리미나로 생성). 아래는 그때 드린 프롬프트이고, 운영자가 드리미나에서 고쳐 쓴 최종 문장은 따로 남아 있지 않다.

프롬프트는 '주인공 설정 + 장면 + 공통 문장' 순서로 잇는다.

주인공 설정(맨 앞):

```
Main character: a handsome Korean man in his late 20s, sharp eyes with a cool gaze, slightly messy black hair falling over the forehead, wearing a deep navy modern hanbok jacket with gold crescent moon embroidery on the collar, a thin gold tassel ornament.
```

장면(가운데) — 첫 카드·상담사 얼굴에 쓴 '책을 펼쳐 읽는' 장면:

```
He flips open an old hand-bound book with glowing gold characters, eyes narrowed in focus.
```

공통 문장(맨 뒤):

```
Semi-realistic Korean webtoon style, sharp clean line art, detailed cel shading, intense charismatic expression, upper body close-up filling the frame, moonlit night mood, deep navy and warm gold color palette, square 1:1, no text, no logo, no watermark, adult man, original character not resembling any real person or existing webtoon character.
```

첫 화면 머리말 전용으로 뽑을 때는 끝에 "세로 4:5 비율, 인물은 화면 위쪽, 아래 절반은 별이 있는 빈 밤하늘"(vertical 4:5, character in the upper part of the frame, the lower half an empty starry night sky)을 덧붙인다. 상품 카드 그림도 같은 주인공 설정에 상품마다 장면만 바꿔 만들었다.

## 재·도 생성 프롬프트(드리미나)

운영자 방향(2026-12-16): 진과 같은 그림체로 뽑되 머리색·옷 색·옷 모양을 다르게 하고, 여성 이용자를 대상으로 한 로맨스 웹툰풍 미남으로 만든다. 진·몽이 모두 검은 머리에 남색 옷이라 재는 짙은 갈색 머리와 와인색 옷, 도는 은회색 머리와 상아색·청록 옷으로 갈랐다.

- 드리미나의 이미지 참조에 진 그림(`hero.webp`)을 넣고 참조 강도를 중간 이하로 둔다. 너무 세면 얼굴까지 진을 닮는다.
- 정사각형 원본(2048×2048 안팎)을 `apps/web/src/assets/cards/raw/` 에 넣고 위 파일 규칙대로 960×960 webp(`counselor-jae.webp`, `counselor-do.webp`)로 줄인다. 넣은 뒤 `Counselor.tsx` 의 `FACE` 값을 맞추고, 진·몽과 나란히 놓아 화풍이 맞는지 본다.

재(일·돈, 솔직하고 현실적인 친한 형): 짙은 갈색 짧은 머리, 소매를 걷은 와인색 저고리, 금색 엽전 무늬 테두리와 엽전 장식, 자신감 있는 옅은 미소, 따뜻한 등불빛.

```
2D Korean romance webtoon style illustration, handsome Korean male lead, adult man in his twenties, upper body portrait, three-quarter view facing the viewer, face placed in the upper half of the frame, 1:1 square. Short dark chestnut brown hair swept back with a few loose strands over the forehead, sharp jawline, warm confident eyes, a slight playful smirk. Wearing a deep wine-red modern hanbok jeogori with sleeves rolled up to the forearms, black inner collar, gold embroidered trim with an old Korean coin pattern, a small gold coin pendant on a red cord at the chest. Night scene, full moon, deep navy sky (#060b24), warm amber lantern light from one side, soft bokeh of hanging paper lanterns in the background. Clean line art, soft cel shading, glossy hair highlights, elegant and refined. No text, no letters, no numbers, no logo, no watermark, not resembling any real person, celebrity, or existing character.
```

도(공부·진로·선택, 논리적이고 침착함): 은회색 반묶음 머리와 비녀, 얇은 금테 둥근 안경, 상아색 도포 위 짙은 청록 겉옷과 은색 구름무늬 자수, 가슴에 안은 덮은 책, 차가운 달빛과 대나무·등불 길.

```
2D Korean romance webtoon style illustration, handsome Korean male lead, adult man in his twenties, upper body portrait, three-quarter view facing the viewer, face placed in the upper half of the frame, 1:1 square. Medium-length silver ash gray hair, half tied up with a simple silver hairpin, soft bangs, thin round gold-rimmed glasses, calm intelligent eyes, gentle composed expression. Wearing an ivory white dopo robe layered under a deep teal green outer robe, silver cloud pattern embroidery on the collar, a thin teal cord belt, holding a closed old book against his chest. Night scene, full moon, deep navy sky (#060b24), cool silver moonlight, bamboo leaves and a path of small glowing lanterns in the soft background. Clean line art, soft cel shading, glossy hair highlights, elegant and refined. No text, no letters, no numbers, no logo, no watermark, not resembling any real person, celebrity, or existing character.
```

성격은 표정·머리·옷·소품으로만 드러내고, 나이를 짐작하게 하는 설정(주름 등)이나 직업 복장은 넣지 않는다. 도의 은회색 머리는 나이 설정이 아니라 색 구분을 위한 것이다.
