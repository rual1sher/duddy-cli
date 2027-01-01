/** @fileoverview Запуск чата в терминале */

import React from 'react';
import { render } from 'ink';
import { App } from './App.js';
import { startAtTop } from './hooks/useResizeRedraw.js';

/**
 * @param {object} session
 * @returns {Promise<void>} Завершается, когда пользователь вышел
 */
export async function startTui(session) {
  if (process.stdout.isTTY) process.stdout.write(startAtTop());
  // Ctrl+C обрабатывает App: сначала прерывает ответ и только потом выходит
  const { waitUntilExit } = render(React.createElement(App, { session }), { exitOnCtrlC: false });
  await waitUntilExit();
}
