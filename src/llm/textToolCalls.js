/**
 * @fileoverview Поиск вызовов инструментов в обычном тексте ответа.
 * Локальные модели часто пишут вызов текстом, каждая в своём формате:
 * 1. <function name="read_file"><param name="path">a.js</param></function> — minicpm
 * 2. <function=read_file><parameter=path>a.js</parameter></function> — qwen3-coder
 * 3. <tool_call>{"name": "read_file", "arguments": {"path": "a.js"}}</tool_call> — hermes, qwen
 * 4. {"name": "read_file", "arguments": {"path": "a.js"}} — весь ответ, можно в блоке ```json
 */

// В каждом выражении две группы: имя и содержимое. Во втором формате имя бывает в кавычках и без
const XML_FORMATS = [
  {
    call: /<function\s+name=["']?([^"'>\s]+)["']?\s*>([\s\S]*?)<\/function>/gi,
    param: /<param\s+name=["']?([^"'>\s]+)["']?\s*>([\s\S]*?)<\/param>/gi,
    clean: (value) => value
  },
  {
    call: /<function=(?:["']([^"']+)["']|([^>\s]+))>([\s\S]*?)<\/function>/gi,
    param: /<parameter=(?:["']([^"']+)["']|([^>\s]+))>([\s\S]*?)<\/parameter>/gi,
    // Значение стоит на отдельной строке, крайние переводы строк к нему не относятся
    clean: (value) => value.replace(/^\r?\n/, '').replace(/\r?\n$/, '')
  }
];
const TAGGED_JSON = /<tool_call>([\s\S]*?)<\/tool_call>/gi;
const FENCED_JSON = /^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n?```$/i;

/**
 * Находит вызовы инструментов в тексте ответа.
 *
 * @param {string} content - Ответ модели
 * @param {Array<object>} tools - Доступные инструменты, остальные имена пропускаются
 * @returns {{ calls: Array<object>, rest: string }} rest — текст без вызовов
 */
export function extractTextToolCalls(content, tools) {
  const toolMap = new Map(tools.map(tool => [tool.function.name, tool.function]));

  const text = content.trim();
  const wholeCall = parseJsonCall(text.match(FENCED_JSON)?.[1] ?? text, toolMap);
  if (wholeCall) return { calls: [wholeCall], rest: '' };

  const found = [
    ...XML_FORMATS.flatMap(format => findXmlCalls(content, format, toolMap)),
    ...Array.from(content.matchAll(TAGGED_JSON), match => ({ match, call: parseJsonCall(match[1], toolMap) }))
  ].filter(({ call }) => call);
  if (found.length === 0) return { calls: [], rest: content };

  // Форматы искали по отдельности, поэтому восстанавливаем порядок из ответа
  found.sort((a, b) => a.match.index - b.match.index);

  const calls = [];
  let rest = '';
  let position = 0;
  for (const { match, call } of found) {
    // Вызов внутри другого вызова — это часть его аргументов
    if (match.index < position) continue;
    calls.push(call);
    rest += content.slice(position, match.index);
    position = match.index + match[0].length;
  }
  return { calls, rest: (rest + content.slice(position)).trim() };
}

function findXmlCalls(content, format, toolMap) {
  return Array.from(content.matchAll(format.call), (match) => {
    const [name, body] = matchedGroups(match);
    const tool = toolMap.get(name);
    if (!tool) return { match, call: null };

    const args = {};
    for (const paramMatch of body.matchAll(format.param)) {
      const [key, value] = matchedGroups(paramMatch);
      const type = tool.parameters?.properties?.[key]?.type;
      args[key] = convertValue(unwrapCdata(format.clean(value)), type);
    }
    return { match, call: makeCall(name, JSON.stringify(args)) };
  });
}

/** Группы, которые совпали: из двух вариантов имени остаётся один */
function matchedGroups(match) {
  return match.slice(1).filter(group => group !== undefined);
}

/** Разбирает {"name": ..., "arguments": ...}. null — это не вызов известного инструмента */
function parseJsonCall(text, toolMap) {
  const parsed = parseJson(text);
  if (!toolMap.has(parsed?.name)) return null;

  const args = parsed.arguments !== undefined ? parsed.arguments : parsed.parameters;
  if (args === undefined) return makeCall(parsed.name, '{}');
  // Аргументы бывают объектом или строкой, внутри которой тоже JSON
  if (typeof args === 'string') return parseJson(args) === undefined ? null : makeCall(parsed.name, args);
  if (typeof args === 'object' && args !== null) return makeCall(parsed.name, JSON.stringify(args));
  return null;
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Вызов в том же виде, в каком его прислал бы OpenAI. Пустой id заполнит runToolCalls */
function makeCall(name, args) {
  return { id: '', type: 'function', function: { name, arguments: args } };
}

function unwrapCdata(value) {
  const whole = value.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return whole ? whole[1] : value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
}

/** В XML всё — текст, а инструменту может быть нужно число или true/false */
function convertValue(value, type) {
  const text = value.trim();
  if (type === 'integer' || type === 'number') {
    return text === '' || Number.isNaN(Number(text)) ? value : Number(text);
  }
  if (type === 'boolean') {
    if (/^true$/i.test(text)) return true;
    if (/^false$/i.test(text)) return false;
  }
  return value;
}
