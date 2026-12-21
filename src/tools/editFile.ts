// Инструмент edit_file: заменяет один фрагмент текста в существующем файле.
import fs from "node:fs/promises";
import type { Confirm } from "../agent/confirm.ts";
import type { Tool } from "./types.ts";

export const editFileTool: Tool = {
  type: "function",
  function: {
    name: "edit_file",
    description:
      "Заменить фрагмент old_text на new_text в существующем файле. old_text должен встречаться в файле ровно один раз. Перед изменением нужно прочитать файл. Пользователь подтверждает правку.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Путь к файлу относительно рабочей папки" },
        old_text: { type: "string", description: "Точный фрагмент, который нужно заменить" },
        new_text: { type: "string", description: "Текст, на который заменить" },
      },
      required: ["path", "old_text", "new_text"],
    },
  },
};

// Путь должен быть уже проверен через safePath. Ошибки и отказ возвращаются текстом.
export async function editFile(
  path: string,
  oldText: string,
  newText: string,
  confirm: Confirm,
): Promise<string> {
  try {
    if (!oldText) return "ошибка: old_text пустой";
    if (oldText === newText) return "ошибка: old_text и new_text совпадают, менять нечего";

    const text = await fs.readFile(path, { encoding: "utf8" });
    const count = text.split(oldText).length - 1;
    if (count === 0)
      return "ошибка: old_text не найден в файле (проверьте пробелы и переносы строк)";
    if (count > 1) return `ошибка: old_text встречается ${count} раз, добавьте больше контекста`;

    // Без подтверждения ничего не пишем.
    if (!(await confirm(`Изменить ${path}:\n${preview(oldText, newText)}`))) {
      return "пользователь отклонил изменение";
    }

    // Срезы вместо replace: в replace символы вроде "$&" в new_text имеют особый смысл.
    const at = text.indexOf(oldText);
    await fs.writeFile(path, text.slice(0, at) + newText + text.slice(at + oldText.length));
    return `файл изменён: ${path}`;
  } catch (e: unknown) {
    return "ошибка: " + (e instanceof Error ? e.message : e);
  }
}

// Что было и что станет, чтобы пользователь не нажимал «y» вслепую.
function preview(oldText: string, newText: string): string {
  const MAX_LINES = 8;
  const show = (t: string, sign: string) => {
    const lines = t.split("\n");
    const shown = lines.slice(0, MAX_LINES).map((l) => `${sign} ${l}`);
    if (lines.length > MAX_LINES) shown.push(`${sign} …ещё ${lines.length - MAX_LINES} строк`);
    return shown.join("\n");
  };
  return show(oldText, "-") + "\n" + show(newText, "+");
}
