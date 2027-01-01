/** @fileoverview Команда /model: выбор модели из списка или по имени */

import { warmupLocalModel } from '../../llm/warmup.js';
import { getProvider, detectProviderForModel } from '../../llm/providers.js';
import { findModel, listModels, clearCatalogCache } from '../../models/catalog.js';
import { checkOllamaServer } from '../../models/ollama.js';
import { UNAVAILABLE_REASONS } from '../../models/status.js';
import { loadConfig } from '../../session/config.js';
import { selectModel } from '../../session/session-actions.js';

/** Выбирает модель. Если для неё нужен вход, предлагает войти и пробует ещё раз */
async function applyModelChoice(id, provider, { session, addNote, openLoginPicker, mode }) {
  const apply = async (providerId) => {
    const result = await selectModel(session, id, providerId);
    if (result.ok) {
      addNote('success', result.message);
      warmupLocalModel(session, { mode });
    }
    return result;
  };

  const { ok, needsLogin, message } = await apply(provider);
  if (needsLogin) openLoginPicker(() => apply(needsLogin));
  else if (!ok) addNote('warn', message);
}

/** Определяет, у какого провайдера искать модель с таким именем */
async function resolveModel(name, currentModel) {
  if (/^ollama[/:]/.test(name)) {
    return { id: name.replace(/^ollama[/:]/, ''), provider: 'ollama' };
  }
  if (name.toLowerCase() === 'ollama') {
    const { runningModels, models } = await checkOllamaServer();
    return { id: runningModels[0]?.id || models[0]?.id || currentModel, provider: 'ollama' };
  }

  const known = findModel(name);
  if (known) return { id: name, provider: known.provider };

  // Имена моделей Ollama ничем не отличаются от других, поэтому спрашиваем сервер
  const { models } = await checkOllamaServer();
  const local = models.find(model => model.id.startsWith(name));
  return local
    ? { id: local.id, provider: 'ollama' }
    : { id: name, provider: detectProviderForModel(name) };
}

/**
 * /model <имя>
 *
 * @param {string} name
 * @param {object} ctx
 * @returns {Promise<void>}
 */
export async function changeModel(name, ctx) {
  const { id, provider } = await resolveModel(name, ctx.session.model);
  if (!id && name.toLowerCase() === 'ollama') {
    ctx.addNote('warn', 'В Ollama нет запущенных моделей (ollama ps пуст). Запустите: ollama run <модель>');
    return;
  }
  await applyModelChoice(id, provider, ctx);
}

/** Объясняет, почему список моделей пуст */
function explainNoModels(running, addNote) {
  if (running) {
    addNote('warn', 'В Ollama нет установленных или запущенных моделей (ollama ps пуст).',
      'Запустите модель в консоли: ollama run <модель>');
  } else {
    addNote('warn', 'Локальная Ollama не запущена (http://localhost:11434). Запустите: ollama serve',
      'Для облачных моделей выполните /login');
  }
}

/** Строка списка для одной модели */
function toPickerItem(model, currentId, showProvider) {
  let reason;
  if (model.unavailable) reason = UNAVAILABLE_REASONS[model.unavailable];
  else if (model.busy) reason = 'перегружена сейчас — попробуйте позже';

  return {
    label: model.running ? `${model.name} · запущен (ps)` : model.name,
    hint: model.running ? `${model.id} · ollama ps` : model.id,
    value: { id: model.id, provider: model.provider },
    current: model.id === currentId,
    group: showProvider ? getProvider(model.provider).title : undefined,
    disabled: Boolean(model.unavailable),
    reason
  };
}

/**
 * /model без аргумента: список моделей всех подключённых провайдеров.
 *
 * @param {object} ctx
 * @returns {Promise<void>}
 */
export async function pickModel(ctx) {
  const { session, setOverlay, addNote } = ctx;
  setOverlay({ kind: 'loading', text: 'Загрузка моделей…' });
  // Локальные модели могли запустить или удалить только что
  clearCatalogCache('ollama');
  let models = await listModels(loadConfig()).catch(() => []);

  if (models.length === 0) {
    // Каталог мог не успеть получить ответ Ollama, пробуем ещё раз напрямую
    const ollama = await checkOllamaServer();
    models = ollama.models;
    if (models.length === 0) {
      setOverlay(null);
      explainNoModels(ollama.running, addNote);
      return;
    }
  }

  const showProvider = new Set(models.map(model => model.provider)).size > 1;
  // Текущей модели может не быть в каталоге, но видеть её в списке нужно
  if (!models.some(model => model.id === session.model)) {
    const provider = session.provider || detectProviderForModel(session.model);
    models.unshift({ id: session.model, name: session.model, provider });
  }
  const items = models.map(model => toPickerItem(model, session.model, showProvider));

  setOverlay({
    kind: 'picker',
    title: `Выбор модели · доступно ${items.filter(item => !item.disabled).length} из ${items.length}`,
    items,
    searchable: true,
    initialValue: session.model,
    onSelect: async ({ id, provider }) => {
      setOverlay(null);
      await applyModelChoice(id, provider, ctx);
    },
    onCancel: () => setOverlay(null)
  });
}
