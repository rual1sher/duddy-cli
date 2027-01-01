/**
 * @fileoverview Инструменты create_folder, delete_file, delete_folder и list_dir
 * Параметры у всех одинаковые: args — аргументы модели, ctx — права, log — сообщение пользователю.
 */

import fs from 'node:fs/promises';
import { requireApproval } from './approval.js';
import { resolveFile, resolveTarget, statOrNull } from './fileHelpers.js';
import { ToolError } from './toolError.js';

/** Создаёт папку вместе с промежуточными */
export async function createFolder(args, ctx, log) {
  const { fullPath, relPath } = await resolveTarget(args.path);
  if (await statOrNull(fullPath)) {
    log('info', `ℹ Папка ${relPath} уже существует.`);
    return `✓ Папка ${relPath} уже существует.`;
  }

  await fs.mkdir(fullPath, { recursive: true });
  log('success', `✔ Папка создана: ${relPath}`);
  return `✓ Папка ${relPath} успешно создана.`;
}

/** Удаляет файл. Если это ссылка, удаляется она сама, а не файл, на который она ведёт */
export async function deleteFile(args, ctx, log) {
  const { fullPath, relPath, sensitive } = await resolveFile(args.path, { followFinalSymlink: false });
  const stats = await fs.lstat(fullPath).catch(() => null);
  if (!stats) {
    throw new ToolError(`Ошибка: Файл ${relPath} не существует.`, `Файл не найден: ${relPath}`);
  }
  if (stats.isDirectory()) {
    throw new ToolError(
      `Ошибка: Путь "${relPath}" является папкой. Для удаления папок используйте delete_folder.`,
      `Ошибка: Путь "${relPath}" является папкой.`
    );
  }

  await requireApproval('delete_file', relPath, ctx, [{ kind: 'del', text: relPath }], { sensitive });
  await fs.unlink(fullPath);
  log('success', `✔ Файл удален: ${relPath}`);
  return `✓ Файл ${relPath} успешно удален.`;
}

/** Удаляет папку со всем содержимым, кроме самой рабочей папки */
export async function deleteFolder(args, ctx, log) {
  const { fullPath, relPath, sensitive } = await resolveTarget(args.path, { followFinalSymlink: false });
  if (relPath === '.') {
    throw new ToolError('Ошибка: Нельзя удалить корневую рабочую папку.');
  }

  const stats = await fs.lstat(fullPath).catch(() => null);
  if (!stats) {
    throw new ToolError(`Ошибка: Папка ${relPath} не существует.`, `Папка не найдена: ${relPath}`);
  }
  if (stats.isSymbolicLink()) {
    throw new ToolError(
      `Ошибка: Путь "${relPath}" является символической ссылкой, удалите её через delete_file.`
    );
  }
  if (!stats.isDirectory()) {
    throw new ToolError(
      `Ошибка: Путь "${relPath}" является файлом. Для удаления файлов используйте delete_file.`,
      `Ошибка: Путь "${relPath}" является файлом.`
    );
  }

  const entries = await fs.readdir(fullPath).catch(() => []);
  const preview = [{ kind: 'del', text: `${relPath} (${entries.length} элементов верхнего уровня)` }];
  await requireApproval('delete_folder', relPath, ctx, preview, { sensitive });
  await fs.rm(fullPath, { recursive: true, force: true });
  log('success', `✔ Папка удалена: ${relPath}`);
  return `✓ Папка ${relPath} со всем содержимым успешно удалена.`;
}

/** Показывает содержимое папки, без пути — рабочей */
export async function listDir(args, ctx, log) {
  const { fullPath, relPath } = await resolveTarget(args.path);
  if (!await statOrNull(fullPath)) {
    throw new ToolError(`Ошибка: Директория ${relPath} не найдена.`, `Директория не найдена: ${relPath}`);
  }

  log('info', `→ Просмотр папки: ${relPath}`);
  const entries = await fs.readdir(fullPath, { withFileTypes: true });
  const items = entries.map(entry => `  ${entry.name}${entry.isDirectory() ? '/' : ''}`);
  return `Содержимое папки ${relPath} (${entries.length} элементов):\n${items.join('\n')}`;
}
