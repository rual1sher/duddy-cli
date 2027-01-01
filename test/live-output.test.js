import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDeltaHandler } from '../src/llm/deltaHandler.js';

/** Отправляет части текста и возвращает ответ и то, что осталось бы на экране */
function play(parts) {
  let screen = '';
  const handler = createDeltaHandler({
    onText: (text) => { screen += text; },
    onTextReset: (text) => { screen = text; }
  });
  for (const content of parts) handler.handleChunk({ choices: [{ delta: { content } }] });
  return { answer: handler.finish().content, screen };
}

test('рассуждения до служебных меток убираются, даже если метки разрезаны', () => {
  const { answer, screen } = play(['Хм, думаю…\n', 'Вариант А. <｜us', 'er｜><｜con', 'tent｜>Сделаю', ' serve.']);
  assert.strictEqual(answer, 'Сделаю serve.');
  assert.strictEqual(screen, 'Сделаю serve.');
});

test('обычный ответ с символами > и одиночной меткой не меняется', () => {
  const text = 'a > b, <div>, метка `<｜content｜>` в тексте';
  const { answer, screen } = play([text.slice(0, 12), text.slice(12)]);
  assert.strictEqual(answer, text);
  assert.strictEqual(screen, text);
});
