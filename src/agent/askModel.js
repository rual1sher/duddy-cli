/**
 * @fileoverview Один шаг хода: запрос к модели, потоковый ответ и учёт токенов
 */

import { streamChatCompletion } from '../llm/stream.js';
import { streamWithRetry } from '../llm/retry.js';
import { extractTextToolCalls } from '../llm/textToolCalls.js';
import { AGENT_TOOLS } from '../tools/definitions.js';
import { fetchOllamaRuntimeContext, ollamaContextWarning } from '../models/ollama.js';
import { toolsForMode } from './modes.js';
import { recordUsage } from './usage.js';

/**
 * Спрашивает модель и возвращает её ответ. Текст по мере поступления уходит в событие onText.
 *
 * @param {object} turn - Состояние хода (см. runAgentTurn)
 * @returns {Promise<{ content: string, toolCalls: Array<object> }>}
 */
export async function askModel(turn) {
  const { session, ctx, emit } = turn;
  const tools = ctx.noTools ? undefined : toolsForMode(AGENT_TOOLS, ctx.mode);

  const result = await requestAnswer(turn, tools);
  const { usage, rateLimits } = result;
  let content = result.content || '';
  let toolCalls = result.toolCalls || [];

  // Локальные модели иногда пишут вызов инструмента обычным текстом
  if (session.provider === 'ollama' && tools && toolCalls.length === 0 && content) {
    const extracted = extractTextToolCalls(content, tools);
    if (extracted.calls.length > 0) {
      toolCalls = extracted.calls;
      content = extracted.rest;
    }
  }

  if (usage) {
    turn.lastUsage = usage;
    recordUsage(session, usage, turn.turnUsage);
  }
  if (session.provider === 'ollama' && usage?.prompt_tokens) {
    await checkOllamaContext(session, usage.prompt_tokens, emit);
  }

  emit('onRequestDone', { usage, rateLimits });
  await emit('onStepEnd');
  return { content, toolCalls };
}

/** Отправляет запрос. При обрыве сохраняет в ошибке всё, что успели получить за ход */
async function requestAnswer(turn, tools) {
  const { session, messages, newMessages, signal, emit } = turn;
  let stepText = '';

  const sendRequest = () => {
    emit('onPhase', 'thinking');
    return streamChatCompletion({
      provider: session.provider,
      apiKey: session.apiKey,
      model: session.model,
      sessionId: session.id,
      messages,
      tools,
      temperature: session.temperature ?? 0.4,
      reasoningEffort: session.reasoningEffort,
      signal,
      onModel: (model) => {
        turn.routedModel = model;
        session.lastRoutedModel = model;
        emit('onModel', model);
      },
      onReasoning: () => emit('onPhase', 'reasoning'),
      onChunk: (chunk) => {
        stepText += chunk;
        emit('onText', chunk);
      },
      onTextReset: (text) => {
        stepText = text;
        emit('onTextReset', text);
      },
      onWarning: (text) => emit('onWarning', text),
      onRequest: () => { turn.requestCount++; }
    });
  };

  try {
    return await streamWithRetry(sendRequest, {
      signal,
      // Если текст уже на экране, повтор напечатал бы ответ второй раз
      canRetry: () => !stepText,
      onWait: ({ rateLimited, overloaded }) => {
        const waitPhase = rateLimited ? 'ratelimit' : 'thinking';
        emit('onPhase', overloaded ? 'overloaded' : waitPhase);
      }
    });
  } catch (err) {
    err.partialMessages = [...newMessages];
    if (stepText.trim()) {
      err.partialMessages.push({ role: 'assistant', content: `${stepText}\n\n(ответ оборван)` });
    }
    err.requestCount = turn.requestCount;
    throw err;
  }
}

/** Узнаёт настоящее окно контекста Ollama и один раз на модель предупреждает, что оно почти заполнено */
async function checkOllamaContext(session, promptTokens, emit) {
  const { model } = session;
  if (session.ollamaRuntimeContextModel !== model || session.ollamaRuntimeContext === undefined) {
    session.ollamaRuntimeContext = await fetchOllamaRuntimeContext(model);
    session.ollamaRuntimeContextModel = model;
  }

  const contextLength = session.ollamaRuntimeContext;
  if (typeof contextLength !== 'number') return;
  session.contextLength = contextLength;

  session.ollamaContextWarned ??= new Set();
  if (session.ollamaContextWarned.has(model)) return;
  const warning = ollamaContextWarning(promptTokens, contextLength);
  if (warning) {
    session.ollamaContextWarned.add(model);
    emit('onWarning', warning);
  }
}
