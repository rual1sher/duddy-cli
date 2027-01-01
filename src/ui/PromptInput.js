/** @fileoverview Многострочное поле ввода: перенос по словам, курсор и прокрутка длинного текста */

import React, { useState, useRef, useEffect } from 'react';
import { Box, Text, useInput } from 'ink';
import { theme } from '../render/theme.js';
import { charAt, editText } from './editText.js';
import { cursorPosition, lineText, visibleRange, wrapInput } from './wrapInput.js';

const h = React.createElement;

/** Строка с курсором: символ под ним рисуется в обратных цветах */
function CursorLine({ text, column, color }) {
  const char = charAt(text, column);
  return h(
    Text,
    { wrap: 'truncate-end', color },
    text.slice(0, column),
    h(Text, { inverse: true }, char || ' '),
    text.slice(column + char.length)
  );
}

/** Клавиши, которые обрабатывает InputBox или App, а не само поле */
function isForeignKey(input, key) {
  return key.upArrow || key.downArrow || key.tab || key.escape || (key.ctrl && input === 'c');
}

/**
 * @param {object} props
 * @param {string} props.value
 * @param {(value: string) => void} props.onChange
 * @param {(value: string) => void} props.onSubmit - Enter
 * @param {string} [props.placeholder]
 * @param {number} [props.width] - Ширина в колонках
 * @param {number} [props.maxLines] - Высота, после которой текст прокручивается
 * @returns {React.ReactElement}
 */
export function PromptInput({ value, onChange, onSubmit, placeholder = '', width = 80, maxLines = 10 }) {
  const t = theme();
  const [cursor, setCursor] = useState(value.length);
  const firstVisibleRef = useRef(0);

  // Текст могли сократить снаружи, например после отправки
  useEffect(() => {
    if (cursor > value.length) setCursor(value.length);
  }, [value, cursor]);

  useInput((input, key) => {
    if (isForeignKey(input, key)) return;
    if (key.return) {
      onSubmit(value);
      return;
    }
    const next = editText({ value, cursor: Math.min(cursor, value.length) }, input, key);
    setCursor(next.cursor);
    if (next.value !== value) onChange(next.value);
  });

  if (!value) return h(CursorLine, { text: placeholder, column: 0, color: t.muted });

  const lines = wrapInput(value, width);
  const cursorLine = cursorPosition(lines, cursor, width, value).line;
  // Курсор может стоять на строке после последней
  const total = Math.max(lines.length, cursorLine + 1);
  const first = visibleRange(total, cursorLine, maxLines, firstVisibleRef.current);
  firstVisibleRef.current = first;
  const last = Math.min(total, first + maxLines) - 1;

  const renderRow = (index) => {
    const range = lines[index] || { start: value.length, end: value.length };
    const text = lineText(value, range);
    if (index === cursorLine) {
      return h(CursorLine, { key: index, text, column: Math.min(cursor - range.start, text.length) });
    }

    // Крайняя строка окна уступает место подсказке, сколько строк скрыто
    const hidden = total - 1 - last;
    let hint = '';
    if (index === first && first > 0) hint = `↑ ещё ${first} стр.`;
    else if (index === last && hidden > 0) hint = `↓ ещё ${hidden} стр.`;

    return h(Text, { key: index, wrap: 'truncate-end', color: hint ? t.muted : undefined }, hint || text);
  };

  const rows = [];
  for (let index = first; index <= last; index++) rows.push(renderRow(index));
  return h(Box, { flexDirection: 'column' }, rows);
}
