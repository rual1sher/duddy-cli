/**
 * @fileoverview Отправка сообщений модели из чата, очередь ввода и отмена ответа
 */

import { useState, useRef, useCallback } from 'react';
import { runAgentTurn } from '../../agent/agent.js';
import { commitTurn, commitFailedTurn } from '../../agent/history.js';
import { PLAN_MODE_PROMPT } from '../../agent/modes.js';
import { buildUserContent } from '../../images/images.js';
import { handleModelError, errorText } from '../../llm/errors.js';
import { fetchKeyInfo } from '../../llm/modelInfo.js';
import { clearModelBusy } from '../../models/status.js';
import { formatDuration } from '../../render/formatter.js';
import { requestsSuffix } from '../../render/toolDisplay.js';
import { systemPromptFor } from '../../session/config.js';
import { activeTime } from '../../tools/approval.js';
import { buildDoneItem, createTurnEvents } from './turnEvents.js';
import { useCompaction } from './useCompaction.js';

/**
 * Хук хода агента. Состояние (useState) перерисовывает экран, а ref хранит то,
 * что асинхронному коду нужно видеть сразу, не дожидаясь перерисовки.
 *
 * @param {object} params - Сессия и функции экрана из App.js
 * @returns {object} Состояние хода и действия: handleSend, abort, compactNow
 */
export function useAgentTurn({
  session,
  toolCtxRef,
  liveToolsRef,
  setLiveTools,
  commitLiveText,
  queueLiveText,
  resetLiveText,
  liveTextBufferRef,
  setTranscript,
  addNote,
  setDraft,
  handleCommand
}) {
  const [queued, setQueued] = useState([]);
  const [status, setStatus] = useState('idle');
  const [phase, setPhase] = useState('thinking');
  const [startedAt, setStartedAt] = useState(null);

  const queueRef = useRef([]);
  const busyRef = useRef(false);
  const abortControllerRef = useRef(null);
  const changesRef = useRef(new Map());
  const sendRef = useRef(null);

  // Начало и конец работы одинаковы для ответа модели и для /compact
  const startWork = useCallback((firstPhase) => {
    const now = Date.now();
    busyRef.current = true;
    abortControllerRef.current = new AbortController();
    setStatus('working');
    setPhase(firstPhase);
    setStartedAt(now);
    return { startMs: now, signal: abortControllerRef.current.signal };
  }, []);

  const finishWork = useCallback(() => {
    busyRef.current = false;
    abortControllerRef.current = null;
    setStatus('idle');
    setPhase('thinking');
    setStartedAt(null);
  }, []);

  /** Забирает из очереди всё, что пользователь написал во время ответа */
  const takeQueued = useCallback(() => {
    const taken = queueRef.current;
    queueRef.current = [];
    setQueued([]);
    return taken;
  }, []);

  /** Отправляет очередь отдельным ходом. Через setTimeout: сначала должен завершиться текущий */
  const sendQueued = useCallback(() => {
    const texts = takeQueued();
    if (texts.length > 0) setTimeout(() => sendRef.current(texts.join('\n\n')), 0);
  }, [takeQueued]);

  const { compactBeforeTurn, compactNow } = useCompaction({
    session, busyRef, startWork, finishWork, setPhase, addNote, onDone: sendQueued
  });

  const abort = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  /** Собирает запрос: системный промпт + история + новое сообщение */
  const buildMessages = (content) => {
    const prompt = systemPromptFor(session);
    const isPlan = toolCtxRef.current?.mode === 'plan';
    return [
      { role: 'system', content: isPlan ? `${prompt}\n\n${PLAN_MODE_PROMPT}` : prompt },
      ...(session.messages || []),
      { role: 'user', content }
    ];
  };

  const showSuccess = ({ elapsedMs, requestCount }) => {
    session.lastTurnMs = elapsedMs;
    clearModelBusy(session.provider, session.model);
    setTranscript(prev => [...prev, buildDoneItem(elapsedMs, changesRef.current, requestCount)]);

    // Остаток лимита обновляется в фоне, его ошибка ходу не мешает
    if (session.apiKey) {
      fetchKeyInfo(session.apiKey, session.provider)
        .then(info => {
          if (info) session.keyInfo = info;
        })
        .catch(() => {});
    }
  };

  const showFailure = (err, { aborted, kept, startMs }) => {
    const requests = requestsSuffix(err.requestCount);
    if (aborted) {
      addNote('warn', `Остановлено · ${formatDuration(activeTime(startMs, toolCtxRef.current))}${requests}`);
      return;
    }
    const hints = [
      handleModelError(err, session),
      kept && 'Контекст хода сохранён — можно написать «продолжай».'
    ];
    addNote('error', errorText(err) + requests, hints.filter(Boolean).join(' '));
  };

  const runTurn = async (text, images) => {
    const { startMs, signal } = startWork('thinking');
    changesRef.current.clear();
    liveTextBufferRef.current = '';
    setTranscript(prev => [...prev, { type: 'user', text }]);

    const content = buildUserContent(text, images);
    let succeeded = false;

    try {
      await compactBeforeTurn(signal);
      const result = await runAgentTurn({
        session,
        messages: buildMessages(content),
        toolCtx: toolCtxRef.current,
        signal,
        events: createTurnEvents({
          session,
          takeQueued,
          commitLiveText,
          queueLiveText,
          resetLiveText,
          setTranscript,
          setPhase,
          addNote,
          liveToolsRef,
          setLiveTools,
          changesRef
        })
      });
      commitTurn(session, content, result.newMessages, result.finalText);
      succeeded = true;
      showSuccess(result);
    } catch (err) {
      const kept = commitFailedTurn(session, content, err);
      showFailure(err, { aborted: err.name === 'AbortError' || signal.aborted, kept, startMs });
    } finally {
      commitLiveText();
      liveToolsRef.current = [];
      setLiveTools([]);
      finishWork();
    }

    if (succeeded) {
      sendQueued();
    } else if (queueRef.current.length > 0) {
      // После ошибки или Esc очередь возвращается в поле ввода: пользователь решит сам
      const text = takeQueued().join(' ');
      setDraft(draft => ({ text, key: draft.key + 1 }));
    }
  };

  const handleSend = async (userText, images = []) => {
    const text = userText.trim();
    if (!text) return;
    const isCommand = text.startsWith('/');

    if (busyRef.current && isCommand) {
      addNote('warn', 'Команды недоступны во время ответа — дождитесь завершения или нажмите Esc');
    } else if (busyRef.current) {
      queueRef.current.push(text);
      setQueued([...queueRef.current]);
    } else if (isCommand) {
      await handleCommand(text);
    } else {
      await runTurn(text, images);
    }
  };

  // Отложенная отправка должна вызвать handleSend из последней перерисовки, а не устаревший
  sendRef.current = handleSend;

  return {
    handleSend,
    abort,
    status,
    phase,
    startedAt,
    queued,
    queueRef,
    setQueued,
    compactNow
  };
}
