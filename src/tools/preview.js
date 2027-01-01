/** @fileoverview Строки предпросмотра для диалога подтверждения: { kind: 'add'|'del'|'command'|'info'|'warn', text } */

const PREVIEW_LINES = 12;

// Управляющие и невидимые символы (ESC, \r, bidi, нулевой ширины), которыми можно скрыть часть команды
const HIDDEN_CHARS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

const SENSITIVE_WARNING = {
  kind: 'warn',
  text: 'Файл может содержать секреты: с этим доступом модель и провайдер увидят его содержимое'
};

/** Показывает первые строки, про остальные пишет, сколько их */
export function previewLines(lines, kind) {
  const shown = lines.slice(0, PREVIEW_LINES).map(text => ({ kind, text }));
  const rest = lines.length - PREVIEW_LINES;
  return rest > 0 ? [...shown, { kind: 'info', text: `… ещё ${rest} строк` }] : shown;
}

/** Команда целиком, без обрезки: скрытый хвост мог бы оказаться опасным */
export function commandPreview(command) {
  return command.split('\n').map(line => ({
    kind: 'command',
    text: showHidden(line)
  }));
}

/** Делает управляющие и невидимые символы видимыми: \x1b, \u202e */
export function showHidden(line) {
  return line.replaceAll('\t', '    ').replace(HIDDEN_CHARS, escapeChar);
}

function escapeChar(char) {
  const code = char.codePointAt(0);
  const hex = code.toString(16);
  if (code <= 0xff) return `\\x${hex.padStart(2, '0')}`;
  return code <= 0xffff ? `\\u${hex.padStart(4, '0')}` : `\\u{${hex}}`;
}

/** Добавляет сверху предупреждение, если файл похож на секретный */
export function withWarning(sensitive, preview) {
  return sensitive ? [SENSITIVE_WARNING, ...preview] : preview;
}

export function editPreview(oldText, newText) {
  return [...previewLines(oldText.split('\n'), 'del'), ...previewLines(newText.split('\n'), 'add')];
}

export function newFilePreview(relPath, content) {
  return [
    { kind: 'info', text: `Файл: ${relPath} (новый файл, ${content.length} байт)` },
    ...previewLines(content.split('\n'), 'add')
  ];
}

/** Показывает только изменённый блок: одинаковые строки в начале и в конце пропускаются */
export function overwritePreview(relPath, oldText, newText) {
  const oldLines = oldText.split('\n');
  const newLines = newText.split('\n');
  const title = {
    kind: 'warn',
    text: `Файл: ${relPath} (ПЕРЕЗАПИСЬ существующего файла: ` +
      `было ${oldLines.length} строк, станет ${newLines.length})`
  };
  if (oldText === newText) return [title, { kind: 'info', text: 'Содержимое не меняется' }];

  let start = 0;
  while (start < oldLines.length && start < newLines.length && oldLines[start] === newLines[start]) {
    start++;
  }
  let oldEnd = oldLines.length;
  let newEnd = newLines.length;
  while (oldEnd > start && newEnd > start && oldLines[oldEnd - 1] === newLines[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }
  return [
    title,
    ...previewLines(oldLines.slice(start, oldEnd), 'del'),
    ...previewLines(newLines.slice(start, newEnd), 'add')
  ];
}
