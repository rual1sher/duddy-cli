/** @fileoverview Обработчик клавиш, который срабатывает после самого поля ввода */

import { useInput } from 'ink';

/**
 * Ink вызывает обработчики в порядке монтирования. Этот компонент ставят сразу после поля
 * с тем же key: поле успевает вставить символ от Ctrl+V, а обработчик его убирает.
 *
 * @param {object} props
 * @param {(input: string, key: object) => void} props.onInput
 * @returns {null}
 */
export function InputKeys({ onInput }) {
  useInput(onInput);
  return null;
}
