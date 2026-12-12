import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('PersonDetailPanel 人物绑定入口回归守护', () => {
  it('通过分组 selfBinding 窄接口接入并清理死参数，且仅允许未绑定在世人物显示绑定入口', () => {
    const panelPath = path.resolve(import.meta.dirname, 'PersonDetailPanel.tsx');
    const panelSource = fs.readFileSync(panelPath, 'utf-8');

    expect(panelSource).toContain('selfBinding?: PersonSelfBindingState');
    expect(panelSource).toContain('canBindPersonAsSelf({');
    expect(panelSource).not.toContain('onUploadPortrait');

    const pagePath = path.resolve(import.meta.dirname, '../pages/LineagePage.tsx');
    const pageSource = fs.readFileSync(pagePath, 'utf-8');

    expect(pageSource).toContain('useLineageSelfBinding(');
    expect(pageSource).toContain('selfBinding={selfBinding.panelBinding}');
    expect(pageSource).toContain('<BindPersonSmsModal {...selfBinding.smsModal} />');
  });
});
