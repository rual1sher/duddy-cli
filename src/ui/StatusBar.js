/** @fileoverview Строка под полем ввода: слева режим, справа модель и заполнение контекста */

import React from 'react';
import { Box, Text } from 'ink';
import { MODE_INFO } from '../agent/modes.js';
import { theme } from '../render/theme.js';

const h = React.createElement;

/** « · контекст 12%» после первого ответа, если размер окна модели известен */
function contextLabel(session) {
  const used = session.lastUsage?.total_tokens;
  if (!used || !session.contextLength) return '';
  return ` · контекст ${Math.min(100, Math.round((used / session.contextLength) * 100))}%`;
}

/** Провайдер мог подставить другую модель. Во время ответа видно обе */
function modelLabel(session, status) {
  const routed = session.lastRoutedModel;
  const isRouted = status === 'working' && routed && routed !== session.model;
  return isRouted ? `${session.model} → ${routed}` : session.model;
}

/**
 * @param {object} props
 * @param {'idle'|'working'} props.status
 * @param {object} props.session
 * @param {number} [props.queuedCount] - Сколько сообщений ждут в очереди
 * @param {string} [props.mode] - Режим разрешений
 * @returns {React.ReactElement}
 */
export function StatusBar({ status, session, queuedCount = 0, mode = 'default' }) {
  const t = theme();
  const { label, color } = MODE_INFO[mode];

  return h(
    Box,
    { paddingX: 2, justifyContent: 'space-between', columnGap: 2 },
    h(
      Text,
      { wrap: 'truncate-end', color: t.subtle },
      label ? h(Text, { color: t[color] }, label) : '/ — команды',
      ' · Shift+Tab — режим',
      queuedCount > 0 ? ` · в очереди: ${queuedCount}` : ''
    ),
    h(
      Text,
      { wrap: 'truncate-end', color: t.muted },
      modelLabel(session, status) + contextLabel(session)
    )
  );
}
