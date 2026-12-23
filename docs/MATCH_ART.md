# '서로 끌리는 상대' 그림 — 만드는 법과 프롬프트

사주 결과의 '서로 끌리는 상대' 카드에 쓰는 인물 그림 20장(천간 10 × 성별 2)이다. 동작 규칙은 [features/saju.md](features/saju.md) '서로 끌리는 상대'.

## 파일 규칙

- 위치: `apps/web/src/assets/match/<천간>-<성별>.webp`
- 천간 키: `gap`(갑) `eul`(을) `byeong`(병) `jeong`(정) `mu`(무) `gi`(기) `gyeong`(경) `sin`(신) `im`(임) `gye`(계)
- 성별: `female`(남성 사용자에게 보이는 그림), `male`(여성 사용자에게 보이는 그림)
- 크기: 768×1024(3:4) webp, 품질 75 안팎, 장당 100KB 이하 권장
- 파일이 없는 조합은 카드가 나오지 않으므로, 일부만 먼저 넣어도 된다.

## 공통 조건

모든 프롬프트 앞에 아래 문장을 붙인다. 화풍을 맞추려면 첫 장이 마음에 들 때 그 그림을 참조 이미지로 같이 넣는다.

```
2D Korean webtoon style illustration, clean line art, soft cel shading, upper body portrait of one attractive adult in their mid-20s, facing slightly to the side with a gentle expression, simple soft gradient background, deep navy and warm gold accent palette, 3:4 portrait, no text, no logo, no watermark, fully clothed, not resembling any real person or celebrity.
```

- 인물은 성인(20대 중반)이고 노출 없는 옷을 입는다. 실존 인물·연예인·기존 작품 캐릭터를 닮지 않게 한다.
- 오행 색을 옷이나 소품에 은은하게 넣는다: 목 초록, 화 붉은색, 토 황토·베이지, 금 흰색·은색, 수 남색·검정.
- 글자나 한자를 그림에 넣지 않는다(이름은 화면이 붙인다).

## 프롬프트 20개

| 파일 | 성향(일간 제목) | 프롬프트(공통 조건 뒤에 붙임) |
|---|---|---|
| `gap-female.webp` | 갑목 · 앞장서서 일을 시작하는 사람 | `A confident, upright young woman with long straight black hair tied back, clear determined eyes, wearing a forest green blazer over a white shirt, holding a rolled blueprint, posture of a natural leader.` |
| `gap-male.webp` | 갑목 · 앞장서서 일을 시작하는 사람 | `A tall, upright handsome young man with neat short black hair, steady determined gaze, wearing a forest green blazer over a white shirt, sleeves slightly rolled, posture of a natural leader.` |
| `eul-female.webp` | 을목 · 유연하고 끈기 있는 사람 | `A graceful, friendly young woman with soft wavy shoulder-length hair, warm smile, wearing a light sage green knit cardigan, a small vine-patterned hairpin, relaxed and approachable.` |
| `eul-male.webp` | 을목 · 유연하고 끈기 있는 사람 | `A gentle, friendly handsome young man with soft tousled hair, warm smile, wearing a light sage green knit sweater over a collared shirt, relaxed and approachable.` |
| `byeong-female.webp` | 병화 · 밝고 솔직한 사람 | `A bright, cheerful young woman with a big open smile, voluminous brown hair catching sunlight, wearing a vivid coral red jacket, energetic pose with one hand raised in a wave, warm golden light.` |
| `byeong-male.webp` | 병화 · 밝고 솔직한 사람 | `A bright, cheerful handsome young man with a wide honest smile, lively brown hair, wearing a vivid red casual jacket over a white tee, energetic pose, warm golden sunlight.` |
| `jeong-female.webp` | 정화 · 조용히 곁을 챙기는 사람 | `A calm, warm-hearted young woman with a soft gentle smile, long dark hair falling over one shoulder, wearing a deep burgundy cardigan, holding a small lit candle lantern, cozy evening glow.` |
| `jeong-male.webp` | 정화 · 조용히 곁을 챙기는 사람 | `A quiet, warm-hearted handsome young man with a soft kind smile, slightly long dark hair, wearing a deep burgundy knit sweater, holding a warm cup of tea, cozy evening lamp glow.` |
| `mu-female.webp` | 무토 · 듬직하고 침착한 사람 | `A calm, composed young woman with a reassuring steady expression, shoulder-length straight hair, wearing an ochre and beige trench coat, arms loosely folded, grounded and dependable presence.` |
| `mu-male.webp` | 무토 · 듬직하고 침착한 사람 | `A broad-shouldered, calm handsome young man with a reassuring steady expression, short neat hair, wearing an ochre and beige coat over a knit, grounded and dependable presence.` |
| `gi-female.webp` | 기토 · 꼼꼼하고 실속 있는 사람 | `A kind, attentive young woman with a caring smile, hair in a soft low bun, wearing a warm beige apron dress over a cream blouse, holding a neatly written notebook, homely and practical charm.` |
| `gi-male.webp` | 기토 · 꼼꼼하고 실속 있는 사람 | `A kind, attentive handsome young man with a caring smile, neat parted hair, wearing a warm beige cardigan over a cream shirt, holding a neatly organized notebook, practical and reliable charm.` |
| `gyeong-female.webp` | 경금 · 결단이 빠르고 의리 있는 사람 | `A strong, decisive young woman with a sharp bob haircut, confident direct gaze, wearing a crisp white and silver tailored jacket, a slim silver wristwatch, cool and loyal aura.` |
| `gyeong-male.webp` | 경금 · 결단이 빠르고 의리 있는 사람 | `A strong, decisive handsome young man with short swept-back hair, confident direct gaze, wearing a crisp white shirt under a silver-gray tailored jacket, cool and loyal aura.` |
| `sin-female.webp` | 신금 · 섬세하고 기준이 높은 사람 | `An elegant, refined young woman with sleek long hair, delicate features, wearing a pearl white blouse and a small silver pendant necklace, poised and polished, subtle sparkle in the background.` |
| `sin-male.webp` | 신금 · 섬세하고 기준이 높은 사람 | `An elegant, refined handsome young man with neatly styled hair, delicate features, wearing a pearl white shirt with a thin silver chain accessory, poised and polished, subtle sparkle in the background.` |
| `im-female.webp` | 임수 · 생각이 넓고 자유로운 사람 | `A free-spirited, thoughtful young woman with long flowing dark hair moving in the wind, wearing a deep navy oversized coat, looking toward a distant horizon over the sea, open and expansive mood.` |
| `im-male.webp` | 임수 · 생각이 넓고 자유로운 사람 | `A free-spirited, thoughtful handsome young man with windswept dark hair, wearing a deep navy long coat, looking toward a distant horizon over the sea, open and expansive mood.` |
| `gye-female.webp` | 계수 · 조용히 마음을 읽는 사람 | `A quiet, intuitive young woman with soft straight black hair and gentle deep eyes, wearing a dark navy blouse, light rain drops and soft mist in the background, empathetic and calm.` |
| `gye-male.webp` | 계수 · 조용히 마음을 읽는 사람 | `A quiet, intuitive handsome young man with soft black hair over his forehead and gentle deep eyes, wearing a dark navy shirt, light rain drops and soft mist in the background, empathetic and calm.` |

## 넣은 뒤 확인

1. 파일 이름이 위 표와 정확히 같은지 확인한다(소문자, `.webp`).
2. `npm run dev` 로 사주 결과를 열고 '연애·결혼운' 아래에 카드가 나오는지 본다. 남성으로 입력하면 여성 그림, 여성으로 입력하면 남성 그림이 나온다.
3. 배포는 평소처럼 `PUBLIC_WEB_URL=https://daldalsaju.com npm run deploy` 다.

## 이력

- 2026-11-30: 카드와 파일 규칙을 만들었다. 그림은 운영자가 직접 생성해 넣는다.
- 2026-12-23 기준: `apps/web/src/assets/match/` 폴더에는 `.gitkeep` 만 있다(그림 0장). 그래서 지금은 어느 사용자에게도 이 카드가 나오지 않는다.
