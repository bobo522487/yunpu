import type React from 'react';

type KeyboardLikeEvent =
  | Pick<KeyboardEvent, 'isComposing' | 'keyCode'>
  | Pick<React.KeyboardEvent, 'nativeEvent' | 'keyCode'>;

/**
 * Unified IME composition-state detector shared across all interactive inputs
 * (TreeItem inline rename, DateInput, PlaceInput, TipTap editor, modal inline
 * inputs, etc.) (ADR-0073).
 *
 * Checks all three cross-browser signals:
 * 1. Explicit `compositionstart` / `compositionend` ref flag (covers Safari
 *    where `keydown` for Enter can fire right after `compositionend` or with
 *    inconsistent `isComposing`)
 * 2. Standard `isComposing` on native or React synthetic keyboard events
 * 3. Legacy `keyCode === 229` (IME Process key in Chromium / Windows IMEs)
 */
export function isImeComposingEvent(
  event: KeyboardLikeEvent,
  isComposingRefCurrent = false,
): boolean {
  if (isComposingRefCurrent) return true;
  if ('nativeEvent' in event && event.nativeEvent) {
    return Boolean(
      event.nativeEvent.isComposing ||
        event.nativeEvent.keyCode === 229 ||
        event.keyCode === 229,
    );
  }
  const native = event as Pick<KeyboardEvent, 'isComposing' | 'keyCode'>;
  return Boolean(native.isComposing || native.keyCode === 229);
}
