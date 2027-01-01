/** @fileoverview Фоновый прогрев локальной модели, чтобы первый ответ пришёл быстрее */

import { toolsForMode } from '../agent/modes.js';
import { ensureLocalModelInfo } from '../models/catalog.js';
import { systemPromptFor } from '../session/config.js';
import { AGENT_TOOLS } from '../tools/definitions.js';
import { createClient } from './client.js';
import { buildRequestPayload } from './payload.js';
import { getProvider } from './providers.js';

/**
 * Отправляет запрос с ответом в один токен: Ollama загружает модель в память и запоминает начало запроса.
 * Поэтому промпт и инструменты здесь должны быть такими же, как в настоящем ходе.
 *
 * @param {object} session
 * @param {object} [options]
 * @param {string} [options.mode] - Режим разрешений, от него зависит список инструментов
 * @returns {Promise<boolean>} true, если прогрев удался
 */
export async function warmupLocalModel(session, { mode = 'default' } = {}) {
  if (!session?.model || !getProvider(session.provider).local) return false;

  try {
    await ensureLocalModelInfo(session.model);
    const payload = buildRequestPayload({
      provider: session.provider,
      model: session.model,
      messages: [
        { role: 'system', content: systemPromptFor(session) },
        { role: 'user', content: '.' }
      ],
      tools: toolsForMode(AGENT_TOOLS, mode),
      temperature: session.temperature ?? 0.4,
      maxTokens: 1,
      reasoningEffort: session.reasoningEffort,
      sessionId: session.id,
      stream: false
    });
    await createClient(session.apiKey || 'ollama', session.provider).chat.completions.create(payload);
    return true;
  } catch {
    // Прогрев не обязателен: ошибку пользователь увидит при настоящем запросе
    return false;
  }
}
