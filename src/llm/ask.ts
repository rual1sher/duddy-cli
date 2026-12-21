// Запрос к модели через OpenRouter (API совместим с OpenAI, поэтому нужна библиотека `openai`).
import OpenAI from "openai";
import "dotenv/config";
import { tools } from "../tools/index.ts";

export type Message = OpenAI.Chat.ChatCompletionMessageParam;
export type AssistantMessage = OpenAI.Chat.ChatCompletionAssistantMessageParam;

// Модель можно сменить: DUDDY_MODEL=... duddy
const MODEL = process.env.DUDDY_MODEL || "openrouter/auto";

// Лежит отдельно от messages: обрезка истории его не заденет. Папку считаем при каждом запросе.
const systemPrompt = () => `Ты Duddy, консольный помощник для Linux.
Пиши обычным текстом без markdown: без **, #, списков со звёздочками и блоков кода.
Рабочая папка: ${process.cwd()}`;

// Отправляет историю, печатает текст по мере поступления.
// Возвращает сообщение assistant целиком: его нужно добавить в messages как есть.
// Если у него есть tool_calls, модель просит выполнить инструменты (см. tools.ts).
export async function ask(messages: Message[]): Promise<AssistantMessage> {
  // Клиент создаём внутри функции: без ключа библиотека падает сразу при создании.
  const client = new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: process.env.OPENROUTER_API_KEY,
  });
  const stream = await client.chat.completions.create({
    model: MODEL,
    messages: [{ role: "system", content: systemPrompt() }, ...messages],
    tools,
    stream: true,
    stream_options: { include_usage: true },
  });

  let text = "";
  // Вызов инструмента приходит кусками: id и имя в первом, аргументы (JSON) досылаются по частям.
  // index говорит, к какому вызову относится кусок.
  const calls: { id: string; name: string; args: string }[] = [];

  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta;
    if (!delta) continue;

    if (delta.content) {
      process.stdout.write(delta.content);
      text += delta.content;
    }
    for (const part of delta.tool_calls ?? []) {
      const call = (calls[part.index] ??= { id: "", name: "", args: "" });
      call.id += part.id ?? "";
      call.name += part.function?.name ?? "";
      call.args += part.function?.arguments ?? "";
    }
  }

  if (text) process.stdout.write("\n");

  const message: AssistantMessage = { role: "assistant", content: text || null };
  if (calls.length > 0) {
    message.tool_calls = calls.map((c) => ({
      id: c.id,
      type: "function",
      function: { name: c.name, arguments: c.args },
    }));
  }
  return message;
}
