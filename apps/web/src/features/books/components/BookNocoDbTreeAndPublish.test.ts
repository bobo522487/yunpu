import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(resolve(__dirname, file), 'utf-8');

describe('ADR-0200 NocoDB book app tree, multi-level folders, and Launch/Share/Publish flow', () => {
  it('consolidates BookListPanel into a multi-level Book -> Folder -> Page tree host with blue draft dot', () => {
    const bookList = read('./BookListPanel.tsx');
    expect(bookList).toContain('book-app-tree-sidebar');
    expect(bookList).toContain('book-tree-pages-slot');
    expect(bookList).toContain('book-draft-dot-');
    expect(bookList).toContain('新建文件夹（章节）');
    expect(bookList).toContain('取消发布（小程序下线）');
    expect(bookList).toContain('useBookSidebarSlotStore');
  });

  it('supports collapsible multi-level folders in BookContentChecklist and BookContentChecklistVolume', () => {
    const checklist = read('./BookContentChecklist.tsx');
    const volume = read('./BookContentChecklistVolume.tsx');
    expect(checklist).toContain("variant = 'standalone'");
    expect(checklist).toContain("variant === 'sidebar-tree'");
    expect(volume).toContain('collapsedChapters');
    expect(volume).toContain('toggleChapterCollapse');
    expect(volume).toContain('FolderOpen');
    expect(volume).toContain('triggerAddFolderSeq');
  });

  it('decouples top bar into Launch (预览), Share (分享), Publish (发布), and floating canvas HUD', () => {
    const topBar = read('./BookWorkspaceTopBar.tsx');
    const workspace = read('./BookWorkspace.tsx');
    const floatingBar = read('./BookCanvasFloatingBar.tsx');
    const sharePopover = read('./BookSharePopover.tsx');
    const publishPopover = read('./BookPublishPopover.tsx');
    const launchOverlay = read('./BookLaunchPreviewOverlay.tsx');

    expect(topBar).toContain('book-launch-preview-btn');
    expect(topBar).toContain('shareSlot');
    expect(topBar).toContain('publishSlot');
    expect(topBar).not.toContain('book-topbar-switcher');

    expect(workspace).toContain('createPortal');
    expect(workspace).toContain('BookFocusedCanvasStage');
    expect(read('./BookFocusedCanvasStage.tsx')).toContain('BookCanvasFloatingBar');
    expect(workspace).toContain('BookLaunchPreviewOverlay');
    expect(workspace).toContain('BookSharePopover');
    expect(workspace).toContain('BookPublishPopover');

    expect(floatingBar).toContain('book-canvas-floating-bar');
    expect(sharePopover).toContain('book-share-popover');
    expect(sharePopover).toContain('微信扫码阅读');
    expect(publishPopover).toContain('book-publish-popover');
    expect(publishPopover).toContain('小程序可见');
    expect(launchOverlay).toContain('book-launch-preview-overlay');
    expect(launchOverlay).toContain('返回编辑');
  });

  it('maintains typography floor (>=12px), touch targets, and GLOSSARY terminology across new components', () => {
    const files = [
      'BookListPanel.tsx',
      'BookWorkspaceTopBar.tsx',
      'BookCanvasFloatingBar.tsx',
      'BookSharePopover.tsx',
      'BookPublishPopover.tsx',
      'BookLaunchPreviewOverlay.tsx',
    ];
    for (const file of files) {
      const src = read(`./${file}`);
      expect(src, `${file} should not use 10px/11px text`).not.toMatch(
        /text-\[(?:10|11)px\]/,
      );
      expect(src, `${file} should expose touch targets`).toContain(
        'yp-touch-target',
      );
      expect(src, `${file} should not use banned term 谱系`).not.toContain('谱系');
      expect(src, `${file} should not use banned term 族员`).not.toContain('族员');
    }
  });
});
