/**
 * @fileoverview Провайдеры AI для Duddy CLI (OpenRouter, локальная Ollama и Duddy Provider)
 */

/**
 * @typedef {Object} ProviderConfig
 * @property {string} id - Идентификатор провайдера
 * @property {string} title - Отображаемое название провайдера
 * @property {string} baseURL - Базовый URL OpenAI-совместимого эндпоинта
 * @property {Record<string, string>} headers - Дополнительные HTTP-заголовки
 * @property {string} keyField - Поле ключа в файле конфигурации config.json
 * @property {string[]} envVars - Переменные окружения для поиска ключа
 * @property {string} keyUrl - Ссылка на страницу получения ключа
 * @property {string} defaultModel - Модель по умолчанию
 * @property {boolean} [local] - Локальный провайдер без ключа (Ollama)
 */

const OLLAMA_DEFAULT_PORT = '11434';

/**
 * Приводит OLLAMA_HOST к полному адресу по тем же правилам, что и сама Ollama.
 *
 * @param {string} [raw] - Например «0.0.0.0», «192.168.1.5:11434» или «https://my-server»
 * @returns {string} Адрес без слеша в конце
 */
export function ollamaHost(raw = process.env.OLLAMA_HOST) {
  const defaultHost = `http://localhost:${OLLAMA_DEFAULT_PORT}`;
  const value = String(raw || '').trim();
  if (!value) return defaultHost;

  try {
    // С явной схемой Ollama берёт её стандартный порт, без схемы — 11434
    const hasScheme = /^[a-z]+:\/\//i.test(value);
    const url = new URL(hasScheme ? value : `http://${value}`);
    // 0.0.0.0 — «слушать все адреса», подключиться к нему нельзя
    if (url.hostname === '0.0.0.0') url.hostname = '127.0.0.1';
    if (!hasScheme && !url.port) url.port = OLLAMA_DEFAULT_PORT;
    return `${url.protocol}//${url.host}${url.pathname}`.replace(/\/+$/, '');
  } catch {
    return defaultHost;
  }
}

/**
 * Адрес Duddy Provider из DUDDY_BASE_URL. Публичного адреса пока нет, поэтому без переменной
 * провайдер выключен. По http ключ виден в сети, такой адрес разрешён только для своего компьютера.
 *
 * @param {string} [raw] - Например «http://127.0.0.1:8080/v1»
 * @returns {string} Адрес без слеша в конце или пустая строка
 */
export function duddyBaseURL(raw = process.env.DUDDY_BASE_URL) {
  try {
    const url = new URL(String(raw || '').trim());
    const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    const isAllowed = url.protocol === 'https:' || (url.protocol === 'http:' && isLocal);
    return isAllowed ? `${url.origin}${url.pathname}`.replace(/\/+$/, '') : '';
  } catch {
    return '';
  }
}

// OpenAI SDK требует непустой ключ, Ollama его не проверяет
const LOCAL_PROVIDER_KEY = 'ollama';

export const PROVIDERS = {
  openrouter: {
    id: 'openrouter',
    title: 'OpenRouter',
    baseURL: 'https://openrouter.ai/api/v1',
    headers: {
      'HTTP-Referer': 'https://github.com/duddy-cli',
      'X-Title': 'Duddy CLI'
    },
    keyField: 'apiKey',
    envVars: ['OPENROUTER_API_KEY'],
    keyUrl: 'https://openrouter.ai/keys',
    defaultModel: 'openrouter/free'
  },
  ollama: {
    id: 'ollama',
    title: 'Ollama',
    baseURL: `${ollamaHost()}/v1/`,
    headers: {},
    keyField: '',
    envVars: [],
    keyUrl: 'https://ollama.com/download',
    defaultModel: '',
    local: true
  }
};

const duddyURL = duddyBaseURL();
if (duddyURL) {
  PROVIDERS.duddy = {
    id: 'duddy',
    title: 'Duddy',
    baseURL: duddyURL,
    headers: {},
    keyField: 'duddyApiKey',
    envVars: ['DUDDY_API_KEY'],
    keyUrl: '',
    defaultModel: ''
  };
}

/** Возвращает настройки провайдера, для неизвестного id — OpenRouter */
export function getProvider(id) {
  return PROVIDERS[id] || PROVIDERS.openrouter;
}

/**
 * Находит ключ провайдера: переменная окружения важнее конфига.
 *
 * @param {string} providerId - Провайдер
 * @param {object} [config] - Содержимое config.json
 * @returns {string} Ключ или пустая строка
 */
export function getProviderKey(providerId, config) {
  const provider = getProvider(providerId);
  if (provider.local) return LOCAL_PROVIDER_KEY;
  const fromEnv = provider.envVars.map(name => process.env[name]).find(Boolean);
  return fromEnv || config?.[provider.keyField] || '';
}

/**
 * Определяет провайдера по префиксу «ollama/», «ollama:» или «duddy/» (если он включён).
 * Без префикса модель Ollama по имени не узнать (llama3.2:3b), её ищут в каталоге.
 *
 * @param {string} [modelId]
 * @returns {'ollama'|'duddy'|'openrouter'}
 */
export function detectProviderForModel(modelId = '') {
  const id = String(modelId).trim();
  if (/^ollama([/:]|$)/i.test(id)) return 'ollama';
  return PROVIDERS.duddy && /^duddy\//i.test(id) ? 'duddy' : 'openrouter';
}
