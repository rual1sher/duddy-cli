// Один ход агента: вопрос пользователя → (модель ↔ инструменты)* → ответ.
import { ask, type Message } from "../llm/ask.ts";
import { bash, createFile, editFile, listDir, readFile } from "../tools/index.ts";
import { safePath } from "../tools/safePath.ts";
import type { Confirm } from "./confirm.ts";

export async function runTurn(messages: Message[], text: string, confirm: Confirm): Promise<void> {
  messages.push({ role: "user", content: text });

  for (let step = 0; step < 10; step++) {
    // лимит шагов
    const reply = await ask(messages);
    messages.push(reply); // сообщение assistant кладём как есть

    if (!reply.tool_calls?.length) break; // инструментов нет — ход закончен

    for (const call of reply.tool_calls) {
      if (call.type !== "function") continue; // TypeScript требует эту проверку
      let result: string;
      try {
        const args = JSON.parse(call.function.arguments);
        if (call.function.name === "read_file") {
          await safePath(args.path || ".");
          result = await readFile(args.path, args.offset);
        } else if (call.function.name === "list_dir") {
          await safePath(args.path || ".");
          result = await listDir(args.path, args.offset);
        } else if (call.function.name === "edit_file") {
          await safePath(args.path || ".");
          result = await editFile(args.path, args.old_text, args.new_text, confirm);
        } else if (call.function.name === "create_file") {
          await safePath(args.path || ".");
          result = await createFile(args.path, args.content, confirm);
        } else if (call.function.name === "bash") {
          result = await bash(args.command, args.timeout_seconds, confirm);
        } else {
          result = "ошибка: неизвестный инструмент " + call.function.name;
        }
      } catch (e: unknown) {
        result = "ошибка: " + (e instanceof Error ? e.message : e);
      }
      messages.push({ role: "tool", tool_call_id: call.id, content: result });
    }
  }
}
