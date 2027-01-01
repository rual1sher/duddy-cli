/** @fileoverview Запрос к модели с потоковым ответом */

import { ensureLocalModelInfo } from '../models/catalog.js';
import { parseRateHeaders } from '../models/limits.js';
import { abortError, throwIfAborted } from './abort.js';
import { createClient } from './client.js';
import { createDeltaHandler } from './deltaHandler.js';
import { buildRequestPayload, effortUnsupported } from './payload.js';
import { getProvider } from './providers.js';

/**
 * Отправляет запрос и собирает ответ по частям. Своих таймаутов нет, остановка только через signal.
 *
 * @param {object} params
 * @param {string} [params.provider] - Провайдер
 * @param {string} params.apiKey - Ключ API
 * @param {string} params.model - Модель
 * @param {string} [params.sessionId] - Id сессии для OpenRouter
 * @param {Array<object>} params.messages - Сообщения
 * @param {Array<object>} [params.tools] - Инструменты
 * @param {number} [params.maxTokens] - Лимит длины ответа
 * @param {number} [params.temperature] - Случайность ответа
 * @param {string} [params.reasoningEffort] - Уровень рассуждений
 * @param {AbortSignal} [params.signal] - Отмена
 * @param {(think: string) => void} [params.onReasoning] - Пришли рассуждения
 * @param {(text: string) => void} [params.onChunk] - Пришёл текст ответа
 * @param {(text: string) => void} [params.onTextReset] - Прежний текст был рассуждениями, заменить его на этот
 * @param {(warning: string) => void} [params.onWarning] - Предупреждение для пользователя
 * @param {(modelId: string) => void} [params.onModel] - Стало известно, какая модель отвечает
 * @param {Function} [params.onRequest] - Перед каждым HTTP-запросом
 * @returns {Promise<{ content: string, toolCalls: Array<object>|null, usage: object|null,
 *   routedModel: string, rateLimits: object|null }>}
 */
export async function streamChatCompletion({
  provider = 'openrouter',
  apiKey,
  model,
  sessionId,
  messages,
  tools,
  maxTokens,
  temperature = 0.4,
  reasoningEffort = 'auto',
  signal,
  onReasoning,
  onChunk,
  onTextReset,
  onWarning,
  onModel,
  onRequest
}) {
  if (!apiKey) throw new Error('Ключ API не настроен — выполните /login');

  // Возможности локальной модели нужны, чтобы собрать запрос
  if (getProvider(provider).local) await ensureLocalModelInfo(model);

  const client = createClient(apiKey, provider, { onRequest });
  const payload = buildRequestPayload({
    provider, model, messages, temperature, maxTokens, tools, reasoningEffort, sessionId
  });
  const handler = createDeltaHandler({ onText: onChunk, onTextReset, onReasoning, onModel });

  try {
    const { stream, rateLimits } = await openStream(client, payload, { provider, signal, onWarning });
    for await (const chunk of stream) {
      handler.handleChunk(chunk);
    }
    // При отмене SDK завершает поток молча, как будто ответ закончился
    throwIfAborted(signal);
    return { ...handler.finish(), rateLimits };
  } catch (err) {
    throw signal?.aborted || err.name === 'AbortError' ? abortError() : err;
  }
}

/** Открывает поток. Если модель не знает какой-то параметр, убирает его и пробует ещё раз */
async function openStream(client, payload, { provider, signal, onWarning }) {
  while (true) {
    throwIfAborted(signal);
    try {
      const { data, response } = await client.chat.completions.create(payload, { signal }).withResponse();
      return { stream: data, rateLimits: parseRateHeaders(response?.headers) };
    } catch (err) {
      const warning = !signal?.aborted && removeUnsupportedParam(payload, err, provider);
      if (!warning) throw err;
      onWarning?.(warning);
    }
  }
}

/**
 * Убирает из запроса то, на что пожаловалась модель. Возвращает предупреждение или null, если дело в другом.
 * Тексты у провайдеров разные, например у Ollama: «"llama3.2:3b" does not support thinking».
 */
function removeUnsupportedParam(payload, err, provider) {
  const msg = (err.message || '').toLowerCase();
  const status = err.status || err.statusCode;

  const effort = payload.reasoning_effort || payload.reasoning?.effort;
  const aboutReasoning = msg.includes('thinking') || msg.includes('reasoning');
  const isRefused = msg.includes('not supported') || (status === 400 && msg.includes('support'));
  if (effort && aboutReasoning && isRefused) {
    delete payload.reasoning_effort;
    delete payload.reasoning;
    effortUnsupported.add(`${provider}:${payload.model}`);
    return `Модель не поддерживает уровень рассуждений «${effort}» — запрос без него.`;
  }

  const aboutTools = msg.includes('tool') || msg.includes('function');
  if (payload.tools && aboutTools && msg.includes('support')) {
    delete payload.tools;
    return 'Модель не поддерживает инструменты — ответ без доступа к файлам.';
  }
  return null;
}
