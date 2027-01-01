/** @fileoverview История отправленных сообщений: клавиши ↑ и ↓, как в терминале */

import { useRef } from 'react';

/**
 * @param {object} params
 * @param {(value: string) => void} params.setValueAtEnd - Подставить текст в поле ввода
 * @returns {{ up: (current: string) => void, down: () => void, push: (text: string) => void, reset: () => void,
 *   isBrowsing: () => boolean, setBrowsing: (value: boolean) => void }}
 */
export function useInputHistory({ setValueAtEnd }) {
  const sentRef = useRef([]);
  // Сколько шагов назад от последнего сообщения. 0 — пользователь пишет новое
  const stepRef = useRef(0);
  const unsentRef = useRef('');
  // Текст в поле взят из истории и не менялся руками
  const browsingRef = useRef(false);

  const goTo = (step) => {
    stepRef.current = step;
    browsingRef.current = step > 0;
    setValueAtEnd(step === 0 ? unsentRef.current : sentRef.current.at(-step));
  };

  return {
    up: (current) => {
      if (stepRef.current >= sentRef.current.length) return;
      // Недописанный текст вернётся по ↓
      if (stepRef.current === 0) unsentRef.current = current;
      goTo(stepRef.current + 1);
    },
    down: () => {
      if (stepRef.current > 0) goTo(stepRef.current - 1);
    },
    push: (text) => {
      sentRef.current.push(text);
      stepRef.current = 0;
      unsentRef.current = '';
      browsingRef.current = false;
    },
    reset: () => {
      stepRef.current = 0;
      browsingRef.current = false;
    },
    isBrowsing: () => browsingRef.current,
    setBrowsing: (value) => {
      browsingRef.current = value;
    }
  };
}
