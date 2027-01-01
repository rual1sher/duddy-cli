/**
 * @fileoverview Учёт расхода токенов за ход и сессию
 */

/**
 * Прибавляет токены одного ответа к счётчикам хода, сессии и текущей модели.
 *
 * @param {object} session - Текущая сессия
 * @param {object} usage - Расход из ответа провайдера
 * @param {{ input: number, output: number, cached: number }} turnUsage - Счётчик хода
 */
export function recordUsage(session, usage, turnUsage) {
  turnUsage.input += usage.prompt_tokens || 0;
  turnUsage.output += usage.completion_tokens || 0;
  turnUsage.cached += usage.prompt_tokens_details?.cached_tokens || 0;

  const total = usage.total_tokens || 0;
  session.lastUsage = usage;
  session.totalTokens = (session.totalTokens || 0) + total;

  session.modelUsage ??= {};
  const modelUsage = session.modelUsage[session.model] ??= { lastTokens: 0, totalTokens: 0 };
  modelUsage.lastTokens = total;
  modelUsage.totalTokens += total;
}
