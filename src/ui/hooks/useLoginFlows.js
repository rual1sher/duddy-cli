/** @fileoverview Вход в OpenRouter и Duddy Provider по ключу и подключение локальной Ollama */

import { useCallback } from 'react';
import { connectDuddy, connectOllama, saveOpenRouterKey } from '../../session/session-actions.js';
import { PROVIDERS } from '../../llm/providers.js';
import { warmupLocalModel } from '../../llm/warmup.js';

/**
 * Подключает Ollama. Если она не запущена, сессия остаётся прежней.
 *
 * @param {object} session
 * @param {Function} addNote
 * @param {string} [mode] - Режим разрешений
 * @returns {Promise<boolean>}
 */
export async function loginOllama(session, addNote, mode) {
  const { ok, message } = await connectOllama(session);
  addNote(ok ? 'success' : 'warn', message);
  if (ok) warmupLocalModel(session, { mode });
  return ok;
}

/**
 * Во всех сценариях onSuccess вызывается после удачного входа.
 *
 * @param {object} params
 * @param {object} params.session
 * @param {Function} params.setOverlay
 * @param {Function} params.addNote
 * @returns {{ startOpenRouterLogin: Function, startDuddyLogin: Function, openLoginPicker: Function }}
 */
export function useLoginFlows({ session, setOverlay, addNote }) {
  const saveKey = useCallback(async (key, onSuccess) => {
    addNote('success', saveOpenRouterKey(session, key));
    await onSuccess?.();
  }, [session, addNote]);

  const startOpenRouterLogin = useCallback((onSuccess) => {
    setOverlay({
      kind: 'secret',
      title: 'API-ключ OpenRouter (sk-or-..., создать: openrouter.ai/keys)',
      onSubmit: (key) => {
        setOverlay(null);
        saveKey(key, onSuccess);
      },
      onCancel: () => setOverlay(null)
    });
  }, [setOverlay, saveKey]);

  const startDuddyLogin = useCallback((onSuccess) => {
    setOverlay({
      kind: 'secret',
      title: 'Ключ Duddy (sk-...)',
      onSubmit: async (key) => {
        setOverlay(null);
        const { ok, message } = await connectDuddy(session, key);
        addNote(ok ? 'success' : 'warn', message);
        if (ok) await onSuccess?.();
      },
      onCancel: () => setOverlay(null)
    });
  }, [session, setOverlay, addNote]);

  const openLoginPicker = useCallback((onSuccess) => {
    setOverlay({
      kind: 'picker',
      title: 'Авторизация в провайдерах',
      items: [
        { label: 'Локальная Ollama (без API-ключа)', hint: 'localhost:11434', value: 'ollama' },
        { label: 'OpenRouter — вставить ключ', hint: 'openrouter.ai/keys', value: 'openrouter' },
        ...(PROVIDERS.duddy ? [{ label: 'Duddy — вставить ключ', hint: 'sk-...', value: 'duddy' }] : [])
      ],
      onSelect: async (choice) => {
        setOverlay(null);
        if (choice === 'openrouter') startOpenRouterLogin(onSuccess);
        else if (choice === 'duddy') startDuddyLogin(onSuccess);
        else if (await loginOllama(session, addNote)) await onSuccess?.();
      },
      onCancel: () => setOverlay(null)
    });
  }, [session, setOverlay, addNote, startOpenRouterLogin, startDuddyLogin]);

  return { startOpenRouterLogin, startDuddyLogin, openLoginPicker };
}
