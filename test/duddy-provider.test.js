import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, after, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// HOME и адрес шлюза подменяются до импорта: провайдер включается при загрузке модуля
const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'duddy-provider-test-'));
const saved = Object.fromEntries(['HOME', 'DUDDY_BASE_URL', 'DUDDY_API_KEY', 'OPENROUTER_API_KEY']
  .map(name => [name, process.env[name]]));
process.env.HOME = tmpHome;
process.env.DUDDY_BASE_URL = 'http://127.0.0.1:8080/v1/';
delete process.env.DUDDY_API_KEY;
delete process.env.OPENROUTER_API_KEY;
const originalFetch = globalThis.fetch;

const { PROVIDERS, detectProviderForModel, duddyBaseURL, getProviderKey } = await import('../src/llm/providers.js');
const { connectDuddy, selectModel } = await import('../src/session/session-actions.js');
const { loadConfig } = await import('../src/session/config.js');
const { clearCatalogCache, listModels } = await import('../src/models/catalog.js');
const { getModelContextLength } = await import('../src/llm/modelInfo.js');
const { errorHint, handleModelError } = await import('../src/llm/errors.js');
const { usageLines } = await import('../src/reports/usageReport.js');
const { login } = await import('../src/ui/commands/sessionCommands.js');

const MODEL = { id: 'duddy/test', name: 'Duddy Test', context_length: 64000, thinking: false, vision: false };
let requests;

/** Шлюз принимает только ключ good, все остальные адреса недоступны */
function mockGateway({ balance = { limit: 5, used: 1.25, remaining: 3.75 }, down = false } = {}) {
  requests = [];
  globalThis.fetch = async (url, init = {}) => {
    requests.push(String(url));
    if (down || !String(url).startsWith('http://127.0.0.1:8080/v1/duddy/')) throw new TypeError('fetch failed');
    if (init.headers.Authorization !== 'Bearer good') return new Response('{}', { status: 401 });
    return Response.json({ data: String(url).endsWith('/models') ? [MODEL] : balance });
  };
}

const newSession = () => ({ provider: 'openrouter', apiKey: 'or', model: 'openrouter/free', messages: [] });

beforeEach(() => {
  fs.rmSync(path.join(tmpHome, '.config'), { recursive: true, force: true });
  clearCatalogCache();
  mockGateway();
});
afterEach(() => { globalThis.fetch = originalFetch; });
after(() => {
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  fs.rmSync(tmpHome, { recursive: true, force: true });
});

test('duddyBaseURL: http разрешён только для своего компьютера', () => {
  assert.equal(duddyBaseURL('http://127.0.0.1:8080/v1/'), 'http://127.0.0.1:8080/v1');
  assert.equal(duddyBaseURL('http://localhost:8080/v1'), 'http://localhost:8080/v1');
  assert.equal(duddyBaseURL('https://api.example.com/v1'), 'https://api.example.com/v1');
  for (const bad of ['http://example.com/v1', 'http://localhost.example.com/v1', 'ftp://localhost', 'мусор', '']) {
    assert.equal(duddyBaseURL(bad), '', bad);
  }
});

test('префикс duddy/ ведёт в Duddy, ключ берётся из env раньше конфига', () => {
  assert.equal(PROVIDERS.duddy.baseURL, 'http://127.0.0.1:8080/v1');
  assert.equal(detectProviderForModel('duddy/test'), 'duddy');
  assert.equal(detectProviderForModel('google/gemini-3'), 'openrouter');
  assert.equal(getProviderKey('duddy', { duddyApiKey: 'из файла' }), 'из файла');
  process.env.DUDDY_API_KEY = 'из env';
  assert.equal(getProviderKey('duddy', { duddyApiKey: 'из файла' }), 'из env');
  delete process.env.DUDDY_API_KEY;
});

test('connectDuddy сохраняет ключ и выбирает модель, ключ OpenRouter не трогает', async () => {
  const session = { ...newSession(), keyInfo: { limit: 99 } };
  const { ok } = await connectDuddy(session, 'good');
  assert.equal(ok, true);
  assert.deepEqual([session.provider, session.apiKey, session.model, session.contextLength],
    ['duddy', 'good', 'duddy/test', 64000]);
  assert.equal(session.keyInfo, null);
  const config = loadConfig();
  assert.deepEqual([config.duddyApiKey, config.apiKey, config.provider], ['good', '', 'duddy']);
});

test('connectDuddy с неверным ключом или без шлюза ничего не меняет', async () => {
  const session = newSession();
  assert.match((await connectDuddy(session, 'bad')).message, /не подошёл/);
  mockGateway({ down: true });
  assert.match((await connectDuddy(session, 'good')).message, /не отвечает/);
  assert.deepEqual(session, newSession());
  assert.equal(fs.existsSync(path.join(tmpHome, '.config', 'duddy', 'config.json')), false);
});

test('модель без ключа просит войти в Duddy', async () => {
  assert.equal((await selectModel(newSession(), 'duddy/test')).needsLogin, 'duddy');
});

test('каталог показывает модели Duddy, только если есть ключ', async () => {
  const models = await listModels({ duddyApiKey: 'good' });
  assert.deepEqual(models.map(m => [m.id, m.provider, m.contextLength]), [['duddy/test', 'duddy', 64000]]);
  clearCatalogCache();
  requests = [];
  assert.deepEqual(await listModels({}), []);
  assert.equal(requests.some(url => url.includes(':8080')), false);
});

test('окно контекста без шлюза — осторожное значение, а не миллион', async () => {
  assert.equal(await getModelContextLength('duddy/test', 'duddy', 'good'), 64000);
  mockGateway({ down: true });
  assert.equal(await getModelContextLength('duddy/test', 'duddy', 'good'), 128000);
});

test('ошибка бюджета: свой текст, модель не скрывается из списка', async () => {
  const session = { provider: 'duddy', apiKey: 'good', model: 'duddy/test' };
  const err = (text) => Object.assign(new Error(`422 Budget has been exceeded! ${text}`), { status: 422 });
  assert.match(handleModelError(err('Key=ivan Current cost: 0.4290, Max budget: 0.1'), session), /Баланс Duddy исчерпан/);
  assert.match(errorHint(err('Current cost: 50, Max budget: 50'), session), /временно не принимает/);
  assert.equal((await listModels({ duddyApiKey: 'good' }))[0].unavailable, null);
});

test('/usage показывает остаток Duddy и не ходит в OpenRouter', async () => {
  const session = { provider: 'duddy', apiKey: 'good', model: 'duddy/test' };
  assert.match((await usageLines(session)).join('\n'), /осталось \$3\.7500 из \$5\.0000/);
  assert.equal(requests.some(url => url.includes('openrouter')), false);
  mockGateway({ down: true });
  assert.match((await usageLines(session)).join('\n'), /узнать не удалось/);
});

test('/login duddy открывает ввод ключа', async () => {
  let opened = '';
  await login('duddy', { startDuddyLogin: () => { opened = 'duddy'; }, openLoginPicker: () => { opened = 'меню'; } });
  assert.equal(opened, 'duddy');
});
