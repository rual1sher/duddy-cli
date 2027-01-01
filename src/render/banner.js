/** @fileoverview Логотип Duddy для шапки чата и подпись рабочей папки */

import chalk from 'chalk';
import { theme } from './theme.js';

// Телевизор с антенной. Каждый символ — один пиксель: B корпус и лицо, S экран, точка — пусто
const LOGO = [
  '.....B...B.....',
  '......B.B......',
  '.BBBBBBBBBBBBB.',
  'BSSSSSSSSSSSSSB',
  'BSSBBSSSSSBBSSB',
  'BSSSSSSSSSSSSSB',
  'BSSSSBSSSBSSSSB',
  'BSSSSSBBBSSSSSB',
  'BSSSSSSSSSSSSSB',
  '.BBBBBBBBBBBBB.',
  '...............',
  '....BBBBBBB....'
];

export const LOGO_WIDTH = LOGO[0].length;

/** Цвет пикселя или null для пустого места */
function pixelColor(pixel) {
  const colors = theme();
  // Без цветов лицо слилось бы с экраном, поэтому экран остаётся пустым
  if (chalk.level === 0) return pixel === 'B' ? colors.brand : null;
  return { B: colors.brand, S: colors.logoScreen }[pixel] ?? null;
}

/** В одной клетке терминала два пикселя: верхний рисует цвет символа ▀, нижний — цвет фона */
function drawCell(top, bottom) {
  if (!top && !bottom) return ' ';
  if (top === bottom) return chalk.hex(top)('█');
  if (!bottom) return chalk.hex(top)('▀');
  if (!top) return chalk.hex(bottom)('▄');
  return chalk.hex(top).bgHex(bottom)('▀');
}

/**
 * Рисует логотип: две строки пикселей превращаются в одну строку терминала.
 *
 * @returns {string[]}
 */
export function logoLines() {
  const lines = [];
  for (let y = 0; y < LOGO.length; y += 2) {
    const cells = [...LOGO[y]].map((pixel, x) => drawCell(pixelColor(pixel), pixelColor(LOGO[y + 1][x])));
    lines.push(cells.join(''));
  }
  return lines;
}

/**
 * Рабочая папка для показа: домашняя папка сокращается до «~».
 *
 * @param {string} [cwd]
 * @returns {string}
 */
export function prettyCwd(cwd = process.cwd()) {
  const home = process.env.HOME || '';
  const insideHome = home && (cwd === home || cwd.startsWith(`${home}/`));
  return insideHome ? `~${cwd.slice(home.length)}` : cwd;
}
