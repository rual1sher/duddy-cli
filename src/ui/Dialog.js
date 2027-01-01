/** @fileoverview Общая рамка всех окон: заголовок, содержимое и подсказка по клавишам */

import React from 'react';
import { Box, Text } from 'ink';
import { theme } from '../render/theme.js';

const h = React.createElement;

/**
 * @param {object} props
 * @param {string} [props.title]
 * @param {string} [props.color] - Цвет заголовка
 * @param {string} [props.borderColor]
 * @param {string} [props.hint] - Подсказка внизу
 * @param {React.ReactNode} [props.children]
 * @returns {React.ReactElement}
 */
export function Dialog({ title, color, borderColor, hint, children }) {
  const t = theme();
  return h(
    Box,
    {
      borderStyle: 'round',
      borderColor: borderColor || t.border,
      paddingX: 1,
      flexDirection: 'column',
      width: '100%'
    },
    title ? h(Text, { bold: true, color: color || t.accent }, title) : null,
    children,
    hint
      ? h(Box, { marginTop: 1 }, h(Text, { color: t.subtle, dimColor: true }, hint))
      : null
  );
}
