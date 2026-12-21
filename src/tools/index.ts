// Все инструменты агента. Новый инструмент: файл в этой папке + строка здесь.
import type { Tool } from "./types.ts";
import { readFileTool } from "./readFile.ts";
import { listDirTool } from "./listDir.ts";
import { editFileTool } from "./editFile.ts";
import { createFileTool } from "./createFile.ts";
import { bashTool } from "./bash.ts";

export { readFile } from "./readFile.ts";
export { listDir } from "./listDir.ts";
export { editFile } from "./editFile.ts";
export { createFile } from "./createFile.ts";
export { bash } from "./bash.ts";

// Этот список уходит модели в каждом запросе.
export const tools: Tool[] = [readFileTool, listDirTool, editFileTool, createFileTool, bashTool];
