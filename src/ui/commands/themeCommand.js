/** @fileoverview Команда /theme: выбор цветовой темы */

import React from 'react';
import { THEMES, THEME_IDS, getThemeId, setTheme } from '../../render/theme.js';
import { loadConfig, saveConfig } from '../../session/config.js';
import { clearScreenToTop } from '../hooks/useResizeRedraw.js';
import { ThemePreview } from '../ThemePreview.js';

/**
 * @param {object} ctx - Функции экрана: setOverlay, setStaticKey, addNote
 * @param {object} [options]
 * @param {() => void} [options.onDone] - Вызывается и после выбора, и после отмены
 */
export function openThemePicker({ setOverlay, setStaticKey, addNote }, { onDone } = {}) {
  const savedTheme = loadConfig().theme;

  setOverlay({
    kind: 'picker',
    title: 'Выбор темы',
    items: THEME_IDS.map(id => ({
      label: THEMES[id].title,
      hint: THEMES[id].hint,
      value: id,
      current: id === savedTheme
    })),
    initialValue: getThemeId(),
    renderPreview: (id) => React.createElement(ThemePreview, { themeId: id }),
    onSelect: (id) => {
      setOverlay(null);
      setTheme(id);
      saveConfig({ theme: id });
      // Старые строки уже напечатаны прежними цветами, поэтому история печатается заново
      process.stdout.write(clearScreenToTop());
      setStaticKey(k => k + 1);
      addNote('success', `Тема: ${THEMES[id].title}`);
      onDone?.();
    },
    onCancel: () => {
      setOverlay(null);
      onDone?.();
    }
  });
}
