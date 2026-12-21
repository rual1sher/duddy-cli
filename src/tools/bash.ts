// Инструмент bash: выполняет команду в рабочей папке после подтверждения пользователя.
import { spawn } from "node:child_process";
import type { Confirm } from "../agent/confirm.ts";
import type { Tool } from "./types.ts";

export const bashTool: Tool = {
  type: "function",
  function: {
    name: "bash",
    description:
      "Выполнить команду bash в рабочей папке (git, npm, запуск тестов и т.п.). Файлы лучше читать и править отдельными инструментами. Интерактивные команды не поддерживаются. Пользователь подтверждает каждую команду.",
    parameters: {
      type: "object",
      properties: {
        command: { type: "string", description: "Команда для bash" },
        timeout_seconds: { type: "number", description: "Лимит времени, по умолчанию 30, максимум 120" },
      },
      required: ["command"],
    },
  },
};

const MAX_OUTPUT = 10_000; // сколько символов вывода отдаём модели (начало + конец)
const HALF = MAX_OUTPUT / 2;

export async function bash(command: string, timeoutSeconds: number, confirm: Confirm): Promise<string> {
  if (typeof command !== "string" || !command.trim()) return "ошибка: пустая команда";
  const seconds = Math.min(Math.max(Number(timeoutSeconds) || 30, 1), 120);

  if (!(await confirm(`Выполнить команду:\n$ ${command}`))) return "пользователь отклонил команду";

  return new Promise((resolve) => {
    const child = spawn("bash", ["-c", command], {
      cwd: process.cwd(),
      env: safeEnv(),
      stdio: ["ignore", "pipe", "pipe"], // stdin закрыт: команда не будет ждать ввода
      detached: true, // своя группа процессов, чтобы убить и дочерние
    });

    let head = ""; // начало вывода
    let tail = ""; // конец вывода
    let total = 0; // сколько всего символов выведено
    const onData = (data: Buffer) => {
      const s = data.toString();
      total += s.length;
      if (head.length < HALF) head += s.slice(0, HALF - head.length);
      tail = (tail + s).slice(-HALF); // храним только конец, память не растёт
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup(child.pid);
    }, seconds * 1000);

    child.on("error", (e) => {
      clearTimeout(timer);
      resolve("ошибка запуска: " + e.message);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      const out = format(head, tail, total);
      if (timedOut) return resolve(`ошибка: команда остановлена по таймауту ${seconds} с\n${out}`);
      if (code !== 0) return resolve(`ошибка: код выхода ${code ?? signal}\n${out}`);
      resolve(out || "(команда выполнена, вывода нет)");
    });
  });
}

// Убивает всю группу процессов: иначе дочерний процесс команды останется жить.
function killGroup(pid: number | undefined) {
  if (!pid) return;
  try {
    process.kill(-pid, "SIGKILL");
  } catch {}
}

// Из окружения убираем ключи и токены, чтобы `env` их не показал модели.
function safeEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !/KEY|TOKEN|SECRET|PASSWORD/i.test(k)),
  );
}

// Если вывод длиннее лимита, отдаём начало и конец, середину вырезаем.
function format(head: string, tail: string, total: number): string {
  if (total <= MAX_OUTPUT) {
    const rest = total - head.length; // что не поместилось в head, лежит в конце tail
    return head + (rest > 0 ? tail.slice(-rest) : "");
  }
  return `${head}\n…пропущено ${total - MAX_OUTPUT} символов…\n${tail}`;
}
