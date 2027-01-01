/** @fileoverview Связь инструментов с экраном: режим разрешений, логи и диалог подтверждения */

import { useRef, useState, useCallback } from 'react';
import { applyMode } from '../../agent/modes.js';

/**
 * @param {object} params
 * @param {object} params.session
 * @param {React.MutableRefObject<Array>} params.liveToolsRef - Инструменты, которые сейчас работают
 * @param {Function} params.setLiveTools
 * @param {Function} params.setOverlay
 * @returns {{ toolCtxRef: React.MutableRefObject<object>, mode: string, setMode: (mode: string) => void }}
 */
export function useToolContext({ session, liveToolsRef, setLiveTools, setOverlay }) {
  const [mode, setModeState] = useState(session.autoApprove ? 'auto' : 'default');
  const toolCtxRef = useRef(null);

  /** Лог относится к инструменту, который начался последним */
  const log = (level, text) => {
    const last = liveToolsRef.current.at(-1);
    if (!last) return;
    const tools = [...liveToolsRef.current.slice(0, -1), { ...last, logs: [...last.logs, { level, text }] }];
    liveToolsRef.current = tools;
    setLiveTools(tools);
  };

  /** Открывает диалог и ждёт ответа: 'yes', 'all' или 'no' */
  const approve = (request) => new Promise((resolve) => {
    setOverlay({
      kind: 'approval',
      ...request,
      onResolve: (choice) => {
        setOverlay(null);
        resolve(choice);
      }
    });
  });

  // Контекст один на всю сессию: в нём копятся разрешения пользователя
  toolCtxRef.current ??= applyMode({ allowedCommands: new Set(), canPrompt: true, log, approve }, mode);

  const setMode = useCallback((next) => {
    applyMode(toolCtxRef.current, next);
    setModeState(next);
  }, []);

  // Через контекст режим меняет и сам инструмент: ответ «на всю сессию» включает acceptEdits
  toolCtxRef.current.setMode = setMode;
  session.toolCtx = toolCtxRef.current;

  return { toolCtxRef, mode, setMode };
}
