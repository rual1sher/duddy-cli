import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { stripVTControlCharacters } from 'node:util';
import chalk from 'chalk';
import React from 'react';
import { render } from 'ink';
import { logoLines, prettyCwd, LOGO_WIDTH } from '../src/render/banner.js';
import { Banner } from '../src/ui/Banner.js';

function renderBanner(session, columns) {
  const stdout = new EventEmitter();
  stdout.columns = columns;
  stdout.rows = 24;
  let frame = '';
  stdout.write = (chunk) => {
    frame = String(chunk);
    return true;
  };
  const app = render(React.createElement(Banner, { session }), {
    stdout,
    debug: true,
    exitOnCtrlC: false,
    patchConsole: false
  });
  const shown = stripVTControlCharacters(frame);
  app.unmount();
  return shown;
}

const hasLogo = (frame) => /[█▀▄]/.test(frame);

test('logoLines: 6 строк одинаковой ширины, с цветом и без', () => {
  const level = chalk.level;
  try {
    for (const next of [0, 3]) {
      chalk.level = next;
      const lines = logoLines().map(line => stripVTControlCharacters(line));
      assert.strictEqual(lines.length, 6);
      assert.ok(lines.every(line => line.length === LOGO_WIDTH), lines.join('\n'));
    }
  } finally {
    chalk.level = level;
  }
});

test('шапка показывает имя, версию, модель и логотип', () => {
  const frame = renderBanner({ model: 'test-model', apiKey: 'k', version: '9.8.7' }, 100);
  assert.ok(frame.includes('Duddy v9.8.7'), frame);
  assert.ok(frame.includes('test-model'), frame);
  assert.ok(hasLogo(frame), frame);
});

test('без ключа вместо модели подсказка про /login', () => {
  const frame = renderBanner({ model: 'test-model', apiKey: '' }, 100);
  assert.ok(frame.includes('/login'), frame);
  assert.ok(!frame.includes('test-model'), frame);
});

test('на узком экране логотипа нет, строки не вылезают за край', () => {
  const frame = renderBanner({ model: 'very-long-model-name/'.repeat(5), apiKey: 'k' }, 40);
  assert.ok(!hasLogo(frame), frame);
  assert.ok(frame.split('\n').every(line => line.length <= 40), frame);
});

test('prettyCwd сокращает только домашнюю папку', () => {
  const home = process.env.HOME;
  try {
    process.env.HOME = '/home/me';
    assert.strictEqual(prettyCwd('/home/me'), '~');
    assert.strictEqual(prettyCwd('/home/me/app'), '~/app');
    assert.strictEqual(prettyCwd('/home/meow'), '/home/meow');
  } finally {
    process.env.HOME = home;
  }
});
