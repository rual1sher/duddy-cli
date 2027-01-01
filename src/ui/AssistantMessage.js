/** @fileoverview Ответ модели: точка у первой строки, остальные с отступом */

import React from 'react';
import { Box, Text } from 'ink';
import { theme } from '../render/theme.js';

const h = React.createElement;

/**
 * Один и тот же вид у готового ответа и у того, что ещё печатается.
 *
 * @param {object} props
 * @param {string[]} props.lines - Строки после renderMarkdown
 * @returns {React.ReactElement}
 */
export function AssistantMessage({ lines }) {
  const t = theme();
  return h(
    Box,
    { flexDirection: 'column' },
    lines.map((line, i) =>
      h(
        Box,
        { key: i },
        // Без flexShrink: 0 длинная строка сжала бы отступ
        h(Box, { width: 2, flexShrink: 0 }, h(Text, { color: t.text }, i === 0 ? '⏺' : ' ')),
        h(Text, null, line)
      )
    )
  );
}
