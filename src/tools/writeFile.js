/**
 * @fileoverview Инструменты create_file и edit_file
 * Порядок везде один: проверить всё → спросить пользователя → убедиться, что файл не изменился → записать.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { requireApproval } from './approval.js';
import { fuzzyReplace } from './fuzzyReplace.js';
import { editPreview, newFilePreview, overwritePreview, withWarning } from './preview.js';
import { ToolError } from './toolError.js';
import {
  MAX_CHARS,
  checkUnchanged,
  contentHash,
  decodeUtf8,
  rememberFullRead,
  resolveFile,
  statOrNull
} from './fileHelpers.js';

/**
 * Создаёт файл или полностью заменяет существующий.
 *
 * @param {{ path: string, content?: string }} args
 * @param {object} ctx - Контекст инструмента
 * @param {Function} log - Сообщение пользователю
 * @returns {Promise<string>}
 */
export async function createFile(args, ctx, log) {
  const { fullPath, relPath, sensitive } = await resolveFile(args.path);
  const content = args.content ?? '';

  const stats = await statOrNull(fullPath);
  if (stats?.isDirectory()) {
    throw new ToolError(
      `Ошибка: Путь "${relPath}" является директорией, а не файлом. ` +
      `Укажите полное имя создаваемого файла, например "${relPath}/index.html".`,
      `Ошибка: "${relPath}" является папкой, а не файлом.`
    );
  }

  const original = stats ? await fs.readFile(fullPath) : null;
  const preview = original
    ? overwritePreview(relPath, checkOverwrite(original, fullPath, relPath, ctx), content)
    : newFilePreview(relPath, content);

  await requireApproval('create_file', relPath, ctx, withWarning(sensitive, preview), { sensitive });
  await checkUnchanged(fullPath, relPath, original);

  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, content, 'utf8');
  rememberFullRead(ctx, fullPath, content);
  log('success', `✔ Файл сохранен: ${relPath} (${content.length} байт)`);
  return `✓ Файл ${relPath} ${original ? 'перезаписан' : 'создан'} (${content.length} байт).`;
}

/** Разрешает замену, только если модель видела файл целиком. Возвращает его текущий текст */
function checkOverwrite(original, fullPath, relPath, ctx) {
  const text = decodeUtf8(original);
  if (text === null) {
    throw new ToolError(
      `Ошибка: ${relPath} не текст в UTF-8, create_file его не заменяет: содержимое было бы потеряно. ` +
      'Если замена нужна, сначала удали файл через delete_file.'
    );
  }
  if (text.length > MAX_CHARS) {
    throw new ToolError(
      `Ошибка: ${relPath} длиннее ${MAX_CHARS} символов, create_file его не заменяет: ` +
      'так легко потерять часть, которую модель не видела. Меняй файл через edit_file. ' +
      'Если нужна полная замена, сначала удали файл через delete_file.'
    );
  }
  if (original.length > 0 && ctx.fullyRead?.get(fullPath) !== contentHash(original)) {
    throw new ToolError(
      `Ошибка: перед перезаписью прочитай ${relPath} целиком через read_file ` +
      'в этом же ходе: файл не читался или изменился после чтения. ' +
      'Для небольших правок используй edit_file.'
    );
  }
  return text;
}

/**
 * Заменяет один фрагмент файла.
 *
 * @param {{ path: string, old_content: string, new_content?: string }} args
 * @param {object} ctx - Контекст инструмента
 * @param {Function} log - Сообщение пользователю
 * @returns {Promise<string>}
 */
export async function editFile(args, ctx, log) {
  const { fullPath, relPath, sensitive } = await resolveFile(args.path);
  const oldContent = args.old_content ?? '';
  const newContent = args.new_content ?? '';

  const stats = await statOrNull(fullPath);
  if (!stats) {
    throw new ToolError(
      `Ошибка: Файл ${relPath} не существует. Чтобы создать его, используйте create_file.`,
      `Файл не найден: ${relPath}`
    );
  }
  if (stats.isDirectory()) {
    throw new ToolError(`Ошибка: Путь "${relPath}" является директорией, а не файлом.`, null);
  }
  if (!oldContent.trim()) {
    throw new ToolError(
      'Ошибка: Параметр old_content пуст. ' +
      `Для полной перезаписи файла используйте create_file(path: "${relPath}", content: "...").`,
      `Параметр old_content пуст в ${relPath}`
    );
  }

  const original = await fs.readFile(fullPath);
  const text = decodeUtf8(original);
  if (text === null) {
    throw new ToolError(
      `Ошибка: ${relPath} не в UTF-8: ` +
      'запись через edit_file испортила бы символы, которые не удалось прочитать.'
    );
  }
  const updated = replaceFragment(text, oldContent, newContent, relPath);

  const preview = withWarning(sensitive, editPreview(oldContent, newContent));
  await requireApproval('edit_file', relPath, ctx, preview, { sensitive });
  await checkUnchanged(fullPath, relPath, original);

  await fs.writeFile(fullPath, updated, 'utf8');
  // Свою правку модель знает, поэтому прочитанный целиком файл остаётся прочитанным
  if (ctx.fullyRead?.has(fullPath)) rememberFullRead(ctx, fullPath, updated);
  log('success', `✔ Файл обновлен: ${relPath}`);
  return `✓ Файл ${relPath} успешно изменен.`;
}

/** Возвращает новый текст файла или объясняет модели, почему фрагмент не подошёл */
function replaceFragment(text, oldContent, newContent, relPath) {
  const { count, content } = fuzzyReplace(text, oldContent, newContent);
  if (count === 1) return content;

  if (count > 1) {
    throw new ToolError(
      `Ошибка: фрагмент old_content встречается в ${relPath} ${count} раз(а). ` +
      'Добавь в old_content больше соседних строк, чтобы совпадение было единственным.'
    );
  }
  throw new ToolError(
    [
      `Ошибка: Указанный old_content не найден в файле ${relPath}.`,
      'Подсказки для исправления:',
      '1. Если вы хотите полностью перезаписать файл новым содержимым — ' +
        `вызовите инструмент create_file(path: "${relPath}", content: "...").`,
      '2. Для частичной замены сначала вызовите read_file, ' +
        'скопируйте точный непрерывный фрагмент строк из файла (включая отступы).'
    ].join('\n'),
    `Фрагмент для замены не найден в ${relPath}`
  );
}
