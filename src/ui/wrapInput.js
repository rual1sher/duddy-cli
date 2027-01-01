/** @fileoverview Перенос текста по строкам, положение курсора и прокрутка поля ввода */

/**
 * Проверяет, является ли кодовая точка широким символом (2 колонки в терминале).
 * Диапазоны: U+1100–U+115F, U+2E80–U+A4CF, U+AC00–U+D7A3, U+F900–U+FAFF,
 * U+FE30–U+FE4F, U+FF00–U+FF60, U+FFE0–U+FFE6, U+1F300–U+1FAFF.
 *
 * @param {number} cp - Кодовая точка Unicode
 * @returns {boolean}
 */
export function isWideCodePoint(cp) {
  return (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe30 && cp <= 0xfe4f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f300 && cp <= 0x1faff)
  );
}

/**
 * Вычисляет экранную ширину строки в терминале с учётом широких символов.
 * Символы перевода строки \n и \r считаются нулевой ширины (не отображаются).
 *
 * @param {string} str - Строка для измерения
 * @returns {number} Экранная ширина в колонках
 */
export function stringDisplayWidth(str) {
  let width = 0;
  for (const ch of str) {
    const cp = ch.codePointAt(0);
    if (cp === 10 || cp === 13) {
      continue;
    }
    width += isWideCodePoint(cp) ? 2 : 1;
  }
  return width;
}

/**
 * Где заканчивается строка, которая начинается с позиции start.
 * Последняя колонка остаётся свободной для курсора, занять её может только пробел.
 */
function findLineEnd(value, start, width) {
  let column = 0;
  let afterLastSpace = -1;

  for (let i = start; i < value.length;) {
    if (value[i] === '\n') return i + 1;
    if (value[i] === '\r') return value[i + 1] === '\n' ? i + 2 : i + 1;

    const cp = value.codePointAt(i);
    const charWidth = isWideCodePoint(cp) ? 2 : 1;
    const isSpace = value[i] === ' ';
    const limit = isSpace ? width : width - 1;

    // Первый символ берём всегда, иначе на узком экране строка была бы пустой.
    // Рвём после последнего пробела, а слово длиннее строки режем как есть
    if (column > 0 && column + charWidth > limit) {
      return afterLastSpace > start ? afterLastSpace : i;
    }

    column += charWidth;
    i += cp > 0xffff ? 2 : 1;
    if (isSpace) afterLastSpace = i;
  }
  return value.length;
}

/**
 * Разбивает текст на строки экрана с переносом по словам.
 * Возвращает не сами строки, а их границы в исходном тексте: так проще найти курсор.
 *
 * @param {string} value
 * @param {number} width - Ширина в колонках
 * @returns {Array<{ start: number, end: number }>} Границы идут подряд, без пропусков
 */
export function wrapInput(value, width) {
  if (!value) return [{ start: 0, end: 0 }];

  const lines = [];
  let start = 0;
  while (start < value.length) {
    const end = findLineEnd(value, start, Math.max(1, width));
    lines.push({ start, end });
    start = end;
  }
  // После перевода строки в конце курсор стоит на новой пустой строке
  if (/[\r\n]$/.test(value)) lines.push({ start, end: start });
  return lines;
}

/** Текст строки без перевода строки на конце */
export function lineText(value, { start, end }) {
  return value.slice(start, end).replace(/\r?\n$/, '');
}

/**
 * Строка и колонка курсора. Если последняя строка заполнена целиком, курсор стоит
 * на следующей, которой в lines ещё нет: line === lines.length.
 *
 * @param {Array<{ start: number, end: number }>} lines
 * @param {number} cursorOffset - Позиция курсора в тексте
 * @param {number} width
 * @param {string} value
 * @returns {{ line: number, col: number }}
 */
export function cursorPosition(lines, cursorOffset, width, value) {
  if (!lines?.length) return { line: 0, col: 0 };

  const offset = Math.max(0, Math.min(cursorOffset, value.length));
  const last = lines.length - 1;
  if (offset === lines[last].end && stringDisplayWidth(lineText(value, lines[last])) === width) {
    return { line: lines.length, col: 0 };
  }

  const found = lines.findIndex(line => offset < line.end);
  const line = found === -1 ? last : found;
  const beforeCursor = lineText(value, { start: lines[line].start, end: offset });
  return { line, col: stringDisplayWidth(beforeCursor) };
}

/**
 * Первая видимая строка, когда текст выше поля. Окно двигается, только если курсор из него вышел.
 *
 * @param {number} totalLines
 * @param {number} cursorLine
 * @param {number} maxLines - Высота поля
 * @param {number} [prevStart] - Первая видимая строка до этого
 * @returns {number}
 */
export function visibleRange(totalLines, cursorLine, maxLines, prevStart = 0) {
  const maxStart = Math.max(0, totalLines - maxLines);
  let start = Math.max(0, Math.min(prevStart, maxStart));
  if (cursorLine < start) start = cursorLine;
  if (cursorLine >= start + maxLines) start = cursorLine - maxLines + 1;
  return Math.max(0, Math.min(start, maxStart));
}
