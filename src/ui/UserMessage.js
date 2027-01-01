/** @fileoverview Сообщение пользователя в истории: префикс ❯ и подложка на всю ширину */

import React from 'react';
import { Box, Text, useWindowSize } from 'ink';
import { theme } from '../render/theme.js';
import { lineText, wrapInput } from './wrapInput.js';

const h = React.createElement;

/**
 * Текст переносится так же, как в поле ввода, поэтому после отправки строки не «прыгают».
 *
 * @param {object} props
 * @param {string} props.text
 * @returns {React.ReactElement}
 */
export function UserMessage({ text }) {
  const t = theme();
  const { columns } = useWindowSize();
  const lines = wrapInput(text, Math.max(10, columns - 2))
    .map(range => lineText(text, range));

  return h(
    Box,
    { width: '100%', backgroundColor: t.surface },
    h(Box, { width: 2, flexShrink: 0 }, h(Text, { color: t.subtle }, '❯ ')),
    h(
      Box,
      { flexDirection: 'column' },
      lines.map((line, i) => h(Text, { key: i, color: t.text, wrap: 'truncate-end' }, line || ' '))
    )
  );
}
