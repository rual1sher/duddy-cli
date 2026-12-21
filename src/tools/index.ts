// Все инструменты агента. Новый инструмент: файл в этой папке + строка здесь.
import { readFileTool } from "./readFile.ts";
import { listDirTool } from "./listDir.ts";
import type { Tool } from "./types.ts";

export { readFile } from "./readFile.ts";
export { listDir } from "./listDir.ts";

// Этот список уходит модели в каждом запросе.
export const tools: Tool[] = [readFileTool, listDirTool];
