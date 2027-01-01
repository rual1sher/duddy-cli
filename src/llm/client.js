/** @fileoverview Клиент OpenAI SDK: OpenRouter и Ollama понимают один и тот же формат запросов */

import OpenAI from 'openai';
import { getProvider } from './providers.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * @param {string} apiKey - Ключ API
 * @param {string} [providerId] - Провайдер
 * @param {object} [options]
 * @param {Function} [options.onRequest] - Вызывается перед каждым HTTP-запросом (для счётчика)
 * @returns {OpenAI}
 */
export function createClient(apiKey, providerId = 'openrouter', { onRequest } = {}) {
  const provider = getProvider(providerId);
  return new OpenAI({
    baseURL: provider.baseURL,
    apiKey,
    defaultHeaders: provider.headers,
    // Повторяет запросы только retry.js: повторы SDK на 429 тратили бы дневной лимит OpenRouter
    maxRetries: 0,
    // Долгий ответ — не ошибка, останавливает его только пользователь (Esc)
    timeout: DAY_MS,
    fetch: (url, init) => {
      onRequest?.();
      return globalThis.fetch(url, init);
    }
  });
}
