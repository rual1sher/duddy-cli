/** @fileoverview Что происходит один раз при открытии чата */

import { useEffect } from 'react';
import { fetchKeyInfo, getModelContextLength } from '../../llm/modelInfo.js';
import { getProvider } from '../../llm/providers.js';
import { warmupLocalModel } from '../../llm/warmup.js';
import { listModels } from '../../models/catalog.js';
import { loadConfig } from '../../session/config.js';
import { checkForUpdate, updateMessage } from '../../update/update.js';
import { openThemePicker } from '../commands/themeCommand.js';

/** Загружает сведения о модели и ключе. Чат работает и без них, поэтому ошибки не показываем */
function loadInBackground({ session, mode, addNote }) {
  const ignore = () => {};
  warmupLocalModel(session, { mode });
  listModels(loadConfig()).catch(ignore);

  getModelContextLength(session.model, session.provider, session.apiKey)
    .then(length => { session.contextLength = length; })
    .catch(ignore);

  if (session.apiKey) {
    fetchKeyInfo(session.apiKey, session.provider)
      .then(info => { if (info) session.keyInfo = info; })
      .catch(ignore);
  }

  checkForUpdate(session.version)
    .then((info) => {
      if (!info) return;
      const { level, text } = updateMessage(info);
      addNote(level, text);
    })
    .catch(ignore);
}

/**
 * При первом запуске спрашивает тему, а если нет ключа, предлагает войти.
 *
 * @param {object} params - session, mode, addNote, setOverlay, setStaticKey, openLoginPicker
 */
export function useStartup(params) {
  const { session, setOverlay, setStaticKey, addNote, openLoginPicker } = params;

  useEffect(() => {
    const askLogin = () => {
      if (!session.apiKey && !getProvider(session.provider).local) openLoginPicker();
    };
    if (loadConfig().theme) askLogin();
    else openThemePicker({ setOverlay, setStaticKey, addNote }, { onDone: askLogin });

    loadInBackground(params);
  }, []);
}
