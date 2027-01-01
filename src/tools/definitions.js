/** @fileoverview Описание инструментов для модели. Уходит с каждым запросом, поэтому тексты короткие */

const string = { type: 'string' };
const integer = { type: 'integer' };
const boolean = { type: 'boolean' };

/** Оборачивает описание в формат OpenAI: { type: 'function', function: {...} } */
function tool(name, description, properties, required) {
  const parameters = { type: 'object', properties };
  if (required) parameters.required = required;
  return { type: 'function', function: { name, description, parameters } };
}

export const AGENT_TOOLS = [
  tool('create_file', 'Create or overwrite file', { path: string, content: string }, ['path', 'content']),
  tool('create_folder', 'Create folder', { path: string }, ['path']),
  tool('read_file', 'Read file. Chunks via offset', {
    path: string,
    start_line: integer,
    max_lines: integer,
    offset: { type: 'integer', description: 'Offset to continue' }
  }, ['path']),
  tool('edit_file', 'Replace exact old_content', {
    path: string,
    old_content: { type: 'string', description: 'Exact text to replace' },
    new_content: string
  }, ['path', 'old_content', 'new_content']),
  tool('delete_file', 'Delete file', { path: string }, ['path']),
  tool('delete_folder', 'Delete folder', { path: string }, ['path']),
  tool('list_dir', 'List folder contents', { path: string }),
  tool('bash', 'Run bash command', { command: string, timeout_seconds: { type: 'number' } }, ['command']),
  tool('grep', 'Search text via ripgrep', {
    pattern: string,
    path: string,
    glob: string,
    case_insensitive: boolean,
    literal: boolean
  }, ['pattern']),
  tool('glob', 'Find files by pattern', { pattern: string, path: string }, ['pattern'])
];
