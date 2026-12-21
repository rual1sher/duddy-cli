// Подтверждение пользователя перед опасным действием (запись файла, bash).
import type { Interface } from "node:readline/promises";

// Получает описание действия, возвращает true только если пользователь согласился.
export type Confirm = (action: string) => Promise<boolean>;

export function makeConfirm(rl: Interface): Confirm {
  return async (action) => {
    const answer = await rl.question(`${action}\nВыполнить? [y/N] `);
    // Любой ответ, кроме явного «да» (и пустой Enter), считается отказом.
    return ["y", "yes", "д", "да"].includes(answer.trim().toLowerCase());
  };
}
