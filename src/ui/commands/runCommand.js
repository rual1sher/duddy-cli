/** @fileoverview Выполнение слэш-команд: таблица имя → обработчик */

import { runUpdate } from '../../update/updateInstall.js';
import { changeModel, pickModel } from './modelCommands.js';
import {
  showHelp,
  clearConversation,
  showUsage,
  showContext,
  changeEffort,
  login
} from './sessionCommands.js';
import { openThemePicker } from './themeCommand.js';

export const COMMAND_ALIASES = {
  upgrade: 'update',
  ctx: 'context',
  m: 'model',
  models: 'model',
  think: 'effort',
  auth: 'login',
  key: 'login',
  cls: 'clear',
  reset: 'clear',
  stats: 'usage',
  themes: 'theme',
  color: 'theme',
  colors: 'theme',
  '?': 'help',
  '': 'help',
  quit: 'exit',
  q: 'exit'
};

async function update({ addNote }) {
  addNote('info', 'Обновление…');
  try {
    const { ok, message } = await runUpdate();
    addNote(ok ? 'success' : 'error', message);
  } catch (err) {
    addNote('error', `Ошибка обновления: ${err.message}`);
  }
}

// Map, а не объект: у объекта есть встроенные поля, и «/constructor» нашёл бы одно из них
const COMMANDS = new Map([
  ['exit', (arg, ctx) => ctx.app.exit()],
  ['help', (arg, ctx) => showHelp(ctx)],
  ['clear', (arg, ctx) => clearConversation(ctx)],
  ['compact', (arg, ctx) => ctx.compactNow()],
  ['context', (arg, ctx) => showContext(ctx)],
  ['usage', (arg, ctx) => showUsage(ctx)],
  ['effort', changeEffort],
  ['login', login],
  ['model', (arg, ctx) => (arg ? changeModel(arg, ctx) : pickModel(ctx))],
  ['theme', (arg, ctx) => openThemePicker(ctx)],
  ['update', (arg, ctx) => update(ctx)]
]);

/**
 * Разбирает «/команда аргумент» и выполняет команду.
 *
 * @param {string} text
 * @param {object} ctx - Сессия и функции экрана из App
 * @returns {Promise<void>}
 */
export async function runCommand(text, ctx) {
  const [word, ...rest] = text.slice(1).split(' ');
  const typed = word.toLowerCase();
  const name = Object.hasOwn(COMMAND_ALIASES, typed) ? COMMAND_ALIASES[typed] : typed;
  const command = COMMANDS.get(name);

  if (command) await command(rest.join(' ').trim(), ctx);
  else ctx.addNote('warn', `Неизвестная команда /${typed} — введите / для списка`);
}
