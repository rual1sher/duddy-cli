import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';

// Подменяем HOME до динамического импорта модулей src/ (правило AGENTS.md, раздел 10)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'duddy-long-turn-'));
const originalHome = process.env.HOME;
const originalCwd = process.cwd();
const originalFetch = globalThis.fetch;
process.env.HOME = tmp;
const { runAgentTurn, MAX_SAME_STEPS } = await import('../src/agent/agent.js');
const { commitTurn } = await import('../src/agent/history.js');
const { compactToolResults } = await import('../src/llm/compact.js');
const { SUMMARY_PROMPT } = await import('../src/agent/compactHistory.js');
process.chdir(tmp);

afterEach(() => { globalThis.fetch = originalFetch; });
after(() => {
  process.chdir(originalCwd);
  process.env.HOME = originalHome;
  fs.rmSync(tmp, { recursive: true, force: true });
});

const toolStep = (i, args = { path: `dir${i}` }) => ({
  delta: {
    tool_calls: [{
      index: 0, id: `c${i}`, type: 'function', function: { name: 'create_folder', arguments: JSON.stringify(args) }
    }]
  }
});

/** reply(номер запроса, тело) возвращает { delta, tokens } */
function mockModel(reply) {
  const requests = [];
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    const { delta, tokens = 10 } = reply(requests.length, body);
    const chunk = { choices: [{ delta }], usage: { prompt_tokens: tokens, completion_tokens: 0, total_tokens: tokens } };
    return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {
      status: 200, headers: { 'content-type': 'text/event-stream' }
    });
  };
  return requests;
}

const newSession = () => ({
  provider: 'openrouter', apiKey: 'k', model: 'fake/model', id: 's', contextLength: 1000,
  messages: [{ role: 'user', content: 'старый вопрос' }, { role: 'assistant', content: 'старый ответ' }]
});
const run = (session, events) => runAgentTurn({
  session,
  messages: [{ role: 'system', content: 'sys' }, ...session.messages, { role: 'user', content: 'сделай приложение' }],
  toolCtx: { autoApprove: true, canPrompt: false },
  events
});

/** У каждого вызова есть ответ, и у каждого ответа есть вызов */
function assertPairs(messages) {
  const calls = messages.flatMap(msg => (msg.tool_calls || []).map(call => call.id));
  const answers = messages.filter(msg => msg.role === 'tool').map(msg => msg.tool_call_id);
  assert.deepStrictEqual(answers, calls);
}

test('ход из 40 шагов доходит до конца', async () => {
  mockModel(n => (n <= 40 ? toolStep(n) : { delta: { content: 'готово' } }));
  const result = await run(newSession());
  assert.strictEqual(result.finalText, 'готово');
  assert.strictEqual(result.requestCount, 41);
  assert.strictEqual(result.stoppedByLoop, false);
});

test('повтор одного и того же действия останавливает ход без лишнего запроса', async () => {
  const warnings = [];
  mockModel(n => toolStep(n, { path: 'same' }));
  const result = await run(newSession(), { onWarning: text => warnings.push(text) });
  assert.strictEqual(result.stoppedByLoop, true);
  // Первый ответ «создана», дальше «уже существует»: одинаковые шаги считаются со второго
  assert.strictEqual(result.requestCount, MAX_SAME_STEPS + 1);
  assert.match(warnings.join(), /повторила одно и то же/);
  assertPairs(result.newMessages);
});

test('заполненное окно сжимается во время хода, вопрос и последний шаг остаются', async () => {
  const session = newSession();
  const requests = mockModel((n, body) => {
    if (body.messages[0].content === SUMMARY_PROMPT) return { delta: { content: 'ПЕРЕСКАЗ' } };
    if (n <= 3) return { ...toolStep(n), tokens: n === 3 ? 900 : 100 };
    return { delta: { content: 'готово' } };
  });
  const result = await run(session);

  assert.match(requests[3].messages[1].content, /старый вопрос[\s\S]*сделай приложение[\s\S]*dir1/);
  const sent = requests[4].messages;
  assert.deepStrictEqual(sent.map(msg => msg.role), ['system', 'user', 'assistant', 'user', 'assistant', 'tool']);
  assert.match(sent[1].content, /ПЕРЕСКАЗ/);
  assert.strictEqual(sent[3].content, 'сделай приложение');
  assertPairs(sent);

  commitTurn(session, 'сделай приложение', result.newMessages, result.finalText);
  assert.deepStrictEqual(session.messages.map(msg => msg.role),
    ['user', 'assistant', 'user', 'assistant', 'tool', 'assistant']);
  assertPairs(session.messages);
});

test('если пересказ не удался, ход продолжается и больше не пробует', async () => {
  const requests = mockModel((n, body) => {
    if (body.messages[0].content === SUMMARY_PROMPT) return { delta: { content: '' } };
    return n < 6 ? { ...toolStep(n), tokens: 900 } : { delta: { content: 'готово' } };
  });
  const result = await run(newSession());
  assert.strictEqual(result.finalText, 'готово');
  assert.strictEqual(requests.filter(body => body.messages[0].content === SUMMARY_PROMPT).length, 1);
});

test('compactToolResults убирает тексты старых create_file, исходные сообщения не меняет', () => {
  const write = (id) => ({
    role: 'assistant',
    content: null,
    tool_calls: [{
      id, function: { name: 'create_file', arguments: JSON.stringify({ path: id, content: 'x'.repeat(40000) }) }
    }]
  });
  const messages = ['a', 'b'].flatMap(id => [write(id), { role: 'tool', tool_call_id: id, name: 'create_file', content: 'ok' }]);
  const first = messages[0];
  compactToolResults(messages);
  assert.match(messages[0].tool_calls[0].function.arguments, /40000 символов убрано/);
  assert.ok(first.tool_calls[0].function.arguments.length > 40000);
  assert.ok(messages[2].tool_calls[0].function.arguments.length > 40000, 'последний шаг остаётся');
});
