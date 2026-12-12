# 타로 카드 앞면 원본을 두는 곳(이 README 만 커밋한다)

드리미나에서 만든 웹툰 덱 원본을 여기에 넣고 변환하면 `apps/web/public/tarot/cards/<카드ID>.webp` 가 덮어써진다. 프롬프트는 [docs/TAROT_PROMPTS.md](../../../docs/TAROT_PROMPTS.md), 운영 원칙은 [docs/TAROT_ART.md](../../../docs/TAROT_ART.md).

## 파일 이름

`<카드ID>.<확장자>` — 확장자는 `png`·`jpg`·`jpeg`·`webp` 중 하나, 모두 소문자.

| 묶음 | 카드 ID | 비고 |
|---|---|---|
| 메이저 22장 | `major-00` ~ `major-21` | 웨이트 순서: 08 힘, 11 정의 |
| 완드 14장 | `wands-01` ~ `wands-14` | 01 에이스 · 11 페이지 · 12 나이트 · 13 퀸 · 14 킹 |
| 컵 14장 | `cups-01` ~ `cups-14` | 같음 |
| 소드 14장 | `swords-01` ~ `swords-14` | 같음 |
| 펜타클 14장 | `pentacles-01` ~ `pentacles-14` | 같음 |

예: `major-00.png`, `cups-09.jpg`, `pentacles-14.webp`. 두 자리 번호(`major-0` 이 아니라 `major-00`)를 지킨다. 같은 카드에 확장자가 다른 파일이 둘 있으면 `png` → `jpg` → `jpeg` → `webp` 순으로 하나만 쓴다.

## 변환

저장소 루트에서:

```bash
npm run tarot:convert -w @saju/web -- --dry      # 쓰지 않고 변환할 카드·건너뛸 카드·이름이 틀린 파일만 본다
npm run tarot:convert -w @saju/web               # 484×836(11:19) webp 품질 76 으로 덮어쓴다
npm run tarot:convert -w @saju/web -- --top=0.5  # 세로로 남는 부분을 위아래 똑같이 자른다(기본 0.4: 위를 조금 더 남김)
```

- 9:16 원본은 위아래가 약 3% 잘린다. 인물·핵심 소품은 가운데 80% 안에 두면 잘리지 않는다.
- 원본이 있는 카드만 바꾸고 없는 카드는 건너뛴다. 78장을 다 채우기 전에는 변환 결과를 커밋하지 않는다(원판과 섞이지 않게 한꺼번에 교체).
- 시험 삼아 변환했으면 `git checkout -- apps/web/public/tarot/cards/` 로 되돌린다.
