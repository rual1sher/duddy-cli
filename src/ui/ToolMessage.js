/** @fileoverview Вызов инструмента: название, цель, итог, изменения файла и предупреждения */

import React from 'react';
import { Box, Text } from 'ink';
import { theme } from '../render/theme.js';
import { DiffLine } from './DiffLine.js';

const h = React.createElement;

/** Заголовок «⏺ Изменён src/app.js». Длинный путь обрезается в середине */
function ToolHeader({ color, title, target, running }) {
  const t = theme();
  return h(
    Box,
    null,
    h(Box, { flexShrink: 0 }, h(Text, { color }, '⏺ ')),
    h(Box, { flexShrink: 0 }, h(Text, { bold: true, color: t.text }, title)),
    target ? h(Text, { color: t.muted, wrap: 'truncate-middle' }, ` ${target}`) : null,
    running ? h(Box, { flexShrink: 0 }, h(Text, { color: t.muted }, '…')) : null
  );
}

/** Пользователю показываются только предупреждения и ошибки */
function ToolLogs({ logs }) {
  const t = theme();
  return logs
    .filter(log => log.level === 'error' || log.level === 'warn')
    .map((log, i) => h(Text, { key: i, color: log.level === 'error' ? t.error : t.warning }, `    ${log.text}`));
}

/** Ошибка часто приходит и в итоге, и в логе. Повтор не показываем */
function repeatsSummary(log, summary) {
  const text = (log.text || '').replace(/^✖\s*/, '').trim();
  return Boolean(summary) && (text === summary || text.replace(/^Ошибка:\s*/, '').trim() === summary);
}

/** Инструмент, который ещё выполняется */
export function RunningTool({ tool }) {
  return h(
    Box,
    { flexDirection: 'column' },
    h(ToolHeader, {
      color: theme().accent,
      title: tool.display?.title || tool.name,
      target: tool.target,
      running: true
    }),
    h(ToolLogs, { logs: tool.logs })
  );
}

/** Законченный инструмент. Цвет точки: ошибка, файл изменён или просто чтение */
export function ToolMessage({ item }) {
  const t = theme();
  const summary = (item.summary || '').trim();
  let dotColor = item.change ? t.success : t.subtle;
  if (!item.ok) dotColor = t.error;

  return h(
    Box,
    { flexDirection: 'column' },
    h(ToolHeader, { color: dotColor, title: item.title || item.name, target: item.target }),
    item.summary
      ? h(Text, { color: item.ok ? t.muted : t.error, dimColor: item.ok }, `  ⎿  ${item.summary}`)
      : null,
    item.diff.map((line, i) => h(DiffLine, { key: i, line, indent: '     ' })),
    h(ToolLogs, { logs: item.logs.filter(log => !repeatsSummary(log, summary)) })
  );
}
