// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { HelpTipButton } from './HelpTipButton';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let host: HTMLDivElement | null = null;

afterEach(() => {
  host?.remove();
  host = null;
});

describe('book workflow accessibility (W12)', () => {

  it('opens and closes HelpTipButton by keyboard with aria state', async () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => {
      root.render(React.createElement(HelpTipButton, { tipKey: 'book-name' }));
    });
    const button = host.querySelector('button') as HTMLButtonElement;
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-label')).toContain('谱书名称');

    button.focus();
    await act(async () => {
      button.click();
    });
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const tooltip = document.querySelector('[role="tooltip"]');
    expect(tooltip?.getAttribute('data-help-popover')).toBe('true');
    expect(button.getAttribute('aria-describedby')).toBe(tooltip?.id);

    await act(async () => {
      button.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
    });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
    expect(document.activeElement).toBe(button);

    act(() => root.unmount());
  });
});
