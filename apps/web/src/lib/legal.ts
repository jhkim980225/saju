/**
 * 웹·앱(Capacitor) 이용약관 · 개인정보 처리방침 — pages/MiscPages 의 LegalPage 가 쓴다.
 * 토스 미니앱은 따로 쓴 src/toss/legal.ts 를 쓴다(해요체, 토스 인앱결제 기준).
 *
 * ⚠ 법률 검토를 받지 않은 초안이다. 운영자가 사업자 정보를 채우고, 출시 뒤에라도 검토를 받는다.
 *
 * 사업자 정보·시행일은 빌드 설정 apps/web/.env 의 VITE_BIZ_* 로 채운다(저장소에 올리지 않는 파일).
 * 문의처는 서버 GET /config 의 supportEmail(SUPPORT_EMAIL)이 있으면 그 값, 없으면 VITE_BIZ_EMAIL 이다(결제 내역·비밀번호 찾기 화면과 같은 규칙).
 * 비어 있는 값은 화면에 자리표시자를 띄우지 않고 그 항목을 빼고 보여 준다.
 */
export interface LegalDoc {
  title: string;
  body: string[];
}

type BizKey = 'NAME' | 'REPRESENTATIVE' | 'REG_NO' | 'MAIL_ORDER_NO' | 'ADDRESS' | 'EMAIL' | 'PHONE' | 'PRIVACY_OFFICER' | 'EFFECTIVE_DATE';
export type BusinessInfo = Record<BizKey, string>;

/**
 * 지금 문서의 시행일 — VITE_BIZ_EFFECTIVE_DATE 가 없을 때 쓴다. 가장 늦은 개정의 시행일이다.
 * 2026-11-25 처음 게시, 2026-12-12 개정(카카오 로그인 이메일, 카카오톡 채널 광고성 정보 수신), 2026-12-13 개정(문의하기로 받는 항목과 보관 기간),
 * 2026-12-14 개정(궁합 초대로 공유되는 정보), 2026-12-19 개정(쿠키 없는 방문 통계 Cloudflare Web Analytics).
 * 개정마다 처리방침 끝의 개정 이력(PRIVACY_HISTORY)에 한 줄을 더한다. 개정 공지는 서버 SERVICE_NOTICES 로 띄운다
 */
const DEFAULT_EFFECTIVE_DATE = '2026-12-19';

/** 개인정보 처리방침 개정 이력 — 시행일 순 */
const PRIVACY_HISTORY = [
  '2026-11-25 처음 시행',
  '2026-12-12 카카오 로그인으로 받는 항목(이메일)과 카카오톡 채널 광고성 정보 수신(선택) 추가',
  '2026-12-13 문의하기로 받는 항목(문의 내용, 답변 알림을 받을 이메일)과 보관 기간 추가',
  '2026-12-13 이메일 발송을 맡기는 업체를 실제로 쓰는 Cloudflare, Inc. 로 바로잡음',
  '2026-12-14 궁합 초대 링크로 상대에게 보이는 정보 추가',
  '2026-12-19 쿠키 없는 방문 통계(Cloudflare Web Analytics) 추가',
];

const env = import.meta.env as Record<string, string | undefined>;
const read = (key: BizKey): string => (env[`VITE_BIZ_${key}`] ?? '').trim();

/** 호스팅 서비스 제공자 — 전자상거래법의 사이버몰 표시 사항. 사업자 정보가 보이는 곳 끝에 붙인다 */
export const HOSTING_PROVIDER = '호스팅 서비스 제공자 Cloudflare, Inc.';

/** apps/web/.env 에서 읽은 사업자 정보(없으면 빈 문자열) */
export const BUSINESS: BusinessInfo = {
  NAME: read('NAME'),
  REPRESENTATIVE: read('REPRESENTATIVE'),
  REG_NO: read('REG_NO'),
  MAIL_ORDER_NO: read('MAIL_ORDER_NO'),
  ADDRESS: read('ADDRESS'),
  EMAIL: read('EMAIL'),
  PHONE: read('PHONE'),
  PRIVACY_OFFICER: read('PRIVACY_OFFICER'),
  EFFECTIVE_DATE: read('EFFECTIVE_DATE') || DEFAULT_EFFECTIVE_DATE,
};

/** "상호 ○○ · 대표자 ○○ …" — 값이 있는 항목만 잇는다. 하나도 없으면 null */
export function businessLine(b: BusinessInfo = BUSINESS, keys: BizKey[] = ['NAME', 'REPRESENTATIVE', 'REG_NO', 'MAIL_ORDER_NO', 'ADDRESS', 'EMAIL', 'PHONE']): string | null {
  const label: Record<BizKey, string> = {
    NAME: '상호',
    REPRESENTATIVE: '대표자',
    REG_NO: '사업자등록번호',
    MAIL_ORDER_NO: '통신판매업 신고번호',
    ADDRESS: '주소',
    EMAIL: '이메일',
    PHONE: '전화',
    PRIVACY_OFFICER: '개인정보 보호책임자',
    EFFECTIVE_DATE: '시행일',
  };
  const parts = keys.filter((k) => b[k]).map((k) => `${label[k]} ${b[k]}`);
  return parts.length ? parts.join(' · ') : null;
}

/**
 * 화면 하단 사업자 정보를 줄 단위로 — 한 줄로 이으면 좁은 화면에서 주소·번호 중간이 끊겨 읽기 어렵다.
 * 상호·대표자 / 사업자등록번호·통신판매업 신고번호 / 주소 / 이메일·전화 / 호스팅 서비스 제공자. 값이 없는 줄은 뺀다. 사업자 정보가 하나도 없으면 빈 배열.
 * key 는 화면이 줄을 구분할 때 쓴다(예: 'reg' 줄 끝에 사업자정보 확인 링크를 붙인다).
 */
export function footerBusinessRows(b: BusinessInfo = BUSINESS): { key: 'name' | 'reg' | 'address' | 'contact' | 'hosting'; text: string }[] {
  if (!businessLine(b)) return [];
  const rows: { key: 'name' | 'reg' | 'address' | 'contact' | 'hosting'; text: string | null }[] = [
    { key: 'name', text: businessLine(b, ['NAME', 'REPRESENTATIVE']) },
    { key: 'reg', text: businessLine(b, ['REG_NO', 'MAIL_ORDER_NO']) },
    { key: 'address', text: businessLine(b, ['ADDRESS']) },
    { key: 'contact', text: businessLine(b, ['EMAIL', 'PHONE']) },
    { key: 'hosting', text: HOSTING_PROVIDER },
  ];
  return rows.filter((r): r is { key: (typeof rows)[number]['key']; text: string } => Boolean(r.text));
}

/** 문의 이메일 — 서버 SUPPORT_EMAIL 이 먼저, 없으면 사업자 이메일 */
const contactEmail = (b: BusinessInfo, supportEmail?: string | null) => supportEmail?.trim() || b.EMAIL;
/** 문의처 문구 — 이메일이 있으면 주소, 없으면 화면 안내 */
const contactText = (email: string) => (email ? `이메일(${email})` : '서비스 안의 문의 안내');

export function webTerms(b: BusinessInfo = BUSINESS, supportEmail?: string | null): LegalDoc {
  const contact = () => contactText(contactEmail(b, supportEmail));
  const biz = businessLine(b);
  return {
    title: '이용약관',
    body: [
      '제1조(목적) 이 약관은 달달사주(이하 "서비스")가 웹사이트(daldalsaju.com)와 모바일 앱으로 제공하는 사주·운세·타로 콘텐츠와 관련 서비스의 이용 조건과 절차, 운영자와 이용자의 권리·의무를 정합니다.',
      '제2조(서비스의 성격) 서비스의 사주·운세·타로 콘텐츠는 재미와 자기 이해를 위한 참고 정보입니다. 과학적으로 검증된 예측이 아니며, 의료·법률·투자 자문을 대신하지 않습니다. 중요한 결정은 해당 분야 전문가와 상의해 주십시오.',
      '제3조(계정) ① 가입하지 않아도 기기마다 임시 계정(게스트)으로 무료 기능을 이용할 수 있습니다. ② 유료 콘텐츠를 구매하려면 이메일 또는 제공되는 소셜 계정으로 가입해야 합니다. 게스트로 저장한 사주와 기록은 가입하거나 로그인할 때 계정으로 옮겨집니다. ③ 이용자는 자신의 계정 정보를 안전하게 관리해야 하며, 다른 사람에게 계정을 빌려주거나 양도할 수 없습니다.',
      '제4조(유료 콘텐츠와 결제) ① 유료 리포트, 타로 상세 풀이, 택일 상세 풀이, AI 상담 질문권(이하 "유료 콘텐츠")은 결제가 확인되면 바로 제공하는 디지털 콘텐츠입니다. ② 웹에서는 결제대행 서비스 그로블(groble.im)의 결제창으로, 앱에서는 각 앱스토어(Apple App Store, Google Play)의 인앱결제로 결제합니다. 가격은 구매 화면에 부가세를 포함해 표시합니다. ③ 리포트는 구매할 때 고른 사주를 기준으로 만들고, 구매한 리포트는 마이 > 내 리포트 보관함에서 다시 볼 수 있습니다.',
      '제5조(청약 철회와 환불) ① 구매한 날부터 7일 안에, 아직 열어 보지 않은 유료 콘텐츠는 청약을 철회할 수 있습니다. ② 열람(제공)이 시작된 유료 콘텐츠는 「전자상거래 등에서의 소비자보호에 관한 법률」 제17조 제2항에 따라 청약 철회가 제한될 수 있습니다. 구매 전에 무료 풀이로 내용을 미리 확인할 수 있습니다. ③ AI 상담 질문권은 쓰지 않은 유상 질문권만큼 환불을 요청할 수 있습니다. 함께 받은 무상 질문권은 환불 대상이 아닙니다. ④ 콘텐츠가 표시·광고한 내용과 다르거나 결제했는데 콘텐츠가 열리지 않으면, 받은 날부터 3개월 안에(그 사실을 안 날부터 30일 안에) 환불을 요청할 수 있습니다. ⑤ 미성년자가 법정대리인의 동의 없이 결제한 경우, 미성년자 본인 또는 법정대리인은 그 결제를 취소할 수 있습니다. ⑥ 환불이 끝나면 해당 콘텐츠와 함께 받은 질문권은 회수됩니다.',
      `제6조(환불 절차) ① 웹 결제: ${contact()}로 가입한 이메일과 결제한 상품을 알려 주시면 확인한 뒤 그로블을 통해 환불합니다. ② 앱 결제: 각 앱스토어의 환불 정책과 절차를 따릅니다. ③ 결제했는데 콘텐츠가 열리지 않으면 잠시 뒤 다시 열어 주십시오. 그래도 열리지 않으면 ${contact()}로 알려 주십시오. ④ 환불 요청은 받은 날부터 7영업일 안에 처리합니다.`,
      `제7조(무료 기능과 광고) ① 오늘의 운세, 사주 풀이, 띠별·별자리 운세, 꿈해몽, 토정비결 등은 무료로 제공합니다. ② 무료 화면에는 광고가 표시될 수 있습니다. ③ 카카오 로그인 동의 화면에서 달달사주 카카오톡 채널 추가를 선택한 이용자에게는 채널 메시지로 새 콘텐츠·이벤트 등 광고성 정보를 보낼 수 있습니다. 선택하지 않아도 서비스 이용에 제한이 없으며, 카카오톡에서 채널을 차단하거나 ${contact()}로 요청하면 더 이상 보내지 않습니다.`,
      '제8조(생성형 AI) AI 상담, AI 꿈풀이, 유료 타로 이야기, 유료 리포트 문장 다듬기, 택일 상세 풀이는 사주 계산 결과와 서비스가 쓴 해석을 바탕으로 생성형 AI가 답하거나 문장을 다듬습니다. 사실과 다르거나 부정확한 표현이 섞일 수 있으니 참고용으로 읽어 주십시오.',
      '제9조(이용자의 의무) 이용자는 다음 행위를 해서는 안 됩니다. ① 다른 사람의 정보를 그 사람의 동의 없이 입력해 풀이를 받는 행위 ② 자동화된 수단으로 콘텐츠를 대량으로 수집하거나 서비스에 과도한 부하를 주는 행위 ③ 결제·환불 절차를 악용하는 행위 ④ 서비스의 콘텐츠를 운영자의 허락 없이 복제·배포하거나 상업적으로 이용하는 행위.',
      '제10조(탈퇴와 데이터 삭제) 회원은 언제든지 마이 > 설정 > 탈퇴하기에서 탈퇴할 수 있습니다. 탈퇴하면 저장한 사주와 풀이·상담·타로 기록을 바로 삭제하며, 구매한 콘텐츠를 다시 볼 수 없습니다. 결제 기록은 관련 법령에 따라 5년 동안 누구의 것인지 알 수 없게 바꿔 보관합니다.',
      '제11조(서비스의 변경과 중단) 운영자는 콘텐츠와 기능을 바꾸거나, 설비 점검·장애·운영상의 이유로 서비스를 일시 중단할 수 있습니다. 유료 콘텐츠에 영향을 주는 변경이나 서비스 종료는 미리 서비스 안에 알리며, 이미 구매한 콘텐츠를 제공할 수 없게 되면 관련 법령에 따라 환불합니다.',
      '제12조(책임의 한계) 운영자는 이용자가 콘텐츠를 참고해 내린 결정의 결과를 책임지지 않습니다. 다만 운영자의 고의나 중대한 과실로 생긴 손해는 관련 법령에 따라 책임집니다.',
      '제13조(약관의 변경) 운영자는 관련 법령을 어기지 않는 범위에서 약관을 바꿀 수 있습니다. 바꿀 때는 적용일 7일 전부터(이용자에게 불리한 변경은 30일 전부터) 바뀌는 내용과 적용일을 서비스 화면 위쪽의 공지로 알립니다.',
      `제14조(문의와 분쟁 해결) 이용 중 불편한 점이나 환불 문의는 ${contact()}로 보내 주십시오. 서비스와 이용자 사이의 분쟁은 대한민국 법을 따르며, 소송은 민사소송법에 따른 관할 법원에 제기합니다.`,
      ...(biz ? [`사업자 정보: ${biz}`] : []),
      `시행일: ${b.EFFECTIVE_DATE}`,
    ],
  };
}

export function webPrivacy(b: BusinessInfo = BUSINESS, supportEmail?: string | null): LegalDoc {
  const email = contactEmail(b, supportEmail);
  const officer = [b.PRIVACY_OFFICER || b.REPRESENTATIVE, email && `이메일 ${email}`, b.PHONE && `전화 ${b.PHONE}`].filter(Boolean).join(' · ');
  return {
    title: '개인정보 처리방침',
    body: [
      '달달사주(이하 "서비스")는 「개인정보 보호법」에 따라 이용자의 개인정보를 보호하고 관련 고충을 처리하기 위해 다음과 같이 처리방침을 둡니다.',
      '1. 처리하는 개인정보: ① 회원: 이메일, 비밀번호(되돌릴 수 없게 암호화한 값), 닉네임, 소셜 로그인을 쓰면 해당 서비스가 주는 식별값과 이메일(카카오 로그인은 카카오 회원번호, 닉네임, 카카오계정 이메일이며, 이메일은 제공에 동의하고 카카오가 확인한 주소만 받습니다) ② 사주 계산: 직접 입력한 이름(별명), 생년월일, 태어난 시각, 성별, 태어난 곳, 관계(본인·가족 등) ③ 이용 기록: AI 상담 질문, 꿈 내용, 타로 질문과 결과, 구매한 리포트 ④ 결제: 주문 상품, 금액, 결제대행사의 결제 번호(카드번호 등 결제수단 정보는 받지 않습니다) ⑤ 게스트: 기기 식별값 ⑥ 앱 알림에 동의하면 푸시 토큰 ⑦ 문의하기를 쓰면 문의 유형과 내용, 답변 알림을 받을 이메일(선택), 관련 결제(선택).',
      '2. 이용 목적: 사주 계산과 풀이 제공, 저장한 사주와 구매한 콘텐츠 보관, 결제 확인과 환불 처리, 문의 대응, 부정 이용 방지, (동의한 경우) 오늘의 운세 알림 발송, (카카오톡 채널 추가를 선택한 경우) 새 콘텐츠·이벤트 등 광고성 정보 전송, 서비스 개선을 위한 이용 통계 확인.',
      '3. 보유 기간과 파기: 탈퇴하면 계정과 저장한 사주, 풀이·상담·타로 기록을 바로 삭제합니다. 결제 기록은 「전자상거래 등에서의 소비자보호에 관한 법률」에 따라 5년 동안 누구의 것인지 알 수 없게 바꿔 보관한 뒤 삭제합니다. 문의 내용과 답변, 답변 알림을 받을 이메일은 처리를 마친 날부터 3년이 지나면 삭제하고, 그 전이라도 탈퇴하면 바로 삭제합니다. 장애 복구용 데이터베이스 복원 지점에는 삭제 전 데이터가 최대 30일 동안 남아 있다가 자동으로 사라집니다. 전자 파일은 복구할 수 없는 방법으로 삭제합니다.',
      '4. 제3자 제공: 법령에 근거가 있는 경우를 빼고 이용자의 개인정보를 제3자에게 제공하지 않습니다. 다만 궁합 초대 링크로 궁합을 보면, 링크를 받은 사람이 동의한 경우에 한해 두 사람의 사주로 계산한 궁합 결과(점수·풀이)와 각자 적은 이름(선택)이 상대에게 보입니다. 생년월일·태어난 시각·사주 원국은 상대에게 보이지 않으며, 받은 사람은 언제든 공유를 그만둘 수 있고 초대한 사람은 초대를 지울 수 있습니다.',
      '5. 처리 위탁: ① Cloudflare, Inc.: 서버 운영과 데이터 저장 ② Anthropic, PBC: 생성형 AI 응답 생성 ③ 그로블(groble.im): 웹 결제 처리(결제창에서 구매자가 입력하는 정보는 그로블이 직접 처리합니다) ④ Cloudflare, Inc.(Cloudflare Email Service): 가입 인증번호, 비밀번호 재설정 메일과 문의 답변 안내 메일 발송 ⑤ 앱 알림에 동의한 경우 Google LLC(Firebase Cloud Messaging): 오늘의 운세 알림 발송 ⑥ 앱 보상형 광고를 보는 경우 Google LLC(AdMob): 광고 표시와 시청 보상 확인 ⑦ 이용 통계·광고 측정을 쓰는 경우 Google LLC, Meta Platforms, Inc., 주식회사 카카오 ⑧ 카카오톡 채널 추가를 선택한 경우 주식회사 카카오: 카카오톡 채널 메시지 발송.',
      '6. 국외 이전: ① Cloudflare, Inc.(미국): 위 1번의 정보 전부 / 서비스 이용 시 네트워크로 전송 / 서버 운영과 데이터 저장 / 탈퇴 또는 위 3번의 기간까지 ② Anthropic, PBC(미국): AI 상담 질문, 꿈 내용, 타로 질문, 사주 계산 결과와 리포트 초안(풀이 문장에 들어간 이름·별명 포함) / AI 기능을 이용할 때 네트워크로 전송 / 응답 생성 / Anthropic 의 상업용 약관에 따라 모델 학습에 쓰지 않으며 정해진 기간이 지나면 삭제 ③ 앱 알림에 동의한 경우 Google LLC(미국, Firebase Cloud Messaging): 푸시 토큰과 알림 내용(대표 사주의 이름·별명과 오늘의 운세 한 줄) / 매일 아침 알림을 보낼 때 네트워크로 전송 / 알림 발송 / 알림을 끄거나 탈퇴하면 토큰 삭제 ④ 앱 보상형 광고를 보는 경우 Google LLC(미국, AdMob): 광고 식별자, 서비스 회원 번호(보상 확인용) / 광고를 볼 때 네트워크로 전송 / 광고 표시와 보상 확인 / Google 정책에 따름 ⑤ 이용 통계·광고 측정을 쓰는 경우 Google LLC·Meta Platforms, Inc.(미국): 쿠키·온라인 식별자와 이용 기록 / 이용 시점에 네트워크로 전송 / 이용 통계 분석과 광고 성과 측정. 국외 이전을 원하지 않으면 AI 기능을 쓰지 않거나(②), 앱 알림을 끄거나(③), 보상형 광고를 보지 않거나(④), 브라우저에서 쿠키를 거부하거나(⑤), 탈퇴할 수 있습니다. 다만 ①을 거부하면 서비스를 이용할 수 없습니다.',
      '7. 행태정보와 쿠키: 이용 통계 분석, 광고 성과 측정, 맞춤형 광고를 위해 방문 페이지·이용 이벤트·쿠키·광고 식별자·기기 정보를 자동으로 수집할 수 있습니다. 수집·처리 사업자는 Google LLC(Google Analytics, AdSense), Meta Platforms, Inc.(Meta 픽셀), 주식회사 카카오(카카오 픽셀, 애드핏)이고, 보유 기간은 각 사업자 정책에 따라 최대 14개월입니다. 방문 수를 세기 위해 Cloudflare, Inc.(Cloudflare Web Analytics)가 쿠키 없이 방문 페이지, 들어온 경로, 브라우저 정보를 모으며, 이 정보로 개인을 알아보지 않습니다. 사주 입력 정보와 계정 정보는 이들 사업자에게 제공하지 않습니다. 브라우저 설정에서 쿠키 저장을 거부하거나 삭제할 수 있고, 맞춤형 광고는 Google 광고 설정·Meta 광고 기본 설정에서 끌 수 있습니다.',
      '8. 카카오톡 공유: 공유하면 결과 제목(사주 풀이의 별칭 등)·요약·링크가 주식회사 카카오를 통해 전달됩니다. 이름과 생년월일, 태어난 시각은 공유하지 않습니다.',
      `9. 카카오톡 채널과 광고성 정보(선택): 카카오 로그인 동의 화면에서 달달사주 카카오톡 채널 추가를 선택하면 채널이 카카오톡 친구로 추가되고, 채널 메시지로 새 콘텐츠·이벤트 등 광고성 정보를 받습니다. 선택 항목이므로 동의하지 않아도 로그인과 서비스 이용에 제한이 없습니다. 채널 친구 관계와 메시지 발송은 주식회사 카카오의 카카오톡 채널 서비스에서 처리합니다. 광고성 메시지에는 (광고) 표시를 하고, 오후 9시부터 다음 날 오전 8시까지는 보내지 않습니다. 받기를 원하지 않으면 카카오톡에서 채널을 차단하거나 ${contactText(email)}로 수신 거부를 요청해 주십시오. 차단하면 그때부터 받지 않으며, 요청은 지체 없이 처리합니다.`,
      `10. 이용자의 권리와 행사 방법: 이용자는 언제든지 자신의 개인정보를 열람하고, 고치고, 삭제나 처리 정지를 요구할 수 있습니다. 저장한 사주는 마이 화면에서 바로 고치거나 지울 수 있고, 모든 정보는 마이 > 설정 > 탈퇴하기로 지울 수 있습니다. 그 밖의 요청은 ${contactText(email)}로 보내 주시면 지체 없이 처리합니다.`,
      '11. 만 14세 미만 아동: 서비스는 만 14세 미만 아동을 대상으로 하지 않습니다. 만 14세 미만 아동의 정보가 법정대리인의 동의 없이 수집된 사실을 알게 되면 바로 삭제합니다.',
      '12. 안전성 확보 조치: 비밀번호를 되돌릴 수 없게 암호화해 저장하고, 모든 통신을 암호화(HTTPS)하며, 운영자 기능에 접근할 수 있는 사람과 수단을 최소한으로 제한합니다.',
      ...(officer ? [`13. 개인정보 보호책임자: ${officer}`] : []),
      '개인정보 침해에 대한 신고나 상담은 개인정보침해신고센터(privacy.kisa.or.kr, 국번 없이 118), 개인정보분쟁조정위원회(kopico.go.kr, 1833-6972)에 할 수 있습니다.',
      `이 처리방침을 바꾸면 적용일 7일 전부터 서비스 화면 위쪽의 공지로 알립니다. 개정 이력: ${PRIVACY_HISTORY.join(' · ')}. 시행일: ${b.EFFECTIVE_DATE}`,
    ],
  };
}

/** 청약 철회·환불 규정 — 이용약관 제5조·제6조를 그대로 따로 보여 준다(문구를 두 곳에서 따로 고치지 않게) */
export function webRefund(b: BusinessInfo = BUSINESS, supportEmail?: string | null): LegalDoc {
  const terms = webTerms(b, supportEmail).body;
  return {
    title: '청약 철회·환불 규정',
    body: ['이 규정은 이용약관 제5조(청약 철회와 환불)와 제6조(환불 절차)의 내용과 같습니다.', ...terms.filter((p) => p.startsWith('제5조') || p.startsWith('제6조')), `시행일: ${b.EFFECTIVE_DATE}`],
  };
}

/**
 * 공정거래위원회 사업자정보 공개 페이지 주소 — 사업자등록번호(숫자 10자리)가 있을 때만.
 * 통신판매업자가 화면에 함께 표시하는 "사업자정보 확인" 링크다.
 */
export function bizInfoCheckUrl(b: BusinessInfo = BUSINESS): string | null {
  const digits = b.REG_NO.replace(/\D/g, '');
  return digits.length === 10 ? `https://www.ftc.go.kr/bizCommPop.do?wrkr_no=${digits}` : null;
}

/** supportEmail: 서버 GET /config 의 문의 이메일(있으면 사업자 이메일보다 먼저) */
export function webLegalDocs(supportEmail?: string | null): Record<'terms' | 'privacy' | 'refund', LegalDoc> {
  return { terms: webTerms(BUSINESS, supportEmail), privacy: webPrivacy(BUSINESS, supportEmail), refund: webRefund(BUSINESS, supportEmail) };
}
