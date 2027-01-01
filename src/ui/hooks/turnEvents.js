/**
 * @fileoverview Обработчики событий хода: переводят события ядра агента в изменения на экране
 */

import { formatDuration } from '../../render/formatter.js';
import { describeToolStart, requestsSuffix } from '../../render/toolDisplay.js';
import { recordRequest } from '../../models/limits.js';

/**
 * Итоговая запись хода: длительность, число запросов и изменённые файлы.
 *
 * @param {number} elapsedMs - Длительность хода
 * @param {Map<string, string>} changes - Файл → 'created' | 'modified' | 'deleted'
 * @param {number} [requestCount] - Число запросов к модели
 * @returns {object}
 */
export function buildDoneItem(elapsedMs, changes, requestCount) {
  const filesWith = (kind) => [...changes.keys()].filter(file => changes.get(file) === kind);
  return {
    type: 'done',
    text: `✔ ${formatDuration(elapsedMs)}${requestsSuffix(requestCount)}`,
    changes: {
      created: filesWith('created'),
      modified: filesWith('modified'),
      deleted: filesWith('deleted')
    }
  };
}

/**
 * Создаёт обработчики событий для runAgentTurn.
 *
 * @param {object} params - Сессия и функции экрана из useAgentTurn
 * @returns {object}
 */
export function createTurnEvents({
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
}) {
  const updateLiveTools = (tools) => {
    liveToolsRef.current = tools;
    setLiveTools(tools);
  };

  const rememberChange = (file, change) => {
    // Созданный в этом ходе файл остаётся «созданным», даже если его потом правили
    const createdNow = changesRef.current.get(file) === 'created' && change === 'modified';
    if (!createdNow) changesRef.current.set(file, change);
  };

  return {
    takeQueued,
    onPhase: setPhase,
    onText: queueLiveText,
    onTextReset: resetLiveText,
    onStepEnd: commitLiveText,
    onWarning: (text) => addNote('warn', text),

    onQueuedInjected: (texts) => {
      commitLiveText();
      setTranscript(prev => [...prev, ...texts.map(text => ({ type: 'user', text }))]);
    },

    onToolStart: ({ id, name, args }) => {
      const display = describeToolStart(name, args);
      const target = display?.target ?? args?.path ?? '';
      updateLiveTools([...liveToolsRef.current, { id, name, target, display, logs: [] }]);
    },

    // Инструмент закончил: убираем его из живой области и добавляем в историю
    onToolResult: ({ id, name, ok, summary, display }) => {
      const started = liveToolsRef.current.find(tool => tool.id === id);
      const target = display?.target ?? started?.target ?? '';
      const change = display?.change || null;
      if (change && target) rememberChange(target, change);

      updateLiveTools(liveToolsRef.current.filter(tool => tool.id !== id));
      setTranscript(prev => [...prev, {
        type: 'tool',
        name: started?.name || name,
        title: display?.title,
        target,
        ok,
        summary: display ? display.summary : summary,
        diff: display?.diff || [],
        change,
        logs: started?.logs || []
      }]);
    },

    onRequestDone: ({ usage, rateLimits }) => {
      recordRequest(session.provider, session.model, usage, rateLimits);
    }
  };
}
