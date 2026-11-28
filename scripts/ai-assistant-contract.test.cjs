const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

function load(relative, env = process.env) {
  const file = path.resolve(__dirname, '..', relative);
  const output = ts.transpile(readFileSync(file, 'utf8'), { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', 'process', output)(
    (name) => load(path.relative(path.join(__dirname, '..'), path.resolve(path.dirname(file), `${name}.ts`)), env),
    mod, mod.exports, { env },
  );
  return mod.exports;
}

test('chat is not replayed on 401 even if a refresh credential is present', async (t) => {
  const { aiAssistantApi } = load('lib/api/ai-assistant.ts');
  const values = new Map([['kol_access_token', 'access'], ['kol_refresh_token', 'refresh']]);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ success: false, errorCode: 'UNAUTHORIZED' }, { status: 401 }));
  globalThis.window = { location: { pathname: '/ai-assistant' } };
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => values.get(key) ?? null, removeItem: (key) => values.delete(key),
  } });
  try {
    await assert.rejects(aiAssistantApi.chat({ conversationId: null, message: 'a prompt' }), { status: 401 });
    assert.equal(fetch.mock.callCount(), 1);
    assert.ok(values.has('kol_refresh_token'));
  } finally {
    delete globalThis.window;
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else delete globalThis.localStorage;
  }
});

test('an HTML error retains HTTP status and a malformed 200 is not called a network error', async (t) => {
  const { api, ApiError } = load('lib/api/client.ts');
  t.mock.method(globalThis, 'fetch', async () => new Response('<html/>', { status: 502 }));
  await assert.rejects(api.get('/probe'), (err) => err instanceof ApiError && err.status === 502);
  fetch.mock.mockImplementation(async () => Response.json({ unexpected: true }));
  await assert.rejects(api.get('/probe'), (err) => err instanceof ApiError && err.kind === 'malformed' && err.status === 200);
});

test('ordinary protected requests still refresh and replay once for the same session', async (t) => {
  const { api } = load('lib/api/client.ts');
  const values = new Map([['kol_access_token', 'old'], ['kol_refresh_token', 'refresh']]);
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value),
  } });
  globalThis.window = {};
  t.after(() => {
    delete globalThis.window;
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  });
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    calls.push([new URL(url).pathname, request.headers.Authorization]);
    if (calls.length === 1) return Response.json({ success: false, errorCode: 'UNAUTHORIZED' }, { status: 401 });
    if (calls.length === 2) return Response.json({ success: true, data: { accessToken: 'new', refreshToken: 'next-refresh' } });
    return Response.json({ success: true, data: 'protected payload' });
  });
  assert.equal(await api.get('/protected'), 'protected payload');
  assert.deepEqual(calls, [['/api/v1/protected', 'Bearer old'], ['/api/v1/auth/refresh', undefined], ['/api/v1/protected', 'Bearer new']]);
});

test('recent activity does not extend a conversation beyond the seven-day hard cap', () => {
  const { isConversationExpired } = load('lib/ai-assistant/cache.ts');
  const day = 24 * 60 * 60 * 1000;
  assert.equal(isConversationExpired(0, 6.5 * day, 7 * day - 1), false);
  assert.equal(isConversationExpired(0, 6.5 * day, 7 * day), true);
});

test('a server deadline takes precedence over the browser idle estimate', () => {
  const { isConversationExpired } = load('lib/ai-assistant/cache.ts');
  assert.equal(isConversationExpired(0, 0, 1000), false);
  assert.equal(isConversationExpired(0, 0, 1000, 1000), true);
});
