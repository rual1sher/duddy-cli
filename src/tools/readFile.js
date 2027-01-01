/** @fileoverview Инструмент read_file: чтение файла порциями или по номерам строк */

import fs from 'node:fs/promises';
import { requireApproval } from './approval.js';
import { withWarning } from './preview.js';
import { scanSecrets } from './secretScan.js';
import { lineRangeNote, lineWindow, sliceChunk } from './textRange.js';
import { ToolError } from './toolError.js';
import { contentHash, decodeUtf8, isBinary, rememberFullRead, resolveFile, statOrNull } from './fileHelpers.js';

const DEFAULT_LINE_COUNT = 200;

/**
 * Возвращает часть файла и подсказку, как читать дальше.
 *
 * @param {{ path: string, offset?: number, start_line?: number, max_lines?: number }} args
 * @param {object} ctx - Контекст инструмента
 * @param {Function} log - Сообщение пользователю
 * @param {object} meta - Сюда пишутся secret, fullPath и readKey
 * @returns {Promise<string>}
 */
export async function readFile(args, ctx, log, meta) {
  const { fullPath, relPath, sensitive } = await resolveFile(args.path);
  const stats = await statOrNull(fullPath);
  if (!stats) {
    throw new ToolError(`Ошибка: Файл ${relPath} не найден.`, `Файл не найден: ${relPath}`);
  }
  if (stats.isDirectory()) {
    throw new ToolError(`Ошибка: Путь ${relPath} является папкой, а не файлом. Используйте list_dir.`, null);
  }
  const { offset, range } = parsePosition(args);

  if (sensitive) {
    await requireApproval('read_file', relPath, ctx, withWarning(true, []), { sensitive });
  }

  log('info', `→ Чтение файла: ${relPath}`);
  const raw = await fs.readFile(fullPath);
  if (isBinary(raw)) {
    throw new ToolError(
      `Ошибка: ${relPath} — бинарный файл (${stats.size} байт), прочитать его как текст нельзя.`, null
    );
  }
  const strictText = decodeUtf8(raw);
  const content = strictText ?? raw.toString('utf8');
  if (offset > 0 && offset >= content.length) {
    throw new ToolError(`Ошибка: offset ${offset} за концом файла ${relPath} (${content.length} символов).`, null);
  }

  // Повтор того же чтения только тратит токены: результат уже есть в запросе
  const hash = contentHash(raw);
  const readKey = `${fullPath}#${offset}#${range?.startLine}#${range?.maxLines}`;
  if (ctx.fullyRead?.get(fullPath) === hash || ctx.seenReads?.get(readKey) === hash) {
    return `Файл ${relPath} уже прочитан в этом ходе и не менялся, результат есть выше. Повторное чтение не нужно.`;
  }

  const window = range && lineWindow(content, range);
  if (range && !window) {
    throw new ToolError(`Ошибка: start_line ${range.startLine} за концом файла ${relPath}.`, null);
  }
  const start = window ? window.start : offset;
  const { chunk, end } = sliceChunk(content, start, window ? window.stop : content.length);

  const hasSecrets = !sensitive && await approveSecrets(content, start, chunk, relPath, ctx);
  meta.secret = sensitive || hasSecrets;
  meta.fullPath = fullPath;
  meta.readKey = readKey;

  let note = '';
  if (window) {
    note = lineRangeNote(chunk, end, range, window);
  } else if (end < content.length) {
    note = `...[Обрезано: показаны символы ${offset}–${end} из ${content.length}. ` +
      `Чтобы читать дальше, вызови read_file с offset=${end}]...`;
  }

  ctx.seenReads ??= new Map();
  ctx.seenReads.set(readKey, hash);
  const isWholeFile = start === 0 && !note && strictText !== null;
  if (isWholeFile) rememberFullRead(ctx, fullPath, raw);

  const encodingNote = strictText === null && '...[Внимание: файл не в UTF-8, символы могут быть искажены, ' +
    'edit_file и create_file его не изменят]...';
  // chunk остаётся всегда, даже пустой: filter касается только примечаний
  return [chunk, ...[note, encodingNote].filter(Boolean)].join('\n\n');
}

/** Файл с обычным именем тоже может содержать секрет. Возвращает true, если он есть и показ разрешён */
async function approveSecrets(content, start, chunk, relPath, ctx) {
  const findings = scanSecrets(chunk);
  if (findings.length === 0) return false;

  const linesBefore = content.slice(0, start).split('\n').length - 1;
  const found = findings.map(({ label, line }) => (
    { kind: 'warn', text: `Похоже на секрет: ${label}, строка ${linesBefore + line}` }
  ));
  await requireApproval('read_file', relPath, ctx, withWarning(true, found), { sensitive: true });
  return true;
}

/**
 * Разбирает, откуда читать: offset (символ) или start_line и max_lines (строки).
 * Модели иногда передают числа строками или пустые значения вместо пропуска.
 *
 * @param {object} args - Аргументы инструмента
 * @returns {{ offset: number, range: { startLine: number, maxLines: number }|null }}
 */
function parsePosition(args) {
  const isSet = (value) => value !== undefined && value !== null && value !== '';
  const toNumber = (value, fallback) => (isSet(value) ? Number(value) : fallback);
  const isIntegerFrom = (min, value) => Number.isInteger(value) && value >= min;

  const offset = toNumber(args.offset, 0);
  if (!isIntegerFrom(0, offset)) {
    throw new ToolError(`Ошибка: offset должен быть целым неотрицательным числом (получено "${args.offset}").`, null);
  }
  if (!isSet(args.start_line) && !isSet(args.max_lines)) return { offset, range: null };

  const startLine = toNumber(args.start_line, 1);
  const maxLines = toNumber(args.max_lines, DEFAULT_LINE_COUNT);
  if (!isIntegerFrom(1, startLine) || !isIntegerFrom(1, maxLines)) {
    throw new ToolError('Ошибка: start_line и max_lines должны быть целыми числами от 1.', null);
  }
  if (offset > 0) {
    throw new ToolError('Ошибка: укажи либо offset, либо start_line.', null);
  }
  return { offset, range: { startLine, maxLines } };
}
