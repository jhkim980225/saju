/**
 * 고객센터 Gmail 에 새 메일이 오면 Discord 채널에 알린다(Google Apps Script).
 *
 * 고객센터 Gmail 계정으로 script.google.com 에 새 프로젝트를 만들고 이 파일 내용을 붙여 넣어 쓴다.
 * 서버(Worker)는 Gmail 을 읽을 수 없어서, 메일함이 있는 Google 계정 안에서 5분마다 확인하는 방식이다.
 *
 * 설정
 *  1. 프로젝트 설정 > 스크립트 속성에 DISCORD_WEBHOOK_URL 을 넣는다(Discord 채널 설정 > 연동 > 웹후크 주소).
 *     웹후크 주소는 비밀 값이다. 이 파일이나 저장소에 적지 않는다.
 *  2. 편집기에서 install 을 한 번 실행하고 Gmail 읽기·외부 요청 권한을 허용한다.
 *     5분마다 checkInbox 가 돌도록 트리거를 만들고, Discord 에 연결 확인 글을 하나 보낸다.
 *
 * 알림에는 메일 건수만 넣는다. 보낸 사람·제목·본문은 넣지 않는다(운영 알림에 개인정보를 남기지 않는 규칙, docs/features/ops.md).
 */

const ALERT_PREFIX = '[달달사주]';
/** 홍보·소셜 탭 메일은 세지 않는다 */
const SEARCH = 'in:inbox -category:promotions -category:social';

function postToDiscord(content) {
  const url = PropertiesService.getScriptProperties().getProperty('DISCORD_WEBHOOK_URL');
  if (!url || url.indexOf('https://') !== 0) throw new Error('스크립트 속성 DISCORD_WEBHOOK_URL 이 없거나 https 주소가 아니에요');
  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ content: ALERT_PREFIX + ' ' + content }),
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  if (code >= 300) throw new Error('Discord 전송 실패: HTTP ' + code);
}

/** 지난 확인 뒤에 받은 메일 수를 세어 알린다. 전송이 실패하면 확인 시각을 넘기지 않아 다음 실행에서 다시 알린다 */
function checkInbox() {
  const props = PropertiesService.getScriptProperties();
  const now = Date.now();
  const last = Number(props.getProperty('LAST_CHECK_MS')) || now - 10 * 60 * 1000;
  const me = Session.getEffectiveUser().getEmail().toLowerCase();

  // after: 는 초 단위이고 날짜 경계가 거칠어서, 넓게 찾은 뒤 메일 시각으로 다시 거른다
  const threads = GmailApp.search(SEARCH + ' after:' + Math.floor(last / 1000 - 60), 0, 100);
  let count = 0;
  threads.forEach(function (thread) {
    thread.getMessages().forEach(function (m) {
      const at = m.getDate().getTime();
      if (at > last && at <= now && m.getFrom().toLowerCase().indexOf(me) === -1) count++;
    });
  });

  if (count > 0) postToDiscord('고객센터 메일함에 새 메일 ' + count + '건이 왔어요. Gmail 에서 확인해 주세요.');
  props.setProperty('LAST_CHECK_MS', String(now));
}

/** 처음 한 번 실행: 5분 트리거를 다시 만들고 연결 확인 글을 보낸다 */
function install() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'checkInbox') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('checkInbox').timeBased().everyMinutes(5).create();
  PropertiesService.getScriptProperties().setProperty('LAST_CHECK_MS', String(Date.now()));
  postToDiscord('고객센터 메일 알림을 연결했어요. 새 메일이 오면 5분 안에 여기로 알려 드려요.');
}
