/** @fileoverview Список с поиском: выбор модели, темы, уровня рассуждений и способа входа */

import React, { useState, useMemo, useEffect } from 'react';
import { Box, Text, useInput } from 'ink';
import { theme } from '../render/theme.js';
import { Dialog } from './Dialog.js';

const h = React.createElement;

const PAGE_SIZE = 10;

/** Оставляет строки, в которых есть все слова запроса в любом порядке */
function filterItems(items, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter(({ label = '', hint = '', group = '' }) => {
    const text = `${label} ${hint} ${group}`.toLowerCase();
    return words.every(word => text.includes(word));
  });
}

function findInitialIndex(items, initialValue) {
  const index = items.findIndex(({ current, value }) =>
    current || value === initialValue || (initialValue && value?.id === initialValue));
  return Math.max(0, index);
}

/** Одна строка списка. Всё лежит в одном Text, чтобы длинная строка обрезалась, а не переносилась */
function PickerRow({ item, isSelected }) {
  const t = theme();
  const labelColor = isSelected ? t.accent : t.text;
  const reasonColor = item.disabled ? t.faint : t.warning;
  return h(
    Text,
    { wrap: 'truncate-end' },
    h(Text, { color: t.accent }, isSelected ? '❯ ' : '  '),
    h(Text, { color: t.success }, item.current ? '✓ ' : '  '),
    item.group ? h(Text, { color: t.subtle, dimColor: true }, `${item.group} · `) : null,
    h(Text, { bold: isSelected, color: item.disabled ? t.faint : labelColor }, item.label),
    item.hint
      ? h(Text, { color: item.disabled ? t.border : t.subtle, dimColor: true }, `  ${item.hint}`)
      : null,
    item.reason ? h(Text, { color: reasonColor }, `  · ${item.reason}`) : null
  );
}

/** «… ещё 12»: сколько строк не поместилось */
function More({ count }) {
  return count > 0 ? h(Text, { color: theme().subtle, dimColor: true }, `  … ещё ${count}`) : null;
}

/**
 * @param {object} props
 * @param {string} props.title
 * @param {Array<object>} props.items - label, hint, value, current, group, disabled, reason
 * @param {boolean} [props.searchable] - Показать строку поиска
 * @param {(value: any) => void} props.onSelect
 * @param {() => void} props.onCancel
 * @param {any} [props.initialValue] - На чём стоит курсор вначале
 * @param {(value: any) => React.ReactElement} [props.renderPreview] - Предпросмотр выбранного
 * @returns {React.ReactElement}
 */
export function Picker({ title, items, searchable = false, onSelect, onCancel, initialValue, renderPreview }) {
  const t = theme();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(() => findInitialIndex(items, initialValue));
  const filtered = useMemo(() => filterItems(items, query), [items, query]);

  // Новое значение считаем от предыдущего (prev), а не от переменной: при быстром наборе
  // несколько клавиш приходят раньше, чем компонент перерисуется
  const moveBy = (step) => setSelected(prev => Math.max(0, Math.min(filtered.length - 1, prev + step)));

  const search = (change) => {
    setQuery(change);
    setSelected(0);
  };

  // Список стал короче, и курсор мог оказаться за его концом
  useEffect(() => moveBy(0), [filtered.length]);

  useInput((input, key) => {
    if (key.escape) onCancel();
    else if (key.return) {
      const item = filtered[selected];
      if (item && !item.disabled) onSelect(item.value);
    }
    else if (key.upArrow) moveBy(-1);
    else if (key.downArrow) moveBy(1);
    else if (key.pageUp) moveBy(-PAGE_SIZE);
    else if (key.pageDown) moveBy(PAGE_SIZE);
    else if (searchable && (key.backspace || key.delete)) search(prev => prev.slice(0, -1));
    else if (searchable && !key.ctrl && !key.meta) {
      // Вставка и быстрый набор приходят несколькими символами сразу
      const printable = input.replace(/[\x00-\x1f\x7f]/g, '');
      if (printable) search(prev => prev + printable);
    }
  });

  // Видна страница вокруг выбранной строки
  const maxStart = Math.max(0, filtered.length - PAGE_SIZE);
  const start = Math.max(0, Math.min(selected - PAGE_SIZE / 2, maxStart));
  const visible = filtered.slice(start, start + PAGE_SIZE);

  const hint = [
    '↑↓ выбор · Enter · Esc — отмена',
    searchable && 'ввод — поиск',
    items.some(item => item.disabled) && 'серые недоступны'
  ].filter(Boolean).join(' · ');

  return h(
    Dialog,
    { title, hint },
    searchable
      ? h(
          Box,
          { marginY: 1 },
          h(Text, { color: t.accent }, '❯ '),
          h(Text, { color: t.text }, query),
          h(Text, { inverse: true }, ' ')
        )
      : null,
    h(More, { count: start }),
    visible.length === 0
      ? h(Text, { color: t.subtle, dimColor: true }, '  (нет совпадений)')
      : visible.map((item, i) =>
          h(PickerRow, { key: `${item.label}-${start + i}`, item, isSelected: start + i === selected })),
    h(More, { count: filtered.length - start - visible.length }),
    renderPreview && filtered[selected]
      ? h(Box, { marginTop: 1, flexDirection: 'column' }, renderPreview(filtered[selected].value))
      : null
  );
}
