import * as React from 'react';

type KeyboardLikeEvent =
  | Pick<KeyboardEvent, 'isComposing' | 'keyCode'>
  | Pick<React.KeyboardEvent, 'nativeEvent' | 'keyCode'>;

const IME_TEXT_INPUT_TYPES = new Set([
  '',
  'text',
  'search',
  'email',
  'url',
  'tel',
  'password',
]);

export function isImeTextInputType(type?: string): boolean {
  if (!type) return true;
  return IME_TEXT_INPUT_TYPES.has(type.toLowerCase());
}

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

export interface UseImeInputOptions<
  T extends HTMLInputElement | HTMLTextAreaElement,
> {
  enabled?: boolean;
  value?: string | readonly string[] | number;
  onChange?: React.ChangeEventHandler<T>;
  onCompositionStart?: React.CompositionEventHandler<T>;
  onCompositionEnd?: React.CompositionEventHandler<T>;
  onKeyDown?: React.KeyboardEventHandler<T>;
  onBlur?: React.FocusEventHandler<T>;
}

export interface UseImeInputResult<
  T extends HTMLInputElement | HTMLTextAreaElement,
> {
  value: string | readonly string[] | number | undefined;
  onChange: React.ChangeEventHandler<T> | undefined;
  onCompositionStart: React.CompositionEventHandler<T> | undefined;
  onCompositionEnd: React.CompositionEventHandler<T> | undefined;
  onKeyDown: React.KeyboardEventHandler<T> | undefined;
  onBlur: React.FocusEventHandler<T> | undefined;
}

/**
 * Cross-browser Chinese/CJK IME composition buffer for controlled & uncontrolled
 * `<input>` / `<textarea>` elements:
 *
 * 1. Buffers intermediate Pinyin/Zhuyin composition text locally so parent
 *    `onChange` (sanitizers, debounced saves, search queries, cache updates)
 *    never interrupts the browser's IME session mid-word.
 * 2. Emits exactly one `onChange` with the finalized text on `compositionend`
 *    (deduping the trailing native `input` event in Safari/Firefox).
 * 3. Suppresses `Enter` / `Escape` forwarding to `onKeyDown` while composing so
 *    confirming or cancelling an IME candidate never prematurely submits/blurs.
 */
export function useImeInputProps<
  T extends HTMLInputElement | HTMLTextAreaElement,
>({
  enabled = true,
  value,
  onChange,
  onCompositionStart,
  onCompositionEnd,
  onKeyDown,
  onBlur,
}: UseImeInputOptions<T>): UseImeInputResult<T> {
  const isControlled = value !== undefined;
  const shouldBuffer = enabled && isControlled && typeof onChange === 'function';
  const isComposingRef = React.useRef(false);
  const lastCommittedRef = React.useRef<{ value: string; time: number } | null>(
    null,
  );
  const [composingValue, setComposingValue] = React.useState<string | null>(
    null,
  );

  // If the input transitions to disabled/non-text or uncontrolled, reset composition flag
  React.useEffect(() => {
    if (!shouldBuffer) {
      isComposingRef.current = false;
    }
  }, [shouldBuffer]);

  const handleCompositionStart = React.useCallback<
    React.CompositionEventHandler<T>
  >(
    (e) => {
      if (enabled) {
        isComposingRef.current = true;
        if (shouldBuffer) {
          setComposingValue(e.currentTarget.value);
        }
      }
      onCompositionStart?.(e);
    },
    [enabled, shouldBuffer, onCompositionStart],
  );

  const handleChange = React.useCallback<React.ChangeEventHandler<T>>(
    (e) => {
      if (shouldBuffer) {
        const nativeIsComposing = Boolean(
          (e.nativeEvent as InputEvent | undefined)?.isComposing,
        );
        if (isComposingRef.current || nativeIsComposing) {
          isComposingRef.current = true;
          setComposingValue(e.target.value);
          return;
        }
        const last = lastCommittedRef.current;
        if (last) {
          lastCommittedRef.current = null;
          if (last.value === e.target.value && Date.now() - last.time < 50) {
            return;
          }
        }
        if (composingValue !== null) {
          setComposingValue(null);
        }
      }
      onChange?.(e);
    },
    [shouldBuffer, composingValue, onChange],
  );

  const handleCompositionEnd = React.useCallback<
    React.CompositionEventHandler<T>
  >(
    (e) => {
      const wasComposing = isComposingRef.current;
      isComposingRef.current = false;
      if (shouldBuffer) {
        setComposingValue(null);
      }
      onCompositionEnd?.(e);
      if (shouldBuffer && wasComposing) {
        lastCommittedRef.current = {
          value: e.currentTarget.value,
          time: Date.now(),
        };
        onChange?.(e as unknown as React.ChangeEvent<T>);
      }
    },
    [shouldBuffer, onCompositionEnd, onChange],
  );

  const handleKeyDown = React.useCallback<React.KeyboardEventHandler<T>>(
    (e) => {
      if (
        enabled &&
        isImeComposingEvent(e, isComposingRef.current) &&
        (e.key === 'Enter' || e.key === 'Escape')
      ) {
        return;
      }
      onKeyDown?.(e);
    },
    [enabled, onKeyDown],
  );

  const handleBlur = React.useCallback<React.FocusEventHandler<T>>(
    (e) => {
      if (isComposingRef.current) {
        isComposingRef.current = false;
        if (shouldBuffer) {
          setComposingValue(null);
          onChange?.(e as unknown as React.ChangeEvent<T>);
        }
      }
      onBlur?.(e);
    },
    [shouldBuffer, onChange, onBlur],
  );

  if (!enabled) {
    return {
      value,
      onChange,
      onCompositionStart,
      onCompositionEnd,
      onKeyDown,
      onBlur,
    };
  }

  return {
    value: shouldBuffer && composingValue !== null ? composingValue : value,
    onChange: onChange ? handleChange : undefined,
    onCompositionStart: handleCompositionStart,
    onCompositionEnd: handleCompositionEnd,
    onKeyDown: onKeyDown ? handleKeyDown : undefined,
    onBlur: onBlur || shouldBuffer ? handleBlur : undefined,
  };
}
