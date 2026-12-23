# 관리자 계정은 모든 유료 콘텐츠를 열고 질문권을 쓰지 않는다

- 날짜: 2026-12-13
- 상태: 채택
- 관련 커밋:
  - `7ac67cc` 관리자 계정은 모든 유료 콘텐츠를 열고 AI 상담·꿈풀이에서 질문권을 쓰지 않게 함
- 관련 문서: [features/payments.md](../features/payments.md) '관리자는 모든 기능을 연다', [features/ask.md](../features/ask.md), [features/dream.md](../features/dream.md), [2026-10-one-time-products-only.md](./2026-10-one-time-products-only.md), [2026-12-daily-evening-ticket.md](./2026-12-daily-evening-ticket.md)

## 맥락

그전에는 관리자 계정도 다른 회원과 같이 결제한 상품만 열리고 AI 상담·꿈풀이에 질문권이 차감됐다. 운영자는 관리자 계정으로 운영 환경의 전 기능을 점검하려고 했다.

## 결정

운영자 결정으로 `role=admin` 계정은 모든 기능을 연다.

- `commerce.isPremium` 이 관리자에게 늘 참이다. 리포트, 신년운세, 궁합, 유료 타로, 택일 상세가 결제 없이 열리고 `/auth/me` 의 `isPremium` 도 참이다. 기간(`premiumUntil`)은 없다.
- AI 상담과 AI 꿈풀이는 `commerce.isAdmin` 이면 질문권을 차감하지 않는다. 원장에 차감 줄이 남지 않는다.
- 웹은 관리자에게 보상형 광고 카드를 띄우지 않고 마이에 '관리자 · 전체 이용' 배지를 단다.
- 판정은 서버가 한다. 화면에서만 여는 방식이 아니다.

## 근거

- 커밋 메시지: "운영자가 관리자로 전 기능을 점검하려고".

## 결과와 영향

얻은 것:
- 운영자가 결제 없이 운영 환경의 모든 유료 화면과 AI 기능을 확인할 수 있다.
- 구독을 없앤 뒤 쓰이지 않던 `isPremium` 판정([2026-10-one-time-products-only.md](./2026-10-one-time-products-only.md))이 관리자 전체 이용에 쓰이게 되어 죽은 코드가 아니게 되었다.

감수한 것:
- 관리자 계정의 비밀번호 관리가 곧 유료 콘텐츠 관리다. 관리자 계정이 탈취되면 모든 유료 콘텐츠가 열리고 AI 호출 비용이 질문권 제한 없이 나갈 수 있다.
- 관리자의 AI 이용은 질문권 원장에 남지 않으므로 원장만으로는 관리자 사용량을 알 수 없다.
- 매일 저녁 질문권은 관리자도 회원이라 받지만 차감되지 않아 무상 2회에서 멈춘다([2026-12-daily-evening-ticket.md](./2026-12-daily-evening-ticket.md)).

남은 일:
- 관리자 계정 비밀번호를 길게 정해 안전한 곳에 보관한다([LAUNCH_TODO.md](../LAUNCH_TODO.md)).
