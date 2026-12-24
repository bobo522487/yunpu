import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('BookUnifiedReader theme-adaptive chrome & new-tab contract', () => {
  it('uses semantic light/dark top bar with no back button or hardcoded dark chrome', () => {
    const topBarSrc = fs.readFileSync(
      path.resolve(__dirname, 'BookUnifiedReaderTopBar.tsx'),
      'utf8',
    );
    expect(topBarSrc).toContain('h-14');
    expect(topBarSrc).toContain('bg-card/95');
    expect(topBarSrc).toContain('text-foreground');
    expect(topBarSrc).not.toContain('bg-[#3c3c3c]');
    expect(topBarSrc).toContain('unified-reader-spec-bar');
    expect(topBarSrc).toContain('specSummary.dimensionsMm');
    expect(topBarSrc).not.toContain('unified-reader-back');
    expect(topBarSrc).not.toContain('返回上一页');
    expect(topBarSrc).not.toContain('ArrowLeft');
  });

  it('uses semantic theme tokens in sidebar and stage with no hardcoded dark hex backgrounds', () => {
    const sidebarSrc = fs.readFileSync(
      path.resolve(__dirname, 'BookUnifiedReaderSidebar.tsx'),
      'utf8',
    );
    const stageSrc = fs.readFileSync(
      path.resolve(__dirname, 'BookUnifiedReaderStage.tsx'),
      'utf8',
    );
    expect(sidebarSrc).toContain('bg-card');
    expect(sidebarSrc).toContain('text-foreground');
    expect(sidebarSrc).not.toContain('bg-[#28292a]');
    expect(sidebarSrc).not.toContain('unified-reader-spec-bar');
    expect(sidebarSrc).not.toContain('套用谱书版式');
    expect(stageSrc).toContain('bg-[var(--lineage-canvas-bg)]');
    expect(stageSrc).not.toContain('bg-[#282828]');
  });

  it('opens edition preview in a new browser tab', () => {
    const editionsSrc = fs.readFileSync(
      path.resolve(__dirname, 'BookEditionsStep.tsx'),
      'utf8',
    );
    expect(editionsSrc).toContain("'_blank', 'noopener,noreferrer'");
  });
});
