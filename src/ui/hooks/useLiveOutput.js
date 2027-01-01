/** @fileoverview Живой вывод: печатающийся ответ и работающие инструменты */

import { useState, useRef, useCallback } from 'react';
import { renderMarkdown, tidyLines } from '../../render/formatter.js';

// Модель присылает десятки кусочков в секунду, экран перерисовываем реже
const REDRAW_MS = 50;

/**
 * @param {object} params
 * @param {Function} params.setTranscript
 * @returns {object}
 */
export function useLiveOutput({ setTranscript }) {
  const [liveText, setLiveText] = useState('');
  const [liveTools, setLiveTools] = useState([]);
  const liveToolsRef = useRef([]);
  const liveTextBufferRef = useRef('');
  const timerRef = useRef(null);

  const queueLiveText = useCallback((delta) => {
    liveTextBufferRef.current += delta;
    timerRef.current ??= setTimeout(() => {
      timerRef.current = null;
      setLiveText(liveTextBufferRef.current);
    }, REDRAW_MS);
  }, []);

  /** Заменяет напечатанный текст: модель приняла свои рассуждения за ответ */
  const resetLiveText = useCallback((text) => {
    liveTextBufferRef.current = '';
    queueLiveText(text);
  }, [queueLiveText]);

  /** Переносит напечатанный текст в историю */
  const commitLiveText = useCallback(() => {
    clearTimeout(timerRef.current);
    timerRef.current = null;
    const text = liveTextBufferRef.current;
    liveTextBufferRef.current = '';
    setLiveText('');
    if (!text.trim()) return;
    setTranscript(prev => [...prev, { type: 'assistant', lines: tidyLines(renderMarkdown(text)) }]);
  }, [setTranscript]);

  return {
    liveText, liveTools, setLiveTools, liveToolsRef, liveTextBufferRef, commitLiveText, queueLiveText, resetLiveText
  };
}
