import React, { useEffect, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { BookOpen, Eye, FilePlus, FileText, GitFork, PanelRightOpen, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useArticleStore } from '../../../store/useArticleStore';
import { ArticleConflictDialog } from '../../articles/components/ArticleConflictDialog';
import { WordArticleEditor } from '../../articles/components/WordArticleEditor';
import { useArticleActions } from '../../articles/queries';
import type { ArticleDocument } from '../../articles/types';
import { PAPER_SIZE_SHORT_LABELS } from '../bookFormat';
import { type BookCatalogCommand } from '../domain/bookCatalog';
import { resolvePageBanxinSide } from '../domain/bookFlipReaderModel';
import {
  resolveBookLayoutOptions,
  resolveBookStylePreset,
} from '../domain/bookLayoutPresets';
import {
  findCatalogNode,
  resolveArticleFromStorageMap,
  resolveLineageNodeOutputState,
  resolveTargetBreadcrumb,
  type BookWorkspaceTarget,
} from '../domain/bookWorkspaceSelection';
import type {
  BookLayoutConfig,
  BookRecord,
  CatalogChapterNode,
  CatalogLineageNode,
  CompiledPage,
  LineageSubTableConfig,
} from '../types';
import { BookSettingsPage } from './BookSettingsPage';

export interface BookContextualEditPaneProps {
  projectId: string;
  familyName: string;
  hallName: string;
  book: BookRecord;
  books: readonly BookRecord[];
  layout: BookLayoutConfig;
  compiledPages?: readonly CompiledPage[];
  target: BookWorkspaceTarget;
  articlesByKey: Record<string, ArticleDocument>;
  canWrite: boolean;
  canEditFamilyLayout?: boolean;
  dispatchCatalogCommand: (
    bookId: string,
    command: BookCatalogCommand,
  ) => { blockedReason?: string };
  onSelectTarget: (target: BookWorkspaceTarget, physicalPage?: number) => void;
  onSwitchToPreview: () => void;
  isPreviewOpen?: boolean;
  onExpandPreview?: () => void;
  onRequestAddArticle: (volumeId: string, chapter?: CatalogChapterNode) => void;
}

const ContextHeader: React.FC<{
  section: string;
  title: string;
  scopeBadge?: string;
  trailing?: React.ReactNode;
}> = ({ section, title, scopeBadge, trailing }) => (
  <div className="px-5 py-3 border-b border-border/70 bg-card/60 flex items-center justify-between gap-3 shrink-0">
    <div className="flex items-center gap-2 min-w-0">
      <span className="text-[12px] text-muted-foreground shrink-0">
        {section}
      </span>
      <span className="text-[12px] text-muted-foreground/60 shrink-0">/</span>
      <h2 className="text-[14px] font-semibold text-foreground truncate">
        {title}
      </h2>
      {scopeBadge && (
        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary shrink-0">
          {scopeBadge}
        </span>
      )}
    </div>
    {trailing}
  </div>
);

const InlineLineageNodeSettings: React.FC<{
  projectId: string;
  node: CatalogLineageNode;
  layout: BookLayoutConfig;
  disabled: boolean;
  onSave: (
    updates: Pick<
      CatalogLineageNode,
      'indexConfig' | 'diaoxianConfig' | 'shixiConfig'
    >,
  ) => void;
  onEnsureLayoutFlags?: (patch: {
    showDiaoxian?: boolean;
    showShixi?: boolean;
  }) => void;
}> = ({
  projectId,
  node,
  layout,
  disabled,
  onSave,
  onEnsureLayoutFlags,
}) => {
  const [diaoxianCfg, setDiaoxianCfg] = useState<LineageSubTableConfig>(() => ({
    ...node.diaoxianConfig,
  }));
  const [shixiCfg, setShixiCfg] = useState<LineageSubTableConfig>(() => ({
    ...node.shixiConfig,
  }));

  useEffect(() => {
    setDiaoxianCfg({ ...node.diaoxianConfig });
    setShixiCfg({ ...node.shixiConfig });
  }, [node.id, node.diaoxianConfig, node.shixiConfig]);

  const outputState = resolveLineageNodeOutputState(
    { diaoxianConfig: diaoxianCfg, shixiConfig: shixiCfg },
    layout,
  );

  const commit = (
    nextDiaoxian: LineageSubTableConfig,
    nextShixi: LineageSubTableConfig,
  ) => {
    onSave({
      indexConfig: { ...node.indexConfig, inToc: true, tocTitle: '检索表' },
      diaoxianConfig: { ...nextDiaoxian, inToc: true, tocTitle: '世系图' },
      shixiConfig: { ...nextShixi, inToc: true, tocTitle: '世系表' },
    });
  };

  return (
    <div
      data-testid="book-context-lineage-node-panel"
      className="flex-1 h-full overflow-y-auto bg-background"
    >
      <div className="max-w-2xl mx-auto px-5 sm:px-7 py-5 space-y-5">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-[12px] font-medium text-muted-foreground">
              支系输出范围
            </span>
            <Link
              to="/projects/$projectId/lineage"
              params={{ projectId }}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline"
            >
              <GitFork size={12} />
              <span>编辑族谱</span>
            </Link>
          </div>
          <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
            {(
              [
                {
                  id: 'diaoxian',
                  label: '世系图',
                  checked: outputState.effectiveDiaoxianEnabled,
                  rowDisabled: disabled || !outputState.styleHasChart,
                  hint: !outputState.styleHasChart ? '当前体例不含世系图' : null,
                  onToggle: (checked: boolean) => {
                    const next = { ...diaoxianCfg, enabled: checked };
                    setDiaoxianCfg(next);
                    if (checked && outputState.needsEnableLayoutDiaoxian) {
                      onEnsureLayoutFlags?.({ showDiaoxian: true });
                    }
                    commit(next, shixiCfg);
                  },
                },
                {
                  id: 'shixi',
                  label: '世系表',
                  checked: outputState.effectiveShixiEnabled,
                  rowDisabled: disabled,
                  hint: null,
                  onToggle: (checked: boolean) => {
                    const next = { ...shixiCfg, enabled: checked };
                    setShixiCfg(next);
                    if (checked && outputState.needsEnableLayoutShixi) {
                      onEnsureLayoutFlags?.({ showShixi: true });
                    }
                    commit(diaoxianCfg, next);
                  },
                },
              ] as const
            ).map((row) => (
              <div key={row.id} className="px-4 py-3 space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor={`inline-lin-${row.id}`}
                    className={`text-[13px] font-medium text-foreground ${
                      row.rowDisabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                    }`}
                  >
                    生成{row.label}
                  </label>
                  <Switch
                    id={`inline-lin-${row.id}`}
                    disabled={row.rowDisabled}
                    checked={row.checked}
                    onCheckedChange={row.onToggle}
                  />
                </div>
                {row.hint && (
                  <p className="text-[12px] text-muted-foreground">{row.hint}</p>
                )}
              </div>
            ))}
          </div>
        </div>

        {(node.startMemberName || node.chartName) && (
          <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
            {node.chartName && (
              <div className="min-h-[42px] px-4 py-2 flex items-center justify-between gap-3 text-[13px]">
                <span className="text-muted-foreground">来源世系</span>
                <span className="text-foreground font-medium truncate">
                  {node.chartName}
                </span>
              </div>
            )}
            {node.startMemberName && (
              <div className="min-h-[42px] px-4 py-2 flex items-center justify-between gap-3 text-[13px]">
                <span className="text-muted-foreground">起始族人</span>
                <span className="text-foreground">
                  {node.startMemberName}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const InlineChapterPanel: React.FC<{
  chapter: CatalogChapterNode;
  disabled: boolean;
  onRename: (title: string) => void;
  onAddArticle: () => void;
  onOpenArticle: (nodeId: string, articleId: string) => void;
  onRemoveNode: (nodeId: string) => void;
}> = ({
  chapter,
  disabled,
  onRename,
  onAddArticle,
  onOpenArticle,
  onRemoveNode,
}) => {
  const [title, setTitle] = useState(chapter.title);

  useEffect(() => {
    setTitle(chapter.title);
  }, [chapter.id, chapter.title]);

  const commitTitle = () => {
    const trimmed = title.trim();
    if (trimmed && trimmed !== chapter.title) {
      onRename(trimmed);
    } else {
      setTitle(chapter.title);
    }
  };

  return (
    <div
      data-testid="book-context-chapter-panel"
      className="flex-1 h-full overflow-y-auto bg-background"
    >
      <div className="max-w-2xl mx-auto px-5 sm:px-7 py-5 space-y-5">
        <div className="rounded-xl border border-border/70 bg-card px-4 py-3 flex items-center gap-3">
          <label
            htmlFor="book-context-chapter-title"
            className="w-16 shrink-0 text-[13px] text-foreground"
          >
            章节名称
          </label>
          <Input
            id="book-context-chapter-title"
            disabled={disabled}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitTitle();
              }
            }}
            className="h-8 text-[13px]"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-[12px] font-medium text-muted-foreground">
              章内篇目（{chapter.children.length}）
            </span>
            {!disabled && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onAddArticle}
                className="h-7 px-2.5 text-[12px] gap-1"
              >
                <FilePlus size={12} />
                <span>添加谱文</span>
              </Button>
            )}
          </div>
          <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
            {chapter.children.length === 0 ? (
              <div className="px-4 py-8 text-center text-[12px] text-muted-foreground">
                暂无篇目
              </div>
            ) : (
              chapter.children.map((child) => (
                <div
                  key={child.id}
                  className="px-3.5 py-2 flex items-center justify-between gap-2 hover:bg-muted/35 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (child.nodeType === 'article') {
                        onOpenArticle(child.id, child.sourceArticleId);
                      }
                    }}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                  >
                    <FileText size={13} className="text-primary shrink-0" />
                    <span className="truncate text-[13px] text-foreground">
                      {child.nodeType === 'article'
                        ? child.displayTitle || child.sourceTitle || '未命名谱文'
                        : child.nodeType === 'lineage'
                          ? child.totalTitle || child.eyebrowTitle || child.chartName || '世系'
                          : child.displayTitle || '条目'}
                    </span>
                  </button>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => onRemoveNode(child.id)}
                      aria-label="移出章节"
                      className="h-7 w-7 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer shrink-0"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * 谱书工作台右侧「编辑」态上下文面板（ADR-0188）：
 * - 谱文：100% 宽度嵌入 WordArticleEditor 直接写回家族谱文单一真相源；
 * - 设置类节点：复用 BookSettingsPage(contextSection=...) 共享零双轨表单；
 * - 支系主行 / 章节 / 空白衬页：原地轻量管理。
 */
export const BookContextualEditPane: React.FC<BookContextualEditPaneProps> = ({
  projectId,
  familyName,
  hallName,
  book,
  books,
  layout,
  compiledPages = [],
  target,
  articlesByKey,
  canWrite,
  canEditFamilyLayout = false,
  dispatchCatalogCommand,
  onSelectTarget,
  onSwitchToPreview,
  isPreviewOpen = true,
  onExpandPreview,
  onRequestAddArticle,
}) => {
  const articleConflict = useArticleStore((s) => s.articleConflict);
  const { updateArticleContent, chooseArticleConflictResolution } =
    useArticleActions(projectId);

  const breadcrumb = useMemo(
    () => resolveTargetBreadcrumb(target, book, articlesByKey),
    [target, book, articlesByKey],
  );

  const switchableBooks = useMemo(
    () =>
      books.map((b) => ({
        id: b.id,
        bookName: b.bookName,
        paperSizeLabel:
          PAPER_SIZE_SHORT_LABELS[b.layoutConfig.paperSize] ??
          b.layoutConfig.paperSize,
      })),
    [books],
  );

  const renderExpandPreviewButton = (variant: 'header' | 'toolbar') =>
    !isPreviewOpen && onExpandPreview ? (
      <button
        type="button"
        data-testid="book-preview-expand-btn"
        onClick={onExpandPreview}
        title="展开预览"
        aria-label="展开预览"
        className={`yp-touch-target hidden lg:inline-flex items-center gap-1 border border-border/80 bg-background text-[12px] font-medium text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          variant === 'toolbar'
            ? 'h-8 px-2.5 rounded-lg'
            : 'h-7 px-2 rounded-md'
        }`}
      >
        <PanelRightOpen size={13} aria-hidden />
        <span>展开预览</span>
      </button>
    ) : null;
  const expandPreviewButton = renderExpandPreviewButton('header');

  if (target.kind === 'article') {
    const articleDoc = resolveArticleFromStorageMap(
      projectId,
      target.articleId,
      articlesByKey,
    );
    const firstCompiledIdx = compiledPages.findIndex(
      (p) => p.type === 'article' && p.sourceNodeId === target.nodeId,
    );
    const firstCompiledPage =
      firstCompiledIdx >= 0 ? compiledPages[firstCompiledIdx] : undefined;
    const startPageNo =
      firstCompiledPage && firstCompiledPage.pageNo > 0
        ? firstCompiledPage.pageNo
        : 1;
    const initialBanxinSide =
      firstCompiledIdx >= 0
        ? resolvePageBanxinSide(
            firstCompiledIdx,
            compiledPages.length,
            resolveBookLayoutOptions(layout).openDirection,
            compiledPages,
          )
        : undefined;
    if (!articleDoc) {
      return (
        <div
          data-testid="book-context-article-missing"
          className="flex-1 h-full flex flex-col min-w-0 bg-background"
        >
          <ContextHeader
            section={breadcrumb.section}
            title={breadcrumb.title}
            trailing={expandPreviewButton}
          />
          <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center">
            <p className="text-[13px] text-muted-foreground">
              原谱文已不存在
            </p>
            {canWrite && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  dispatchCatalogCommand(book.id, {
                    type: 'remove_node',
                    nodeId: target.nodeId,
                  });
                  onSelectTarget({ kind: 'global' });
                }}
              >
                移出引用
              </Button>
            )}
          </div>
        </div>
      );
    }

    const articleExpandPreviewButton = renderExpandPreviewButton('toolbar');

    return (
      <div
        data-testid="book-context-article-editor"
        className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-background"
      >
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <WordArticleEditor
            key={articleDoc.id}
            article={articleDoc}
            familyName={familyName}
            bookName={book.headerName || book.bookName}
            volumeNo={book.volumeNo}
            hallName={book.hallName || hallName}
            bookLayout={layout}
            activeBook={book}
            projectBooks={books}
            activeBookId={book.id}
            switchableBooks={switchableBooks}
            defaultFitMode="page-width"
            startPageNo={startPageNo}
            initialBanxinSide={initialBanxinSide}
            toolbarTrailingSlot={articleExpandPreviewButton}
            readOnly={!canWrite}
            onUpdateArticle={
              canWrite
                ? (updates) => updateArticleContent(articleDoc.id, updates)
                : undefined
            }
          />
        </div>
        {articleConflict ? (
          <ArticleConflictDialog
            open
            local={articleConflict.local}
            server={articleConflict.server}
            onChoose={chooseArticleConflictResolution}
          />
        ) : null}
      </div>
    );
  }

  if (target.kind === 'blank_spacer') {
    return (
      <div className="flex-1 h-full flex flex-col min-w-0 bg-background">
        <ContextHeader
          section={breadcrumb.section}
          title={breadcrumb.title}
          trailing={expandPreviewButton}
        />
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center">
          <div className="w-10 h-10 rounded-xl border border-border bg-[var(--surface-subtle)] flex items-center justify-center text-muted-foreground">
            <BookOpen size={18} />
          </div>
          <p className="text-[13px] text-muted-foreground">
            自动补白页，无需设置
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onExpandPreview ?? onSwitchToPreview}
            className="gap-1.5"
          >
            <Eye size={13} />
            <span>查看预览</span>
          </Button>
        </div>
      </div>
    );
  }

  if (target.kind === 'lineage_node') {
    const found = findCatalogNode(book, target.nodeId);
    const foundNode = found?.leaf?.nodeType === 'lineage' ? found.leaf : null;

    return (
      <div className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-background">
        <ContextHeader
          section={breadcrumb.section}
          title={breadcrumb.title}
          trailing={expandPreviewButton}
        />
        {foundNode ? (
          <InlineLineageNodeSettings
            projectId={projectId}
            node={foundNode}
            layout={layout}
            disabled={!canWrite}
            onSave={(updates) =>
              dispatchCatalogCommand(book.id, {
                type: 'update_lineage_ref',
                nodeId: foundNode.id,
                updates,
              })
            }
          />
        ) : (
          <div className="flex-1 flex items-center justify-center text-[13px] text-muted-foreground">
            未找到该支系条目
          </div>
        )}
      </div>
    );
  }

  if (target.kind === 'chapter') {
    const chapter = findCatalogNode(book, target.chapterId)?.chapter ?? null;
    return (
      <div className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-background">
        <ContextHeader
          section={breadcrumb.section}
          title={breadcrumb.title}
          trailing={expandPreviewButton}
        />
        {chapter ? (
          <InlineChapterPanel
            chapter={chapter}
            disabled={!canWrite}
            onRename={(nextTitle) =>
              dispatchCatalogCommand(book.id, {
                type: 'rename_chapter',
                chapterId: chapter.id,
                title: nextTitle,
              })
            }
            onAddArticle={() => onRequestAddArticle(target.volumeId, chapter)}
            onOpenArticle={(nodeId, articleId) =>
              onSelectTarget({ kind: 'article', nodeId, articleId })
            }
            onRemoveNode={(nodeId) =>
              dispatchCatalogCommand(book.id, { type: 'remove_node', nodeId })
            }
          />
        ) : (
          <div className="flex-1 flex items-center justify-center text-[13px] text-muted-foreground">
            未找到该章节
          </div>
        )}
      </div>
    );
  }

  const contextSection =
    target.kind === 'front_matter' ? target.pageKey : target.kind;

  // ADR-0194：内页体例与生成参数收归家族设置；封一/封二/扉页/封三/封底归还单册独立维护
  const isFamilyStyleOnlySection =
    target.kind === 'toc' ||
    target.kind === 'index' ||
    target.kind === 'lineage_tree' ||
    target.kind === 'lineage_table';

  if (isFamilyStyleOnlySection) {
    const activePreset = resolveBookStylePreset(layout);
    const generationFocus =
      target.kind === 'toc' ? 'general' : target.kind;
    return (
      <div
        data-testid="book-context-family-style-readonly"
        className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-background"
      >
        <ContextHeader
          section={breadcrumb.section}
          title={breadcrumb.title}
          scopeBadge={breadcrumb.scopeBadge}
          trailing={expandPreviewButton}
        />
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center">
          <div className="w-10 h-10 rounded-xl border border-border bg-[var(--surface-subtle)] flex items-center justify-center text-primary">
            <BookOpen size={18} />
          </div>
          <p className="text-[13px] font-medium text-foreground">
            家族体例：{activePreset.name}
          </p>
          {canEditFamilyLayout && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link
                to="/projects/$projectId/settings"
                params={{ projectId }}
                search={{ section: 'style', preset: activePreset.id }}
                data-testid="book-context-goto-family-style-btn"
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-[12px] font-medium text-foreground hover:border-primary/40 hover:text-primary transition-colors"
              >
                体例设置
              </Link>
              <Link
                to="/projects/$projectId/settings"
                params={{ projectId }}
                search={{ section: 'settings', focus: generationFocus }}
                data-testid="book-context-goto-family-settings-btn"
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-[12px] font-medium text-foreground hover:border-primary/40 hover:text-primary transition-colors"
              >
                生成设置
              </Link>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid={`book-context-settings-${contextSection}`}
      className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-background"
    >
      <ContextHeader
        section={breadcrumb.section}
        title={breadcrumb.title}
        scopeBadge={breadcrumb.scopeBadge}
        trailing={expandPreviewButton}
      />
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <BookSettingsPage
          key={`${book.id}-${contextSection}`}
          bookId={book.id}
          contextSection={contextSection}
        />
      </div>
    </div>
  );
};
