import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/ui/modal', () => ({
  ModalShell: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? React.createElement('div', { 'data-mock-modal': 'true' }, children) : null,
  ModalHeader: ({ title }: { title: string }) =>
    React.createElement('header', null, title),
  ModalBody: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', null, children),
  ModalFooter: ({ children }: { children: React.ReactNode }) =>
    React.createElement('footer', null, children),
}));
import { createEmptyBookSections, DEFAULT_FAMILY_LAYOUT } from '@yunpu/shared';
import {
  BookBasicInfoModal,
  suggestNextVolumeNo,
} from './BookBasicInfoModal';

describe('家族与谱书统一交互模型（ADR-0172）', () => {
  it('suggestNextVolumeNo 按已有册数依次建议卷号', () => {
    expect(suggestNextVolumeNo(0)).toBe('卷一');
    expect(suggestNextVolumeNo(0, '首卷')).toBe('首卷');
    expect(suggestNextVolumeNo(1)).toBe('卷二');
    expect(suggestNextVolumeNo(9)).toBe('卷十');
    expect(suggestNextVolumeNo(10)).toBe('卷11');
  });

  it('BookBasicInfoModal 新建模式渲染轻量表单、年份在修次之前、4 选 1 谱例与折叠更多信息', () => {
    const html = renderToStaticMarkup(
      React.createElement(BookBasicInfoModal, {
        open: true,
        mode: 'create',
        familyName: '桐梓毛台陈氏',
        familyHallName: '颍川堂',
        familyLayout: DEFAULT_FAMILY_LAYOUT,
        existingBookCount: 1,
        onClose: () => {},
        onSubmit: () => {},
      }),
    );

    expect(html).toContain('新建谱书');
    expect(html).toContain('谱名');
    expect(html).toContain('卷号');
    expect(html).toContain('卷名');
    expect(html).toContain('年份');
    expect(html).toContain('修次');
    expect(html).toContain('编者');
    expect(html.indexOf('book-basic-cover-year')).toBeLessThan(
      html.indexOf('book-basic-edition-round'),
    );
    expect(html).not.toContain('跟随家族默认');
    expect(html).not.toContain('初始谱例');
    expect(html).toContain('更多卷册信息');
    expect(html).toContain('创建');
  });

  it('BookBasicInfoModal 编辑模式隐藏初始谱例选择，保留轻量基本信息编辑', () => {
    const html = renderToStaticMarkup(
      React.createElement(BookBasicInfoModal, {
        open: true,
        mode: 'edit',
        book: {
          id: 'b1',
          bookName: '桐梓毛台陈氏宗谱',
          headerName: '桐梓毛台陈氏宗谱',
          hallName: '颍川堂',
          volumeNo: '卷一',
          editor: '陈氏编委会',
          compilationDate: '2026年',
          sections: createEmptyBookSections(),
          publishingMeta: {},
          startPageNo: 1,
          layoutConfig: {
            ...DEFAULT_FAMILY_LAYOUT,
            publishingMeta: {},
          },
          updatedAt: '',
        },
        onClose: () => {},
        onSubmit: () => {},
      }),
    );

    expect(html).toContain('编辑谱书信息');
    expect(html).not.toContain('初始谱例');
    expect(html).toContain('保存');
  });

  it('路由结构采用平级 books.index.tsx + books.$bookId.settings.tsx，彻底消除父路由遮蔽 Bug', () => {
    const routesDir = resolve(
      __dirname,
      '../../../routes/_authenticated/projects/$projectId',
    );
    expect(existsSync(resolve(routesDir, 'books.index.tsx'))).toBe(true);
    expect(existsSync(resolve(routesDir, 'books.$bookId.settings.tsx'))).toBe(true);
    expect(existsSync(resolve(routesDir, 'books.tsx'))).toBe(false);
    expect(existsSync(resolve(routesDir, 'books.new.tsx'))).toBe(false);
  });

  it('家族与谱书双侧保持 2×2 对称：轻量弹窗管新增/信息 + 右上角设置按钮进入独立设置页', () => {
    const assetModalSrc = readFileSync(
      resolve(__dirname, '../../dashboard/components/AssetEditorModal.tsx'),
      'utf-8',
    );
    expect(assetModalSrc).not.toContain('WIZARD_STEPS');
    expect(assetModalSrc).not.toContain('下一步：选体例');

    const dashboardSrc = readFileSync(
      resolve(__dirname, '../../dashboard/pages/DashboardPage.tsx'),
      'utf-8',
    );
    expect(dashboardSrc).toContain("else if (subPath === '/info')");
    expect(dashboardSrc).toContain('openEditModal(project)');
    expect(dashboardSrc).toContain("search: { section: 'settings' }");

    const bookListSrc = readFileSync(
      resolve(__dirname, './BookListPanel.tsx'),
      'utf-8',
    );
    expect(bookListSrc).not.toContain('book-card-info-btn');
    expect(bookListSrc).toContain('book-card-settings-btn');
    expect(bookListSrc).toContain("mode: 'edit', target: 'global'");
    expect(bookListSrc).not.toContain('/books/new');

    const workspaceSrc =
      readFileSync(resolve(__dirname, './BookWorkspace.tsx'), 'utf-8') +
      '\n' +
      readFileSync(resolve(__dirname, './BookFocusedCanvasStage.tsx'), 'utf-8') +
      '\n' +
      readFileSync(resolve(__dirname, './BookContentChecklist.tsx'), 'utf-8');
    expect(workspaceSrc).toContain('<BookWorkspaceTopBar');
    expect(workspaceSrc).toContain('hideTopBar');
    expect(workspaceSrc).toContain('hideGlobalActions');
    expect(workspaceSrc).toContain('book-contextual-edit-pane');
    expect(workspaceSrc).toContain('book-live-preview-pane');
    expect(workspaceSrc).toContain('defaultSpreadMode={false}');
    expect(workspaceSrc).toContain('book-global-settings-btn');
    expect(workspaceSrc).toContain('book-checklist-footer');
    expect(workspaceSrc).toContain('book-publish-open-btn');
    expect(workspaceSrc).not.toContain('选择封面');
    expect(workspaceSrc).not.toContain('设置版式');
    expect(workspaceSrc).not.toContain('book-settings-shortcut');
    expect(workspaceSrc).not.toContain('外观与排版');
    expect(workspaceSrc).not.toContain('/books/new');

    const settingsRouteSrc = readFileSync(
      resolve(
        __dirname,
        '../../../routes/_authenticated/projects/$projectId/books.$bookId.settings.tsx',
      ),
      'utf-8',
    );
    expect(settingsRouteSrc).toContain('redirect(');
    expect(settingsRouteSrc).toContain("mode: 'edit', target: 'global'");

    const bookSettingsSrc = readFileSync(
      resolve(__dirname, './BookSettingsPage.tsx'),
      'utf-8',
    );
    const workbenchSrc = readFileSync(
      resolve(__dirname, '../workbench/BookStyleWorkbench.tsx'),
      'utf-8',
    );
    expect(bookSettingsSrc).toContain('contextSection?: BookContextualSettingsSection');
    expect(bookSettingsSrc).not.toContain('book-settings-edit-info-btn');
    const editPaneSrc = readFileSync(
      resolve(__dirname, './BookContextualEditPane.tsx'),
      'utf-8',
    );
    expect(editPaneSrc).toContain('book-context-family-style-readonly');
    expect(editPaneSrc).toContain('book-context-family-style-inline-pane');
    expect(editPaneSrc).toContain('BookInlineFamilyLayoutInspector');
    expect(editPaneSrc).not.toContain('book-context-goto-family-style-btn');
    expect(editPaneSrc).not.toContain('book-context-goto-family-settings-btn');
    const inlineInspectorSrc = readFileSync(
      resolve(__dirname, './BookInlineFamilyLayoutInspector.tsx'),
      'utf-8',
    );
    expect(inlineInspectorSrc).toContain('switchFamilyPresetInstant');
    expect(inlineInspectorSrc).toContain('patchFamilyPresetOptionInstant');
    expect(inlineInspectorSrc).toContain('updateFamilyLayoutConfig');
    expect(inlineInspectorSrc).toContain('BookLayoutSettingsPanel');
    expect(inlineInspectorSrc).toContain("mode === 'global'");
    expect(inlineInspectorSrc).toContain("mode === 'toc'");
    expect(inlineInspectorSrc).toContain("mode === 'index'");
    expect(inlineInspectorSrc).toContain("mode === 'lineage_tree'");
    expect(inlineInspectorSrc).toContain("mode === 'lineage_table'");
    expect(inlineInspectorSrc).not.toContain('book-inline-layout-tab-preset');
    expect(workbenchSrc).toContain("e.key !== 'ArrowLeft' && e.key !== 'ArrowRight'");
  });
});

describe('ADR-0173 foolproof book UX & progressive disclosure', () => {
  it('defaults BookBasicInfoModal create mode to empty book container with optional auto-assemble (ADR-0204)', () => {
    const modal = readFileSync(resolve(__dirname, './BookBasicInfoModal.tsx'), 'utf-8');
    expect(modal).toContain('book-basic-auto-assemble-checkbox');
    expect(modal).toContain('useState(false)');
    expect(modal).toContain('autoAssemble');
  });

  it('structures BookSettingsPage as thin adapter over BookStyleWorkbench with clean field-driven picker', () => {
    const settings = readFileSync(resolve(__dirname, './BookSettingsPage.tsx'), 'utf-8');
    const workbench = readFileSync(
      resolve(__dirname, '../workbench/BookStyleWorkbench.tsx'),
      'utf-8',
    );
    const picker = readFileSync(
      resolve(__dirname, './BookBindingAndStylePicker.tsx'),
      'utf-8',
    );
    expect(settings).toContain('BookStyleWorkbench');
    expect(workbench).toContain('FamilySettingsOutline');
    expect(workbench).toContain('resolveBindingChangePatch');
    expect(settings).toContain('contextSection?: BookContextualSettingsSection');
    expect(settings).toContain('onPreviewFocus');
    expect(settings).not.toContain('book-settings-mode-toggle');
    expect(settings).not.toContain('book-settings-edit-info-btn');
    expect(settings).not.toContain('精简模式');
    expect(settings).not.toContain('详细模式');
    expect(settings).not.toContain('修改即时生效');
    expect(settings).not.toContain('book-settings-advanced-toggle');
    expect(settings).not.toContain('book-settings-quick-themes');
    expect(settings).not.toContain('book-settings-quick-controls');
    expect(picker).toContain('settings-binding-style-selector');
    expect(picker).toContain('装订方式');
    expect(picker).toContain('装订尺寸');
    expect(picker).not.toContain('默认古籍线装，点选封面即生效');
    expect(picker).not.toContain('仅切换内页世系与正文体例');
  });

  it('structures BookPublishModal as 制作谱书 center with 制作新草稿, 制作并发布, and expanded edition list', () => {
    const publishModal = readFileSync(resolve(__dirname, './BookPublishModal.tsx'), 'utf-8');
    const checklist = readFileSync(resolve(__dirname, './BookContentChecklist.tsx'), 'utf-8');
    expect(publishModal).toContain('制作与导出 · 《');
    expect(publishModal).toContain('book-create-draft-btn');
    expect(publishModal).toContain('制作新草稿');
    expect(publishModal).toContain('book-one-click-publish-btn');
    expect(publishModal).toContain('制作并发布');
    expect(publishModal).toContain('embeddedInBuildModal');
    expect(publishModal).toContain('BookEditionsStep');
    expect(checklist).toContain('制作谱书');
    expect(checklist).not.toContain('下载 PDF');
  });
});

describe('ADR-0176 preview jump fix & front/back binding pages checklist', () => {
  it('guards targetPageSeq jumps in BookUnifiedReaderStage so manual page flips never snap back', () => {
    const readerSrc = readFileSync(
      resolve(__dirname, './BookUnifiedReaderStage.tsx'),
      'utf-8',
    );
    expect(readerSrc).toContain('lastHandledTargetSeqRef');
    expect(readerSrc).toContain('jumpToPageIndexRef');
    expect(readerSrc).toContain('onActivePagesChange?: (activePages1Based: number[]) => void');
    expect(readerSrc).toContain('onActivePagesChangeRef');
    // Ensure the jump effect depends only on [targetPageNumber, targetPageSeq], NOT jumpToPageIndex
    expect(readerSrc).not.toContain('[targetPageNumber, targetPageSeq, jumpToPageIndex]');
  });

  it('displays 6 fixed front/back binding pages in BookContentChecklist with 封面/封底 labels, chapter & DnD sorting, and fixed move_node', () => {
    const checklistSrc = readFileSync(
      resolve(__dirname, './BookContentChecklist.tsx'),
      'utf-8',
    );
    const blueprintSrc = readFileSync(
      resolve(__dirname, '../domain/bookStructureBlueprint.ts'),
      'utf-8',
    );
    const volumeSrc = readFileSync(
      resolve(__dirname, './BookContentChecklistVolume.tsx'),
      'utf-8',
    );
    expect(checklistSrc).toContain('book-checklist-front-matter');
    expect(checklistSrc).toContain('book-checklist-title-page');
    expect(checklistSrc).toContain('book-checklist-toc');
    expect(checklistSrc).toContain('book-checklist-back-matter');
    expect(blueprintSrc).toContain('封面（封一）');
    expect(blueprintSrc).toContain('内页（封二）');
    expect(blueprintSrc).toContain('扉页（正面）');
    expect(blueprintSrc).toContain('扉页（反面）');
    expect(blueprintSrc).toContain('内页（封三）');
    expect(blueprintSrc).toContain('封底（封四）');
    expect(checklistSrc).not.toContain('封面与扉页');
    expect(checklistSrc).not.toContain('第{item.physicalPage}页');
    expect(checklistSrc).not.toContain('改样式');
    expect(checklistSrc).toContain('DndContext');
    expect(checklistSrc).toContain('resolveCatalogDropCommand');
    expect(checklistSrc).toContain('physicalPageRanges');
    expect(checklistSrc).toContain('activePreviewPages');
    // Volume checklist supports adding/renaming chapters and passes volumeId + parentChapterId to move_node
    expect(volumeSrc).toContain("type: 'add_chapter'");
    expect(volumeSrc).toContain("type: 'rename_chapter'");
    expect(volumeSrc).toContain('volumeId: volume.id');
    expect(volumeSrc).toContain('parentChapterId');
  });

  it('maps sourceNodeId to 1-based physical page indices and syncs activePreviewPages in BookWorkspace', () => {
    const workspaceSrc = readFileSync(
      resolve(__dirname, './BookWorkspace.tsx'),
      'utf-8',
    );
    expect(workspaceSrc).toContain('physicalPageRanges');
    expect(workspaceSrc).toContain('activePreviewPages');
    expect(workspaceSrc).toContain('onActivePagesChange={handleActivePagesChange}');
  });

  it('enforces strict single-item highlight and follows moved nodes in BookContentChecklist', () => {
    const checklistSrc = readFileSync(
      resolve(__dirname, './BookContentChecklist.tsx'),
      'utf-8',
    );
    const volumeSrc = readFileSync(
      resolve(__dirname, './BookContentChecklistVolume.tsx'),
      'utf-8',
    );
    expect(checklistSrc).toContain('resolveSingleActiveChecklistKey');
    expect(checklistSrc).toContain('resolveFollowLeafNodeId');
    expect(checklistSrc).toContain('pendingFollowRef');
    expect(checklistSrc).toContain('activeItemKey={activeItemKey}');
    expect(volumeSrc).toContain('activeItemKey === `node:${node.id}`');
    expect(volumeSrc).toContain("aria-current={isActivePage ? 'true' : undefined}");
    expect(volumeSrc).not.toContain('activePreviewPages.some');
  });

  it('keeps TOC and index left-rail entries accessible when hidden and preserves right-rail target on recompile', () => {
    const checklistSrc = readFileSync(
      resolve(__dirname, './BookContentChecklist.tsx'),
      'utf-8',
    );
    const workspaceSrc = readFileSync(
      resolve(__dirname, './BookWorkspace.tsx'),
      'utf-8',
    );
    // 目录与索引左栏入口不得仅在 tocBindingInfo / indexBindingInfo 存在时才渲染，避免关闭后彻底丢失设置入口
    expect(checklistSrc).not.toContain('{tocBindingInfo && (');
    expect(checklistSrc).not.toContain('{indexBindingInfo && (');
    expect(checklistSrc).toContain('tocBindingInfo?.startPhysicalPage ?? 0');
    expect(checklistSrc).toContain('indexBindingInfo?.startPhysicalPage ?? 0');
    expect(checklistSrc).toContain("selectedTargetKey === 'binding:toc' && !tocBindingInfo");
    // ADR-0204：单页聚焦画布下 handleActivePagesChange 仅同步页码状态，不反向覆盖 selectedTarget
    expect(workspaceSrc).toContain('BookFocusedCanvasStage');
    expect(workspaceSrc).toContain('setActivePreviewPages(pages1Based)');
    // 左侧目录行去除「（自动生成）」后缀，右栏目录样式区在无目录时常驻置灰而非隐藏
    expect(checklistSrc).not.toContain('目录（自动生成）');
    const inlineInspectorSrc = readFileSync(
      resolve(__dirname, './BookInlineFamilyLayoutInspector.tsx'),
      'utf-8',
    );
    expect(inlineInspectorSrc).toContain('data-testid="inline-toc-style-section"');
    expect(inlineInspectorSrc).not.toContain('{currentShowToc && (');
  });
});
