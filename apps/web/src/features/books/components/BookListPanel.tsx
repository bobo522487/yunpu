import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Copy,
  FilePlus,
  FolderPlus,
  GitFork,
  LayoutGrid,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  Unlink,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SidebarCreateButton } from '@/components/layout/sidebar-create-button';
import { Tree } from '@/components/common/Tree/Tree';
import type { TreeItem } from '@/components/common/Tree/types';
import { createEmptyBookSections } from '@yunpu/shared';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { errorMessage } from '../../../lib/api';
import { useBookStore } from '../../../store/useBookStore';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import { useProjectArticlesSnapshot } from '../../articles/queries';
import { useFamilyLayoutConfigQuery } from '../../dashboard/queries';
import { useProjectLineageSnapshot } from '../../lineage/queries';
import { buildAutoAssembledBookSections } from '../domain/bookAutoAssemble';
import {
  useBookActions,
  useBooksQuery,
  useReorderBooksMutation,
} from '../queries';
import { useBookSidebarSlotStore } from '../store/useBookSidebarSlotStore';
import type { BookMetaInput, BookRecord } from '../types';
import { BookBasicInfoModal } from './BookBasicInfoModal';

interface BookModalState {
  open: boolean;
  mode: 'create' | 'edit';
  book?: BookRecord | null;
}

const EMPTY_BOOKS: BookRecord[] = [];

/**
 * 与世系、谱文共用同一套 `SidebarCreateButton` + `Tree`（`TreeItem`）原语的谱书侧边栏（ADR-0200 / ADR-0209）：
 * - 顶层平铺谱书（支持拖拽排序），默认展开当前激活谱书，右侧弱化显示未发布蓝点；
 * - 展开谱书下方按标准 24px 缩进承接 Portal 槽位，由 BookWorkspace 投射同构 `BookSidebarTree`。
 */
export const BookListPanel: React.FC = () => {
  const {
    projectId: activeProjectId,
    project: activeProject,
    canWrite,
  } = useActiveProject();
  const navigate = useNavigate();
  const pathname = useLocation({ select: (loc) => loc.pathname });
  const { data: familyLayoutRecord } =
    useFamilyLayoutConfigQuery(activeProjectId);
  const { articleTree, articlesByKey } =
    useProjectArticlesSnapshot(activeProjectId);
  const { lineageTree, personsByChart, graphIndexByChart } =
    useProjectLineageSnapshot(activeProjectId, { includeDetails: false });

  const booksQuery = useBooksQuery(activeProjectId);
  const rawBooks = booksQuery.data ?? EMPTY_BOOKS;

  const books = useMemo(
    () => [...rawBooks].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0)),
    [rawBooks],
  );

  const selectedBookIdByProject = useBookStore(
    (s) => s.selectedBookIdByProject,
  );
  const selectBook = useBookStore((s) => s.selectBook);

  const setPortalHost = useBookSidebarSlotStore((s) => s.setPortalHost);
  const statusByBookId = useBookSidebarSlotStore((s) => s.statusByBookId);
  const dispatchBookAction = useBookSidebarSlotStore(
    (s) => s.dispatchBookAction,
  );

  const { createBook, updateBookMeta, duplicateBook, deleteBook } =
    useBookActions(activeProjectId);
  const reorderBooks = useReorderBooksMutation(activeProjectId);

  const [activeBookCollapsed, setActiveBookCollapsed] = useState(false);
  const [modalState, setModalState] = useState<BookModalState>({
    open: false,
    mode: 'create',
    book: null,
  });
  const [submittingModal, setSubmittingModal] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BookRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const booksById = useMemo(
    () => new Map(books.map((b) => [b.id, b])),
    [books],
  );

  const selectedId = selectedBookIdByProject[activeProjectId];
  const activeBookId =
    selectedId && booksById.has(selectedId)
      ? selectedId
      : (books[0]?.id ?? '');

  useEffect(() => {
    if (!activeProjectId || books.length === 0) return;
    if (!selectedId || !booksById.has(selectedId)) {
      selectBook(activeProjectId, books[0].id);
    }
  }, [activeProjectId, books, booksById, selectedId, selectBook]);

  useEffect(() => {
    setActiveBookCollapsed(false);
  }, [activeBookId]);

  useEffect(() => {
    return () => {
      setPortalHost(null, null);
    };
  }, [setPortalHost]);

  const handlePortalHostRef = useCallback(
    (el: HTMLDivElement | null) => {
      setPortalHost(el ? activeBookId : null, el);
    },
    [activeBookId, setPortalHost],
  );

  const isOnBookSettingsRoute = /\/books\/[^/]+\/settings\/?$/.test(pathname);

  const openCreateModal = () => {
    if (!activeProjectId) return;
    setModalError(null);
    setModalState({
      open: true,
      mode: 'create',
      book: null,
    });
  };

  const openEditMetaModal = (book: BookRecord) => {
    setModalError(null);
    setModalState({
      open: true,
      mode: 'edit',
      book,
    });
  };

  const openBookSettings = (book: BookRecord) => {
    if (!activeProjectId) return;
    selectBook(activeProjectId, book.id);
    void navigate({
      to: '/projects/$projectId/books',
      params: { projectId: activeProjectId },
      search: { book: book.id, mode: 'edit', target: 'global' },
    });
  };

  const handleSelectBookRow = (bookId: string) => {
    if (!activeProjectId) return;
    if (bookId === activeBookId) {
      setActiveBookCollapsed((prev) => !prev);
      return;
    }
    selectBook(activeProjectId, bookId);
    setActiveBookCollapsed(false);
    if (isOnBookSettingsRoute) {
      void navigate({
        to: '/projects/$projectId/books/$bookId/settings',
        params: { projectId: activeProjectId, bookId },
      });
    }
  };

  const handleModalSubmit = async (values: BookMetaInput) => {
    if (!activeProjectId) return;
    setSubmittingModal(true);
    setModalError(null);
    try {
      if (modalState.mode === 'create') {
        const assembled =
          values.autoAssemble === true
            ? buildAutoAssembledBookSections({
                projectId: activeProjectId,
                articleTree,
                articlesByKey,
                lineageTree,
                personsByChart,
                graphIndexByChart,
              })
            : null;
        const blankSections = createEmptyBookSections({
          enabledFixedPages: [],
        });
        const createdId = await createBook(
          assembled && assembled.totalAdded > 0
            ? { ...values, sections: assembled.sections }
            : { ...values, sections: blankSections },
        );
        if (createdId) {
          selectBook(activeProjectId, createdId);
          toast.success(
            assembled && assembled.totalAdded > 0
              ? `已新建谱书「${values.bookName}」，自动收入 ${assembled.addedArticlesCount} 篇谱文、${assembled.addedLineagesCount} 个世系`
              : `已新建谱书「${values.bookName}」`,
          );
          if (isOnBookSettingsRoute) {
            void navigate({
              to: '/projects/$projectId/books',
              params: { projectId: activeProjectId },
              search: { book: createdId },
            });
          }
        }
      } else if (modalState.book) {
        await updateBookMeta(modalState.book.id, values);
        toast.success('已更新谱书基本信息');
      }
      setModalState((prev) => ({ ...prev, open: false }));
    } catch (err) {
      const msg = errorMessage(err);
      setModalError(msg);
      toast.error(msg);
    } finally {
      setSubmittingModal(false);
    }
  };

  const handleMoveBook = async (
    book: BookRecord,
    direction: 'up' | 'down',
  ) => {
    const idx = books.findIndex((b) => b.id === book.id);
    if (idx < 0) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= books.length) return;
    const nextOrder = books.map((b) => b.id);
    const [moved] = nextOrder.splice(idx, 1);
    nextOrder.splice(targetIdx, 0, moved);
    try {
      await reorderBooks.mutateAsync(nextOrder);
    } catch (err) {
      toast.error(`调整顺序失败：${errorMessage(err)}`);
    }
  };

  const handleReorderBooksFromTree = async (nextItems: TreeItem[]) => {
    const nextOrder = nextItems.map((item) => String(item.id));
    const currentOrder = books.map((b) => b.id);
    if (
      nextOrder.length !== currentOrder.length ||
      nextOrder.every((id, i) => id === currentOrder[i])
    ) {
      return;
    }
    try {
      await reorderBooks.mutateAsync(nextOrder);
    } catch (err) {
      toast.error(`调整顺序失败：${errorMessage(err)}`);
    }
  };

  const handleDuplicateBook = async (book: BookRecord) => {
    try {
      await duplicateBook(book.id);
      toast.success(`已复制谱书「${book.bookName}」`);
    } catch (err) {
      toast.error(`复制谱书失败：${errorMessage(err)}`);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const deletedId = deleteTarget.id;
      await deleteBook(deletedId);
      toast.success(`已删除谱书「${deleteTarget.bookName}」`);
      setDeleteTarget(null);
      if (
        isOnBookSettingsRoute &&
        pathname.includes(`/books/${deletedId}/settings`)
      ) {
        void navigate({
          to: '/projects/$projectId/books',
          params: { projectId: activeProjectId },
        });
      }
    } catch (err) {
      toast.error(`删除失败：${errorMessage(err)}`);
    } finally {
      setDeleting(false);
    }
  };

  const bookTreeItems = useMemo<TreeItem[]>(
    () =>
      books.map((book) => {
        const isSelected = book.id === activeBookId;
        const isExpanded = isSelected && !activeBookCollapsed;
        const label = book.volumeNo
          ? `${book.bookName} · ${book.volumeNo}`
          : book.bookName;
        return {
          id: book.id,
          type: 'folder',
          collapsed: !isExpanded,
          data: { name: label },
          children: [],
        };
      }),
    [books, activeBookId, activeBookCollapsed],
  );

  return (
    <div
      data-testid="book-app-tree-sidebar"
      className="flex h-full min-h-0 flex-col bg-sidebar select-none"
    >
      {/* 与世系、谱文完全一致的顶部「新建」按钮原语 */}
      {canWrite && (
        <div className="px-2.5 pt-2.5 pb-1.5 shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarCreateButton
                data-testid="book-list-create-btn"
                className="yp-touch-target"
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              <DropdownMenuItem
                onClick={openCreateModal}
                className="cursor-pointer gap-2 text-[13px]"
              >
                <BookOpen size={14} className="text-muted-foreground" />
                <span>新建谱书</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      {/* 共享 Tree 组件：谱书 → 文件夹（封面/扉页/卷段/章节）→ 页面 */}
      <div className={`min-h-0 flex-1 overflow-y-auto px-2 pb-3 ${canWrite ? '' : 'pt-2'}`}>
        {booksQuery.isPending && books.length === 0 ? (
          <div className="px-3 py-6 text-center text-[12px] text-muted-foreground">
            正在加载谱书目录...
          </div>
        ) : bookTreeItems.length === 0 ? (
          <div className="px-3 py-8 text-center space-y-2">
            <p className="text-[12px] text-muted-foreground">暂无谱书</p>
            {canWrite && (
              <button
                type="button"
                onClick={openCreateModal}
                className="text-[12px] font-medium text-primary hover:underline cursor-pointer"
              >
                + 新建首册谱书
              </button>
            )}
          </div>
        ) : (
          <Tree
            items={bookTreeItems}
            onItemsChange={(next) => void handleReorderBooksFromTree(next)}
            activeId={activeBookId}
            allowFolderActive
            collapsible
            draggable={canWrite}
            canHaveChildren={() => true}
            validateParent={(_, parentId) => parentId === null}
            onCollapse={handleSelectBookRow}
            getRowTestId={(item) => `book-card-${item.id}`}
            renderIcon={(item) => (
              <BookOpen
                size={15}
                className={
                  item.id === activeBookId
                    ? 'text-primary'
                    : 'text-muted-foreground'
                }
                aria-hidden="true"
              />
            )}
            renderTrailing={(item) => {
              const status = statusByBookId[String(item.id)];
              if (!status?.isDraftOrOutdated) return null;
              return (
                <span
                  data-testid={`book-draft-dot-${item.id}`}
                  title={
                    status.publishedSeq
                      ? '有未发布更改'
                      : '草稿（尚未发布到小程序）'
                  }
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                />
              );
            }}
            hideTrailingOnHover
            renderActions={
              canWrite
                ? (item) => {
                    const book = booksById.get(String(item.id));
                    if (!book) return null;
                    const isSelected = book.id === activeBookId;
                    const bookIndex = books.findIndex((b) => b.id === book.id);
                    const canMoveUp =
                      bookIndex > 0 && !reorderBooks.isPending;
                    const canMoveDown =
                      bookIndex >= 0 &&
                      bookIndex < books.length - 1 &&
                      !reorderBooks.isPending;
                    const status = statusByBookId[book.id];

                    return (
                      <>
                        {isSelected && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                aria-label={`向「${book.bookName}」添加内容`}
                                title="添加页面或文件夹"
                                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10 transition-colors"
                              >
                                <Plus size={15} aria-hidden="true" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" className="w-48">
                              <DropdownMenuItem
                                onSelect={() => {
                                  setActiveBookCollapsed(false);
                                  dispatchBookAction(book.id, 'add_article');
                                }}
                                className="cursor-pointer gap-2 text-[13px]"
                              >
                                <FilePlus size={14} className="text-muted-foreground" aria-hidden="true" />
                                <span>添加谱文页面</span>
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() => {
                                  setActiveBookCollapsed(false);
                                  dispatchBookAction(book.id, 'add_lineage');
                                }}
                                className="cursor-pointer gap-2 text-[13px]"
                              >
                                <GitFork size={14} className="text-muted-foreground" aria-hidden="true" />
                                <span>添加世系页面</span>
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                data-testid="book-sidebar-add-canvas-page-btn"
                                onSelect={() => {
                                  setActiveBookCollapsed(false);
                                  dispatchBookAction(book.id, 'add_canvas_page');
                                }}
                                className="cursor-pointer gap-2 text-[13px]"
                              >
                                <LayoutGrid size={14} className="text-muted-foreground" aria-hidden="true" />
                                <span>新建组件页（自由拼装）</span>
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() => {
                                  setActiveBookCollapsed(false);
                                  dispatchBookAction(book.id, 'add_folder');
                                }}
                                className="cursor-pointer gap-2 text-[13px]"
                              >
                                <FolderPlus size={14} className="text-muted-foreground" aria-hidden="true" />
                                <span>新建文件夹（章节）</span>
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onSelect={() => {
                                  setActiveBookCollapsed(false);
                                  dispatchBookAction(book.id, 'sync_all');
                                }}
                                className="cursor-pointer gap-2 text-[13px]"
                              >
                                <RefreshCw size={14} className="text-muted-foreground" aria-hidden="true" />
                                <span>同步全族内容</span>
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              aria-label={`更多操作：${book.bookName}`}
                              title="谱书操作"
                              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10 transition-colors"
                            >
                              <MoreHorizontal size={15} aria-hidden="true" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start" className="w-48">
                            <DropdownMenuItem
                              onSelect={() => openEditMetaModal(book)}
                              className="cursor-pointer gap-2 text-[13px]"
                            >
                              <Pencil size={14} className="text-muted-foreground" aria-hidden="true" />
                              <span>重命名 / 卷信息</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              data-testid="book-card-settings-btn"
                              onSelect={() => openBookSettings(book)}
                              className="cursor-pointer gap-2 text-[13px]"
                            >
                              <Settings size={14} className="text-muted-foreground" aria-hidden="true" />
                              <span>全书设置</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => void handleDuplicateBook(book)}
                              className="cursor-pointer gap-2 text-[13px]"
                            >
                              <Copy size={14} className="text-muted-foreground" aria-hidden="true" />
                              <span>复制谱书</span>
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              disabled={!canMoveUp}
                              onSelect={() => void handleMoveBook(book, 'up')}
                              className="cursor-pointer gap-2 text-[13px]"
                            >
                              <ArrowUp size={14} className="text-muted-foreground" aria-hidden="true" />
                              <span>上移</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              disabled={!canMoveDown}
                              onSelect={() => void handleMoveBook(book, 'down')}
                              className="cursor-pointer gap-2 text-[13px]"
                            >
                              <ArrowDown size={14} className="text-muted-foreground" aria-hidden="true" />
                              <span>下移</span>
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              disabled={!status?.publishedSeq}
                              onSelect={() => {
                                selectBook(activeProjectId, book.id);
                                dispatchBookAction(book.id, 'unpublish');
                              }}
                              className="cursor-pointer gap-2 text-[13px]"
                            >
                              <Unlink size={14} className="text-muted-foreground" aria-hidden="true" />
                              <span>取消发布（小程序下线）</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              variant="destructive"
                              onSelect={() => setDeleteTarget(book)}
                              className="cursor-pointer gap-2 text-[13px]"
                            >
                              <Trash2 size={14} aria-hidden="true" />
                              <span>删除谱书</span>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </>
                    );
                  }
                : undefined
            }
            renderAfterRow={(item) =>
              item.id === activeBookId && !activeBookCollapsed ? (
                <div
                  ref={handlePortalHostRef}
                  data-testid="book-tree-pages-slot"
                  className="pl-6 pb-1"
                />
              ) : null
            }
          />
        )}
      </div>

      {canWrite && (
        <>
          <BookBasicInfoModal
            open={modalState.open}
            mode={modalState.mode}
            book={modalState.book}
            familyName={activeProject?.name ?? ''}
            familyHallName={activeProject?.hallName ?? ''}
            familyJunwang={activeProject?.junwang ?? ''}
            familyLayout={familyLayoutRecord?.layoutConfig}
            existingBookCount={books.length}
            submitting={submittingModal}
            error={modalError}
            onClose={() => {
              if (!submittingModal) {
                setModalState((prev) => ({ ...prev, open: false }));
              }
            }}
            onSubmit={handleModalSubmit}
          />

          <ConfirmDialog
            open={Boolean(deleteTarget)}
            title={`删除谱书「${deleteTarget?.bookName ?? ''}」`}
            description="删除谱书只会移除编排目录与发行快照，不会影响家族内的原始世系人物和谱文。"
            confirmLabel="确认删除"
            danger
            pending={deleting}
            onConfirm={() => void handleConfirmDelete()}
            onCancel={() => {
              if (!deleting) setDeleteTarget(null);
            }}
          />
        </>
      )}
    </div>
  );
};
