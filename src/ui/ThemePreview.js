/** @fileoverview Пример экрана в цветах темы для команды /theme */

import React from 'react';
import { Box, Text } from 'ink';
import { THEMES } from '../render/theme.js';

const h = React.createElement;

/**
 * Цвета берутся из выбранной в списке темы, а не из текущей.
 *
 * @param {object} props
 * @param {string} props.themeId
 * @returns {React.ReactElement}
 */
export function ThemePreview({ themeId }) {
  const { colors: c, background } = THEMES[themeId];
  const added = { color: c.diffAddFg, backgroundColor: c.diffAddBg };
  const deleted = { color: c.diffDelFg, backgroundColor: c.diffDelBg };

  // Каждая строка — список кусочков [текст, свойства]
  const rows = [
    [['⏺ ', { color: c.success }], ['Изменён', { bold: true, color: c.text }], [' src/app.js', { color: c.muted }]],
    [['  ⎿  +2 −1 строк', { color: c.muted }]],
    [['     function greet(name) {', { color: c.muted }]],
    [['     '], ['- return "Hello " + name;', deleted]],
    [['     '], ['+ const msg = `Привет, ${name}!`;', added]],
    [['     '], ['+ return msg;', added]],
    [['     }', { color: c.muted }]],
    [
      ['Duddy', { bold: true, color: c.brandText }],
      ['  текст', { color: c.text }],
      ['  приглушённый', { color: c.muted }],
      ['  ✓ готово', { color: c.success }],
      ['  ⚠ внимание', { color: c.warning }],
      ['  ✖ ошибка', { color: c.error }]
    ]
  ];

  return h(
    Box,
    { flexDirection: 'column', backgroundColor: background, paddingX: 1, width: '100%' },
    rows.map((parts, i) =>
      h(
        Text,
        { key: i, wrap: 'truncate-end' },
        parts.map(([text, style], j) => h(Text, { key: j, ...style }, text))
      ))
  );
}
