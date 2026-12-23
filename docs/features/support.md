# 문의하기

> 기준일: 2026-12-23. `feat/cloudflare` 작업 트리의 코드를 기준으로 적었다.

## 목적

이메일(`SUPPORT_EMAIL`)뿐이던 문의 수단에, 서비스 안에서 문의를 남기고 같은 화면에서 답변을 받는 길을 더한다. 경쟁 서비스의 '문의하기' 화면 구성(유형 목록 → 내 문의 내역 → 상세)만 참고했고 문구·배색은 따로 썼다. 운영자는 관리자 화면(`/admin/inquiries`)에서 문의를 보고 답한다.

| 기능 | 운영 상태 |
|---|---|
| 문의 남기기·내 문의 내역·답변 보기(웹·앱) | 운영 중(2026-12-14 운영 D1 마이그레이션 목록에서 `0013_inquiries` 적용 확인) |
| 관리자 문의 목록·답변·상태 변경 | 코드 완료 |
| 새 문의 운영 알림(유형만) | 코드 완료(`OPS_ALERT_WEBHOOK_URL` 이 있으면 Discord 로 간다) |
| 답변 안내 메일 | 운영 중(2026-12-13 메일 발송을 켰다. 연락받을 이메일을 적은 문의만) |
| 토스 미니앱 | 다루지 않음(설정 화면의 고객센터 묶음을 토스에서는 숨긴다) |

## 사용자 흐름

1. **들어오는 곳**: 머리말 오른쪽 버튼 묶음의 ? 버튼(`components/HeaderActions.tsx`, 첫 화면과 하단 탭 첫 화면들), ☰ 마이페이지 패널 메뉴의 '문의하기'(`components/MyDrawer.tsx`), 설정(`/my/settings`)의 '고객센터 > 문의하기'. 화면은 설정·결제 내역처럼 하단 탭 안에 있다.
2. **`/support`**: 제목 '문의하기' 아래 "문의 유형을 골라 주세요"와 유형 세 가지(아이콘 + 이름 + 한 줄 설명 + 화살표).
   - 오류 문의(`error`): 화면이 열리지 않거나 결과가 이상하게 나올 때
   - 의견 보내기(`feedback`): 불편한 점이나 있었으면 하는 기능
   - 환불 요청(`refund`): 결제한 상품의 환불 요청이나 환불 기준 문의
   - 그 아래 '내 문의 내역'(유형·날짜·본문 앞부분·상태). 없으면 "아직 남긴 문의가 없어요". 맨 아래에 이메일 문의처(서버 `SUPPORT_EMAIL` → `VITE_BIZ_EMAIL`, 둘 다 없으면 숨김, [legal.md](legal.md) 「문의처」와 같은 규칙).
   - 세션이 없으면 화면을 여는 것만으로 게스트를 만들지 않는다. 내역은 비어 있는 것으로 보인다.
3. **`/support/write?type=`**: 유형별 안내 한 줄, 문의 내용(5~2,000자, 글자 수 표시), 답변 알림을 받을 이메일(선택, 회원은 계정 이메일을 미리 채운다), 개인정보 안내(처리에만 쓰고 처리를 마친 날부터 3년 보관, 탈퇴하면 바로 삭제, 주민등록번호·카드 번호는 적지 말 것), '문의 남기기'.
   - 환불 요청: 결제 내역(`/my/payments`)과 환불 규정(`/legal/refund`) 링크, "열어 보지 않은 상품(구매 7일 안)·쓰지 않은 질문권·두 번 결제한 상품은 결제 내역의 '환불 요청'으로 바로 요청할 수 있다"는 안내. 회원이면 결제 완료·환불된 주문 중에서 '관련 결제(선택)'를 고를 수 있다. 게스트는 결제할 수 없어서 고르는 칸이 없다.
   - 남길 때 세션이 없으면 `ensureSession()` 으로 게스트 세션을 만든 뒤 보낸다(결과 먼저, 가입은 나중에). 남기면 상세로 간다.
4. **`/support/:id`**: 남긴 문의(유형·날짜·상태·본문·관련 결제)와 답변(답변 시각·본문). 답변이 없으면 "답변을 준비하고 있어요…". 세션이 없거나 남의 문의면 "문의를 찾을 수 없어요".
5. **게스트 안내**: 회원이 아니면 내역·작성·상세 화면에 "로그인하지 않은 상태로 남긴 문의와 답변은 이 기기에서만 볼 수 있어요. 로그인하면 이 기기에서 남긴 문의가 계정으로 옮겨져서 다른 기기에서도 볼 수 있어요." 와 로그인 링크(`/login?next=/support`)를 보인다.
6. **관리자(`/admin/inquiries`)**: 사이드바 '문의'. 유형(전체·오류 문의·의견 보내기·환불 요청)과 상태(전체·답변 대기·답변 완료·처리 완료) 칩, 회원 ID·이메일 검색, 50건씩. 제목 옆에 필터와 관계없는 답변 대기 건수. 한 줄: 받은 시각, 유형, 상태, 본문 앞부분(관련 주문이 있으면 '주문 있음'), 회원(이메일, 게스트면 '게스트 + ID 앞부분', 누르면 회원 상세), 답변 시각.
   - 상세(`/admin/inquiries/:id`): 본문 전체, 답변 칸(4,000자), 상태 칩, '저장'. 오른쪽(넓은 화면)에 문의 ID·시각·회원·연락받을 이메일(mailto)과 관련 주문 한 줄(주문 상태·환불 요청 표시). 환불은 기존처럼 주문 화면·그로블에서 한다.

## 관련 파일

| 구분 | 경로 |
|---|---|
| API | `apps/api/src/modules/support/service.ts`(`create`, `listMine`, `getMine`, `adminList`, `adminDetail`, `adminUpdate`, `previewOf`, `buildInquiryAnsweredMail`), `apps/api/src/modules/support/routes.ts`, 조립 `apps/api/src/services.ts`, 요청 수 제한 `apps/api/src/lib/http.ts`(`supportLimit`)·`apps/api/src/app.ts` |
| 관련 주문 한 줄 | `apps/api/src/modules/admin/service.ts`(`orderById`) |
| 알림·정리 | `apps/api/src/modules/ops/service.ts`(`inquiry`, `cleanup`), `apps/api/src/modules/ops/retention.ts`(`cleanupOldRecords`, `INQUIRY_RETENTION_MS`) |
| 병합·탈퇴 | `apps/api/src/modules/users/service.ts`(`mergeGuestInto`, `deleteAccount`) |
| 스키마 | `apps/api/src/db/schema.ts`(`inquiries`), `apps/api/drizzle/0013_inquiries.sql` |
| 계약 | `packages/shared/src/support.ts`(`INQUIRY_TYPES`, `INQUIRY_STATUSES`, `inquiryCreateSchema`, `adminInquiryListQuery`, `adminInquiryUpdateSchema`, DTO) |
| 웹 | `apps/web/src/pages/SupportPage.tsx`(`SupportPage`, `SupportWritePage`, `SupportDetailPage`), `apps/web/src/pages/admin/InquiriesPage.tsx`, `apps/web/src/pages/admin/AdminLayout.tsx`(메뉴), `apps/web/src/pages/SettingsPage.tsx`(고객센터), `apps/web/src/components/HeaderActions.tsx`(? 버튼)·`MyDrawer.tsx`(패널 메뉴), `apps/web/src/App.tsx`, `apps/web/src/lib/api.ts`, `apps/web/src/hooks/queries.ts`, `apps/web/src/i18n/ko.json`(`support.*`), `apps/web/src/lib/pageMeta.ts`(`/support` 색인 제외) |
| 처리방침 | `apps/web/src/lib/legal.ts`(1번 ⑦, 3번 보관 기간, 5번 ④ 메일, 개정 이력) |
| 테스트 | `apps/api/test/support.test.ts`, `apps/web/src/pages/__tests__/SupportPage.test.tsx`, `apps/web/src/lib/__tests__/legal.test.ts`, `e2e/support.spec.ts` |

## API / 데이터 모델

| 메서드 | 경로 | 인증 | 설명 |
|---|---|---|---|
| POST | `/support/inquiries` | ✓(게스트 포함) | `{ type: error|feedback|refund, body, contactEmail?, orderId? }` → **201** `InquiryDto`. 본문은 줄바꿈 외 제어 문자를 지우고 앞뒤 빈칸을 자른 뒤 5~2,000자. `contactEmail` 은 빈 문자열이면 없는 것으로 본다. `orderId` 는 내 주문만(아니면 404). 계정당 1시간 5건·24시간 10건(넘으면 **429** `RATE_LIMITED`). 접속 IP 당 60초 10회(`supportLimit`, 운영만) |
| GET | `/support/inquiries` | ✓ | 내 문의 최근 100건 `InquirySummaryDto[] { id, type, status, preview, createdAt, answeredAt }`(본문 없음, 새것부터) |
| GET | `/support/inquiries/:id` | ✓ | 내 문의 `InquiryDto`(위 + `body`, `answer`, `contactEmail`, `order: { id, orderName, amount, status } | null`, `updatedAt`). 남의 문의 404 |
| GET | `/admin/inquiries?type=&status=&q=&page=` | admin | `{ items: AdminInquiryRowDto[], total, page, pageSize: 50, openCount }`. `q` 는 회원 ID 앞부분, 회원 이메일·연락받을 이메일 일부 |
| GET | `/admin/inquiries/:id` | admin | `AdminInquiryDetailDto`(본문·답변·연락받을 이메일·관련 주문 `AdminOrderRowDto`) |
| PATCH | `/admin/inquiries/:id` | admin | `{ answer?, status? }`(하나는 있어야 함) → `AdminInquiryDetailDto`. 답변 내용이 바뀌었을 때만 답변 시각을 새로 적고(같은 답변을 다시 저장하면 그대로), 답변을 보내면서 상태를 따로 고르지 않았으면 `answered`. 답변이 없는데 `answered` 로 바꾸면 400 |

사용자 응답의 시각은 ISO 문자열, 관리자 응답은 epoch ms 다(기존 주문·관리자 DTO 와 같은 규칙). 관리자 경로는 `adminLimit` 과 `Cache-Control: no-store` 를 쓴다.

**`inquiries`**(마이그레이션 `0013_inquiries`): `id`(UUIDv7), `user_id`(→ users, 게스트 포함), `type`, `body`, `contact_email`, `order_id`, `status`(`open`·`answered`·`closed`, 기본 `open`), `answer`, `answered_at`, `created_at`, `updated_at`. 인덱스 `(user_id, created_at)`, `(status, created_at)`.

## 비즈니스 규칙 & 엣지케이스

**유형**: 오류 문의·의견 보내기·환불 요청 세 가지다. 경쟁 서비스의 '리뷰 남기기'는 두지 않았다. 이용 후기를 따로 다룰 정책이 없고, 가짜 후기를 쓰지 않는다는 원칙과 섞이지 않게 하기 위해서다.

**게스트**: 게스트 토큰으로도 남길 수 있다. 결과를 먼저 보여 주는 원칙상 가입 없이 오류를 알릴 수 있어야 해서다. 대신 답변은 같은 게스트 계정(같은 기기의 세션)으로만 볼 수 있으므로 화면마다 안내하고, 다른 길로 연락받고 싶으면 이메일(선택)을 적게 한다. 이메일·소셜로 기존 계정에 로그인하면 `mergeGuestInto` 가 게스트의 문의를 회원 계정으로 옮긴다(게스트에서 회원으로 전환하는 가입은 같은 계정이라 옮길 것이 없다).

**연락받을 이메일(선택)**: 게스트는 계정에 이메일이 없고, 회원도 소셜 로그인이면 이메일이 없을 수 있어 칸을 두었다. 쓰는 곳은 두 가지다. ① 관리자 상세에 보여 운영자가 직접 회신할 수 있다(mailto). ② 메일이 켜져 있으면 답변이 새로 쓰이거나 바뀔 때 "답변을 등록했다"는 안내 메일을 보낸다(`buildInquiryAnsweredMail`, 링크 `PUBLIC_WEB_URL/support`). 이메일을 잘못 적었을 수 있어 메일에는 답변 내용을 넣지 않는다. 상태만 바꾸거나 같은 답변을 다시 저장하면 보내지 않는다. 메일 발송이 실패해도 답변 저장은 그대로이고, 로그에는 `[support] 답변 안내 메일을 보내지 못했어요` 만 남긴다(주소·오류 원문 없음).

**환불 요청과 결제 내역의 '환불 요청'**: 결제 내역의 버튼([payments.md](payments.md))은 열어 보지 않은 상품·쓰지 않은 질문권·두 번 결제한 경우만 받고 주문에 요청 시각·사유를 남긴다. 문의하기의 환불 요청은 그 밖의 경우(열리지 않음, 안내와 다른 내용 등 이용약관 제5조 ④)와 환불 기준 문의를 받는 자유 글이다. 주문 상태를 바꾸지 않고, 운영자가 확인한 뒤 기존 환불 절차(그로블 판매자 화면·관리자 환불 API)로 처리한다.

**한도**: 계정당 1시간 5건, 24시간 10건이다(`packages/shared/src/support.ts` 의 `INQUIRY_HOURLY_MAX`, `INQUIRY_DAILY_MAX`). 개수를 읽고 판단한 뒤 쓰기와 함께 `atomic()` 묶음 맨 앞에서 "최근 1시간 < 5 그리고 최근 24시간 < 10"을 다시 확인하므로, 같은 계정으로 동시에 여러 번 보내도 한도를 넘지 않는다(겹친 요청은 429, 드물게 다시 시도가 몰리면 409). 게스트를 새로 만들어 한도를 피하는 경우는 IP 요청 수 제한(60초 10회, 운영)과 게스트 시작 제한(60초 60회)이 막는다.

**운영 알림**: 새 문의마다 응답 뒤에 "📮 새 문의 1건 · <유형> · 관리자 화면의 문의 메뉴에서 확인해 주세요"만 보낸다. 본문·이메일·이름·회원 ID 는 넣지 않는다. 문의 처리 경로에는 로그를 남기지 않는다(처리하지 못한 오류는 공통 `safeErrorText` 가 SQL 값을 지운다).

**관리자 화면의 개인정보**: 문의 응대에 필요해서 관리자 응답에는 본문·연락받을 이메일·회원 이메일이 들어간다. 이 응답은 관리자만 받고 `no-store` 다. 생년월일은 여전히 넣지 않는다.

**보관과 삭제**
- 탈퇴하면 `deleteAccount` 가 같은 묶음 안에서 그 사용자의 문의를 지운다. 환불 요청을 둘러싼 기록은 주문 행(요청 시각·사유·상태, 5년 익명 보관)에 남는다.
- 처리를 마친(`answered`·`closed`) 문의는 마지막으로 바뀐 때(`updated_at`)부터 3년(`INQUIRY_RETENTION_MS`)이 지나면 매일 정리 작업(`ops.cleanup`)이 지운다. 3년은 전자상거래법이 정한 소비자 불만·분쟁 처리 기록 보존 기간에 맞췄다. 답변 대기(`open`) 문의는 지우지 않는다.
- 처리방침 1번에 ⑦ 문의 항목, 3번에 보관 기간, 5번 ④에 문의 답변 안내 메일을 적었다(개정 이력 2026-12-13, [legal.md](legal.md)).

## 주의사항 / 알려진 이슈

1. 해결(운영 반영): `0013_inquiries` 는 운영 D1 에 적용됐다(2026-12-14 `wrangler d1 migrations list --remote` 에 남은 마이그레이션 없음).
2. 운영 상태: 처리방침 개정 공지(`SERVICE_NOTICES`)는 2026-12-14 에 띄웠다가 2026-12-15 운영자 요청으로 내렸다([legal.md](legal.md) 13번). 개정 이력의 날짜는 2026-12-13 이고, 문서 아래 시행일은 가장 늦은 개정(2026-12-19 쿠키 없는 방문 통계 추가, `legal.ts` 의 `DEFAULT_EFFECTIVE_DATE`)의 날짜다.
3. 답변 안내 메일은 메일이 켜져 있을 때(`MAIL_FROM` + Cloudflare 바인딩 또는 Resend 키)만 나간다. 운영은 2026-12-13 에 켰다. 메일을 끄면 운영자가 관리자 상세의 이메일로 직접 회신한다.
4. 사용자는 한 문의에 이어서 글을 쓸 수 없다. 더 물을 것이 있으면 새 문의를 남긴다. 사용자가 문의를 지우는 기능도 없다(탈퇴하면 지워진다).
5. 이용약관 제6조(환불 절차)·제14조(문의)는 아직 이메일만 적고 문의하기 화면을 적지 않았다. 약관을 바꾸려면 7일 전 공지가 필요해서 이번에는 고치지 않았다.
