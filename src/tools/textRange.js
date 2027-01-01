/** @fileoverview Какую часть файла вернуть за один вызов read_file */

import { MAX_CHARS } from './fileHelpers.js';

/**
 * Берёт кусок текста не длиннее MAX_CHARS, по возможности до конца строки.
 *
 * @param {string} content - Текст файла
 * @param {number} start - С какого символа
 * @param {number} stop - До какого символа (не включая)
 * @returns {{ chunk: string, end: number }} end — где кусок закончился
 */
export function sliceChunk(content, start, stop) {
  let end = start + MAX_CHARS;
  if (end >= stop) return { chunk: content.slice(start, stop), end: stop };

  const lineEnd = content.lastIndexOf('\n', end - 1) + 1;
  if (lineEnd > start) {
    end = lineEnd;
  } else if (/[\uD800-\uDBFF]/.test(content[end - 1])) {
    // Эмодзи занимает два символа, разрезать его посередине нельзя
    end--;
  }
  return { chunk: content.slice(start, end), end };
}

/**
 * Переводит номера строк в позиции символов.
 *
 * @param {string} content - Текст файла
 * @param {{ startLine: number, maxLines: number }} range - Нужные строки, счёт с 1
 * @returns {{ start: number, stop: number, totalLines: number }|null} null — столько строк в файле нет
 */
export function lineWindow(content, { startLine, maxLines }) {
  const lines = content.replace(/\n$/, '').split('\n');
  if (startLine > lines.length) return null;

  const first = startLine - 1;
  // +1 — перевод строки между пропущенными строками и первой нужной
  const start = first === 0 ? 0 : lines.slice(0, first).join('\n').length + 1;
  const stop = start + lines.slice(first, first + maxLines).join('\n').length;
  return { start, stop, totalLines: lines.length };
}

/** Подсказывает модели, как читать дальше после диапазона строк. Пустая строка — файл закончился */
export function lineRangeNote(chunk, end, { startLine }, { stop, totalLines }) {
  const isComplete = end === stop;
  if (!isComplete && !chunk.endsWith('\n')) {
    return `...[Строка длиннее лимита. Чтобы читать дальше, вызови read_file с offset=${end}]...`;
  }
  const newlines = chunk.split('\n').length - 1;
  const lastShown = startLine + newlines - (isComplete ? 0 : 1);
  if (lastShown >= totalLines) return '';
  return `...[Показаны строки ${startLine}–${lastShown} из ${totalLines}. ` +
    `Чтобы читать дальше, вызови read_file с start_line=${lastShown + 1}]...`;
}
