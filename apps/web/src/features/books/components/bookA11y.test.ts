// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { HelpTipButton } from './HelpTipButton';

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(resolve(__dirname, file), 'utf-8');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let host: HTMLDivElement | null = null;

afterEach(() => {
  host?.remove();
  host = null;
});

describe('book workflow accessibility (W12)', () => {
  it('unifies modals on ModalShell with focus trap and aria wiring', () => {
    const modal = read('../../../components/ui/modal.tsx');
    expect(modal).toContain('aria-describedby');
    expect(modal).toContain('FOCUSABLE_SELECTOR');
    expect(modal).toContain("e.key !== 'Tab'");
    expect(modal).toContain('trigger.focus()');

    const meta = read('./BookMetaModal.tsx');
    expect(meta).toContain('ModalShell');
    expect(meta).not.toContain('createPortal');

    const reader = read('./BookReaderModal.tsx');
    expect(reader).toContain('ModalShell');
    expect(reader).toContain('fullScreen');
    expect(reader).not.toContain('createPortal');

    for (const modalFile of ['./AddArticleModal.tsx', './AddLineageModal.tsx']) {
      const content = read(modalFile);
      expect(content).toContain('ModalShell');
      expect(content).not.toContain('createPortal');
    }

    const confirm = read(
      '../../dashboard/components/ConfirmDialog.tsx',
    );
    expect(confirm).toContain('ariaLabelledBy');
    expect(confirm).toContain('ariaDescribedBy');
  });

  it('provides semantic step navigation with arrow-key support', () => {
    const nav = read('./BookStepNav.tsx');
    expect(nav).toContain('<ol ');
    expect(nav).toContain("aria-current={isActive ? 'step' : undefined}");
    expect(nav).toContain("key !== 'ArrowRight'");
    expect(nav).toContain('Home');
    expect(nav).toContain('End');
    expect(read('./BookWorkspace.tsx')).toContain('BookStepNav');
  });

  it('keeps catalog reorder controls visible with focus rings and labels', () => {
    const toolbar = read('./CatalogToolbar.tsx');
    expect(toolbar).toContain('focus-visible:ring-2');
    const article = read('./CatalogArticleCard.tsx');
    expect(article).toContain('moveUpLabel="上移条目"');
    expect(article).toContain('moveDownLabel="下移条目"');
    for (const file of [
      'BookCatalogWorkbench.tsx',
      'CatalogArticleCard.tsx',
      'CatalogSystemCard.tsx',
      'CatalogLineageCard.tsx',
      'CatalogSection.tsx',
      'CatalogToolbar.tsx',
    ]) {
      expect(read(`./${file}`), `${file} hover-only hidden`).not.toContain(
        'group-hover:opacity-100',
      );
    }
  });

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
