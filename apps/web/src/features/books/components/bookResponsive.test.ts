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

  it('moves the asset picker to a mobile drawer and hides inline panel below lg', () => {
    const step = read('./BookCatalogStep.tsx');
    expect(step).toContain('hidden lg:flex shrink-0');
    expect(step).toContain('素材池');
    expect(step).toContain('ariaLabel={`素材池 · ${activeSectionLabel}`}');
    expect(step).toContain("'w-full border-l-0 flex-1 min-h-0'");
    expect(step).toContain('lg:hidden');
    expect(read('./BookWorkspace.tsx')).toContain('BookCatalogStep');

    const picker = read('./BookAssetPickerPanel.tsx');
    expect(picker).toContain('className?: string;');
    expect(picker).toContain("className || 'w-[320px] shrink-0 border-l border-border'");
  });

  it('stacks layout step panels on narrow screens while keeping page actions reachable', () => {
    const layout = read('./BookLayoutStep.tsx');
    expect(layout).toContain('flex-col lg:flex-row');
    expect(layout).toContain('w-full lg:w-[296px]');
    expect(layout).toContain('max-h-[42vh] lg:max-h-none');
    expect(layout).toContain('hidden xl:flex');
    expect(layout).toContain('min-h-[320px] lg:min-h-0');
    expect(layout).toContain('grid-cols-1 sm:grid-cols-2 lg:grid-cols-1');

    const rightPanel = read('./BookRightPanel.tsx');
    expect(rightPanel).toContain('className?: string;');
  });

  it('uses at least 12px workflow chrome text and touch classes across step controls', () => {
    const files = [
      'BookWorkspace.tsx',
      'BookStepNav.tsx',
      'FrontMatterTemplateSelectors.tsx',
      'BookCatalogStep.tsx',
      'CatalogSection.tsx',
      'CatalogArticleCard.tsx',
      'CatalogLineageCard.tsx',
      'CatalogSystemCard.tsx',
      'CatalogToolbar.tsx',
      'CatalogFrontMatter.tsx',
      'BookAssetPickerPanel.tsx',
      'BookLayoutStep.tsx',
      'BookEditionsStep.tsx',
      'BookRightPanel.tsx',
      'BookMetaModal.tsx',
      'AddArticleModal.tsx',
      'AddLineageModal.tsx',
      'BookReaderModal.tsx',
      'BookViewerReader.tsx',
    ];
    for (const file of files) {
      const content = read(`./${file}`);
      expect(content, `${file} should not use 10px/11px text`).not.toMatch(
        /text-\[(?:10|11)px\]/,
      );
      expect(content, `${file} should expose touch targets`).toContain(
        'yp-touch-target',
      );
    }

    const editions = read('./BookEditionsStep.tsx');
    expect(editions).toContain('sm:flex-row');
    expect(editions).toContain('yp-touch-target');
  });
});
