/**
 * 상품 카탈로그 — 처음 구성은 docs/research/03-pricing-payments-ads.md 의 권장안에서 시작했고, 지금 상품·가격은 이 파일이 기준이다(PRD §3).
 * 서버 기동/마이그레이션 시 DB 에 upsert 된다. 가격 변경은 이 파일만 수정하면 된다.
 *
 * grants 템플릿 규칙 (fulfillment 시 실제 권한 키로 변환):
 *   report:lifetime        → report:lifetime:<profileId>
 *   report:mini            → report:mini:<profileId>
 *   report:yearly:<YYYY>   → report:yearly:<profileId>:<YYYY>
 *   report:compat_mini     → report:compat_mini:<profileA>:<profileB> (두 사람을 정해야만 살 수 있다. 같은 두 사람의 궁합 리포트 권한으로도 열린다)
 *   report:compatibility   → report:compatibility:<profileA>:<profileB> (상대 미지정 시 ticket 으로 지급)
 *   report:love / report:career_wealth → report:<kind>:<profileId>
 *   ticket:compatibility   → ticket:compatibility:<orderId> (나중에 궁합 1회 열람에 사용)
 *   tarot:reading          → tarot:reading:<readingId> (타로 리딩 1건 깊은 풀이)
 *   taekil:reading         → taekil:reading:<readingId> (택일 결과 1건 상세)
 */
export interface CatalogItem {
  id: string;
  name: string;
  description: string;
  type: 'one_time' | 'credit_pack' | 'subscription';
  price: number;
  credits?: number;
  grants?: string[];
  periodDays?: number;
  perUserLimit?: number;
  badge?: string;
  comingSoon?: boolean;
  iosProductId?: string;
  androidProductId?: string;
}

export const CATALOG: CatalogItem[] = [
  {
    id: 'report_saju_mini',
    name: '사주 미니 리포트',
    description: '돈·연애·일에 대한 풀이(재물운·연애운·직업운)를 열어 볼 수 있어요. 저장한 사주마다 따로 살 수 있어요.',
    type: 'one_time',
    price: 990,
    // 계정당 1회 제한은 2026-12-23 에 없앴다 — 가족·친구 사주마다 살 수 있고, 같은 사주는 한 번 사면 계속 본다(ownsAllGrants)
    grants: ['report:mini'],
    iosProductId: 'com.daldalsaju.report.mini',
    androidProductId: 'report_saju_mini',
  },
  {
    id: 'report_saju_lifetime',
    name: '평생 사주분석서',
    description: '재물·연애·직업·건강 풀이에 더해 80년 동안 10년마다 바뀌는 큰 흐름(대운), 올해·내년 운세, 열두 달 흐름까지 한 문서에 담았어요. PDF로 저장할 수 있고, AI 상담 질문권 3회가 함께 들어 있어요.',
    type: 'one_time',
    price: 9900,
    credits: 3,
    grants: ['report:lifetime'],
    iosProductId: 'com.daldalsaju.report.lifetime',
    androidProductId: 'report_saju_lifetime',
  },
  {
    id: 'report_newyear_2027',
    name: '2027 신년운세',
    description: '2027년의 글자가 내 사주의 자리와 맺는 관계, 분기별 흐름, 재물·애정·일·건강·학업의 달별 점수, 열두 달마다 해 볼 일과 미룰 일, 흐름이 좋은 날을 담았어요.',
    type: 'one_time',
    // 기한 없이 5,900원이다(2026-11-26 결정 — 연말 가격 인상 없음). 결제창(그로블) 가격과 같아야 한다
    price: 5900,
    grants: ['report:yearly:2027'],
    iosProductId: 'com.daldalsaju.report.newyear2027',
    androidProductId: 'report_newyear_2027',
  },
  {
    id: 'report_compat',
    name: '사주 궁합 리포트',
    description: '두 사람의 타고난 성향이 어떻게 어울리는지, 서로 끌리는 점과 맞춰 갈 점, 대화하고 다투는 방식, 올해와 내년 흐름까지 담았어요.',
    type: 'one_time',
    price: 5900,
    grants: ['report:compatibility'],
    iosProductId: 'com.daldalsaju.report.compat',
    androidProductId: 'report_compat',
  },
  {
    id: 'report_compat_mini',
    name: '관계별 미니 궁합',
    description: '연인·가족·친구·직장 동료·상사·최애 가운데 고른 관계에 맞춰, 두 사람이 서로에게 어떤 사람인지, 말하고 듣는 방식, 함께 지낼 때의 속도, 의견이 갈릴 때의 모습과 바로 해 볼 수 있는 일 세 가지를 알려 드려요. 두 사람 조합마다 따로 살 수 있어요.',
    type: 'one_time',
    price: 990,
    grants: ['report:compat_mini'],
    iosProductId: 'com.daldalsaju.report.compatmini',
    androidProductId: 'report_compat_mini',
  },
  // ── 주제별 리포트 (docs/research/01-competitor-features.md S8) — 프로필 하나, 일회성 ──
  {
    id: 'report_love',
    name: '연애·결혼운 리포트',
    description: '사랑할 때의 나와 가까운 사이에서의 모습, 나에게 맞는 사람, 부딪히기 쉬운 지점, 앞으로 10년의 인연 흐름과 가까운 3년 풀이까지 담았어요. PDF로 저장할 수 있어요.',
    type: 'one_time',
    price: 4900,
    grants: ['report:love'],
    iosProductId: 'com.daldalsaju.report.love',
    androidProductId: 'report_love',
  },
  {
    id: 'report_career_wealth',
    name: '재물·직업운 리포트',
    description: '돈이 들어오고 나가는 길, 잘 버는 방법과 지키는 방법, 어울리는 일과 분야, 앞으로 10년 가운데 방향을 바꾸기 좋은 때와 가까운 3년 풀이까지 담았어요. PDF로 저장할 수 있어요.',
    type: 'one_time',
    price: 4900,
    grants: ['report:career_wealth'],
    iosProductId: 'com.daldalsaju.report.careerwealth',
    androidProductId: 'report_career_wealth',
  },
  {
    id: 'bundle_newyear_2027',
    name: '2027 신년 패키지',
    description: '타고난 구조와 10년 흐름을 다루는 사주분석서, 2027년의 시기 판단을 다루는 신년운세, 궁합 리포트 한 번, AI 상담 질문권 열 번을 한꺼번에 담았어요. 열두 달의 점수와 달마다의 주제 한 줄은 두 문서에 함께 나와요.',
    type: 'one_time',
    price: 16900,
    credits: 10,
    grants: ['report:lifetime', 'report:yearly:2027', 'ticket:compatibility'],
    iosProductId: 'com.daldalsaju.bundle.newyear2027',
    androidProductId: 'bundle_newyear_2027',
  },
  {
    id: 'chat_pack_10',
    name: 'AI 상담 질문권 10회',
    description: '내 사주를 아는 AI 상담가에게 궁금한 걸 바로 물어보세요. 기한 없이 쓸 수 있어요.',
    type: 'credit_pack',
    price: 3900,
    credits: 10,
    iosProductId: 'com.daldalsaju.chat.10',
    androidProductId: 'chat_pack_10',
  },
  {
    id: 'chat_pack_30',
    name: 'AI 상담 질문권 30회',
    description: '연애·직업·재물 고민을 끝까지 이어서 물어볼 수 있어요. 기한 없이 쓸 수 있어요.',
    type: 'credit_pack',
    price: 9900,
    credits: 30,
    iosProductId: 'com.daldalsaju.chat.30',
    androidProductId: 'chat_pack_30',
  },
  // ── 타로 (docs/research/05-tarot-market.md §7.4) — 리딩 1건을 여는 소모성 상품 ──
  {
    id: 'tarot_question_3',
    name: '질문 타로 3장 깊은 풀이',
    description: '카드가 놓인 자리의 뜻과 주제에 맞춘 풀이, 자리끼리 견주어 읽기, 카드끼리 이어지는 이야기, 내 사주와 함께 본 풀이까지 담았어요. AI 상담 질문권 1회가 함께 들어 있어요.',
    type: 'one_time',
    price: 990,
    credits: 1,
    grants: ['tarot:reading'],
    iosProductId: 'com.daldalsaju.tarot.question3',
    androidProductId: 'tarot_question_3',
  },
  {
    id: 'tarot_love_5',
    name: '연애 속마음·재회 타로 5장',
    description: '상대의 마음과 둘 사이의 흐름을 다섯 자리의 뜻에 맞춰 풀고, 자리끼리 견주어 읽기와 지금 해 볼 수 있는 행동까지 담았어요. AI 상담 질문권 1회가 함께 들어 있어요.',
    type: 'one_time',
    price: 2900,
    credits: 1,
    grants: ['tarot:reading'],
    iosProductId: 'com.daldalsaju.tarot.love5',
    androidProductId: 'tarot_love_5',
  },
  {
    id: 'tarot_choice_3',
    name: '양자택일 타로 3장 깊은 풀이',
    description: '두 선택지를 같은 무게로 나란히 놓고, 길마다 기대할 것과 챙길 것을 읽어요. 내 사주와 함께 본 풀이와 AI 상담 질문권 1회가 함께 들어 있어요.',
    type: 'one_time',
    price: 990,
    credits: 1,
    grants: ['tarot:reading'],
    iosProductId: 'com.daldalsaju.tarot.choice3',
    androidProductId: 'tarot_choice_3',
  },
  {
    id: 'tarot_compat_5',
    name: '궁합 타로 5장 깊은 풀이',
    description: '두 사람의 마음과 서로 끌리는 점, 맞춰 갈 점을 다섯 장으로 읽고, 두 사람의 사주와 함께 본 풀이까지 담았어요. AI 상담 질문권 1회가 함께 들어 있어요.',
    type: 'one_time',
    price: 2900,
    credits: 1,
    grants: ['tarot:reading'],
    iosProductId: 'com.daldalsaju.tarot.compat5',
    androidProductId: 'tarot_compat_5',
  },
  {
    id: 'tarot_celtic_10',
    name: '켈틱 크로스 10장 깊은 풀이',
    description: '한 가지 고민을 카드 열 장으로 펼쳐, 고른 고민 분야와 열 자리의 뜻에 맞춰 풀어요. 자리끼리 견주어 읽는 다섯 쌍과 카드끼리 이어지는 이야기, 내 사주와 함께 본 풀이까지 담았어요. AI 상담 질문권 3회가 함께 들어 있어요.',
    type: 'one_time',
    price: 4900,
    credits: 3,
    grants: ['tarot:reading'],
    iosProductId: 'com.daldalsaju.tarot.celtic10',
    androidProductId: 'tarot_celtic_10',
  },
  // ── 택일 (docs/research/05-tarot-market.md §2.2 사주아이 '990원 택일') — 택일 결과 1건의 상세를 여는 소모성 상품 ──
  {
    id: 'report_taekil',
    name: '택일 상세 풀이',
    description: '추천 날짜 세 곳이 좋은 이유와 시작하기 좋은 시간, 날짜마다 좋은 점과 아쉬운 점, 목적에 맞춘 조언까지 열어 봐요.',
    type: 'one_time',
    price: 990,
    grants: ['taekil:reading'],
    iosProductId: 'com.daldalsaju.report.taekil',
    androidProductId: 'report_taekil',
  },
];
