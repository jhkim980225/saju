# 타로 웹툰 덱 — 드리미나 프롬프트 78장

타로 카드 앞면 78장을 웹툰풍 덱으로 다시 그리기 위한 프롬프트다. 운영자가 드리미나(Dreamina)에서 직접 생성하고, [변환 스크립트](../apps/web/scripts/convert-tarot.mjs)로 화면 규격에 맞춘다. 출처·교체 원칙은 [TAROT_ART.md](TAROT_ART.md).

장면은 카드 뜻 풀이와 그림 설명(`apps/api/src/modules/tarot/content/*.ts` 의 `imagery`)이 기준으로 삼는 1909년 웨이트-스미스 원판 구성을 따른다. 인물 수·자세·성별·소품을 바꾸면 화면의 그림 설명과 어긋나므로, 그림체만 바꾸고 구성은 유지한다. 원판의 나체 인물(연인·악마·별·태양·심판·세계)은 옷을 입히고, 검 3의 심장·검 10의 쓰러진 인물 등은 피 없이 상징적으로 그린다.

## 사용법

### 비율과 구도

- 드리미나에서 **9:16(세로)** 으로, 고를 수 있는 가장 높은 해상도로 만든다. 화면 카드는 11:19 라서 변환 스크립트가 위아래를 약 3% 잘라 낸다(기본은 위를 조금 더 남김).
- 인물 얼굴·손과 핵심 소품(컵·검·완드·펜타클, 별, 왕관 등)은 **가운데 80% 안**에 들어와야 한다. 화면이 카드 모서리를 둥글게 깎고 가장자리에 얇은 테두리를 그린다. 프롬프트의 `main subject centered with space around the edges` 가 이 여백을 위한 것이다.
- 테두리·카드 이름·번호는 화면이 그리므로 그림에 넣지 않는다. 글자처럼 보이는 무늬가 나오면 다시 만든다.

### 만들고 고르기

1. **기준 카드 3장부터** 만든다: `major-01` 마법사(남성 한 명), `major-02` 여사제(여성 한 명), `major-17` 별(배경이 넓은 장면). 아래 '참조' 칸에 '기준'으로 표시했다.
2. 한 번에 **2장씩** 만들어 나은 것을 고른다. 마음에 들지 않으면 같은 프롬프트로 다시 만든다. 프롬프트를 고칠 때는 공통 스타일 문장은 그대로 두고 뒤쪽 장면 문장만 고친다.
3. 기준 카드 중 그림체가 가장 마음에 드는 **한 장을 참조 이미지로** 정한다. 이후 카드는 그 이미지를 참조로 걸고 만든다.
   - 드리미나 이미지 생성 화면의 참조 이미지(레퍼런스) 올리기에서 그 그림을 올리고, 참조할 대상은 **스타일(그림체)** 로 고른다. 인물·얼굴·구도까지 따라 하는 항목을 고르면 모든 카드가 같은 사람·같은 구도가 되므로 피한다.
   - 참조 강도는 중간쯤에서 시작한다. 장면이 프롬프트를 따르지 않고 참조 그림을 닮아 가면 강도를 낮춘다.
   - 메뉴 이름·위치는 드리미나 화면 개편에 따라 다를 수 있다.
4. '참조' 칸이 '선택'인 카드(인물이 없거나 구름에서 나온 손만 있는 카드)는 참조를 걸면 사람이 그려 넣어지는 일이 있다. 그럴 때는 참조를 빼고 만든다.
5. 같은 수트의 코트 카드(페이지·나이트·퀸·킹)는 앞서 만든 같은 수트 카드를 두 번째 참조로 써도 된다(의상 색을 맞추기 쉽다).

### 고를 때 확인할 것

- **개수**: 소품 수가 카드 번호와 같아야 한다(예: 컵 9 는 잔 아홉 개, 펜타클 6 은 공중의 펜타클 여섯 개). 생성 그림은 개수를 자주 틀리므로 하나씩 센다. 틀리면 다시 만들거나 부분 고치기(인페인팅)로 맞춘다.
- **인물**: 인물 수·성별·자세가 프롬프트와 같은지(예: 여사제는 여성, 황제는 흰 수염의 남성, 컵 3 은 여성 셋).
- **금지 요소**: 글자·숫자·서명·로고·테두리, 피·상처, 노출, 한복·수묵 같은 동양풍 의상과 화풍. 동양풍이 섞이면 장면 문장 앞에 `European medieval fantasy` 를 한 번 더 넣는다.
- **손가락·소품 모양**: 손가락 수, 검·잔 모양이 뭉개지지 않았는지.
- **역방향**: 화면은 역방향 카드를 그림만 180° 돌려 보여 준다. 위아래가 뒤집혀도 무엇인지 알아볼 수 있는지 본다.
- **워터마크**: 저장한 파일 구석에 서비스 표시가 들어가 있으면 워터마크 없이 받을 수 있는 방법을 쓰거나 그 부분이 가장자리 밖으로 잘리는지 확인한다.

### 저장

- 폴더: `apps/web/tarot-raw/` (원본은 커밋하지 않는다. 폴더 안 README 만 커밋된다)
- 파일 이름: `<카드ID>.<확장자>` — 아래 각 카드 제목의 ID 그대로. 예: `major-00.png`, `cups-09.jpg`. 확장자는 `png`·`jpg`·`jpeg`·`webp`.
- 변환: 저장소 루트에서 `npm run tarot:convert -w @saju/web -- --dry` 로 목록을 확인한 뒤 `npm run tarot:convert -w @saju/web`. 자세한 내용은 [tarot-raw/README.md](../apps/web/tarot-raw/README.md).
- **78장을 모두 만든 뒤 한꺼번에 변환·커밋한다.** 일부만 바꾸면 한 펼침에 원판과 웹툰 그림이 섞여 보인다.

## 공통 스타일 문장

모든 프롬프트 맨 앞에 붙는다. 아래 카드별 프롬프트에는 이미 들어 있으므로 코드 블록을 통째로 복사하면 된다.

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame.
```

수트마다 끝에 색 문장 하나를 더 붙여 수트끼리 구분되게 했다. 카드별 프롬프트는 공통 문장을 포함해 공백 포함 800자 이내로 맞췄다. 입력 길이 제한에 걸리면 공통 문장의 `cinematic soft lighting, clean line art,` 부분부터 줄인다.

| 수트 | 색 문장 |
|---|---|
| 완드 | `Warm ember-orange and gold accents.` |
| 컵 | `Cool aquamarine and silver-blue water reflections.` |
| 소드 | `Pale silver and icy blue tones, crisp wind.` |
| 펜타클 | `Emerald green and rich gold, lush garden tones.` |

## 카드별 프롬프트

'참조' 칸: **기준** — 참조 없이 먼저 만들어 그림체 기준 후보로 쓴다. **권장** — 정한 기준 그림을 스타일 참조로 건다. **선택** — 인물이 없거나 손만 나오는 카드라 참조 없이 만들어도 된다.

### 메이저 아르카나 22장

#### major-00 · 바보 (The Fool)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. The Fool: a carefree young man in a colorful flowing tunic and a feathered cap stands at the very edge of a cliff, gazing up at the sky, holding a single white rose in one hand and a small bundle tied to a staff over his shoulder; a small white dog leaps playfully at his feet; snowy mountains far below and behind.
```

#### major-01 · 마법사 (The Magician)

참조: 기준

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. The Magician: a young man with dark hair in a white tunic and a red mantle stands behind a stone table, raising a white wand toward the sky with his right hand and pointing to the ground with his left; a golden infinity symbol floats above his head; on the table lie a cup, a sword, a golden pentacle coin and a wooden wand; red roses and white lilies frame the scene.
```

#### major-02 · 여사제 (The High Priestess)

참조: 기준

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. The High Priestess: a serene young woman in flowing blue and white robes, wearing a moon crown with a full orb between two crescents and a small cross on her chest, sits between a black pillar and a white pillar, holding a half-hidden scroll in her lap; a crescent moon lies at her feet; behind her hangs a veil patterned with pomegranates and palm leaves, with moonlit water beyond.
```

#### major-03 · 여황제 (The Empress)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. The Empress: a graceful woman with long golden hair, wearing a crown of twelve small stars and a white gown with pomegranate patterns, reclines on plush cushions holding a golden scepter; beside her rests a heart-shaped shield with the Venus symbol; ripe golden wheat in front of her, a lush forest and a small waterfall behind.
```

#### major-04 · 황제 (The Emperor)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. The Emperor: a stern older man with a long white beard, wearing armor under a red robe and a golden crown, sits on a massive stone throne carved with ram heads, holding an ankh-topped scepter in his right hand and a golden orb in his left; jagged red-orange rocky mountains rise behind him.
```

#### major-05 · 교황 (The Hierophant)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. The Hierophant: a dignified older clergyman in red ceremonial robes and a triple-tiered golden crown sits on a throne between two grey stone pillars, raising his right hand in blessing and holding a triple-cross staff in his left; two tonsured disciples kneel before him, and two crossed keys, one gold and one silver, lie at his feet.
```

#### major-06 · 연인 (The Lovers)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. The Lovers: a large winged angel with flame-like hair appears in the sky above, arms spread in blessing, with radiant light behind; below, a young man and a young woman in simple flowing white robes stand facing each other; behind the man a tree with flame-like leaves, behind the woman a fruit tree with a small serpent coiled around it; a tall mountain rises between them.
```

#### major-07 · 전차 (The Chariot)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. The Chariot: a young warrior prince in shining armor with crescent moon shoulder plates and a star crown stands in a stone chariot under a dark blue canopy embroidered with stars, holding a wand-like scepter; in front of the chariot sit two sphinxes, one black and one white; a walled city and a river in the background.
```

#### major-08 · 힘 (Strength)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Strength: a gentle young woman in a white gown with a garland of flowers in her hair and around her waist, a golden infinity symbol floating above her head, calmly closes the mouth of a large tame lion with her soft hands; the lion looks up at her peacefully; green hills and a distant blue mountain.
```

#### major-09 · 은둔자 (The Hermit)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. The Hermit: an old man with a long white beard in a hooded grey cloak stands alone on a snowy mountain peak, holding up a lantern with a glowing six-pointed golden star inside in his right hand and leaning on a long wooden staff with his left, looking down with quiet wisdom.
```

#### major-10 · 운명의 수레바퀴 (Wheel of Fortune)

참조: 선택

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Wheel of Fortune: a large golden wheel engraved with simple geometric symbols floats among clouds; a blue sphinx holding a sword sits on top, a golden snake slides down the left side and a red jackal-headed figure rises on the right; in the four corners, winged figures of an angel, an eagle, a lion and a bull sit on clouds, each reading an open book.
```

#### major-11 · 정의 (Justice)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Justice: a serene crowned woman in a red robe with a green cloak sits on a stone throne between two grey pillars, holding an upright double-edged sword in her right hand and golden balanced scales in her left; a purple veil hangs behind the throne; calm, direct gaze.
```

#### major-12 · 매달린 사람 (The Hanged Man)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. The Hanged Man: a calm young man hangs upside down by one foot from a living T-shaped tree with green leaves, his other leg bent behind the knee to form a figure four, arms folded behind his back; a golden halo glows around his head and his face is peaceful and serene; blue tunic and red tights; no distress.
```

#### major-13 · 죽음 (Death)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Death: a mysterious knight in black armor with a pale skull-like face half hidden in shadow rides a white horse, carrying a black banner with a large white rose; a bishop in golden robes stands before the horse with hands pressed together, a young woman and a child kneel nearby; far away the sun rises between two towers over a river; solemn and calm, not frightening, no gore.
```

#### major-14 · 절제 (Temperance)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Temperance: a beautiful androgynous angel with large red-gold wings, in a white robe with a small golden triangle inside a square on the chest, stands with one foot in a pool and one foot on the grass, pouring water in a smooth arc from one golden cup into another; yellow irises grow by the water; a path leads to distant mountains where a crown of light rises.
```

#### major-15 · 악마 (The Devil)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. The Devil: a horned demon with large bat wings and goat-like horns crouches on a dark stone pedestal, right hand raised, an inverted pentagram glowing above his head, holding a lowered torch; below, a young man and a young woman in simple dark tunics with tiny horns stand with loose chains around their necks that they could easily lift off; eerie but stylized, not gory.
```

#### major-16 · 탑 (The Tower)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. The Tower: a bolt of lightning strikes the top of a tall grey stone tower on a rocky peak, knocking off a golden crown; flames burst from the windows and golden sparks fall through the dark sky; two figures, a man and a woman, tumble through the air away from the tower; dramatic but not gory, no injuries shown.
```

#### major-17 · 별 (The Star)

참조: 기준

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. The Star: a gentle young woman with long hair in a simple flowing pale blue robe kneels by a clear pool, one foot touching the water, pouring water from two jugs, one into the pool and one onto the land; one large eight-pointed golden star shines above her, surrounded by seven smaller white stars; a small bird perches on a tree behind her; peaceful hills.
```

#### major-18 · 달 (The Moon)

참조: 선택

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. The Moon: a large moon with a serene face inside it glows between two stone towers, golden dew drops falling from it; a winding path runs from a pool between the towers toward distant mountains; a dog and a wolf howl up at the moon, and a crayfish crawls out of the pool onto the shore; no people.
```

#### major-19 · 태양 (The Sun)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. The Sun: a huge radiant golden sun with a gentle smiling face dominates the sky, its rays lighting up the deep navy twilight; below, a cheerful small child wearing a flower wreath and a simple white tunic rides a white horse bareback, holding a large red banner; tall sunflowers bloom over a grey stone wall behind them; warm and joyful.
```

#### major-20 · 심판 (Judgement)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Judgement: a great winged angel emerges from the clouds blowing a long golden trumpet hung with a white banner bearing a red cross; below on the water, a man, a woman and a child in pale robes rise from open wooden caskets with arms spread wide in wonder; more figures rise in the distance; snowy mountains behind.
```

#### major-21 · 세계 (The World)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. The World: a graceful young woman dancer wrapped in a flowing purple sash-like gown floats inside a large oval laurel wreath tied with red ribbons at the top and bottom, holding a short wand in each hand, one leg crossed behind the other; in the four corners, on clouds, appear the heads of an angel, an eagle, a lion and a bull; harmonious and complete.
```

### 완드 14장

#### wands-01 · 완드 에이스 (Ace of Wands)

참조: 선택

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Ace of Wands: a glowing hand emerges from a cloud, firmly gripping a thick wooden wand sprouting fresh green leaves, a few leaves drifting down; below, a winding river and a castle on a distant hill; no other people. Warm ember-orange and gold accents.
```

#### wands-02 · 완드 2 (Two of Wands)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Two of Wands: a nobleman in a red-brown cloak and hat stands on castle battlements, holding a small globe in his right hand and a wooden wand in his left, gazing out over the distant sea and land; a second wooden wand stands fixed against the battlement wall beside him. Warm ember-orange and gold accents.
```

#### wands-03 · 완드 3 (Three of Wands)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Three of Wands: a man in a red and green cloak stands on the edge of a cliff with his back to the viewer, one hand resting on one of three tall wooden wands planted in the ground beside him, looking down at merchant ships sailing on the sea below. Warm ember-orange and gold accents.
```

#### wands-04 · 완드 4 (Four of Wands)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Four of Wands: four tall wooden wands stand in the foreground, linked at the top by a festive garland of flowers and fruit; beyond them two young women raise bouquets of flowers above their heads in celebration, and a castle with a gathering crowd stands behind. Warm ember-orange and gold accents.
```

#### wands-05 · 완드 5 (Five of Wands)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Five of Wands: five young men in different colored tunics each raise a long wooden wand, crossing them in a lively, playful sparring match like a friendly competition; no one is hurt. Warm ember-orange and gold accents.
```

#### wands-06 · 완드 6 (Six of Wands)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Six of Wands: a young man wearing a laurel wreath rides a white horse in triumph, holding a wooden wand topped with a laurel wreath; around him, people on foot raise five more wooden wands and cheer. Warm ember-orange and gold accents.
```

#### wands-07 · 완드 7 (Seven of Wands)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Seven of Wands: a determined young man stands on top of a high hill, holding one wooden wand across his body to defend himself against six wooden wands rising toward him from below the hill; the people holding them are not visible. Warm ember-orange and gold accents.
```

#### wands-08 · 완드 8 (Eight of Wands)

참조: 선택

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Eight of Wands: eight long wooden wands with fresh leaves fly in parallel diagonally across the sky, descending toward the ground; below, a river winds past green hills and a small house; no people. Warm ember-orange and gold accents.
```

#### wands-09 · 완드 9 (Nine of Wands)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Nine of Wands: a tired but alert man with a clean white bandage around his head leans on a wooden wand, glancing sideways warily; behind him eight wooden wands stand upright in a row like a fence. Warm ember-orange and gold accents.
```

#### wands-10 · 완드 10 (Ten of Wands)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Ten of Wands: a man bends forward under the weight of ten wooden wands bundled in his arms, his face partly hidden behind them, walking toward a small village with a house in the distance. Warm ember-orange and gold accents.
```

#### wands-11 · 완드 페이지 (Page of Wands)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Page of Wands: a curious youth in a feathered cap and a tunic patterned with salamanders stands in a desert with distant pyramid-like hills, holding a tall wooden wand upright and gazing at its sprouting tip. Warm ember-orange and gold accents.
```

#### wands-12 · 완드 나이트 (Knight of Wands)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Knight of Wands: a young knight in armor with a yellow tunic patterned with salamanders and flame-like plumes on his helmet sits on a rearing horse, holding a wooden wand, ready to charge across the desert; pyramid-like hills behind. Warm ember-orange and gold accents.
```

#### wands-13 · 완드 퀸 (Queen of Wands)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Queen of Wands: a confident woman with a golden crown sits on a throne carved with lions and sunflowers, holding a wooden wand in her right hand and a sunflower in her left; a black cat sits at her feet; desert hills behind. Warm ember-orange and gold accents.
```

#### wands-14 · 완드 킹 (King of Wands)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. King of Wands: a regal bearded man with a golden crown and a red-orange robe sits on a throne carved with lions and salamanders, holding a sprouting wooden wand; a small salamander rests at his feet. Warm ember-orange and gold accents.
```

### 컵 14장

#### cups-01 · 컵 에이스 (Ace of Cups)

참조: 선택

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Ace of Cups: a glowing hand emerges from a cloud, holding a golden chalice overflowing with five streams of water; a white dove descends toward the cup carrying a small round wafer; below, a calm pond with lotus flowers and falling droplets; no other people. Cool aquamarine and silver-blue water reflections.
```

#### cups-02 · 컵 2 (Two of Cups)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Two of Cups: a young man and a young woman face each other, each holding out a golden cup toward the other as in a pledge; above them floats a staff with two entwined snakes topped by a winged lion head; a small house on a hill behind. Cool aquamarine and silver-blue water reflections.
```

#### cups-03 · 컵 3 (Three of Cups)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Three of Cups: three young women in flowing gowns dance in a circle in a garden full of flowers, fruit and pumpkins, each raising a golden cup high in a toast, smiling joyfully. Cool aquamarine and silver-blue water reflections.
```

#### cups-04 · 컵 4 (Four of Cups)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Four of Cups: a young man sits under a tree with arms crossed, looking down thoughtfully at three golden cups lined up on the grass in front of him; a hand emerges from a cloud beside him, offering a fourth cup he has not noticed. Cool aquamarine and silver-blue water reflections.
```

#### cups-05 · 컵 5 (Five of Cups)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Five of Cups: a figure in a long black cloak stands with head bowed, looking down at three spilled cups lying on the ground; behind the figure two cups still stand upright; a river flows beyond, crossed by a stone bridge leading to a small castle. Cool aquamarine and silver-blue water reflections.
```

#### cups-06 · 컵 6 (Six of Cups)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Six of Cups: in the garden of an old village, a young boy hands a cup filled with white flowers to a younger girl; five more cups filled with white flowers stand around them; old houses in the background; nostalgic and warm. Cool aquamarine and silver-blue water reflections.
```

#### cups-07 · 컵 7 (Seven of Cups)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Seven of Cups: a person seen from behind in silhouette stands before seven golden cups floating on clouds; the cups hold visions: a castle, jewels, a laurel wreath, a small dragon, a snake, a veiled glowing figure and a human head; dreamy and mysterious. Cool aquamarine and silver-blue water reflections.
```

#### cups-08 · 컵 8 (Eight of Cups)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Eight of Cups: eight golden cups stacked neatly in the foreground; a cloaked person with a walking staff walks away from them toward rocky mountains under the moon; a quiet river below; reflective mood. Cool aquamarine and silver-blue water reflections.
```

#### cups-09 · 컵 9 (Nine of Cups)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Nine of Cups: a content, well-dressed young man with a red hat sits on a wooden bench with arms crossed and a satisfied smile; behind him nine golden cups are arranged in an arc on a curved shelf covered with a blue cloth. Cool aquamarine and silver-blue water reflections.
```

#### cups-10 · 컵 10 (Ten of Cups)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Ten of Cups: ten golden cups form a rainbow arc across the sky; below, a young couple stands with arms around each other, raising their free arms toward the rainbow, while two children dance hand in hand beside them; a cozy house by a river. Cool aquamarine and silver-blue water reflections.
```

#### cups-11 · 컵 페이지 (Page of Cups)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Page of Cups: a gentle youth in a blue tunic patterned with flowers and a blue cap with a long scarf stands by the seashore, holding a golden cup and looking with curiosity at a small fish peeking out of it; waves behind. Cool aquamarine and silver-blue water reflections.
```

#### cups-12 · 컵 나이트 (Knight of Cups)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Knight of Cups: a calm, handsome knight in silver armor with a winged helmet rides a white horse walking slowly forward, holding a golden cup out in front of him; a gentle stream flows in the foreground; green hills. Cool aquamarine and silver-blue water reflections.
```

#### cups-13 · 컵 퀸 (Queen of Cups)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Queen of Cups: a gentle crowned queen sits on a throne carved with small sea cherubs at the seashore, holding an ornate lidded golden cup with angel-shaped handles in both hands and gazing into it deeply; pebbles and small waves at her feet. Cool aquamarine and silver-blue water reflections.
```

#### cups-14 · 컵 킹 (King of Cups)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. King of Cups: a calm bearded king with a crown sits on a stone throne floating on a rough sea, holding a golden cup in his right hand and a short scepter in his left, a small fish amulet on his chest; behind him a sailing ship and a leaping fish. Cool aquamarine and silver-blue water reflections.
```

### 소드 14장

#### swords-01 · 소드 에이스 (Ace of Swords)

참조: 선택

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Ace of Swords: a glowing hand emerges from a cloud, holding a straight double-edged sword pointing up; the tip passes through a golden crown, from which an olive branch and a palm branch hang down on either side; golden sparks fall; jagged mountains below; no other people. Pale silver and icy blue tones, crisp wind.
```

#### swords-02 · 소드 2 (Two of Swords)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Two of Swords: a young woman in a white robe with a blindfold sits on a stone bench, holding two long swords crossed over her chest; behind her a calm sea with rocky islets and a crescent moon in the sky. Pale silver and icy blue tones, crisp wind.
```

#### swords-03 · 소드 3 (Three of Swords)

참조: 선택

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Three of Swords: a large, glossy, stylized red heart symbol floats in the air, pierced by three swords; heavy rain clouds and slanting rain fall behind it; no people, no blood, emblem-like and symbolic. Pale silver and icy blue tones, crisp wind.
```

#### swords-04 · 소드 4 (Four of Swords)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Four of Swords: inside a quiet chapel, a stone effigy of a knight lies on top of a tomb with hands together in prayer; above, a stained glass window; three swords hang on the wall pointing down, and one sword lies horizontally along the side of the tomb; peaceful and still. Pale silver and icy blue tones, crisp wind.
```

#### swords-05 · 소드 5 (Five of Swords)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Five of Swords: on a windy shore, a smug young man holds three swords and looks back over his shoulder with a smile; two swords lie on the ground; two other people walk away toward the sea with heads bowed; jagged clouds; no injuries. Pale silver and icy blue tones, crisp wind.
```

#### swords-06 · 소드 6 (Six of Swords)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Six of Swords: a ferryman pushes a small boat with a long pole across the water; in the boat sit a cloaked woman and a child, and six swords stand upright in the bow; the water near them is rippled while the far side ahead is calm. Pale silver and icy blue tones, crisp wind.
```

#### swords-07 · 소드 7 (Seven of Swords)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Seven of Swords: a sly young man tiptoes away from a military camp with colorful tents, carrying five swords in his arms and glancing back over his shoulder; two swords remain stuck upright in the ground behind him; sneaky, light-hearted mood. Pale silver and icy blue tones, crisp wind.
```

#### swords-08 · 소드 8 (Eight of Swords)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Eight of Swords: a young woman in a red gown, blindfolded and loosely wrapped with cloth bands, stands on wet ground among eight swords stuck in the ground around her; a castle on a distant cliff; she is unhurt and the bindings are loose. Pale silver and icy blue tones, crisp wind.
```

#### swords-09 · 소드 9 (Nine of Swords)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Nine of Swords: in a dark room, a person sits up in bed with face buried in both hands; nine swords hang horizontally in a row on the dark wall behind; the quilt is patterned with roses and simple astrological symbols; quiet and somber, no blood. Pale silver and icy blue tones, crisp wind.
```

#### swords-10 · 소드 10 (Ten of Swords)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Ten of Swords: a person lies face down on the ground under a red cloak, with ten swords standing upright from the cloak along the back; completely bloodless, symbolic and calm; the sky above is dark, but a golden dawn glows over the calm sea on the horizon. Pale silver and icy blue tones, crisp wind.
```

#### swords-11 · 소드 페이지 (Page of Swords)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Page of Swords: an alert youth stands on a windy hilltop, holding a sword upright with both hands and looking around watchfully; hair and clothes blow in the wind, clouds swirl and birds scatter across the sky. Pale silver and icy blue tones, crisp wind.
```

#### swords-12 · 소드 나이트 (Knight of Swords)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Knight of Swords: a knight in silver armor rides a white horse charging forward at full gallop, raising a sword high and cutting through a strong wind; trees bend in the wind and clouds streak across the sky. Pale silver and icy blue tones, crisp wind.
```

#### swords-13 · 소드 퀸 (Queen of Swords)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Queen of Swords: a dignified queen with a crown of butterflies sits in side profile on a throne carved with butterflies, holding a sword upright in her right hand and extending her open left hand forward; clouds below and a single bird high in the sky. Pale silver and icy blue tones, crisp wind.
```

#### swords-14 · 소드 킹 (King of Swords)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. King of Swords: a dignified crowned king sits facing directly forward on a throne carved with butterflies and crescent moons, holding a sword upright in his right hand, tilted slightly; stern, fair gaze; clouds and tall cypress trees behind. Pale silver and icy blue tones, crisp wind.
```

### 펜타클 14장

#### pentacles-01 · 펜타클 에이스 (Ace of Pentacles)

참조: 선택

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Ace of Pentacles: a glowing hand emerges from a cloud, holding up a large golden coin engraved with a five-pointed star; below, a garden of white lilies and an arch of hedges and flowers that opens onto a path to distant mountains; no other people. Emerald green and rich gold, lush garden tones.
```

#### pentacles-02 · 펜타클 2 (Two of Pentacles)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Two of Pentacles: a playful young man in a tall hat dances while juggling two golden pentacle coins linked by a green ribbon looped in the shape of an infinity symbol; behind him two ships ride high rolling waves. Emerald green and rich gold, lush garden tones.
```

#### pentacles-03 · 펜타클 3 (Three of Pentacles)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Three of Pentacles: inside a cathedral, a young stonemason stands on a bench carving a stone arch decorated with three golden pentacles; below, a monk and a hooded person holding architectural plans discuss the work with him. Emerald green and rich gold, lush garden tones.
```

#### pentacles-04 · 펜타클 4 (Four of Pentacles)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Four of Pentacles: a crowned man sits on a stone block, tightly hugging one golden pentacle to his chest, another resting on top of his crown and two more under his feet; a city skyline behind him. Emerald green and rich gold, lush garden tones.
```

#### pentacles-05 · 펜타클 5 (Five of Pentacles)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Five of Pentacles: on a snowy night street, a man on crutches and a woman wrapped in a shawl walk through the falling snow; above them glows a lit stained glass church window decorated with five golden pentacles. Emerald green and rich gold, lush garden tones.
```

#### pentacles-06 · 펜타클 6 (Six of Pentacles)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Six of Pentacles: a wealthy merchant in a red cloak holds a balanced scale in his left hand and gives coins with his right hand to one of two people kneeling before him; six golden pentacles float above. Emerald green and rich gold, lush garden tones.
```

#### pentacles-07 · 펜타클 7 (Seven of Pentacles)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Seven of Pentacles: a young farmer leans on his hoe, gazing quietly at a green bush on which seven golden pentacles grow like fruit, reflecting on his work. Emerald green and rich gold, lush garden tones.
```

#### pentacles-08 · 펜타클 8 (Eight of Pentacles)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Eight of Pentacles: a young craftsman sits at a wooden workbench, concentrating on carving a golden pentacle with a hammer and chisel; six finished golden pentacles hang in a column on a wooden post beside him and one more lies at his feet; a distant town. Emerald green and rich gold, lush garden tones.
```

#### pentacles-09 · 펜타클 9 (Nine of Pentacles)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Nine of Pentacles: an elegant woman in a flowing gown embroidered with flowers stands in a lush vineyard garden; nine golden pentacles grow among the grapevines; a small hooded falcon perches on her gloved left hand; a manor house in the distance. Emerald green and rich gold, lush garden tones.
```

#### pentacles-10 · 펜타클 10 (Ten of Pentacles)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Ten of Pentacles: under a stone archway, an old man with a white beard in a richly embroidered cloak sits petting two white dogs; nearby a young couple talks and a small child peeks at the dogs; ten golden pentacles are arranged across the scene; a castle town behind. Emerald green and rich gold, lush garden tones.
```

#### pentacles-11 · 펜타클 페이지 (Page of Pentacles)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Page of Pentacles: a young man stands in a flowering meadow, holding a golden pentacle up with both hands and gazing at it intently; freshly plowed fields, a small grove and a distant mountain behind. Emerald green and rich gold, lush garden tones.
```

#### pentacles-12 · 펜타클 나이트 (Knight of Pentacles)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Knight of Pentacles: a steady knight in dark armor with oak leaves on his helmet sits still on a heavy black horse, holding a golden pentacle in his hand and looking down at freshly plowed fields. Emerald green and rich gold, lush garden tones.
```

#### pentacles-13 · 펜타클 퀸 (Queen of Pentacles)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. Queen of Pentacles: a warm, gentle queen sits on a stone throne carved with fruit and goat heads in a garden overgrown with roses and fruit trees, cradling a golden pentacle on her lap; a small rabbit sits at her feet. Emerald green and rich gold, lush garden tones.
```

#### pentacles-14 · 펜타클 킹 (King of Pentacles)

참조: 권장

```text
Korean webtoon (manhwa) illustration, beautiful slender characters with refined faces, European fantasy tarot costumes and props, deep midnight navy night sky with soft moonlight and small golden stars, gold accents, cinematic soft lighting, clean line art, vertical tarot card composition, main subject centered with space around the edges, no text, no letters, no numbers, no border, no frame. King of Pentacles: a prosperous bearded king in a robe embroidered with grapevines sits on a throne carved with bull heads, holding a golden scepter in his right hand and a golden pentacle in his left; a castle behind him and grapevines all around. Emerald green and rich gold, lush garden tones.
```
