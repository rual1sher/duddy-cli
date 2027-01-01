/** @fileoverview Единая ошибка отмены: по имени AbortError остальной код узнаёт, что ход прервал пользователь */

export function abortError() {
  const err = new Error('Request was aborted.');
  err.name = 'AbortError';
  return err;
}

/** @param {AbortSignal} [signal] */
export function throwIfAborted(signal) {
  if (signal?.aborted) throw abortError();
}
