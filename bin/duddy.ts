#!/usr/bin/env node
// Точка входа: то, что запускается командой `duddy`.
import { type Message } from "../src/llm/ask.ts";
import { runTurn } from "../src/agent/runTurn.ts";
import readline from "node:readline/promises";
import { makeConfirm } from "../src/agent/confirm.ts";

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const confirm = makeConfirm(rl);

if (!process.env.OPENROUTER_API_KEY) {
  console.error("Нет ключа. Выполните: export OPENROUTER_API_KEY=sk-or-...");
  process.exit(1);
}

let messages: Message[] = [];

while (true) {
  const text = await rl.question("> ");

  if (text === "/quit" || text === "/q") break;
  if (!text) continue;

  try {
    await runTurn(messages, text, confirm);

    if (messages.length > 167) {
      messages = messages.slice(-166);
    }
  } catch (e) {
    console.error("ошибка: " + (e instanceof Error ? e.message : e));
  }
}
rl.close();
