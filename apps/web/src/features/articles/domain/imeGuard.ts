/**
 * 中文 / CJK 输入法（IME）组合态判定与同步保护工具。
 */

import { isImeComposingEvent } from '../../../lib/ime';

export function isImeComposingKeyEvent(
  event: Pick<KeyboardEvent, 'isComposing' | 'keyCode'>,
): boolean {
  return isImeComposingEvent(event);
}

export function isEditorComposing(
  editor: { view?: { composing?: boolean } } | null | undefined,
  composingFlag = false,
): boolean {
  return Boolean(composingFlag || editor?.view?.composing);
}

/**
 * Key-order-insensitive deep JSON equality (ignoring `undefined` object entries).
 * Prevents PostgreSQL `jsonb` key reordering on autosave responses from triggering
 * spurious `editor.commands.setContent(...)` refreshes that wipe the user's selection.
 */
export function areJsonValuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i += 1) {
      if (!areJsonValuesEqual(a[i], b[i])) return false;
    }
    return true;
  }

  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA).filter((k) => objA[k] !== undefined);
  const keysB = Object.keys(objB).filter((k) => objB[k] !== undefined);
  if (keysA.length !== keysB.length) return false;

  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(objB, key) || objB[key] === undefined) {
      return false;
    }
    if (!areJsonValuesEqual(objA[key], objB[key])) return false;
  }
  return true;
}

export function shouldSyncExternalArticleContent(params: {
  hasPendingEdit: boolean;
  isComposing: boolean;
  editorJson: unknown;
  externalJson: unknown;
}): boolean {
  if (params.isComposing || params.hasPendingEdit) {
    return false;
  }
  return !areJsonValuesEqual(params.editorJson, params.externalJson);
}
