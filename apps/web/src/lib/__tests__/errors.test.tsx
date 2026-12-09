/**
 * 오류가 났을 때 사용자에게 보이는 문구 — 기술적인 오류 내용(영어 메시지, 스택, 파싱 오류)이 화면에 나오지 않는다.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, friendlyMessage, request } from '../api';
import { isChunkLoadError, refreshChunkCache, RouteErrorPage } from '../../pages/RouteErrorPage';
import { PaymentFailPage } from '../../pages/PaymentResultPages';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const respond = (status: number, body: string, type = 'application/json') => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status, headers: { 'content-type': type } })));

describe('friendlyMessage', () => {
  it('서버가 준 한국어 안내와 우리 코드의 한국어 오류는 그대로 쓴다', () => {
    expect(friendlyMessage(new ApiError(400, 'VALIDATION_ERROR', '올바른 이메일 주소를 입력해 주세요.'))).toBe('올바른 이메일 주소를 입력해 주세요.');
    expect(friendlyMessage(new Error('결제창을 열지 못했어요.'))).toBe('결제창을 열지 못했어요.');
  });
  it('영어 예외 메시지는 기본 안내로 바꾼다', () => {
    expect(friendlyMessage(new TypeError("Cannot read properties of undefined (reading 'id')"), '잠시 문제가 생겼어요')).toBe('잠시 문제가 생겼어요');
    expect(friendlyMessage('문자열', '기본')).toBe('기본');
  });
});

describe('request — JSON 이 아닌 오류 응답', () => {
  it('Cloudflare HTML 오류 페이지(502)는 파싱 오류 대신 한국어 안내를 준다', async () => {
    respond(502, '<!DOCTYPE html><html><title>502 Bad Gateway</title></html>', 'text/html');
    const e = await request('GET', '/x', { auth: 'none' }).catch((err: unknown) => err);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).status).toBe(502);
    expect((e as ApiError).message).toBe('잠시 문제가 생겼어요');
  });
  it('429 는 잠시 뒤 다시 하라는 안내다', async () => {
    respond(429, 'error code: 1015', 'text/plain');
    const e = (await request('GET', '/x', { auth: 'none' }).catch((err: unknown) => err)) as ApiError;
    expect(e.message).toContain('1분쯤 뒤에');
  });
  it('서버 문구가 영어면 상태 코드 안내로 바꾸고, 한국어면 그대로 쓴다', async () => {
    respond(400, JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: 'Invalid input: expected string' } }));
    expect(((await request('GET', '/x', { auth: 'none' }).catch((err: unknown) => err)) as ApiError).message).toBe('잠시 문제가 생겼어요');
    respond(409, JSON.stringify({ error: { code: 'CONFLICT', message: '이미 가입된 이메일이에요.' } }));
    expect(((await request('GET', '/x', { auth: 'none' }).catch((err: unknown) => err)) as ApiError).message).toBe('이미 가입된 이메일이에요.');
  });
  it('성공 응답인데 JSON 이 아니면 한국어 안내 오류다', async () => {
    respond(200, '<html>maintenance</html>', 'text/html');
    const e = (await request('GET', '/x', { auth: 'none' }).catch((err: unknown) => err)) as ApiError;
    expect(e.code).toBe('BAD_RESPONSE');
    expect(e.message).toBe('잠시 문제가 생겼어요');
  });
});

describe('RouteErrorPage', () => {
  it('화면을 그리다 오류가 나면 오류 내용 없이 안내와 버튼만 보인다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Boom(): never {
      throw new TypeError("Cannot read properties of undefined (reading 'secretField')");
    }
    const router = createMemoryRouter([{ path: '/', element: h(Boom), errorElement: h(RouteErrorPage) }]);
    const { container } = render(h(RouterProvider, { router }));
    expect(await screen.findByText('화면을 불러오지 못했어요')).toBeTruthy();
    expect(screen.getByRole('button', { name: '새로 고침' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '처음으로' })).toBeTruthy();
    expect(container.textContent).not.toMatch(/secretField|TypeError|Unexpected Application Error/);
  });

  it('결제 실패 화면은 주소의 message 를 보여 주지 않고, 주소에 주문 ID 가 없으면 실패 처리 요청도 보내지 않는다', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    const router = createMemoryRouter([{ path: '/payments/fail', element: h(PaymentFailPage) }], { initialEntries: ['/payments/fail?code=PAY_FAILED&message=' + encodeURIComponent('환불은 카톡 ID fake 로 문의')] });
    const { container } = render(h(RouterProvider, { router }));
    expect(await screen.findByText('결제가 승인되지 않았어요', { exact: false })).toBeTruthy();
    expect(container.textContent).not.toContain('카톡 ID fake');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('배포 뒤 지워진 코드 조각을 불러오지 못한 오류를 알아본다', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://daldalsaju.com/assets/AskPage-abc.js'))).toBe(true);
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'x')"))).toBe(false);
  });

  it('HTML 로 저장된 코드 조각은 캐시를 건너뛰고 다시 받는다(실패한 조각이 불러오는 조각까지)', async () => {
    const o = window.location.origin;
    const js = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'text/javascript' } });
    const html = () => new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } });
    const calls: string[] = [];
    const fetchMock = vi.fn(async (u: string, init?: RequestInit) => {
      calls.push(`${u.replace(o, '')}${init?.cache ? ` ${init.cache}` : ''}`);
      if (u.endsWith('/TodayPage-a.js')) return js('import{x}from"./env-b.js";import"./ui-c.js"');
      if (u.endsWith('/env-b.js')) return init?.cache === 'reload' ? js('export const x=1') : html();
      return js('');
    });
    const n = await refreshChunkCache(new TypeError(`Failed to fetch dynamically imported module: ${o}/assets/TodayPage-a.js`), fetchMock as unknown as typeof fetch);
    expect(n).toBe(1);
    expect(calls).toEqual(['/assets/TodayPage-a.js', '/assets/env-b.js', '/assets/env-b.js reload', '/assets/ui-c.js']);
    // 주소가 없는 오류(사파리)나 다른 사이트 주소는 건드리지 않는다
    expect(await refreshChunkCache(new TypeError('Importing a module script failed.'), fetchMock as unknown as typeof fetch)).toBe(0);
    expect(await refreshChunkCache(new TypeError('Failed to fetch dynamically imported module: https://evil.example/a.js'), fetchMock as unknown as typeof fetch)).toBe(0);
  });
});
