// Защита от выхода за рабочую папку: "../", абсолютные пути и симлинки наружу.
import fs from "node:fs/promises";
import path from "node:path";

// Возвращает настоящий абсолютный путь или бросает ошибку, если путь вне рабочей папки.
// Вызывать внутри try инструмента: ошибку он вернёт модели текстом.
export async function safePath(target: string): Promise<string> {
  const root = await fs.realpath(process.cwd());
  const real = await realOfNearest(path.resolve(root, target)); // "../" раскрываются здесь

  const rel = path.relative(root, real);
  if (rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel)) {
    throw new Error(`путь вне рабочей папки: ${target}`);
  }
  return real;
}

// realpath раскрывает симлинки, но файла может ещё не быть (create_file).
// Поэтому поднимаемся к ближайшей существующей папке и достраиваем остаток.
async function realOfNearest(p: string): Promise<string> {
  try {
    return await fs.realpath(p);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code !== "ENOENT" && code !== "ENOTDIR") throw e;
    const parent = path.dirname(p);
    if (parent === p) return p;
    return path.join(await realOfNearest(parent), path.basename(p));
  }
}
