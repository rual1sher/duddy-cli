/** @fileoverview Запуск инструмента по имени, которое прислала модель */

import { createFile, editFile } from './writeFile.js';
import { readFile } from './readFile.js';
import { createFolder, deleteFile, deleteFolder, listDir } from './fsTools.js';
import { grepFiles, globFiles } from './searchTools.js';
import { runBash } from './bashTool.js';
import { ToolError } from './toolError.js';
import { WRITE_TOOLS } from '../agent/modes.js';

const HANDLERS = {
  create_file: createFile,
  create_folder: createFolder,
  read_file: readFile,
  edit_file: editFile,
  delete_file: deleteFile,
  delete_folder: deleteFolder,
  list_dir: listDir,
  grep: grepFiles,
  glob: globFiles,
  bash: runBash
};

/**
 * Выполняет инструмент. Исключений не бросает: любая ошибка возвращается модели текстом.
 *
 * @param {string} name - Имя инструмента
 * @param {object} [args] - Аргументы от модели
 * @param {object} [ctx] - Права и функции экрана: mode, autoApprove, canPrompt, log, approve
 * @param {object} [meta] - Заполняет инструмент: meta.secret — ответ нельзя оставлять в истории
 * @returns {Promise<string>}
 */
export async function executeTool(name, args = {}, ctx = {}, meta = {}) {
  const log = (level, text) => ctx.log?.(level, text);

  // Модель этих инструментов в плане не видит, но может вызвать по памяти
  if (ctx.mode === 'plan' && WRITE_TOOLS.has(name)) {
    const msg = 'Отклонено: режим планирования (только чтение). Не меняй файлы, опиши изменения в плане.';
    log('warn', msg);
    return msg;
  }
  if (!Object.hasOwn(HANDLERS, name)) {
    return `Ошибка: Неизвестный инструмент ${name}`;
  }

  try {
    return await HANDLERS[name](args, ctx, log, meta);
  } catch (err) {
    if (err instanceof ToolError) {
      if (err.logText) log('error', `✖ ${err.logText}`);
      return err.message;
    }
    log('error', `✖ Ошибка при выполнении ${name}: ${err.message}`);
    return `Ошибка: ${err.message}`;
  }
}
