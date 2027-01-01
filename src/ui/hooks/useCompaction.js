/**
 * @fileoverview Сжатие истории диалога: автоматически перед ходом и по команде /compact
 */

import { useCallback } from 'react';
import { needsCompaction, compactHistory, dropOldHistory } from '../../agent/compactHistory.js';
import { errorText } from '../../llm/errors.js';
import { requestsSuffix } from '../../render/toolDisplay.js';

/**
 * @param {object} params
 * @param {object} params.session - Текущая сессия
 * @param {React.MutableRefObject<boolean>} params.busyRef - Занят ли агент
 * @param {(phase: string) => { signal: AbortSignal }} params.startWork - Показать, что работа началась
 * @param {() => void} params.finishWork - Показать, что работа закончилась
 * @param {(phase: string) => void} params.setPhase - Сменить фазу индикатора
 * @param {(level: string, text: string) => void} params.addNote - Добавить заметку в чат
 * @param {() => void} params.onDone - Вызывается после /compact
 * @returns {{ compactBeforeTurn: (signal: AbortSignal) => Promise<void>, compactNow: () => Promise<void> }}
 */
export function useCompaction({ session, busyRef, startWork, finishWork, setPhase, addNote, onDone }) {
  /** Сжимает историю и считает, сколько запросов на это ушло */
  const compact = useCallback(async (signal) => {
    let requests = 0;
    const { compacted } = await compactHistory(session, { signal, onRequest: () => { requests++; } });
    return { compacted, suffix: requestsSuffix(requests) };
  }, [session]);

  const compactBeforeTurn = useCallback(async (signal) => {
    if (!needsCompaction(session)) return;
    // Считаем до сжатия: оно сбрасывает lastUsage
    const usedPct = Math.round((session.lastUsage.total_tokens / session.contextLength) * 100);

    setPhase('compacting');
    try {
      const { compacted, suffix } = await compact(signal);
      if (compacted) {
        addNote('info', `Контекст заполнен на ${usedPct}% — старая история сжата в пересказ${suffix}`);
      }
    } catch (err) {
      if (err.name === 'AbortError' || signal.aborted) throw err;
      dropOldHistory(session);
      addNote(
        'warn',
        `Не удалось сжать историю (${errorText(err)}) — старые сообщения удалены, последние 2 хода сохранены`
      );
    } finally {
      setPhase('thinking');
    }
  }, [session, compact, setPhase, addNote]);

  const compactNow = useCallback(async () => {
    if (busyRef.current) {
      addNote('warn', 'Команды недоступны во время ответа');
      return;
    }

    const { signal } = startWork('compacting');
    try {
      const { compacted, suffix } = await compact(signal);
      addNote('info', compacted
        ? `История сжата в пересказ${suffix}`
        : 'Сжимать нечего: в истории не больше 2 ходов');
    } catch (err) {
      const aborted = err.name === 'AbortError' || signal.aborted;
      addNote('warn', aborted ? 'Остановлено' : errorText(err));
    } finally {
      finishWork();
    }
    onDone();
  }, [busyRef, compact, startWork, finishWork, addNote, onDone]);

  return { compactBeforeTurn, compactNow };
}
