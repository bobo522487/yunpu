import { describe, expect, test } from 'vitest';
import { isImeComposingEvent } from './ime';

describe('isImeComposingEvent (ADR-0073)', () => {
  test('detects composition from native KeyboardEvent isComposing and keyCode 229', () => {
    expect(isImeComposingEvent({ isComposing: true, keyCode: 13 })).toBe(true);
    expect(isImeComposingEvent({ isComposing: false, keyCode: 229 })).toBe(true);
    expect(isImeComposingEvent({ isComposing: false, keyCode: 13 })).toBe(false);
  });

  test('detects composition from React synthetic KeyboardEvent nativeEvent', () => {
    expect(
      isImeComposingEvent({
        keyCode: 13,
        nativeEvent: { isComposing: true, keyCode: 13 } as KeyboardEvent,
      }),
    ).toBe(true);

    expect(
      isImeComposingEvent({
        keyCode: 229,
        nativeEvent: { isComposing: false, keyCode: 229 } as KeyboardEvent,
      }),
    ).toBe(true);

    expect(
      isImeComposingEvent({
        keyCode: 13,
        nativeEvent: { isComposing: false, keyCode: 13 } as KeyboardEvent,
      }),
    ).toBe(false);
  });

  test('honors explicit compositionstart/end ref flag for Safari compatibility', () => {
    expect(
      isImeComposingEvent(
        {
          keyCode: 13,
          nativeEvent: { isComposing: false, keyCode: 13 } as KeyboardEvent,
        },
        true,
      ),
    ).toBe(true);
  });
});
