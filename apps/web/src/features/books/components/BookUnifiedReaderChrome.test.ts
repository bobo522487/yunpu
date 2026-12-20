import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('BookUnifiedReader Chrome-native style & new-tab contract', () => {
  it('uses 56px (h-14) #3c3c3c top bar with no back button', () => {
    const topBarSrc = fs.readFileSync(
      path.resolve(__dirname, 'BookUnifiedReaderTopBar.tsx'),
      'utf8',
    );
    expect(topBarSrc).toContain('h-14');
    expect(topBarSrc).toContain('bg-[#3c3c3c]');
    expect(topBarSrc).toContain('unified-reader-spec-bar');
    expect(topBarSrc).toContain('specSummary.dimensionsMm');
    expect(topBarSrc).not.toContain('unified-reader-back');
    expect(topBarSrc).not.toContain('返回上一页');
    expect(topBarSrc).not.toContain('ArrowLeft');
  });

  it('uses one unified #28292a background in sidebar with no spec bar or book switcher', () => {
    const sidebarSrc = fs.readFileSync(
      path.resolve(__dirname, 'BookUnifiedReaderSidebar.tsx'),
      'utf8',
    );
    expect(sidebarSrc).toContain('bg-[#28292a]');
    expect(sidebarSrc).not.toContain('unified-reader-spec-bar');
    expect(sidebarSrc).not.toContain('套用谱书版式');
    expect(sidebarSrc).not.toContain('bg-[#2A2D30]');
    expect(sidebarSrc).not.toContain('bg-[#282A2D]');
    expect(sidebarSrc).not.toContain('bg-[#242629]');
  });

  it('opens edition preview in a new browser tab', () => {
    const editionsSrc = fs.readFileSync(
      path.resolve(__dirname, 'BookEditionsStep.tsx'),
      'utf8',
    );
    expect(editionsSrc).toContain("window.open(url, '_blank', 'noopener,noreferrer')");
  });
});
