import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { listCanvasComponentSpecs } from '../domain/bookCanvasComponentRegistry';
import { extractFlipReaderToc } from '../domain/bookFlipReaderModel';

const webSrc = resolve(__dirname, '../../..');
const readWeb = (relPath: string) => readFileSync(resolve(webSrc, relPath), 'utf-8');

describe('WorkBuddy QA issues #644-#653 regression guardrails', () => {
  it('#644 keeps BookContextualEditPane children mounted while activeDrill is open so auto-save queue is not torn down', () => {
    const src = readWeb('features/books/components/BookContextualEditPane.tsx');
    expect(src).toMatch(
      /activeDrill\s*\?\s*'hidden'\s*:\s*'flex-1 min-h-0 flex flex-col overflow-hidden'/,
    );
    expect(src).toContain('overflow-x-hidden');
  });

  it('#645 forwards meta.sections in updateBookMeta so undo/redo persists catalog changes', () => {
    const src = readWeb('features/books/queries.ts');
    expect(src).toContain(
      '...(meta.sections !== undefined ? { sections: meta.sections } : {})',
    );
  });

  it('#646 disables already in-book articles in AddArticleModal so they cannot be re-added', () => {
    const src = readWeb('features/books/components/AddArticleModal.tsx');
    expect(src).toContain('if (referencedIds.has(art.sourceArticleId)) return;');
    expect(src).toContain('disabled={inBook}');
    expect(src).toContain('!referencedIds.has(a.sourceArticleId)');
  });

  it('#647 explicitly resets mode to edit when exiting launch preview', () => {
    const src = readWeb('features/books/hooks/useBookWorkspaceState.ts');
    expect(src).toMatch(/handleExitLaunchPreview[\s\S]*?mode:\s*'edit'/);
  });

  it('#648 preserves flex-column height for preview thumbnails and front-matter covers', () => {
    const sidebarSrc = readWeb('features/books/components/BookUnifiedReaderSidebar.tsx');
    const coverSrc = readWeb('features/books/components/FrontMatterCoverViews.tsx');
    expect(sidebarSrc).toContain(
      'className="pointer-events-none select-none flex flex-col overflow-hidden text-[#1c1917]"',
    );
    expect(coverSrc.match(/data-front-matter-type=/g)?.length).toBeGreaterThanOrEqual(4);
    expect(coverSrc.match(/h-full w-full flex-1/g)?.length).toBeGreaterThanOrEqual(4);
  });

  it('#649 avoids w-full overriding w-[64px] on the opacity pill in BookComponentCommonPropertySections', () => {
    const src = readWeb('features/books/components/BookComponentCommonPropertySections.tsx');
    expect(src).toContain('FIGMA_PILL_SURFACE_CLASS');
    expect(src).toContain('flex w-[64px] shrink-0 items-center px-2 ${FIGMA_PILL_SURFACE_CLASS}');
  });

  it('#650 enforces ADR-0105 UI copy restraint across books modals, panels, and component registry', () => {
    for (const spec of listCanvasComponentSpecs()) {
      expect(spec.placeholder ?? '').not.toMatch(/^(请输入|例如：|如：)/);
    }

    const editPane = readWeb('features/books/components/BookContextualEditPane.tsx');
    expect(editPane).toContain('编辑正文');
    expect(editPane).toContain('移出本册');
    expect(editPane).not.toContain('去谱文库编辑正文');
    expect(editPane).not.toContain('移出本书');

    const basicInfo = readWeb('features/books/components/BookBasicInfoModal.tsx');
    expect(basicInfo).not.toContain('placeholder="如：');

    const layoutPanel = readWeb('features/books/components/BookLayoutSettingsPanel.tsx');
    expect(layoutPanel).not.toContain('placeholder="如：卷一"');

    const focusedCanvas = readWeb('features/books/domain/bookFocusedCanvas.ts');
    expect(focusedCanvas).toContain('暂无目录项');
    expect(focusedCanvas).not.toContain('暂无已勾选的目录项');
  });

  it('#651 localizes command menu and sidebar trigger consistently in Chinese', () => {
    const cmdMenu = readWeb('components/command-menu.tsx');
    expect(cmdMenu).toContain("placeholder='搜索命令…'");
    expect(cmdMenu).toContain('<CommandEmpty>无匹配结果</CommandEmpty>');
    expect(cmdMenu).toContain("heading='外观主题'");
    expect(cmdMenu).not.toContain('Type a command');
    expect(cmdMenu).not.toContain('No results found');

    const sidebar = readWeb('components/layout/project-sidebar.tsx');
    expect(sidebar).toContain("aria-label='命令面板'");
    expect(sidebar).not.toContain("aria-label='快速搜索'");

    const dialog = readWeb('components/ui/dialog.tsx');
    expect(dialog).toContain("<span className='sr-only'>关闭</span>");
  });

  it('#652 unifies naming across outline, sidebar tree, chapter menu, publish modal, and zoom tooltip', () => {
    const treeModelSrc = readWeb('features/books/domain/bookSidebarTreeModel.ts');
    expect(treeModelSrc).toContain("name: '检索表'");
    expect(treeModelSrc).not.toContain("name: '名录索引'");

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

    const topBar = readWeb('features/books/components/BookWorkspaceTopBar.tsx');
    expect(topBar).toContain('title="制作与导出"');
    expect(topBar).toContain('aria-label="制作与导出"');

    const overlay = readWeb('features/books/components/BookLaunchPreviewOverlay.tsx');
    expect(overlay).toContain(
      "toolbarState.fitMode === 'page' ? '切换适宽' : '切换适页'",
    );

    const sidebarTree = readWeb('features/books/components/BookSidebarTree.tsx');
    expect(sidebarTree).toContain('renameLabel="重命名章节"');
    expect(sidebarTree).toContain('deleteLabel="移除章节"');
  });

  it('#653 preserves last canvas target when opening global settings so canvas does not jump to cover', () => {
    const workspace = readWeb('features/books/components/BookWorkspace.tsx');
    expect(workspace).toContain('lastCanvasTarget');
    expect(workspace).toMatch(
      /selectedTarget\.kind === 'global' && lastCanvasTarget\s*\?\s*lastCanvasTarget\s*:\s*selectedTarget/,
    );
  });
});
