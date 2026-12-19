import assert from 'node:assert/strict';
import { afterEach, test } from 'vitest';
import {
  ApiError,
  apiRequest,
  apiUpload,
  resetApiTransportForTests,
} from './api.ts';
import { buildContractPath, contractRequest } from './contract-client.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  resetApiTransportForTests();
});

test('apiRequest 解包后端 JSON 信封并返回 data', async () => {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ ok: true, data: { name: '陈氏宗谱' } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })) as typeof fetch;

  const data = await apiRequest<{ name: string }>('/api/v1/projects/p1');
  assert.deepEqual(data, { name: '陈氏宗谱' });
});

test('apiRequest 将业务错误信封映射为 ApiError，并将非 JSON / 断网映射为 UNREACHABLE', async () => {
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({ ok: false, code: 'VERSION_CONFLICT', message: '版本冲突' }),
      { status: 409, headers: { 'content-type': 'application/json' } },
    )) as typeof fetch;

  await assert.rejects(
    () => apiRequest('/api/v1/projects/p1', { method: 'PATCH', body: { version: 1 } }),
    (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, 'VERSION_CONFLICT');
      assert.equal(error.status, 409);
      return true;
    },
  );

  globalThis.fetch = (async () => {
    throw new Error('connect ECONNREFUSED');
  }) as typeof fetch;

  await assert.rejects(
    () => apiRequest('/api/v1/projects'),
    (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, 'UNREACHABLE');
      return true;
    },
  );
});

test('apiUpload 发送二进制 Blob 与对应 Content-Type 并解析返回结果', async () => {
  let seenContentType = '';
  let seenMethod = '';
  globalThis.fetch = (async (_input, init) => {
    seenMethod = init?.method ?? '';
    seenContentType =
      (init?.headers as Record<string, string>)['content-type'] ?? '';
    return new Response(
      JSON.stringify({
        ok: true,
        data: { key: 'avatar.jpg', url: '/api/v1/projects/p1/media/avatar.jpg' },
      }),
      { status: 201, headers: { 'content-type': 'application/json' } },
    );
  }) as typeof fetch;

  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' });
  const result = await apiUpload<{ key: string; url: string }>(
    '/api/v1/projects/p1/media',
    blob,
    'image/jpeg',
  );
  assert.equal(seenMethod, 'POST');
  assert.equal(seenContentType, 'image/jpeg');
  assert.equal(result.key, 'avatar.jpg');
});

test('buildContractPath 替换并编码路径参数，同时忽略 undefined 查询参数', () => {
  const url = buildContractPath(
    '/api/v1/projects/{projectId}/persons',
    { projectId: 'proj/1 a' },
    { q: '张 三', limit: 20, cursor: undefined, emptyNull: null },
  );
  assert.equal(
    url,
    '/api/v1/projects/proj%2F1%20a/persons?q=%E5%BC%A0+%E4%B8%89&limit=20',
  );

  assert.throws(() =>
    buildContractPath('/api/v1/projects/{projectId}/persons', {}),
  );
});

test('contractRequest 强类型契约客户端发送正确方法、URL、请求体并解包响应', async () => {
  let seenUrl = '';
  let seenMethod = '';
  let seenBody = '';
  globalThis.fetch = (async (input, init) => {
    seenUrl = typeof input === 'string' ? input : input.toString();
    seenMethod = init?.method ?? '';
    seenBody = typeof init?.body === 'string' ? init.body : '';
    return new Response(
      JSON.stringify({
        ok: true,
        data: { changed: true },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as typeof fetch;

  const data = await contractRequest('POST', '/api/v1/account/password', {
    body: { currentPassword: 'old-password', newPassword: 'new-password' },
  });
  assert.equal(seenUrl, '/api/v1/account/password');
  assert.equal(seenMethod, 'POST');
  assert.deepEqual(JSON.parse(seenBody), {
    currentPassword: 'old-password',
    newPassword: 'new-password',
  });
  assert.deepEqual(data, { changed: true });
});

test('apiRequest 区分请求超时与网关非 JSON 错误（413 / 502）', async () => {
  globalThis.fetch = (async () => {
    throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
  }) as typeof fetch;

  await assert.rejects(
    () => apiRequest('/api/v1/projects/p1/books/b1/editions', { method: 'POST', body: {} }),
    (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, 'TIMEOUT');
      assert.equal(error.message, '请求超时，请稍后重试');
      return true;
    },
  );

  globalThis.fetch = (async () =>
    new Response('Bad Gateway', { status: 502 })) as typeof fetch;

  await assert.rejects(
    () => apiRequest('/api/v1/projects/p1/books/b1/editions', { method: 'POST', body: {} }),
    (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, 'UNREACHABLE');
      assert.equal(error.status, 502);
      assert.equal(error.message, '服务暂时不可用（HTTP 502）');
      return true;
    },
  );

  globalThis.fetch = (async () =>
    new Response('Payload Too Large', { status: 413 })) as typeof fetch;

  await assert.rejects(
    () => apiRequest('/api/v1/projects/p1/books/b1/editions', { method: 'POST', body: {} }),
    (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, 'UNREACHABLE');
      assert.equal(error.status, 413);
      assert.equal(error.message, '请求内容过大（HTTP 413）');
      return true;
    },
  );
});
