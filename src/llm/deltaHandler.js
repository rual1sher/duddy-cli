/** @fileoverview Сборка ответа из частей потока: текст, рассуждения, вызовы инструментов, расход */

import { createThinkFilter } from './thinkFilter.js';
import { createToolCallCollector } from './toolCalls.js';

// Некоторые модели (Nemotron) начинают ответ рассуждениями обычным текстом, без тегов
const PREAMBLE_START = /Here's a thinking process:/i;
// Рассуждения закончились: после пустой строки идёт сам ответ
const PREAMBLE_END = /^[\s\S]*?\n\n(?=```|<!|[А-Яа-я#]|Here is|Вот)/;

// Сбой шаблона модели (INTELLECT-4): рассуждения идут обычным текстом, а перед ответом
// вылезают служебные метки «<｜user｜><｜content｜>»
const LEAKED_MARKERS = /<｜\w+｜>\s*<｜content｜>\s*/;

/**
 * @param {object} callbacks
 * @param {(text: string) => void} [callbacks.onText] - Текст ответа
 * @param {(text: string) => void} [callbacks.onTextReset] - Прежний текст был рассуждениями, ответ — только это
 * @param {(think: string) => void} [callbacks.onReasoning] - Рассуждения
 * @param {(model: string) => void} [callbacks.onModel] - Имя модели, один раз
 * @returns {{ handleChunk: (chunk: object) => void, finish: () => object }}
 */
export function createDeltaHandler({ onText, onTextReset, onReasoning, onModel }) {
  let answer = '';
  let routedModel = '';
  let usage = null;
  let preamble = ''; // не пустая, пока идут рассуждения без тегов

  const toolCalls = createToolCallCollector();
  const thinkFilter = createThinkFilter(
    (text) => {
      answer += text;
      // Метка всегда кончается на «>», остальной текст проверять незачем
      const leak = text.includes('>') && answer.match(LEAKED_MARKERS);
      if (leak) {
        answer = answer.slice(leak.index + leak[0].length);
        onTextReset?.(answer);
        return;
      }
      onText?.(text);
    },
    (think) => onReasoning?.(think)
  );

  function handleContent(content) {
    const isPreamble = preamble || (!answer && PREAMBLE_START.test(content));
    if (!isPreamble) {
      thinkFilter.push(content);
    } else if (PREAMBLE_END.test(content)) {
      preamble = '';
      thinkFilter.push(content.replace(PREAMBLE_END, ''));
    } else {
      preamble += content;
      onReasoning?.(content);
    }
  }

  return {
    handleChunk(chunk) {
      if (chunk.model) {
        if (!routedModel) onModel?.(chunk.model);
        routedModel = chunk.model;
      }
      // Расход приходит в последней части, где текста уже нет
      if (chunk.usage) usage = chunk.usage;

      const delta = chunk.choices?.[0]?.delta;
      if (!delta) return;
      for (const part of delta.tool_calls || []) {
        toolCalls.add(part);
      }
      // Поле с рассуждениями у провайдеров называется по-разному
      const reasoning = delta.reasoning || delta.reasoning_content;
      if (reasoning) onReasoning?.(reasoning);
      if (delta.content) handleContent(delta.content);
    },

    finish() {
      // Ответ так и не начался, значит весь этот текст и был ответом
      thinkFilter.push(preamble);
      thinkFilter.end();
      return {
        content: answer,
        toolCalls: toolCalls.calls.length > 0 ? toolCalls.calls : null,
        usage,
        routedModel
      };
    }
  };
}
