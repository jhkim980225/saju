# 방문 수는 GA4 와 쿠키 없는 Cloudflare Web Analytics 를 함께 켜서 본다

- 날짜: 2026-12-19
- 상태: 채택 (코드와 처리방침은 반영했다. 운영 빌드에 측정 ID 와 토큰을 넣었는지는 확인 필요)
- 관련 커밋:
  - `6895b57` 관리자 마케팅 화면(`/admin/marketing`)에 외부 분석 도구 연결 상태를 켜짐/꺼짐으로 표시
  - `f60f0fd` `VITE_CF_BEACON_TOKEN` 이 있으면 Cloudflare Web Analytics 비콘을 SPA 모드로 넣고, 관리자 마케팅 화면과 처리방침 7번·개정 이력(2026-12-19)에 더함
- 관련 문서: [features/ads-analytics.md](../features/ads-analytics.md), [ADS_ANALYTICS.md](../ADS_ANALYTICS.md) §2.3·§2.3.1, [features/legal.md](../features/legal.md) '쿠키 없는 방문 통계', [ENV_KEYS.md](../ENV_KEYS.md), [LAUNCH_TODO.md](../LAUNCH_TODO.md)

## 맥락

웹을 출시한 뒤에도 분석 도구 키가 없어 방문 수와 유입 경로를 볼 수단이 없었다. 관리자 마케팅 화면은 DB 에 남는 숫자(가입·결제 전환·궁합 초대·푸시·출석)만 집계하므로 가입하지 않은 방문자는 세지 못한다. GA4·메타 픽셀·카카오 픽셀 코드는 처음부터 있었고(`apps/web/src/lib/analytics.ts`), 키가 없으면 스크립트를 넣지 않는다.

## 결정

운영자 결정으로 실제 방문 수를 보기 위해 GA4 와 Cloudflare Web Analytics 를 함께 켠다.

- GA4(`VITE_GA4_MEASUREMENT_ID`)는 유입 경로와 결제·가입 전환 이벤트를 본다. 이벤트 코드는 그대로 쓴다.
- Cloudflare Web Analytics(`VITE_CF_BEACON_TOKEN`)는 쿠키 없이 방문 수, 본 페이지, 들어온 경로만 센다. `initAnalytics` 가 토큰이 있을 때만 `static.cloudflareinsights.com/beacon.min.js` 를 `data-cf-beacon`(`{ token, spa: true }`)과 함께 한 번 넣는다. `track` 이벤트는 보내지 않는다.
- 두 값 모두 웹 번들에 들어가는 공개 값이다. 값이 없는 매체는 스크립트를 넣지 않고, 개발 모드에서는 어느 쪽도 넣지 않는다. 토스 빌드에는 들어가지 않는다.
- 처리방침 7번(행태정보와 쿠키) 끝에 Cloudflare 가 쿠키 없이 방문 페이지, 들어온 경로, 브라우저 정보를 모은다는 문장을 더하고 개정 이력에 2026-12-19 를 넣는다. GA4 는 7번에 Google Analytics 로 이미 적혀 있어 고치지 않는다.
- 관리자 마케팅 화면의 '외부 도구 연결 상태'에 'Cloudflare 방문 통계'를 더해 켜짐 여부를 본다. 토큰 값 자체는 화면에 보이지 않는다.

## 근거

- 커밋 메시지: "운영자가 실제 방문 수를 보려고 GA4 와 Cloudflare Web Analytics 를 함께 켜기로 했음".
- 두 도구의 역할이 다르다. Cloudflare Web Analytics 는 이벤트를 받지 않으므로 결제·가입 전환은 GA4 로 본다([ADS_ANALYTICS.md](../ADS_ANALYTICS.md) §2.3.1).
- Cloudflare 는 처리방침 5번(처리 위탁)과 6번(국외 이전)에 이미 있는 업체이고 쿠키를 쓰지 않아, 처리방침은 문장 추가와 개정 이력만으로 반영했다([features/legal.md](../features/legal.md)).
- 두 도구를 함께 켜기로 한 이유 가운데 위 내용 말고 기록된 것은 없다. TODO: 확인 필요.

## 결과와 영향

얻은 것:
- 토큰과 측정 ID 를 넣고 다시 배포하면 가입하지 않은 방문자까지 방문 수와 유입 경로를 볼 수 있다.

감수한 것:
- 방문 수를 세는 도구가 둘이라 숫자가 서로 다를 수 있다. 어느 쪽을 기준으로 볼지는 정하지 않았다.
- Cloudflare 대시보드에서 자동 설치를 같이 켜면 비콘이 두 번 들어가 방문이 두 번 세어질 수 있다. JS 스니펫 방식만 쓴다([ADS_ANALYTICS.md](../ADS_ANALYTICS.md) §2.3.1).
- 메타 픽셀과 카카오 픽셀은 이번 결정에 들어 있지 않고 키가 없어 꺼져 있다.

남은 일:
- GA4 측정 ID 와 Cloudflare Web Analytics 토큰을 발급해 `apps/web/.env` 에 넣고 배포한다. 2026-12-23 기준 작업 트리의 `apps/web/.env` 에는 두 값이 없고, 운영 빌드에 넣었는지는 저장소로 확인할 수 없다. TODO: 확인 필요.
- 화면 위쪽 공지(`SERVICE_NOTICES`)로 처리방침 개정을 알릴지는 운영자가 정한다.
