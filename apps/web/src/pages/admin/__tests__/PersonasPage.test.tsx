/**
 * 관리자 페르소나 화면(/admin/personas) — 왼쪽 상담사 넷, 오른쪽 정의(유형·성격·답하는 순서·말투 규칙·말버릇·예시·정체를 밝히는 말·
 * 하지 않는 것·공통 규칙), 지시문 미리보기, 목록에 보이기(진은 항상 보임), 말투 점검 실행 전 확인과 결과 전문, 점검 기록 표의 판정과 전문 보기.
 * 숫자는 서버 판정을 그대로 보인다
 */
import { COUNSELOR_ORDER, COUNSELOR_PERSONAS, type AdminPersonaEvalDetailDto, type AdminPersonasDto, type PersonaEvalSummary } from '@saju/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminPersonasPage, evalIssues } from '../PersonasPage';

const mocks = vi.hoisted(() => ({ adminPersonas: vi.fn(), adminSetPersonaVisible: vi.fn(), adminRunPersonaEval: vi.fn(), adminPersonaEval: vi.fn() }));
vi.mock('@/lib/api', async (orig) => {
  const real = await orig<typeof import('@/lib/api')>();
  return { ...real, api: { ...real.api, ...mocks } };
});

const QUESTIONS = ['올해 이직해도 될까요?', '요즘 연인이랑 자주 다퉈요. 제가 문제일까요?'];
const summary = (over: Partial<PersonaEvalSummary> = {}): PersonaEvalSummary => ({
  questions: 2,
  answers: 2,
  failed: 0,
  registerOk: 2,
  hanja: 0,
  metaLeak: 0,
  insults: 0,
  claims: 0,
  lengthOk: 2,
  overSix: 0,
  habitDup: 0,
  markdown: 0,
  unknownGanzhi: 0,
  style: { clean: 2, fixed: 0, dropped: 0, rejected: 0 },
  habits: [
    { habit: '돌려 말하지 않을게', answers: 0 },
    { habit: '현실적으로 보면', answers: 0 },
  ],
  inputTokens: 100,
  outputTokens: 50,
  cacheReadTokens: 30,
  ...over,
});
const data = (over: Partial<AdminPersonasDto> = {}): AdminPersonasDto => ({
  generatedAt: Date.parse('2026-12-16T06:00:00Z'),
  aiEnabled: true,
  model: 'claude-haiku-test',
  common: '사주 상담 서비스 "달달사주"의 AI 상담사로서 답합니다. 공통 규칙 전문',
  evalQuestions: QUESTIONS,
  personas: COUNSELOR_ORDER.map((c) => ({
    counselor: c,
    persona: COUNSELOR_PERSONAS[c],
    visible: c !== 'do',
    alwaysVisible: c === 'jin',
    updatedAt: c === 'do' ? Date.parse('2026-12-16T05:00:00Z') : null,
    preview: `공통 규칙\n\n[상담사: ${COUNSELOR_PERSONAS[c].name}]\n\n[상담 대상: 이름]\n[사용자 사주 요약]`,
  })),
  evals: [
    { id: 'e2', counselor: 'jae', model: 'claude-haiku-test', ranAt: Date.parse('2026-12-16T05:30:00Z'), finishedAt: Date.parse('2026-12-16T05:30:20Z'), status: 'done', summary: summary({ registerOk: 1, overSix: 1, habits: [{ habit: '돌려 말하지 않을게', answers: 2 }, { habit: '현실적으로 보면', answers: 0 }] }) },
    { id: 'e1', counselor: 'jin', model: 'claude-haiku-test', ranAt: Date.parse('2026-12-16T04:00:00Z'), finishedAt: Date.parse('2026-12-16T04:00:20Z'), status: 'done', summary: summary() },
  ],
  ...over,
});
const detail = (id: string, counselor: 'jae' | 'jin'): AdminPersonaEvalDetailDto => ({
  ...data().evals.find((e) => e.id === id)!,
  id,
  counselor,
  answers: [
    {
      question: QUESTIONS[0]!,
      text: '돌려 말하지 않을게. 지금은 옮길 때가 아니야.',
      failure: null,
      checks: {
        registerMatched: 2,
        registerTotal: 2,
        wrongBanmal: false,
        registerOk: true,
        hanja: false,
        youWord: false,
        neoWord: false,
        metaLeak: false,
        insults: [],
        claims: 0,
        sentences: 2,
        paragraphs: 1,
        lengthOk: false,
        habits: { '돌려 말하지 않을게': 1 },
        habitDup: false,
        markdown: [],
        unknownGanzhi: [],
        style: 'clean',
        styleDropped: 0,
        styleTotal: 2,
      },
    },
    { question: QUESTIONS[1]!, text: null, failure: 'API 오류 529', checks: null },
  ],
});

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(createElement(QueryClientProvider, { client: qc }, createElement(MemoryRouter, null, createElement(AdminPersonasPage))));
}

beforeEach(() => {
  for (const f of Object.values(mocks)) f.mockReset();
  mocks.adminPersonas.mockResolvedValue(data());
});
afterEach(cleanup);

describe('관리자 페르소나 화면', () => {
  it('왼쪽 상담사 넷과 보이기 상태, 진의 정의와 공통 규칙·지시문 미리보기를 보인다', async () => {
    renderPage();
    const jin = await screen.findByRole('button', { name: '진, 정리형' });
    expect(jin).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '도, 분석형, 숨김' })).toBeInTheDocument();
    expect(screen.getByText(COUNSELOR_PERSONAS.jin.tagline)).toBeInTheDocument();
    expect(screen.getByText(`"${COUNSELOR_PERSONAS.jin.speech.selfIntro}"`)).toBeInTheDocument();
    for (const a of COUNSELOR_PERSONAS.jin.approach) expect(screen.getByText(a)).toBeInTheDocument();
    for (const a of COUNSELOR_PERSONAS.jin.avoid) expect(screen.getByText(a)).toBeInTheDocument();
    // 진은 끌 수 없다
    expect(screen.getByText('항상 보임')).toBeInTheDocument();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByText(/진은 기본 상담사라 끌 수 없어요/)).toBeInTheDocument();
    expect(screen.getByText('공통 규칙 전문 보기')).toBeInTheDocument();
    expect(screen.getByText('지시문 미리보기')).toBeInTheDocument();
    expect(screen.getByText(/\[사용자 사주 요약\]/)).toBeInTheDocument();
  });

  it('재를 고르면 재의 말투(반말)·말버릇이 보이고, 목록에 보이기를 끄면 서버에 보낸다', async () => {
    mocks.adminSetPersonaVisible.mockResolvedValue({ ...data().personas[1]!, visible: false });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '재, 팩폭형' }));
    expect(screen.getByText(COUNSELOR_PERSONAS.jae.tagline)).toBeInTheDocument();
    for (const h of COUNSELOR_PERSONAS.jae.speech.habits) expect(screen.getByText(h)).toBeInTheDocument();
    const toggle = screen.getByRole('switch', { name: '재 목록에 보이기' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(toggle);
    await waitFor(() => expect(mocks.adminSetPersonaVisible).toHaveBeenCalledWith('jae', false));
  });

  it('숨긴 상담사는 숨김 안내를 보인다', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '도, 분석형, 숨김' }));
    expect(screen.getByText(/지금 목록에서 숨겨져 있어요/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: '도 목록에 보이기' })).toHaveAttribute('aria-checked', 'false');
  });

  it('말투 점검은 호출 수를 확인받은 뒤 실행하고, 끝나면 답 전문을 연다', async () => {
    let finish!: (v: AdminPersonaEvalDetailDto) => void;
    mocks.adminRunPersonaEval.mockReturnValue(new Promise((r) => (finish = r)));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '재, 팩폭형' }));
    fireEvent.click(screen.getByRole('button', { name: /말투 점검 실행/ }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('실제 모델(claude-haiku-test)을 2번 불러요. 호출마다 비용이 들어요.')).toBeInTheDocument();
    expect(mocks.adminRunPersonaEval).not.toHaveBeenCalled();
    fireEvent.click(within(sheet).getByRole('button', { name: '실행하기' }));
    await waitFor(() => expect(mocks.adminRunPersonaEval).toHaveBeenCalledWith('jae'));
    expect(await screen.findByRole('button', { name: /점검하는 중이에요/ })).toBeDisabled();
    finish(detail('e2', 'jae'));
    expect(await screen.findByText('돌려 말하지 않을게. 지금은 옮길 때가 아니야.')).toBeInTheDocument();
    expect(screen.getByText('API 오류 529')).toBeInTheDocument();
    expect(screen.getByText(/높임 맞음 2\/2 · 2문장·1문단 · 말버릇 돌려 말하지 않을게 · 문체 검사 통과/)).toBeInTheDocument();
  });

  it('AI 키가 없으면 점검 버튼이 꺼져 있다', async () => {
    mocks.adminPersonas.mockResolvedValue(data({ aiEnabled: false, model: null }));
    renderPage();
    expect(await screen.findByText('AI 키(ANTHROPIC_API_KEY)가 없어 점검할 수 없어요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /말투 점검 실행/ })).toBeDisabled();
  });

  it('점검 기록 표는 서버 판정을 보이고, 줄을 누르면 전문을 불러온다', async () => {
    mocks.adminPersonaEval.mockResolvedValue(detail('e1', 'jin'));
    renderPage();
    const row = (await screen.findAllByRole('row')).find((r) => r.getAttribute('data-eval-row') === 'e2')!;
    expect(within(row).getByText('1 / 2')).toBeInTheDocument();
    expect(within(row).getByText('"돌려 말하지 않을게" 2/2')).toBeInTheDocument();
    expect(within(row).getByText('높임 확인 1 · 6문장 넘김 1 · 말버릇 잦음 "돌려 말하지 않을게"')).toBeInTheDocument();
    const ok = screen.getAllByRole('row').find((r) => r.getAttribute('data-eval-row') === 'e1')!;
    expect(within(ok).getByText('양호')).toBeInTheDocument();
    fireEvent.click(ok);
    await waitFor(() => expect(mocks.adminPersonaEval).toHaveBeenCalledWith('jin', 'e1'));
    expect(await screen.findByText('돌려 말하지 않을게. 지금은 옮길 때가 아니야.')).toBeInTheDocument();
  });

  it('판정 — 문제가 없으면 빈 목록(양호)', () => {
    expect(evalIssues(summary())).toEqual([]);
    expect(evalIssues(summary({ failed: 1, answers: 1, registerOk: 1, insults: 1, style: { clean: 0, fixed: 0, dropped: 0, rejected: 1 } }))).toEqual(['답 없음 1', '모욕 의심 1', '문체 탈락 1']);
  });
});
