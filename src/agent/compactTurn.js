/** @fileoverview Сжатие контекста прямо во время хода: длинная задача не должна переполнить окно модели */

import { needsCompaction, summarize, summaryMessages } from './compactHistory.js';

/**
 * Если окно почти заполнено, заменяет всё до последнего шага пересказом. Вопрос пользователя
 * и последний шаг остаются дословно. Вместе с запросом меняется и история сессии.
 *
 * @param {object} turn - Состояние хода (см. runAgentTurn)
 */
export async function compactTurnIfNeeded(turn) {
  const { session, messages, newMessages, question, signal, emit, ctx } = turn;
  // Перед первым шагом сжимать нечего: историю прошлых ходов сжимает useCompaction
  if (turn.step === 0 || signal?.aborted || turn.compactFailed || !needsCompaction(session)) return;
  // Окно заполнил сам последний шаг: пересказ на каждом шаге только тратил бы запросы
  if (turn.compactedAt === turn.step - 1) return;

  const systemCount = messages[0]?.role === 'system' ? 1 : 0;
  const lastStep = messages.findLastIndex(msg => msg.role === 'assistant' && msg.tool_calls);
  const newLastStep = newMessages.findLastIndex(msg => msg.role === 'assistant' && msg.tool_calls);

  emit('onPhase', 'compacting');
  let summary;
  try {
    summary = await summarize(session, messages.slice(systemCount, lastStep), {
      signal,
      onRequest: () => { turn.requestCount++; }
    });
  } catch (err) {
    if (err.name === 'AbortError' || signal?.aborted) {
      err.partialMessages = [...newMessages];
      err.requestCount = turn.requestCount;
      throw err;
    }
    turn.compactFailed = true;
    emit('onWarning', 'Не удалось сжать контекст — продолжаю без сжатия');
    return;
  }

  const recap = summaryMessages(summary);
  messages.splice(systemCount, lastStep - systemCount, ...recap, question);
  newMessages.splice(0, newLastStep);
  session.messages = [...recap];
  session.lastUsage = null;
  turn.compactedAt = turn.step;

  // Прочитанных файлов модель больше не видит, перед перезаписью их нужно прочитать снова
  ctx.fullyRead.clear();
  ctx.seenReads.clear();
  turn.readCalls.clear();
  emit('onWarning', 'Контекст почти заполнен — начало работы сжато в пересказ, продолжаю');
}
