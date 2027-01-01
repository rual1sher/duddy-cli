/** @fileoverview Шапка чата: логотип Duddy, версия, модель и рабочая папка */

import React from 'react';
import { Box, Text, useWindowSize } from 'ink';
import { logoLines, prettyCwd, LOGO_WIDTH } from '../render/banner.js';
import { theme } from '../render/theme.js';

const h = React.createElement;

// На узком экране логотип не оставил бы места тексту
const MIN_COLUMNS_FOR_LOGO = 50;

/** Строка «подпись — значение». Длинное значение обрезается, а не переносится */
function InfoLine({ label, wrap = 'truncate-end', color, children }) {
  const t = theme();
  return h(
    Box,
    null,
    h(Box, { width: 8, flexShrink: 0 }, h(Text, { color: t.subtle }, label)),
    h(Text, { color: color || t.text, wrap }, children)
  );
}

/**
 * @param {object} props
 * @param {object} props.session
 * @returns {React.ReactElement}
 */
export function Banner({ session }) {
  const t = theme();
  const { columns } = useWindowSize();
  const hasKey = Boolean(session?.apiKey);

  return h(
    Box,
    { borderStyle: 'round', borderColor: t.brand, paddingX: 2, columnGap: 3, width: '100%' },
    columns >= MIN_COLUMNS_FOR_LOGO
      ? h(
          Box,
          { flexDirection: 'column', width: LOGO_WIDTH, flexShrink: 0 },
          logoLines().map((line, i) => h(Text, { key: i }, line))
        )
      : null,
    h(
      Box,
      { flexDirection: 'column', flexGrow: 1, flexShrink: 1 },
      h(
        Text,
        { wrap: 'truncate-end' },
        h(Text, { bold: true, color: t.brandText }, 'Duddy'),
        h(Text, { color: t.subtle }, ` v${session?.version || ''}`)
      ),
      h(Text, { color: t.muted, wrap: 'truncate-end' }, 'AI-помощник в терминале'),
      h(Text, null, ' '),
      hasKey
        ? h(InfoLine, { label: 'Модель' }, session.model)
        : h(InfoLine, { label: 'Модель', color: t.warning }, 'ключ не задан — выполните /login'),
      h(InfoLine, { label: 'Папка', wrap: 'truncate-start' }, prettyCwd())
    )
  );
}
