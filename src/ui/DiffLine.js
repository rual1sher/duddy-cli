/** @fileoverview Одна строка предпросмотра или изменений файла */

import React from 'react';
import { Box, Text } from 'ink';
import { theme } from '../render/theme.js';

const h = React.createElement;

const MAX_LENGTH = 140;

/**
 * Строки кода обрезаются по ширине экрана. Команды, предупреждения и пояснения переносятся:
 * их нужно прочитать целиком.
 *
 * @param {object} props
 * @param {{ kind: string, text: string }} props.line - kind: add, del, command, warn, info, more или обычная строка
 * @param {string} [props.indent] - Отступ слева
 * @returns {React.ReactElement}
 */
export function DiffLine({ line, indent = '' }) {
  const t = theme();
  const text = line.text || '';

  if (line.kind === 'command') {
    // Пустой Text не занимает строку, поэтому для пустой строки команды нужен пробел
    return h(Box, { paddingLeft: indent.length + 2 }, h(Text, { color: t.accent }, text || ' '));
  }
  if (line.kind === 'warn') return h(Text, { color: t.warning }, indent, text);
  if (line.kind === 'info') return h(Text, { color: t.text, bold: true }, indent, text);

  if (line.kind === 'add' || line.kind === 'del') {
    const isAdd = line.kind === 'add';
    const colors = isAdd
      ? { color: t.diffAddFg, backgroundColor: t.diffAddBg }
      : { color: t.diffDelFg, backgroundColor: t.diffDelBg };
    const code = `${isAdd ? '+' : '-'} ${text}`.slice(0, MAX_LENGTH);
    return h(Text, { wrap: 'truncate-end' }, indent, h(Text, colors, code));
  }

  return h(
    Text,
    { color: t.muted, dimColor: line.kind === 'more', wrap: 'truncate-end' },
    indent,
    text.slice(0, MAX_LENGTH)
  );
}
