/** @fileoverview Правка текста с клавиатуры: ввод, удаление и движение курсора */

const isPair = (text, i) => /^[\ud800-\udbff][\udc00-\udfff]$/.test(text.slice(i, i + 2));

/**
 * Символ под курсором. Эмодзи в JavaScript занимает две позиции, и делить его нельзя.
 *
 * @param {string} text
 * @param {number} index
 * @returns {string} Пустая строка в конце текста
 */
export function charAt(text, index) {
  return text.slice(index, index + (isPair(text, index) ? 2 : 1));
}

function charBefore(text, index) {
  const size = index >= 2 && isPair(text, index - 2) ? 2 : 1;
  return text.slice(Math.max(0, index - size), index);
}

/**
 * Применяет нажатие клавиши.
 *
 * @param {{ value: string, cursor: number }} state
 * @param {string} input - Введённые символы
 * @param {object} key - Клавиша из useInput
 * @returns {{ value: string, cursor: number }}
 */
export function editText({ value, cursor }, input, key) {
  if (key.leftArrow) return { value, cursor: cursor - charBefore(value, cursor).length };
  if (key.rightArrow) return { value, cursor: cursor + charAt(value, cursor).length };

  // Многие терминалы присылают Backspace как delete, поэтому обе клавиши стирают символ слева
  if (key.backspace || key.delete) {
    const start = cursor - charBefore(value, cursor).length;
    return { value: value.slice(0, start) + value.slice(cursor), cursor: start };
  }
  return {
    value: value.slice(0, cursor) + input + value.slice(cursor),
    cursor: cursor + input.length
  };
}
