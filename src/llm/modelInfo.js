/** @fileoverview Баланс и лимиты ключа, размер окна контекста моделей */

import { fetchDuddyBalance, fetchDuddyModels } from '../models/duddy.js';
import { ollamaHost, PROVIDERS } from './providers.js';

const OLLAMA_DEFAULT_CONTEXT = 8192;
const DUDDY_DEFAULT_CONTEXT = 128000;
const DEFAULT_CONTEXT = 1000000;

// Запасные размеры, если список моделей не загрузился. Берётся первая строка, чьё слово есть в имени модели
const CONTEXT_BY_NAME = [
  { words: ['gemini', 'gemma'], size: 1000000 },
  { words: ['free', 'claude'], size: 200000 },
  { words: ['gpt-4.1', 'o3', 'o1'], size: 1000000 },
  { words: ['gpt-4', 'llama'], size: 128000 },
  { words: ['deepseek'], size: 64000 }
];

const ollamaContextCache = {};
let openRouterContextCache = null;

/** Загружает JSON. При любой ошибке возвращает null: эти сведения полезны, но не обязательны */
async function fetchJson(url, options, timeoutMs) {
  try {
    const res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/**
 * Загружает баланс и лимиты ключа. Есть у OpenRouter и Duddy Provider (только limit и usage).
 *
 * @param {string} apiKey
 * @param {string} [provider]
 * @returns {Promise<object|null>}
 */
export async function fetchKeyInfo(apiKey, provider = 'openrouter') {
  if (!apiKey) return null;
  if (provider === 'duddy') {
    const balance = await fetchDuddyBalance(apiKey).catch(() => null);
    return balance && { limit: balance.limit, usage: balance.used };
  }
  if (provider !== 'openrouter') return null;
  const headers = { Authorization: `Bearer ${apiKey}`, ...PROVIDERS.openrouter.headers };
  const json = await fetchJson('https://openrouter.ai/api/v1/key', { headers }, 3500);
  return json?.data || null;
}

/**
 * Узнаёт размер окна контекста модели в токенах.
 *
 * @param {string} [modelId]
 * @param {string} [provider]
 * @param {string} [apiKey] - Нужен только Duddy Provider
 * @returns {Promise<number>}
 */
export async function getModelContextLength(modelId = '', provider = 'openrouter', apiKey = '') {
  if (provider === 'duddy') {
    const models = await fetchDuddyModels(apiKey).catch(() => []);
    return models.find(model => model.id === modelId)?.contextLength ?? DUDDY_DEFAULT_CONTEXT;
  }
  return provider === 'ollama' ? ollamaContextLength(modelId) : openRouterContextLength(modelId);
}

async function ollamaContextLength(modelId) {
  if (!ollamaContextCache[modelId]) {
    const json = await fetchJson(`${ollamaHost()}/api/show`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modelId })
    }, 2000);
    // Имя поля зависит от архитектуры модели: llama.context_length, qwen2.context_length и т.п.
    const entry = Object.entries(json?.model_info || {})
      .find(([name, value]) => name.endsWith('.context_length') && typeof value === 'number');
    if (!entry) return OLLAMA_DEFAULT_CONTEXT;
    ollamaContextCache[modelId] = entry[1];
  }
  return ollamaContextCache[modelId];
}

async function openRouterContextLength(modelId) {
  if (!openRouterContextCache) {
    const json = await fetchJson('https://openrouter.ai/api/v1/models', {}, 3000);
    if (json) {
      openRouterContextCache = new Map((json.data || []).map(model => [model.id, model.context_length]));
    }
  }
  const known = openRouterContextCache?.get(modelId);
  if (known) return known;

  const name = (modelId || '').toLowerCase();
  const guess = CONTEXT_BY_NAME.find(({ words }) => words.some(word => name.includes(word)));
  return guess?.size ?? DEFAULT_CONTEXT;
}
