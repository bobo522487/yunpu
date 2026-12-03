import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  History,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Printer,
  Save,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { errorMessage } from '../../../lib/api';
import { useBookStore } from '../../../store/useBookStore';
import { useProjectArticlesSnapshot } from '../../articles/queries';
import { useProjectLineageSnapshot } from '../../lineage/queries';
import {
  compileBookEdition,
  generateProofHtmlDocument,
} from '../bookCompiler';
import {
  formatBanxinPageNumber,
  formatBanxinText,
  formatPageNumberLabel,
  toChineseNumeral,
} from '../bookFormat';
import { auditBookArticles } from '../domain/bookArticleAudit';
import {
  createCustomBookTemplate,
  loadCustomBookTemplates,
  saveCustomBookTemplates,
  type BookTemplatePreset,
} from '../domain/bookTemplates';
import { useBookActions, useBooksQuery } from '../queries';
import type { BookLayoutConfig, CompiledPage } from '../types';
import { BookCatalogStep } from './BookCatalogStep';
import { BookEditionsStep } from './BookEditionsStep';
import { BookMetaModal } from './BookMetaModal';
import { BookRightPanel } from './BookRightPanel';

type BookViewMode = 'edit' | 'preview';

export const BookWorkspace: React.FC = () => {
  const {
    projectId: activeProjectId,
    project: activeProject,
    surname: projectSurname,
  } = useActiveProject();

  const { articlesByKey } = useProjectArticlesSnapshot(activeProjectId);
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
    generateEdition,
    createBook,
  } = useBookActions(activeProjectId);

  const [viewMode, setViewMode] = useState<BookViewMode>('edit');
  const [catalogOpen, setCatalogOpen] = useState(true);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [zoomPct, setZoomPct] = useState(100);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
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

  const catalogAuditIssues = useMemo(() => {
    if (!activeBook) return [];
    return auditBookArticles(activeProjectId, activeBook, articlesByKey);
  }, [activeProjectId, activeBook, articlesByKey]);

  // Real-time deterministic book compilation (SSOT with final PDF)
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
    });
  }, [
    activeProjectId,
    activeBook,
    articlesByKey,
    lineageTree,
    personsByChart,
    graphIndexByChart,
    projectSurname,
  ]);

  const pages = liveEdition?.pages ?? [];
  const safePageIndex = Math.min(
    Math.max(0, activePageIndex),
    Math.max(0, pages.length - 1),
  );
  const currentPage: CompiledPage | null = pages[safePageIndex] ?? null;

  useEffect(() => {
    setActivePageIndex(0);
  }, [activeBook?.id]);

  // Print-identical HTML document used both in Preview iframe and Export PDF
  const proofHtml = useMemo(() => {
    if (!activeBook || !liveEdition || viewMode !== 'preview') return '';
    return generateProofHtmlDocument(activeBook, liveEdition, 'proof');
  }, [activeBook, liveEdition, viewMode]);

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
      });
      if (created) {
        toast.success('已生成新发行版本');
      }
    } catch (err) {
      toast.error(`生成发行版本失败：${errorMessage(err)}`);
    }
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
              还没有创建谱书
            </h2>
            <p className="text-[13px] text-muted-foreground leading-relaxed">
              创建谱书后，可将谱文与谱系实时编排成册，自动生成版心页码并导出高清印刷版 PDF。
            </p>
          </div>
          <Button onClick={() => setIsCreateModalOpen(true)} className="gap-1.5">
            <Plus size={15} /> 新增谱书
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
                toast.error(`新增谱书失败：${errorMessage(err)}`);
              }
            }}
          />
        </div>
      </div>
    );
  }

  const layout = activeBook.layoutConfig;
  const isThread = layout.bindingStyle === 'thread';
  const resolvedBookTitle = activeBook.headerName || activeBook.bookName;
  const resolvedVolume = activeBook.volumeNo || '卷一';
  const resolvedHall = activeBook.hallName || activeProject?.hallName || '';
  const currentBanxinText = formatBanxinText({
    bookName: resolvedBookTitle,
    volumeNo: resolvedVolume,
    pageNo: currentPage?.pageNo ?? 1,
    hallName: resolvedHall,
    showHeaderName: layout.showHeaderName,
    showHallName: layout.showHallName,
    pageNumberStyle: layout.pageNumberStyle,
  });
  const currentPageCode =
    layout.pageNumberStyle === 'arabic'
      ? String(currentPage?.pageNo ?? 1).padStart(3, '0')
      : formatBanxinPageNumber(currentPage?.pageNo ?? 1);

  const fontCss =
    layout.fontFamily === 'kai'
      ? "'Kaiti SC', 'STKaiti', 'KaiTi', serif"
      : layout.fontFamily === 'fangsong'
        ? "'FangSong', 'STFangsong', serif"
        : layout.fontFamily === 'hei'
          ? "'PingFang SC', 'Microsoft YaHei', sans-serif"
          : "'Noto Serif SC', 'Songti SC', 'SimSun', serif";

  return (
    <div className="flex-1 h-full flex flex-col min-w-0 bg-background overflow-hidden">
      {/* Unified Top Workbench Toolbar */}
      <div className="min-h-[48px] px-3 py-1.5 border-b border-border bg-card flex flex-wrap items-center justify-between gap-2 shrink-0">
        {/* Left: Catalog Toggle + Quick Layout Controls */}
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <button
            type="button"
            onClick={() => setCatalogOpen((v) => !v)}
            title={catalogOpen ? '收起卷目目录' : '展开卷目目录'}
            className="h-7 px-2 rounded-md border border-border bg-background hover:bg-muted text-[12px] font-medium text-foreground flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            {catalogOpen ? <PanelLeftClose size={13} /> : <PanelLeftOpen size={13} />}
            <span>{catalogOpen ? '收起目录' : '卷目目录'}</span>
          </button>

          <div className="h-4 w-px bg-border mx-0.5 hidden sm:block" />

          <FormSelect
            size="sm"
            value={layout.bindingStyle}
            onValueChange={(v) =>
              handleLayoutPatch({ bindingStyle: v as BookLayoutConfig['bindingStyle'] })
            }
            className="w-[96px] bg-background font-medium"
            options={[
              { value: 'thread', label: '古籍线装' },
              { value: 'hardcover', label: '现代精装' },
            ]}
          />
          <FormSelect
            size="sm"
            value={layout.lineageStyle}
            onValueChange={(v) =>
              handleLayoutPatch({ lineageStyle: v as BookLayoutConfig['lineageStyle'] })
            }
            className="w-[92px] bg-background font-medium"
            options={[
              { value: 'euler', label: '欧式世系' },
              { value: 'su', label: '苏式世系' },
              { value: 'modern_double', label: '现代双栏' },
            ]}
          />
          <FormSelect
            size="sm"
            value={layout.fontFamily}
            onValueChange={(v) =>
              handleLayoutPatch({ fontFamily: v as BookLayoutConfig['fontFamily'] })
            }
            className="w-[76px] bg-background font-medium"
            options={[
              { value: 'song', label: '宋体' },
              { value: 'kai', label: '楷体' },
              { value: 'fangsong', label: '仿宋' },
              { value: 'hei', label: '黑体' },
            ]}
          />
          <FormSelect
            size="sm"
            value={layout.fishtailStyle}
            onValueChange={(v) =>
              handleLayoutPatch({ fishtailStyle: v as BookLayoutConfig['fishtailStyle'] })
            }
            className="w-[82px] bg-background font-medium"
            options={[
              { value: 'black', label: '黑鱼尾' },
              { value: 'white', label: '白鱼尾' },
              { value: 'double', label: '双鱼尾' },
              { value: 'none', label: '无鱼尾' },
            ]}
          />
          <FormSelect
            size="sm"
            value={layout.pageNumberStyle}
            onValueChange={(v) =>
              handleLayoutPatch({
                pageNumberStyle: v as BookLayoutConfig['pageNumberStyle'],
              })
            }
            className="w-[92px] bg-background font-medium"
            options={[
              { value: 'chinese', label: '汉字〇〇一' },
              { value: 'arabic', label: '阿拉伯数字' },
            ]}
          />
        </div>

        {/* Center: Edit / Print-Identical Preview Toggle */}
        <div className="flex items-center rounded-lg border border-border bg-[var(--surface-subtle)] p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('edit')}
            aria-pressed={viewMode === 'edit'}
            className={`h-7 px-3 rounded-md text-[12px] font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
              viewMode === 'edit'
                ? 'bg-background text-primary shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Pencil size={12} />
            <span>编辑</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('preview')}
            aria-pressed={viewMode === 'preview'}
            className={`h-7 px-3 rounded-md text-[12px] font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
              viewMode === 'preview'
                ? 'bg-background text-primary shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Eye size={12} />
            <span>预览</span>
          </button>
        </div>

        {/* Right: Save, Editions Drawer, Print PDF */}
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            size="sm"
            variant="outline"
            onClick={() => void handleSave()}
            className="h-7 px-2.5 gap-1 text-[12px]"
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
            className="h-7 px-2.5 gap-1 text-[12px]"
          >
            <History size={13} /> 发行版本 ({activeBook.editions?.length ?? 0})
          </Button>
          <Button
            size="sm"
            onClick={handlePrintPdf}
            className="h-7 px-3 gap-1 text-[12px]"
          >
            <Printer size={13} /> 导出 PDF
          </Button>
        </div>
      </div>

      {/* Main 3-Column Unified Workbench Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left: Collapsible Catalog Rail / Panel */}
        {!catalogOpen ? (
          <button
            type="button"
            onClick={() => setCatalogOpen(true)}
            title="展开卷目目录"
            className="w-8 shrink-0 border-r border-border bg-card hover:bg-muted/60 flex items-center justify-center text-[11px] font-medium text-muted-foreground hover:text-primary transition-colors cursor-pointer select-none"
            style={{ writingMode: 'vertical-rl', letterSpacing: '0.25em' }}
          >
            卷目目录
          </button>
        ) : (
          <div className="w-[300px] xl:w-[320px] shrink-0 border-r border-border bg-background overflow-y-auto">
            <BookCatalogStep
              book={activeBook}
              auditIssues={catalogAuditIssues}
            />
          </div>
        )}

        {/* Center: Live Paginated Book Canvas OR Print-Identical PDF Proof */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--surface-subtle)] overflow-hidden">
          {viewMode === 'preview' ? (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="h-8 px-4 border-b border-border bg-background/80 flex items-center justify-between text-[11px] text-muted-foreground shrink-0">
                <span>印刷同源预览（与导出 PDF 谱书完全一致）</span>
                <span className="font-medium text-foreground/80">
                  版心示例：{currentBanxinText}
                </span>
              </div>
              <iframe
                title="印刷预览（与谱书 PDF 同源）"
                srcDoc={proofHtml}
                className="flex-1 w-full border-0 bg-[#f3f1ec]"
              />
            </div>
          ) : (
            <>
              {/* Live Single-Page Interactive Desk */}
              <div className="flex-1 min-h-0 relative overflow-auto p-6 flex items-start justify-center">
                {/* Floating Prev Page Button */}
                <button
                  type="button"
                  disabled={safePageIndex <= 0}
                  onClick={() => setActivePageIndex((i) => Math.max(0, i - 1))}
                  title="上一页"
                  aria-label="上一页"
                  className="sticky top-1/2 -translate-y-1/2 left-2 mr-4 w-10 h-10 rounded-full border border-border bg-card shadow-sm hover:border-primary hover:text-primary disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer shrink-0 z-10"
                >
                  <ChevronLeft size={18} />
                </button>

                {/* Live Compiled Page Sheet */}
                {currentPage && (
                  <div
                    style={{
                      width: `${Math.round((560 * zoomPct) / 100)}px`,
                      fontFamily: fontCss,
                    }}
                    className="shrink-0 transition-[width] duration-150"
                  >
                    <article
                      style={zoomPct !== 100 ? { zoom: zoomPct / 100 } : undefined}
                      className="w-[560px] min-h-[790px] bg-[#fffdf8] dark:bg-card text-[#1f1a14] dark:text-foreground border border-[#cfc8ba] dark:border-border shadow-[0_8px_30px_-8px_rgba(0,0,0,0.12)] p-7 flex flex-col box-border"
                    >
                      {currentPage.type === 'cover' ? (
                        <div className="flex-1 border-[3px] border-double border-[#2b2118] dark:border-foreground/60 p-10 flex flex-col items-center justify-between text-center">
                          <div className="text-[13px] tracking-[0.35em] text-[#6b5c4d] dark:text-muted-foreground">
                            {resolvedHall || '家族正谱'} · {resolvedVolume}
                          </div>
                          <h1
                            className="text-[34px] font-bold tracking-[0.28em] py-10"
                            style={{
                              writingMode: isThread ? 'vertical-rl' : 'horizontal-tb',
                            }}
                          >
                            {activeBook.bookName}
                          </h1>
                          <div className="text-[13px] tracking-[0.15em] text-[#4b3f35] dark:text-muted-foreground">
                            {activeBook.editor || '家族编委会'} 编修
                            {activeBook.compilationDate
                              ? ` · ${activeBook.compilationDate}`
                              : ''}
                          </div>
                        </div>
                      ) : isThread ? (
                        <div
                          className={`flex-1 flex ${
                            layout.borderStyle === 'double'
                              ? 'border-y-[4px] border-r-[4px] border-l border-double border-[#111827] dark:border-foreground/70'
                              : layout.borderStyle === 'single'
                                ? 'border border-[#111827] dark:border-foreground/70'
                                : ''
                          }`}
                        >
                          {/* Left-Side Traditional Double-Black-Frame Fishtail Banxin (ADR-0059) */}
                          <aside
                            aria-label="古籍版心"
                            title={currentBanxinText}
                            className="w-11 border-r border-[#111827] dark:border-foreground/60 flex flex-col items-stretch justify-between bg-white dark:bg-card shrink-0"
                          >
                            <div className="bg-[#111827] dark:bg-foreground px-1 py-3 min-h-[155px] flex items-center justify-center">
                              <div
                                className="w-full h-full min-h-[115px] bg-white dark:bg-card flex items-center justify-center py-2.5"
                                style={{
                                  clipPath:
                                    'polygon(50% 0%, 100% 10%, 100% 90%, 50% 100%, 0% 90%, 0% 10%)',
                                }}
                              >
                                <span
                                  className="text-[15px] font-bold tracking-[0.2em] text-[#111827] dark:text-foreground leading-none"
                                  style={{ writingMode: 'vertical-rl', textOrientation: 'upright' }}
                                >
                                  {layout.showHeaderName ? resolvedBookTitle : ''}
                                </span>
                              </div>
                            </div>
                            <div className="flex-1 flex flex-col items-center justify-between py-3.5 px-1">
                              <div className="flex flex-col items-center gap-2.5">
                                <span
                                  className="text-[14px] font-bold tracking-[0.18em] text-[#111827] dark:text-foreground"
                                  style={{ writingMode: 'vertical-rl', textOrientation: 'upright' }}
                                >
                                  {layout.showHeaderName ? resolvedVolume : ''}
                                </span>
                                {(currentPage.title || currentPage.eyebrowTitle) && (
                                  <span
                                    className="text-[10px] tracking-[0.15em] text-[#4b5563] dark:text-muted-foreground max-h-[120px] overflow-hidden"
                                    style={{ writingMode: 'vertical-rl', textOrientation: 'upright' }}
                                  >
                                    {currentPage.title || currentPage.eyebrowTitle}
                                  </span>
                                )}
                              </div>
                              <span
                                className="text-[11px] tracking-[0.15em] text-[#111827] dark:text-foreground"
                                style={{ writingMode: 'vertical-rl', textOrientation: 'upright' }}
                              >
                                {currentPageCode}
                              </span>
                            </div>
                            <div className="bg-[#111827] dark:bg-foreground px-1 py-3 min-h-[125px] flex items-center justify-center">
                              <div
                                className="w-full h-full min-h-[92px] bg-white dark:bg-card flex items-center justify-center py-2"
                                style={{
                                  clipPath:
                                    'polygon(50% 0%, 100% 10%, 100% 90%, 50% 100%, 0% 90%, 0% 10%)',
                                }}
                              >
                                <span
                                  className="text-[15px] font-bold tracking-[0.2em] text-[#111827] dark:text-foreground leading-none"
                                  style={{ writingMode: 'vertical-rl', textOrientation: 'upright' }}
                                >
                                  {layout.showHallName ? resolvedHall : ''}
                                </span>
                              </div>
                            </div>
                          </aside>
                          <div className="flex-1 p-6 min-w-0">
                            <BookLivePageBody
                              page={currentPage}
                              pageNumberStyle={layout.pageNumberStyle}
                            />
                          </div>
                        </div>
                      ) : (
                        <div
                          className={`flex-1 flex flex-col p-6 ${
                            layout.borderStyle === 'double'
                              ? 'border-[3px] border-double border-[#2b2118] dark:border-foreground/60'
                              : layout.borderStyle === 'single'
                                ? 'border border-[#2b2118] dark:border-foreground/60'
                                : ''
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] text-[#6b5c4d] dark:text-muted-foreground border-b border-current/30 pb-2 mb-4">
                            <span>
                              {layout.showHeaderName
                                ? `${resolvedBookTitle} ${resolvedVolume}`
                                : ''}
                            </span>
                            <span>{currentPage.eyebrowTitle}</span>
                            <span>{layout.showHallName ? resolvedHall : ''}</span>
                          </div>
                          <div className="flex-1">
                            <BookLivePageBody
                              page={currentPage}
                              pageNumberStyle={layout.pageNumberStyle}
                            />
                          </div>
                          <div className="text-center text-[11px] text-[#6b5c4d] dark:text-muted-foreground pt-3 mt-3 border-t border-current/15">
                            {formatPageNumberLabel(
                              currentPage.pageNo,
                              layout.pageNumberStyle,
                            )}
                          </div>
                        </div>
                      )}


                    </article>
                  </div>
                )}

                {/* Floating Next Page Button */}
                <button
                  type="button"
                  disabled={safePageIndex >= pages.length - 1}
                  onClick={() =>
                    setActivePageIndex((i) => Math.min(pages.length - 1, i + 1))
                  }
                  title="下一页"
                  aria-label="下一页"
                  className="sticky top-1/2 -translate-y-1/2 right-2 ml-4 w-10 h-10 rounded-full border border-border bg-card shadow-sm hover:border-primary hover:text-primary disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer shrink-0 z-10"
                >
                  <ChevronRight size={18} />
                </button>
              </div>

              {/* Zongyuan-style Bottom Canvas Zoom & Page Status Bar */}
              <div className="h-9 px-4 border-t border-border bg-background flex items-center justify-between gap-3 text-[12px] text-muted-foreground shrink-0 select-none">
                <span className="tabular-nums">
                  第 {safePageIndex + 1} / {pages.length} 页 · 版心：{currentBanxinText}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px]">缩放</span>
                  <input
                    type="range"
                    min={60}
                    max={140}
                    step={5}
                    value={zoomPct}
                    onChange={(e) => setZoomPct(Number(e.target.value))}
                    className="w-24 h-1.5 accent-primary cursor-pointer"
                  />
                  <span className="w-10 text-center tabular-nums font-medium text-foreground">
                    {zoomPct}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoomPct(100)}
                    className="px-2 py-0.5 rounded border border-border hover:border-primary hover:text-primary text-[11px] cursor-pointer"
                  >
                    重置
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomPct(90)}
                    className="px-2 py-0.5 rounded border border-border hover:border-primary hover:text-primary text-[11px] cursor-pointer"
                  >
                    适应宽度
                  </button>
                </div>
              </div>
            </>
          )}
        </main>

        {/* Right: Zongyuan-style 2-Tab Panel (Pages | Templates) */}
        <BookRightPanel
          bookName={resolvedBookTitle}
          volumeNo={resolvedVolume}
          hallName={resolvedHall}
          layoutConfig={layout}
          pages={pages}
          activePageIndex={safePageIndex}
          customTemplates={customTemplates}
          onSelectPage={(idx) => {
            setActivePageIndex(idx);
            if (viewMode === 'preview') setViewMode('edit');
          }}
          onApplyTemplate={handleApplyTemplate}
          onSaveCurrentAsTemplate={handleSaveCurrentAsTemplate}
          onRenameCustomTemplate={handleRenameCustomTemplate}
          onDeleteCustomTemplate={handleDeleteCustomTemplate}
        />
      </div>

      {/* Editions Archive & Generation Modal */}
      {editionsModalOpen && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center p-4"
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

const BookLivePageBody: React.FC<{
  page: CompiledPage;
  pageNumberStyle: 'chinese' | 'arabic';
}> = ({ page, pageNumberStyle }) => {
  if (page.type === 'toc') {
    const entries = page.tocEntries || [];
    return (
      <div>
        <h2 className="text-[18px] font-bold border-b border-current/40 pb-2 mb-4">
          谱书总目
        </h2>
        {entries.length === 0 ? (
          <p className="text-[13px] opacity-60">
            在左侧卷目目录中添加谱文或谱系后，此处自动生成页码总目。
          </p>
        ) : (
          <div className="space-y-1.5 text-[13px]">
            {entries.map((t, i) => (
              <div
                key={i}
                style={{ paddingLeft: t.level === 2 ? '18px' : '0' }}
                className="flex items-center justify-between py-1 border-b border-dashed border-current/20"
              >
                <span className="truncate">{t.title}</span>
                <span className="tabular-nums shrink-0 ml-3">
                  {formatPageNumberLabel(t.pageNo, pageNumberStyle)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (page.type === 'article') {
    return (
      <div>
        <h2 className="text-[18px] font-bold mb-3">{page.title || ''}</h2>
        <div
          className="text-[13px] leading-[1.9] space-y-2 [&_p]:indent-6"
          dangerouslySetInnerHTML={{ __html: page.contentHtml || '' }}
        />
      </div>
    );
  }

  if (page.type === 'lineage_index') {
    const rows = page.indexRows || [];
    return (
      <div>
        <h2 className="text-[17px] font-bold mb-3">
          {page.title || '族丁检索表'}
        </h2>
        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-current/50">
              <th className="text-left py-1.5">世次</th>
              <th className="text-left py-1.5">谱名</th>
              <th className="text-left py-1.5">父讳</th>
              <th className="text-right py-1.5">页码</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-current/15">
                <td className="py-1">第{toChineseNumeral(r.generation)}世</td>
                <td className="py-1 font-semibold">{r.name}</td>
                <td className="py-1">{r.fatherName}</td>
                <td className="py-1 text-right tabular-nums">P.{r.pageRef}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (page.type === 'lineage_tree') {
    const items = page.treePersons || [];
    return (
      <div>
        <h2 className="text-[17px] font-bold mb-3">{page.title || '吊线图'}</h2>
        <div className="space-y-1 text-[12px]">
          {items.map((tp, i) => (
            <div
              key={i}
              style={{ marginLeft: `${Math.max(0, (tp.generation - 1) * 14)}px` }}
            >
              <span className="text-[#8c2d25] dark:text-primary">
                [{toChineseNumeral(tp.generation)}世]
              </span>{' '}
              <strong>{tp.name}</strong> {tp.rank ? `(${tp.rank})` : ''}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (page.type === 'lineage_table') {
    const items = page.lineageEntries || [];
    return (
      <div>
        <h2 className="text-[17px] font-bold mb-3">{page.title || '谱系表'}</h2>
        <div className="space-y-2.5">
          {items.map((e) => (
            <div
              key={e.id}
              className="pb-2 border-b border-dashed border-current/20"
            >
              <div className="font-bold text-[13px]">
                [第{toChineseNumeral(e.generation)}世] {e.name}{' '}
                {e.fatherName ? `（${e.fatherName}之子）` : ''}
              </div>
              <div className="text-[12px] opacity-80 mt-0.5 leading-relaxed">
                {e.summaryText}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return null;
};
