/**
 * @fileoverview Выполнение вызовов инструментов, которые модель запросила за один шаг
 */

import { executeTool } from '../tools/execute.js';
import { describeToolResult } from '../render/toolResultDisplay.js';

const SECRET_REMOVED = '[Содержимое файла с секретами удалено из истории. ' +
  'Если оно снова нужно, прочитай файл заново: пользователь подтвердит доступ.]';

/**
 * Записывает запрос модели, выполняет вызовы по очереди и добавляет результаты в сообщения.
 * У каждого вызова обязан быть ответ role: 'tool', иначе провайдер отклонит следующий запрос.
 *
 * @param {object} turn - Состояние хода (см. runAgentTurn)
 * @param {string} content - Текст, который модель написала вместе с вызовами
 * @param {Array<object>} toolCalls - Вызовы инструментов
 */
export async function runToolCalls(turn, content, toolCalls) {
  const { messages, newMessages, emit } = turn;

  toolCalls.forEach((call, i) => {
    call.id ||= `call_${turn.step}_${i}`;
  });
  // Разбор до отправки сообщения: он исправляет битые аргументы в самих вызовах
  const parsedCalls = toolCalls.map(parseArguments);

  const request = { role: 'assistant', content: content || null, tool_calls: toolCalls };
  messages.push(request);
  newMessages.push(request);
  emit('onPhase', 'tools');

  for (const [i, call] of toolCalls.entries()) {
    const { args, parseError } = parsedCalls[i];
    const name = call.function?.name || '';
    emit('onToolStart', { id: call.id, name, args });

    const { result, secret } = await runOne(turn, { id: call.id, name, args, parseError });

    const ok = !result.startsWith('Ошибка') && !result.startsWith('Отклонено');
    const summary = result.split('\n')[0].slice(0, 120);
    emit('onToolResult', { id: call.id, name, ok, summary, display: describeToolResult(name, args, result, ok) });

    const answer = { role: 'tool', tool_call_id: call.id, name, content: result };
    messages.push(answer);
    // Модель видит секрет только в текущем ходе, в историю сессии уходит заглушка
    newMessages.push(secret ? { ...answer, content: SECRET_REMOVED } : answer);
  }
}

/** Разбирает JSON аргументов. Битый JSON заменяет на '{}', чтобы провайдер принял следующий запрос */
function parseArguments(call) {
  try {
    return { args: JSON.parse(call.function?.arguments || '{}'), parseError: null };
  } catch (err) {
    call.function.arguments = '{}';
    return { args: null, parseError: err };
  }
}

/** Выполняет один вызов. Ошибка возвращается текстом: модель прочитает её и поправится */
async function runOne({ ctx, signal, readCalls }, { id, name, args, parseError }) {
  if (signal?.aborted) {
    return { result: 'Отклонено: пользователь прервал ход' };
  }
  if (parseError) {
    return {
      result: `Ошибка: аргументы вызова ${name} — невалидный JSON (${parseError.message}). ` +
        'Повтори вызов с корректным JSON. Экранируй кавычки и переводы строк в строковых значениях.'
    };
  }

  // Инструмент заполняет meta: secret — в ответе секрет, readKey и fullPath — какой файл прочитан
  const meta = {};
  const output = await executeTool(name, args, ctx, meta);
  if (meta.readKey) readCalls.set(id, meta);
  return { result: typeof output === 'string' ? output : JSON.stringify(output), secret: meta.secret };
}
