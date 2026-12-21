// Инструмент read_file: описание для модели и сама функция.
import fs from "node:fs/promises";
import type { Tool } from "./types.ts";

// Это видит модель: имя, зачем нужен и какие параметры принимает (JSON Schema).
export const readFileTool: Tool = {
  type: "function",
  function: {
    name: "read_file",
    description: "Прочитать текстовый файл из рабочей папки и вернуть его содержимое",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Путь к файлу относительно рабочей папки" },
        offset: { type: "number", description: "С какого символа читать (по умолчанию 0)" },
      },
      required: ["path"],
    },
  },
};

// Читает файл кусками, чтобы большой файл не заполнил контекст.
export async function readFile(path: string, offset: number = 0): Promise<string> {
  const MAX_CHARS = 30_000; // максимум символов за один вызов
  try {
    const text = await fs.readFile(path, { encoding: "utf8" });
    const chunk = text.slice(offset, offset + MAX_CHARS);
    const end = offset + chunk.length; // где закончился этот кусок

    // Файл не закончился: подсказываем модели, с какого места читать дальше.
    if (text.length > end) {
      return (
        chunk + `\n…файл ${text.length} символов, показано до ${end}. Продолжить: offset=${end}`
      );
    }

    return chunk;
  } catch (e: unknown) {
    // Ошибку возвращаем текстом, а не бросаем: модель её прочитает и поправится.
    return "ошибка: " + (e instanceof Error ? e.message : e);
  }
}
