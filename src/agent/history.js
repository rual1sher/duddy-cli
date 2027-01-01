/**
 * @fileoverview История диалога: сохранение ходов и обрезка старого содержимого
 */

import { shortenArguments } from '../llm/compact.js';

export const MAX_IMAGE_TURNS = 3;
const MAX_TOOL_RESULT_CHARS = 4000;

/**
 * Сохраняет ход в истории сессии: вопрос пользователя и всё, что ответил агент.
 * Старое при этом обрезается, потому что история целиком уходит с каждым запросом.
 *
 * @param {object} session - Текущая сессия
 * @param {string|Array<object>} userContent - Вопрос: текст или части (текст и изображения)
 * @param {Array<object>} newMessages - Новые сообщения хода
 * @param {string} [finalText] - Финальный ответ модели
 */
export function commitTurn(session, userContent, newMessages, finalText) {
  session.messages ??= [];
  trimToolMessages(session.messages);
  removeOldImages(session.messages);

  session.messages.push({ role: 'user', content: userContent }, ...(newMessages || []));
  if (!finalText?.trim()) {
    session.messages.push({ role: 'assistant', content: '(ход прерван: ответ не получен)' });
  }
}

/**
 * Сохраняет ход, который закончился ошибкой или отменой, чтобы его можно было продолжить.
 *
 * @param {object} session - Текущая сессия
 * @param {string|Array<object>} userContent - Вопрос пользователя
 * @param {Error & { status?: number, partialMessages?: Array<object> }} err - Ошибка хода
 * @returns {boolean} true, если ход сохранён
 */
export function commitFailedTurn(session, userContent, err) {
  const partial = err?.partialMessages || [];
  const status = Number(err?.status || err?.statusCode || 0);
  // 408 (таймаут) и 429 (лимит) — временные, остальные 4xx значат, что провайдеру не подошёл сам запрос
  const rejected = status >= 400 && status < 500 && status !== 408 && status !== 429;

  if (rejected) {
    // Частая причина отказа — переполненный контекст: без обрезки упадёт и следующий запрос
    trimToolMessages(session.messages || []);
    trimToolMessages(partial);
    // Отклонён сам вопрос (например, изображение): в истории он сломал бы и все следующие запросы
    if (partial.length === 0) return false;
  }

  const last = partial.at(-1);
  const answered = last?.role === 'assistant' && !last.tool_calls;
  commitTurn(session, userContent, partial, answered ? last.content : '');
  return true;
}

/** Обрезает длинные результаты инструментов и длинные аргументы вызовов */
function trimToolMessages(messages) {
  for (const msg of messages) {
    if (msg.role === 'tool' && typeof msg.content === 'string' && msg.content.length > MAX_TOOL_RESULT_CHARS) {
      msg.content = msg.content.slice(0, MAX_TOOL_RESULT_CHARS) + '\n...[результат обрезан в истории]';
    }
    if (msg.tool_calls) msg.tool_calls = msg.tool_calls.map(shortenArguments);
  }
}

/** Оставляет изображения только в последних ходах. Новый ход ещё не добавлен, поэтому минус один */
function removeOldImages(messages) {
  const userMessages = messages.filter((msg) => msg.role === 'user');
  for (const msg of userMessages.slice(0, -(MAX_IMAGE_TURNS - 1))) {
    if (!Array.isArray(msg.content)) continue;
    msg.content = msg.content.map((part) => part?.type === 'image_url'
      ? { type: 'text', text: '[изображение удалено из истории]' }
      : part);
  }
}
