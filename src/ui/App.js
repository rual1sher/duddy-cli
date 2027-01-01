/** @fileoverview Корень чата: собирает экран из хуков (состояние) и компонентов (внешний вид) */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Box, useApp, useInput, useWindowSize, measureElement } from 'ink';
import { nextMode } from '../agent/modes.js';
import { findModel } from '../models/catalog.js';
import { InputBox } from './InputBox.js';
import { LiveOutput } from './LiveOutput.js';
import { Overlay } from './Overlay.js';
import { StatusBar } from './StatusBar.js';
import { Transcript } from './Transcript.js';
import { WorkingIndicator } from './WorkingIndicator.js';
import { commandsFor } from './commands/commands.js';
import { runCommand } from './commands/runCommand.js';
import { useAgentTurn } from './hooks/useAgentTurn.js';
import { useLiveOutput } from './hooks/useLiveOutput.js';
import { useLoginFlows } from './hooks/useLoginFlows.js';
import { useResizeRedraw } from './hooks/useResizeRedraw.js';
import { useStartup } from './hooks/useStartup.js';
import { useToolContext } from './hooks/useToolContext.js';

const h = React.createElement;

const EXIT_CONFIRM_MS = 2500;

/**
 * @param {object} props
 * @param {object} props.session
 * @returns {React.ReactElement}
 */
export function App({ session }) {
  const app = useApp();
  const { rows } = useWindowSize();

  // transcript — история на экране, overlay — открытое окно, draft — текст, который вернулся в поле ввода
  const [transcript, setTranscript] = useState([{ type: 'banner' }]);
  const [overlay, setOverlay] = useState(null);
  const [draft, setDraft] = useState({ text: '', key: 0 });

  // Смена staticKey (/clear, тема, ресайз) печатает историю заново с верха экрана.
  // flushedKey запоминает, при каком staticKey история перестала помещаться на экран
  const [staticKey, setStaticKey] = useState(0);
  const [flushedKey, setFlushedKey] = useState(-1);
  const flushed = flushedKey === staticKey;
  const viewportRef = useRef(null);
  const contentRef = useRef(null);
  const lastCtrlCRef = useRef(0);

  const addNote = useCallback((level, text, hint) => {
    setTranscript(prev => [...prev, { type: 'note', level, text, hint }]);
  }, []);

  const live = useLiveOutput({ setTranscript });
  const { toolCtxRef, mode, setMode } = useToolContext({
    session,
    setOverlay,
    liveToolsRef: live.liveToolsRef,
    setLiveTools: live.setLiveTools
  });
  const { startOpenRouterLogin, startDuddyLogin, openLoginPicker } =
    useLoginFlows({ session, setOverlay, addNote });

  const turn = useAgentTurn({
    ...live,
    session,
    toolCtxRef,
    setTranscript,
    addNote,
    setDraft,
    handleCommand: (text) => runCommand(text, {
      session,
      mode,
      app,
      setTranscript,
      addNote,
      setOverlay,
      setStaticKey,
      toolCtxRef,
      startOpenRouterLogin,
      startDuddyLogin,
      openLoginPicker,
      queueRef: turn.queueRef,
      setQueued: turn.setQueued,
      compactNow: turn.compactNow
    })
  });

  const isWorking = turn.status === 'working';

  useStartup({ session, mode, addNote, setOverlay, setStaticKey, openLoginPicker });
  useResizeRedraw(setStaticKey);

  // Размеры уже посчитаны. Если история не помещается над полем ввода, отдаём её
  // в Static, и дальше экран прокручивается как обычный вывод терминала
  useEffect(() => {
    if (flushed) return;
    if (measureElement(contentRef.current).height > measureElement(viewportRef.current).height) {
      setFlushedKey(staticKey);
    }
  });

  /** Закрывает окно. Каждое окно само знает, как называется его отмена */
  const cancelOverlay = () => {
    if (!overlay) return false;
    overlay.onCancel?.();
    overlay.onResolve?.('no');
    setOverlay(null);
    return true;
  };

  /** Ctrl+C: прервать ответ, иначе закрыть окно, иначе выйти со второго нажатия */
  const handleCtrlC = () => {
    const overlayClosed = cancelOverlay();
    if (isWorking) {
      turn.abort();
      return;
    }
    if (overlayClosed) return;

    if (Date.now() - lastCtrlCRef.current < EXIT_CONFIRM_MS) {
      app.exit();
      return;
    }
    lastCtrlCRef.current = Date.now();
    addNote('warn', 'Нажмите Ctrl+C ещё раз для выхода');
  };

  useInput((input, key) => {
    if (key.tab && key.shift && !overlay) setMode(nextMode(mode));
    else if (key.ctrl && input === 'c') handleCtrlC();
    else if (key.escape && isWorking) turn.abort();
  });

  // Пока история помещается, экран занят целиком: история сверху, ввод прижат к низу.
  // Одна строка остаётся свободной, её занимает курсор Ink.
  // Кадр выше экрана Ink стереть не может, и каждая перерисовка печатала бы его заново. Поэтому от длинного
  // живого ответа виден только конец, целиком он попадёт в историю. Окна не режем: команду нужно видеть всю
  const frameRows = Math.max(1, rows - 1);
  const clipped = !flushed || !overlay;
  return h(
    Box,
    {
      flexDirection: 'column',
      width: '100%',
      height: flushed ? undefined : frameRows,
      maxHeight: clipped ? frameRows : undefined
    },
    h(
      Box,
      {
        ref: viewportRef,
        flexDirection: 'column',
        flexGrow: flushed ? 0 : 1,
        flexShrink: clipped ? 1 : 0,
        overflow: clipped ? 'hidden' : 'visible',
        justifyContent: flushed ? 'flex-end' : 'flex-start'
      },
      h(
        Box,
        { ref: contentRef, flexDirection: 'column', flexShrink: 0 },
        h(Transcript, { items: transcript, session, staticKey, flushed }),
        h(LiveOutput, { liveTools: live.liveTools, liveText: live.liveText }),
        h(WorkingIndicator, {
          status: turn.status,
          phase: turn.phase,
          startedAt: turn.startedAt,
          waitingForUser: overlay?.kind === 'approval',
          getPausedMs: () => toolCtxRef.current.approvalWaitMs || 0
        }),
        h(Overlay, { overlay })
      )
    ),
    h(
      Box,
      { flexDirection: 'column', flexShrink: 0 },
      h(InputBox, {
        busy: isWorking,
        queued: turn.queued,
        draft: draft.text,
        draftKey: draft.key,
        overlayOpen: Boolean(overlay),
        imagesSupported: findModel(session.model)?.vision !== false,
        commands: commandsFor(session),
        onSend: turn.handleSend
      }),
      h(StatusBar, { status: turn.status, session, queuedCount: turn.queued.length, mode })
    )
  );
}
