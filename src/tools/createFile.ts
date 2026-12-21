// Инструмент create_file: создаёт новый файл. Существующие файлы не перезаписывает.
import fs from "node:fs/promises";
import nodePath from "node:path";
import type { Confirm } from "../agent/confirm.ts";
import type { Tool } from "./types.ts";

export const createFileTool: Tool = {
  type: "function",
  function: {
    name: "create_file",
    description:
      "Создать новый файл с содержимым (недостающие папки создаются). Если файл уже есть, вернёт ошибку: для правок используй edit_file. Пользователь подтверждает создание.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Путь к новому файлу относительно рабочей папки" },
        content: { type: "string", description: "Содержимое файла" },
      },
      required: ["path", "content"],
    },
  },
};

// Путь должен быть уже проверен через safePath. Ошибки и отказ возвращаются текстом.
export async function createFile(path: string, content: string, confirm: Confirm): Promise<string> {
  try {
    if (typeof content !== "string") return "ошибка: content должен быть строкой";

    // Существование проверяем до вопроса, чтобы не спрашивать о том, что всё равно не выйдет.
    if (await exists(path)) return `ошибка: ${path} уже существует, для правок используй edit_file`;

    if (!(await confirm(`Создать ${path}:\n${preview(content)}`))) {
      return "пользователь отклонил создание файла";
    }

    // Папки создаём только после согласия, иначе при отказе остался бы мусор.
    await fs.mkdir(nodePath.dirname(path), { recursive: true });
    // Флаг "wx": запись упадёт, если файл успел появиться (защита от перезаписи).
    await fs.writeFile(path, content, { flag: "wx" });
    return `файл создан: ${path} (${content.length} символов)`;
  } catch (e: unknown) {
    return "ошибка: " + (e instanceof Error ? e.message : e);
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await fs.stat(path);
    return true;
  } catch {
    return false;
  }
}

// Начало содержимого, чтобы пользователь видел, что создаётся.
function preview(content: string): string {
  const MAX_LINES = 12;
  const lines = content.split("\n");
  const shown = lines.slice(0, MAX_LINES).map((l) => `+ ${l}`);
  if (lines.length > MAX_LINES) shown.push(`+ …ещё ${lines.length - MAX_LINES} строк`);
  return shown.join("\n");
}
