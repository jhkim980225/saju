---
name: daldal-feature
description: 달달사주에 새 기능·화면·API 를 추가하거나 기존 기능을 크게 바꿀 때 따르는 구조(shared zod 계약 → API 모듈 routes/service → 서비스 조립 → 웹 화면·ko.json → 테스트 → 문서)와 규칙(유료 범위 서버 판정, atomic 동시성, 외부 키 없이 목업 동작, 개인정보 로그 금지). "기능 추가", "새 화면", "API 만들어", "엔드포인트 추가", "테이블 추가", "~하게 바꿔 줘" 같은 구현 요청이면 이 스킬을 먼저 읽는다.
---

# 기능 추가·변경

## 서비스 원칙(구현 전에 확인)

- **결과를 먼저 보여 주고 가입은 나중에 받는다.** 게스트도 핵심 결과까지 갈 수 있어야 한다. 게스트가 만든 데이터는 로그인 때 병합 대상인지 확인한다(`docs/features/auth.md` 게스트 병합).
- **본문은 규칙 기반, AI 는 문장 다듬기와 상담에만.** AI 가 실패해도 규칙 기반 결과로 끝나야 한다.
- **외부 키가 없어도 전체 흐름이 동작한다.** 키가 없으면 목업·규칙 기반·`NOT_CONFIGURED` 로 처리하고, 켜짐 여부는 `apps/api/src/config/env.ts` 의 `features` 로 판정한다. 테스트는 외부 키를 요구하지 않는다.
- **유료 범위는 서버에서 잘라 응답한다.** 클라이언트에서 가리는 방식은 쓰지 않는다. 관리자 계정(`isPremium`/`isAdmin`)은 유료 콘텐츠 전체를 열고 질문권을 차감하지 않는다.
- 단순함을 우선한다. 일회성 상품만 있고 구독·크레딧은 없다.

## 구현 순서

1. **계약(`packages/shared/src/<도메인>.ts`).** 요청은 zod 스키마, 응답은 DTO 타입. 웹과 API 가 같이 쓴다. 도메인별 파일에 정의하고 `index.ts` 에서 다시 내보낸다. 문구가 있는 새 파일을 만들면 `apps/api/test/plain-tone.test.ts` 의 '웹 화면 문구' 목록에도 더한다.
2. **API 모듈(`apps/api/src/modules/<도메인>/`).**
   - `routes.ts`: HTTP 만. 요청 검증은 `parse(schema, body)`(`lib/validate.ts`). 인증은 라우트 함수가 받는 `RouteKit` 의 `authenticate`(로그인 필수, 예: `app.use('*', authenticate)`) 또는 `optionalAuth`(게스트 허용).
   - `service.ts`: 규칙. `create<이름>Service(db, …)` 형태로 만들고 `apps/api/src/services.ts` 에서 조립, `apps/api/src/app.ts` 에서 `api.route('/<경로>', …)` 로 붙인다.
   - 오류는 `lib/errors.ts` 의 `badRequest`·`notFound`·`conflict`·`paymentRequired`·`notConfigured` 등. 화면에 보이는 메시지는 '~요' 체.
   - ID 는 `newId()`(UUIDv7), 금액은 원 단위 정수, 시각은 epoch ms.
3. **동시에 실행될 수 있는 쓰기**(지급·차감·구매 한도·1회권·출석 등)는 `apps/api/src/db/atomic.ts` 의 `atomic(db, u => …)` 로 쓴다. 판단의 전제는 `u.expect(sql…)`, 쓰기는 `u.write(query)`. 누적 갱신은 `credits = credits + ?` 처럼 SQL 로 한다. D1 batch 안에서는 인자가 있는 원시 `sql` 을 실행할 수 없으므로 쿼리 빌더를 쓴다(`docs/architecture.md` §5.1).
4. **스키마 변경**은 `apps/api/src/db/schema.ts` 를 고치고 `npm run db:generate -w @saju/api` 로 마이그레이션을 만든 뒤 SQL 을 읽어 확인한다. 개인정보가 담기는 테이블이면 탈퇴 때 지우는지(`deleteAccount`)와 보관 기간 정리(`ops` 의 `cleanup`)를 함께 정한다.
5. **웹(`apps/web/src`).**
   - API 호출은 `lib/api.ts` 에 함수를 추가하고 TanStack Query 로 부른다.
   - 화면 문구는 모두 `i18n/ko.json` 에. 문체는 `daldal-content-writing` 스킬.
   - 새 경로는 `App.tsx` 라우트에 lazy 로 넣는다. 구체 경로(`/reports/sample`)는 매개변수 경로(`/reports/:id`)보다 앞에 둔다.
   - 서비스 화면은 PC 에서도 가운데 480px 모바일 틀이다. 키보드 Tab 순서와 접근성 이름(aria-label)을 확인한다.
   - 화면 위쪽 뒤로가기 버튼은 `navigate(-1)` 을 직접 쓰지 않고 `hooks/useGoBack.ts` 의 `useGoBack(돌아갈 화면)` 을 쓴다. 링크나 검색으로 바로 들어온 화면에는 앱 안 이동 기록이 없어서 `navigate(-1)` 이 아무 일도 하지 않는다.
   - 검색에 노출할 화면이면 사전 렌더링·sitemap·noindex 설정을 `docs/features/seo.md` 기준으로 정한다. 토스 빌드에서 막을 경로면 `TOSS_EXCLUDED_PATHS` 에 넣는다.
6. **테스트.**
   - API: `apps/api/test/*.test.ts` (libSQL 인메모리, `TEST_D1=1` 이면 실제 D1). 동시성이 있으면 동시 요청 테스트를 넣는다.
   - 웹: `apps/web/src/**/__tests__/*.test.tsx`.
   - E2E: `e2e/<기능>.spec.ts`. 결제는 mock, AI 키 없음(규칙 기반)으로 돈다.
7. **문서.** `docs/features/<도메인>.md` 를 고치고(새 도메인이면 만들고 CLAUDE.md 인덱스에 추가), API 를 바꿨으면 `docs/API.md`, 구조가 바뀌었으면 `docs/architecture.md`, 운영자 결정이 들어갔으면 `docs/decisions/YYYY-MM-<주제>.md`.
8. **마무리.** `daldal-release` 로 검사·커밋·배포하고, 화면이 바뀌었으면 `daldal-screens-sync` 로 디자인 아티팩트를 갱신한다. 상품·가격이 걸리면 `daldal-product-change` 를 먼저 본다.

## 보안·개인정보

- 공개 저장소다. 비밀 키·웹훅 주소·사업자 정보를 코드와 문서에 쓰지 않는다. `VITE_*` 는 번들에 그대로 들어가는 공개 값이다.
- 로그와 운영 알림(`ops`)에 이메일·이름·생년월일·질문 내용을 남기지 않는다.
- 사용자 입력을 받는 경로는 요청 수 제한(`wrangler.jsonc` 의 rate limit 바인딩)이 필요한지 본다. 같은 요청이 두 번 들어와도 한 번만 처리돼야 하는 경로(AI 차감 등)는 요청 ID 선점(멱등성, `docs/features/ops.md`)을 쓴다.
