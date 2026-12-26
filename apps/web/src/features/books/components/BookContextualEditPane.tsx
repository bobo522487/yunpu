import React, { useEffect, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  ArrowUpRight,
  BookOpen,
  FilePlus,
  FileText,
  GitFork,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { extractPlainTextFromHtml } from '../../articles/articleData';
import type { ArticleDocument } from '../../articles/types';
import { type BookCatalogCommand } from '../domain/bookCatalog';
import { resolveBookStylePreset } from '../domain/bookLayoutPresets';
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
  CatalogArticleNode,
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
  books?: readonly BookRecord[];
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
  onRequestAddArticle: (volumeId: string, chapter?: CatalogChapterNode) => void;
}

const ContextHeader: React.FC<{
  section: string;
  title: string;
  scopeBadge?: string;
}> = ({ section, title, scopeBadge }) => (
  <div className="px-4 py-2.5 border-b border-border/70 bg-card/60 flex items-center justify-between gap-2 shrink-0">
    <div className="flex items-center gap-1.5 min-w-0">
      <span className="text-[12px] text-muted-foreground shrink-0">
        {section}
      </span>
      <span className="text-[12px] text-muted-foreground/60 shrink-0">/</span>
      <h2 className="text-[13px] font-semibold text-foreground truncate">
        {title}
      </h2>
    </div>
    {scopeBadge && (
      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary shrink-0">
        {scopeBadge}
      </span>
    )}
  </div>
);

const InlineArticleInspectorPanel: React.FC<{
  projectId: string;
  book: BookRecord;
  node: CatalogArticleNode;
  volumeTitle: string;
  chapterTitle?: string;
  articleDoc: ArticleDocument;
  pageRangeLabel: string;
  disabled: boolean;
  onUpdateNode: (updates: {
    displayTitle?: string;
    inToc?: boolean;
    pageBreakBefore?: boolean;
  }) => void;
  onRemoveNode: () => void;
}> = ({
  projectId,
  book,
  node,
  volumeTitle,
  chapterTitle,
  articleDoc,
  pageRangeLabel,
  disabled,
  onUpdateNode,
  onRemoveNode,
}) => {
  const [displayTitle, setDisplayTitle] = useState(
    node.displayTitle || articleDoc.title || node.sourceTitle || '',
  );

  useEffect(() => {
    setDisplayTitle(
      node.displayTitle || articleDoc.title || node.sourceTitle || '',
    );
  }, [node.id, node.displayTitle, articleDoc.title, node.sourceTitle]);

  const wordCount = useMemo(() => {
    const plain = extractPlainTextFromHtml(articleDoc.contentHtml || '');
    return plain.replace(/\s+/g, '').length;
  }, [articleDoc.contentHtml]);

  const commitDisplayTitle = () => {
    const trimmed = displayTitle.trim();
    const fallback = articleDoc.title || node.sourceTitle || '未命名谱文';
    const nextValue = trimmed || fallback;
    setDisplayTitle(nextValue);
    if (nextValue !== node.displayTitle) {
      onUpdateNode({ displayTitle: nextValue });
    }
  };

  return (
    <div
      data-testid="book-context-article-inspector"
      className="flex-1 h-full overflow-y-auto bg-background"
    >
      <div className="px-4 py-4 space-y-4">
        {/* 元信息摘要 */}
        <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden text-[13px]">
          <div className="min-h-[40px] px-3.5 py-2 flex items-center justify-between gap-3">
            <span className="text-muted-foreground shrink-0">来源谱文</span>
            <span className="text-foreground font-medium truncate">
              {articleDoc.title}
            </span>
          </div>
          <div className="min-h-[40px] px-3.5 py-2 flex items-center justify-between gap-3">
            <span className="text-muted-foreground shrink-0">所属分卷</span>
            <span className="text-foreground truncate">
              {chapterTitle ? `${volumeTitle} · ${chapterTitle}` : volumeTitle}
            </span>
          </div>
          <div className="min-h-[40px] px-3.5 py-2 flex items-center justify-between gap-3">
            <span className="text-muted-foreground shrink-0">本册页码</span>
            <span className="text-foreground font-mono text-[12px] tabular-nums">
              {pageRangeLabel}
            </span>
          </div>
          <div className="min-h-[40px] px-3.5 py-2 flex items-center justify-between gap-3">
            <span className="text-muted-foreground shrink-0">正文规模</span>
            <span className="text-foreground tabular-nums">
              约 {wordCount.toLocaleString('zh-CN')} 字
            </span>
          </div>
        </div>

        {/* 本册编排属性 */}
        <div className="space-y-1.5">
          <span className="px-1 text-[12px] font-medium text-muted-foreground">
            本册编排属性
          </span>
          <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
            <div className="px-3.5 py-2.5 space-y-1.5">
              <label
                htmlFor="book-article-display-title"
                className="block text-[12px] font-medium text-foreground"
              >
                入册显示名
              </label>
              <Input
                id="book-article-display-title"
                data-testid="book-article-display-title-input"
                disabled={disabled}
                value={displayTitle}
                onChange={(e) => setDisplayTitle(e.target.value)}
                onBlur={commitDisplayTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitDisplayTitle();
                  }
                }}
                className="h-8 text-[13px]"
              />
            </div>

            <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <label
                htmlFor="book-article-in-toc"
                className={`text-[13px] font-medium text-foreground ${
                  disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                收录至目录
              </label>
              <Switch
                id="book-article-in-toc"
                data-testid="book-article-in-toc-switch"
                disabled={disabled}
                checked={node.inToc !== false}
                onCheckedChange={(checked) => onUpdateNode({ inToc: checked })}
              />
            </div>

            <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <label
                htmlFor="book-article-page-break"
                className={`text-[13px] font-medium text-foreground ${
                  disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                篇前另起一页
              </label>
              <Switch
                id="book-article-page-break"
                data-testid="book-article-page-break-switch"
                disabled={disabled}
                checked={Boolean(node.pageBreakBefore)}
                onCheckedChange={(checked) =>
                  onUpdateNode({ pageBreakBefore: checked })
                }
              />
            </div>
          </div>
        </div>

        {/* 写作回环与移出操作 */}
        <div className="space-y-2 pt-1">
          <Link
            to="/projects/$projectId/articles"
            params={{ projectId }}
            search={{
              articleId: articleDoc.id,
              fromBook: book.id,
              fromNode: node.id,
            }}
            data-testid="book-article-edit-link"
            className="w-full h-9 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 inline-flex items-center justify-center gap-1.5 text-[13px] font-medium transition-colors"
          >
            <span>前往谱文库编辑</span>
            <ArrowUpRight size={14} aria-hidden />
          </Link>

          {!disabled && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="book-article-remove-btn"
              onClick={onRemoveNode}
              className="w-full h-8 gap-1.5 text-[12px] text-destructive hover:text-destructive hover:bg-destructive/10 border-destructive/30"
            >
              <Trash2 size={13} aria-hidden />
              <span>从本册移除</span>
            </Button>
          )}
          <p className="text-[11px] text-muted-foreground leading-relaxed px-0.5">
            正文修改在「谱文库」完成，返回本册即实时同步；移出仅影响本册编排，不会删除原稿。
          </p>
        </div>
      </div>
    </div>
  );
};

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
      <div className="px-4 py-4 space-y-4">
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
              <div key={row.id} className="px-3.5 py-2.5 space-y-1">
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor={`inline-lin-${row.id}`}
                    className={`text-[13px] font-medium text-foreground ${
                      row.rowDisabled
                        ? 'opacity-60 cursor-not-allowed'
                        : 'cursor-pointer'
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
              <div className="min-h-[40px] px-3.5 py-2 flex items-center justify-between gap-3 text-[13px]">
                <span className="text-muted-foreground">来源世系</span>
                <span className="text-foreground font-medium truncate">
                  {node.chartName}
                </span>
              </div>
            )}
            {node.startMemberName && (
              <div className="min-h-[40px] px-3.5 py-2 flex items-center justify-between gap-3 text-[13px]">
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
      <div className="px-4 py-4 space-y-4">
        <div className="rounded-xl border border-border/70 bg-card px-3.5 py-2.5 space-y-1.5">
          <label
            htmlFor="book-context-chapter-title"
            className="block text-[12px] font-medium text-foreground"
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
            <span className="text-[12px] font-medium text-muted-foreground tabular-nums">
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
                  className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-muted/35 transition-colors"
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
                          ? child.totalTitle ||
                            child.eyebrowTitle ||
                            child.chartName ||
                            '世系'
                          : child.displayTitle || '条目'}
                    </span>
                  </button>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => onRemoveNode(child.id)}
                      aria-label="移出章节"
                      className="h-7 w-7 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer shrink-0 transition-colors"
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
 * 谱书工作台右侧属性检查器（ADR-0196）：
 * - 谱文：展示编排属性卡片（入册显示名、收录目录、篇前分页、页码/字数）与「前往谱文库编辑 ↗」回环；
 * - 设置类节点（全书/装帧）：复用 BookSettingsPage(contextSection=...) 共享表单；
 * - 自动生成页（目录/索引/世系图/世系表/补白页）：保持检查器面板稳定不抖动，展示体例摘要与快捷跳转；
 * - 支系主行 / 章节：原地轻量管理。
 */
export const BookContextualEditPane: React.FC<BookContextualEditPaneProps> = ({
  projectId,
  book,
  layout,
  compiledPages = [],
  target,
  articlesByKey,
  canWrite,
  canEditFamilyLayout = false,
  dispatchCatalogCommand,
  onSelectTarget,
  onRequestAddArticle,
}) => {
  const breadcrumb = useMemo(
    () => resolveTargetBreadcrumb(target, book, articlesByKey),
    [target, book, articlesByKey],
  );

  if (target.kind === 'article') {
    const found = findCatalogNode(book, target.nodeId);
    const articleNode =
      found?.leaf?.nodeType === 'article' ? found.leaf : null;
    const articleDoc = resolveArticleFromStorageMap(
      projectId,
      target.articleId,
      articlesByKey,
    );

    if (!articleDoc || !articleNode) {
      return (
        <div
          data-testid="book-context-article-missing"
          className="flex-1 h-full flex flex-col min-w-0 bg-background"
        >
          <ContextHeader section={breadcrumb.section} title={breadcrumb.title} />
          <div className="px-4 py-8 text-center space-y-3">
            <p className="text-[13px] text-muted-foreground">原谱文已不存在</p>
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

    const matchingPages = compiledPages.filter(
      (p) => p.type === 'article' && p.sourceNodeId === target.nodeId,
    );
    let pageRangeLabel = '未编排页码';
    if (matchingPages.length > 0) {
      const firstNo = matchingPages[0].pageNo;
      const lastNo = matchingPages[matchingPages.length - 1].pageNo;
      pageRangeLabel =
        firstNo === lastNo ? `第 ${firstNo} 页` : `第 ${firstNo}–${lastNo} 页`;
    }

    return (
      <div className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-background">
        <ContextHeader section={breadcrumb.section} title={breadcrumb.title} />
        <InlineArticleInspectorPanel
          projectId={projectId}
          book={book}
          node={articleNode}
          volumeTitle={found?.volume.title ?? '正文'}
          chapterTitle={found?.chapter?.title}
          articleDoc={articleDoc}
          pageRangeLabel={pageRangeLabel}
          disabled={!canWrite}
          onUpdateNode={(updates) =>
            dispatchCatalogCommand(book.id, {
              type: 'update_article_ref',
              nodeId: articleNode.id,
              updates,
            })
          }
          onRemoveNode={() => {
            dispatchCatalogCommand(book.id, {
              type: 'remove_node',
              nodeId: articleNode.id,
            });
            onSelectTarget({ kind: 'global' });
          }}
        />
      </div>
    );
  }

  if (target.kind === 'blank_spacer') {
    return (
      <div
        data-testid="book-context-blank-spacer"
        className="flex-1 h-full flex flex-col min-w-0 bg-background"
      >
        <ContextHeader section={breadcrumb.section} title={breadcrumb.title} />
        <div className="px-4 py-4 space-y-3">
          <div className="rounded-xl border border-border/70 bg-card p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-[13px] font-medium text-foreground">
              <BookOpen size={15} className="text-muted-foreground shrink-0" />
              <span>自动补白页</span>
            </div>
            <p className="text-[12px] text-muted-foreground leading-relaxed">
              用于双面印制与章节偶页对齐，随排版自动维护，无需手动设置。
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (target.kind === 'lineage_node') {
    const found = findCatalogNode(book, target.nodeId);
    const foundNode = found?.leaf?.nodeType === 'lineage' ? found.leaf : null;

    return (
      <div className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-background">
        <ContextHeader section={breadcrumb.section} title={breadcrumb.title} />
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
        <ContextHeader section={breadcrumb.section} title={breadcrumb.title} />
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

  // ADR-0194 / ADR-0196：内页体例与生成参数收归家族设置；检查器保持稳定宽度展示摘要与快捷跳转
  const isFamilyStyleOnlySection =
    target.kind === 'toc' ||
    target.kind === 'index' ||
    target.kind === 'lineage_tree' ||
    target.kind === 'lineage_table';

  if (isFamilyStyleOnlySection) {
    const activePreset = resolveBookStylePreset(layout);
    const generationFocus =
      target.kind === 'toc' ? 'general' : target.kind;
    const sectionPageCount = compiledPages.filter((p) => {
      if (target.kind === 'toc') return p.type === 'toc';
      if (target.kind === 'index') return p.type === 'lineage_index';
      if (target.kind === 'lineage_tree') {
        return (
          p.type === 'lineage_tree' &&
          (!target.nodeId || p.sourceNodeId === target.nodeId)
        );
      }
      if (target.kind === 'lineage_table') {
        return (
          p.type === 'lineage_table' &&
          (!target.nodeId || p.sourceNodeId === target.nodeId)
        );
      }
      return false;
    }).length;

    return (
      <div
        data-testid="book-context-family-style-readonly"
        className="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-background"
      >
        <ContextHeader
          section={breadcrumb.section}
          title={breadcrumb.title}
          scopeBadge={breadcrumb.scopeBadge}
        />
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden text-[13px]">
            <div className="min-h-[40px] px-3.5 py-2 flex items-center justify-between gap-3">
              <span className="text-muted-foreground">家族体例</span>
              <span className="text-foreground font-medium">
                {activePreset.name}
              </span>
            </div>
            <div className="min-h-[40px] px-3.5 py-2 flex items-center justify-between gap-3">
              <span className="text-muted-foreground">本节页数</span>
              <span className="text-foreground tabular-nums">
                {sectionPageCount} 页
              </span>
            </div>
            <div className="min-h-[40px] px-3.5 py-2 flex items-center justify-between gap-3">
              <span className="text-muted-foreground">维护方式</span>
              <span className="text-foreground">自动排版生成</span>
            </div>
          </div>

          {canEditFamilyLayout && (
            <div className="grid grid-cols-2 gap-2">
              <Link
                to="/projects/$projectId/settings"
                params={{ projectId }}
                search={{ section: 'style', preset: activePreset.id }}
                data-testid="book-context-goto-family-style-btn"
                className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-border bg-card px-2.5 text-[12px] font-medium text-foreground hover:border-primary/40 hover:text-primary transition-colors"
              >
                <span>体例设置</span>
                <ArrowUpRight size={12} aria-hidden />
              </Link>
              <Link
                to="/projects/$projectId/settings"
                params={{ projectId }}
                search={{ section: 'settings', focus: generationFocus }}
                data-testid="book-context-goto-family-settings-btn"
                className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-border bg-card px-2.5 text-[12px] font-medium text-foreground hover:border-primary/40 hover:text-primary transition-colors"
              >
                <span>生成设置</span>
                <ArrowUpRight size={12} aria-hidden />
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
