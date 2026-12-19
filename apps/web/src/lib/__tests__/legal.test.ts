/**
 * 웹 약관·처리방침 본문 — 문의처 우선순위(서버 SUPPORT_EMAIL → 사업자 이메일), 위탁·국외 이전 목록, 공지 통로 문구.
 */
import { describe, expect, it } from 'vitest';
import { BUSINESS, HOSTING_PROVIDER, bizInfoCheckUrl, footerBusinessRows, webPrivacy, webRefund, webTerms, type BusinessInfo } from '../legal';

const EMPTY: BusinessInfo = { ...BUSINESS, NAME: '', REPRESENTATIVE: '', REG_NO: '', MAIL_ORDER_NO: '', ADDRESS: '', EMAIL: '', PHONE: '', PRIVACY_OFFICER: '' };
const text = (body: string[]) => body.join('\n');

describe('문의처', () => {
  it('서버 SUPPORT_EMAIL 이 있으면 사업자 이메일보다 먼저 쓴다', () => {
    const b = { ...EMPTY, EMAIL: 'biz@example.com' };
    expect(text(webTerms(b, 'help@example.com').body)).toContain('이메일(help@example.com)');
    expect(text(webTerms(b, 'help@example.com').body)).not.toContain('이메일(biz@example.com)'); // 사업자 정보 줄에는 사업자 이메일이 그대로 나온다
    expect(text(webPrivacy(b, 'help@example.com').body)).toContain('이메일(help@example.com)');
  });

  it('서버 값이 없으면 사업자 이메일, 둘 다 없으면 화면 안내', () => {
    expect(text(webTerms({ ...EMPTY, EMAIL: 'biz@example.com' }, null).body)).toContain('이메일(biz@example.com)');
    expect(text(webTerms(EMPTY).body)).toContain('서비스 안의 문의 안내');
  });
});

describe('처리방침', () => {
  it('위탁·국외 이전에 FCM 과 AdMob 이 있고, 공유에는 이름을 넣지 않는다고 적는다', () => {
    const body = text(webPrivacy(EMPTY).body);
    expect(body).toContain('Firebase Cloud Messaging');
    expect(body).toContain('AdMob');
    expect(body).toContain('이름과 생년월일, 태어난 시각은 공유하지 않습니다');
  });

  it('카카오 로그인으로 받는 항목과 카카오톡 채널 광고성 정보 수신·거부 방법, 2026-12-12 개정 이력을 적는다', () => {
    const body = text(webPrivacy(EMPTY, 'help@example.com').body);
    expect(body).toContain('카카오 회원번호, 닉네임, 카카오계정 이메일');
    expect(body).toContain('카카오가 확인한 주소만');
    expect(body).toContain('9. 카카오톡 채널과 광고성 정보(선택)');
    expect(body).toContain('카카오톡에서 채널을 차단하거나 이메일(help@example.com)로 수신 거부를 요청');
    expect(body).toContain('2026-12-12 카카오 로그인으로 받는 항목(이메일)과 카카오톡 채널 광고성 정보 수신(선택) 추가');
    // 번호가 밀린 뒤에도 보호책임자 항목이 마지막 번호다
    expect(text(webPrivacy({ ...EMPTY, PRIVACY_OFFICER: '홍길동' }).body)).toContain('13. 개인정보 보호책임자: 홍길동');
    const terms = text(webTerms(EMPTY, 'help@example.com').body);
    expect(terms).toContain('카카오톡 채널 추가를 선택한 이용자에게는 채널 메시지로');
    expect(terms).toContain('채널을 차단하거나 이메일(help@example.com)로 요청하면 더 이상 보내지 않습니다');
  });

  it('문의하기로 받는 항목과 보관 기간, 2026-12-13 개정 이력(시행일 순서)을 적는다', () => {
    const body = text(webPrivacy(EMPTY).body);
    expect(body).toContain('⑦ 문의하기를 쓰면 문의 유형과 내용, 답변 알림을 받을 이메일(선택), 관련 결제(선택)');
    expect(body).toContain('처리를 마친 날부터 3년이 지나면 삭제하고, 그 전이라도 탈퇴하면 바로 삭제합니다');
    expect(body).toContain('문의 답변 안내 메일 발송');
    const history = body.slice(body.indexOf('개정 이력:'));
    expect(history.indexOf('2026-12-12')).toBeLessThan(history.indexOf('2026-12-13 문의하기로 받는 항목'));
    expect(history.indexOf('2026-12-13 문의하기로 받는 항목')).toBeLessThan(history.indexOf('2026-12-14'));
  });

  it('쿠키 없는 방문 통계(Cloudflare Web Analytics)와 2026-12-19 개정 이력을 적는다', () => {
    const body = text(webPrivacy(EMPTY).body);
    expect(body).toContain('Cloudflare, Inc.(Cloudflare Web Analytics)가 쿠키 없이 방문 페이지, 들어온 경로, 브라우저 정보를 모으며');
    expect(body).toContain('2026-12-19 쿠키 없는 방문 통계(Cloudflare Web Analytics) 추가');
  });

  it('약관·처리방침 변경은 화면 위쪽 공지로 알린다고 적는다', () => {
    expect(text(webTerms(EMPTY).body)).toContain('서비스 화면 위쪽의 공지로 알립니다');
    expect(text(webPrivacy(EMPTY).body)).toContain('서비스 화면 위쪽의 공지로 알립니다');
  });
});

describe('청약 철회·환불 규정', () => {
  it('이용약관 제5조·제6조를 그대로 담고 다른 조항은 넣지 않는다', () => {
    const terms = webTerms(EMPTY, 'help@example.com').body;
    const refund = webRefund(EMPTY, 'help@example.com').body;
    expect(refund).toContain(terms.find((p) => p.startsWith('제5조')));
    expect(refund).toContain(terms.find((p) => p.startsWith('제6조')));
    expect(refund.some((p) => p.startsWith('제4조') || p.startsWith('제7조'))).toBe(false);
    expect(text(refund)).toContain('이메일(help@example.com)');
  });
});

describe('화면 하단 사업자 정보 줄', () => {
  it('항목 묶음마다 한 줄씩 나누고, 값이 없는 줄은 뺀다', () => {
    const rows = footerBusinessRows({ ...EMPTY, NAME: '예시상사', REPRESENTATIVE: '홍길동', REG_NO: '123-45-67890', ADDRESS: '서울특별시 예시구 예시로 1', EMAIL: 'help@example.com' });
    expect(rows).toEqual([
      { key: 'name', text: '상호 예시상사 · 대표자 홍길동' },
      { key: 'reg', text: '사업자등록번호 123-45-67890' },
      { key: 'address', text: '주소 서울특별시 예시구 예시로 1' },
      { key: 'contact', text: '이메일 help@example.com' },
      { key: 'hosting', text: HOSTING_PROVIDER },
    ]);
  });

  it('사업자 정보가 하나도 없으면 호스팅 줄도 내지 않는다', () => {
    expect(footerBusinessRows(EMPTY)).toEqual([]);
  });
});

describe('사업자정보 확인 링크', () => {
  it('사업자등록번호가 10자리일 때만 공정위 공개 페이지 주소를 만든다', () => {
    expect(bizInfoCheckUrl({ ...EMPTY, REG_NO: '123-45-67890' })).toBe('https://www.ftc.go.kr/bizCommPop.do?wrkr_no=1234567890');
    expect(bizInfoCheckUrl(EMPTY)).toBeNull();
    expect(bizInfoCheckUrl({ ...EMPTY, REG_NO: '123-45' })).toBeNull();
  });
});
