/** @fileoverview Список команд под полем ввода, когда текст начинается с «/» */

import React from 'react';
import { Box, Text } from 'ink';
import { theme } from '../render/theme.js';

const h = React.createElement;

/**
 * @param {object} props
 * @param {Array<{ cmd: string, desc: string }>} props.commands - Подходящие команды
 * @param {number} props.selected - Номер выбранной
 * @returns {React.ReactElement}
 */
export function CommandMenu({ commands, selected }) {
  const t = theme();
  if (commands.length === 0) {
    return h(Text, { color: t.subtle, dimColor: true }, '  нет такой команды');
  }

  return h(
    Box,
    { flexDirection: 'column' },
    commands.map(({ cmd, desc }, i) => {
      const isSelected = i === selected;
      return h(
        Text,
        { key: cmd, wrap: 'truncate-end', color: isSelected ? t.accent : t.subtle },
        `${isSelected ? '❯' : ' '} `,
        h(Text, { bold: isSelected }, cmd.padEnd(12)),
        h(Text, { color: isSelected ? t.muted : t.subtle, dimColor: !isSelected }, desc)
      );
    })
  );
}
