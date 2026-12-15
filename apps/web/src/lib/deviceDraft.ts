/**
 * 이 기기에 입력해 둔 생년월일(birthDraft)을 '내 사주' 대신 써도 되는지 — 가입하지 않은 방문자·게스트에게만 쓴다.
 * 로그인한 회원은 계정에 저장한 사주만 쓴다(2026-12-15 운영자 지적): 마이에는 '저장한 사주 0'인데 점통·오늘의 운세가
 * 기기에 남은 입력값으로 결과를 보여 주면, 누구의 사주로 본 것인지 알 수 없다.
 * 토스 빌드는 예외다: 로그인이 화면 없이 자동으로 이뤄져 '가입하는 순간'이 없으므로 예전처럼 기기 입력값을 쓴다.
 * 방금 직접 넣은 값을 이어서 보는 화면(/confirm, /result, /summary)과 입력 폼의 '입력값 기억'은 이 함수를 쓰지 않는다.
 */
import { api } from './api';
import { draftProfileFields, type BirthDraft } from './birth';
import { FORTUNE_DRAW_KEY } from './fortuneDraw';
import { IS_TOSS } from './platform';
import { isMember, useSession } from './session';
import { STORAGE_KEYS, storage } from './storage';
import { TAROT_DRAFT_KEY } from './tarot';
import { TOJEONG_BIRTH_KEY } from './tojeong';

export function deviceDraft(): BirthDraft | null {
  if (!IS_TOSS && isMember(useSession.getState().user)) return null;
  return storage.getJSON<BirthDraft>(STORAGE_KEYS.birthDraft);
}

/**
 * 로그인·가입 직후 — 가입 전에 이 기기에서 넣은 생년월일이 있고 계정에 저장한 사주가 하나도 없으면 내 사주(본인)로 저장한다.
 * 결과를 먼저 보고 가입한 사람이 같은 생년월일을 다시 넣지 않게 하려는 것이다. 로그아웃 때 입력값을 지우므로(clearDeviceSaju)
 * 여기에 남아 있는 값은 로그인하기 전에 이 기기에서 넣은 값이다. 이미 저장한 사주가 있는 계정에는 아무것도 더하지 않는다.
 * 입력값은 지우지 않는다(/result 로 돌아가는 흐름이 이 값을 쓴다). 실패해도 로그인은 그대로 이어 간다.
 */
export async function adoptDeviceDraft(): Promise<void> {
  const draft = storage.getJSON<BirthDraft>(STORAGE_KEYS.birthDraft);
  if (!draft?.dto) return;
  try {
    const list = await api.profiles();
    if (list.length === 0) await api.createProfile({ ...draftProfileFields(draft.form?.name ?? '', list), birth: draft.dto });
  } catch {
    // 저장하지 못해도 로그인은 끝낸다 — 마이의 '나(본인) 등록하기'로 다시 넣을 수 있다
  }
}

/**
 * 로그아웃·탈퇴 때 — 이 기기에 남은 개인 입력값을 지워 다음에 이 기기를 쓰는 사람에게 보이지 않게 한다:
 * 생년월일 입력값, 오늘 뽑은 운세, 토정비결에 넣은 생년월일, 쓰던 타로 질문, 상담 맞춤 정보, 마지막으로 고른 사주, 마지막 꿈풀이.
 * 화면 테마·글자 크기·기기 식별값·최근 로그인 방법·진행 중인 결제 정보는 남긴다.
 */
export function clearDeviceSaju() {
  for (const key of [STORAGE_KEYS.birthDraft, FORTUNE_DRAW_KEY, TOJEONG_BIRTH_KEY, TAROT_DRAFT_KEY, STORAGE_KEYS.chatContext, STORAGE_KEYS.activeProfile]) storage.remove(key);
  try {
    // 마지막 꿈풀이(꿈 내용 포함)는 탭을 닫을 때까지 sessionStorage 에 있다 — pages/DreamPages.tsx 의 LAST_RESULT_KEY
    window.sessionStorage.removeItem('yd.dreamLast');
  } catch {
    // 저장소를 쓸 수 없는 환경
  }
}
