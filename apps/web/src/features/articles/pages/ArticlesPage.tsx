import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  ArrowLeft,
  ArrowRight,
  FileText,
  FolderOpen,
  FolderPlus,
  Plus,
  ScrollText,
} from 'lucide-react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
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

import {
  extractPlainTextFromHtml,
  findFirstArticleId,
} from '../articleData';
import { getArticleTemplate } from '../domain/articleTemplates';

const QUICKSTART_TEMPLATES = [
  { id: 'preface', label: '重修谱序' },
  { id: 'rules', label: '修谱凡例' },
  { id: 'origin', label: '姓氏源流' },
  { id: 'motto', label: '祖训家规' },
  { id: 'biography', label: '人物传略' },
] as const;
import { contentJsonToHtml } from '../domain/articleContentCodec';
import {
  useArticleActions,
  useProjectArticlesSnapshot,
} from '../queries';
import { WordArticleEditor } from '../components/WordArticleEditor';
import { ArticleConflictDialog } from '../components/ArticleConflictDialog';
import { ArticleMetaModal } from '../components/ArticleMetaModal';

function formatArticleUpdatedAt(raw: string): string {
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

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

  const selectedArticleNodeIdByProject = useArticleStore(
    (s) => s.selectedNodeIdByProject,
  );
  const selectArticleNode = useArticleStore((s) => s.selectNode);
  const articleConflict = useArticleStore((s) => s.articleConflict);
  const saveError = useArticleStore((s) => s.saveError);
  const clearSaveError = useArticleStore((s) => s.clearSaveError);

  const { articleTree, articlesById } =
    useProjectArticlesSnapshot(activeProjectId);
  const { data: projectBooks } = useBooksQuery(activeProjectId);
  const selectedBookIdByProject = useBookStore(
    (s) => s.selectedBookIdByProject,
  );
  const selectBook = useBookStore((s) => s.selectBook);
  const {
    addFolder: addArticleFolder,
    addArticle,
    updateArticleContent,
    chooseArticleConflictResolution,
  } = useArticleActions(activeProjectId);

  useEffect(() => {
    if (!saveError) return;
    toast.error(`谱文保存失败：${saveError}`);
    clearSaveError();
  }, [saveError, clearSaveError]);

  useEffect(() => {
    if (activeProjectId && routeSearch.articleId) {
      selectArticleNode(activeProjectId, routeSearch.articleId);
    }
  }, [activeProjectId, routeSearch.articleId, selectArticleNode]);

  const defaultArticleId = useMemo(
    () =>
      findFirstArticleId(articleTree) ||
      (articleTree[0]?.id ? String(articleTree[0].id) : ''),
    [articleTree],
  );

  const selectedArticleNodeId =
    selectedArticleNodeIdByProject[activeProjectId] ?? defaultArticleId;

  const selectedArticleNode = useMemo(
    () =>
      (selectedArticleNodeId
        ? findItemDeep(articleTree, selectedArticleNodeId)
        : null) ||
      (defaultArticleId ? findItemDeep(articleTree, defaultArticleId) : null) ||
      articleTree[0] ||
      null,
    [articleTree, selectedArticleNodeId, defaultArticleId],
  );

  const filteredVolumeChildren = useMemo(() => {
    if (!selectedArticleNode?.children?.length) return [];
    return selectedArticleNode.children.map((child) => {
      const childId = String(child.id);
      const doc = articlesById.get(childId);
      return { child, doc };
    });
  }, [selectedArticleNode, articlesById]);

  const activeArticleDoc = useMemo(() => {
    if (!selectedArticleNode || selectedArticleNode.type !== 'article') {
      return null;
    }
    const id = String(selectedArticleNode.id);
    return articlesById.get(id) ?? null;
  }, [selectedArticleNode, articlesById]);

  const activeBook = useMemo(
    () =>
      resolveActiveBookForArticle(
        projectBooks,
        activeArticleDoc?.id,
        selectedBookIdByProject[activeProjectId],
      ),
    [projectBooks, activeArticleDoc?.id, selectedBookIdByProject, activeProjectId],
  );

  const switchableBooks = useMemo(() => {
    const referencing = resolveReferencingBooksForArticle(
      projectBooks,
      activeArticleDoc?.id,
    );
    if (referencing.length < 2) return undefined;
    return referencing.map((b) => ({
      id: b.id,
      bookName: b.bookName,
      paperSizeLabel:
        PAPER_SIZE_SHORT_LABELS[b.layoutConfig.paperSize] ??
        b.layoutConfig.paperSize,
    }));
  }, [projectBooks, activeArticleDoc?.id]);

  const activeHeaderMeta = useMemo(
    () =>
      resolveArticleHeaderMeta({
        book: activeBook,
        familyName: activeProject?.name,
        hallName: activeProject?.hallName ?? undefined,
      }),
    [activeBook, activeProject?.name, activeProject?.hallName],
  );

  const { data: familyLayoutRecord } = useFamilyLayoutConfigQuery(activeProjectId);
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
    const targetParentId =
      selectedArticleNode?.type === 'folder'
        ? String(selectedArticleNode.id)
        : undefined;
    void addArticle(targetParentId, {
      title: template.name,
      subtitle: template.defaultSubtitle,
      author: activeProject?.hallName
        ? `${activeProject.hallName}编委会`
        : '家族编委会',
      templateId: template.id,
      docType: template.docType,
      contentHtml: template.buildContent(seedContext),
    }).catch((err) =>
      toast.error(`创建谱文失败：${err instanceof Error ? err.message : '未知错误'}`),
    );
  };

  const sourceBook = useMemo(
    () =>
      routeSearch.fromBook
        ? (projectBooks ?? []).find((b) => b.id === routeSearch.fromBook) ?? null
        : null,
    [projectBooks, routeSearch.fromBook],
  );

  const returnToBookTrigger = routeSearch.fromBook && activeProjectId ? (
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
          { label: activeArticleDoc.title || '未命名谱文' },
        ]}
        headerActions={
          routeSearch.fromBook ? (
            <span className="hidden text-[12px] text-muted-foreground sm:inline">
              修改将自动同步至谱书预览
            </span>
          ) : null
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
          readOnly={!canWrite}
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
        ...(selectedArticleNode?.type === 'folder'
          ? [{ label: selectedArticleNode.data?.name || '谱文卷目' }]
          : []),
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
          <>
            <WorkspaceToolbarButton
              onClick={() => setIsCreateArticleOpen(true)}
            >
              <Plus size={13} aria-hidden="true" />
              <span>新建谱文</span>
            </WorkspaceToolbarButton>
            <WorkspaceToolbarButton
              onClick={() => {
                void addArticleFolder().catch((err) =>
                  toast.error(
                    `新建卷目失败：${err instanceof Error ? err.message : '未知错误'}`,
                  ),
                );
              }}
            >
              <FolderPlus size={13} aria-hidden="true" />
              <span>新建卷目</span>
            </WorkspaceToolbarButton>
          </>
        ) : null
      }
      footerLeading={
        <span className="tabular-nums">
          {selectedArticleNode?.type === 'folder'
            ? `当前卷目共 ${selectedArticleNode.children?.length || 0} 篇谱文`
            : `共 ${articlesById.size} 篇谱文`}
        </span>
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

        {selectedArticleNode?.type === 'folder' ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-foreground min-w-0">
                <FolderOpen size={16} className="text-primary shrink-0" />
                <span className="truncate">
                  {selectedArticleNode.data?.name || '谱文卷目'}
                </span>
                <span className="text-[12px] font-medium text-muted-foreground tabular-nums shrink-0">
                  ({selectedArticleNode.children?.length || 0} 篇)
                </span>
              </div>

            </div>

            {selectedArticleNode.children?.length ? (
              <div className="space-y-4">

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredVolumeChildren.map(({ child, doc }) => {
                  const childId = String(child.id);
                  const snippet = extractPlainTextFromHtml(
                    doc?.contentJson ? contentJsonToHtml(doc.contentJson) : ''
                  ).slice(0, 88);
                  return (
                    <button
                      key={childId}
                      type="button"
                      onClick={() =>
                        selectArticleNode(activeProjectId, childId)
                      }
                      className="flex flex-col justify-between gap-3 p-4 rounded-xl border border-border bg-card hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-card-hover)] transition-all text-left cursor-pointer group"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 flex-wrap">
                            <FileText
                              size={15}
                              className="text-primary shrink-0"
                            />
                            <span className="text-[14px] font-semibold text-foreground truncate group-hover:text-primary transition-colors">
                              {doc?.title || child.data?.name || childId}
                            </span>

                          </div>
                          <ArrowRight
                            size={14}
                            className="text-muted-foreground group-hover:translate-x-0.5 transition-transform shrink-0"
                          />
                        </div>
                        {snippet && (
                          <p className="text-[12px] text-muted-foreground leading-relaxed line-clamp-2">
                            {snippet}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[12px] text-muted-foreground tabular-nums pt-2 border-t border-border/60">
                        <span>{doc?.wordCount ?? 0} 字</span>
                        {doc?.updatedAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{formatArticleUpdatedAt(doc.updatedAt)}</span>
                          </>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border bg-card/50 py-12 px-6 text-center space-y-3">
                <p className="text-[13px] text-muted-foreground">
                  {canWrite
                    ? '该卷目下暂无谱文，点击右上角「新建谱文」或从左侧目录拖拽篇章移入。'
                    : '该卷目下暂无谱文。'}
                </p>
                {canWrite && (
                  <div className="space-y-3 pt-1">
                    <div
                      className="flex flex-wrap items-center justify-center gap-2"
                      data-testid="article-folder-quickstart"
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
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setIsCreateArticleOpen(true)}
                      className="h-8 gap-1.5 text-[13px]"
                    >
                      <Plus size={14} /> 自定义新建谱文
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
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
                  ? '可在左侧谱文目录中新建卷目与谱文篇章，使用右侧简易 Word 编辑器撰写谱序、凡例、家训与传记。'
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
                        toast.error(`新建卷目失败：${err instanceof Error ? err.message : '未知错误'}`),
                      );
                    }}
                    className="h-8 gap-1.5 text-[13px]"
                  >
                    <FolderPlus size={14} /> 新建卷目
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
        )}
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
          subtitle:
            selectedArticleNode?.type === 'folder'
              ? selectedArticleNode.data?.name
              : '',
          author: activeProject?.hallName
            ? `${activeProject.hallName}编委会`
            : '家族编委会',
        }}
        onClose={() => setIsCreateArticleOpen(false)}
        onSubmit={(values) => {
          const targetParentId =
            selectedArticleNode?.type === 'folder'
              ? String(selectedArticleNode.id)
              : undefined;
          const template = values.templateId
            ? getArticleTemplate(values.templateId)
            : undefined;
          const contentHtml = template
            ? template.buildContent(seedContext)
            : undefined;
          void addArticle(targetParentId, {
            ...values,
            docType: template?.docType ?? 'custom',
            contentHtml,
          }).catch((err) =>
            toast.error(`创建谱文失败：${err instanceof Error ? err.message : '未知错误'}`),
          );
          setIsCreateArticleOpen(false);
        }}
      />
      )}
    </WorkspaceFrame>
  );
};

export default ArticlesPage;
