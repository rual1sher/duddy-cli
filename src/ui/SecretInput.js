/** @fileoverview Скрытый ввод API-ключа */

import React, { useState, useRef } from 'react';
import { Box, Text, usePaste } from 'ink';
import TextInput from 'ink-text-input';
import { readClipboardText } from '../images/clipboard.js';
import { theme } from '../render/theme.js';
import { Dialog } from './Dialog.js';
import { InputKeys } from './InputKeys.js';

const h = React.createElement;

/**
 * @param {object} props
 * @param {string} props.title
 * @param {(value: string) => void} props.onSubmit
 * @param {() => void} props.onCancel
 * @returns {React.ReactElement}
 */
export function SecretInput({ title, onSubmit, onCancel }) {
  const t = theme();
  const [value, setValue] = useState('');
  const [inputKey, setInputKey] = useState(0);
  const prevValueRef = useRef('');

  // При копировании в ключ часто попадают пробелы и переводы строк
  const append = (text) => {
    const cleaned = (text || '').replace(/[\s\x00-\x1f\x7f]/g, '');
    if (!cleaned) return;
    setValue(prev => prev + cleaned);
    // Новый key пересоздаёт поле, и курсор встаёт в конец
    setInputKey(k => k + 1);
  };

  usePaste(append);

  const handleChange = (next) => {
    prevValueRef.current = value;
    setValue(next);
  };

  const handleKey = (input, key) => {
    if (key.escape) {
      onCancel();
    } else if (key.ctrl && input === 'v') {
      // Поле уже вставило букву v, возвращаем прежний текст
      setValue(prevValueRef.current);
      readClipboardText().then(append).catch(() => {});
    }
  };

  const handleSubmit = (text) => {
    if (text.trim()) onSubmit(text.trim());
  };

  return h(
    Dialog,
    { title, hint: 'Enter — подтвердить · Esc — отмена' },
    h(
      Box,
      { marginTop: 1 },
      h(Text, { color: t.accent }, '❯ '),
      h(TextInput, {
        key: `input-${inputKey}`,
        value,
        onChange: handleChange,
        onSubmit: handleSubmit,
        mask: '•'
      }),
      h(InputKeys, { key: `keys-${inputKey}`, onInput: handleKey })
    )
  );
}
