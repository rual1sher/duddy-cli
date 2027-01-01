/** @fileoverview Замена фрагмента, даже если модель чуть ошиблась в пробелах или переводах строк */

/**
 * Ищет фрагмент всё менее строгими способами и останавливается на первом, который что-то нашёл.
 *
 * @param {string} original - Текст файла
 * @param {string} oldContent - Что заменить (не пустое)
 * @param {string} newContent - На что заменить
 * @returns {{ count: number, content?: string }} count — сколько совпадений, content есть только при одном
 */
export function fuzzyReplace(original, oldContent, newContent) {
  // 1. Точное совпадение
  const exact = replaceOnce(original, oldContent, newContent);
  if (exact.count > 0) return exact;

  // Дальше сравниваем с переводами строк \n, а в конце возвращаем файлу его \r\n
  const result = replaceLoosely(toLf(original), toLf(oldContent), toLf(newContent));
  if (result.count === 1 && original.includes('\r\n')) {
    result.content = result.content.replace(/\n/g, '\r\n');
  }
  return result;
}

function replaceLoosely(text, oldText, newText) {
  // 2. Отличались только переводы строк
  const normalized = replaceOnce(text, oldText, newText);
  if (normalized.count > 0) return normalized;

  // 3. Фрагмент — это весь файл
  if (text.trim() === oldText.trim()) return { count: 1, content: newText };

  // 4. Лишние пробелы и пустые строки по краям фрагмента
  const trimmed = replaceOnce(text, oldText.trim(), newText.trim());
  if (trimmed.count > 0) return trimmed;

  // 5. Построчно: сначала без пробелов в конце строк, потом и без отступов
  for (const clean of [line => line.trimEnd(), line => line.trim()]) {
    const byLines = replaceLines(text, oldText, newText, clean);
    if (byLines.count > 0) return byLines;
  }
  return { count: 0 };
}

/** Заменяет фрагмент, если он встречается ровно один раз */
function replaceOnce(text, oldText, newText) {
  const parts = text.split(oldText);
  const count = parts.length - 1;
  return count === 1 ? { count, content: parts.join(newText) } : { count };
}

/** Ищет подряд идущие строки, сравнивая их после обработки функцией clean */
function replaceLines(text, oldText, newText, clean) {
  const lines = text.split('\n');
  const cleanLines = lines.map(clean);
  const wanted = withoutBlankEdges(oldText.split('\n')).map(clean);

  const matches = cleanLines.flatMap((_, start) => {
    const fits = start + wanted.length <= lines.length;
    return fits && wanted.every((line, i) => cleanLines[start + i] === line) ? [start] : [];
  });
  if (matches.length !== 1) return { count: matches.length };

  lines.splice(matches[0], wanted.length, newText);
  return { count: 1, content: lines.join('\n') };
}

function withoutBlankEdges(lines) {
  const isFilled = line => line.trim() !== '';
  return lines.slice(lines.findIndex(isFilled), lines.findLastIndex(isFilled) + 1);
}

function toLf(text) {
  return text.replace(/\r\n/g, '\n');
}
