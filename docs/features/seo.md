# 검색 노출 (사전 렌더링 · sitemap · 페이지 메타)

> 기준일: 2026-11-26(2026-12-23 에 코드와 다시 대조했다). `feat/cloudflare` 작업 트리의 코드를 기준으로 적었다. 이 문서는 [FEATURES.md](../FEATURES.md) §18을 대체한다. 배포 명령과 오픈 전 확인 목록은 [DEPLOY.md](../DEPLOY.md) §2·§3에 있다.

## 목적

웹은 SPA 라서 JS 를 실행하지 않는 크롤러(네이버 등)는 `index.html` 의 기본 제목·설명만 본다. 검색으로 들어오는 무료 화면(띠별·별자리·꿈해몽·주요 메뉴)마다 제목·설명·대표 주소(canonical)·og 태그를 미리 넣은 정적 HTML 을 만들어 검색 결과와 공유 미리보기를 화면별로 다르게 한다. 본문은 날마다 바뀌므로 정적으로 만들지 않고 그대로 JS 가 그린다. 개인 화면(내 사주·결제·리포트 등)은 색인하지 않게 막는다.

| 기능 | 운영 상태 |
|---|---|
| 사전 렌더링·sitemap·robots | 운영 중 |
| 구글 서치콘솔 등록 | 완료(2026-12-09, `index.html` 의 `google-site-verification` 메타 태그로 소유 확인, sitemap 제출) |
| 네이버 서치어드바이저 등록 | 하지 않음 |

## 사용자 흐름

사용자 화면이 없는 기능이라 빌드와 요청이 처리되는 흐름을 적는다.

1. **빌드**: `npm run deploy` 가 `npm run build -w @saju/web`(타입 검사, Vite 빌드, `npm run prerender`)를 실행한 뒤 `wrangler deploy` 한다.
2. **사전 렌더링**: `apps/web/scripts/prerender.mts` 가 `dist/index.html` 을 틀로 삼아 주소마다 `<title>`, `description`, `og:title`, `og:description`, `canonical`, `og:url` 을 바꿔 `dist/<경로>/index.html` 로 쓴다. 쿼리가 붙은 주소는 정적 파일을 만들 수 없으므로 대상 목록에 넣으면 빌드가 실패한다. `og:image` 는 카카오·페이스북이 읽을 수 있게 절대 주소로 바꾼다. 첫 화면 `/` 는 `dist/index.html` 자체를 덮어쓰므로, SPA 대체 파일도 홈의 canonical 을 갖는다.
   - 첫 화면 본문(머리말 → 오늘의 운세 뽑기 → 그림 상품 카드 격자 → 무료 배너 → '무료로 내 사주 보기' 카드 → 다른 운세 → 자주 묻는 질문)은 정적 HTML 에 넣지 않고 JS 가 그린다. 사전 렌더링은 메타 태그만 바꾼다. 카드 그림 경로는 `components/productCards.ts` 한 곳에서 불러오고, 그림은 Vite 가 `/assets/` 아래 해시 이름으로 낸다. 머리말은 `assets/cards/hero.webp`(대표 인물 '진')가 있으면 웹툰 표지처럼 인물 그림을 위쪽 520px 에 깔고, 그림 아래쪽을 mask 로 투명하게 지워 밤하늘 배경과 경계선 없이 잇는다. 머리말 문구와 사주 보기 버튼은 없고(제목 h1 은 sr-only), 진 그림 아래쪽에 '오늘의 운세 뽑기'(`components/FortuneDraw.tsx` 의 `inHero`) 점통 그림(`assets/cards/draw.webp`, 600×680, 바탕 #2a2539)을 겹쳐 두며, 점통 그림 가장자리는 타원·위쪽 선형 mask 로 지워 사각 경계가 보이지 않게 한다. 그림이 없으면 달 그림 아래에 점통을 둔다. 뽑기 흐름과 결과 카드는 [fortune.md 「오늘의 운세 뽑기」](fortune.md). 상품 카드는 세로 3:4 그림이 카드 전체를 채우고 아래쪽 남색 그라데이션 위에 이름·설명·가격을 흰 글자로 올린다(그림이 없으면 밤하늘에 달 아이콘). 무료 배너도 밤하늘 바탕에 그림을 오른쪽에 깐다. 그림 규격은 `assets/cards/raw/README.md`. 카드 그림은 AI 로 만들었지만, 그 사실을 알리던 카드 격자 아래의 안내 문구는 2026-12-15 운영자 결정으로 화면에서 뺐다.
3. **제목 형식**: 브라우저 탭에 서비스 이름이 먼저 보이도록 모든 화면의 `<title>` 을 `달달사주 | 화면 설명` 꼴로 쓴다(예: `달달사주 | 띠별 운세 — 12띠 오늘의 운세`). 사전 렌더링 목록과 화면의 `usePageMeta` 값이 같아야 한다.
4. **sitemap·robots**: 같은 스크립트가 `dist/sitemap.xml`(표준 네임스페이스 `http://www.sitemaps.org/schemas/sitemap/0.9`)과 `dist/robots.txt` 를 만든다. 주소 기준은 빌드 환경 변수 `PUBLIC_WEB_URL`(없으면 `https://daldalsaju.com`)이다. sitemap 에는 사전 렌더링해서 canonical 이 자기 자신인 주소만 넣는다.
5. **요청 처리**: Worker 는 `/api/*`·`/health` 만 코드로 받고 나머지는 Workers Static Assets 가 낸다(`run_worker_first`). `html_handling: drop-trailing-slash` 라서 `dist/zodiac/rat/today/index.html` 은 `/zodiac/rat/today` 로 나가고, 끝에 슬래시가 붙은 주소는 슬래시 없는 주소로 보낸다. 정적 파일에 없는 주소는 `not_found_handling: none` 이라 Worker(`src/worker.ts` 의 `assetFallback`)로 간다. 화면 주소(사전 렌더링하지 않은 `/my`, `/result/…` 등)는 첫 화면 `index.html` 을 `Cache-Control: no-cache` 로 내고, `/assets/*` 나 확장자가 있는 파일 주소는 `Cache-Control: no-store` 인 404 를 낸다. 2026-12-09 전에는 `single-page-application` 이라 없는 JS 요청에도 `index.html` 이 200 으로 나갔고, `_headers` 의 `/assets/*` 1년 캐시가 함께 붙었다. 그래서 배포 도중 아직 퍼지지 않은 코드 조각을 요청한 브라우저가 HTML 을 JS 자리에 1년 동안 저장해 화면이 '화면을 불러오지 못했어요'로 깨졌다. 이미 그렇게 저장한 브라우저는 라우트 오류 화면(`RouteErrorPage`)이 실패한 조각과 그 조각이 불러오는 조각을 `cache: 'reload'` 로 다시 받아 바꾼 뒤 한 번 새로 고친다.
6. **JS 실행 뒤**: `RootLayout`(`App.tsx`)의 `useRouteMeta` 가 주소가 바뀔 때마다 canonical 을 지금 주소(쿼리 제외, 끝 슬래시 제거)로 맞추고, 개인 화면에는 `<meta name="robots" content="noindex">` 를 단다. 사전 렌더링하지 않은 주소는 홈 canonical 을 가진 대체 파일을 받기 때문이다. 화면이 `usePageMeta` 로 정한 제목·설명·canonical 이 있으면 그 값이 이긴다(`useRouteMeta` 는 `useLayoutEffect` 라 먼저 실행된다). canonical 의 출처는 `canonicalOrigin()` 으로, 지금 주소에서 앞의 `www.` 를 뗀 값이다. 그래서 www 로 들어와도 사전 렌더링한 HTML 과 같은 www 없는 대표 주소를 가리킨다.

**대상 주소**(2026-12-03 기준, 최신 목록은 스크립트의 `routes()`):

| 묶음 | 개수 | 정적 파일 |
|---|---|---|
| 주요 무료 화면: `/`, `/input`, `/today`, `/yearly`, `/compatibility`, `/tarot/daily`, `/ask`, `/store`, `/legal/terms`, `/legal/privacy`, `/legal/refund`, `/legal/disclaimer`, `/basics`, `/accuracy`, `/tojeong`, `/manse`, `/tarot`, `/taekil`, `/zodiac`, `/horoscope`, `/dream` | 21 | 만든다 |
| 띠 12 × 기간 5(`/zodiac/<띠>/<today·tomorrow·week·month·year>`) | 60 | 만든다 |
| 별자리 12 × 기간 5(`/horoscope/<별자리>/<기간>`) | 60 | 만든다 |
| 꿈해몽 항목(`/dream/<slug>`) | 337 | 만든다 |
| 꿈해몽 분류(`/dream?c=<분류>`) | 11 | 만들 수 없고 sitemap 에도 넣지 않는다. 화면의 canonical 도 `/dream` 이다 |

사전 렌더링과 sitemap 모두 478개다.

## 관련 파일

| 구분 | 경로 |
|---|---|
| 사전 렌더링·sitemap·robots | `apps/web/scripts/prerender.mts`(`routes`, `render`, `sitemapXml`, `robotsTxt`, `SITEMAP_NS`, `main`, `recentYears`) |
| 빌드 스크립트 | `apps/web/package.json`(`build`, `prerender`), 루트 `package.json`(`deploy`) |
| 틀 HTML | `apps/web/index.html`(기본 제목·설명·og, `<link rel="manifest">` 앞에 canonical 을 끼운다) |
| 화면 메타 | `apps/web/src/lib/pageMeta.ts`(`useRouteMeta`, `usePageMeta`, `canonicalOrigin`, `NOINDEX_PREFIXES`), `apps/web/src/App.tsx`(`RootLayout`) |
| 테스트 | `apps/web/scripts/__tests__/prerender.test.ts` |
| 제목·설명을 맞춰야 하는 화면 | `apps/web/src/pages/ZodiacPage.tsx`, `HoroscopePage.tsx`, `DreamPages.tsx`. `AccuracyPage.tsx`(계산 방법 공개)는 스크립트와 같은 상수(`apps/web/src/lib/accuracy.ts` 의 `ACCURACY_META`)를 써서 손으로 맞출 필요가 없다 |
| 정적 파일 설정 | `apps/api/wrangler.jsonc`(`assets`, `routes`), `apps/web/public/_headers` |
| 공유 이미지 | `apps/web/public/og-image.png` |

## API / 데이터 모델

API 와 DB 는 쓰지 않는다. 입력은 빌드 환경 변수 `PUBLIC_WEB_URL` 과 `@saju/shared` 의 띠·별자리·기간·꿈해몽 데이터(`ZODIAC_ANIMALS`, `STAR_SIGNS`, `FREE_FORTUNE_PERIODS`, `DREAM_CATEGORIES`, `DREAM_ENTRIES`)다.

## 비즈니스 규칙 & 엣지케이스

- **제목·설명을 손으로 맞춘다**: 스크립트의 제목·설명은 화면(`ZodiacPage`·`HoroscopePage`·`DreamPages`)의 `usePageMeta` 값과 같아야 한다. 자동으로 맞추는 장치는 없다. 예외로 `/accuracy` 는 화면과 스크립트가 `ACCURACY_META` 상수를 같이 쓰고, `prerender.test.ts` 가 같은 값인지 확인한다.
- **색인 제외 목록**: `robots.txt` 는 `pageMeta.ts` 의 `NOINDEX_PREFIXES`(`/my`, `/payments/`, `/auth/`, `/reports/`, `/confirm`, `/result`, `/saju`, `/profiles/`, `/yearly/`, `/tarot/r/`, `/tarot/history`, `/taekil/r/`, `/login`, `/signup`, `/password/`, `/invite`, `/compatibility/invites/`, `/admin`, `/support`, `/ask/`)에 `/api/` 를 더해 막는다. `/invite`(궁합 초대 받기)와 `/compatibility/invites/`(초대로 본 궁합 결과)는 2026-12-03 에 더했다([compatibility.md](compatibility.md#궁합-초대-링크)). `/compatibility` 자체는 공개 화면이라 그대로 색인한다. `/admin`(관리자 화면)과 `/support`(문의하기, [support.md](support.md))도 막는다. 물어보기의 상담사별 대화방 `/ask/:counselor` 는 2026-12-16 에 `/ask/` 로 막았고, 상담사 목록 `/ask` 는 그대로 색인한다([ask.md](ask.md)). 평생 사주분석서 견본 `/reports/sample` 은 로그인 없이 열리지만 `/reports/` 아래라 색인하지 않고 사전 렌더링 대상에도 없다. 스크립트가 이 목록을 그대로 가져다 쓰므로 두 목록이 어긋나지 않는다. 끝이 `/` 인 항목은 그 아래 주소만 막는다(`/yearly` 자체는 열고 `/yearly/:profileId` 는 막는다). `/saju` 처럼 `/` 가 없는 항목은 그 주소와 아래 주소를 모두 막는다.
- **빌드 날짜가 들어간다**: 신년운세 제목의 연도는 빌드 날짜 기준으로 10월부터 다음 해다(화면의 `targetFortuneYear()` 와 같은 규칙). 띠 상세 설명의 "최근 년생 5개"와 sitemap 의 `lastmod` 도 빌드 날짜다.
- **www**: `www.daldalsaju.com` 도 같은 Worker 가 낸다. 사전 렌더링한 canonical 은 `PUBLIC_WEB_URL`(www 없는 주소)을 가리키고, JS 가 다시 쓰는 canonical 도 `canonicalOrigin()` 으로 `www.` 를 떼므로 같다. www 에서 대표 주소로 보내는 301 리디렉션은 없다.
- **꿈해몽 분류**: `/dream?c=<분류>` 는 정적 파일을 만들 수 없어 `/dream` 의 HTML 을 받는다. 화면(`DreamHomePage`)도 분류 보기의 canonical 을 `/dream` 으로 두고, sitemap 에는 넣지 않는다. 분류 목록은 `/dream` 화면의 링크로 크롤러가 따라간다.
- **ads.txt**: 광고 키(AdSense 게시자 ID)가 아직 없어 `apps/web/public/ads.txt` 를 만들지 않는다. 승인 뒤 게시한다([ads-analytics.md](ads-analytics.md)).
- **캐시**: `sitemap.xml`·`robots.txt` 는 1시간 캐시다. `_headers` 에 `/tarot/*` 처럼 넓게 캐시를 걸면 사전 렌더링한 `/tarot`·`/tarot/daily` HTML 까지 캐시돼, 배포 뒤 지워진 JS 를 불러 화면이 깨진다. 그래서 그림 경로만 따로 적는다.
- **보안 헤더**: 정적 화면의 보안 헤더(CSP, HSTS 등)는 `_headers` 의 `/*` 규칙이 붙인다. API 응답은 Worker 의 `secureHeaders` 가 붙인다([ops.md](ops.md)).

## 주의사항 / 알려진 이슈

1. 해결(2026-11-26): **sitemap 네임스페이스가 틀렸던 문제**. `prerender.mts` 가 표준 주소 `http://www.sitemaps.org/schemas/sitemap/0.9`(`SITEMAP_NS`)를 쓴다. 회귀 테스트는 `apps/web/scripts/__tests__/prerender.test.ts` 다.
2. 해결(2026-11-26): **www 에서 JS 가 canonical 을 www 로 바꾸던 문제**. `useRouteMeta`·`usePageMeta` 가 `window.location.origin` 대신 `canonicalOrigin()`(앞의 `www.` 를 뗀 출처)을 쓴다. 남김(외부 작업): www 에서 대표 주소로 보내는 301 리디렉션은 Cloudflare 대시보드의 리디렉션 규칙으로 운영자가 건다. 정적 파일은 Worker 코드를 거치지 않아 코드로 리디렉션하려면 모든 요청을 Worker 로 먼저 받아야 하기 때문이다.
3. 해결(2026-11-26): **꿈해몽 분류 주소의 canonical 과 sitemap 이 어긋나던 문제**. sitemap 에서 `/dream?c=` 11개를 빼고, 화면의 분류 보기 canonical 도 `/dream` 으로 맞췄다. 정적 HTML·JS·sitemap 이 모두 같은 대표 주소를 가리킨다.
4. **해가 바뀌면 다시 배포해야 한다**: 신년운세 제목 연도, 띠 년생 목록이 빌드 날짜로 정해지므로 10월 1일과 1월 1일 뒤에는 다시 빌드·배포해야 제목이 바뀐다. 모든 주소의 `lastmod` 가 배포 날짜로 바뀌는 것도 같은 이유다. 의도된 동작으로 유지: 정적 HTML 이라 빌드 때 정한다.
5. **공유 미리보기는 사전 렌더링한 주소만 화면별로 나온다**: 크롤러는 JS 를 실행하지 않으므로, 사전 렌더링하지 않은 주소(예: `/tarot/r/…`)를 공유하면 미리보기에는 홈의 제목·설명·`og:url` 이 나온다. 의도된 동작으로 유지: 개인 결과 주소는 색인·미리보기 대상이 아니다.
6. 해결(2026-11-26): **낡은 주석**. `prerender.mts` 머리 주석을 Workers Static Assets(`html_handling: drop-trailing-slash`) 기준으로, `pageMeta.ts` 머리 주석을 "사전 렌더링한 HTML 과 같은 www 없는 대표 주소를 쓴다"로 고쳤다.
7. 해결(2026-11-26): **목록이 조금 다르던 문제**. `robots.txt` 가 `NOINDEX_PREFIXES` 를 그대로 가져다 써서 `/saju` 자체도 막는다. `/legal/disclaimer` 를 사전 렌더링 대상에 넣었고, `/dream` 의 설명을 화면의 `usePageMeta` 값과 맞췄다.
8. **네이버 검색 등록을 하지 않았다**: 구글 서치콘솔은 2026-12-09 에 등록했다(`apps/web/index.html` 의 `google-site-verification` 메타 태그로 소유 확인, sitemap 478개 제출). 이 태그를 지우면 소유 확인이 풀린다. 남김(외부 작업): 네이버 서치어드바이저 등록은 운영자 계정의 인증 태그가 필요하다([../LAUNCH_TODO.md](../LAUNCH_TODO.md)).
