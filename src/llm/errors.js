/** @fileoverview Понятный текст ошибок API и подсказки, что делать дальше */

import { isProviderOverload, parseQuotaError, recordQuotaHit } from '../models/limits.js';
import { noteModelError, UNAVAILABLE_REASONS } from '../models/status.js';
import { getProvider } from './providers.js';

/**
 * Достаёт текст ошибки. Провайдеры прячут его в JSON: «404 [{"error":{"message":"..."}}]».
 *
 * @param {Error|object|string} err
 * @returns {string}
 */
export function errorText(err) {
  const raw = String(err?.message || err || '');
  const match = raw.match(/"message"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (!match) return raw;

  let text = match[1];
  try {
    // Раскрывает \n, \" и \uXXXX внутри строки
    text = JSON.parse(`"${text}"`);
  } catch {
    // Останется как есть
  }
  const status = err?.status || raw.match(/^(\d{3})\s/)?.[1];
  return status ? `${status}: ${text}` : text;
}

/**
 * Запоминает проблему модели (лимит, перегрузка, недоступность) и возвращает подсказку пользователю.
 *
 * @param {Error|object} err - Ошибка хода
 * @param {object} [session] - Текущая сессия
 * @returns {string|null}
 */
export function handleModelError(err, session) {
  if (session?.provider && session.model) {
    if (err?.status === 429) recordQuotaHit(session.provider, session.model, err);
    const reason = noteModelError(session.provider, session.model, err);
    if (reason) {
      return `Модель ${UNAVAILABLE_REASONS[reason]} — она скрыта из списка, выберите другую через /model`;
    }
  }
  return errorHint(err, session);
}

/**
 * Подбирает подсказку к типичной ошибке. Порядок проверок важен: берётся первая подходящая.
 *
 * @param {Error|object} err
 * @param {object} [session]
 * @returns {string|null}
 */
export function errorHint(err, session) {
  if (!err) return null;
  const msg = (err.message || '').toLowerCase();
  const status = err.status || err.statusCode || 0;
  const mentions = (...parts) => parts.some(part => msg.includes(part));
  // Код бывает и отдельным полем, и только внутри текста
  const hasStatus = (code) => status === code || msg.includes(String(code));

  const ollamaHint = session?.provider === 'ollama' && findOllamaHint(err, status, mentions);
  if (ollamaHint) return ollamaHint;

  // Раньше остальных: в тексте есть суммы, их цифры могут совпасть с кодом другой ошибки
  if (session?.provider === 'duddy' && mentions('budget has been exceeded')) {
    // «Key=» есть только в отказе по балансу самого ключа, иначе исчерпан общий лимит сервиса
    return mentions('key=')
      ? 'Баланс Duddy исчерпан — пополните счёт или выберите другую модель через /model'
      : 'Сервис Duddy временно не принимает запросы — попробуйте позже или выберите другую модель через /model';
  }
  if (hasStatus(503) || mentions('high demand')) {
    return 'Модель сейчас не отвечает или перегружена — повторите позже или выберите другую через /model';
  }
  if (hasStatus(429) || mentions('free-models-per-day', 'free-models-per-min', 'rate limit')) {
    return findLimitHint(err, msg);
  }
  if (hasStatus(402) || mentions('credits', 'insufficient_quota')) {
    return `На балансе ${getProvider(session?.provider).title} недостаточно средств — ` +
      'пополните счёт или выберите другую модель через /model';
  }

  const isKeyRejected = hasStatus(401) || hasStatus(403) ||
    mentions('unauthorized', 'неверный ключ', 'invalid api key') ||
    (status === 400 && mentions('api key', 'api_key', 'ключ'));
  if (!session?.apiKey || isKeyRejected) {
    return 'Ключ не подошёл — выполните /login';
  }
  if (hasStatus(404) || mentions('not found', 'no endpoints found', 'unavailable')) {
    return 'Модель недоступна — выберите другую через /model';
  }
  return null;
}

function findOllamaHint(err, status, mentions) {
  const codes = [err.code, err.cause?.code, err.cause?.cause?.code];
  if (codes.includes('ECONNREFUSED') || mentions('connection error', 'fetch failed', 'econnrefused')) {
    return 'Ollama не отвечает — запустите её (ollama serve) или выберите другую модель через /model';
  }
  if (mentions('does not support tools')) {
    return 'Эта модель Ollama не умеет вызывать инструменты — выберите другую через /model';
  }
  if (mentions('exceeds the available context size')) {
    return 'Запрос не помещается в память модели. Увеличьте память в настройках Ollama ' +
      '(OLLAMA_CONTEXT_LENGTH, например 16384) — см. README, раздел «Память локальной модели», ' +
      'либо начните заново через /clear';
  }
  if (status === 404 || mentions('not found')) {
    return 'Модели нет в Ollama — скачайте её (ollama pull <модель>) или выберите другую через /model';
  }
  return null;
}

function findLimitHint(err, msg) {
  const limit = `${parseQuotaError(err)?.metric || ''} ${msg}`;
  if (limit.includes('free-models-per-day')) {
    return 'Дневной лимит бесплатных моделей OpenRouter исчерпан — он общий для всех :free моделей, ' +
      'сброс в 00:00 UTC. Выберите платную модель или Ollama через /model';
  }
  if (limit.includes('free-models-per-min')) {
    return 'Минутный лимит OpenRouter (20 запросов в минуту) — подождите минуту и напишите «продолжай»';
  }
  if (isProviderOverload(err)) {
    return 'Поставщик модели перегружен, ваш лимит ни при чём — подождите пару минут или выберите другую через /model';
  }
  return 'Превышен лимит запросов для этой модели — подождите или выберите другую через /model';
}
