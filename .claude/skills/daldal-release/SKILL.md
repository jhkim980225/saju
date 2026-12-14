---
name: daldal-release
description: 달달사주 변경을 검사하고 커밋·푸시·운영 D1 마이그레이션·Cloudflare 배포·운영 확인까지 끝내는 절차. 코드나 문서를 고친 뒤 마무리할 때, 또는 "배포해", "올려 줘", "커밋하고 푸시", "운영에 반영", "마이그레이션 적용" 같은 요청이면 이 스킬을 쓴다. 개발 기간에는 검사가 통과하면 묻지 않고 배포까지 하는 것이 운영자 결정이므로, 기능 수정을 끝냈다면 따로 요청이 없어도 이 스킬로 마무리한다.
---

# 검사·커밋·배포

운영자 결정(2026-12): 개발 기간에는 수정과 검사가 통과하면 묻지 않고 커밋·푸시·배포·운영 마이그레이션까지 한다. 대신 검사를 건너뛰거나 실패를 숨기지 않는다. 실패하면 고치고, 고칠 수 없으면 배포하지 않고 보고한다.

## 1. 검사

변경 범위에 맞춰 돌린다. 기본은 아래 셋이다.

```bash
npm run typecheck
npm test                       # 엔진·API(libSQL 인메모리)·웹
```

추가로 돌릴 것:

| 바뀐 것 | 더 돌릴 검사 |
|---|---|
| 화면 흐름·버튼·문구(ko.json)·라우트 | 관련 E2E: `npx playwright test e2e/<파일>.spec.ts` (mobile-chromium·desktop-chromium 두 프로젝트). 결제·상점·결과 화면처럼 넓게 걸리면 전체 `npx playwright test`(약 5분) |
| DB 쓰기·동시성(`atomic`)·스키마 | `TEST_D1=1 npm test -w @saju/api` (실제 D1, CI 도 두 방식으로 돈다) |
| 풀이·안내 문자열 | `apps/api/test/plain-tone.test.ts` 가 `npm test` 에 포함된다. 실패하면 문체를 고친다 |
| 문서만 | 테스트는 생략 가능. 다만 `docs/` 링크 경로가 실제로 있는지 확인한다 |

E2E 는 자체 포트(API 4100, Web 5180)를 쓰므로 개발 서버(4000·5173)를 건드리지 않는다. 개발 서버를 재시작하지 않는다.

## 2. 마이그레이션 확인

`apps/api/src/db/schema.ts` 를 바꿨다면:

1. `npm run db:generate -w @saju/api` 로 `apps/api/drizzle/NNNN_*.sql` 을 만든다.
2. 생성된 SQL 을 읽는다. 식 유니크 인덱스 `reports_target_uq` 는 손으로 확인한다.
3. **배포 전에** 운영에 적용한다: `npm run db:migrate:remote -w @saju/api`. 새 코드가 없는 열을 읽으면 운영이 바로 500 을 내기 때문이다.

## 3. 커밋·푸시

- 커밋 메시지는 한국어 한 줄로 "무엇을 했는지 + 이유"를 쓴다. 저장소 기록이 `… 를 바꿈 — <이유>` 형식이다.
  - 예: `상점 '인기' 배지를 없애고 결제 시트가 누른 상품을 먼저 고르게 함 — 990원을 눌렀는데 9,900원이 골라져 있었음`
- 세션이 알려 주는 Co-Authored-By 등 attribution 줄을 메시지 끝에 붙인다.
- 비밀 파일(`.env`, `apps/web/.env`, `.claude/settings.local.json`)이 스테이징되지 않았는지 `git status` 로 본다. 공개 저장소다.
- `git push` 는 현재 브랜치(feat/cloudflare)로 한다. 강제 푸시하지 않는다.

## 4. 배포

```bash
PUBLIC_WEB_URL=https://daldalsaju.com npm run deploy
```

웹 빌드(사전 렌더링 포함) 뒤 Worker `dalbit-saju` 를 올린다. 출력의 `Current Version ID` 를 보고에 적는다. 문서만 바뀌었으면 배포는 생략해도 된다.

설정 변경은 방식이 다르다:
- 비밀 값: `npx wrangler secret put <이름>` (apps/api 에서). 값은 파일이나 파이프로 넣고 화면에 출력하지 않는다. 따로 배포하지 않아도 반영된다.
- vars·요청 수 제한·Cron: `apps/api/wrangler.jsonc` 를 고치고 배포한다.

## 5. 운영 확인

배포한 기능을 운영에서 한 번 직접 확인한다.
- API: `curl -s https://daldalsaju.com/api/v1/<경로>` 로 바뀐 응답을 본다(로그인이 필요 없는 경로).
- 화면: 바뀐 화면을 Playwright 로 찍어 본다. 화면을 바꿨다면 이 사진을 그대로 `daldal-screens-sync` 스킬에 넘겨 디자인 아티팩트를 갱신한다.
- 오류가 의심되면 `cd apps/api && npx wrangler tail dalbit-saju`.

## 6. 보고

검사 결과(통과 수, 건너뛴 검사와 이유), 커밋 해시, 배포 Version ID, 운영 확인 결과, 운영자가 직접 할 일(그로블 설정, 스토어 심사 등)을 적는다. 실패한 검사가 있으면 출력과 함께 그대로 적는다.

## 하지 않는 것

- 그로블 판매자 화면의 기존 상품·정산·쿠폰 설정 변경.
- 운영 DB 데이터를 직접 고치는 SQL 실행(마이그레이션 적용과 읽기 전용 조회는 된다).
- 로그·보고에 이메일·이름·생년월일·질문 내용·비밀 값 출력.
