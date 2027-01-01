/** @fileoverview История диалога: какой компонент рисует какую запись */

import React from 'react';
import { Box, Text, Static } from 'ink';
import { theme } from '../render/theme.js';
import { AssistantMessage } from './AssistantMessage.js';
import { Banner } from './Banner.js';
import { ToolMessage } from './ToolMessage.js';
import { UserMessage } from './UserMessage.js';

const h = React.createElement;

/** Заметка Duddy: успех, предупреждение, ошибка или пояснение */
function Note({ item }) {
  const t = theme();
  const color = { success: t.success, warn: t.warning, error: t.error }[item.level];
  return h(
    Box,
    { flexDirection: 'column' },
    h(Text, { color: color || t.muted, dimColor: !color }, item.text),
    item.hint ? h(Text, { color: t.subtle, dimColor: true }, `  ↳ ${item.hint}`) : null
  );
}

/** Готовые строки команд /help, /usage и /context */
function Lines({ item }) {
  return h(
    Box,
    { flexDirection: 'column' },
    item.lines.map((line, i) => h(Text, { key: i }, line || ' '))
  );
}

/** Итог хода: время, число запросов и изменённые файлы */
function Done({ item }) {
  const t = theme();
  const { created, modified, deleted } = item.changes;
  const groups = [
    ['Создано', created, t.success],
    ['Изменено', modified, t.warning],
    ['Удалено', deleted, t.error]
  ].filter(([, files]) => files.length > 0);

  return h(
    Box,
    { flexDirection: 'column' },
    h(Text, { color: t.muted, dimColor: true }, `  ${item.text}`),
    groups.map(([title, files, color]) =>
      h(Text, { key: title, color, dimColor: true }, `  ${title}: ${files.join(', ')}`))
  );
}

const RENDERERS = {
  banner: (item, session) => h(Banner, { session }),
  user: (item) => h(UserMessage, { text: item.text }),
  assistant: (item) => h(AssistantMessage, { lines: item.lines }),
  tool: (item) => h(ToolMessage, { item }),
  note: (item) => h(Note, { item }),
  lines: (item) => h(Lines, { item }),
  done: (item) => h(Done, { item })
};

/** Записи разделяет пустая строка, только шапка стоит вплотную к верху экрана */
function renderItem(item, index, session) {
  return h(
    Box,
    { key: index, marginTop: item.type === 'banner' ? 0 : 1 },
    RENDERERS[item.type](item, session)
  );
}

/**
 * @param {object} props
 * @param {Array<object>} props.items - Записи истории
 * @param {object} props.session
 * @param {number} props.staticKey - Смена ключа печатает историю заново
 * @param {boolean} props.flushed - История не помещается на экран и печатается через Static
 * @returns {React.ReactElement}
 */
export function Transcript({ items, session, staticKey, flushed }) {
  const render = (item, index) => renderItem(item, index, session);

  // Пока история помещается, она обычная часть экрана, и поле ввода остаётся прижатым к низу
  if (!flushed) {
    return h(Box, { flexDirection: 'column', flexShrink: 0 }, items.map(render));
  }

  // Static печатает запись один раз и больше её не трогает. Без явной ширины
  // его строки вылезли бы за край терминала
  return h(Static, { key: staticKey, items, style: { width: '100%' } }, render);
}
