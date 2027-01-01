/**
 * @fileoverview Агентный цикл: спросить модель → выполнить инструменты → спросить снова
 */

import { compactToolResults } from '../llm/compact.js';
import { activeTime } from '../tools/approval.js';
import { askModel } from './askModel.js';
import { compactTurnIfNeeded } from './compactTurn.js';
import { runToolCalls } from './toolCalls.js';

// Числа шагов ход не ограничивает. Останавливаем, только если модель столько раз подряд
// повторила те же вызовы и получила те же ответы
export const MAX_SAME_STEPS = 5;

/**
 * Выполняет один ход: от сообщения пользователя до финального ответа модели.
 * Интерфейс ядро не знает: обо всём сообщает через events (список — в AGENTS.md, раздел «Архитектура»).
 *
 * @param {object} params
 * @param {object} params.session - Сессия: модель, ключ, статистика
 * @param {Array<object>} params.messages - Сообщения для модели, ход дописывает сюда новые
 * @param {object} [params.toolCtx] - Права инструментов: autoApprove, canPrompt, log, approve, mode
 * @param {AbortSignal} [params.signal] - Сигнал отмены (Esc, Ctrl+C)
 * @param {object} [params.events] - Обработчики событий, любой можно не задавать
 * @returns {Promise<object>} finalText, newMessages, lastUsage, turnUsage, stoppedByLoop, elapsedMs,
 *   routedModel, requestCount
 * @throws {Error} При ошибке запроса; в ошибке есть partialMessages (завершённые шаги) и requestCount
 */
export async function runAgentTurn({ session, messages, toolCtx, signal, events = {} }) {
  const startedAt = Date.now();
  const ctx = toolCtx || session.toolCtx || { autoApprove: !!session.autoApprove, canPrompt: true };
  ctx.signal = signal;
  ctx.approvalWaitMs = 0;
  // История между ходами обрезается, поэтому «модель видела файл» действует только в пределах хода
  ctx.fullyRead = new Map();
  ctx.seenReads = new Map();

  // Общее состояние хода: его читают и дополняют askModel и runToolCalls
  const turn = {
    session,
    messages, // всё, что видит модель
    question: messages.at(-1), // вопрос пользователя, при сжатии остаётся дословно
    newMessages: [], // только новое за ход, потом попадёт в историю сессии
    ctx,
    signal,
    emit: (name, ...args) => events[name]?.(...args),
    readCalls: new Map(), // id вызова read_file → какой файл он прочитал
    step: 0,
    requestCount: 0,
    routedModel: '',
    lastUsage: null,
    turnUsage: { input: 0, output: 0, cached: 0 }
  };

  let finalText = '';
  let stoppedByLoop = false;

  while (true) {
    await compactTurnIfNeeded(turn);
    forgetCompactedReads(turn);
    const { content, toolCalls } = await askModel(turn);

    // Инструменты не нужны — это финальный ответ
    if (toolCalls.length === 0) {
      finalText = content;
      if (finalText) addMessage(turn, { role: 'assistant', content: finalText });
      break;
    }

    turn.step++;
    await runToolCalls(turn, content, toolCalls);
    if (isStuck(turn, toolCalls)) {
      stoppedByLoop = true;
      turn.emit('onWarning', `Модель ${MAX_SAME_STEPS} раз подряд повторила одно и то же действие — ` +
        'остановлено. Уточните задачу или выберите другую модель: /model');
      break;
    }
    addQueuedMessages(turn);
  }

  return {
    finalText,
    newMessages: turn.newMessages,
    lastUsage: turn.lastUsage,
    turnUsage: turn.turnUsage,
    stoppedByLoop,
    elapsedMs: activeTime(startedAt, ctx),
    routedModel: turn.routedModel,
    requestCount: turn.requestCount
  };
}

/** Зациклилась ли модель: те же вызовы с теми же ответами MAX_SAME_STEPS раз подряд */
function isStuck(turn, toolCalls) {
  const calls = toolCalls.map(({ function: fn }) => [fn?.name, fn?.arguments]);
  const results = turn.messages.slice(-toolCalls.length).map(msg => msg.content);
  const fingerprint = JSON.stringify([calls, results]);
  turn.sameSteps = fingerprint === turn.lastFingerprint ? turn.sameSteps + 1 : 1;
  turn.lastFingerprint = fingerprint;
  return turn.sameSteps >= MAX_SAME_STEPS;
}

/** Добавляет сообщение и в запрос к модели, и в новые сообщения хода */
function addMessage(turn, message) {
  turn.messages.push(message);
  turn.newMessages.push(message);
}

/**
 * Освобождает место: старые результаты инструментов заменяются заглушками.
 * Такой файл модель больше не видит, поэтому он снова считается непрочитанным.
 */
function forgetCompactedReads({ messages, readCalls, ctx }) {
  for (const id of compactToolResults(messages)) {
    const read = readCalls.get(id);
    if (!read) continue;
    ctx.fullyRead.delete(read.fullPath);
    ctx.seenReads.delete(read.readKey);
  }
}

/** Передаёт модели то, что пользователь написал, пока она работала */
function addQueuedMessages(turn) {
  if (turn.signal?.aborted) return;
  const texts = turn.emit('takeQueued') || [];
  if (texts.length === 0) return;

  for (const text of texts) {
    addMessage(turn, { role: 'user', content: text });
  }
  turn.emit('onQueuedInjected', texts);
}
