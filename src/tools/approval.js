/** @fileoverview Подтверждение опасных действий пользователем */

import { ToolError } from './toolError.js';

/**
 * Спрашивает пользователя, можно ли выполнить действие.
 * «Да на всю сессию» для файлов не действует на секреты и команды: они спрашиваются отдельно.
 *
 * @param {string} name - Имя инструмента
 * @param {string} relPath - Путь или короткая подпись команды
 * @param {object} [ctx] - Контекст инструмента
 * @param {Array<object>} [preview] - Строки предпросмотра
 * @param {object} [options]
 * @param {boolean} [options.sensitive] - Действие может раскрыть секреты или навредить
 * @param {string} [options.commandKey] - Текст команды: ответ «на всю сессию» запомнит только её
 * @param {string} [options.deniedMessage] - Ответ, если спросить некого (нет терминала)
 * @returns {Promise<{ approved: boolean, message?: string }>}
 */
export async function requestApproval(name, relPath, ctx = {}, preview = [], options = {}) {
  const { sensitive = false, commandKey, deniedMessage } = options;

  if (ctx.autoApprove && !sensitive && !commandKey) return { approved: true };

  if (ctx.canPrompt === false || !ctx.approve) {
    const message = deniedMessage ?? nobodyToAskMessage(name, relPath, sensitive);
    ctx.log?.('warn', message);
    return { approved: false, message };
  }

  const waitStart = Date.now();
  let answer;
  try {
    answer = await ctx.approve({ name, relPath, preview, sensitive, scope: commandKey ? 'command' : 'file' });
  } finally {
    ctx.approvalWaitMs = (ctx.approvalWaitMs || 0) + (Date.now() - waitStart);
  }

  if (answer === 'yes') return { approved: true };
  if (answer === 'all' && !sensitive) {
    allowForSession(ctx, commandKey);
    return { approved: true };
  }

  ctx.log?.('warn', '⊘ Отменено');
  return {
    approved: false,
    message: `Отклонено пользователем: действие ${name} для "${relPath}" не выполнено. ` +
      'Не повторяй это действие без нового запроса пользователя.'
  };
}

/** То же самое, но отказ останавливает инструмент. Параметры как у requestApproval */
export async function requireApproval(...args) {
  const { approved, message } = await requestApproval(...args);
  // null: об отказе пользователю уже сообщил requestApproval
  if (!approved) throw new ToolError(message, null);
}

/** Запоминает ответ «на всю сессию»: для команды — только её точный текст, для файлов — все правки */
function allowForSession(ctx, commandKey) {
  if (commandKey) {
    ctx.allowedCommands ??= new Set();
    ctx.allowedCommands.add(commandKey);
  } else if (ctx.setMode) {
    ctx.setMode('acceptEdits');
  } else {
    ctx.autoApprove = true;
  }
}

function nobodyToAskMessage(name, relPath, sensitive) {
  return sensitive
    ? `Отклонено: "${relPath}" может содержать секреты, для ${name} нужно явное подтверждение ` +
      'в интерактивном режиме (флаг --yes его не заменяет).'
    : `Отклонено: действие "${name}" требует подтверждения, но интерактивный ввод недоступен ` +
      '(запустите duddy с флагом --yes, чтобы разрешить изменения файлов).';
}

/**
 * Сколько миллисекунд идёт работа без времени, пока ждали ответа пользователя в диалоге.
 *
 * @param {number} startedAt - Время начала (Date.now())
 * @param {object} [ctx] - Контекст инструментов: approvalWaitMs копит requestApproval
 * @returns {number}
 */
export function activeTime(startedAt, ctx) {
  return Math.max(0, Date.now() - startedAt - (ctx?.approvalWaitMs || 0));
}
