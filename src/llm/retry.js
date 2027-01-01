/** @fileoverview Повтор запроса при сбоях сети, минутном лимите OpenRouter и перегрузке поставщика модели */

import { setTimeout as sleep } from 'node:timers/promises';
import { isProviderOverload, parseQuotaError } from '../models/limits.js';
import { abortError } from './abort.js';

const DEFAULT_DELAYS = [1000, 2000, 4000, 8000, 15000];
// Повторов мало: OpenRouter засчитывает в дневной лимит и отклонённые запросы
const OVERLOAD_DELAYS = [10000, 20000, 40000];
const DEFAULT_RATE_LIMIT_WAIT_MS = 30000;
// Запас на разницу часов, чтобы не прийти раньше сброса лимита
const RESET_MARGIN_MS = 500;

const NETWORK_FAILURE =
  /timed? ?out|timeout|terminated|ECONNRESET|socket hang up|other side closed|fetch failed|connection error/i;

/**
 * Выполняет запрос и повторяет его молча, пока ошибка временная и попытки не кончились.
 *
 * @param {() => Promise<*>} run - Запрос
 * @param {object} [options]
 * @param {AbortSignal} [options.signal] - Отмена, прерывает и паузу
 * @param {() => boolean} [options.canRetry] - Можно ли ещё начать заново
 * @param {number[]} [options.delays] - Паузы, их число — это число повторов
 * @param {number[]} [options.overloadDelays] - Паузы, когда перегружен поставщик модели
 * @param {(info: { ms: number, rateLimited: boolean, overloaded: boolean }) => void} [options.onWait] - Перед паузой
 * @param {number} [options.rateLimitMinMs] - Минимальная пауза при минутном лимите
 * @returns {Promise<*>} Результат run()
 */
export async function streamWithRetry(
  run,
  {
    signal, canRetry = () => true, delays = DEFAULT_DELAYS, overloadDelays = OVERLOAD_DELAYS, onWait, rateLimitMinMs
  } = {}
) {
  let attempt = 0;
  let overloadAttempt = 0;
  while (true) {
    try {
      return await run();
    } catch (err) {
      const overloaded = isProviderOverload(err);
      const hasAttempts = overloaded ? overloadAttempt < overloadDelays.length : attempt < delays.length;
      if (!hasAttempts || signal?.aborted || !isTransientError(err) || !canRetry()) throw err;

      const limitMs = rateLimitWaitMs(err, { minMs: rateLimitMinMs });
      const pause = overloaded ? overloadDelays[overloadAttempt++] : delays[attempt++];
      const ms = overloaded ? pause : limitMs ?? pause;
      onWait?.({ ms, rateLimited: limitMs !== null, overloaded });
      await sleep(ms, undefined, { signal }).catch(() => { throw abortError(); });
    }
  }
}

/**
 * Проверяет, есть ли смысл повторить запрос: сбой сети, сервера, минутный лимит или перегрузка поставщика.
 *
 * @param {Error & { status?: number }} err
 * @returns {boolean}
 */
export function isTransientError(err) {
  if (!err || err.name === 'AbortError') return false;
  if (err.name === 'APIConnectionTimeoutError' || err.name === 'APIConnectionError') return true;

  const status = err.status || err.statusCode || 0;
  if (status === 429) return isProviderOverload(err) || rateLimitWaitMs(err) !== null;
  // 520–529 — ошибки Cloudflare, который стоит перед провайдером
  if ([408, 500, 502, 503, 504].includes(status) || (status >= 520 && status <= 529)) return true;
  // Остальные 4xx — ошибка в самом запросе, повтор даст то же самое
  if ((status >= 400 && status < 500) || status === 501) return false;

  // Сбой сети приходит без статуса, причина бывает и в cause
  const cause = typeof err.cause === 'string' ? err.cause : err.cause?.message;
  return NETWORK_FAILURE.test(err.message || '') || NETWORK_FAILURE.test(cause || '');
}

/**
 * Сколько ждать сброса минутного лимита.
 *
 * @param {Error & { status?: number }} err
 * @param {object} [options]
 * @param {number} [options.minMs]
 * @param {number} [options.maxMs]
 * @returns {number|null} null — это не минутный лимит (дневной ждать бесполезно)
 */
export function rateLimitWaitMs(err, { minMs = 1000, maxMs = 65000 } = {}) {
  if ((err?.status || err?.statusCode) !== 429) return null;

  const quota = parseQuotaError(err);
  const isMinuteLimit = String(quota?.metric).includes('per-min') || /per-min/i.test(err.message);
  if (!isMinuteLimit) return null;

  const retryAfterMs = quota?.retryAfterSec > 0 ? quota.retryAfterSec * 1000 : DEFAULT_RATE_LIMIT_WAIT_MS;
  const waitMs = msUntilReset(findResetHeader(err)) ?? retryAfterMs;
  return Math.max(minMs, Math.min(maxMs, waitMs));
}

/** OpenRouter кладёт заголовки и в тело ошибки, и в сам ответ */
function findResetHeader(err) {
  const inBody = Object.entries(err.error?.metadata?.headers || {})
    .find(([name]) => name.toLowerCase() === 'x-ratelimit-reset');
  return inBody?.[1] ?? err.headers?.get?.('x-ratelimit-reset');
}

/** Время сброса бывает датой в миллисекундах, датой в секундах или числом секунд ожидания */
function msUntilReset(value) {
  const reset = Number(value);
  if (!Number.isFinite(reset) || reset <= 0) return null;
  if (reset > 1e12) return reset - Date.now() + RESET_MARGIN_MS;
  if (reset > 1e9) return reset * 1000 - Date.now() + RESET_MARGIN_MS;
  return reset * 1000;
}
