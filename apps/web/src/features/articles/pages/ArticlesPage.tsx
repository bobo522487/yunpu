import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  FileText,
  FolderPlus,
  Plus,
  ScrollText,
} from 'lucide-react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  WorkspaceFrame,
  WorkspaceToolbarButton,
} from '@/components/layout/workspace-frame';
import { findItemDeep } from '../../../components/common/Tree/utilities';
import { composeBookLayoutConfig } from '@yunpu/shared';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { useFamilyLayoutConfigQuery } from '../../dashboard/queries';
import { useArticleStore } from '../../../store/useArticleStore';
import { useBookStore } from '../../../store/useBookStore';
import { useBooksQuery } from '../../books/queries';
import { PAPER_SIZE_SHORT_LABELS } from '../../books/bookFormat';
import {
  resolveActiveBookForArticle,
  resolveArticleHeaderMeta,
  resolveReferencingBooksForArticle,
} from '../domain/articleBookLayout';
import { findFirstArticleId } from '../articleData';
import { getArticleTemplate } from '../domain/articleTemplates';
import {
  useArticleActions,
  useProjectArticlesSnapshot,
} from '../queries';
import { WordArticleEditor } from '../components/WordArticleEditor';
import { ArticleConflictDialog } from '../components/ArticleConflictDialog';
import { ArticleMetaModal } from '../components/ArticleMetaModal';

const QUICKSTART_TEMPLATES = [
  { id: 'preface', label: '重修谱序' },
  { id: 'rules', label: '修谱凡例' },
  { id: 'origin', label: '姓氏源流' },
  { id: 'motto', label: '祖训家规' },
  { id: 'biography', label: '人物传略' },
] as const;

const ArticlesPage: React.FC = () => {
  const navigate = useNavigate();
  const routeSearch = useSearch({
    from: '/_authenticated/projects/$projectId/articles',
  });
  const {
    projectId: activeProjectId,
    project: activeProject,
    articleSeedContext: seedContext,
    canWrite,
  } = useActiveProject();

  const [isCreateArticleOpen, setIsCreateArticleOpen] = useState(false);
  const [isEditArticleMetaOpen, setIsEditArticleMetaOpen] = useState(false);
  const [isDeleteArticleOpen, setIsDeleteArticleOpen] = useState(false);
  const [headerActionsHost, setHeaderActionsHost] =
    useState<HTMLDivElement | null>(null);

  const selectedArticleNodeIdByProject = useArticleStore(
    (s) => s.selectedNodeIdByProject,
  );
  const selectArticleNode = useArticleStore((s) => s.selectNode);
  const articleConflict = useArticleStore((s) => s.articleConflict);
  const saveError = useArticleStore((s) => s.saveError);

  const { articles, foldersById, articleTree, articlesById } =
    useProjectArticlesSnapshot(activeProjectId);
  const { data: projectBooks } = useBooksQuery(activeProjectId);
  const selectedBookIdByProject = useBookStore(
    (s) => s.selectedBookIdByProject,
  );
  const selectBook = useBookStore((s) => s.selectBook);
  const {
    addFolder: addArticleFolder,
    addArticle,
    hasPendingArticleEdit,
    retryArticleSave,
    hasFailedArticleSave,
    updateArticleContent,
    updateArticleMeta,
    duplicateNode,
    removeNode,
    chooseArticleConflictResolution,
  } = useArticleActions(activeProjectId);

  useEffect(() => {
    if (!saveError) return;
    toast.error(`谱文保存失败：${saveError}`, {
      action: {
        label: '重试',
        onClick: () => {
          retryArticleSave();
        },
      },
    });
  }, [saveError, retryArticleSave]);

  useEffect(() => {
    const handleOnline = () => {
      if (hasFailedArticleSave()) {
        retryArticleSave();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [hasFailedArticleSave, retryArticleSave]);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (saveError || hasPendingArticleEdit() || hasFailedArticleSave()) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [saveError, hasPendingArticleEdit, hasFailedArticleSave]);

  useEffect(() => {
    if (activeProjectId && routeSearch.articleId) {
      selectArticleNode(activeProjectId, routeSearch.articleId);
    }
  }, [activeProjectId, routeSearch.articleId, selectArticleNode]);

  const defaultArticleId = useMemo(
    () => findFirstArticleId(articleTree) || '',
    [articleTree],
  );

  const selectedArticleNodeId =
    selectedArticleNodeIdByProject[activeProjectId] ?? defaultArticleId;

  const selectedArticleNode = useMemo(() => {
    const candidate = selectedArticleNodeId
      ? findItemDeep(articleTree, selectedArticleNodeId)
      : null;
    if (candidate && candidate.type === 'article') return candidate;
    return defaultArticleId ? findItemDeep(articleTree, defaultArticleId) : null;
  }, [articleTree, selectedArticleNodeId, defaultArticleId]);

  const activeArticleDoc = useMemo(() => {
    if (!selectedArticleNode || selectedArticleNode.type !== 'article') {
      return null;
    }
    const id = String(selectedArticleNode.id);
    return articlesById.get(id) ?? null;
  }, [selectedArticleNode, articlesById]);

  useEffect(() => {
    if (!activeProjectId || !activeArticleDoc?.id) return;
    if (routeSearch.articleId === activeArticleDoc.id) return;
    void navigate({
      to: '/projects/$projectId/articles',
      params: { projectId: activeProjectId },
      search: (prev) => ({
        ...prev,
        articleId: activeArticleDoc.id,
      }),
      replace: true,
    });
  }, [activeProjectId, activeArticleDoc?.id, routeSearch.articleId, navigate]);

  const referencingBooks = useMemo(
    () =>
      resolveReferencingBooksForArticle(projectBooks, activeArticleDoc?.id),
    [projectBooks, activeArticleDoc?.id],
  );

  const activeBook = useMemo(
    () =>
      resolveActiveBookForArticle(
        projectBooks,
        activeArticleDoc?.id,
        selectedBookIdByProject[activeProjectId],
      ),
    [
      projectBooks,
      activeArticleDoc?.id,
      selectedBookIdByProject,
      activeProjectId,
    ],
  );

  const switchableBooks = useMemo(() => {
    if (referencingBooks.length < 2) return undefined;
    return referencingBooks.map((b) => ({
      id: b.id,
      bookName: b.bookName,
      paperSizeLabel:
        PAPER_SIZE_SHORT_LABELS[b.layoutConfig.paperSize] ??
        b.layoutConfig.paperSize,
    }));
  }, [referencingBooks]);

  const activeHeaderMeta = useMemo(
    () =>
      resolveArticleHeaderMeta({
        book: activeBook,
        familyName: activeProject?.name,
        hallName: activeProject?.hallName ?? undefined,
      }),
    [activeBook, activeProject?.name, activeProject?.hallName],
  );

  const { data: familyLayoutRecord } =
    useFamilyLayoutConfigQuery(activeProjectId);
  const familyLayoutConfig = familyLayoutRecord?.layoutConfig;
  const effectiveBookLayout = useMemo(() => {
    if (!familyLayoutConfig) return undefined;
    return composeBookLayoutConfig(
      familyLayoutConfig,
      activeBook?.publishingMeta,
      activeBook?.startPageNo,
    );
  }, [
    familyLayoutConfig,
    activeBook?.publishingMeta,
    activeBook?.startPageNo,
  ]);

  const handleQuickCreateFromTemplate = (templateId: string) => {
    const template = getArticleTemplate(templateId);
    if (!template) return;
    void addArticle(undefined, {
      title: template.name,
      subtitle: template.defaultSubtitle,
      author: activeProject?.hallName
        ? `${activeProject.hallName}编委会`
        : '家族编委会',
      templateId: template.id,
      docType: template.docType,
      contentHtml: template.buildContent(seedContext),
    }).catch((err) =>
      toast.error(
        `创建谱文失败：${err instanceof Error ? err.message : '未知错误'}`,
      ),
    );
  };

  const sourceBook = useMemo(
    () =>
      routeSearch.fromBook
        ? (projectBooks ?? []).find((b) => b.id === routeSearch.fromBook) ??
          null
        : null,
    [projectBooks, routeSearch.fromBook],
  );

  const returnToBookTrigger =
    routeSearch.fromBook && activeProjectId ? (
      <div
        data-testid="articles-return-to-book-bar"
        className="flex shrink-0 items-center"
      >
        <Link
          to="/projects/$projectId/books"
          params={{ projectId: activeProjectId }}
          search={{
            book: routeSearch.fromBook,
            ...(routeSearch.fromNode ? { node: routeSearch.fromNode } : {}),
          }}
          className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-card px-2 text-[12px] font-medium text-primary transition-colors hover:bg-[var(--surface-hover)]"
        >
          <ArrowLeft size={13} aria-hidden />
          <span>
            返回{sourceBook ? `《${sourceBook.bookName}》` : '谱书工作台'}
          </span>
        </Link>
      </div>
    ) : null;

  if (activeArticleDoc) {
    const articleSwitcherNode = (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-testid="article-breadcrumb-switcher"
            className="inline-flex h-7 max-w-[260px] cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-[13px] font-semibold text-foreground transition-colors hover:bg-[var(--surface-hover)]"
          >
            <FileText
              size={14}
              aria-hidden="true"
              className="shrink-0 text-muted-foreground"
            />
            <span className="truncate">
              {activeArticleDoc.title || '未命名谱文'}
            </span>
            <ChevronDown
              size={13}
              aria-hidden="true"
              className="shrink-0 text-muted-foreground"
            />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          sideOffset={6}
          className="max-h-72 w-64 overflow-y-auto p-1"
        >
          {articles.map((doc) => {
            const active = doc.id === activeArticleDoc.id;
            const folderName = doc.folderId
              ? foldersById.get(doc.folderId)?.name
              : undefined;
            return (
              <DropdownMenuItem
                key={doc.id}
                onClick={() => {
                  if (activeProjectId && !active) {
                    selectArticleNode(activeProjectId, doc.id);
                  }
                }}
                className="cursor-pointer justify-between gap-2 text-[13px]"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <FileText
                    size={13.5}
                    aria-hidden="true"
                    className={
                      active
                        ? 'shrink-0 text-primary'
                        : 'shrink-0 text-muted-foreground'
                    }
                  />
                  <span
                    className={`truncate ${
                      active ? 'font-medium text-primary' : 'text-foreground'
                    }`}
                  >
                    {doc.title || '未命名谱文'}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {folderName && (
                    <span className="max-w-[76px] truncate text-[11px] text-muted-foreground">
                      {folderName}
                    </span>
                  )}
                  {active && (
                    <Check size={13.5} className="shrink-0 text-primary" />
                  )}
                </span>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    );

    return (
      <WorkspaceFrame
        scrollable={false}
        headerLeading={returnToBookTrigger}
        breadcrumbs={[
          {
            label: activeProject?.name || '当前家族',
            to: '/projects/$projectId',
            params: { projectId: activeProjectId },
          },
          { label: '谱文' },
          {
            label: activeArticleDoc.title || '未命名谱文',
            render: articleSwitcherNode,
          },
        ]}
        headerActions={
          <div className="flex items-center gap-2">
            {saveError ? (
              <div
                data-testid="article-save-error-banner"
                className="flex items-center gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1 text-[12px] text-destructive"
              >
                <span className="max-w-[200px] truncate">
                  保存失败：{saveError}
                </span>
                <button
                  type="button"
                  data-testid="article-save-retry-btn"
                  onClick={() => {
                    retryArticleSave();
                  }}
                  className="cursor-pointer rounded bg-destructive px-1.5 py-0.5 text-[11px] font-medium text-destructive-foreground hover:opacity-90"
                >
                  重试
                </button>
              </div>
            ) : null}
            {routeSearch.fromBook ? (
              <span className="hidden text-[12px] text-muted-foreground lg:inline">
                修改将自动同步至谱书预览
              </span>
            ) : null}
            <div ref={setHeaderActionsHost} className="flex items-center" />
          </div>
        }
      >
        <WordArticleEditor
          article={activeArticleDoc}
          familyName={activeProject?.name}
          bookName={activeHeaderMeta.bookName}
          volumeNo={activeHeaderMeta.volumeNo}
          hallName={activeHeaderMeta.hallName}
          bookLayout={effectiveBookLayout}
          activeBook={activeBook}
          projectBooks={projectBooks}
          activeBookId={activeBook?.id}
          switchableBooks={switchableBooks}
          onSelectReferenceBook={
            activeProjectId
              ? (bookId) => selectBook(activeProjectId, bookId)
              : undefined
          }
          headerActionsHost={headerActionsHost}
          readOnly={!canWrite}
          onCommitMeta={
            canWrite
              ? (updates) => {
                  void updateArticleMeta(activeArticleDoc.id, {
                    title: updates.title ?? activeArticleDoc.title,
                    subtitle: updates.subtitle ?? activeArticleDoc.subtitle,
                    author: updates.author ?? activeArticleDoc.author,
                  }).catch((err) =>
                    toast.error(
                      `更新谱文信息失败：${err instanceof Error ? err.message : '未知错误'}`,
                    ),
                  );
                }
              : undefined
          }
          onEditMeta={
            canWrite ? () => setIsEditArticleMetaOpen(true) : undefined
          }
          onDuplicateArticle={
            canWrite
              ? () => {
                  void duplicateNode(activeArticleDoc.id)
                    .then(() => toast.success('已复制谱文'))
                    .catch((err) =>
                      toast.error(
                        `复制谱文失败：${err instanceof Error ? err.message : '未知错误'}`,
                      ),
                    );
                }
              : undefined
          }
          onDeleteArticle={
            canWrite ? () => setIsDeleteArticleOpen(true) : undefined
          }
          onUpdateArticle={
            canWrite
              ? (updates) => updateArticleContent(activeArticleDoc.id, updates)
              : undefined
          }
        />

        {articleConflict ? (
          <ArticleConflictDialog
            open
            local={articleConflict.local}
            server={articleConflict.server}
            onChoose={chooseArticleConflictResolution}
          />
        ) : null}

        {canWrite && (
          <ArticleMetaModal
            open={isEditArticleMetaOpen}
            mode="edit"
            initialValue={{
              title: activeArticleDoc.title,
              subtitle: activeArticleDoc.subtitle,
              author: activeArticleDoc.author,
              status: activeArticleDoc.status,
              privacy: activeArticleDoc.privacy,
            }}
            onClose={() => setIsEditArticleMetaOpen(false)}
            onSubmit={(values) => {
              void updateArticleMeta(activeArticleDoc.id, values)
                .then(() => toast.success('已更新谱文属性'))
                .catch((err) =>
                  toast.error(
                    `更新谱文属性失败：${err instanceof Error ? err.message : '未知错误'}`,
                  ),
                );
              setIsEditArticleMetaOpen(false);
            }}
          />
        )}

        {canWrite && (
          <ConfirmDialog
            open={isDeleteArticleOpen}
            onOpenChange={setIsDeleteArticleOpen}
            title="删除谱文"
            desc={
              referencingBooks.length > 0
                ? `确认删除《${activeArticleDoc.title || '未命名谱文'}》？该谱文当前已被 ${referencingBooks.length} 部谱书引用，删除后将同步移除引用且不可恢复。`
                : `确认删除《${activeArticleDoc.title || '未命名谱文'}》？删除后不可恢复。`
            }
            confirmText="确认删除"
            destructive
            handleConfirm={() => {
              const targetId = activeArticleDoc.id;
              setIsDeleteArticleOpen(false);
              void removeNode(targetId)
                .then(() => toast.success('已删除谱文'))
                .catch((err) =>
                  toast.error(
                    `删除谱文失败：${err instanceof Error ? err.message : '未知错误'}`,
                  ),
                );
            }}
          />
        )}
      </WorkspaceFrame>
    );
  }

  return (
    <WorkspaceFrame
      scrollable={true}
      headerLeading={returnToBookTrigger}
      breadcrumbs={[
        {
          label: activeProject?.name || '当前家族',
          to: '/projects/$projectId',
          params: { projectId: activeProjectId },
        },
        { label: '谱文' },
      ]}
      headerActions={
        canWrite ? (
          <Button
            size="sm"
            onClick={() => setIsCreateArticleOpen(true)}
            className="h-8 gap-1.5 text-[12px]"
          >
            <Plus size={13} />
            <span>新建谱文</span>
          </Button>
        ) : null
      }
      toolbarLeading={
        canWrite ? (
          <WorkspaceToolbarButton
            onClick={() => {
              void addArticleFolder().catch((err) =>
                toast.error(
                  `新建文件夹失败：${err instanceof Error ? err.message : '未知错误'}`,
                ),
              );
            }}
          >
            <FolderPlus size={13} aria-hidden="true" />
            <span>新建文件夹</span>
          </WorkspaceToolbarButton>
        ) : null
      }
      footerLeading={
        <span className="tabular-nums">共 {articlesById.size} 篇谱文</span>
      }
      footerTrailing={
        <span className="hidden sm:inline">⌘\ 切换侧栏</span>
      }
    >
      <div>
        <div className="max-w-5xl mx-auto px-4 md:px-8 py-7 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-border">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl border border-border bg-[var(--surface-subtle)] flex items-center justify-center text-primary shrink-0">
                <ScrollText size={18} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h1 className="yp-h2 text-foreground truncate">谱文</h1>
                  <span className="text-[12px] text-muted-foreground truncate">
                    {activeProject?.hallName || activeProject?.name}
                  </span>
                </div>
                <p className="text-[13px] text-muted-foreground mt-0.5">
                  编修序言、凡例、姓氏源流、家训族规与人物传记。
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  void navigate({
                    to: '/projects/$projectId',
                    params: { projectId: activeProjectId },
                  })
                }
                className="h-8 gap-1.5 text-[13px] whitespace-nowrap"
              >
                <ArrowLeft size={14} /> 返回工作台概览
              </Button>
            </div>
          </div>

          <div className="rounded-xl border border-dashed border-border bg-card/60 py-12 px-6 text-center space-y-4">
            <div className="w-11 h-11 rounded-xl bg-[var(--surface-subtle)] border border-border mx-auto flex items-center justify-center text-primary">
              <ScrollText size={20} />
            </div>
            <div className="space-y-1">
              <h2 className="yp-h2 text-foreground">
                {canWrite ? '开始编修家族谱文' : '暂无家族谱文'}
              </h2>
              <p className="text-[13px] text-muted-foreground max-w-md mx-auto leading-relaxed">
                {canWrite
                  ? '可在左侧谱文目录中新建文件夹与谱文篇章，使用右侧纯净流式编辑器撰写谱序、凡例、家训与传记。'
                  : '当前家族尚未编修谱文，可联系家族编辑者或所有者添加。'}
              </p>
            </div>
            {canWrite && (
              <div className="space-y-3 pt-1">
                <div
                  className="flex flex-wrap items-center justify-center gap-2"
                  data-testid="article-empty-quickstart"
                >
                  {QUICKSTART_TEMPLATES.map((tpl) => (
                    <Button
                      key={tpl.id}
                      size="sm"
                      variant="outline"
                      onClick={() => handleQuickCreateFromTemplate(tpl.id)}
                      className="h-8 text-[12px]"
                    >
                      + {tpl.label}
                    </Button>
                  ))}
                </div>
                <div className="flex items-center justify-center gap-2.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void addArticleFolder().catch((err) =>
                        toast.error(
                          `新建文件夹失败：${err instanceof Error ? err.message : '未知错误'}`,
                        ),
                      );
                    }}
                    className="h-8 gap-1.5 text-[13px]"
                  >
                    <FolderPlus size={14} /> 新建文件夹
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => setIsCreateArticleOpen(true)}
                    className="h-8 gap-1.5 text-[13px]"
                  >
                    <Plus size={14} /> 新建谱文
                  </Button>
                </div>
              </div>
            )}
          </div>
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

      {canWrite && (
        <ArticleMetaModal
          open={isCreateArticleOpen}
          mode="create"
          initialValue={{
            title: '',
            subtitle: '',
            author: activeProject?.hallName
              ? `${activeProject.hallName}编委会`
              : '家族编委会',
          }}
          onClose={() => setIsCreateArticleOpen(false)}
          onSubmit={(values) => {
            const template = values.templateId
              ? getArticleTemplate(values.templateId)
              : undefined;
            const contentHtml = template
              ? template.buildContent(seedContext)
              : undefined;
            void addArticle(undefined, {
              ...values,
              docType: template?.docType ?? 'custom',
              contentHtml,
            }).catch((err) =>
              toast.error(
                `创建谱文失败：${err instanceof Error ? err.message : '未知错误'}`,
              ),
            );
            setIsCreateArticleOpen(false);
          }}
        />
      )}
    </WorkspaceFrame>
  );
};

export default ArticlesPage;
