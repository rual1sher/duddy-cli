/**
 * @fileoverview Сжатие истории диалога в пересказ, когда окно контекста модели почти заполнено
 */

import { streamWithRetry } from '../llm/retry.js';
import { streamChatCompletion } from '../llm/stream.js';

export const COMPACT_THRESHOLD = 0.8;
export const KEEP_RECENT_TURNS = 2;
// Текст для пересказа должен занимать не больше ~60–75% окна, чтобы осталось место под ответ
export const SUMMARY_INPUT_CHARS_PER_TOKEN = 1.5;

const MAX_ARGUMENT_CHARS = 300;
const MAX_RESULT_CHARS = 1500;

export const SUMMARY_PROMPT =
  'Сжать историю диалога пользователя с ассистентом-агентом для продолжения работы.\n' +
  'Сохранить:\n' +
  '- цели и просьбы пользователя;\n' +
  '- принятые решения;\n' +
  '- какие файлы созданы, изменены или удалены и что в них сделано;\n' +
  '- команды и их важные результаты;\n' +
  '- ошибки и как их решили;\n' +
  '- что осталось сделать.\n' +
  'Без вступлений и оценок, маркированным списком, не длиннее 1500 слов.';

/**
 * Проверяет, занял ли последний запрос 80% окна или больше. Если размеры неизвестны, сжимать не нужно.
 *
 * @param {object} session - Текущая сессия
 * @returns {boolean}
 */
export function needsCompaction(session) {
  const used = session.lastUsage?.total_tokens;
  const limit = session.contextLength;
  return used > 0 && limit > 0 && used >= limit * COMPACT_THRESHOLD;
}

/**
 * Делит историю на старую часть (для пересказа) и последние ходы (останутся дословно).
 * Граница всегда перед сообщением пользователя: вызов инструмента нельзя отрывать от его результата.
 *
 * @param {Array<object>} messages - История
 * @param {number} [keepTurns] - Сколько последних ходов оставить
 * @returns {{ old: Array<object>, recent: Array<object> }}
 */
export function splitHistory(messages, keepTurns = KEEP_RECENT_TURNS) {
  const turnStarts = [];
  messages.forEach((msg, i) => {
    if (msg.role === 'user') turnStarts.push(i);
  });

  const cutoff = turnStarts.length > keepTurns ? turnStarts.at(-keepTurns) : 0;
  return { old: messages.slice(0, cutoff), recent: messages.slice(cutoff) };
}

/** Возвращает текст сообщения. Содержимое бывает строкой или списком частей (текст, изображения) */
function contentToText(content) {
  if (!Array.isArray(content)) return content || '';
  return content
    .map((part) => (part.type === 'image_url' ? '[изображение]' : part.text || ''))
    .join('');
}

/** Превращает одно сообщение истории в строки текста */
function messageToLines(msg) {
  const text = contentToText(msg.content);
  if (msg.role === 'user') return [`Пользователь: ${text}`];
  if (msg.role === 'tool') return [`Результат ${msg.name || 'tool'}: ${text.slice(0, MAX_RESULT_CHARS)}`];
  if (msg.role !== 'assistant') return [];

  const calls = (msg.tool_calls || []).map(({ function: fn }) =>
    `Вызов инструмента ${fn?.name || 'tool'}: ${(fn?.arguments || '').slice(0, MAX_ARGUMENT_CHARS)}`);
  return text ? [`Duddy: ${text}`, ...calls] : calls;
}

/**
 * Превращает историю в обычный текст для пересказа. Если он длиннее maxChars, отрезается начало.
 *
 * @param {Array<object>} messages - История
 * @param {number} [maxChars] - Максимальная длина
 * @returns {string}
 */
export function historyToText(messages, maxChars = Infinity) {
  const text = messages.flatMap(messageToLines).join('\n');
  return text.length > maxChars ? `[начало истории обрезано]\n${text.slice(-maxChars)}` : text;
}

/**
 * Просит модель пересказать сообщения.
 *
 * @param {object} session - Текущая сессия
 * @param {Array<object>} messages - Что пересказать
 * @param {object} [options]
 * @param {AbortSignal} [options.signal] - Сигнал отмены
 * @param {Function} [options.onRequest] - Вызывается перед каждым HTTP-запросом
 * @returns {Promise<string>}
 */
export async function summarize(session, messages, { signal, onRequest } = {}) {
  const maxChars = Math.max(8000, Math.floor((session.contextLength || 32000) * SUMMARY_INPUT_CHARS_PER_TOKEN));
  const askSummary = () => streamChatCompletion({
    provider: session.provider,
    apiKey: session.apiKey,
    model: session.model,
    sessionId: session.id,
    messages: [
      { role: 'system', content: SUMMARY_PROMPT },
      { role: 'user', content: historyToText(messages, maxChars) }
    ],
    temperature: 0.2,
    reasoningEffort: session.reasoningEffort,
    signal,
    onRequest
  });

  const result = await streamWithRetry(askSummary, { signal, canRetry: () => true });
  const summary = (result?.content || '').trim();
  if (!summary) throw new Error('Модель вернула пустой пересказ истории');
  return summary;
}

/** Сообщения, которые занимают в истории место пересказанных */
export function summaryMessages(summary) {
  return [
    { role: 'user', content: '[Сжатая история предыдущего диалога]\n\n' + summary },
    { role: 'assistant', content: 'Понял, продолжаю с учётом этой истории.' }
  ];
}

/**
 * Просит модель пересказать старую часть истории и заменяет её этим пересказом.
 *
 * @param {object} session - Текущая сессия
 * @param {object} [options]
 * @param {AbortSignal} [options.signal] - Сигнал отмены
 * @param {Function} [options.onRequest] - Вызывается перед каждым HTTP-запросом
 * @returns {Promise<{ compacted: boolean, removed?: number }>}
 */
export async function compactHistory(session, { signal, onRequest } = {}) {
  const { old, recent } = splitHistory(session.messages || []);
  if (old.length === 0) return { compacted: false };

  const summary = await summarize(session, old, { signal, onRequest });
  replaceHistory(session, [...summaryMessages(summary), ...recent]);
  return { compacted: true, removed: old.length };
}

/**
 * Запасной вариант, если пересказ не удался: удаляет старые сообщения, последние 2 хода остаются.
 *
 * @param {object} session - Текущая сессия
 * @returns {number} Сколько сообщений удалено
 */
export function dropOldHistory(session) {
  const { old, recent } = splitHistory(session.messages || []);
  replaceHistory(session, recent);
  return old.length;
}

/** Меняет историю и сбрасывает расход: он относился к старой, длинной истории */
function replaceHistory(session, messages) {
  session.messages = messages;
  session.lastUsage = null;
}
