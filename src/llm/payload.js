/** @fileoverview Тело запроса к модели */

import { findModel } from '../models/catalog.js';
import { getProvider } from './providers.js';

// Модели, отказавшиеся от уровня рассуждений в этой сессии: ключ «провайдер:модель».
// Следующие запросы сразу идут без него
export const effortUnsupported = new Set();

/**
 * Собирает тело запроса. Необязательные поля добавляются, только если они нужны:
 * на незнакомый параметр провайдер может ответить ошибкой 400.
 *
 * @param {object} params
 * @param {string} params.provider - Провайдер
 * @param {string} params.model - Модель
 * @param {Array<object>} params.messages - Сообщения
 * @param {number} [params.temperature] - Случайность ответа
 * @param {number} [params.maxTokens] - Лимит длины ответа
 * @param {Array<object>} [params.tools] - Инструменты
 * @param {string} [params.reasoningEffort] - Уровень рассуждений: auto, low, medium, high
 * @param {string} [params.sessionId] - Id сессии
 * @param {boolean} [params.stream] - Получать ответ по частям
 * @returns {object}
 */
export function buildRequestPayload({
  provider, model, messages, temperature, maxTokens, tools, reasoningEffort, sessionId, stream = true
}) {
  const payload = { model, messages, temperature, stream };
  // Без этого в потоковом ответе не будет расхода токенов
  if (stream) payload.stream_options = { include_usage: true };
  if (maxTokens) payload.max_tokens = maxTokens;
  if (tools?.length > 0) payload.tools = tools;

  const isOpenRouter = provider === 'openrouter';
  // Остальные провайдеры кэшируют сами, Claude только по явной просьбе
  if (isOpenRouter && /^~?anthropic\//.test(model)) payload.cache_control = { type: 'ephemeral' };
  // Держит запросы одной сессии на одном провайдере, иначе кэш не срабатывает
  if (isOpenRouter && sessionId) payload.session_id = sessionId;

  const effort = chooseEffort(provider, model, reasoningEffort);
  if (effort && isOpenRouter) payload.reasoning = { effort };
  if (effort && !isOpenRouter) payload.reasoning_effort = effort;
  return payload;
}

/** Решает, какой уровень рассуждений отправить. null — не отправлять ничего */
function chooseEffort(provider, model, requested) {
  // true, false или undefined, если про модель ничего не известно
  const canThink = findModel(model)?.thinking;
  if (canThink === false || effortUnsupported.has(`${provider}:${model}`)) return null;

  if (requested && requested !== 'auto') return requested;
  // Локальная модель с рассуждениями отвечает в десятки раз дольше, поэтому по умолчанию они выключены
  return getProvider(provider).local && canThink ? 'none' : null;
}
