/** @fileoverview Поле ввода: очередь, вложения, текст и меню команд */

import React, { useState, useRef, useEffect } from 'react';
import { Box, Text, useWindowSize } from 'ink';
import { formatBytes } from '../images/images.js';
import { theme } from '../render/theme.js';
import { CommandMenu } from './CommandMenu.js';
import { InputKeys } from './InputKeys.js';
import { PromptInput } from './PromptInput.js';
import { useAttachments } from './hooks/useAttachments.js';
import { useInputHistory } from './hooks/useInputHistory.js';

const h = React.createElement;

/**
 * @param {object} props
 * @param {boolean} [props.busy] - Модель отвечает
 * @param {string[]} [props.queued] - Сообщения, которые ждут своей очереди
 * @param {string} [props.draft] - Текст, который нужно вернуть в поле
 * @param {number} [props.draftKey] - Меняется, когда пришёл новый draft
 * @param {boolean} [props.overlayOpen] - Открыто окно, поле скрыто
 * @param {boolean} [props.imagesSupported] - Модель принимает картинки
 * @param {Array<{ cmd: string, desc: string }>} [props.commands]
 * @param {(text: string, images: Array<{ mime: string, data: Buffer }>) => void} props.onSend
 * @returns {React.ReactElement|null}
 */
export function InputBox({
  busy = false,
  queued = [],
  draft = '',
  draftKey = 0,
  overlayOpen = false,
  imagesSupported = true,
  commands = [],
  onSend
}) {
  const t = theme();
  const { columns, rows } = useWindowSize();
  const [value, setValue] = useState('');
  const [selected, setSelected] = useState(0);
  const [inputKey, setInputKey] = useState(0);
  const prevRef = useRef({ value: '', browsing: false });

  // Новый key пересоздаёт поле, и курсор встаёт в конец текста
  const setValueAtEnd = (next) => {
    setValue(next);
    setInputKey(k => k + 1);
  };

  const history = useInputHistory({ setValueAtEnd });
  const { attachments, notice, cleanLabels, pasteClipboardImage, resetAttachments, getImagesForSubmit } =
    useAttachments({
      overlayOpen,
      // Вставка текста и картинок — тоже ручная правка
      setValueAtEnd: (next) => {
        history.setBrowsing(false);
        setValueAtEnd(next);
      }
    });

  const isCommand = value.startsWith('/') && !value.includes(' ');
  const matches = isCommand ? commands.filter(({ cmd }) => cmd.startsWith(value)) : [];

  // Команда из истории сама выбрана в меню: Enter и Tab не должны подменить её похожей
  const current = history.isBrowsing() ? matches.findIndex(({ cmd }) => cmd === value) : selected;

  useEffect(() => setSelected(0), [value]);

  useEffect(() => {
    if (draftKey === 0) return;
    setValueAtEnd(prev => (prev ? `${draft} ${prev}` : draft));
    history.reset();
  }, [draftKey, draft]);

  const handleChange = (next) => {
    prevRef.current = { value, browsing: history.isBrowsing() };
    history.setBrowsing(false);
    const cleaned = cleanLabels(value, next);
    if (cleaned === next) setValue(next);
    else setValueAtEnd(cleaned);
  };

  const clearInput = () => {
    setValue('');
    setSelected(0);
    resetAttachments();
  };

  const handleKey = (input, key) => {
    if (key.escape) {
      // Во время ответа Esc прерывает модель, этим занимается App
      if (busy) return;
      clearInput();
      history.reset();
      return;
    }

    if (key.ctrl && (input === 's' || input === 'v')) {
      // Поле уже вставило саму букву, возвращаем прежний текст
      setValue(prevRef.current.value);
      history.setBrowsing(prevRef.current.browsing);
      if (input === 'v') pasteClipboardImage();
      return;
    }

    if (key.tab && !key.shift && matches.length > 0) {
      history.setBrowsing(false);
      setValueAtEnd((matches[current] || matches[0]).cmd);
      return;
    }

    // Пока листается история, стрелки не уходят в меню команд, иначе листание застрянет
    if (matches.length > 0 && !history.isBrowsing()) {
      if (key.upArrow) setSelected(i => (i - 1 + matches.length) % matches.length);
      else if (key.downArrow) setSelected(i => (i + 1) % matches.length);
      return;
    }

    if (key.upArrow) history.up(value);
    else if (key.downArrow) history.down();
  };

  const handleSubmit = (typed) => {
    // «/mo» и Enter выполняют команду, выбранную в меню
    const text = (matches[current]?.cmd || typed).trim();
    if (!text) return;
    const images = getImagesForSubmit(text, { imagesSupported, busy });
    if (!images) return;

    history.push(text);
    clearInput();
    onSend(text, images);
  };

  if (overlayOpen) return null;

  return h(
    Box,
    { flexDirection: 'column', width: '100%', marginTop: 1 },
    queued.map((text, i) => h(Text, { key: `queued-${i}`, color: t.muted, dimColor: true }, ` … ${text}`)),
    attachments.length > 0
      ? h(
          Box,
          { flexWrap: 'wrap', paddingLeft: 1, columnGap: 1 },
          attachments.map(({ n, label, data }) =>
            h(Text, { key: n, color: t.muted }, `+ ${label} · ${formatBytes(data.length)}`))
        )
      : null,
    h(
      Box,
      // Две линии вместо рамки: выделенный мышью текст копируется без символов «│»
      { borderStyle: 'single', borderLeft: false, borderRight: false, borderColor: t.faint, width: '100%' },
      h(Box, { width: 2, flexShrink: 0 }, h(Text, { color: t.brandText }, '❯ ')),
      h(
        Box,
        { flexGrow: 1, flexShrink: 1 },
        h(PromptInput, {
          key: `input-${inputKey}`,
          value,
          onChange: handleChange,
          onSubmit: handleSubmit,
          placeholder: busy
            ? 'Напишите — сообщение будет добавлено к текущему ответу'
            : 'Спросите что-нибудь, / — команды, Ctrl+V — картинка',
          width: Math.max(10, columns - 2),
          maxLines: Math.max(3, Math.min(10, Math.floor(rows / 3)))
        }),
        h(InputKeys, { key: `keys-${inputKey}`, onInput: handleKey })
      )
    ),
    notice ? h(Text, { color: t.warning }, `  ${notice}`) : null,
    isCommand ? h(CommandMenu, { commands: matches, selected: current }) : null
  );
}
