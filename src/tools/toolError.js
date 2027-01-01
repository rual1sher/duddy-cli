/** @fileoverview Ошибка, которую инструмент показывает модели и пользователю */

/**
 * Останавливает инструмент из любого места. executeTool ловит её, пишет logText пользователю
 * и возвращает message модели, поэтому инструментам не нужно проверять каждый шаг через if.
 */
export class ToolError extends Error {
  /**
   * @param {string} message - Текст для модели, начинается с «Ошибка» или «Отклонено»
   * @param {string|null} [logText] - Текст для пользователя, null — ничего не показывать
   */
  constructor(message, logText = message) {
    super(message);
    this.logText = logText;
  }
}
