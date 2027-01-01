/** @fileoverview Замена старых результатов инструментов заглушками, пока идёт ход */

export const TOOL_RESULT_BUDGET = 60000;
// Убираем с запасом: сжатие меняет начало запроса и сбрасывает кэш провайдера, поэтому оно должно быть редким
export const TOOL_RESULT_TARGET = 30000;
const MIN_COMPACT_CHARS = 500;
const MAX_ARGUMENT_CHARS = 2000;

/**
 * Каждый шаг заново отправляет всё накопленное, поэтому расход растёт квадратично.
 * Когда результатов и аргументов вызовов (например, текстов create_file) становится больше бюджета,
 * самые старые заменяются заглушкой. Результаты последнего шага не трогаем: модель ещё не успела их использовать.
 * Массив меняется на месте, а сами сообщения нет: они же лежат в истории.
 *
 * @param {Array<object>} messages - Сообщения запроса
 * @returns {string[]} id вызовов, результаты которых убраны
 */
export function compactToolResults(messages) {
  const isToolResult = (msg) => msg.role === 'tool' && typeof msg.content === 'string';
  let total = messages.reduce((sum, msg) => sum + argumentChars(msg) + (isToolResult(msg) ? msg.content.length : 0), 0);
  if (total <= TOOL_RESULT_BUDGET) return [];

  const lastStep = messages.findLastIndex(msg => msg.role === 'assistant' && msg.tool_calls);
  const targets = collectCallTargets(messages);
  const removed = [];
  for (let i = 0; i < lastStep && total > TOOL_RESULT_TARGET; i++) {
    const msg = messages[i];
    if (msg.tool_calls) {
      messages[i] = { ...msg, tool_calls: msg.tool_calls.map(shortenArguments) };
      total -= argumentChars(msg) - argumentChars(messages[i]);
      continue;
    }
    if (!isToolResult(msg) || msg.content.length < MIN_COMPACT_CHARS) continue;

    const content = `[Результат ${msg.name} (${targets.get(msg.tool_call_id) ?? ''}) убран из контекста ` +
      'для экономии. Если он снова нужен, вызови инструмент ещё раз и возьми только нужные строки.]';
    total -= msg.content.length - content.length;
    messages[i] = { ...msg, content };
    removed.push(msg.tool_call_id);
  }
  return removed;
}

function argumentChars(msg) {
  return (msg.tool_calls || []).reduce((sum, call) => sum + (call.function?.arguments?.length || 0), 0);
}

/**
 * Убирает из вызова длинный текст (например, содержимое create_file): он уже записан в файл.
 * Возвращает новый вызов или тот же, если убирать нечего.
 *
 * @param {object} call - Вызов инструмента
 * @returns {object}
 */
export function shortenArguments(call) {
  const raw = call.function?.arguments;
  // Подпись Gemini в extra_content относится к исходным аргументам, менять их нельзя
  if (call.extra_content || typeof raw !== 'string' || raw.length <= MAX_ARGUMENT_CHARS) return call;

  let args;
  try {
    args = JSON.parse(raw);
  } catch {
    return call;
  }
  for (const [key, value] of Object.entries(args)) {
    if (typeof value === 'string' && value.length > MAX_ARGUMENT_CHARS) {
      args[key] = `[${value.length} символов убрано из истории]`;
    }
  }
  return { ...call, function: { ...call.function, arguments: JSON.stringify(args) } };
}

/** id вызова → путь или шаблон поиска, чтобы заглушка говорила, что именно убрано */
function collectCallTargets(messages) {
  const targets = new Map();
  for (const call of messages.flatMap(msg => msg.tool_calls || [])) {
    try {
      const args = JSON.parse(call.function?.arguments || '{}');
      targets.set(call.id, args.path || args.pattern || '');
    } catch {
      // Невалидные аргументы не мешают сжатию
    }
  }
  return targets;
}
