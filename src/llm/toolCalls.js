/** @fileoverview Сборка вызовов инструментов: их JSON приходит по кусочкам */

/** @returns {{ calls: Array<object>, add: (part: object) => void }} calls — собранные вызовы */
export function createToolCallCollector() {
  const calls = [];
  const byIndex = new Map();

  function findCall({ index, id }) {
    if (typeof index === 'number') return byIndex.get(index);
    // Gemini не присылает index: новый вызов отличается только новым id
    const last = calls.at(-1);
    const isAnotherCall = id && last?.id && last.id !== id;
    return isAnotherCall ? undefined : last;
  }

  function add(part) {
    let call = findCall(part);
    if (!call) {
      call = { id: '', type: part.type || 'function', function: { name: '', arguments: '' } };
      calls.push(call);
      if (typeof part.index === 'number') byIndex.set(part.index, call);
    }

    if (part.id) call.id = part.id;
    if (part.function?.name) call.function.name = part.function.name;
    call.function.arguments += part.function?.arguments || '';
    if (part.extra_content) {
      // Здесь подпись Gemini: без неё следующий запрос с этим вызовом будет отклонён
      const prev = call.extra_content;
      call.extra_content = {
        ...prev,
        ...part.extra_content,
        google: { ...prev?.google, ...part.extra_content.google }
      };
    }
  }

  return { calls, add };
}
