import { describe, expect, it } from 'vitest';
import { listCanvasComponentSpecs } from '../domain/bookCanvasComponentRegistry';
import { extractFlipReaderToc } from '../domain/bookFlipReaderModel';
import { getRemoveFixedPageDialogCopy } from '../domain/bookCatalog';

describe('WorkBuddy QA issues #650 & #652 pure domain checks', () => {
  it('#650 enforces ADR-0105 copy restraint in canvas component registry placeholders', () => {
    for (const spec of listCanvasComponentSpecs()) {
      expect(spec.placeholder ?? '').not.toMatch(/^(请输入|例如：|如：)/);
    }
  });

  it('#652 uses 扉页（反面） instead of 牌记 in extractFlipReaderToc', () => {
    const mockPages = [
      { id: 'p1', pageNo: 1, type: 'cover' },
      { id: 'p2', pageNo: 2, type: 'title_page' },
      { id: 'p3', pageNo: 3, type: 'copyright' },
    ];
    const toc = extractFlipReaderToc(
      mockPages as unknown as Parameters<typeof extractFlipReaderToc>[0],
    );
    expect(toc.some((item) => item.label === '牌记')).toBe(false);
    expect(toc.some((item) => item.label === '扉页（反面）')).toBe(true);
  });

  it('#656 gates remove_fixed_page behind ConfirmDialog and explicitly names grouped cover pages', () => {
    const coverCopy = getRemoveFixedPageDialogCopy('cover');
    expect(coverCopy.title).toContain('封面');
    expect(coverCopy.description).toContain('封面（封一）');
    expect(coverCopy.description).toContain('内页（封二）');

    const titleCopy = getRemoveFixedPageDialogCopy('title_page');
    expect(titleCopy.description).toContain('扉页（正面）');
    expect(titleCopy.description).toContain('版权牌记（反面）');

    const backCopy = getRemoveFixedPageDialogCopy('back_cover');
    expect(backCopy.description).toContain('内页（封三）');
    expect(backCopy.description).toContain('封底（封四）');

    const tocCopy = getRemoveFixedPageDialogCopy('toc');
    expect(tocCopy.description).toContain('总目');
    expect(tocCopy.description).not.toContain('成组固定页');

    const dialog = readWeb('features/books/components/RemoveFixedPageDialog.tsx');
    expect(dialog).toContain('<ConfirmDialog');
    expect(dialog).toContain('getRemoveFixedPageDialogCopy');

    const workspace = readWeb('features/books/components/BookWorkspace.tsx');
    expect(workspace).toContain('pendingRemoveFixedPage');
    expect(workspace).toContain('<RemoveFixedPageDialog');

    const checklist = readWeb('features/books/components/BookContentChecklist.tsx');
    expect(checklist).toContain('pendingRemoveFixedPage');
    expect(checklist).toContain('<RemoveFixedPageDialog');
  });
});
