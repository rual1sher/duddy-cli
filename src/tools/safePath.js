/** @fileoverview Проверка, что путь не выходит за пределы рабочей папки */

import fs from 'node:fs/promises';
import path from 'node:path';
import { ToolError } from './toolError.js';

/**
 * Превращает путь от модели в абсолютный и проверяет, что он внутри рабочей папки.
 * Сравнивается настоящий путь: иначе ссылка внутри проекта могла бы вести наружу.
 *
 * @param {string} [targetPath] - Путь от модели, пустой значит рабочую папку
 * @param {object} [options]
 * @param {boolean} [options.followFinalSymlink=true] - false при удалении: удаляется сама ссылка, а не её цель
 * @returns {Promise<{ fullPath: string, relPath: string, realPath: string }>}
 * @throws {ToolError} Если путь ведёт наружу
 */
export async function resolveSafePath(targetPath, { followFinalSymlink = true } = {}) {
  const root = await fs.realpath(process.cwd());
  const fullPath = path.resolve(root, targetPath || '.');
  const relPath = path.relative(root, fullPath) || '.';

  const keepLink = !followFinalSymlink && fullPath !== root;
  const realPath = keepLink
    ? path.join(await findRealPath(path.dirname(fullPath), targetPath), path.basename(fullPath))
    : await findRealPath(fullPath, targetPath);

  const fromRoot = path.relative(root, realPath);
  if (fromRoot === '..' || fromRoot.startsWith('..' + path.sep) || path.isAbsolute(fromRoot)) {
    throw new ToolError(
      `Ошибка: Доступ запрещён — путь "${targetPath}" находится за пределами рабочей папки ${root}.`
    );
  }
  return { fullPath, relPath, realPath };
}

/**
 * Находит настоящий путь. Файла может ещё не быть (create_file), тогда разрешаются
 * ссылки в ближайшей существующей папке, а остаток пути добавляется как есть.
 */
async function findRealPath(target, requestedPath) {
  try {
    return await fs.realpath(target);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  // Битая ссылка тоже даёт ENOENT, но запись через неё создала бы файл снаружи
  const isBrokenLink = await fs.lstat(target).then(stats => stats.isSymbolicLink(), () => false);
  if (isBrokenLink) {
    throw new ToolError(
      `Ошибка: Доступ запрещён — путь "${requestedPath}" ведёт через битую символическую ссылку.`
    );
  }
  return path.join(await findRealPath(path.dirname(target), requestedPath), path.basename(target));
}
