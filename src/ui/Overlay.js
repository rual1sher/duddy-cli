/** @fileoverview Окно поверх чата: какой компонент рисует какой overlay.kind */

import React from 'react';
import { Box, Text } from 'ink';
import { theme } from '../render/theme.js';
import { Approval } from './Approval.js';
import { Dialog } from './Dialog.js';
import { Picker } from './Picker.js';
import { SecretInput } from './SecretInput.js';
import { Spinner } from './WorkingIndicator.js';

const h = React.createElement;

function Loading({ text }) {
  return h(Dialog, null, h(Box, null, h(Spinner), h(Text, { color: theme().text }, text)));
}

const OVERLAYS = {
  picker: Picker,
  secret: SecretInput,
  approval: Approval,
  loading: Loading
};

/**
 * @param {object} props
 * @param {object|null} props.overlay - kind и параметры компонента
 * @returns {React.ReactElement|null}
 */
export function Overlay({ overlay }) {
  if (!overlay) return null;
  return h(Box, { marginTop: 1 }, h(OVERLAYS[overlay.kind], overlay));
}
