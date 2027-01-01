/**
 * @fileoverview Общие функции файловых инструментов: проверка пути, кодировка, версия файла
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { resolveSafePath } from './safePath.js';
import { classifyPath } from './sensitivePath.js';
import { ToolError } from './toolError.js';

// Больше за один раз read_file не отдаёт, а create_file такой файл не перезаписывает
export const MAX_CHARS = 40000;

const BINARY_PROBE_BYTES = 8192;
const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/**
 * Проверяет путь от модели: он внутри рабочей папки и не относится к настройкам duddy.
 *
 * @param {string} [targetPath] - Путь от модели
 * @param {object} [options] - Опции resolveSafePath
 * @returns {Promise<{ fullPath: string, relPath: string, sensitive: boolean }>}
 *   sensitive — по имени похоже на файл с секретами, нужно отдельное подтверждение
 */
export async function resolveTarget(targetPath, options) {
  const { fullPath, relPath, realPath } = await resolveSafePath(targetPath, options);
  const access = classifyPath(fullPath, realPath);
  if (access === 'forbidden') {
    throw new ToolError(`Ошибка: Доступ запрещён — "${relPath}" относится к настройкам duddy с API-ключами.`);
  }
  return { fullPath, relPath, sensitive: access === 'sensitive' };
}

/** То же, что resolveTarget, но имя файла обязательно: пустой путь или '.' — это папка */
export async function resolveFile(targetPath, options) {
  if (typeof targetPath !== 'string' || ['', '.', './'].includes(targetPath.trim())) {
    throw new ToolError(
      `Ошибка: Не указано имя файла в параметре path (получено "${targetPath || ''}"). ` +
      'Укажите путь к файлу, например: "index.html".'
    );
  }
  return resolveTarget(targetPath, options);
}

/** Возвращает сведения о файле или null, если его нет */
export function statOrNull(fullPath) {
  return fs.stat(fullPath).catch(() => null);
}

/** Возвращает текст или null, если байты не в UTF-8 (обычное чтение молча испортило бы символы) */
export function decodeUtf8(raw) {
  try {
    return STRICT_UTF8.decode(raw);
  } catch {
    return null;
  }
}

/** Бинарный файл определяется по нулевому байту в начале, как в git */
export function isBinary(raw) {
  return raw.subarray(0, BINARY_PROBE_BYTES).includes(0);
}

/** Отпечаток содержимого: по нему видно, изменился ли файл */
export function contentHash(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/** Запоминает, что модель в этом ходе видела файл целиком, именно в этой версии */
export function rememberFullRead(ctx, fullPath, data) {
  ctx.fullyRead ??= new Map();
  ctx.fullyRead.set(fullPath, contentHash(data));
}

/**
 * Проверяет перед записью, что файл не изменился, пока был открыт диалог подтверждения.
 *
 * @param {string} fullPath - Абсолютный путь
 * @param {string} relPath - Путь для сообщения
 * @param {Buffer|null} original - Содержимое до диалога, null — файла не было
 */
export async function checkUnchanged(fullPath, relPath, original) {
  const current = await fs.readFile(fullPath).catch(() => null);
  const same = original ? current?.equals(original) : current === null;
  if (!same) {
    throw new ToolError(
      `Ошибка: ${relPath} изменился, пока ждали подтверждения, запись отменена. ` +
      'Прочитай файл заново и повтори правку.'
    );
  }
}
