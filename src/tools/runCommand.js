/** @fileoverview Запуск процесса bash: окружение без ключей, лимит вывода, остановка по времени и Esc */

import { spawn } from 'node:child_process';

// Хвост важнее начала: итог тестов и сборки печатается в конце
const HEAD_CHARS = 3000;
const TAIL_CHARS = 9000;
const KILL_GRACE_MS = 2000;
const CLOSE_GRACE_MS = 500;

const SECRET_ENV = /API_?KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|PRIVATE_?KEY|ACCESS_?KEY/i;
const ANSI_SEQUENCE = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;
// Отключает цвета, постраничный вывод и вопросы: у команды нет терминала, и она зависла бы
const NON_INTERACTIVE_ENV = {
  CI: '1', NO_COLOR: '1', TERM: 'dumb', PAGER: 'cat', GIT_PAGER: 'cat', GIT_TERMINAL_PROMPT: '0'
};

/** Собирает окружение без ключей: иначе их показал бы простой `env`, а вывод уходит провайдеру */
function buildEnv() {
  const safe = Object.entries(process.env).filter(([name]) => !SECRET_ENV.test(name));
  return { ...Object.fromEntries(safe), ...NON_INTERACTIVE_ENV };
}

/** Хранит только начало и конец вывода: `yes` или большой лог не должны занять всю память */
function createOutputBuffer() {
  let head = '';
  let tail = '';
  let total = 0;

  return {
    add(text) {
      const room = HEAD_CHARS - head.length;
      total += text.length;
      head += text.slice(0, room);
      tail = (tail + text.slice(room)).slice(-TAIL_CHARS);
    },
    read() {
      const skipped = total - head.length - tail.length;
      const middle = skipped > 0 ? `\n...[Пропущено ${skipped} символов из середины вывода]...\n` : '';
      return `${head}${middle}${tail}`.replace(ANSI_SEQUENCE, '').replace(/\r\n?/g, '\n').trimEnd();
    }
  };
}

/**
 * Запускает команду и ждёт завершения. Ошибок не бросает, всё возвращает в результате.
 *
 * @param {string} command - Текст команды
 * @param {number} timeoutMs - Лимит времени
 * @param {AbortSignal} [signal] - Отмена пользователем
 * @returns {Promise<{ code: number|null, output: string, timedOut: boolean, aborted: boolean, error: Error|null }>}
 */
export function runCommand(command, timeoutMs, signal) {
  return new Promise((resolve) => {
    const child = spawn('bash', ['-c', command], {
      cwd: process.cwd(),
      env: buildEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
      // Своя группа процессов: `npm test` порождает дочерние, и остановить надо всех, а не только bash
      detached: true
    });

    const buffer = createOutputBuffer();
    let timedOut = false;
    let aborted = false;
    let exitCode = null;
    let killTimer = null;
    let closeTimer = null;

    const signalGroup = (name) => {
      try {
        // Минус перед pid — сигнал всей группе
        process.kill(-child.pid, name);
      } catch {
        // Группа уже завершилась
      }
    };
    const stopGroup = () => {
      signalGroup('SIGTERM');
      killTimer = setTimeout(() => signalGroup('SIGKILL'), KILL_GRACE_MS);
    };
    const onAbort = () => {
      aborted = true;
      stopGroup();
    };
    const timeoutTimer = setTimeout(() => {
      timedOut = true;
      stopGroup();
    }, timeoutMs);

    // Может сработать дважды (close и closeTimer), но повторный resolve ничего не меняет
    const finish = (error) => {
      clearTimeout(timeoutTimer);
      clearTimeout(killTimer);
      clearTimeout(closeTimer);
      signal?.removeEventListener('abort', onAbort);
      child.stdout.destroy();
      child.stderr.destroy();
      resolve({ code: exitCode, output: buffer.read(), timedOut, aborted, error });
    };

    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8');
      stream.on('data', buffer.add);
    }

    if (signal?.aborted) {
      onAbort();
    } else {
      signal?.addEventListener('abort', onAbort, { once: true });
    }

    child.on('error', finish);
    child.on('exit', (code) => {
      exitCode = code;
      // Фоновый процесс команды держал бы вывод открытым и остался бы работать после хода
      signalGroup('SIGTERM');
      closeTimer = setTimeout(() => finish(null), CLOSE_GRACE_MS);
    });
    child.on('close', () => finish(null));
  });
}
