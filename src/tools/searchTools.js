/** @fileoverview Инструменты поиска: grep (по содержимому) и glob (по именам файлов) */

import fs from 'node:fs/promises';
import path from 'node:path';
import { checkRgResult, runRg } from './ripgrep.js';
import { resolveSafePath } from './safePath.js';
import { scanSecrets } from './secretScan.js';
import { classifyPath } from './sensitivePath.js';
import { ToolError } from './toolError.js';

const MAX_MATCHES = 100;
const MAX_FILES = 200;
const MAX_OUTPUT_CHARS = 12000;
const MAX_LINE_CHARS = 240;
// Запас в лимите вывода под примечание «Показаны первые…»
const LIMIT_NOTE_RESERVE = 120;
const TIMEOUT_NOTE = '...[Поиск не завершён: превышен таймаут]...';

/**
 * Ищет текст в файлах проекта.
 *
 * @param {object} args
 * @param {string} args.pattern - Регулярное выражение или текст
 * @param {string} [args.path] - Где искать
 * @param {string} [args.glob] - Фильтр файлов
 * @param {boolean} [args.case_insensitive] - Без учёта регистра
 * @param {boolean} [args.literal] - Искать как обычный текст
 * @returns {Promise<string>}
 */
export async function grepFiles(args) {
  const pattern = requirePattern(args);
  const relPath = await resolveSearchTarget(args.path);

  const options = ['--json', '--max-count', '20', '--max-filesize', '2M'];
  // Модель обычно ищет слово строчными буквами, а в коде оно бывает внутри applyLoyaltyDiscount
  options.push(args.case_insensitive ? '-i' : '--smart-case');
  if (args.literal) options.push('-F');
  if (args.glob) options.push(`--glob=${args.glob}`);

  const results = [];
  const searchable = new Map(); // файл → можно ли показывать совпадения из него
  let outputChars = 0;

  const result = await runRg(options, ['-e', pattern, '--', relPath], async (line) => {
    const match = parseMatch(line);
    if (!match) return true;

    const { file, text } = match;
    if (!searchable.has(file)) searchable.set(file, await isSearchable(file));
    if (!searchable.get(file)) return true;

    const shown = text.length > MAX_LINE_CHARS ? `${text.slice(0, MAX_LINE_CHARS)}…` : text;
    const formatted = `${path.relative(process.cwd(), file)}:${match.lineNumber}: ${shown}`;
    if (outputChars + formatted.length + LIMIT_NOTE_RESERVE > MAX_OUTPUT_CHARS) return false;

    results.push(formatted);
    outputChars += formatted.length + 1;
    return results.length < MAX_MATCHES;
  });
  checkRgResult(result, results.length > 0);

  const output = [...results];
  if (results.length === 0 && !result.timedOut) {
    const globHint = args.glob
      ? ` (с фильтром ${args.glob}, шаблон src/*.js не заходит в подпапки, нужен src/**/*.js)`
      : '';
    output.push(`Совпадений нет: ${pattern}${globHint}`);
  }
  if (results.length === 0 && result.timedOut) output.push(TIMEOUT_NOTE);
  if (result.stopped) {
    output.push(`...[Показаны первые ${results.length} совпадений. Уточни запрос: pattern, path или glob]...`);
  }
  const hiddenFiles = [...searchable.values()].filter(allowed => !allowed).length;
  if (hiddenFiles > 0) {
    output.push(`...[Скрыто файлов с секретами: ${hiddenFiles}. Чтобы увидеть их, используй read_file]...`);
  }
  if (results.length > 0 && result.timedOut) output.push(TIMEOUT_NOTE);
  return output.join('\n');
}

/**
 * Ищет файлы по шаблону имени. Имена файлов не секрет: их показывает и list_dir.
 *
 * @param {{ pattern: string, path?: string }} args - Шаблон, например "src/*.js", и где искать
 * @returns {Promise<string>}
 */
export async function globFiles(args) {
  const pattern = requirePattern(args);
  const relPath = await resolveSearchTarget(args.path);
  const files = [];

  const result = await runRg(['--files', `--glob=${pattern}`], ['--', relPath], async (line) => {
    if (!line) return true;
    const file = path.resolve(line);
    const realPath = await fs.realpath(file).catch(() => file);
    if (classifyPath(file, realPath) === 'forbidden') return true;

    files.push(path.relative(process.cwd(), file));
    return files.length < MAX_FILES;
  });
  checkRgResult(result, files.length > 0);

  if (files.length === 0) {
    return result.timedOut ? TIMEOUT_NOTE : `Файлов нет: ${pattern}`;
  }
  const output = [`Найдено файлов: ${files.length}`, ...files];
  if (result.stopped) output.push(`...[Показаны первые ${MAX_FILES}. Уточни pattern]...`);
  if (result.timedOut) output.push(TIMEOUT_NOTE);
  return output.join('\n');
}

function requirePattern({ pattern }) {
  const text = String(pattern ?? '');
  if (!text) throw new ToolError('Ошибка: не указан pattern.', null);
  return text;
}

/** Проверяет, где искать: указанный явно путь rg просматривает, даже если файл скрытый */
async function resolveSearchTarget(targetPath) {
  const { fullPath, relPath, realPath } = await resolveSafePath(targetPath);
  if (classifyPath(fullPath, realPath)) {
    throw new ToolError(
      `Ошибка: Доступ запрещён — "${relPath}" может содержать секреты, поиск по нему недоступен. ` +
      'Используй read_file, пользователь подтвердит доступ.'
    );
  }
  return relPath;
}

/** Достаёт совпадение из строки JSON. Служебные события rg (begin, end, summary) пропускаются */
function parseMatch(line) {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    return null;
  }
  const file = event.data?.path?.text;
  const text = event.data?.lines?.text;
  if (event.type !== 'match' || typeof file !== 'string' || typeof text !== 'string') return null;
  return { file: path.resolve(file), text: text.replace(/\r?\n$/, ''), lineNumber: event.data.line_number };
}

/**
 * Решает, можно ли показывать совпадения из файла. Проверяется файл целиком, а не строка:
 * строка base64 из тела приватного ключа сама по себе на секрет не похожа.
 * Если файл не удалось проверить, он считается секретным.
 */
async function isSearchable(file) {
  try {
    const realPath = await fs.realpath(file);
    if (classifyPath(file, realPath)) return false;
    return scanSecrets(await fs.readFile(realPath, 'utf8')).length === 0;
  } catch {
    return false;
  }
}
