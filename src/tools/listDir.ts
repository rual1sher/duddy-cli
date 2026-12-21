// Инструмент list_dir: описание для модели и сама функция.
import fs from "node:fs/promises";
import type { Tool } from "./types.ts";

export const listDirTool: Tool = {
  type: "function",
  function: {
    name: "list_dir",
    description: "Показать список файлов и папок в папке из рабочей папки",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Путь к папке относительно рабочей папки (по умолчанию сама рабочая папка)",
        },
        offset: { type: "number", description: "С какого элемента списка показывать (по умолчанию 0)" },
      },
    },
  },
};

// Показывает содержимое папки порциями; папки помечены "/", чтобы модель отличала их от файлов.
export async function listDir(path: string = ".", offset: number = 0): Promise<string> {
  const MAX_ITEMS = 100; // максимум элементов за один вызов
  try {
    const items = await fs.readdir(path, { encoding: "utf-8", withFileTypes: true });
    if (items.length === 0) return "(пусто)";

    const chunk = items.slice(offset, offset + MAX_ITEMS);
    const end = offset + chunk.length; // где закончилась эта порция
    const names = chunk.map((d) => (d.isDirectory() ? d.name + "/" : d.name)).join(", ");

    // Список не закончился: подсказываем модели, с какого места листать дальше.
    if (items.length > end) {
      return names + `\n…всего ${items.length}, показано до ${end}. Продолжить: offset=${end}`;
    }

    return names;
  } catch (e: unknown) {
    // Ошибку возвращаем текстом, а не бросаем: модель её прочитает и поправится.
    return "ошибка: " + (e instanceof Error ? e.message : e);
  }
}
