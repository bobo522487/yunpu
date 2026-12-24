import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(resolve(__dirname, file), 'utf-8');

describe('book workflow responsive & touch baseline (W13)', () => {
  it('defines 44px touch targets for coarse pointers and narrow viewports', () => {
    const css = readFileSync(
      resolve(__dirname, '../../../styles/index.css'),
      'utf-8',
    );
    expect(css).toContain('.yp-touch-target');
    expect(css).toContain('@media (pointer: coarse), (max-width: 767px)');
    expect(css).toContain('min-width: 44px');
    expect(css).toContain('min-height: 44px');
  });

  it('hides inline asset picker below lg and opens direct modals without bottom footer', () => {
    const step = read('./BookCatalogStep.tsx');
    expect(step).toContain('hidden lg:flex shrink-0');
    expect(step).toContain('AddArticleModal');
    expect(step).toContain('AddLineageModal');
    expect(step).toContain('LineageMemberPickerModal');
    expect(step).not.toContain('设置版式');
    expect(read('./BookWorkspace.tsx')).toContain('BookContentChecklist');

    const picker = read('./BookAssetPickerPanel.tsx');
    expect(picker).toContain('className?: string;');
    expect(picker).toContain("className || 'w-[320px] shrink-0 border-l border-border'");
  });

  it('stacks layout step panels on narrow screens while keeping live preview reachable', () => {
    const layout = read('./BookLayoutStep.tsx');
    expect(layout).toContain('flex-col lg:flex-row');
    expect(layout).toContain('w-full lg:w-[404px]');
    expect(layout).toContain('min-h-[400px] lg:min-h-0');
    expect(layout).toContain('BookLayoutSettingsPanel');
  });

  it('uses at least 12px workflow chrome text and touch classes across step controls', () => {
    const files = [
      'BookWorkspace.tsx',
      'BookWorkspaceTopBar.tsx',
      'BookWorkspaceEmptyState.tsx',
      'BookContentChecklist.tsx',
      'BookPublishModal.tsx',
      'BookStepNav.tsx',
      'FrontMatterTemplateSelectors.tsx',
      'CatalogSection.tsx',
      'CatalogArticleCard.tsx',
      'CatalogLineageCard.tsx',
      'CatalogSystemCard.tsx',
      'CatalogToolbar.tsx',
      'LineageMemberPickerModal.tsx',
      'BookAssetPickerPanel.tsx',
      'BookLineagePickerTab.tsx',
      'BookArticlePickerTab.tsx',
      'BookLayoutStep.tsx',
      'ScaledBookSpreadFrame.tsx',
      'SettingsFieldDialog.tsx',
      'BookEditionsStep.tsx',
      'BookRightPanel.tsx',
      'BookMetaModal.tsx',
      'AddArticleModal.tsx',
      'AddLineageModal.tsx',
      'BookUnifiedReaderTopBar.tsx',
      'BookUnifiedReaderSidebar.tsx',
    ];
    for (const file of files) {
      const content = read(`./${file}`);
      expect(content, `${file} should not use 10px/11px text`).not.toMatch(
        /text-\[(?:10|11)px\]/,
      );
      if (file !== 'BookLayoutStep.tsx' && file !== 'BookWorkspace.tsx') {
        expect(content, `${file} should expose touch targets`).toContain(
          'yp-touch-target',
        );
      }
    }

    const editions = read('./BookEditionsStep.tsx');
    expect(editions).toContain('sm:flex-row');
    expect(editions).toContain('yp-touch-target');
  });
});
