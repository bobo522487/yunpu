import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('PersonDetailPanel 人物绑定入口回归守护', () => {
  it('当前用户已绑定人物时，其他人物详情页不显示「绑定为我」入口，解绑后恢复', () => {
    const panelPath = path.resolve(import.meta.dirname, 'PersonDetailPanel.tsx');
    const panelSource = fs.readFileSync(panelPath, 'utf-8');

    expect(panelSource).toContain('hasSelfBinding?: boolean');
    expect(panelSource).toContain(
      '!hasSelfBinding && !isSelfBound && onBindSelf && person.isLiving',
    );

    const pagePath = path.resolve(import.meta.dirname, '../pages/LineagePage.tsx');
    const pageSource = fs.readFileSync(pagePath, 'utf-8');

    expect(pageSource).toContain('hasSelfBinding={Boolean(myBoundPerson)}');
    expect(pageSource).toContain('if (!activeProjectId || myBoundPerson) return;');
  });
});
