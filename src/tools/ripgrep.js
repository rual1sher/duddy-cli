/** @fileoverview Запуск ripgrep (rg) для инструментов grep и glob */

import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { ToolError } from './toolError.js';

const TIMEOUT_MS = 15000;
const COMMON_ARGS = ['--no-config', '--no-require-git', '--sort', 'path'];
// Идёт последним: у rg приоритет за более поздним --glob, иначе glob от модели открыл бы .git
const EXCLUDE_GIT = '--glob=!.git';

/**
 * Запускает rg и передаёт строки вывода в onLine по одной.
 *
 * @param {string[]} options - Параметры rg
 * @param {string[]} target - Что и где искать, идёт после всех параметров
 * @param {(line: string) => Promise<boolean>} onLine - Возвращает false, чтобы остановить поиск
 * @returns {Promise<{ code: number|null, error: Error|null, stderr: string, timedOut: boolean, stopped: boolean }>}
 */
export async function runRg(options, target, onLine) {
  const args = [...COMMON_ARGS, ...options, EXCLUDE_GIT, ...target];
  const child = spawn('rg', args, { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'] });

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    child.kill();
  }, TIMEOUT_MS);

  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => { stderr += chunk; });

  // Подписка до чтения строк: rg может завершиться раньше, чем мы дочитаем вывод
  const finished = new Promise((resolve) => {
    const finish = (code, error) => {
      clearTimeout(timer);
      resolve({ code, error });
    };
    child.on('error', (error) => finish(null, error));
    child.on('close', (code) => finish(code, null));
  });

  let stopped = false;
  const lines = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  for await (const line of lines) {
    if (await onLine(line) === false) {
      stopped = true;
      child.kill();
      break;
    }
  }

  const { code, error } = await finished;
  return { code, error, stderr, timedOut, stopped };
}

/** Останавливает инструмент, если rg не запустился или не понял запрос */
export function checkRgResult({ code, error, stderr }, foundAnything) {
  if (error?.code === 'ENOENT') {
    throw new ToolError(
      'Ошибка: для поиска нужен ripgrep (rg), он не установлен. ' +
      'Установка: https://github.com/BurntSushi/ripgrep#installation', null
    );
  }
  if (error) throw new ToolError(`Ошибка: ${error.message}`, null);

  // Код 2 бывает и при частичном успехе (нет прав на одну папку), тогда показываем найденное
  if (code === 2 && !foundAnything) {
    const reason = stderr.split('\n').map(line => line.trim()).find(Boolean) || 'неизвестная ошибка';
    throw new ToolError(`Ошибка: некорректный запрос: ${reason}`, null);
  }
}
