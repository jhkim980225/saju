/**
 * 계산 방법·정확도 공개 화면(/accuracy)의 제목·설명과 검증 수치.
 * 제목·설명은 사전 렌더링(scripts/prerender.mts)과 화면의 usePageMeta 가 같이 쓴다.
 * 수치는 2026-12-02 독립 검증(astronomy-engine 비교) 결과다 — docs/SAJU_ENGINE.md §4, packages/saju-core/test/astro-crosscheck.test.ts.
 */

export const ACCURACY_PATH = '/accuracy';

export const ACCURACY_META = {
  title: '달달사주는 이렇게 계산해요 — 만세력 계산 방법과 검증 결과 | 달달사주',
  description: '절기 시각, 한국천문연구원 음력 자료, 표준시 변경과 서머타임, 출생지 경도 보정까지 달달사주가 사주를 계산하는 방법과 독립 천문 계산으로 확인한 검증 결과를 공개해요.',
} as const;

/** 검증한 날 */
export const VERIFIED_ON = '2026-12-02';

/** 요약 카드의 수치 — 항목·범위·결과 */
export const VERIFY_HIGHLIGHTS: { label: string; value: string; detail: string }[] = [
  { label: '절입 시각', value: '최대 62초 차이', detail: '1900~2100년 2,613건, 중앙값 10.4초' },
  { label: '년주·월주', value: '불일치 0건', detail: '무작위 출생 20,000건' },
  { label: '음력 초하루', value: '1,860 / 1,865', detail: '1900~2050년, 한국 표준시 합삭일과 일치' },
  { label: '윤달', value: '56개 모두 규칙 충족', detail: '중기가 없는 달에만 윤달' },
];

/** 검증 결과 표 */
export const VERIFY_ROWS: { item: string; scope: string; result: string }[] = [
  { item: '절입 시각', scope: '1900~2100년의 12절 2,613건', result: '차이 중앙값 10.4초, 99%가 42.9초 이내, 가장 큰 차이 62초' },
  { item: '년주·월주', scope: '1901~2099년 무작위 출생 20,000건', result: '불일치 0건' },
  { item: '대운수', scope: '같은 20,000건', result: '1건만 다름. 날수를 3으로 나눈 값이 정확히 x.5여서 반올림 방향이 갈린 경우예요' },
  { item: '일진 기준점', scope: '1949-10-01, 2000-01-01, 1900-01-01', result: '갑자일, 무오일, 갑술일로 모두 일치' },
  { item: '음력 초하루', scope: '1900~2050년 1,865개', result: '1,860개가 당시 한국 표준시의 합삭일과 일치. 나머지 5개는 1903~1911년으로, 중국 시각 기준 합삭일과 같아요(당시 한국 음력이 어느 시각을 기준으로 했는지는 확인하지 못했어요)' },
  { item: '윤달', scope: '1900~2050년 56개', result: '모두 중기가 없는 달이라는 윤달 규칙을 충족' },
  { item: '분석표', scope: '지장간, 12운성, 십성, 주요 신살', result: '정통 기준표와 대조해 일치' },
  { item: '기존 테스트', scope: 'lunar-javascript 무작위 3,000건, 한국천문연구원 발표 절입 시각 사례', result: '년·월·일·시주와 절입 시각(분 단위) 일치' },
];
