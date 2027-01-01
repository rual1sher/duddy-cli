/** @fileoverview Duddy Provider: каталог моделей и баланс ключа (сервис account в проекте duddy-provider) */

import { PROVIDERS } from '../llm/providers.js';

const TIMEOUT_MS = 8000;

/** GET к шлюзу. У ошибки есть status, если шлюз ответил */
async function getData(path, key) {
  const res = await fetch(`${PROVIDERS.duddy.baseURL}/duddy/${path}`, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!res.ok) throw Object.assign(new Error(`Duddy Provider HTTP ${res.status}`), { status: res.status });
  return (await res.json()).data;
}

/**
 * Модели, доступные ключу.
 *
 * @param {string} key
 * @returns {Promise<Array<{ id: string, name: string, provider: string, contextLength?: number,
 *   thinking: boolean, vision: boolean }>>}
 */
export async function fetchDuddyModels(key) {
  const data = await getData('models', key);
  return (Array.isArray(data) ? data : []).map(model => ({
    id: model.id,
    name: model.name || model.id,
    provider: 'duddy',
    contextLength: model.context_length || undefined,
    thinking: Boolean(model.thinking),
    vision: Boolean(model.vision)
  }));
}

/**
 * Баланс ключа в долларах.
 *
 * @param {string} key
 * @returns {Promise<{ limit: number|null, used: number, remaining: number|null }>}
 */
export async function fetchDuddyBalance(key) {
  return getData('balance', key);
}
