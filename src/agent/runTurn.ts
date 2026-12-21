// Один ход агента: вопрос пользователя → (модель ↔ инструменты)* → ответ.
import { ask, type Message } from "../llm/ask.ts";
import { listDir, readFile } from "../tools/index.ts";

export async function runTurn(messages: Message[], text: string): Promise<void> {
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
          result = await readFile(args.path, args.offset);
        } else if (call.function.name === "list_dir") {
          result = await listDir(args.path, args.offset);
        } else {
          result = "ошибка: неизвестный инструмент " + call.function.name;
        }
      } catch {
        result = "ошибка: неверные аргументы";
      }
      messages.push({ role: "tool", tool_call_id: call.id, content: result });
    }
  }
}
