/** @fileoverview Диалог подтверждения: что хочет сделать модель и ответ пользователя */

import React, { useState } from 'react';
import { Box, Text, useInput, usePaste } from 'ink';
import { theme } from '../render/theme.js';
import { Dialog } from './Dialog.js';
import { DiffLine } from './DiffLine.js';

const h = React.createElement;

/** Варианты ответа: клавиша, подпись в списке и короткая подпись в подсказке */
function choicesFor({ sensitive, scope }) {
  const isCommand = scope === 'command';
  const yes = { value: 'yes', key: 'y', label: 'Да', hint: 'y — да' };
  const all = {
    value: 'all',
    key: 'a',
    label: `Да, и не спрашивать ${isCommand ? 'эту команду ' : ''}в этой сессии`,
    hint: `a — ${isCommand ? 'да для этой команды' : 'да на всю сессию'}`
  };
  const no = { value: 'no', key: 'n', label: 'Нет', hint: 'n / Esc — нет' };
  return sensitive ? [yes, no] : [yes, all, no];
}

/**
 * @param {object} props
 * @param {string} props.name - Инструмент
 * @param {string} props.relPath - Файл или команда
 * @param {Array<{ kind: string, text: string }>} [props.preview] - Что изменится
 * @param {boolean} [props.sensitive] - Секреты или опасная команда: спрашивать каждый раз, по умолчанию «Нет»
 * @param {'file'|'command'} [props.scope] - Что покрывает ответ «не спрашивать»
 * @param {(choice: 'yes'|'all'|'no') => void} props.onResolve
 * @returns {React.ReactElement}
 */
export function Approval({ name, relPath, preview = [], sensitive = false, scope = 'file', onResolve }) {
  const t = theme();
  const choices = choicesFor({ sensitive, scope });
  const [selected, setSelected] = useState(sensitive ? choices.length - 1 : 0);

  // Без слушателя Ink отдал бы вставку в useInput, и текст «y» из буфера подтвердил бы действие
  usePaste(() => {});

  // Команда показана целиком в предпросмотре, обрезанная подпись в заголовке не нужна
  const isCommandShown = preview.some(line => line.kind === 'command');

  useInput((input, key) => {
    const byKey = choices.find(choice => choice.key === input.toLowerCase());

    if (key.escape) onResolve('no');
    else if (byKey) onResolve(byKey.value);
    else if (key.upArrow) setSelected(i => (i - 1 + choices.length) % choices.length);
    else if (key.downArrow) setSelected(i => (i + 1) % choices.length);
    else if (key.return) onResolve(choices[selected].value);
  });

  return h(
    Dialog,
    {
      title: isCommandShown ? 'Выполнить команду?' : `Разрешить ${name}: ${relPath}?`,
      color: t.warning,
      borderColor: t.warning,
      hint: `${choices.map(choice => choice.hint).join(' · ')} · ↑↓ Enter`
    },
    preview.length > 0
      ? h(
          Box,
          { flexDirection: 'column', marginTop: 1 },
          preview.map((line, i) => h(DiffLine, { key: i, line }))
        )
      : null,
    h(
      Box,
      { flexDirection: 'column', marginTop: 1 },
      choices.map((choice, i) => {
        const isSelected = i === selected;
        return h(
          Text,
          { key: choice.value, bold: isSelected, color: isSelected ? t.accent : t.text },
          `${isSelected ? '❯' : ' '} ${choice.label}`
        );
      })
    )
  );
}
