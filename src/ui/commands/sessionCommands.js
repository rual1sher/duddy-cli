/** @fileoverview Команды /help, /clear, /usage, /context, /effort и /login */

import { getProvider, PROVIDERS } from '../../llm/providers.js';
import { contextLines } from '../../reports/contextReport.js';
import { usageLines } from '../../reports/usageReport.js';
import { setEffort, saveOpenRouterKey } from '../../session/session-actions.js';
import { loginOllama } from '../hooks/useLoginFlows.js';
import { clearScreenToTop } from '../hooks/useResizeRedraw.js';
import { helpLines, commandsFor } from './commands.js';

const EFFORTS = [
  { value: 'auto', hint: 'по умолчанию модели' },
  { value: 'low', hint: 'быстрее' },
  { value: 'medium', hint: 'баланс' },
  { value: 'high', hint: 'качественнее, медленнее' }
];

function printLines(setTranscript, lines) {
  setTranscript(prev => [...prev, { type: 'lines', lines }]);
}

export function showHelp({ session, setTranscript }) {
  printLines(setTranscript, helpLines(session));
}

export async function showContext({ session, setTranscript }) {
  printLines(setTranscript, await contextLines(session));
}

export async function showUsage({ session, setTranscript, addNote }) {
  if (getProvider(session.provider).local) {
    addNote('info', 'У локальных моделей нет лимитов и расхода.');
    return;
  }
  printLines(setTranscript, await usageLines(session));
}

/** /clear: новый диалог. Забываются история, очередь и разрешённые команды bash */
export function clearConversation({ session, queueRef, setQueued, toolCtxRef, setTranscript, setStaticKey }) {
  queueRef.current = [];
  setQueued([]);
  session.messages = [];
  session.lastRoutedModel = '';
  session.lastUsage = null;
  toolCtxRef.current.allowedCommands = new Set();

  process.stdout.write(clearScreenToTop());
  setTranscript([{ type: 'banner' }, { type: 'note', level: 'success', text: 'Новый диалог' }]);
  setStaticKey(k => k + 1);
}

/** /effort: уровень рассуждений. Без аргумента открывает список */
export function changeEffort(arg, { session, setOverlay, addNote }) {
  if (!commandsFor(session).some(({ cmd }) => cmd === '/effort')) {
    addNote('info', 'Эта модель не умеет рассуждать — уровень не нужен.');
    return;
  }
  if (arg) {
    const message = setEffort(session, arg);
    addNote(message.startsWith('Неизвестный') ? 'warn' : 'success', message);
    return;
  }

  const isLocal = getProvider(session.provider).local;
  const current = session.reasoningEffort || 'auto';
  setOverlay({
    kind: 'picker',
    title: 'Уровень рассуждений (reasoning effort)',
    items: EFFORTS.map(({ value, hint }) => ({
      label: value,
      // Локальной модели на auto рассуждения выключаются, иначе ответа ждать слишком долго
      hint: isLocal && value === 'auto' ? 'без рассуждений (быстро)' : hint,
      value,
      current: value === current
    })),
    onSelect: (value) => {
      setOverlay(null);
      addNote('success', setEffort(session, value));
    },
    onCancel: () => setOverlay(null)
  });
}

/** /login: ollama, openrouter, duddy или сам ключ OpenRouter. Без аргумента открывает меню входа */
export async function login(arg, ctx) {
  const { session, addNote, startOpenRouterLogin, startDuddyLogin, openLoginPicker, mode } = ctx;
  const target = arg.toLowerCase();
  if (target === 'ollama' || target === 'local') await loginOllama(session, addNote, mode);
  else if (target === 'duddy' && PROVIDERS.duddy) startDuddyLogin();
  else if (target === 'openrouter') startOpenRouterLogin();
  else if (arg.startsWith('sk-or-')) addNote('success', saveOpenRouterKey(session, arg));
  else openLoginPicker();
}
