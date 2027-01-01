/** @fileoverview Индикатор работы: «✻ Думает… (5.0s · Esc — прервать)» */

import React from 'react';
import { Box, Text } from 'ink';
import { theme } from '../render/theme.js';
import { formatDuration } from '../render/formatter.js';
import { useTicker } from './hooks/useTicker.js';

const h = React.createElement;

// Звезда раскрывается и сворачивается обратно
const SPINNER_FRAMES = ['·', '✢', '✶', '✻', '✽', '✻', '✶', '✢'];
const FRAME_MS = 120;

const PHASE_LABELS = {
  compacting: 'Сжимает контекст',
  reasoning: 'Рассуждает',
  tools: 'Выполняет инструменты',
  ratelimit: 'Ждёт минутный лимит OpenRouter',
  overloaded: 'Поставщик перегружен, скоро повторю'
};

/** Анимированный значок ожидания */
export function Spinner() {
  const { tick } = useTicker(true, FRAME_MS);
  return h(Text, { color: theme().brandText }, `${SPINNER_FRAMES[tick % SPINNER_FRAMES.length]} `);
}

/**
 * @param {string} [phase]
 * @param {boolean} [waitingForUser]
 * @returns {string}
 */
export function phaseLabel(phase, waitingForUser = false) {
  if (waitingForUser) return 'Ждёт подтверждения';
  return PHASE_LABELS[phase] || 'Думает';
}

/**
 * @param {object} props
 * @param {'idle'|'working'} props.status
 * @param {string} [props.phase]
 * @param {number|null} [props.startedAt]
 * @param {boolean} [props.waitingForUser]
 * @param {() => number} [props.getPausedMs] - Сколько времени ушло на ожидание пользователя
 * @returns {React.ReactElement|null}
 */
export function WorkingIndicator({ status, phase, startedAt, waitingForUser = false, getPausedMs = () => 0 }) {
  const t = theme();
  // Пока открыт диалог, тикер стоит: ничего не анимируется и не перерисовывается
  useTicker(status === 'working' && !waitingForUser);
  if (status !== 'working') return null;

  const elapsed = startedAt ? Math.max(0, Date.now() - startedAt - getPausedMs()) : 0;
  return h(
    Box,
    { marginTop: 1 },
    h(Box, { flexShrink: 0 }, waitingForUser ? h(Text, { color: t.brandText }, '✻ ') : h(Spinner)),
    h(
      Box,
      // Время с подсказкой не режется: в узком окне целиком переходит на следующую строку
      { flexWrap: 'wrap', columnGap: 1, flexShrink: 1 },
      h(Text, { color: t.brandText }, `${phaseLabel(phase, waitingForUser)}…`),
      // Пока открыт диалог, время не идёт, а Esc относится к диалогу
      waitingForUser
        ? null
        : h(Text, { color: t.subtle }, `(${formatDuration(elapsed)} · Esc — прервать)`)
    )
  );
}
