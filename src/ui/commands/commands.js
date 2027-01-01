/** @fileoverview Список слэш-команд и справка /help */

import { paint } from '../../render/theme.js';
import { getProvider } from '../../llm/providers.js';
import { findModel } from '../../models/catalog.js';

export const AVAILABLE_COMMANDS = [
  { cmd: '/update', desc: 'Обновить Duddy до последней версии' },
  { cmd: '/model', desc: 'Список моделей ваших провайдеров с поиском' },
  { cmd: '/effort', desc: 'Уровень рассуждений модели: low / medium / high' },
  { cmd: '/login', desc: 'Авторизация в OpenRouter или локальной Ollama' },
  { cmd: '/clear', desc: 'Очистить историю диалога и экран' },
  { cmd: '/compact', desc: 'Сжать историю диалога в пересказ, чтобы освободить контекст' },
  { cmd: '/context', desc: 'Заполнение окна контекста' },
  { cmd: '/usage', desc: 'Лимиты моделей и расход токенов' },
  { cmd: '/theme', desc: 'Выбрать цветовую тему' },
  { cmd: '/help', desc: 'Показать список всех команд' },
  { cmd: '/exit', desc: 'Выйти из Duddy (или /quit)' }
];

/**
 * Команды, которые имеют смысл сейчас: у Ollama нет входа и лимитов, а /effort нужен
 * только моделям с рассуждениями.
 *
 * @param {object} session
 * @returns {Array<{ cmd: string, desc: string }>}
 */
export function commandsFor(session) {
  const isLocal = Boolean(getProvider(session?.provider).local);
  const thinking = findModel(session?.model)?.thinking;
  // Про локальную модель должно быть известно точно, облачной верим, пока не сказано обратное
  const canThink = isLocal ? thinking === true : thinking !== false;

  const hidden = new Set();
  if (isLocal) hidden.add('/login').add('/usage');
  if (!canThink) hidden.add('/effort');
  return AVAILABLE_COMMANDS.filter(({ cmd }) => !hidden.has(cmd));
}

/**
 * Строки команды /help.
 *
 * @param {object} [session]
 * @returns {string[]}
 */
export function helpLines(session) {
  const title = paint('accent').bold;
  const subtle = paint('subtle');
  return [
    title('◆ Доступные слеш-команды:'),
    ...commandsFor(session).map(({ cmd, desc }) => `  ${paint('warning')(cmd.padEnd(16))} ${subtle('—')} ${desc}`),
    '',
    subtle('Подсказки:'),
    subtle('  / — команды'),
    subtle('  Shift+Tab — режим: обычный → правки без подтверждения → план → авто'),
    subtle('  Esc — прервать ответ / очистить ввод'),
    subtle('  Ctrl+C ×2 — выход'),
    '',
    title('◆ Файловые операции (AI Agent):'),
    subtle('  Попросите создать/прочитать/изменить файл — Duddy спросит подтверждение.')
  ];
}
