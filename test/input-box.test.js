import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import React from 'react';
import { render } from 'ink';
import { InputBox } from '../src/ui/InputBox.js';
import { Overlay } from '../src/ui/Overlay.js';

const tick = (ms = 60) => new Promise(resolve => setTimeout(resolve, ms));

async function mount(element) {
  const stdout = new EventEmitter();
  Object.assign(stdout, { isTTY: true, columns: 100, rows: 40 });
  let frame = '';
  stdout.write = (chunk) => {
    frame = String(chunk);
    return true;
  };
  const stdin = new PassThrough();
  Object.assign(stdin, { isTTY: true, setRawMode: () => stdin, ref: () => stdin, unref: () => stdin });

  const app = render(element, {
    stdout, stdin, stderr: stdout, debug: true, exitOnCtrlC: false, patchConsole: false
  });
  await tick();
  return {
    frame: () => frame,
    unmount: () => app.unmount(),
    type: async (...inputs) => {
      for (const input of inputs) {
        stdin.write(input);
        await tick();
      }
    }
  };
}

const UP = '\x1b[A';
const DOWN = '\x1b[B';
const LEFT = '\x1b[D';
const BACKSPACE = '\x7f';

test('список: две быстрые стрелки вниз сдвигают выбор на два', async () => {
  let selected = null;
  const items = ['a', 'b', 'c', 'd'].map(value => ({ label: value, value }));
  const overlay = { kind: 'picker', title: 'Список', items, onSelect: (v) => { selected = v; }, onCancel: () => {} };
  const ui = await mount(React.createElement(Overlay, { overlay }));
  await ui.type(DOWN + DOWN, '\r');
  assert.strictEqual(selected, 'c');
  ui.unmount();
});

test('поле ввода: правка в середине, эмодзи стирается целиком', async () => {
  const sent = [];
  const ui = await mount(React.createElement(InputBox, { onSend: (text) => sent.push(text) }));
  await ui.type('при🎉вет', LEFT, LEFT, LEFT, BACKSPACE, '\r');
  assert.deepStrictEqual(sent, ['привет']);
  ui.unmount();
});

test('поле ввода: ↑ возвращает отправленное, ↓ — недописанный текст', async () => {
  const sent = [];
  const ui = await mount(React.createElement(InputBox, { onSend: (text) => sent.push(text) }));
  await ui.type('первое', '\r', 'второе', '\r', 'черновик', UP, UP, '\r');
  await ui.type('новое', UP, DOWN, '\r');
  assert.deepStrictEqual(sent, ['первое', 'второе', 'первое', 'новое']);
  ui.unmount();
});

test('меню команд: Enter выполняет выбранную стрелкой', async () => {
  const sent = [];
  const commands = [{ cmd: '/model', desc: '' }, { cmd: '/mode', desc: '' }, { cmd: '/help', desc: '' }];
  const ui = await mount(React.createElement(InputBox, { commands, onSend: (text) => sent.push(text) }));
  await ui.type('/mo', DOWN, '\r');
  assert.deepStrictEqual(sent, ['/mode']);
  ui.unmount();
});

const HISTORY_COMMANDS = [{ cmd: '/context-all', desc: '' }, { cmd: '/context', desc: '' }, { cmd: '/help', desc: '' }];

async function mountWithHistory(sent) {
  const onSend = (text) => sent.push(text);
  const ui = await mount(React.createElement(InputBox, { commands: HISTORY_COMMANDS, onSend }));
  // Набранная вручную «/context» выбирается стрелкой: первой в меню стоит «/context-all»
  await ui.type('привет', '\r', '/context', DOWN, '\r', 'пока', '\r');
  assert.deepStrictEqual(sent.splice(0), ['привет', '/context', 'пока']);
  return ui;
}

test('история: команда не останавливает листание ↑ и ↓, черновик возвращается', async () => {
  const sent = [];
  const ui = await mountWithHistory(sent);
  await ui.type('черновик', UP, UP, UP, '\r');
  assert.deepStrictEqual(sent.splice(0), ['привет']);
  // История теперь: привет, /context, пока, привет
  await ui.type('черновик', UP, UP, UP, UP, DOWN, DOWN, DOWN, DOWN, '\r');
  assert.deepStrictEqual(sent, ['черновик']);
  ui.unmount();
});

test('история: Enter выполняет именно команду из истории', async () => {
  const sent = [];
  const ui = await mountWithHistory(sent);
  await ui.type(UP, UP);
  assert.ok(/❯ \/context\s*\n/.test(ui.frame().replace(/ +\n/g, '\n')), ui.frame());
  await ui.type('\r');
  assert.deepStrictEqual(sent, ['/context']);
  ui.unmount();
});

test('история: после ручной правки стрелки управляют меню команд', async () => {
  const sent = [];
  const ui = await mountWithHistory(sent);
  await ui.type(UP, UP, BACKSPACE, DOWN, '\r');
  assert.deepStrictEqual(sent, ['/context']);
  ui.unmount();
});

test('история: Ctrl+S не считается правкой', async () => {
  const sent = [];
  const ui = await mountWithHistory(sent);
  await ui.type(UP, UP, '\x13', UP, '\r');
  assert.deepStrictEqual(sent, ['привет']);
  ui.unmount();
});

test('меню команд: набранный вручную «/», ↓ и Enter', async () => {
  const sent = [];
  const ui = await mountWithHistory(sent);
  await ui.type('/', DOWN, '\r');
  assert.deepStrictEqual(sent, ['/context']);
  ui.unmount();
});

test('картинка: прикрепляется по пути и исчезает вместе с подписью', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duddy-input-'));
  const file = path.join(dir, 'a.png');
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(64)]);
  fs.writeFileSync(file, png);
  const sent = [];
  const ui = await mount(React.createElement(InputBox, { onSend: (text, images) => sent.push([text, images]) }));
  try {
    await ui.type(`\x1b[200~${file}\x1b[201~`);
    assert.ok(ui.frame().includes('+ [Изображение #1]'), ui.frame());
    await ui.type(BACKSPACE);
    assert.ok(!ui.frame().includes('Изображение'), ui.frame());

    await ui.type(`\x1b[200~${file}\x1b[201~`, '\r');
    assert.strictEqual(sent.length, 1);
    assert.strictEqual(sent[0][0], '[Изображение #1]');
    assert.strictEqual(sent[0][1].length, 1);
    assert.ok(sent[0][1][0].data.equals(png));
  } finally {
    ui.unmount();
    fs.rmSync(dir, { recursive: true });
  }
});
