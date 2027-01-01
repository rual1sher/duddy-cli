/** @fileoverview Отделяет рассуждения в тегах <think> и <thought> от текста ответа */

const CLOSE_TAGS = { '<think>': '</think>', '<thought>': '</thought>' };
const ALL_TAGS = Object.entries(CLOSE_TAGS).flat();

/**
 * Тег может прийти разрезанным между частями потока («<thi» + «nk>»),
 * поэтому конец текста, похожий на начало тега, придерживается до следующей части.
 *
 * @param {(text: string) => void} onText - Текст ответа
 * @param {(think: string) => void} onThink - Рассуждения
 * @returns {{ push: (chunk: string) => void, end: () => void }}
 */
export function createThinkFilter(onText, onThink) {
  let pending = '';
  let closeTag = null; // какой тег ждём; null — мы вне рассуждений

  const emit = (text) => {
    if (text) (closeTag ? onThink : onText)(text);
  };

  return {
    push(chunk) {
      pending += chunk;

      let found;
      while ((found = findFirstTag(pending, closeTag ? [closeTag] : ALL_TAGS))) {
        emit(pending.slice(0, found.index));
        pending = pending.slice(found.index + found.tag.length);
        // Закрывающий тег без открывающего просто пропадает: для него CLOSE_TAGS вернёт undefined
        closeTag = closeTag ? null : CLOSE_TAGS[found.tag] ?? null;
      }

      const heldLength = partialTagLength(pending, closeTag ? [closeTag] : ALL_TAGS);
      const readyLength = pending.length - heldLength;
      emit(pending.slice(0, readyLength));
      pending = pending.slice(readyLength);
    },

    end() {
      emit(pending);
      pending = '';
      closeTag = null;
    }
  };
}

function findFirstTag(text, tags) {
  return tags
    .map(tag => ({ tag, index: text.indexOf(tag) }))
    .filter(({ index }) => index !== -1)
    .sort((a, b) => a.index - b.index)[0];
}

/** Сколько символов в конце текста похожи на начало тега */
function partialTagLength(text, tags) {
  const lengths = tags.map(tag => {
    let length = Math.min(text.length, tag.length - 1);
    while (length > 0 && !text.endsWith(tag.slice(0, length))) length--;
    return length;
  });
  return Math.max(...lengths);
}
