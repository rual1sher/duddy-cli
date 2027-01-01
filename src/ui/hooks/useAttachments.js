/** @fileoverview Картинки в поле ввода: вставка из буфера (Ctrl+V) и по пути к файлу */

import { useState, useRef } from 'react';
import { usePaste } from 'ink';
import { readClipboardImage } from '../../images/clipboard.js';
import { parseImagePaths } from '../../images/imagePaths.js';
import { loadImageFile, removeBrokenLabels, MAX_IMAGES_PER_MESSAGE } from '../../images/images.js';

/**
 * Картинка живёт, пока в тексте есть её подпись «[Изображение #1]».
 *
 * @param {object} params
 * @param {boolean} params.overlayOpen - Открыто окно, вставку получает оно
 * @param {(updater: Function) => void} params.setValueAtEnd - Изменить текст и поставить курсор в конец
 * @returns {object} attachments, notice и действия с картинками
 */
export function useAttachments({ overlayOpen, setValueAtEnd }) {
  const [attachments, setAttachments] = useState([]);
  const [notice, setNotice] = useState(null);
  const lastNumberRef = useRef(0);
  // Буфер читается асинхронно, и к его ответу нужен свежий список, а не тот, что был при нажатии
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;

  const checkLimit = (adding) => {
    if (attachmentsRef.current.length + adding > MAX_IMAGES_PER_MESSAGE) {
      throw new Error(`Нельзя прикрепить больше ${MAX_IMAGES_PER_MESSAGE} изображений`);
    }
  };

  const attach = (images) => {
    checkLimit(images.length);
    const added = images.map(({ mime, data }) => {
      const n = ++lastNumberRef.current;
      return { n, mime, data, label: `[Изображение #${n}]` };
    });
    const labels = added.map(({ label }) => label).join(' ');
    setAttachments(prev => [...prev, ...added]);
    setNotice(null);
    setValueAtEnd(prev => prev + (!prev || prev.endsWith(' ') ? '' : ' ') + labels);
  };

  usePaste((pasted) => {
    const paths = parseImagePaths(pasted);
    if (!paths) {
      const text = pasted.replace(/\r?\n/g, ' ');
      setValueAtEnd(prev => prev + text);
      return;
    }
    try {
      // Проверка до чтения файлов: незачем загружать то, что не поместится
      checkLimit(paths.length);
      attach(paths.map(path => loadImageFile(path)));
    } catch (err) {
      setNotice(err.message);
    }
  }, { isActive: !overlayOpen });

  const pasteClipboardImage = async () => {
    try {
      checkLimit(1);
      const image = await readClipboardImage();
      if (image) attach([image]);
      else setNotice('В буфере нет изображения (текст вставляется Ctrl+Shift+V)');
    } catch (err) {
      setNotice(err.message);
    }
  };

  /** Подпись удаляется целиком, а вместе с ней и картинка */
  const cleanLabels = (current, next) => {
    setNotice(null);
    const cleaned = removeBrokenLabels(current, next, attachmentsRef.current.map(({ label }) => label));
    const kept = attachmentsRef.current.filter(({ label }) => cleaned.includes(label));
    if (kept.length !== attachmentsRef.current.length) {
      setAttachments(kept);
      if (kept.length === 0) lastNumberRef.current = 0;
    }
    return cleaned;
  };

  const resetAttachments = () => {
    setAttachments([]);
    setNotice(null);
    lastNumberRef.current = 0;
  };

  /** Картинки для отправки или null, если отправлять сейчас нельзя */
  const getImagesForSubmit = (text, { imagesSupported, busy }) => {
    const images = attachments
      .filter(({ label }) => text.includes(label))
      .map(({ mime, data }) => ({ mime, data }));
    if (images.length === 0) return images;

    if (!imagesSupported) {
      setNotice('Текущая модель не принимает изображения — выберите другую через /model');
      return null;
    }
    if (busy) {
      setNotice('Изображение можно отправить, когда ответ закончится');
      return null;
    }
    return images;
  };

  return { attachments, notice, cleanLabels, pasteClipboardImage, resetAttachments, getImagesForSubmit };
}
