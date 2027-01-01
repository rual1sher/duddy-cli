/** @fileoverview Инструмент bash: проверка команды, подтверждение, запуск и ответ модели */

import { requestApproval, requireApproval } from './approval.js';
import { classifyCommand } from './commandPolicy.js';
import { commandPreview } from './preview.js';
import { runCommand } from './runCommand.js';
import { scanSecrets } from './secretScan.js';
import { ToolError } from './toolError.js';

const DEFAULT_TIMEOUT_SECONDS = 120;
const MAX_TIMEOUT_SECONDS = 600;
const TITLE_CHARS = 80;

/**
 * Выполняет команду bash по запросу модели.
 *
 * @param {{ command: string, timeout_seconds?: number }} args
 * @param {object} ctx - Контекст инструмента
 * @param {Function} log - Сообщение пользователю
 * @param {object} meta - meta.secret: вывод нельзя оставлять в истории
 * @returns {Promise<string>}
 */
export async function runBash(args, ctx, log, meta) {
  const command = typeof args.command === 'string' ? args.command.trim() : '';
  if (!command) throw new ToolError('Ошибка: не указана команда.', null);

  await approveCommand(command, ctx);

  const timeoutSeconds = parseTimeout(args.timeout_seconds);
  const result = await runCommand(command, timeoutSeconds * 1000, ctx.signal);
  if (result.error) {
    throw new ToolError(`Ошибка: не удалось запустить bash: ${result.error.message}`, null);
  }

  // Проверяем вывод до отправки модели: команда могла показать секрет как угодно
  const findings = scanSecrets(result.output);
  if (findings.length > 0) {
    await approveSecretOutput(findings, result.code, ctx);
    meta.secret = true;
  }
  return formatResult(result, timeoutSeconds);
}

/** Пропускает команду дальше или останавливает инструмент. Уровни риска — в commandPolicy.js */
async function approveCommand(command, ctx) {
  const { level, reason } = classifyCommand(command, process.cwd());
  if (level === 'safe') return;
  if (level === 'forbidden') {
    throw new ToolError(`Ошибка: Доступ запрещён — команда обращается к защищённым данным: ${reason}.`);
  }
  if (ctx.mode === 'plan') {
    throw new ToolError('Отклонено: режим планирования, разрешены только безопасные команды для чтения.', null);
  }

  const { title, preview } = describeCommand(command, reason);
  if (level === 'dangerous') {
    // Спрашивается каждый раз, даже с --yes
    await requireApproval('bash', title, ctx, preview, {
      sensitive: true,
      deniedMessage: `Отклонено: опасная команда (${reason}), нужно явное подтверждение ` +
        'в интерактивном режиме. Флаг --yes его не заменяет.'
    });
    return;
  }

  if (ctx.allowCommands || ctx.allowedCommands?.has(command)) return;
  await requireApproval('bash', title, ctx, preview, {
    commandKey: command,
    deniedMessage: 'Отклонено: команда требует подтверждения, но интерактивный ввод недоступен ' +
      '(запустите duddy с флагом --yes, чтобы разрешить обычные команды).'
  });
}

/** Подпись (для ответа модели, в диалоге её не видно) и предпросмотр команды целиком */
function describeCommand(command, reason) {
  const lines = command.split('\n');
  const isShort = lines.length === 1 && command.length <= TITLE_CHARS;
  const title = isShort ? command : `${lines[0].slice(0, TITLE_CHARS)}…`;

  const preview = [{ kind: 'info', text: `Папка: ${process.cwd()}` }];
  if (reason) {
    preview.push({ kind: 'warn', text: `Опасная команда: ${reason}. Спрашивается каждый раз.` });
  }
  return { title, preview: [...preview, ...commandPreview(command)] };
}

/** Спрашивает, показать ли модели вывод, похожий на секрет. Сама команда уже выполнена */
async function approveSecretOutput(findings, code, ctx) {
  const preview = [
    { kind: 'warn', text: 'В выводе команды похоже на секрет. Если разрешить, его увидят модель и провайдер' },
    ...findings.map(({ label, line }) => ({ kind: 'warn', text: `${label}, строка ${line}` }))
  ];
  const { approved } = await requestApproval('bash', 'показать вывод модели', ctx, preview, {
    sensitive: true,
    deniedMessage: 'Отклонено: вывод команды похож на секрет и не показан. Команда выполнена.'
  });
  if (!approved) {
    const status = code === 0 ? 'Команда выполнена' : `Команда завершилась с кодом ${code}`;
    throw new ToolError(`Отклонено: ${status}, но вывод похож на секрет и не показан.`, null);
  }
}

function parseTimeout(value) {
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return DEFAULT_TIMEOUT_SECONDS;
  return Math.min(seconds, MAX_TIMEOUT_SECONDS);
}

/** Оформляет итог для модели: по первому слову видно, удалась ли команда */
function formatResult({ code, output, timedOut, aborted }, timeoutSeconds) {
  const body = output ? `\n${output}` : '';
  if (aborted) return `Отклонено: команда прервана пользователем${body}`;
  if (timedOut) return `Ошибка: команда остановлена по таймауту ${timeoutSeconds} с${body}`;
  if (code !== 0) return `Ошибка: код выхода ${code ?? 'неизвестен'}${body}`;
  return output || '(команда завершилась без вывода)';
}
