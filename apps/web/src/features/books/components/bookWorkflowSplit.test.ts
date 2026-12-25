import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(resolve(__dirname, file), 'utf-8');
const lines = (file: string) => read(file).trimEnd().split('\n').length;

describe('book workflow component split (W14)', () => {
  it('splits catalog workbench into toolbar, cards, sections and front matter', () => {
    expect(lines('BookCatalogWorkbench.tsx')).toBeLessThan(250);
    expect(lines('CatalogSection.tsx')).toBeLessThan(450);
    expect(lines('CatalogArticleCard.tsx')).toBeLessThan(250);
    expect(lines('CatalogLineageCard.tsx')).toBeLessThan(380);
    expect(lines('CatalogToolbar.tsx')).toBeLessThan(220);

    const workbench = read('BookCatalogWorkbench.tsx');
    expect(workbench).not.toContain("from './CatalogFrontMatter'");
    expect(workbench).toContain("from './CatalogSection'");
    expect(workbench).not.toContain('const renderArticleCard');
    expect(workbench).not.toContain('const renderLineageCard');

    const section = read('CatalogSection.tsx');
    expect(section).toContain("from './CatalogArticleCard'");
    expect(section).toContain("from './CatalogLineageCard'");
    expect(section).toContain("from './CatalogSystemCard'");

    const article = read('CatalogArticleCard.tsx');
    expect(article).toContain("from './CatalogToolbar'");
    const lineage = read('CatalogLineageCard.tsx');
    expect(lineage).toContain("from './CatalogToolbar'");
  });

  it('keeps catalog step state and command hook cohesive inside BookCatalogStep', () => {
    const workspace = read('BookWorkspace.tsx');
    expect(workspace).toContain("from './BookContentChecklist'");
    expect(workspace).toContain("from './BookPublishModal'");
    expect(workspace).toContain("from './BookUnifiedReaderStage'");
    expect(workspace).not.toContain('useBookCatalogInteractions');
    expect(workspace).not.toContain("from './BookCatalogWorkbench'");
    expect(workspace).not.toContain('const handlePickLineageMember:');

    const step = read('BookCatalogStep.tsx');
    expect(step).toContain("from './BookCatalogWorkbench'");
    expect(step).toContain('BookAssetPickerPanel');
    expect(step).toContain('useBookCatalogInteractions');

    const hook = read('useBookCatalogInteractions.ts');
    expect(hook).toContain('dispatchCatalogCommand');
    expect(hook).toContain('useBookCatalogInteractions');

    const rightPanel = read('BookRightPanel.tsx');
    expect(rightPanel).not.toContain('hideTemplates');
    expect(rightPanel).not.toContain('BUILTIN_BOOK_TEMPLATES');

    // ADR-0188 / ADR-0190 unified contextual edit + live preview split workspace
    expect(lines('BookWorkspace.tsx')).toBeLessThan(900);
    expect(lines('BookStepNav.tsx')).toBeLessThan(180);
    expect(lines('BookCatalogStep.tsx')).toBeLessThan(260);
    expect(lines('BookRightPanel.tsx')).toBeLessThan(160);
  });
});
