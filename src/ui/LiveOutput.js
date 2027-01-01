/** @fileoverview То, что происходит прямо сейчас: работающие инструменты и печатающийся ответ */

import React from 'react';
import { Box } from 'ink';
import { renderMarkdown, tidyLines } from '../render/formatter.js';
import { AssistantMessage } from './AssistantMessage.js';
import { RunningTool } from './ToolMessage.js';

const h = React.createElement;

/**
 * @param {object} props
 * @param {Array<object>} props.liveTools
 * @param {string} props.liveText
 * @returns {React.ReactElement}
 */
export function LiveOutput({ liveTools, liveText }) {
  return h(
    Box,
    { flexDirection: 'column' },
    liveTools.map(tool => h(Box, { key: tool.id, marginTop: 1 }, h(RunningTool, { tool }))),
    liveText.trim()
      ? h(Box, { marginTop: 1 }, h(AssistantMessage, { lines: tidyLines(renderMarkdown(liveText)) }))
      : null
  );
}
