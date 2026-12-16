// @vitest-environment happy-dom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ModalShell } from './modal';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement;
let root: Root | null = null;

async function flushTimers() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
}

function Harness() {
  const [open, setOpen] = useState(false);
  return React.createElement(
    'div',
    null,
    React.createElement(
      'button',
      { type: 'button', onClick: () => setOpen(true) },
      '打开弹窗',
    ),
    React.createElement(
      ModalShell,
      {
        open,
        onClose: () => setOpen(false),
        ariaLabelledBy: 'modal-title',
        ariaDescribedBy: 'modal-desc',
      },
      React.createElement('h2', { id: 'modal-title' }, '弹窗标题'),
      React.createElement('p', { id: 'modal-desc' }, '弹窗说明'),
      React.createElement('button', { type: 'button' }, '第一个按钮'),
      React.createElement('button', { type: 'button' }, '第二个按钮'),
    ),
  );
}

describe('ModalShell accessibility', () => {
  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    container.remove();
  });

  it('focuses dialog, traps Tab within it, closes on Escape and restores focus', async () => {
    act(() => {
      root = createRoot(container);
      root.render(React.createElement(Harness));
    });
    const trigger = container.querySelector('button');
    expect(trigger).toBeTruthy();
    trigger?.focus();
    await act(async () => {
      trigger?.click();
    });
    await flushTimers();

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).toBeTruthy();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('modal-title');
    expect(dialog.getAttribute('aria-describedby')).toBe('modal-desc');
    expect(document.activeElement).toBe(dialog);

    const dialogButtons = Array.from(
      dialog.querySelectorAll<HTMLButtonElement>('button'),
    );
    expect(dialogButtons.length).toBeGreaterThanOrEqual(2);
    dialog.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }),
    );
    expect(document.activeElement).toBe(dialogButtons[0]);

    dialogButtons[dialogButtons.length - 1].focus();
    dialog.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }),
    );
    expect(document.activeElement).toBe(dialogButtons[0]);

    dialog.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
      }),
    );
    expect(document.activeElement).toBe(
      dialogButtons[dialogButtons.length - 1],
    );

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    await flushTimers();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
