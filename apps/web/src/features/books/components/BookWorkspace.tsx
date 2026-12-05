import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Eye,
  History,
  Plus,
  Printer,
  Save,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { errorMessage } from '../../../lib/api';
import { useBookStore } from '../../../store/useBookStore';
import { getArticleTemplate } from '../../articles/domain/articleTemplates';
import {
  useArticleActions,
  useProjectArticlesSnapshot,
} from '../../articles/queries';
import { useProjectLineageSnapshot } from '../../lineage/queries';
import {
  compileBookEdition,
  computeCatalogPageRanges,
} from '../bookCompiler';
import { generateProofHtmlDocument } from '../bookProofHtml';
import { auditBookArticles } from '../domain/bookArticleAudit';
import {
  createCustomBookTemplate,
  loadCustomBookTemplates,
  saveCustomBookTemplates,
  type BookTemplatePreset,
} from '../domain/bookTemplates';
import { useBookActions, useBooksQuery } from '../queries';
import type {
  BookLayoutConfig,
  CatalogArticleNode,
  CatalogLineageNode,
  CatalogSectionCode,
} from '../types';
import {
  BookAssetPickerPanel,
  type AssetPickerSelectionMode,
  type AssetPickerTab,
} from './BookAssetPickerPanel';
import {
  BookCatalogWorkbench,
  SECTION_META,
} from './BookCatalogWorkbench';
import { BookEditionsStep } from './BookEditionsStep';
import { BookMetaModal } from './BookMetaModal';
import { BookPreviewModal } from './BookPreviewModal';
import { BookViewerReader } from './BookViewerReader';

export const BookWorkspace: React.FC = () => {
  const {
    projectId: activeProjectId,
    project: activeProject,
    surname: projectSurname,
    articleSeedContext,
    canWrite,
  } = useActiveProject();

  const { articlesByKey } = useProjectArticlesSnapshot(activeProjectId);
  const { addArticle } = useArticleActions(activeProjectId);
  const { lineageTree, personsByChart, graphIndexByChart } =
    useProjectLineageSnapshot(activeProjectId);

  const { data: books = [], isPending: booksLoading } =
    useBooksQuery(activeProjectId);
  const selectedBookIdByProject = useBookStore(
    (s) => s.selectedBookIdByProject,
  );
  const {
    touchBookSaved,
    updateLayoutConfig,
    toggleSectionCollapsed,
    toggleChapterCollapsed,
    addChapter,
    renameChapter,
    updateChapterMeta,
    addSystemNode,
    updateSystemNode,
    applyCatalogPreset,
    addArticleRefs,
    updateArticleRef,
    addLineageRef,
    updateLineageRef,
    moveCatalogNodeOrder,
    reorderCatalogNode,
    removeCatalogNode,
    generateEdition,
    createBook,
  } = useBookActions(activeProjectId);

  const [activeSection, setActiveSection] =
    useState<CatalogSectionCode>('preface');
  const [pickerTab, setPickerTab] = useState<AssetPickerTab>('article');
  const [selectionMode, setSelectionMode] =
    useState<AssetPickerSelectionMode | null>(null);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [editionsModalOpen, setEditionsModalOpen] = useState(false);
  const [customTemplates, setCustomTemplates] = useState<BookTemplatePreset[]>(
    () => loadCustomBookTemplates(),
  );

  const selectedBookId =
    selectedBookIdByProject[activeProjectId] || books[0]?.id || '';

  const activeBook = useMemo(
    () => books.find((b) => b.id === selectedBookId) || books[0] || null,
    [books, selectedBookId],
  );

  useEffect(() => {
    setSelectionMode(null);
  }, [activeBook?.id]);

  const catalogAuditIssues = useMemo(() => {
    if (!activeBook) return [];
    return auditBookArticles(activeProjectId, activeBook, articlesByKey);
  }, [activeProjectId, activeBook, articlesByKey]);

  // Real-time deterministic book compilation (SSOT with Preview & Export PDF)
  const liveEdition = useMemo(() => {
    if (!activeBook) return null;
    return compileBookEdition({
      projectId: activeProjectId,
      book: activeBook,
      articlesByKey,
      lineageTree,
      personsByChart,
      graphIndexByChart,
      projectSurname: projectSurname || undefined,
      generationWords: activeProject?.generationWords,
    });
  }, [
    activeProjectId,
    activeBook,
    articlesByKey,
    lineageTree,
    personsByChart,
    graphIndexByChart,
    projectSurname,
    activeProject?.generationWords,
  ]);

  const pageRanges = useMemo(() => {
    if (!activeBook || !liveEdition) return {};
    return computeCatalogPageRanges(liveEdition.pages, activeBook.sections);
  }, [activeBook, liveEdition]);

  const handleSelectSection = (section: CatalogSectionCode) => {
    setActiveSection(section);
    setPickerTab(section === 'lineage' ? 'lineage' : 'article');
    setSelectionMode(null);
  };

  const handleSave = async () => {
    if (!activeBook) return;
    try {
      await touchBookSaved(activeBook.id);
      setSavedFeedback(true);
      setTimeout(() => setSavedFeedback(false), 1800);
    } catch (err) {
      toast.error(`保存谱书失败：${errorMessage(err)}`);
    }
  };

  const handleLayoutPatch = (patch: Partial<BookLayoutConfig>) => {
    if (!activeBook) return;
    updateLayoutConfig(activeBook.id, patch);
  };

  const handleApplyTemplate = (template: BookTemplatePreset) => {
    if (!activeBook) return;
    updateLayoutConfig(activeBook.id, template.layoutPatch);
    toast.success(`已应用模板「${template.name}」`);
  };

  const handleSaveCurrentAsTemplate = (name: string) => {
    if (!activeBook) return;
    const nextItem = createCustomBookTemplate(name, activeBook.layoutConfig);
    setCustomTemplates((prev) => {
      const next = [nextItem, ...prev];
      saveCustomBookTemplates(next);
      return next;
    });
    toast.success(`已收藏模板「${nextItem.name}」，所有家族均可复用`);
  };

  const handleRenameCustomTemplate = (id: string, name: string) => {
    setCustomTemplates((prev) => {
      const next = prev.map((item) =>
        item.id === id ? { ...item, name } : item,
      );
      saveCustomBookTemplates(next);
      return next;
    });
  };

  const handleDeleteCustomTemplate = (id: string) => {
    setCustomTemplates((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveCustomBookTemplates(next);
      return next;
    });
  };

  const handlePrintPdf = () => {
    if (!activeBook || !liveEdition) return;
    const html = generateProofHtmlDocument(activeBook, liveEdition, 'print');
    const win = window.open('', '_blank', 'width=960,height=800');
    if (!win) {
      toast.error('浏览器拦截了打印窗口，请允许弹出窗口后重试');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 260);
  };

  const handleGenerateEdition = async () => {
    if (!activeBook) return;
    try {
      const created = await generateEdition(activeBook.id, {
        articlesByKey,
        lineageTree,
        personsByChart,
        graphIndexByChart,
        projectSurname: projectSurname || undefined,
        generationWords: activeProject?.generationWords,
      });
      if (created) {
        toast.success('已生成新发行版本');
      }
    } catch (err) {
      toast.error(`生成发行版本失败：${errorMessage(err)}`);
    }
  };

  const findArticleNode = (nodeId: string): CatalogArticleNode | null => {
    if (!activeBook) return null;
    const codes: CatalogSectionCode[] = ['preface', 'body', 'lineage', 'appendix'];
    for (const code of codes) {
      for (const item of activeBook.sections[code].items) {
        if (item.id === nodeId && item.nodeType === 'article') return item;
        if (item.nodeType === 'chapter') {
          const hit = item.children.find(
            (c) => c.id === nodeId && c.nodeType === 'article',
          );
          if (hit && hit.nodeType === 'article') return hit;
        }
      }
    }
    return null;
  };

  const handlePickLineageMember: React.ComponentProps<
    typeof BookAssetPickerPanel
  >['onPickLineageMember'] = ({ chartId, chartName, person, generation }) => {
    if (!activeBook) return;
    const memberName = person.displayName || '未命名族人';

    if (selectionMode?.kind === 'replace_lineage_start') {
      void updateLineageRef(activeBook.id, selectionMode.nodeId, {
        chartId,
        chartName,
        startMemberId: person.id,
        startMemberName: memberName,
      });
      setSelectionMode(null);
      toast.success(`已将起始族人更新为 [${generation}世] ${memberName}`);
      return;
    }

    if (selectionMode?.kind === 'replace_lineage_end') {
      void updateLineageRef(activeBook.id, selectionMode.nodeId, {
        endMemberId: person.id,
        endMemberName: memberName,
      });
      setSelectionMode(null);
      toast.success(`已将结束族人更新为 [${generation}世] ${memberName}`);
      return;
    }

    const targetSection: CatalogSectionCode = activeSection;
    void addLineageRef(activeBook.id, targetSection, undefined, {
      chartId,
      chartName,
      startMemberId: person.id,
      startMemberName: memberName,
      descendantScope: 'all',
      totalTitle: `${memberName}支系`,
      eyebrowTitle: `${chartName} · ${memberName}支`,
      indexConfig: { enabled: true, inToc: true, tocTitle: '族丁检索表' },
      diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
      shixiConfig: { enabled: true, inToc: true, tocTitle: '谱系表' },
    });
    toast.success(`已将「${memberName}」加入${SECTION_META[targetSection].title}`);
  };

  const handlePickArticle: React.ComponentProps<
    typeof BookAssetPickerPanel
  >['onPickArticle'] = ({ sourceArticleId, sourceTitle }) => {
    if (!activeBook) return;

    if (selectionMode?.kind === 'replace_article') {
      const targetNode = findArticleNode(selectionMode.nodeId);
      void updateArticleRef(activeBook.id, selectionMode.nodeId, {
        displayTitle: targetNode?.displayTitle || sourceTitle,
        sourceArticleId,
        sourceTitle,
      });
      setSelectionMode(null);
      toast.success(`已替换引用谱文为「${sourceTitle}」`);
      return;
    }

    const targetSection: CatalogSectionCode = activeSection;
    void addArticleRefs(activeBook.id, targetSection, undefined, [
      { sourceArticleId, sourceTitle },
    ]);
    toast.success(`已将「${sourceTitle}」加入${SECTION_META[targetSection].title}`);
  };

  const handleRemoveNode = (nodeId: string) => {
    if (!activeBook) return;
    const res = removeCatalogNode(activeBook.id, nodeId);
    if (res.blocked && res.reason) {
      toast.error(res.reason);
      return;
    }
    if (selectionMode?.nodeId === nodeId) {
      setSelectionMode(null);
    }
  };

  const handleRequestReplaceArticle = (node: CatalogArticleNode) => {
    setPickerTab('article');
    setSelectionMode({
      kind: 'replace_article',
      nodeId: node.id,
      label: `替换「${node.displayTitle}」的引用谱文`,
    });
  };

  const handleCreateArticleForPlaceholder = async (node: CatalogArticleNode) => {
    if (!activeBook) return;
    try {
      const tpl = node.templateId ? getArticleTemplate(node.templateId) : undefined;
      const contentHtml = tpl ? tpl.buildContent(articleSeedContext) : undefined;
      const createdId = await addArticle(undefined, {
        title: node.displayTitle,
        subtitle: tpl?.defaultSubtitle ?? '',
        author: activeBook.editor || (activeProject?.hallName ? `${activeProject.hallName}编委会` : '家族编委会'),
        docType: tpl?.docType ?? 'custom',
        contentHtml,
      });
      if (!createdId) {
        toast.error('新建谱文失败：未能获取新谱文 ID');
        return;
      }
      await updateArticleRef(activeBook.id, node.id, {
        displayTitle: node.displayTitle,
        sourceArticleId: createdId,
        sourceTitle: node.displayTitle,
      });
      toast.success(`已按范文模板新建「${node.displayTitle}」并自动挂载`);
    } catch (err) {
      toast.error(`新建谱文失败：${errorMessage(err)}`);
    }
  };

  const handleRequestPickLineageStart = (node: CatalogLineageNode) => {
    setPickerTab('lineage');
    setSelectionMode({
      kind: 'replace_lineage_start',
      nodeId: node.id,
      label: `重新选择「${node.totalTitle}」的起始族人`,
    });
  };

  const handleRequestPickLineageEnd = (node: CatalogLineageNode) => {
    setPickerTab('lineage');
    setSelectionMode({
      kind: 'replace_lineage_end',
      nodeId: node.id,
      label: `选择「${node.totalTitle}」的结束族人`,
    });
  };

  if (booksLoading && !activeBook) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-background text-[13px] text-muted-foreground">
        正在加载谱书工作台…
      </div>
    );
  }

  if (!activeBook || !liveEdition) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-background">
        <div className="max-w-md text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl border border-border bg-[var(--surface-subtle)] flex items-center justify-center text-primary">
            <BookOpen size={22} />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-[18px] font-bold text-foreground">
              {canWrite ? '还没有创建谱书' : '暂无可阅览谱书'}
            </h2>
            <p className="text-[13px] text-muted-foreground leading-relaxed">
              {canWrite
                ? '创建谱书后，可将谱文与谱系实时编排成册，自动生成版心页码并导出高清印刷版 PDF。'
                : '当前家族尚未编排谱书，请联系家族编辑者或所有者创建。'}
            </p>
          </div>
          {canWrite && (
            <>
          <Button onClick={() => setIsCreateModalOpen(true)} className="gap-1.5">
            <Plus size={15} /> 新建谱书
          </Button>
          <BookMetaModal
            open={isCreateModalOpen}
            mode="create"
            initialValue={{
              bookName: activeProject?.name
                ? `${activeProject.name}家谱`
                : '家族谱书',
              hallName: activeProject?.hallName || '',
            }}
            onClose={() => setIsCreateModalOpen(false)}
            onSubmit={async (values) => {
              try {
                await createBook(values);
                setIsCreateModalOpen(false);
              } catch (err) {
                toast.error(`新建谱书失败：${errorMessage(err)}`);
              }
            }}
          />
            </>
          )}
        </div>
      </div>
    );
  }

  const resolvedHall = activeBook.hallName || activeProject?.hallName || '';
  const totalPages = liveEdition.pages?.length ?? 0;

  if (!canWrite) {
    return (
      <BookViewerReader
        key={activeBook.id}
        book={activeBook}
        edition={liveEdition}
        resolvedHall={resolvedHall}
      />
    );
  }

  return (
    <div className="flex-1 h-full flex flex-col min-w-0 bg-background overflow-hidden">
      {/* Compact Editorial Top Bar */}
      <header className="h-12 px-4 border-b border-border bg-card flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-[15px] font-semibold text-foreground truncate">
            {activeBook.bookName}
          </h1>
          {activeBook.volumeNo && (
            <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
              {activeBook.volumeNo}
            </span>
          )}
          {resolvedHall && (
            <span className="text-[12px] text-muted-foreground hidden sm:inline truncate">
              {resolvedHall}
            </span>
          )}
          <span className="text-[11px] text-muted-foreground/80 tabular-nums hidden md:inline shrink-0">
            · 共 {totalPages} 页
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            size="sm"
            variant="outline"
            onClick={() => void handleSave()}
            className="h-8 px-2.5 gap-1.5 text-[12px]"
          >
            {savedFeedback ? (
              <>
                <Check size={13} className="text-emerald-600" /> 已保存
              </>
            ) : (
              <>
                <Save size={13} /> 保存
              </>
            )}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setEditionsModalOpen(true)}
            className="h-8 px-2.5 gap-1.5 text-[12px]"
          >
            <History size={13} /> 发行版本 ({activeBook.editions?.length ?? 0})
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setPreviewModalOpen(true)}
            className="h-8 px-2.5 gap-1.5 text-[12px]"
          >
            <Eye size={13} /> 预览与排版
          </Button>
          <Button
            size="sm"
            onClick={handlePrintPdf}
            className="h-8 px-3 gap-1.5 text-[12px]"
          >
            <Printer size={13} /> 导出 PDF
          </Button>
        </div>
      </header>

      {/* Main 2-Pane Editorial Body (Left BookListPanel lives in ProjectSidebar) */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Center: 4-Section Catalog Workbench */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--surface-subtle)] overflow-hidden">
          <BookCatalogWorkbench
            projectId={activeProjectId}
            book={activeBook}
            activeSection={activeSection}
            onSelectSection={handleSelectSection}
            auditIssues={catalogAuditIssues}
            pageRanges={pageRanges}
            generationWords={activeProject?.generationWords ?? []}
            graphIndexByChart={graphIndexByChart}
            onToggleSectionCollapsed={(section) =>
              void toggleSectionCollapsed(activeBook.id, section)
            }
            onToggleChapterCollapsed={(section, chapterId) =>
              void toggleChapterCollapsed(activeBook.id, section, chapterId)
            }
            onAddChapter={(section, title) => {
              void addChapter(activeBook.id, section, title).then(() =>
                toast.success('已新建编章，点击标题即可修改名称'),
              );
            }}
            onRenameChapter={(chapterId, title) =>
              void renameChapter(activeBook.id, chapterId, title)
            }
            onUpdateChapterMeta={(chapterId, updates) =>
              void updateChapterMeta(activeBook.id, chapterId, updates)
            }
            onAddSystemNode={(section, kind) => {
              void addSystemNode(activeBook.id, section, undefined, kind).then(() =>
                toast.success('已插入活数据块'),
              );
            }}
            onUpdateSystemNode={(nodeId, updates) =>
              void updateSystemNode(activeBook.id, nodeId, updates)
            }
            onApplyPreset={(presetId) => {
              void applyCatalogPreset(activeBook.id, presetId).then(() =>
                toast.success('已套用宗谱标准目录骨架'),
              );
            }}
            onCreateArticleForPlaceholder={(node) =>
              void handleCreateArticleForPlaceholder(node)
            }
            onUpdateArticleRef={(nodeId, updates) =>
              void updateArticleRef(activeBook.id, nodeId, updates)
            }
            onRequestReplaceArticle={handleRequestReplaceArticle}
            onReorderNode={(sourceNodeId, targetSectionCode, targetChapterId, targetIndex) =>
              void reorderCatalogNode(
                activeBook.id,
                sourceNodeId,
                targetSectionCode,
                targetChapterId,
                targetIndex,
              )
            }
            onUpdateLineageRef={(nodeId, updates) =>
              void updateLineageRef(activeBook.id, nodeId, updates)
            }
            onRequestPickLineageStart={handleRequestPickLineageStart}
            onRequestPickLineageEnd={handleRequestPickLineageEnd}
            onMoveNode={(section, parentChapterId, nodeId, direction) =>
              void moveCatalogNodeOrder(
                activeBook.id,
                section,
                parentChapterId,
                nodeId,
                direction,
              )
            }
            onRemoveNode={handleRemoveNode}
          />
        </main>

        {/* Right: Dual-Tab Material Picker */}
        <BookAssetPickerPanel
          projectId={activeProjectId}
          book={activeBook}
          activeSection={activeSection}
          activeSectionLabel={SECTION_META[activeSection].title}
          activeTab={pickerTab}
          onTabChange={setPickerTab}
          selectionMode={selectionMode}
          onCancelSelectionMode={() => setSelectionMode(null)}
          lineageTree={lineageTree}
          personsByChart={personsByChart}
          graphIndexByChart={graphIndexByChart}
          articlesByKey={articlesByKey}
          onPickLineageMember={handlePickLineageMember}
          onPickArticle={handlePickArticle}
        />
      </div>

      {/* Full-Screen Preview & Layout Modal */}
      <BookPreviewModal
        open={previewModalOpen}
        book={activeBook}
        edition={liveEdition}
        resolvedHall={resolvedHall}
        customTemplates={customTemplates}
        onClose={() => setPreviewModalOpen(false)}
        onLayoutPatch={handleLayoutPatch}
        onApplyTemplate={handleApplyTemplate}
        onSaveCurrentAsTemplate={handleSaveCurrentAsTemplate}
        onRenameCustomTemplate={handleRenameCustomTemplate}
        onDeleteCustomTemplate={handleDeleteCustomTemplate}
        onOpenEditions={() => setEditionsModalOpen(true)}
        onPrintPdf={handlePrintPdf}
      />

      {/* Editions Archive & Generation Modal */}
      {editionsModalOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="发行版本管理"
        >
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-xs"
            onClick={() => setEditionsModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-4xl max-h-[85vh] rounded-xl border border-border bg-background shadow-xl flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between shrink-0">
              <h2 className="text-[15px] font-semibold text-foreground">
                发行版本与谱例归档
              </h2>
              <button
                type="button"
                onClick={() => setEditionsModalOpen(false)}
                aria-label="关闭弹窗"
                className="w-7 h-7 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto">
              <BookEditionsStep
                book={activeBook}
                onGenerateNewEdition={handleGenerateEdition}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
