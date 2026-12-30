import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import '@/styles/index.css';
import { SettingsThreeColumnShell } from './SettingsThreeColumnShell';

describe('SettingsThreeColumnShell (ADR-0226)', () => {
  it('auto-collapses right drawer when rightPane is not provided', async () => {
    const { container, unmount } = await render(
      <div style={{ width: 1200, height: 720 }}>
        <SettingsThreeColumnShell>
          <div data-testid="main-content">主体设置</div>
        </SettingsThreeColumnShell>
      </div>,
    );

    expect(container.querySelector('[data-testid="main-content"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="settings-right-drawer"]')).toBeNull();
    expect(container.querySelector('[data-testid="settings-right-resize-handle"]')).toBeNull();
    await unmount();
  });

  it('renders right drawer with resize handle and supports collapse/expand', async () => {
    const { container, unmount } = await render(
      <div style={{ width: 1200, height: 720 }}>
        <SettingsThreeColumnShell
          rightPane={<div data-testid="drawer-body">属性参数</div>}
          rightPaneTestId="preset-style-options-drawer"
        >
          <div data-testid="preview-body">样式范例</div>
        </SettingsThreeColumnShell>
      </div>,
    );

    expect(container.querySelector('[data-testid="preview-body"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="preset-style-options-drawer"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="settings-right-resize-handle"]')).not.toBeNull();

    const collapseBtn = container.querySelector(
      '[data-testid="settings-right-collapse-btn"]',
    ) as HTMLButtonElement | null;
    expect(collapseBtn).not.toBeNull();
    collapseBtn?.click();

    await new Promise((r) => setTimeout(r, 20));
    expect(container.querySelector('[data-testid="preset-style-options-drawer"]')).toBeNull();
    const expandBtn = container.querySelector(
      '[data-testid="settings-right-expand-btn"]',
    ) as HTMLButtonElement | null;
    expect(expandBtn).not.toBeNull();
    expandBtn?.click();

    await new Promise((r) => setTimeout(r, 20));
    expect(container.querySelector('[data-testid="preset-style-options-drawer"]')).not.toBeNull();
    await unmount();
  });
});
